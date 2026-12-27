import assert from 'node:assert/strict';
import {pathToFileURL, fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('../../src/expeditions/',import.meta.url)).replaceAll('\\\\','/')+'/';
const {validateExpeditionRoute,newExpeditionId,normalizeDraftPoint}=await import(pathToFileURL(base+'ExpeditionStore.js').href);
const legacy={
  format:'lunar-sim-route',version:1,id:'south-ridge-run',name:'South Ridge Run',mode:'race',
  checkpoints:[
   {id:'start',type:'start',lat:25.7159,lon:3.1467,radiusM:50},
   {id:'cp1',type:'checkpoint',lat:25.74,lon:3.18,radiusM:50},
   {id:'finish',type:'finish',lat:25.78,lon:3.25,radiusM:50}
  ],rules:{ordered:true,laps:1,timing:'elapsed'}
};
const imported=validateExpeditionRoute(legacy);
assert.equal(imported.mode,'time-trial');
assert.equal(imported.points.length,3);
assert.equal(imported.points[1].type,'checkpoint');
assert.ok(Number.isFinite(imported.distanceM));
assert.match(newExpeditionId(),/./);
assert.equal(normalizeDraftPoint({lat:1,lon:-180}).lon,180);
console.log('PASS previous-turn JSON checkpoints format, legacy mode, ID and geographic normalization');
