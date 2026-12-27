import assert from 'node:assert/strict';
import {pathToFileURL, fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\\\','/')+'/';
const THREE=await import(pathToFileURL(root+'node_modules/three/build/three.module.js').href);
const {
 normalizeCheckpointNavMode,checkpointNavVisibility,checkpointScreenDirection,
 CHECKPOINT_NAV_DEFAULT,CHECKPOINT_NAV_MODES
}=await import(pathToFileURL(root+'src/expeditions/ExpeditionCheckpointGuidance.js').href);
assert.deepEqual(CHECKPOINT_NAV_MODES,['minimal','standard','assisted']);
assert.equal(CHECKPOINT_NAV_DEFAULT,'standard');
assert.equal(normalizeCheckpointNavMode('nonsense'),'standard');
assert.equal(normalizeCheckpointNavMode('minimal'),'minimal');
assert.equal(checkpointNavVisibility({phase:'running',mode:'minimal',distanceM:20}).posts,false);
assert.equal(checkpointNavVisibility({phase:'running',mode:'minimal',distanceM:20}).label,false);
assert.equal(checkpointNavVisibility({phase:'running',mode:'standard',distanceM:200}).posts,true);
assert.equal(checkpointNavVisibility({phase:'running',mode:'standard',distanceM:701}).posts,false);
assert.equal(checkpointNavVisibility({phase:'running',mode:'standard',distanceM:1900}).label,true);
assert.equal(checkpointNavVisibility({phase:'running',mode:'standard',distanceM:2200}).label,false);
assert.equal(checkpointNavVisibility({phase:'running',mode:'assisted',distanceM:100}).posts,true);
assert.equal(checkpointNavVisibility({phase:'finished',mode:'assisted',distanceM:100}).posts,false);
assert.equal(checkpointNavVisibility({phase:'aborted',mode:'standard',distanceM:100}).arrow,false);
const camera=new THREE.PerspectiveCamera(60,16/9,0.1,10000);
camera.position.set(0,0,0);camera.lookAt(0,0,-1);camera.updateMatrixWorld();
let guide=checkpointScreenDirection(camera,new THREE.Vector3(100,0,-100));
assert.ok(guide.x>0.6 && guide.inFront);
guide=checkpointScreenDirection(camera,new THREE.Vector3(-100,0,-100));
assert.ok(guide.x< -0.6 && guide.inFront);
guide=checkpointScreenDirection(camera,new THREE.Vector3(0,100,-100));
assert.ok(guide.y< -0.6 && guide.inFront);
guide=checkpointScreenDirection(camera,new THREE.Vector3(0,0,100));
assert.equal(guide.inFront,false);
camera.lookAt(1,0,0);camera.updateMatrixWorld();
guide=checkpointScreenDirection(camera,new THREE.Vector3(100,0,0));
assert.equal(guide.inFront,true);
console.log('PASS checkpoint guidance modes and camera-relative screen directions');
