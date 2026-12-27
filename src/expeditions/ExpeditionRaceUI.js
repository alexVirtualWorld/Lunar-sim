import {formatRaceTime} from './ExpeditionRace.js';
import {geodeticOffsetMeters} from '../geo/LunarCoordinates.js';
const CSS=[
'.exp-race-hud{position:fixed;left:18px;bottom:65px;z-index:14;width:min(310px,calc(100vw - 36px));box-sizing:border-box;background:rgba(5,20,27,.94);color:#eaf8f2;border:1px solid #5a847f;border-left:3px solid #f0c86b;border-radius:10px;padding:10px 12px;font:12px/1.5 system-ui;pointer-events:auto;box-shadow:0 8px 25px #0009}',
'.exp-race-hud[hidden],.exp-race-results[hidden],.exp-race-shade[hidden]{display:none!important}',
' .exp-race-hud{bottom:300px}',
'body[data-skin="B"] .exp-race-hud{top:120px;bottom:auto}',
'.exp-race-hud .race-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px}',
'.exp-race-hud .race-title{font-weight:bold;color:#f6da9c;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
'.exp-race-hud .race-clock{font:800 27px/1.3 Consolas,monospace;color:#f1f6f4}',
'.exp-race-hud .race-sub{font-size:11px;color:#bdd3cf}.exp-race-hud .race-actions{display:flex;gap:7px;margin-top:8px}',
'.exp-race-hud button{padding:5px 8px;font-size:11px}.exp-race-hud button:disabled{opacity:.4}',
'.exp-race-hud .race-message{color:#f3da9e;font-size:11px;margin-top:5px}',
'.exp-race-shade{position:fixed;inset:0;background:#000a;z-index:44}',
'.exp-race-results{position:fixed;z-index:45;top:50%;left:50%;transform:translate(-50%,-50%);width:min(430px,calc(100vw - 30px));box-sizing:border-box;background:#0e2129;border:1px solid #607e80;border-radius:10px;color:#eaf8f2;padding:17px;max-height:85dvh;overflow-y:auto;font:12px/1.5 system-ui}',
'.exp-race-results table{width:100%;border-collapse:collapse;margin:9px 0}.exp-race-results td,.exp-race-results th{padding:5px;border-bottom:1px solid #38545b;text-align:left}',
'.exp-race-results h2{font-size:18px;color:#f3d58f;margin:0 0 7px}.exp-race-results button{padding:7px 12px}',
'@media(max-width:700px){.exp-race-hud{left:9px;bottom:55px;width:min(230px,calc(100vw - 18px));padding:7px}.exp-race-hud .race-clock{font-size:23px} .exp-race-hud{bottom:235px}}'
].join('');
const RACE_TRANSLATIONS = {"en":{"开始挑战":"Start Trial","退出挑战":"Exit Trial","重新挑战":"Retry","成绩":"Results","关闭":"Close","准备":"Ready","倒计时":"Countdown","进行中":"Running","完赛":"Finished","已退出":"Aborted","起点":"Start","终点":"Finish","检查点 ":"Checkpoint ","检查点：--":"Checkpoint: --","最佳成绩：":"Personal best: ","尚无记录":"No record","已通过 ":"Passed ","本次成绩：":"This run: ","无已完成成绩":"No completed run","个人最佳：":"Personal best: ","同路线完赛次数：":"Finished attempts: ","比赛结果":"Results","分段用时":"Split","累计用时":"Elapsed","检查点":"Checkpoint"," · ":" · ","挑战完成":"Trial complete","出发！":"Go!","请先到达起点检查范围":"Move into the start zone","请在起点附近进入驾驶模式，点击开始倒计时":"Drive near the start, then press Start","已手动退出":"Trial exited","倒计时中离开起点，已取消倒计时":"Left start zone during countdown","检测到异常位置跳变，挑战中止":"Unusual position jump: trial aborted","切换离开驾驶模式，挑战中止":"Leaving Drive mode aborted the trial","摄影模式不参与计时挑战":"Photo mode aborted the trial"},"ja":{"开始挑战":"挑戦開始","退出挑战":"終了","重新挑战":"再挑戦","成绩":"結果","关闭":"閉じる","准备":"準備","倒计时":"カウントダウン","进行中":"走行中","完赛":"完走","已退出":"中止","起点":"スタート","终点":"ゴール","检查点 ":"チェックポイント ","检查点：--":"チェックポイント：--","最佳成绩：":"自己ベスト：","尚无记录":"記録なし","已通过 ":"通過 ","本次成绩：":"今回の記録：","无已完成成绩":"完走記録なし","个人最佳：":"自己ベスト：","同路线完赛次数：":"完走回数：","比赛结果":"レース結果","分段用时":"区間タイム","累计用时":"累計タイム","检查点":"チェックポイント","挑战完成":"完走しました","出发！":"スタート！","请先到达起点检查范围":"スタート地点へ移動してください","请在起点附近进入驾驶模式，点击开始倒计时":"スタート付近で走行モードに入り開始を押してください","已手动退出":"中止しました"},"ko":{"开始挑战":"도전 시작","退出挑战":"도전 종료","重新挑战":"다시 도전","成绩":"결과","关闭":"닫기","准备":"준비","倒计时":"카운트다운","进行中":"진행 중","完赛":"완주","已退出":"중단","起点":"출발점","终点":"도착점","检查点 ":"체크포인트 ","检查点：--":"체크포인트: --","最佳成绩：":"최고 기록: ","尚无记录":"기록 없음","已通过 ":"통과 ","本次成绩：":"이번 기록: ","无已完成成绩":"완주 기록 없음","个人最佳：":"최고 기록: ","同路线完赛次数：":"완주 횟수: ","比赛结果":"레이스 결과","分段用时":"구간 기록","累计用时":"누적 기록","检查点":"체크포인트","挑战完成":"완주했습니다","出发！":"출발!","请先到达起点检查范围":"출발 지점으로 이동하세요","请在起点附近进入驾驶模式，点击开始倒计时":"출발 지점에서 주행 모드로 시작하세요","已手动退出":"도전 중단"}};
function raceText(value){return RACE_TRANSLATIONS[(document.documentElement.lang||'zh').slice(0,2)]?.[value]||value;}
function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=raceText(text);return el;}
export class ExpeditionRaceUI{
 constructor({race,getPosition}){
  this.race=race;this.getPosition=getPosition;this.dismissed=false;
  const css=node('style');css.textContent=CSS;document.head.append(css);
  this.root=node('section','exp-race-hud');this.root.hidden=true;this.root.setAttribute('aria-label','Lunar Expeditions time trial');
  const head=node('div','race-head');this.title=node('span','race-title');this.state=node('span','race-sub');head.append(this.title,this.state);
  this.closeHud=node('button',null,'×');this.closeHud.type='button';
  this.closeHud.title='关闭比赛面板';this.closeHud.setAttribute('aria-label','关闭比赛面板');
  this.closeHud.style.cssText='padding:0 6px;min-width:25px;font-size:19px;line-height:1.3;background:transparent;border:0;color:#d9e4df';
  this.closeHud.addEventListener('click',()=>this.dismiss());
  head.append(this.closeHud);
  this.clock=node('div','race-clock','00:00.00');this.next=node('div','race-sub');this.best=node('div','race-sub');this.msg=node('div','race-message');
  const actions=node('div','race-actions');
  this.start=node('button',null,'开始挑战');this.start.addEventListener('click',()=>{
   this.race.beginCountdown(this.getPosition(),performance.now());this.render();});
  this.abort=node('button',null,'退出挑战');this.abort.addEventListener('click',()=>{this.race.abort('已手动退出');this.render();});
  this.retry=node('button',null,'重新挑战');this.retry.addEventListener('click',()=>{this.race.prepare(this.race.route);this.resetDismissed();this.render();});
  this.resultsButton=node('button',null,'成绩');this.resultsButton.addEventListener('click',()=>this.showResults());
  actions.append(this.start,this.abort,this.retry,this.resultsButton);
  this.root.append(head,this.clock,this.next,this.best,this.msg,actions);document.body.append(this.root);
  this.shade=node('div','exp-race-shade');this.shade.hidden=true;this.modal=node('div','exp-race-results');this.modal.hidden=true;
  this.shade.addEventListener('click',()=>this.hideResults());
  window.addEventListener('lunar-language-changed',()=>this.renderLanguage());

  const top=node('div');this.summary=node('div');this.table=node('table');const close=node('button',null,'关闭');close.addEventListener('click',()=>this.hideResults());
   this.historyList=node('div');top.append(this.summary,this.table,this.historyList,close);this.modal.append(top);document.body.append(this.shade,this.modal);
   this.renderLanguage();
 }
 renderLanguage(){
  this.start.textContent=raceText('开始挑战');
  this.abort.textContent=raceText('退出挑战');
  this.retry.textContent=raceText('重新挑战');
  this.resultsButton.textContent=raceText('成绩');
  this.closeHud.title=raceText('关闭');this.closeHud.setAttribute('aria-label',raceText('关闭'));
  this.modal.querySelector('button').textContent=raceText('关闭');
  this.render();
 }
 resetDismissed(){this.dismissed=false;}
 dismiss(){
  if(this.race.phase!=='finished'&&this.race.phase!=='aborted')return;
  this.dismissed=true;this.root.hidden=true;this.hideResults();
 }
 setVisible(visible){this.root.hidden=!(visible&&this.race.route&&!this.dismissed);if(!visible)this.hideResults();}
 render(){
  const race=this.race;if(!race.route||this.root.hidden)return;
  const phase=race.phase;
  this.title.textContent=race.route.name;
  this.state.textContent=raceText({ready:'准备',countdown:'倒计时',running:'进行中',finished:'完赛',aborted:'已退出'}[phase]||'--');
  this.clock.textContent=formatRaceTime(race.elapsedMs);
  const cp=race.nextPoint();const geo=this.getPosition();
  if(cp&&geo){
   const en=geodeticOffsetMeters(geo.lat,geo.lon,cp.lat,cp.lon);
   const dist=Math.hypot(en.east,en.north),angle=((Math.atan2(en.east,en.north)*180/Math.PI)%360+360)%360;
   this.next.textContent=(phase==='ready'||phase==='countdown'?raceText('起点'):cp.type==='finish'?raceText('终点'):raceText('检查点 ')+race.currentIndex+'/'+(race.required.length-1))+
    ' · '+(dist>=1000?(dist/1000).toFixed(2)+' km':Math.round(dist)+' m')+' · '+Math.round(angle)+'°';
  }else this.next.textContent=raceText('检查点：--');
  const best=race.best();this.best.textContent=raceText('最佳成绩：')+(best?formatRaceTime(best.elapsedMs):raceText('尚无记录'))+
   (phase==='running'?' · '+raceText('已通过 ')+race.splits.length+'/'+(race.required.length-1):'');
  this.msg.textContent=race.message.startsWith('倒计时 ')?raceText('倒计时')+' '+race.message.slice(4):raceText(race.message);
  this.closeHud.hidden=phase!=='finished'&&phase!=='aborted';
  this.start.hidden=phase!=='ready';this.abort.hidden=phase==='finished'||phase==='aborted';
  this.retry.hidden=phase!=='finished'&&phase!=='aborted';
  this.resultsButton.disabled=!race.best();
 }
 showResults(result=this.race.lastResult){
  if(!this.race.route)return;const best=this.race.best();const current=result||best;
  this.summary.replaceChildren();this.table.replaceChildren();
  this.summary.append(node('h2',null,'Lunar Expeditions · '+raceText('比赛结果')),
    node('div',null,this.race.route.name),
    node('div',null,raceText('本次成绩：')+(result?formatRaceTime(result.elapsedMs):raceText('无已完成成绩'))),
    node('div',null,raceText('个人最佳：')+(best?formatRaceTime(best.elapsedMs):raceText('尚无记录'))),
    node('div',null,raceText('同路线完赛次数：')+this.race.results().length));
  if(current){
   const h=node('tr');for(const s of [raceText('检查点'),raceText('分段用时'),raceText('累计用时')])h.append(node('th',null,s));this.table.append(h);
   for(const s of current.splits){const row=node('tr');for(const text of [s.name,formatRaceTime(s.segmentMs),formatRaceTime(s.elapsedMs)])row.append(node('td',null,text));this.table.append(row);}
  }
  this.historyList.replaceChildren();
  const ranked=this.race.results().slice(0,5);
  if(ranked.length){
   this.historyList.append(node('strong',null,'Top 5 · Personal Records'));
   const historyTable=node('table');
   const head=node('tr');for(const title of ['#','Date','Time'])head.append(node('th',null,title));historyTable.append(head);
   ranked.forEach((run,i)=>{
    const row=node('tr');
    for(const value of [String(i+1),String(run.finishedAt||'').slice(0,10),formatRaceTime(run.elapsedMs)])row.append(node('td',null,value));
    historyTable.append(row);
   });
   this.historyList.append(historyTable);
  }
  this.shade.hidden=false;this.modal.hidden=false;
 }
 hideResults(){this.shade.hidden=true;this.modal.hidden=true;}
}
