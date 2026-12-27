
import { Body, RotationAxis, GeoMoon, Libration } from 'astronomy-engine';
const d=new Date('2026-10-03T06:30:00Z');
const a=RotationAxis(Body.Moon,d), g=GeoMoon(d), l=Libration(d);
const r=[-g.x,-g.y,-g.z];
const rad=Math.PI/180;
function R1(q){q*=rad;let c=Math.cos(q),s=Math.sin(q);return [[1,0,0],[0,c,s],[0,-s,c]]}
function R3(q){q*=rad;let c=Math.cos(q),s=Math.sin(q);return [[c,s,0],[-s,c,0],[0,0,1]]}
function mv(M,v){return M.map(row=>row[0]*v[0]+row[1]*v[1]+row[2]*v[2])}
function mm(A,B){return A.map((r,i)=>B[0].map((_,j)=>r.reduce((q,x,k)=>q+x*B[k][j],0)))}
function sph(v){let R=Math.hypot(...v);return [Math.atan2(v[1],v[0])/rad,Math.asin(v[2]/R)/rad]}
const ra=a.ra*15, dec=a.dec, W=a.spin;
console.log({ra,dec,W,lib:[l.elon,l.elat]});
const vars=[
['std', R3(W),R1(90-dec),R3(90+ra)],
['signW',R3(-W),R1(90-dec),R3(90+ra)],
['signall',R3(-W),R1(-(90-dec)),R3(-(90+ra))],
['v2',R3(W),R1(-(90-dec)),R3(90+ra)],
['v3',R3(-W),R1(90-dec),R3(-(90+ra))],
];
for(const [n,A,B,C] of vars){let M=mm(mm(A,B),C); console.log(n,sph(mv(M,r)))}
