import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { LunarTerrainManager } from '../../src/terrain/LunarTerrainManager.js';
import { APP_CONFIG } from '../../src/config.js';

const root=process.cwd();
global.fetch=async function(url){const s=String(url),rel=s.startsWith('/')?s.slice(1):s,p=path.join(root,'public',rel);try{const b=await fs.readFile(p);return{ok:true,status:200,async json(){return JSON.parse(b.toString('utf8'));},async arrayBuffer(){return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}}}catch(e){return{ok:false,status:404,async json(){throw e},async arrayBuffer(){throw e}}}};

async function run(lat,lon){
  const scene=new THREE.Scene(), material=new THREE.MeshBasicMaterial(), origin={east:0,north:0,version:0};
  const t=new LunarTerrainManager({scene,material,floatingOrigin:origin,config:APP_CONFIG.terrain});
  await t.activateAt(lat,lon);
  let offLattice=0, boundaryCount=0, skirtPairs=0;
  for(const tt of t.active.values()){
    const block=t.loader.blocks.get(tt.tile.blockId);
    const g=tt.mesh.geometry.attributes.geoCoord, p=tt.mesh.geometry.attributes.position;
    if(t.loader.isPolarBlock(block)){
      const step=360/(8*(1<<tt.tile.lod)*tt.renderSegments);
      for(let i=0;i<g.count;i++){const la=g.getX(i); if(Math.abs(Math.abs(la)-60)<1e-5){boundaryCount++; const lo=t.loader.normalizeLon(g.getY(i)); const q=lo/step; if(Math.abs(q-Math.round(q))>1e-4)offLattice++;}}
    } else {
      const isNorth=Math.abs((block.bounds?.north??0)-60)<1e-9;
      const isSouth=Math.abs((block.bounds?.south??0)+60)<1e-9;
      if(!isNorth&&!isSouth)continue;
      const m=new Map();
      for(let i=0;i<g.count;i++){const la=g.getX(i); if((isNorth&&Math.abs(la-60)>1e-6)||(isSouth&&Math.abs(la+60)>1e-6))continue; const key=g.getY(i).toFixed(7); const arr=m.get(key)||[]; arr.push(p.getY(i)); m.set(key,arr);}
      for(const arr of m.values()) if(arr.length>1 && Math.max(...arr)-Math.min(...arr)>1) skirtPairs++;
    }
  }
  console.log('verify',lat,lon,'polarBoundaryVerts',boundaryCount,'offLattice',offLattice,'sldemProviderEdgeSkirtPairs',skirtPairs);
  if(offLattice||skirtPairs) throw new Error('canonical seam invariant failed');
}

await run(59.95,10); await run(-59.95,10);
console.log('canonical seam mesh verification OK');