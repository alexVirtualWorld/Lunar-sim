import {ExpeditionStore,normalizeDraftPoint,recordedTrackCandidates,routeLength,newExpeditionId} from './ExpeditionStore.js';
import {formatLatLon} from '../geo/LunarCoordinates.js';
const STYLE='.exp-backdrop{position:fixed;inset:0;z-index:35;background:#0009}.exp-drawer{position:fixed;right:0;top:0;bottom:0;z-index:36;width:min(430px,96vw);box-sizing:border-box;overflow:auto;background:#0b1e25f5;color:#e7f4f1;padding:16px;border-left:1px solid #59767a;font:12px/1.5 system-ui}.exp-drawer[hidden],.exp-backdrop[hidden]{display:none}.exp-drawer h3{margin:12px 0 5px}.exp-drawer input,.exp-drawer select,.exp-drawer textarea{background:#172c33;color:#e7f4f1;border:1px solid #55747a;border-radius:5px;padding:6px;min-width:0}.exp-drawer button{padding:5px 8px;font-size:11px}.exp-row{display:flex;gap:5px;align-items:center;flex-wrap:wrap;margin:5px 0}.exp-point{border:1px solid #455e61;border-radius:6px;padding:8px;margin:5px 0}.exp-scroll{overflow-y:auto;max-height:220px}.exp-row select{max-width:125px}@media(max-width:700px){.exp-drawer{top:auto;bottom:0;right:0;width:100%;height:83dvh;border-radius:13px 13px 0 0;border-top:1px solid #59767a}}';
const LOCALE_TEXT = {"en":{"远征报告":"Expedition Reports","开始远征":"Start Expedition","单人挑战":"Time Trial","成绩":"Results","Lunar Expeditions · 月球远征":"Lunar Expeditions","新路线":"New route","导出 JSON":"Export JSON","导入 JSON":"Import JSON","路线库":"Route library","编辑路线":"Edit route","自由远征":"Free Expedition","计时挑战":"Time Trial","多人拉力赛（仅配置）":"Lunar Rally (setup only)","☆ 收藏":"☆ Favorite","★ 已收藏":"★ Favorited","地图添加":"Add on map","当前选点":"Selected point","行驶轨迹转换":"From rover trail","添加 Waypoint":"Add waypoint","添加地名":"Add lunar place","添加探索 POI":"Add exploration POI","路线点":"Route points","保存":"Save","显示路线":"Show route","隐藏路线":"Hide route","尚无保存路线":"No saved routes","删除":"Delete","起点":"Start","必经检查点":"Required checkpoint","辅助导航点":"Navigation point","终点":"Finish","半径m":"Radius m","改名":"Rename","路线点名称":"Point name","路线名称":"Route name","路线描述":"Description","地名关键词":"Search lunar place","文件过大":"File too large","已导入并保存":"Imported and saved","导入失败：":"Import failed: ","已显示路线":"Showing route","路线已保存":"Route saved","保存失败：":"Save failed: ","已导出":"Exported","行驶轨迹不足":"Not enough rover trail points","历史轨迹不足":"Not enough rover trail points","最多100个路线点":"Maximum 100 points","替换路线点？":"Replace current route points?","删除路线？":"Delete route?"},"ja":{"远征报告":"探検レポート","开始远征":"探検開始","单人挑战":"タイムトライアル","成绩":"結果","Lunar Expeditions · 月球远征":"月面探検 · Lunar Expeditions","新路线":"新しいルート","导出 JSON":"JSON書き出し","导入 JSON":"JSON読み込み","路线库":"保存済みルート","编辑路线":"ルート編集","自由远征":"自由探検","计时挑战":"タイムトライアル","多人拉力赛（仅配置）":"ラリー（設定のみ）","☆ 收藏":"☆ お気に入り","★ 已收藏":"★ お気に入り済み","地图添加":"地図で追加","当前选点":"選択地点","行驶轨迹转换":"走行履歴から","添加 Waypoint":"ウェイポイントを追加","添加地名":"地名を追加","添加探索 POI":"探索POIを追加","路线点":"ルート地点","保存":"保存","显示路线":"ルート表示","隐藏路线":"ルート非表示","尚无保存路线":"保存済みルートなし","删除":"削除","起点":"スタート","必经检查点":"必須チェックポイント","辅助导航点":"補助ナビ地点","终点":"ゴール","半径m":"半径 m","改名":"名前変更","路线点名称":"地点名","路线名称":"ルート名","路线描述":"説明","地名关键词":"地名検索","已导入并保存":"読み込み保存しました","路线已保存":"保存しました","已导出":"書き出しました","删除路线？":"ルートを削除しますか？"},"ko":{"远征报告":"탐험 보고서","开始远征":"탐험 시작","单人挑战":"타임 트라이얼","成绩":"결과","Lunar Expeditions · 月球远征":"달 탐험 · Lunar Expeditions","新路线":"새 경로","导出 JSON":"JSON 내보내기","导入 JSON":"JSON 가져오기","路线库":"저장된 경로","编辑路线":"경로 편집","自由远征":"자유 탐험","计时挑战":"타임 트라이얼","多人拉力赛（仅配置）":"멀티 랠리 (설정만)","☆ 收藏":"☆ 즐겨찾기","★ 已收藏":"★ 즐겨찾기됨","地图添加":"지도에서 추가","当前选点":"선택한 지점","行驶轨迹转换":"주행 기록에서","添加 Waypoint":"웨이포인트 추가","添加地名":"지명 추가","添加探索 POI":"탐사 POI 추가","路线点":"경로 지점","保存":"저장","显示路线":"경로 표시","隐藏路线":"경로 숨기기","尚无保存路线":"저장된 경로 없음","删除":"삭제","起点":"출발점","必经检查点":"필수 체크포인트","辅助导航点":"보조 탐색점","终点":"도착점","半径m":"반경 m","改名":"이름 변경","路线点名称":"지점 이름","路线名称":"경로 이름","路线描述":"설명","地名关键词":"지명 검색","已导入并保存":"가져오기 및 저장 완료","路线已保存":"경로 저장됨","已导出":"내보냈습니다","删除路线？":"경로를 삭제할까요?"}};
function localText(value){return LOCALE_TEXT[(document.documentElement.lang||"zh").slice(0,2)]?.[value] || value;}
function el(tag,text='',className=''){const e=document.createElement(tag);e.textContent=localText(text);e.className=className;if(LOCALE_TEXT.en[text])e.dataset.expeditionText=text;return e;}
function btn(name,fn){const b=el('button',name);b.type='button';b.addEventListener('click',fn);return b;}
export class ExpeditionEditor {
 constructor({browse,exploration,getCatalog,onTimeTrial=null,onResults=null,onFreeExpedition=null,onFreeReport=null}){
  this.browse=browse;this.exploration=exploration;this.getCatalog=getCatalog;this.onTimeTrial=onTimeTrial;this.onResults=onResults;this.onFreeExpedition=onFreeExpedition;this.onFreeReport=onFreeReport;
  this.store=new ExpeditionStore();this.draft=this.blank();this.opened=false;this.picking=false;
  const style=el('style');style.textContent=STYLE;document.head.append(style);
  this.backdrop=el('div','','exp-backdrop');this.panel=el('aside','','exp-drawer');
  this.panel.setAttribute('role','dialog');this.panel.setAttribute('aria-modal','true');this.panel.setAttribute('aria-label','Lunar Expeditions');
  document.body.append(this.backdrop,this.panel);
  this.backdrop.addEventListener('click',()=>this.close());
  const header=el('div','','exp-row');header.append(el('h2','Lunar Expeditions · 月球远征'),btn('×',()=>this.close()));this.panel.append(header);
  const actions=el('div','','exp-row');actions.append(btn('新路线',()=>{this.draft=this.blank();this.draw();}),
    btn('导出 JSON',()=>this.export()),btn('导入 JSON',()=>this.file.click()));this.panel.append(actions);
  this.file=el('input');this.file.type='file';this.file.accept='.json,.lunarroute.json,application/json';this.file.hidden=true;this.panel.append(this.file);
  this.file.addEventListener('change',async()=>{try{const f=this.file.files[0];if(!f)return;if(f.size>131072)throw Error('文件过大');const r=this.store.import(await f.text());this.draft=structuredClone(r);this.browse.setExpeditionRoute(r);this.status('已导入并保存');this.draw();}
   catch(e){this.status('导入失败：'+e.message);}finally{this.file.value='';}});
  this.panel.append(el('h3','路线库'));this.library=el('div','','exp-scroll');this.panel.append(this.library);
  this.panel.append(el('h3','编辑路线'));this.name=el('input');this.name.type='text';this.name.maxLength=100;this.name.placeholder='路线名称';this.name.style.width='100%';this.panel.append(this.name);
  this.description=el('textarea');this.description.maxLength=500;this.description.placeholder='路线描述';this.description.style.width='100%';this.panel.append(this.description);
  this.mode=el('select');for(const [value,label] of [['free','自由远征'],['time-trial','计时挑战'],['rally','多人拉力赛（仅配置）']]){const o=el('option',label);o.value=value;this.mode.append(o);}
  const modeRow=el('div','','exp-row');modeRow.append(this.mode);this.favorite=btn('☆ 收藏',()=>{this.draft.favorite=!this.draft.favorite;this.draw(false);});modeRow.append(this.favorite);this.panel.append(modeRow);
  const add=el('div','','exp-row');add.append(btn('地图添加',()=>this.pickMap()),btn('当前选点',()=>{if(this.browse.selected)this.add({...this.browse.selected,name:'Map point',sourceType:'map'});}),btn('行驶轨迹转换',()=>this.fromTrack()));this.panel.append(add);
  const rowWp=el('div','','exp-row');this.wpSelect=el('select');rowWp.append(this.wpSelect,btn('添加 Waypoint',()=>{const w=this.exploration.waypoints.find(p=>p.id===this.wpSelect.value);if(w)this.add({...w,sourceType:'waypoint',sourceId:w.id});}));this.panel.append(rowWp);
  const rowPlace=el('div','','exp-row');this.placeQuery=el('input');this.placeQuery.type='search';this.placeQuery.placeholder='地名关键词';this.placeSelect=el('select');rowPlace.append(this.placeQuery,this.placeSelect,btn('添加地名',()=>{const feature=this.getCatalog()?.features?.find(p=>String(p.id)===this.placeSelect.value);if(feature)this.add({...feature,sourceType:'gazetteer',sourceId:String(feature.id)});}));this.panel.append(rowPlace);
  this.placeQuery.addEventListener('input',()=>this.updatePlaces());
  const poiRow=el('div','','exp-row');this.poiSelect=el('select');poiRow.append(this.poiSelect,btn('添加探索 POI',()=>{const p=this.exploration.activePOIs.find(x=>x.id===this.poiSelect.value);if(p)this.add({...p,name:p.type,sourceType:'poi',sourceId:p.id});}));this.panel.append(poiRow);
  this.length=el('h3','路线点');this.panel.append(this.length);this.points=el('div','','exp-scroll');this.points.style.maxHeight='300px';this.panel.append(this.points);
  const bottom=el('div','','exp-row');bottom.append(btn('保存',()=>this.save()),btn('显示路线',()=>{this.sync();this.browse.setExpeditionRoute(this.draft);this.status('已显示路线');}),btn('隐藏路线',()=>this.browse.setExpeditionRoute(null)));this.panel.append(bottom);
  this.message=el('div');this.message.setAttribute('role','status');this.message.style.color='#f3d58a';this.panel.append(this.message,el('small','说明：规划线仅表示点位连接，不保证可通行。比赛计时和多人房间属于下一阶段。'));
  this.panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();this.close();}});
  this.close();this.draw();this.translateUI();
  window.addEventListener('lunar-language-changed',()=>{this.draw(false);this.translateUI();});
 }
 blank(){return {format:'lunar-sim-route',version:1,id:newExpeditionId(),name:'New Expedition',description:'',mode:'free',favorite:false,createdAt:new Date().toISOString(),points:[]};}
 translateUI(){
  for(const node of this.panel.querySelectorAll('[data-expedition-text]')) node.textContent=localText(node.dataset.expeditionText);
  this.name.placeholder=localText('路线名称');
  this.description.placeholder=localText('路线描述');
  this.placeQuery.placeholder=localText('地名关键词');
 }
 status(s){this.message.textContent=localText(s);}
 sync(){this.draft.name=this.name.value.trim();this.draft.description=this.description.value;this.draft.mode=this.mode.value;}
 open(){this.opened=true;this.backdrop.hidden=false;this.panel.hidden=false;this.draw();this.name.focus();}
 close(){this.opened=false;this.backdrop.hidden=true;this.panel.hidden=true;if(this.picking){this.picking=false;this.browse.setExpeditionPickMode(false);}}
 pickMap(){this.sync();this.picking=true;this.backdrop.hidden=true;this.panel.hidden=true;this.browse.setExpeditionPickMode(true);}
 consumeMapClick(geo){if(!this.picking)return false;this.picking=false;this.browse.setExpeditionPickMode(false);this.add({...geo,name:'Map point',sourceType:'map'});this.open();return true;}
 add(p){this.sync();if(this.draft.points.length>=100)return this.status('最多100个路线点');try{this.draft.points.push(normalizeDraftPoint(p));this.fixEnds();this.draw();}catch(e){this.status(e.message);}}
 fixEnds(){const a=this.draft.points;for(let i=0;i<a.length;i++){if(i===0)a[i].type='start';else if(i===a.length-1)a[i].type='finish';else if(a[i].type==='start'||a[i].type==='finish')a[i].type='checkpoint';}}
 fromTrack(){const a=recordedTrackCandidates(this.exploration.route);if(a.length<3)return this.status('历史轨迹不足');if(this.draft.points.length&&!confirm('替换路线点？'))return;this.sync();this.draft.points=a;this.fixEnds();this.draw();}
 save(){this.sync();this.fixEnds();try{const r=this.store.upsert(this.draft);this.draft=structuredClone(r);this.browse.setExpeditionRoute(r);this.draw();this.status('路线已保存');}catch(e){this.status('保存失败：'+e.message);}}
 export(){this.sync();try{const blob=new Blob([this.store.export(this.draft)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=(this.draft.name.replace(/[^a-z0-9_-]/gi,'_')||'lunar')+'.lunarroute.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);this.status('已导出');}catch(e){this.status(e.message);}}
 updatePlaces(){const q=this.placeQuery.value.trim().toLowerCase();this.placeSelect.replaceChildren();if(q.length<2)return;for(const f of (this.getCatalog()?.features||[]).filter(x=>x.name?.toLowerCase().includes(q)).slice(0,25)){const o=el('option',f.name);o.value=f.id;this.placeSelect.append(o);}}
 draw(reset=true){
  if(reset){this.name.value=this.draft.name;this.description.value=this.draft.description;this.mode.value=this.draft.mode;}
  this.favorite.dataset.expeditionText=this.draft.favorite?'★ 已收藏':'☆ 收藏';
  this.favorite.textContent=localText(this.favorite.dataset.expeditionText);
  this.library.replaceChildren();
  for(const r of [...this.store.routes].sort((a,b)=>Number(b.favorite)-Number(a.favorite))){const row=el('div','','exp-row');row.append(btn((r.favorite?'★ ':'')+r.name,()=>{this.draft=structuredClone(r);this.browse.setExpeditionRoute(r);this.draw();}),btn('开始远征',()=>this.onFreeExpedition?.(r)),btn('远征报告',()=>this.onFreeReport?.(r)),btn('单人挑战',()=>this.onTimeTrial?.(r)),btn('成绩',()=>this.onResults?.(r)),btn('删除',()=>{if(!confirm('删除路线？'))return;this.store.remove(r.id);if(this.draft.id===r.id){this.draft=this.blank();this.browse.setExpeditionRoute(null);}this.draw();}));this.library.append(row);}
  if(!this.store.routes.length)this.library.textContent='尚无保存路线';
  const selectedWp=this.wpSelect.value;this.wpSelect.replaceChildren();for(const w of this.exploration.waypoints){const o=el('option',w.name);o.value=w.id;this.wpSelect.append(o);}this.wpSelect.value=selectedWp||this.wpSelect.options[0]?.value||'';
  const selectedPoi=this.poiSelect.value;this.poiSelect.replaceChildren();for(const p of this.exploration.activePOIs){const o=el('option',p.type);o.value=p.id;this.poiSelect.append(o);}this.poiSelect.value=selectedPoi||this.poiSelect.options[0]?.value||'';
  this.length.textContent='路线点 · '+(routeLength(this.draft.points)/1000).toFixed(2)+' km';
  this.points.replaceChildren();
  this.draft.points.forEach((p,i)=>{const div=el('div','','exp-point');div.append(el('strong',(i+1)+'. '+p.name),el('small',formatLatLon(p.lat,p.lon)+' · '+p.sourceType));const row=el('div','','exp-row');
   const select=el('select');for(const [v,s] of [['start','起点'],['checkpoint','必经检查点'],['navigation','辅助导航点'],['finish','终点']]){const o=el('option',s);o.value=v;select.append(o);}select.value=p.type;select.disabled=i===0||i===this.draft.points.length-1;select.addEventListener('change',()=>p.type=select.value);
   const radius=el('input');radius.type='number';radius.min='10';radius.max='1000';radius.value=p.radiusM;radius.title='半径（米）';radius.style.width='69px';radius.addEventListener('change',()=>{p.radiusM=Math.max(10,Math.min(1000,Number(radius.value)||50));radius.value=p.radiusM;});
   const move=(shift,label)=>{const b=btn(label,()=>{this.draft.points.splice(i,1);this.draft.points.splice(i+shift,0,p);this.fixEnds();this.draw(false);});b.disabled=i+shift<0||i+shift>=this.draft.points.length;return b;};
   row.append(select,el('small','半径m'),radius,move(-1,'↑'),move(1,'↓'),btn('改名',()=>{const n=prompt('路线点名称',p.name);if(n?.trim()){p.name=n.trim().slice(0,100);this.draw(false);}}),btn('删除',()=>{this.draft.points.splice(i,1);this.fixEnds();this.draw(false);}));div.append(row);this.points.append(div);
  });
  this.translateUI();
 }
}
