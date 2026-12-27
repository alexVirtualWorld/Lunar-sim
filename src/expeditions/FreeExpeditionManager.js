import {validateExpeditionRoute, lunarDistance,newExpeditionId} from './ExpeditionStore.js';
import {geodeticOffsetMeters} from '../geo/LunarCoordinates.js';

export const FREE_EXPEDITION_KEY='lunar-sim-free-expedition-v1';
export const FREE_EXPEDITION_REPORTS_KEY='lunar-sim-free-expedition-reports-v1';
export const SURVEY_STOP_SPEED_MPS=0.5;
export const SURVEY_STOP_SECONDS=3;
export const SURVEY_SCAN_SECONDS=3;
export const FREE_EXPEDITION_MAX_STEP_M=250;
const MAX_REPORTS=30;
const STATUS=new Set(['active','paused','completed']);
const finite=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90;

export function expeditionObjectives(route) {
  // Navigation points remain optional, as agreed in phase 1.
  return route.points.filter(p=>p.type==='checkpoint'||p.type==='finish');
}
export function distanceToObjective(geo,target) {
  return finite(geo)&&finite(target)?lunarDistance(geo,target):Infinity;
}
export function calculateSurvey(terrain,east,north) {
  const sample=(e,n)=>terrain.sampleElevation(e,n);
  const elevation=sample(east,north),step=20;
  const eastH=sample(east+step,north),westH=sample(east-step,north);
  const northH=sample(east,north+step),southH=sample(east,north-step);
  let slopeDeg=null;
  if([eastH,westH,northH,southH].every(Number.isFinite)){
    slopeDeg=Math.atan(Math.hypot((eastH-westH)/(2*step),(northH-southH)/(2*step)))*180/Math.PI;
  }
  return {
    elevationM:Number.isFinite(elevation)?Math.round(elevation*100)/100:null,
    slopeDeg:Number.isFinite(slopeDeg)?Math.round(slopeDeg*100)/100:null,
    source:'Lunar Sim DEM'
  };
}
export class FreeExpeditionManager {
  constructor(storage=localStorage,clock=()=>Date.now()){
    this.storage=storage;this.clock=clock;this.state=null;this.previousPosition=null;
    this.stopSeconds=0;this.scanSeconds=0;this.canScan=false;this.surveyInterval=0;
    this.lastAutoSave=0;this.lastMessage='';
    this.reports=[];
    try {const v=JSON.parse(storage.getItem(FREE_EXPEDITION_REPORTS_KEY)||'[]');
      if(Array.isArray(v))this.reports=v.filter(r=>r&&r.format==='lunar-sim-expedition-report').slice(-MAX_REPORTS);
    } catch {}
    try {const v=JSON.parse(storage.getItem(FREE_EXPEDITION_KEY)||'null');
      if(v && v.format==='lunar-sim-free-expedition' && v.version===1 && STATUS.has(v.status)){
        const route=validateExpeditionRoute(v.route);
        if(Array.isArray(v.completedObjectives)&&Number.isInteger(v.currentIndex) &&
            v.currentIndex>=0&&v.currentIndex<=expeditionObjectives(route).length) {
          const goals=expeditionObjectives(route);
          if(v.completedObjectives.length===v.currentIndex &&
             v.completedObjectives.every((o,i)=>o&&o.id===goals[i]?.id)){
            this.state={...v,route,status:v.status==='active'?'paused':v.status,
              distanceMeters:Number(v.distanceMeters)||0,
              elevationGainM:Number(v.elevationGainM)||0,
              maxSlopeDeg:Number(v.maxSlopeDeg)||0};
          }
        }
      }
    } catch {}
  }
  get phase(){return this.state?.status||'idle';}
  get route(){return this.state?.route||null;}
  get objectives(){return this.route?expeditionObjectives(this.route):[];}
  get nextObjective(){return this.objectives[this.state?.currentIndex||0]||null;}
  get progress(){return {completed:this.state?.currentIndex||0,total:this.objectives.length};}
  get isActive(){return this.phase==='active';}
  persist(){if(!this.state)return;try{this.storage.setItem(FREE_EXPEDITION_KEY,JSON.stringify(this.state));}catch(e){console.warn('[FreeExpedition] progress save failed',e);}}
  start(raw) {
    const route=validateExpeditionRoute(raw);
    const goals=expeditionObjectives(route);
    if(!goals.length)throw Error('Route must have a destination');
    const now=this.clock();
    this.state={format:'lunar-sim-free-expedition',version:1,id:newExpeditionId(),
      status:'paused',route,startedAt:new Date(now).toISOString(),completedAt:null,
      completedObjectives:[],currentIndex:0,distanceMeters:0,elevationGainM:0,
      maxSlopeDeg:0,visitedPlaces:[],track:[],lastPosition:null,lastElevation:null,
      lastSaveAt:now,activeDriveMs:0};
    this.resetLive();this.persist();return this.state;
  }
  resetLive(){this.previousPosition=null;this.stopSeconds=0;this.scanSeconds=0;this.canScan=false;this.lastMessage='';this.surveyInterval=0;}
  resume(){
    if(this.phase!=='paused')return false;
    this.state.status='active';this.resetLive();this.persist();return true;
  }
  pause(){
    if(this.phase!=='active')return false;
    this.state.status='paused';this.state.lastSaveAt=this.clock();
    this.resetLive();this.persist();return true;
  }
  abandon(){this.state=null;this.resetLive();try{this.storage.removeItem(FREE_EXPEDITION_KEY);}catch{}}
  update({geo,speedMps,dt,terrain,roverEast,roverNorth,simulationRunning=true}){
    if(!this.isActive||!finite(geo)||!simulationRunning||!Number.isFinite(dt)||dt<=0)return [];
    const point={lat:geo.lat,lon:geo.lon};
    const events=[];
    const prev=this.previousPosition;
    if(prev){
      const delta=lunarDistance(prev,point);
      if(Number.isFinite(delta)&&delta>=0&&delta<=FREE_EXPEDITION_MAX_STEP_M){
        this.state.distanceMeters+=delta;
        this.surveyInterval+=dt;
        if(this.surveyInterval>=1){
          this.surveyInterval=0;
          const elevation=terrain.sampleElevation(roverEast,roverNorth);
          if(Number.isFinite(elevation)&&Number.isFinite(this.state.lastElevation))
            this.state.elevationGainM+=Math.max(0,elevation-this.state.lastElevation);
          if(Number.isFinite(elevation))this.state.lastElevation=elevation;
          const survey=calculateSurvey(terrain,roverEast,roverNorth);
          if(Number.isFinite(survey.slopeDeg))
            this.state.maxSlopeDeg=Math.max(this.state.maxSlopeDeg,survey.slopeDeg);
        }
      } else if(delta>FREE_EXPEDITION_MAX_STEP_M) {
        this.lastMessage='位置发生大幅变化；此段距离未计入';
      }
    }else{
      const elevation=terrain.sampleElevation(roverEast,roverNorth);
      if(Number.isFinite(elevation))this.state.lastElevation=elevation;
    }
    this.previousPosition=point;
    this.state.lastPosition=point;
    this.state.track ||= [];
    const lastTrack=this.state.track.at(-1);
    // Approximate trajectory: capture at most one point per 50 metres, cap
    // file size without altering the existing live rover trail.
    if(!lastTrack || (Number.isFinite(lunarDistance(lastTrack,point)) &&
        lunarDistance(lastTrack,point)>=50)){
      this.state.track.push({...point,t:this.clock()});
      if(this.state.track.length>3000)this.state.track.splice(0,this.state.track.length-3000);
    }
    this.state.activeDriveMs+=dt*1000;
    const goal=this.nextObjective;
    if(goal){
      const inside=distanceToObjective(point,goal)<=goal.radiusM;
      const stopped=Math.abs(Number(speedMps)||0)<=SURVEY_STOP_SPEED_MPS;
      if(inside&&stopped){
        this.stopSeconds=Math.min(SURVEY_STOP_SECONDS,this.stopSeconds+dt);
        this.canScan=this.stopSeconds>=SURVEY_STOP_SECONDS;
      }else{
        this.stopSeconds=0;this.canScan=false;this.scanSeconds=0;
      }
      if(this.canScan&&inside){
        events.push({type:'scan_ready',goal});
      }
    }
    const now=this.clock();
    if(now-this.lastAutoSave>3000){this.lastAutoSave=now;this.persist();}
    return events;
  }
  scan({geo,speedMps,dt,terrain,roverEast,roverNorth,simulationRunning=true}){
    const goal=this.nextObjective;
    if(!this.isActive||!goal||!finite(geo)||!simulationRunning||dt<=0)return null;
    const inside=distanceToObjective(geo,goal)<=goal.radiusM;
    if(!inside || Math.abs(Number(speedMps)||0)>SURVEY_STOP_SPEED_MPS || !this.canScan){
      this.scanSeconds=0;return null;
    }
    this.scanSeconds+=dt;
    if(this.scanSeconds<SURVEY_SCAN_SECONDS)return {type:'scan_progress',progress:this.scanSeconds/SURVEY_SCAN_SECONDS};
    const values=calculateSurvey(terrain,roverEast,roverNorth);
    const result={id:goal.id,name:goal.name,type:goal.type,
      lat:geo.lat,lon:geo.lon,goalLat:goal.lat,goalLon:goal.lon,
      radiusM:goal.radiusM,completedAt:new Date(this.clock()).toISOString(),
      ...values};
    this.state.completedObjectives.push(result);
    this.state.visitedPlaces.push({name:goal.name,lat:geo.lat,lon:geo.lon});
    this.state.currentIndex++;
    this.stopSeconds=0;this.scanSeconds=0;this.canScan=false;this.lastMessage='考察数据已记录';
    const completed=this.state.currentIndex===this.objectives.length;
    if(completed){
      this.state.status='completed';
      this.state.completedAt=new Date(this.clock()).toISOString();
      const report=this.createReport();
      this.reports.push(report);
      this.reports=this.reports.slice(-MAX_REPORTS);
      try{this.storage.setItem(FREE_EXPEDITION_REPORTS_KEY,JSON.stringify(this.reports));}
      catch(e){console.warn('[FreeExpedition] report save failed',e);}
      this.persist();return {type:'completed',goal:result,report};
    }
    this.persist();
    return {type:'survey_completed',goal:result,next:this.nextObjective};
  }
  createReport(){
    if(!this.state)throw Error('No expedition');
    const s=this.state;
    return {format:'lunar-sim-expedition-report',version:1,id:s.id,
      title:s.route.name,routeId:s.route.id,description:s.route.description,
      startedAt:s.startedAt,completedAt:s.completedAt,
      start:{lat:s.route.points[0].lat,lon:s.route.points[0].lon},
      finish:{lat:s.route.points.at(-1).lat,lon:s.route.points.at(-1).lon},
      distanceMeters:Math.round(s.distanceMeters*10)/10,
      elevationGainM:Math.round(s.elevationGainM*10)/10,
      maxSlopeDeg:Math.round(s.maxSlopeDeg*100)/100,
      activeDriveMs:Math.round(s.activeDriveMs),
      observations:s.completedObjectives.map(o=>({...o})),
      places:s.visitedPlaces.map(p=>({...p})),
      trajectory:(s.track||[]).map(p=>({...p})),status:s.status,
      dataSource:'Lunar Sim DEM'};
  }
}
