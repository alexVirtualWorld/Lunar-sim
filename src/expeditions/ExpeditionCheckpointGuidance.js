import * as THREE from 'three';
import { geodeticOffsetMeters } from '../geo/LunarCoordinates.js';

export const CHECKPOINT_NAV_MODES = Object.freeze(['minimal', 'standard', 'assisted']);
export const CHECKPOINT_NAV_STORAGE_KEY = 'lunar-sim-checkpoint-nav-mode-v1';
export const CHECKPOINT_NAV_DEFAULT = 'standard';

export function normalizeCheckpointNavMode(value) {
  return CHECKPOINT_NAV_MODES.includes(value) ? value : CHECKPOINT_NAV_DEFAULT;
}
export function checkpointNavVisibility({phase, mode, distanceM}) {
  if (!['ready', 'countdown', 'running'].includes(phase) ||
      !Number.isFinite(distanceM) || distanceM < 0) {
    return { posts: false, label: false, arrow: false };
  }
  const posts = mode !== 'minimal' && distanceM <= 700;
  const label = mode !== 'minimal' && distanceM <= 2000;
  return { posts, label, arrow: true };
}
export function checkpointScreenDirection(camera, worldPosition) {
  const direction = worldPosition.clone().sub(camera.position);
  const local = direction.applyQuaternion(camera.quaternion.clone().invert());
  // Camera looks along local -Z. Return normalized direction suitable for
  // edge-clamped arrows, including locations behind the camera.
  const inFront = local.z < -0.001;
  const x = inFront ? local.x : -local.x;
  const y = inFront ? -local.y : local.y;
  const length = Math.hypot(x, y);
  return {x: length > 1e-6 ? x / length : 0,
    y: length > 1e-6 ? y / length : -1,
    inFront};
}
function textForMode(mode,language) {
  const en={minimal:'Minimal',standard:'Standard',assisted:'Assisted'};
  const zh={minimal:'极简',standard:'标准',assisted:'辅助'};
  const ja={minimal:'最小',standard:'標準',assisted:'補助'};
  const ko={minimal:'최소',standard:'표준',assisted:'보조'};
  return ({en,zh,ja,ko}[language]||zh)[mode];
}
function language() {
  return (document.documentElement.lang||'zh').slice(0,2);
}

export class ExpeditionCheckpointGuidance {
  constructor({scene,camera,terrain,rover,floatingOrigin,race,raceUI,freeExpedition=null,storage=localStorage}) {
    this.scene=scene;this.camera=camera;this.terrain=terrain;this.rover=rover;
    this.origin=floatingOrigin;this.race=race;this.raceUI=raceUI;this.freeExpedition=freeExpedition;this.storage=storage;
    let savedMode;
    try { savedMode=storage.getItem(CHECKPOINT_NAV_STORAGE_KEY); } catch { /* storage denied */ }
    this.mode=normalizeCheckpointNavMode(savedMode);
    this.visible=false;
    this.lastId=null;this.lastUpdateAt=-Infinity;this.lastEventAt=-Infinity;this.eventLabel='';
    this.worldPosition=new THREE.Vector3();
    this.group=new THREE.Group();
    this.group.name='EXPEDITION_CHECKPOINT_NAVIGATION';
    scene.add(this.group);
    // Two very slim vertical luminous markers, not a solid gate or road.
    this.postGeometry=new THREE.CylinderGeometry(0.23,0.26,1,8);
    this.postMaterial=new THREE.MeshBasicMaterial({
      color:0x6bdcde,transparent:true,opacity:0.66,depthTest:true,depthWrite:false
    });
    this.posts=[-1,1].map(()=>{
      const mesh=new THREE.Mesh(this.postGeometry,this.postMaterial);
      mesh.frustumCulled=false;this.group.add(mesh);return mesh;
    });
    this.group.visible=false;

    const style=document.createElement('style');
    style.textContent=[
      '.exp-guide-panel{display:flex;align-items:center;gap:7px;justify-content:space-between;margin-top:5px;color:#bcd4cf;font-size:10px}',
      '.exp-guide-panel select{max-width:105px;min-width:65px;background:#182d33;color:#eefaf7;border:1px solid #526d71;border-radius:5px;padding:4px 5px;font-size:11px}',
      '.exp-guide-overlay{position:fixed;inset:0;z-index:13;pointer-events:none;overflow:hidden}',
      '.exp-guide-overlay[hidden]{display:none!important}',
      '.exp-guide-label{position:absolute;transform:translate(-50%,-100%);padding:3px 7px;border:1px solid #66c8c7;border-radius:5px;background:rgba(7,28,34,.74);color:#c7f9f6;font:bold 11px/1.3 system-ui;white-space:nowrap;text-shadow:0 1px 2px #08222b}',
      '.exp-guide-bearing{position:absolute;top:50px;right:17px;border:1px solid #4d7e81;border-radius:5px;background:rgba(8,28,35,.76);padding:4px 7px;color:#d4f9f4;font:11px/1.4 system-ui;white-space:nowrap}',
      '.exp-guide-arrow{position:absolute;display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);background:rgba(7,28,34,.78);border:1px solid #5ca9ac;border-radius:6px;padding:3px 5px;color:#bff6f5;font:11px/1.3 system-ui;white-space:nowrap}',
      '.exp-guide-passed{position:absolute;top:19%;left:50%;transform:translate(-50%,0);color:#a4ffdf;font:bold 14px/1.3 system-ui;text-shadow:0 2px 5px #001e18;white-space:nowrap}',
      '@media(max-width:700px){.exp-guide-bearing{right:7px;top:48px;font-size:10px}.exp-guide-label{font-size:10px}.exp-guide-arrow{font-size:10px}.exp-guide-passed{top:12%;font-size:12px}}'
    ].join('');
    document.head.append(style);
    this.overlay=document.createElement('div');this.overlay.className='exp-guide-overlay';this.overlay.hidden=true;
    this.label=document.createElement('div');this.label.className='exp-guide-label';
    this.bearing=document.createElement('div');this.bearing.className='exp-guide-bearing';
    this.arrow=document.createElement('div');this.arrow.className='exp-guide-arrow';
    this.passed=document.createElement('div');this.passed.className='exp-guide-passed';
    this.overlay.append(this.label,this.bearing,this.arrow,this.passed);
    document.body.append(this.overlay);

    this.controls=document.createElement('div');this.controls.className='exp-guide-panel';
    this.controlLabel=document.createElement('span');
    this.select=document.createElement('select');
    this.select.setAttribute('aria-label','Checkpoint navigation display');
    for (const value of CHECKPOINT_NAV_MODES) {
      const option=document.createElement('option');option.value=value;this.select.append(option);
    }
    this.select.value=this.mode;
    this.select.addEventListener('change',()=>this.setMode(this.select.value));
    this.controls.append(this.controlLabel,this.select);
    raceUI.root.insertBefore(this.controls,raceUI.msg);
    this.translate();
    window.addEventListener('lunar-language-changed',()=>this.translate());
  }
  setMode(mode) {
    this.mode=normalizeCheckpointNavMode(mode);
    this.select.value=this.mode;
    try {this.storage.setItem(CHECKPOINT_NAV_STORAGE_KEY,this.mode);} catch { /* storage denied */ }
    this.lastUpdateAt=-Infinity;
  }
  translate() {
    const lang=language();
    const words={
      en:'Checkpoint guidance',zh:'检查点导航',ja:'チェックポイント案内',ko:'체크포인트 안내'
    };
    this.controlLabel.textContent=words[lang]||words.zh;
    this.select.querySelectorAll('option').forEach(option=>{
      option.textContent=textForMode(option.value,lang);
    });
  }
  setVisible(visible) {
    this.visible=!!visible;
    if(!visible){this.group.visible=false;this.overlay.hidden=true;}
  }
  onRaceEvents(events,now=performance.now()) {
    const passed=events.find(e=>e.type==='checkpoint');
    if(passed) {
      this.eventLabel=passed.point.type==='finish'?'FINISH':'CHECKPOINT PASSED';
      this.lastEventAt=now;
    }
  }
  update(now=performance.now()) {
    if(now-this.lastUpdateAt<50)return;
    this.lastUpdateAt=now;
    const free = this.freeExpedition?.isActive === true;
    const cp=free?this.freeExpedition.nextObjective:this.race.nextPoint();
    const phase=free?'running':this.race.phase;
    const active=this.visible && cp && this.terrain.manifest &&
      ['ready','countdown','running'].includes(phase);
    if(!active){
      this.group.visible=false;
      const flash=this.visible && now-this.lastEventAt<650;
      this.overlay.hidden=!flash;
      this.label.hidden=true;this.bearing.hidden=true;this.arrow.hidden=true;
      this.passed.hidden=!flash;
      if(flash)this.passed.textContent=this.eventLabel;
      return;
    }
    const geo=this.terrain.geoAt(this.rover.east,this.rover.north);
    if(!geo){this.group.visible=false;this.overlay.hidden=true;return;}
    const offset=geodeticOffsetMeters(geo.lat,geo.lon,cp.lat,cp.lon);
    const distance=Math.hypot(offset.east,offset.north);
    if(!Number.isFinite(distance)){this.group.visible=false;this.overlay.hidden=true;return;}
    const visibility=checkpointNavVisibility({phase,mode:this.mode,distanceM:distance});
    const target=this.terrain.localFromGeo(cp.lat,cp.lon);
    if(!target||!Number.isFinite(target.east)||!Number.isFinite(target.north)){
      this.group.visible=false;this.overlay.hidden=true;return;
    }
    // Avoid sampling remote DEM tiles for distant markers; only ground-attach
    // the hologram when within its drawing range.
    const ground=visibility.posts ? this.terrain.sampleLocalHeight(target.east,target.north) : null;
    const targetX=target.east-this.origin.east;
    const targetZ=-(target.north-this.origin.north);
    const targetY=ground==null?this.rover.object.position.y:ground;
    this.worldPosition.set(targetX,targetY+5,targetZ);
    // Camera & origin are updated before this method is invoked.
    const projected=this.worldPosition.clone().project(this.camera);
    const view=this.camera.position.clone().sub(this.worldPosition);
    const ahead=this.worldPosition.clone().sub(this.camera.position)
      .dot(new THREE.Vector3(0,0,-1).applyQuaternion(this.camera.quaternion))>0;
    const inViewport=ahead&&projected.x>=-0.9&&projected.x<=0.9&&projected.y>=-0.82&&projected.y<=0.86;
    const w=innerWidth,h=innerHeight;

    this.group.visible=visibility.posts&&ground!=null;
    if(this.group.visible) {
      const perpendicularLen=Math.hypot(offset.east,offset.north);
      const ax=perpendicularLen>0.1?-offset.north/perpendicularLen:1;
      const az=perpendicularLen>0.1?offset.east/perpendicularLen:0;
      const halfWidth=Math.min(Math.max(cp.radiusM*0.4,4),15);
      const height=distance<100?6.5:9.0;
      this.postMaterial.color.setHex(cp.type==='start'?0x66dfb0:cp.type==='finish'?0xffc177:0x65d9e4);
      this.postMaterial.opacity=distance>400?0.48:0.75;
      this.posts.forEach((post,i)=>{
        const side=i===0?-1:1;
        const east=target.east+side*halfWidth*ax;
        const north=target.north+side*halfWidth*az;
        const foot=this.terrain.sampleLocalHeight(east,north);
        if(foot==null){post.visible=false;return;}
        post.visible=true;
        post.position.set(east-this.origin.east,foot+height/2,-(north-this.origin.north));
        post.scale.set(1,height,1);
      });
    }
    this.overlay.hidden=false;
    const dText=distance>=1000?(distance/1000).toFixed(1)+' km':Math.round(distance)+' m';
    const heading=((Math.atan2(offset.east,offset.north)*180/Math.PI)%360+360)%360;
    const prefix=cp.type==='start'?'START':cp.type==='finish'?'FINISH':'CP '+(free?this.freeExpedition.state.currentIndex+1:this.race.currentIndex);
    this.bearing.hidden=false;
    this.bearing.textContent=prefix+' · '+dText+' · '+String(Math.round(heading)).padStart(3,'0')+'°';
    this.label.hidden=!(visibility.label&&inViewport);
    if(!this.label.hidden) {
      this.label.textContent=prefix+' · '+dText;
      this.label.style.left=Math.min(w-55,Math.max(55,(projected.x*0.5+0.5)*w))+'px';
      this.label.style.top=Math.min(h-30,Math.max(40,(0.5-projected.y*0.5)*h-25))+'px';
    }
    const guide=checkpointScreenDirection(this.camera,this.worldPosition);
    // Minimal mode has bearings + minimap only; standard has offscreen arrow;
    // assisted keeps a small directional arrow even if the target is visible.
    const showArrow=this.mode!=='minimal' && (!inViewport||this.mode==='assisted');
    this.arrow.hidden=!showArrow;
    if(showArrow){
      let x,y;
      if(inViewport) {x=w/2+guide.x*Math.min(80,w*.2);y=h*.38+guide.y*40;}
      else {
        const edgeX=w*.44,edgeY=h*.38;
        const t=Math.min(edgeX/(Math.abs(guide.x)||1e-6),edgeY/(Math.abs(guide.y)||1e-6));
        x=w/2+guide.x*t;y=h/2+guide.y*t;
      }
      this.arrow.style.left=Math.max(40,Math.min(w-40,x))+'px';
      this.arrow.style.top=Math.max(46,Math.min(h-35,y))+'px';
      const bearingAngle=Math.atan2(guide.y,guide.x);
      const arrowChar=['→','↘','↓','↙','←','↖','↑','↗'][((Math.round((bearingAngle/(Math.PI/4))%8)+8)%8)];
      this.arrow.textContent=arrowChar+' '+prefix+' '+dText;
    }
    this.passed.hidden=now-this.lastEventAt>650;
    if(!this.passed.hidden)this.passed.textContent=this.eventLabel;
  }
  dispose() {
    this.group.remove(...this.posts);
    this.scene.remove(this.group);
    this.postGeometry.dispose();this.postMaterial.dispose();
    this.controls.remove();this.overlay.remove();
  }
}
