import {distanceToObjective,SURVEY_STOP_SECONDS,SURVEY_SCAN_SECONDS} from './FreeExpeditionManager.js';
const WORDS={
zh:{title:'自由远征',next:'下一目标',progress:'远征进度',scan:'扫描地形',pause:'暂停',resume:'继续远征',details:'任务详情',report:'远征报告',abandon:'放弃远征',confirm:'放弃当前远征？',finished:'远征完成',ready:'已停稳，可以扫描',move:'驶向目标区域',stop:'在目标范围内停车',settle:'保持停车',scanning:'正在扫描',closed:'关闭',export:'导出报告 JSON',travel:'行驶距离',gain:'累计爬升',slope:'最大坡度',height:'海拔'},
en:{title:'Free Expedition',next:'Next objective',progress:'Progress',scan:'Scan terrain',pause:'Pause',resume:'Resume',details:'Mission details',report:'Expedition report',abandon:'Abandon expedition',confirm:'Abandon the current expedition?',finished:'Expedition complete',ready:'Stopped: scan ready',move:'Drive to objective',stop:'Stop inside objective radius',settle:'Hold position',scanning:'Scanning',closed:'Close',export:'Export report JSON',travel:'Driven distance',gain:'Elevation gain',slope:'Max slope',height:'Elevation'},
ja:{title:'自由探検',next:'次の目標',progress:'進捗',scan:'地形スキャン',pause:'一時停止',resume:'再開',details:'任務詳細',report:'探検レポート',abandon:'探検を放棄',confirm:'探検を放棄しますか？',finished:'探検完了',ready:'停止完了・スキャン可能',move:'目標地点へ移動',stop:'目標内で停止',settle:'停止を維持',scanning:'スキャン中',closed:'閉じる',export:'JSON出力',travel:'走行距離',gain:'累積上昇',slope:'最大傾斜',height:'標高'},
ko:{title:'자유 탐험',next:'다음 목표',progress:'진행',scan:'지형 스캔',pause:'일시 정지',resume:'재개',details:'임무 상세',report:'탐험 보고서',abandon:'탐험 포기',confirm:'현재 탐험을 포기할까요?',finished:'탐험 완료',ready:'정지 완료, 스캔 가능',move:'목표로 주행',stop:'목표 범위에서 정지',settle:'정지 유지',scanning:'스캔 중',closed:'닫기',export:'JSON 내보내기',travel:'주행 거리',gain:'누적 상승',slope:'최대 경사',height:'고도'}};
const words=()=>WORDS[(document.documentElement.lang||'zh').slice(0,2)]||WORDS.zh;
function el(tag,text='',className=''){const a=document.createElement(tag);a.textContent=text;a.className=className;return a;}
function btn(fn){const a=el('button');a.type='button';a.addEventListener('click',fn);return a;}
function meters(m){return Number.isFinite(m)?m>=1000?(m/1000).toFixed(2)+' km':Math.round(m)+' m':'--';}
const STYLE=[
'.free-exp-hud{position:fixed;left:18px;bottom:65px;z-index:14;width:min(310px,calc(100vw - 36px));box-sizing:border-box;background:rgba(5,23,31,.94);border:1px solid #4e8178;border-left:3px solid #6bd8b4;border-radius:9px;padding:10px 12px;color:#e5f7f3;font:12px/1.5 system-ui;box-shadow:0 8px 25px #0007}',
'.free-exp-hud[hidden],.free-exp-shade[hidden],.free-exp-modal[hidden]{display:none!important}',
' .free-exp-hud{bottom:300px}',
'body[data-skin="B"] .free-exp-hud{top:120px;bottom:auto}',
'.free-exp-head,.free-exp-row{display:flex;gap:8px;align-items:center;justify-content:space-between}',
'.free-exp-title{font-weight:700;color:#b8eee0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:230px}',
'.free-exp-hud button{font-size:11px;padding:6px 7px}.free-exp-hud button:disabled{opacity:.5}',
'.free-exp-metre{font-weight:700;color:#eed6a3}',
'.free-exp-bar{height:5px;border-radius:5px;background:#35505a;overflow:hidden;margin:8px 0}',
'.free-exp-fill{height:100%;background:#6bd8b4;width:0}',
'.free-exp-hint{color:#c2d6cd;min-height:18px;margin-top:5px;font-size:11px}',
'.free-exp-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}',
'.free-exp-shade{position:fixed;inset:0;z-index:46;background:#000a}',
'.free-exp-modal{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:47;width:min(470px,calc(100vw - 30px));max-height:85dvh;overflow-y:auto;box-sizing:border-box;border-radius:10px;background:#0d222a;border:1px solid #547c7a;padding:17px;color:#eaf9f4;font:12px/1.6 system-ui}',
'.free-exp-modal h2{font-size:17px;color:#c3f4df;margin:0 0 7px}',
'.free-exp-modal table{width:100%;border-collapse:collapse}',
'.free-exp-modal td,.free-exp-modal th{padding:5px;border-bottom:1px solid #38575e;text-align:left}',
'@media(max-width:700px){.free-exp-hud{left:9px;bottom:55px;width:min(240px,calc(100vw - 18px));padding:7px;font-size:11px} .free-exp-hud{bottom:235px}}'
].join('');
export class FreeExpeditionUI {
 constructor({manager,getGeo,getSpeed,getTerrain,getRoverPosition,onStateChange,guidance=null}){
  this.manager=manager;this.getGeo=getGeo;this.getSpeed=getSpeed;
  this.getTerrain=getTerrain;this.getRoverPosition=getRoverPosition;
  this.onStateChange=onStateChange;this.guidance=guidance;this.visible=false;this.scanning=false;this.lastRenderAt=0;this.dismissed=false;
  const style=el('style',STYLE);document.head.append(style);
  this.root=el('section','','free-exp-hud');this.root.hidden=true;this.root.setAttribute('aria-label','Free Expedition');
  const head=el('div','','free-exp-head');this.title=el('strong','','free-exp-title');this.counter=el('span');head.append(this.title,this.counter);
  this.closeButton=btn(()=>this.dismiss());this.closeButton.textContent='×';this.closeButton.title='Close finished expedition';
  this.closeButton.style.cssText='background:transparent;border:0;color:#c9e9df;font-size:18px;padding:0 4px';
  head.append(this.closeButton);
  const bar=el('div','','free-exp-bar');this.fill=el('div','','free-exp-fill');bar.append(this.fill);
  this.target=el('div','','free-exp-row');this.targetName=el('span');this.distance=el('strong','','free-exp-metre');
  this.target.append(this.targetName,this.distance);
  this.task=el('div');this.hint=el('div','','free-exp-hint');const actions=el('div','','free-exp-actions');
  this.scanButton=btn(()=>this.beginScan());this.pauseButton=btn(()=>this.pause());
  this.resumeButton=btn(()=>this.resume());this.detailsButton=btn(()=>this.showDetails());
  this.reportButton=btn(()=>this.showReport());
  actions.append(this.scanButton,this.pauseButton,this.resumeButton,this.detailsButton,this.reportButton);
  this.root.append(head,bar,this.target,this.task,this.hint,actions);
  if(guidance){
    const navRow=el('div','','free-exp-row');navRow.style.marginTop='8px';
    this.navLabel=el('span');
    this.navSelect=el('select');this.navSelect.style.cssText='background:#17333b;color:#ecf9f6;border:1px solid #4d7979;border-radius:5px;padding:4px;font-size:11px';
    for(const mode of ['minimal','standard','assisted']){const option=el('option');option.value=mode;this.navSelect.append(option);}
    this.navSelect.value=guidance.mode;
    this.navSelect.addEventListener('change',()=>guidance.setMode(this.navSelect.value));
    navRow.append(this.navLabel,this.navSelect);this.root.append(navRow);
  }
  document.body.append(this.root);
  this.shade=el('div','','free-exp-shade');this.shade.hidden=true;this.modal=el('div','','free-exp-modal');this.modal.hidden=true;
  this.shade.addEventListener('click',()=>this.hideModal());document.body.append(this.shade,this.modal);
  window.addEventListener('lunar-language-changed',()=>this.render(true));
 }
 notify(){this.onStateChange?.();}
 setVisible(value){this.visible=!!value;this.root.hidden=!(this.visible&&this.manager.state&&!this.dismissed);if(!value)this.hideModal();}
 resetForRoute(){this.scanning=false;this.dismissed=false;this.hideModal();this.notify();this.render(true);}
 dismiss(){if(!['paused','completed'].includes(this.manager.phase))return;
  this.dismissed=true;this.root.hidden=true;this.hideModal();}

 pause(){this.manager.pause();this.scanning=false;this.notify();this.render(true);}
 resume(){if(this.manager.resume()){this.scanning=false;this.dismissed=false;this.notify();this.render(true);}}
 beginScan(){if(this.manager.canScan&&this.manager.isActive)this.scanning=true;}
 update(dt,simulationRunning=true){
  if(!this.visible||!this.manager.isActive||!simulationRunning)return;
  const geo=this.getGeo();if(!geo)return;
  const pos=this.getRoverPosition(),terrain=this.getTerrain(),speed=this.getSpeed();
  this.manager.update({geo,speedMps:speed,dt,terrain,roverEast:pos.east,roverNorth:pos.north,simulationRunning});
  if(this.scanning){
   const e=this.manager.scan({geo,speedMps:speed,dt,terrain,roverEast:pos.east,roverNorth:pos.north,simulationRunning});
   if(e?.type==='survey_completed'){this.scanning=false;this.notify();}
   else if(e?.type==='completed'){this.scanning=false;this.notify();this.showReport(e.report);}
   else if(e?.type!=='scan_progress')this.scanning=false;
  }
  this.render();
 }
 render(force=false){
  if(!force&&performance.now()-this.lastRenderAt<150)return;this.lastRenderAt=performance.now();
  const s=this.manager.state,L=words();this.root.hidden=!(this.visible&&s&&!this.dismissed);if(!s)return;
  this.closeButton.hidden=!['paused','completed'].includes(s.status);
  this.closeButton.title=L.closed;this.closeButton.setAttribute('aria-label',L.closed);
  if(this.navSelect){
    this.navLabel.textContent=L.next+' · HUD';
    const modeLabels={zh:['极简','标准','辅助'],en:['Minimal','Standard','Assisted'],
      ja:['最小','標準','補助'],ko:['최소','표준','보조']};
    const loc=(document.documentElement.lang||'zh').slice(0,2);
    const labels=modeLabels[loc]||modeLabels.zh;
    Array.from(this.navSelect.options).forEach((option,i)=>option.textContent=labels[i]);
    this.navSelect.value=this.guidance.mode;
  }
  const goal=this.manager.nextObjective,p=this.manager.progress,geo=this.getGeo();
  const dist=goal&&geo?distanceToObjective(geo,goal):Infinity;
  this.title.textContent=L.title+' · '+s.route.name;
  this.counter.textContent=p.completed+' / '+p.total;
  this.fill.style.width=(p.total?Math.round(p.completed/p.total*100):0)+'%';
  this.targetName.textContent=goal?L.next+': '+goal.name:L.finished;
  this.distance.textContent=goal?meters(dist):'✓';
  this.task.textContent=goal?'DEM · '+goal.type.toUpperCase():'';
  if(s.status==='paused')this.hint.textContent=L.pause;
  else if(s.status==='completed')this.hint.textContent=L.finished;
  else if(this.scanning)this.hint.textContent=L.scanning+' '+Math.min(100,Math.round(this.manager.scanSeconds/SURVEY_SCAN_SECONDS*100))+'%';
  else if(!this.manager.canScan){
   this.hint.textContent=dist>goal.radiusM?L.move:Math.abs(this.getSpeed())>0.5?L.stop:L.settle+' '+this.manager.stopSeconds.toFixed(1)+'/'+SURVEY_STOP_SECONDS+'s';
  }else this.hint.textContent=L.ready;
  this.scanButton.textContent=L.scan;this.scanButton.hidden=s.status!=='active';
  this.scanButton.disabled=!this.manager.canScan||this.scanning;
  this.pauseButton.textContent=L.pause;this.pauseButton.hidden=s.status!=='active';
  this.resumeButton.textContent=L.resume;this.resumeButton.hidden=s.status!=='paused';
  this.detailsButton.textContent=L.details;this.reportButton.textContent=L.report;this.reportButton.hidden=s.status!=='completed';
 }
 showDetails(){
  const s=this.manager.state;if(!s)return;const L=words();this.showModal(L.title+' · '+s.route.name);
  this.modal.append(el('p',L.progress+': '+this.manager.progress.completed+'/'+this.manager.progress.total));
  const table=el('table');
  for(const [i,g] of this.manager.objectives.entries()){
   const row=el('tr');
   for(const txt of [String(i+1),g.name,i<s.currentIndex?'✓':i===s.currentIndex?'▶':'—'])row.append(el('td',txt));
   table.append(row);
  }
  this.modal.append(table);
  const cancel=btn(()=>{if(confirm(L.confirm)){this.manager.abandon();this.resetForRoute();}});cancel.textContent=L.abandon;
  const close=btn(()=>this.hideModal());close.textContent=L.closed;this.modal.append(cancel,close);
 }
 showReport(report=undefined){
  const r=report===undefined?(this.manager.reports.at(-1)||null):report,L=words();this.showModal(L.report);
  if(!r){this.modal.append(el('p',words().report+': --'));const c=btn(()=>this.hideModal());c.textContent=L.closed;this.modal.append(c);return;}
  for(const [k,v] of [[L.travel,meters(r.distanceMeters)],[L.gain,meters(r.elevationGainM)],
   [L.slope,(r.maxSlopeDeg||0).toFixed(2)+'°'],['Date',r.completedAt||'--']])this.modal.append(el('p',k+': '+v));
  const table=el('table'),head=el('tr');
  for(const t of ['#',L.height,L.slope])head.append(el('th',t));table.append(head);
  for(const record of r.observations||[]){
   const row=el('tr');
   for(const t of [record.name,Number.isFinite(record.elevationM)?record.elevationM.toFixed(1)+' m':'—',
    Number.isFinite(record.slopeDeg)?record.slopeDeg.toFixed(1)+'°':'—'])row.append(el('td',t));
   table.append(row);
  }
  this.modal.append(table);
  const exportButton=btn(()=>this.exportReport(r));exportButton.textContent=L.export;
  const close=btn(()=>this.hideModal());close.textContent=L.closed;this.modal.append(exportButton,close);
 }
 showModal(title){this.modal.replaceChildren(el('h2',title));this.shade.hidden=false;this.modal.hidden=false;}
 hideModal(){this.shade.hidden=true;this.modal.hidden=true;}
 exportReport(report){
  const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='lunar-expedition-'+report.id+'.json';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
 }
}
