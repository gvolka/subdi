import { Mesh, cleanFaces, compact } from '../mesh/Mesh.js';

/* ================= OBJ / STL / ZIP ================= */
export function parseOBJ(txt){
  const v=[],f=[];for(const line of txt.split(/\r?\n/)){const p=line.trim().split(/\s+/);
    if(p[0]==='v')v.push([+p[1],+p[2],+p[3]]);
    else if(p[0]==='f'){const idx=p.slice(1).map(s=>{let i=parseInt(s.split('/')[0],10);return i<0?v.length+i:i-1;});if(idx.length>=3)f.push(idx);}}
  const m=new Mesh(v,f);cleanFaces(m);compact(m);return m;
}
export function meshToOBJ(name,P,F,offset){let s=`o ${name}\n`;const n=P.length/3;for(let i=0;i<n;i++)s+=`v ${P[i*3].toFixed(6)} ${P[i*3+1].toFixed(6)} ${P[i*3+2].toFixed(6)}\n`;
  for(const f of F)s+='f '+f.map(i=>i+1+offset).join(' ')+'\n';return s;}
