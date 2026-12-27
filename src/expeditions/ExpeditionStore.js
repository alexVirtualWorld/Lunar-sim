import { geodeticOffsetMeters, normalizeLon360 } from '../geo/LunarCoordinates.js';

export function newExpeditionId() {
  return globalThis.crypto?.randomUUID?.() ||
    ('exp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
}

export const ROUTE_FORMAT = 'lunar-sim-route';
export const ROUTE_VERSION = 1;
export const MAX_EXPEDITION_ROUTES = 100;
export const MAX_EXPEDITION_POINTS = 100;
const STORAGE_KEY = 'lunar-sim-expeditions-v1';
const TYPES = ['start','checkpoint','navigation','finish'];

export function lunarDistance(a, b) {
  const delta = geodeticOffsetMeters(a.lat, a.lon, b.lat, b.lon);
  return Math.hypot(delta.east, delta.north);
}
export function routeLength(points) {
  return points.slice(1).reduce((total, p, i) => total + lunarDistance(points[i],p),0);
}
export function validateExpeditionRoute(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw Error('Invalid route document');
  if (source.format !== ROUTE_FORMAT || source.version !== ROUTE_VERSION) throw Error('Unsupported route format/version');
  if (typeof source.name !== 'string' || !source.name.trim() || source.name.length > 100) throw Error('Invalid route name');
  const rawPoints = Array.isArray(source.points) ? source.points : source.checkpoints;
  if (!Array.isArray(rawPoints) || rawPoints.length < 2 || rawPoints.length > MAX_EXPEDITION_POINTS) throw Error('Route requires 2–100 points');
  const ids = new Set();
  const points = rawPoints.map((raw,i) => {
    if (!raw || typeof raw !== 'object' || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lon) ||
        Math.abs(raw.lat)>90 || Math.abs(raw.lon)>3600) throw Error('Invalid route coordinates');
    if (!TYPES.includes(raw.type)) throw Error('Unsupported checkpoint type');
    const id = String(raw.id || 'pt-'+i);
    if (id.length>80 || ids.has(id)) throw Error('Duplicate or invalid point id');
    ids.add(id);
    if (!Number.isFinite(raw.radiusM) || raw.radiusM<10 || raw.radiusM>1000) throw Error('Checkpoint radius out of range');
    return {id, type:raw.type, lat:raw.lat, lon:normalizeLon360(raw.lon),
      name:String(raw.name||'Point '+(i+1)).slice(0,100),radiusM:raw.radiusM,
      sourceType:['waypoint','gazetteer','poi','map','track','import'].includes(raw.sourceType)?raw.sourceType:'import',
      sourceId:String(raw.sourceId||'').slice(0,100)};
  });
  if (points[0].type!=='start' || points.at(-1).type!=='finish' ||
      points.slice(1,-1).some(p=>p.type==='start'||p.type==='finish')) throw Error('Start/end order invalid');
  const mode = source.mode === 'race' ? 'time-trial' : ['free','time-trial','rally'].includes(source.mode) ? source.mode : 'free';
  if (mode !== 'free' && points.every(p=>p.type!=='checkpoint')) throw Error('Race route requires at least one checkpoint');
  return {format:ROUTE_FORMAT,version:ROUTE_VERSION,id:String(source.id||newExpeditionId()).slice(0,90),
    name:source.name.trim(),description:String(source.description||'').slice(0,500),
    mode,
    favorite:!!source.favorite,createdAt:String(source.createdAt||new Date().toISOString()),
    points, distanceM:routeLength(points)};
}
export function normalizeDraftPoint(raw,type='checkpoint') {
  if (!raw || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lon) || Math.abs(raw.lat)>90) throw Error('Invalid map location');
  return {id:newExpeditionId(),name:String(raw.name||'Point').slice(0,100),
    lat:raw.lat,lon:normalizeLon360(raw.lon),type,radiusM:50,
    sourceType:raw.sourceType||'map',sourceId:String(raw.sourceId||'')};
}
export function recordedTrackCandidates(points,maxPoints=20) {
  if (!Array.isArray(points) || points.length<2) return [];
  const clean=points.filter(p=>p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat)<=90);
  if(clean.length<2)return [];
  const result=[clean[0]];
  // Uniform distance spacing, not index spacing: preserve long segments reasonably.
  let distance=0;
  for(let i=1;i<clean.length;i++)distance+=lunarDistance(clean[i-1],clean[i]);
  const target=Math.max(10,distance/Math.max(1,maxPoints-1));
  let accumulated=0;
  for(let i=1;i<clean.length-1 && result.length<maxPoints-1;i++){
    const step=lunarDistance(clean[i-1],clean[i]);
    if(!Number.isFinite(step)||step>10000)continue;
    accumulated+=step;
    if(accumulated>=target){result.push(clean[i]);accumulated=0;}
  }
  result.push(clean.at(-1));
  return result.slice(0,MAX_EXPEDITION_POINTS).map((p,i,a)=>normalizeDraftPoint({
    lat:p.lat,lon:p.lon,name:'Track '+(i+1),sourceType:'track'},i===0?'start':i===a.length-1?'finish':'checkpoint'));
}
export class ExpeditionStore {
  constructor(storage=localStorage) {
    this.storage=storage;
    let loaded=[];
    try {const parsed=JSON.parse(storage.getItem(STORAGE_KEY)||'[]'); if(Array.isArray(parsed))loaded=parsed;}catch{}
    this.routes=[];
    for(const value of loaded.slice(0,MAX_EXPEDITION_ROUTES)){
      try {this.routes.push(validateExpeditionRoute(value));}catch{}
    }
  }
  save() {this.storage.setItem(STORAGE_KEY,JSON.stringify(this.routes));}
  upsert(source){
    const route=validateExpeditionRoute(source);
    const old=this.routes.findIndex(x=>x.id===route.id);
    if(old<0 && this.routes.length>=MAX_EXPEDITION_ROUTES)throw Error('Route library full');
    if(old<0)this.routes.push(route);else this.routes[old]=route;
    this.save();return route;
  }
  remove(id){this.routes=this.routes.filter(x=>x.id!==id);this.save();}
  favorite(id,value){const route=this.routes.find(x=>x.id===id);if(!route)return;route.favorite=!!value;this.save();}
  import(text) {if(text.length>1024*128)throw Error('Route file too large');const route=validateExpeditionRoute(JSON.parse(text));if(this.routes.some(r=>r.id===route.id))route.id=newExpeditionId();return this.upsert(route);}
  export(route) {return JSON.stringify(validateExpeditionRoute(route),null,2);}
}
