import { D2R, clamp, vadd, vcross, vdot, vlen, vnorm, vsub } from '../math/vec.js';
import { Mesh, cleanFaces, compact } from '../mesh/Mesh.js';

/* ================= Mesh import helpers ================= */
export function parseSTL(buf){
  const dv=new DataView(buf);const pos=[];
  if(buf.byteLength>=84){const n=dv.getUint32(80,true);if(84+n*50===buf.byteLength){for(let i=0;i<n;i++){const o=84+i*50+12;for(let k=0;k<9;k++)pos.push(dv.getFloat32(o+k*4,true));}return new Float32Array(pos);}}
  const txt=new TextDecoder().decode(buf);const re=/vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;let m;while((m=re.exec(txt)))pos.push(+m[1],+m[2],+m[3]);
  return new Float32Array(pos);
}
export function meshFromTris(pos){
  const n=pos.length/3;let mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<n;i++)for(let k=0;k<3;k++){const x=pos[i*3+k];if(x<mn[k])mn[k]=x;if(x>mx[k])mx[k]=x;}
  const tol=Math.max(vlen(vsub(mx,mn))*1e-6,1e-9);const h=new Map(),v=[],f=[];
  const id=i=>{const p=[pos[i*3],pos[i*3+1],pos[i*3+2]];const k=p.map(x=>Math.round(x/tol)).join(',');let j=h.get(k);if(j===undefined){j=v.length;h.set(k,j);v.push(p);}return j;};
  for(let t=0;t<n/3;t++){const a=id(t*3),b=id(t*3+1),c=id(t*3+2);if(a!==b&&b!==c&&a!==c)f.push([a,b,c]);}
  const m=new Mesh(v,f);dedupeFaces(m);cleanFaces(m);compact(m);return m;
}
function dedupeFaces(m){const seen=new Set();m.f=m.f.filter(f=>{const k=[...f].sort((a,b)=>a-b).join(',');if(seen.has(k))return false;seen.add(k);return true;});m.touch();}
export function quadify(m){
  const t=m.topo(),cands=[];
  t.edges.forEach(([a,b],e)=>{const fs=t.eFaces[e];if(fs.length!==2)return;const A=t.half.get(a+'>'+b),B=t.half.get(b+'>'+a);if(A===undefined||B===undefined||A===B)return;
    if(m.f[A].length!==3||m.f[B].length!==3)return;const fa=m.f[A],fb=m.f[B],ia=fa.indexOf(b),ib=fb.indexOf(a);
    const q=[...fa.slice(ia),...fa.slice(0,ia),...[...fb.slice(ib),...fb.slice(0,ib)].slice(1,-1)];if(new Set(q).size!==4)return;
    const n1=m.faceNormal(A),n2=m.faceNormal(B),flat=vdot(n1,n2);if(flat<0.8)return;const n=vnorm(vadd(n1,n2));let dev=0;
    for(let i=0;i<4;i++){const c=m.v[q[i]],nx=vsub(m.v[q[(i+1)%4]],c),pv=vsub(m.v[q[(i+3)%4]],c);if(vdot(vcross(nx,pv),n)<=0)return;
      const ang=Math.acos(clamp(vdot(vnorm(nx),vnorm(pv)),-1,1))/D2R;dev=Math.max(dev,Math.abs(ang-90));}
    cands.push({A,B,q,score:flat-dev/90});});
  cands.sort((x,y)=>y.score-x.score);const used=new Set(),rm=new Set();
  for(const c of cands){if(used.has(c.A)||used.has(c.B))continue;used.add(c.A);used.add(c.B);m.f[c.A]=c.q;rm.add(c.B);}
  m.f=m.f.filter((_,i)=>!rm.has(i));m.touch();return m;
}
