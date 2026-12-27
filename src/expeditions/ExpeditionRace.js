import {geodeticOffsetMeters} from '../geo/LunarCoordinates.js';
import {validateExpeditionRoute,lunarDistance} from './ExpeditionStore.js';

const RESULTS_KEY='lunar-sim-expedition-results-v1';
const MAX_HISTORY=30;
const MAX_TELEPORT_STEP_M=300;
function finitePoint(p){return p && Number.isFinite(p.lat)&&Number.isFinite(p.lon) && Math.abs(p.lat)<=90;}
export function requiredRacePoints(route){
 return route.points.filter(p=>p.type==='start'||p.type==='checkpoint'||p.type==='finish');
}
export function raceRouteKey(route){
 // A route's checkpoint coordinate/radius/order changes invalidate prior personal best comparison.
 const data=JSON.stringify(requiredRacePoints(route).map(p=>[p.type,p.lat,p.lon,p.radiusM]));
 let hash=2166136261;
 for(let i=0;i<data.length;i++){hash=Math.imul(hash^data.charCodeAt(i),16777619);}
 return route.id+':'+(hash>>>0).toString(16);
}
export function segmentCheckpointHit(from,to,checkpoint){
 if(!finitePoint(from)||!finitePoint(to)||!finitePoint(checkpoint))return null;
 const a=geodeticOffsetMeters(checkpoint.lat,checkpoint.lon,from.lat,from.lon);
 const b=geodeticOffsetMeters(checkpoint.lat,checkpoint.lon,to.lat,to.lon);
 const dx=b.east-a.east,dy=b.north-a.north;
 const length2=dx*dx+dy*dy;
 const radius=Math.max(10,Math.min(1000,Number(checkpoint.radiusM)||50));
 const t=length2>1e-9?Math.max(0,Math.min(1,-(a.east*dx+a.north*dy)/length2)):0;
 const x=a.east+t*dx,y=a.north+t*dy;
 const distance=Math.hypot(x,y);
 if(distance>radius)return null;
 // Find first intersection with the radius circle for meaningful split timestamp.
 const A=length2,B=2*(a.east*dx+a.north*dy),C=a.east*a.east+a.north*a.north-radius*radius;
 const discr=B*B-4*A*C;
 let fraction=t;
 if(C<=0)fraction=0;
 else if(A>1e-9 && discr>=0){
  const enter=(-B-Math.sqrt(discr))/(2*A);
  fraction=Math.max(0,Math.min(1,enter));
 }
 return {fraction,distanceM:distance};
}
export class ExpeditionRace {
 constructor(storage=localStorage){
  this.storage=storage;
  try{const parsed=JSON.parse(storage.getItem(RESULTS_KEY)||'[]');this.history=Array.isArray(parsed)?parsed.slice(-MAX_HISTORY):[];}catch{this.history=[];}
  this.phase='idle';this.route=null;this.previous=null;this.previousTime=null;
  this.currentIndex=1;this.splits=[];this.elapsedMs=0;this.lastResult=null;this.message='';
 }
 prepare(raw,now=performance.now()){
  const route=validateExpeditionRoute(raw);
  const required=requiredRacePoints(route);
  if(required.length<3)throw Error('计时挑战至少需要一个必经检查点');
  this.route=route;this.required=required;this.phase='ready';this.previous=null;this.previousTime=null;
  this.currentIndex=1;this.splits=[];this.elapsedMs=0;this.startAt=null;this.countdownAt=null;
  this.message='请在起点附近进入驾驶模式，点击开始倒计时';
  this.lastResult=null;return route;
 }
 beginCountdown(position,now=performance.now()){
  if(this.phase!=='ready')return false;
  if(!finitePoint(position)||lunarDistance(position,this.required[0])>this.required[0].radiusM){
   this.message='请先到达起点检查范围';return false;
  }
  this.countdownAt=now;this.countdownOrigin={lat:position.lat,lon:position.lon};
  this.phase='countdown';this.message='倒计时 3';
  this.previous={lat:position.lat,lon:position.lon};this.previousTime=now;return true;
 }
 tick(position,now=performance.now(),simulationRunning=true){
  if(!this.route||!finitePoint(position)||!simulationRunning)return [];
  if(this.phase==='ready'){this.previous={...position};this.previousTime=now;return [];}
  if(this.phase==='countdown'){
   if(lunarDistance(this.countdownOrigin,position)>this.required[0].radiusM){
    this.phase='ready';this.message='倒计时中离开起点，已取消倒计时';return [{type:'countdown_cancelled'}];
   }
   const left=3000-(now-this.countdownAt);
   if(left>0){this.message='倒计时 '+Math.ceil(left/1000);this.previous={...position};this.previousTime=now;return [];}
   this.phase='running';this.startAt=this.countdownAt+3000;
   this.previous={...position};this.previousTime=this.startAt;
   this.message='出发！';
   return [{type:'started'}];
  }
  if(this.phase!=='running')return [];
  this.elapsedMs=Math.max(0,now-this.startAt);
  const prev=this.previous;
  const prevTime=this.previousTime;
  this.previous={...position};this.previousTime=now;
  if(!prev)return [];
  const delta=lunarDistance(prev,position);
  if(!Number.isFinite(delta)||delta>MAX_TELEPORT_STEP_M){
   this.phase='aborted';this.message='检测到异常位置跳变，挑战中止';
   return [{type:'aborted',reason:'teleport'}];
  }
  const events=[];
  // Count ordered required points only. Auxiliary navigation points do not block racing.
  let fractionFloor=0;
  while(this.currentIndex<this.required.length){
   const cp=this.required[this.currentIndex];
   const hit=segmentCheckpointHit(prev,position,cp);
   if(!hit||hit.fraction+1e-8<fractionFloor)break;
   const hitAt=Math.max(this.startAt,prevTime+(now-prevTime)*hit.fraction);
   const elapsed=Math.max(0,hitAt-this.startAt);
   this.splits.push({id:cp.id,name:cp.name,type:cp.type,elapsedMs:elapsed,
    segmentMs:elapsed-(this.splits.at(-1)?.elapsedMs||0)});
   events.push({type:'checkpoint',point:cp,index:this.currentIndex,elapsedMs:elapsed});
   this.currentIndex++;fractionFloor=hit.fraction;
   if(cp.type==='finish'){
    this.phase='finished';this.elapsedMs=elapsed;
    const result={id:'run-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9),
      routeId:this.route.id,routeKey:raceRouteKey(this.route),routeName:this.route.name,
      finishedAt:new Date().toISOString(),status:'finished',elapsedMs:elapsed,splits:this.splits.map(s=>({...s}))};
    this.lastResult=result;this.history.push(result);this.history=this.history.slice(-MAX_HISTORY);
    try{this.storage.setItem(RESULTS_KEY,JSON.stringify(this.history));}catch(e){console.warn('[Expedition race results]',e);}
    this.message='挑战完成';
    events.push({type:'finished',result});
    break;
   }
  }
  return events;
 }
 abort(reason='挑战已退出'){
  if(this.phase==='running'||this.phase==='countdown'||this.phase==='ready'){
   this.phase='aborted';this.message=reason;return true;
  }
  return false;
 }
 nextPoint(){return this.phase==='running'?this.required[this.currentIndex]||null:
  this.phase==='ready'||this.phase==='countdown'?this.required?.[0]||null:null;}
 best(route=this.route){
  if(!route)return null;const key=raceRouteKey(route);
  return this.history.filter(r=>r.routeKey===key&&r.status==='finished')
   .reduce((best,r)=>!best||r.elapsedMs<best.elapsedMs?r:best,null);
 }
 results(route=this.route){if(!route)return [];const key=raceRouteKey(route);
  return this.history.filter(r=>r.routeKey===key).sort((a,b)=>a.elapsedMs-b.elapsedMs);}
}
export function formatRaceTime(ms){if(!Number.isFinite(ms))return '--:--.--';const n=Math.max(0,Math.floor(ms/10));
 const cs=n%100,sec=Math.floor(n/100)%60,min=Math.floor(n/6000);
 return String(min).padStart(2,'0')+':'+String(sec).padStart(2,'0')+'.'+String(cs).padStart(2,'0');}
