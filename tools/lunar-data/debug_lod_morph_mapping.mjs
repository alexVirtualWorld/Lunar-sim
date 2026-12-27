import fs from 'node:fs/promises'; import path from 'node:path'; import * as THREE from 'three';
import { LunarTerrainManager } from '../../src/terrain/LunarTerrainManager.js'; import { APP_CONFIG } from '../../src/config.js';
const root=process.cwd(); global.fetch=async url=>{const s=String(url),rel=s.startsWith('/')?s.slice(1):s,p=path.join(root,'public',rel);try{const b=await fs.readFile(p);return{ok:true,status:200,async json(){return JSON.parse(b.toString('utf8'));},async arrayBuffer(){return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}}}catch(e){return{ok:false,status:404,async json(){throw e},async arrayBuffer(){throw e}}}};
const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial(),origin={east:0,north:0,version:0}; const t=new LunarTerrainManager({scene,material,floatingOrigin:origin,config:APP_CONFIG.terrain}); await t.activateAt(88.26525,16.0725);
for(const tt of t.active.values()){for(const [edge,spec] of Object.entries(tt.edgeMorph||{})){
 const ml=spec.maxLod,sf=1<<(ml-tt.tile.lod),sc=1<<(ml-spec.coarse.lod); const F={x0:tt.tile.x*sf,x1:(tt.tile.x+1)*sf,y0:tt.tile.y*sf,y1:(tt.tile.y+1)*sf}; const C={x0:spec.coarse.x*sc,x1:(spec.coarse.x+1)*sc,y0:spec.coarse.y*sc,y1:(spec.coarse.y+1)*sc};
 console.log('fine',tt.tile.key,'edge',edge,'F',F,'coarse',spec.coarse.key,'coarseEdge',spec.coarseEdge,'C',C);
 for(const k of [0,Math.floor(tt.renderSegments/2),tt.renderSegments]){let tq;if(edge==='left'||edge==='right'){const ay=F.y1-(k/tt.renderSegments)*(F.y1-F.y0);tq=(C.y1-ay)/(C.y1-C.y0)}else{const ax=F.x0+(k/tt.renderSegments)*(F.x1-F.x0);tq=(ax-C.x0)/(C.x1-C.x0)}console.log(' k',k,'t',tq)}
 process.exit(0);
}}