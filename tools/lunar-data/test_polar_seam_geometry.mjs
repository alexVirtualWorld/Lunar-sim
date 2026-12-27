import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { LunarTerrainManager } from '../../src/terrain/LunarTerrainManager.js';
import { APP_CONFIG } from '../../src/config.js';

const root=process.cwd();
global.fetch=async function(url){ const su=String(url); const rel=su.startsWith('/')?su.slice(1):su; const p=path.join(root,'public',rel); try{ const buf=await fs.readFile(p); return {ok:true,status:200,async json(){return JSON.parse(buf.toString('utf8'));},async arrayBuffer(){return buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);}};}catch(err){return {ok:false,status:404,async json(){throw err;},async arrayBuffer(){throw err;}};} };

async function test(lat,lon){
  const scene=new THREE.Scene();
  const material=new THREE.MeshBasicMaterial();
  const origin={east:0,north:0,version:0};
  const cfg={...APP_CONFIG.terrain,farRadius:58000,renderSegments:[8,8,12,16,24,24,24,24,24]};
  const terrain=new LunarTerrainManager({scene,material,floatingOrigin:origin,config:cfg});
  await terrain.activateAt(lat,lon);
  const strip=terrain.transitionStrip;
  if(!strip) throw new Error('transition strip missing at '+lat+','+lon);
  const gp=strip.mesh.geometry.attributes.geoCoord;
  let missing=0, minLat=999, maxLat=-999;
  for(let i=0;i<gp.count;i++){ const la=gp.getX(i), lo=gp.getY(i); minLat=Math.min(minLat,la); maxLat=Math.max(maxLat,la); if(!Number.isFinite(terrain.loader.sampleHeightGeoSync(la,lo))) missing++; }
  if(missing) throw new Error('strip has '+missing+' uncached height samples');

  let badPolar=0,badGlobal=0, polarTris=0, globalTris=0;
  for(const tt of terrain.active.values()){
    const block=terrain.loader.blocks.get(tt.tile.blockId);
    const geo=tt.mesh.geometry.attributes.geoCoord; const idx=tt.mesh.geometry.index.array;
    const isPolar=terrain.loader.isPolarBlock(block);
    const boundaryNorth=!isPolar && Math.abs((block.bounds?.north??0)-60)<1e-9;
    const boundarySouth=!isPolar && Math.abs((block.bounds?.south??0)+60)<1e-9;
    if(!isPolar && !boundaryNorth && !boundarySouth) continue;
    for(let k=0;k<idx.length;k+=3){
      const l0=geo.getX(idx[k]), l1=geo.getX(idx[k+1]), l2=geo.getX(idx[k+2]);
      if(isPolar){ polarTris++; const north=block.projection.hemisphere==='north'; if(north && Math.min(l0,l1,l2)<59.9999) badPolar++; if(!north && Math.max(l0,l1,l2)>-59.9999) badPolar++; }
      else { globalTris++; if(boundaryNorth && Math.max(l0,l1,l2)>59.8001) badGlobal++; if(boundarySouth && Math.min(l0,l1,l2)<-59.8001) badGlobal++; }
    }
  }
  console.log('seam',lat,lon,'active',terrain.active.size,'stripVerts',gp.count,'latRange',minLat.toFixed(4),maxLat.toFixed(4),'missing',missing,'polarTris',polarTris,'badPolar',badPolar,'globalTris',globalTris,'badGlobal',badGlobal);
  if(badPolar||badGlobal) throw new Error('boundary clipping invariant failed');
}

await test(59.95,10);
await test(-59.95,10);
console.log('polar seam geometry test OK');