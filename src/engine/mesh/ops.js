import { ekey, eparse, vadd, vcross, vdist2, vlerp, vmul, vnorm, vsub } from '../math/vec.js';
import { Mesh, cleanFaces, compact, pruneCreases } from './Mesh.js';
import { ccSubdivide, meshFlat } from './subdivide.js';

/* ================= Topology operations ================= */
function extrudeRegion(m,sel,dist){
  const t=m.topo(),nmap=new Map(),nacc=new Map();
  for(const fi of sel){const fn=m.faceNormal(fi);for(const v of m.f[fi]){if(!nmap.has(v)){nmap.set(v,m.v.length);m.v.push(m.v[v].slice());nacc.set(v,[0,0,0]);}nacc.set(v,vadd(nacc.get(v),fn));}}
  const sides=[],newC=new Set(m.creases);
  for(const fi of sel){const f=m.f[fi],n=f.length;for(let i=0;i<n;i++){const a=f[i],b=f[(i+1)%n];const tw=t.half.get(b+'>'+a);const border=tw===undefined||!sel.has(tw);
    if(border)sides.push([a,b,nmap.get(b),nmap.get(a)]);
    const k=ekey(a,b);if(m.creases.has(k)){newC.add(ekey(nmap.get(a),nmap.get(b)));if(!border)newC.delete(k);}}}
  m.creases=newC;
  for(const fi of sel)m.f[fi]=m.f[fi].map(v=>nmap.get(v));
  for(const s of sides)m.f.push(s);
  for(const [v,ni] of nmap){const n=vnorm(nacc.get(v));m.v[ni]=vadd(m.v[ni],vmul(n,dist));}
  m.touch();
}
export const Ops={
  extrudeFaces(m,fset,dist,indiv){const faces=[...fset];if(!faces.length)return null;
    (indiv?faces.map(f=>[f]):[faces]).forEach(g=>extrudeRegion(m,new Set(g),dist));compact(m);return new Set(faces);},
  extrudeEdges(m,keys,dist){
    const t=m.topo(),nmap=new Map(),dirs=new Map(),out=new Set(),todo=[];
    for(const k of keys){const e=t.emap.get(k);if(e===undefined||t.eFaces[e].length!==1)continue;const [x,y]=eparse(k);
      const fi=t.eFaces[e][0];const [a,b]=t.half.get(x+'>'+y)===fi?[x,y]:[y,x];
      const d=vnorm(vcross(vsub(m.v[b],m.v[a]),m.faceNormal(fi)));
      for(const v of [a,b]){if(!nmap.has(v)){nmap.set(v,m.v.length);m.v.push(m.v[v].slice());dirs.set(v,[0,0,0]);}dirs.set(v,vadd(dirs.get(v),d));}
      todo.push([a,b]);}
    if(!todo.length)return null;
    for(const [a,b] of todo){m.f.push([b,a,nmap.get(a),nmap.get(b)]);out.add(ekey(nmap.get(a),nmap.get(b)));}
    for(const [v,ni] of nmap)m.v[ni]=vadd(m.v[ni],vmul(vnorm(dirs.get(v)),dist));
    m.touch();return out;},
  inset(m,fset,amt){
    for(const fi of fset){const f=m.f[fi],n=f.length,c=m.faceCenter(fi),nw=f.map(v=>{m.v.push(vlerp(m.v[v],c,amt));return m.v.length-1;});
      m.f[fi]=nw;for(let i=0;i<n;i++){const j=(i+1)%n;m.f.push([f[i],f[j],nw[j],nw[i]]);}}
    m.touch();return new Set(fset);},
  poke(m,fset){const out=new Set();
    for(const fi of fset){const f=m.f[fi],n=f.length;m.v.push(m.faceCenter(fi));const c=m.v.length-1;
      m.f[fi]=[f[0],f[1],c];out.add(fi);for(let i=1;i<n;i++){m.f.push([f[i],f[(i+1)%n],c]);out.add(m.f.length-1);}}
    m.touch();return out;},
  edgeRing(m,key){
    const t=m.topo(),[x,y]=eparse(key),recs=[],seen=new Set();
    const walk=(fi,a,b)=>{while(fi!==undefined&&!seen.has(fi)){const f=m.f[fi];if(f.length!==4)return false;const i=f.indexOf(a);if(f[(i+1)%4]!==b)return false;
      const c=f[(i+2)%4],d=f[(i+3)%4];seen.add(fi);recs.push({fi,a,b,c,d});fi=t.half.get(d+'>'+c);a=d;b=c;}return fi!==undefined&&seen.has(fi);};
    const f1=t.half.get(x+'>'+y),f2=t.half.get(y+'>'+x);
    let closed=false;if(f1!==undefined)closed=walk(f1,x,y);if(!closed&&f2!==undefined)walk(f2,y,x);
    return recs;},
  ringKeys(m,key){const s=new Set([key]);for(const r of Ops.edgeRing(m,key)){s.add(ekey(r.a,r.b));s.add(ekey(r.c,r.d));}return s;},
  loopKeys(m,key){
    const t=m.topo(),res=new Set([key]),[a0,b0]=eparse(key);
    const step=(a,b)=>{for(let g=0;g<100000;g++){const ei=t.emap.get(ekey(a,b));const fs=new Set(t.eFaces[ei]);const c=[];
      for(const e of t.vEdges[b]){const [p,q]=t.edges[e];const o=p===b?q:p;if(o===a)continue;if(t.eFaces[e].some(f=>fs.has(f)))continue;c.push(o);}
      const val=t.vEdges[b].length,bnd=t.vEdges[b].some(e=>t.eFaces[e].length===1);
      if(c.length!==1||(!bnd&&val!==4)||(bnd&&val!==3))break;const k=ekey(b,c[0]);if(res.has(k))break;res.add(k);a=b;b=c[0];}};
    step(a0,b0);step(b0,a0);return res;},
  insertLoop(m,key){
    const recs=Ops.edgeRing(m,key);if(!recs.length)return null;
    const orig=m.f.length,mids=new Map(),ring=new Set(),out=new Set();
    const mid=(a,b)=>{const k=ekey(a,b);let i=mids.get(k);if(i===undefined){i=m.v.length;m.v.push(vlerp(m.v[a],m.v[b],.5));mids.set(k,i);
      if(m.creases.has(k)){m.creases.delete(k);m.creases.add(ekey(a,i));m.creases.add(ekey(i,b));}}return i;};
    for(const r of recs){const p=mid(r.a,r.b),q=mid(r.c,r.d);ring.add(r.fi);m.f[r.fi]=[r.a,p,q,r.d];m.f.push([p,r.b,r.c,q]);out.add(ekey(p,q));}
    for(let fi=0;fi<orig;fi++){if(ring.has(fi))continue;const f=m.f[fi],n=f.length,o=[];
      for(let i=0;i<n;i++){const a=f[i],b=f[(i+1)%n];o.push(a);const k=ekey(a,b);if(mids.has(k))o.push(mids.get(k));}if(o.length!==n)m.f[fi]=o;}
    m.touch();return out;},
  deleteFaces(m,fset){m.f=m.f.filter((_,i)=>!fset.has(i));compact(m);return new Set();},
  mergeGroups(m,groups){
    const rep=Array.from({length:m.v.length},(_,i)=>i);const reps=[];
    for(const g of groups){if(g.length<2)continue;let c=[0,0,0];for(const v of g)c=vadd(c,m.v[v]);m.v[g[0]]=vmul(c,1/g.length);for(const v of g)rep[v]=g[0];reps.push(g[0]);}
    m.f=m.f.map(f=>f.map(i=>rep[i]));const nc=new Set();for(const k of m.creases){const [a,b]=eparse(k);if(rep[a]!==rep[b])nc.add(ekey(rep[a],rep[b]));}m.creases=nc;
    cleanFaces(m);const map=compact(m);return new Set(reps.map(r=>map[r]).filter(x=>x>=0));},
  unionGroups(n,pairs){const p=Array.from({length:n},(_,i)=>i);const fd=x=>{while(p[x]!==x){p[x]=p[p[x]];x=p[x];}return x;};
    const used=new Set();for(const [a,b] of pairs){used.add(a);used.add(b);p[fd(a)]=fd(b);}
    const g=new Map();for(const v of used){const r=fd(v);if(!g.has(r))g.set(r,[]);g.get(r).push(v);}return [...g.values()];},
  weld(m,verts,tol){
    const list=verts?[...verts]:m.v.map((_,i)=>i);const h=new Map(),key=p=>p.map(x=>Math.round(x/tol)).join(',');
    for(const i of list){const k=key(m.v[i]);if(!h.has(k))h.set(k,[]);h.get(k).push(i);}
    const pairs=[];for(const i of list){const b=m.v[i].map(x=>Math.round(x/tol));
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){const l=h.get((b[0]+dx)+','+(b[1]+dy)+','+(b[2]+dz));if(l)for(const j of l)if(j>i&&vdist2(m.v[i],m.v[j])<=tol*tol)pairs.push([i,j]);}}
    if(!pairs.length)return null;return Ops.mergeGroups(m,Ops.unionGroups(m.v.length,pairs));},
  dissolveEdges(m,keys){
    const touched=new Set();let did=false;
    for(const k of keys){const [x,y]=eparse(k);const t=m.topo();const f1=t.half.get(x+'>'+y),f2=t.half.get(y+'>'+x);
      if(f1===undefined||f2===undefined||f1===f2)continue;
      const A=m.f[f1],B=m.f[f2];const ia=A.indexOf(y),ib=B.indexOf(x);
      const ra=[...A.slice(ia),...A.slice(0,ia)],rb=[...B.slice(ib),...B.slice(0,ib)];// ra starts y ... ends x ; rb starts x ... ends y
      const merged=[...ra,...rb.slice(1,-1)];
      if(new Set(merged).size!==merged.length)continue;
      m.f[f1]=merged;m.f.splice(f2,1);m.creases.delete(k);touched.add(x);touched.add(y);m.touch();did=true;}
    if(!did)return null;
    // remove valence-2 interior verts left behind
    const t=m.topo();const rm=new Set();for(const v of touched){if(t.vEdges[v].length===2&&t.vFaces[v].length===2)rm.add(v);}
    if(rm.size){m.f=m.f.map(f=>f.filter(v=>!rm.has(v)));}
    cleanFaces(m);compact(m);return new Set();},
  dissolveVerts(m,verts){
    let t=m.topo();const del=new Set();const interior=[];
    for(const v of verts){t.vFaces[v].forEach(f=>del.add(f));const bnd=t.vEdges[v].some(e=>t.eFaces[e].length===1);if(!bnd)interior.push(v);}
    // capture outline loops of deleted interior regions
    const nb=new Set();for(const v of interior)for(const e of t.vEdges[v]){const [a,b]=t.edges[e];nb.add(a===v?b:a);}
    const oldB=new Set();for(const l of boundaryLoops(m))for(let i=0;i<l.length;i++)oldB.add(l[i]+'>'+l[(i+1)%l.length]);
    m.f=m.f.filter((_,i)=>!del.has(i));m.touch();
    const loops=boundaryLoops(m).filter(l=>l.some(v=>nb.has(v))&&!l.some((v,i)=>oldB.has(v+'>'+l[(i+1)%l.length])));
    for(const l of loops){if(l.length>=3&&interior.length)m.f.push(l.slice().reverse());}
    cleanFaces(m);compact(m);return new Set();},
  fillHoles(m,keys){
    const loops=boundaryLoops(m);const out=new Set();
    for(const l of loops){let ok=!keys;if(keys){for(let i=0;i<l.length&&!ok;i++){if(keys.has(ekey(l[i],l[(i+1)%l.length])))ok=true;}}
      if(ok){m.f.push(l.slice().reverse());out.add(m.f.length-1);}}
    m.touch();return out.size?out:null;},
  bridgeLoops(m,p,q){ // p,q = face-like vertex cycles; boundary after removal has reversed orientation
    const n=p.length;let best=0,bd=Infinity;
    for(let off=0;off<n;off++){let s=0;for(let i=0;i<n;i++)s+=vdist2(m.v[p[i]],m.v[q[((off-i)%n+n)%n]]);if(s<bd){bd=s;best=off;}}
    const out=new Set();for(let i=0;i<n;i++){const qa=q[((best-i-1)%n+n)%n],qb=q[((best-i)%n+n)%n];m.f.push([p[i],p[(i+1)%n],qa,qb]);out.add(m.f.length-1);}
    return out;},
  bridgeFaces(m,fset){const fs=[...fset];if(fs.length!==2)throw 'Select exactly two faces';const [a,b]=fs;const p=m.f[a],q=m.f[b];
    if(p.length!==q.length)throw 'Faces need the same number of edges';
    m.f=m.f.filter((_,i)=>i!==a&&i!==b);Ops.bridgeLoops(m,p,q);compact(m);return new Set();},
  bridgeEdges(m,keys){
    const t=m.topo(),next=new Map();
    for(const k of keys){const [x,y]=eparse(k);if(t.half.has(x+'>'+y)&&!t.half.has(y+'>'+x))next.set(x,y);else if(t.half.has(y+'>'+x)&&!t.half.has(x+'>'+y))next.set(y,x);}
    if(next.size<2)throw 'Select boundary edges on two open borders';
    const prev=new Map();for(const [a,b] of next)prev.set(b,a);
    const used=new Set(),chains=[];
    for(const [a] of next){if(used.has(a)||prev.has(a))continue;const c=[a];used.add(a);let v=a;while(next.has(v)){v=next.get(v);c.push(v);if(used.has(v))break;used.add(v);}chains.push({c,closed:false});}
    for(const [a] of next){if(used.has(a))continue;const c=[a];used.add(a);let v=next.get(a);while(v!==a&&!used.has(v)){c.push(v);used.add(v);v=next.get(v);}chains.push({c,closed:true});}
    if(chains.length!==2)throw 'Selection must form exactly two edge chains';
    const [A,B]=chains;
    if(A.closed&&B.closed){if(A.c.length!==B.c.length)throw 'Loops need equal edge counts';const out=Ops.bridgeLoops(m,A.c.slice().reverse(),B.c.slice().reverse());m.touch();return new Set();}
    if(A.closed||B.closed)throw 'Cannot bridge an open chain to a closed loop';
    const a=A.c,c=B.c,n=a.length-1;if(c.length-1!==n)throw 'Chains need equal edge counts';
    for(let i=0;i<n;i++)m.f.push([a[i+1],a[i],c[n-i],c[n-i-1]]);m.touch();return new Set();},
  connect(m,verts){let did=false;const nf=m.f.length;
    for(let fi=0;fi<nf;fi++){const f=m.f[fi],n=f.length;const idx=[];f.forEach((v,i)=>{if(verts.has(v))idx.push(i);});
      if(idx.length<2)continue;let pr=null;
      for(let x=0;x<idx.length&&!pr;x++)for(let y=x+1;y<idx.length&&!pr;y++){const i=idx[x],j=idx[y];if(j-i>1&&!(i===0&&j===n-1))pr=[i,j];}
      if(!pr)continue;const [i,j]=pr;m.f[fi]=f.slice(i,j+1);m.f.push([...f.slice(j),...f.slice(0,i+1)]);did=true;}
    m.touch();return did?new Set(verts):null;},
  flip(m,fset){m.f.forEach((f,i)=>{if(!fset||fset.has(i))f.reverse();});m.touch();},
  subdivideCage(m){const {P,sharp}=meshFlat(m);const r=ccSubdivide(P,m.f,sharp,null);const N=r.P.length/3;
    m.v=[];for(let i=0;i<N;i++)m.v.push([r.P[i*3],r.P[i*3+1],r.P[i*3+2]]);m.f=r.F;m.creases=new Set();
    if(r.sharp)for(const k of r.sharp)m.creases.add(ekey(Math.floor(k/N),k%N));m.touch();},
  symmetrize(m,axis,tol){
    let pos=0,neg=0;m.f.forEach((_,i)=>{const c=m.faceCenter(i)[axis];if(c>tol)pos++;else if(c<-tol)neg++;});const s=pos>=neg?1:-1;
    m.f=m.f.filter((f,i)=>s*m.faceCenter(i)[axis]>-tol&&!f.every(v=>Math.abs(m.v[v][axis])<tol));compact(m);
    m.v.forEach(p=>{if(Math.abs(p[axis])<tol*2)p[axis]=0;});
    const n=m.v.length,mi=new Int32Array(n);
    for(let i=0;i<n;i++){if(m.v[i][axis]===0)mi[i]=i;else{const q=m.v[i].slice();q[axis]=-q[axis];mi[i]=m.v.length;m.v.push(q);}}
    const fl=m.f.length;for(let i=0;i<fl;i++)m.f.push(m.f[i].map(v=>mi[v]).reverse());
    for(const k of [...m.creases]){const [a,b]=eparse(k);m.creases.add(ekey(mi[a],mi[b]));}
    m.touch();},
  components(m){const pairs=[];m.f.forEach(f=>{for(let i=1;i<f.length;i++)pairs.push([f[0],f[i]]);});
    const groups=Ops.unionGroups(m.v.length,pairs);const vg=new Map();groups.forEach((g,i)=>g.forEach(v=>vg.set(v,i)));
    const out=groups.map(()=>[]);m.f.forEach((f,i)=>out[vg.get(f[0])].push(i));return out.filter(x=>x.length);},
  subMesh(m,faces){const map=new Map(),v=[],f=[];for(const fi of faces){f.push(m.f[fi].map(i=>{if(!map.has(i)){map.set(i,v.length);v.push(m.v[i].slice());}return map.get(i);}));}
    const c=[];for(const k of m.creases){const [a,b]=eparse(k);if(map.has(a)&&map.has(b))c.push(ekey(map.get(a),map.get(b)));}const r=new Mesh(v,f,c);pruneCreases(r);return r;},
  join(meshes){const r=new Mesh();for(const m of meshes){const o=r.v.length;m.v.forEach(p=>r.v.push(p.slice()));m.f.forEach(f=>r.f.push(f.map(i=>i+o)));for(const k of m.creases){const [a,b]=eparse(k);r.creases.add(ekey(a+o,b+o));}}return r;},
};
const boundarySetBefore=null;
function boundaryLoops(m){
  const t=m.topo(),next=new Map();
  for(const [k] of t.half){const i=k.indexOf('>');const a=+k.slice(0,i),b=+k.slice(i+1);if(!t.half.has(b+'>'+a))next.set(a,b);}
  const loops=[],used=new Set();
  for(const [a] of next){if(used.has(a))continue;const l=[];let v=a,g=0;while(!used.has(v)&&next.has(v)&&g++<1e6){used.add(v);l.push(v);v=next.get(v);}if(v===a&&l.length>=3)loops.push(l);}
  return loops;
}
export function mirrorMap(m,axis,tol){
  const h=new Map(),key=b=>b.join(',');
  m.v.forEach((p,i)=>{const k=key(p.map(x=>Math.round(x/tol)));if(!h.has(k))h.set(k,[]);h.get(k).push(i);});
  const mi=new Int32Array(m.v.length).fill(-1);
  m.v.forEach((p,i)=>{const q=p.slice();q[axis]=-q[axis];const b=q.map(x=>Math.round(x/tol));let best=-1,bd=tol*tol*2.25;
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){const l=h.get((b[0]+dx)+','+(b[1]+dy)+','+(b[2]+dz));if(l)for(const j of l){const d=vdist2(m.v[j],q);if(d<bd){bd=d;best=j;}}}
    mi[i]=best;});
  return mi;
}

/* ================= More SubD ops (Rhino-style) ================= */
Object.assign(Ops,{
  splitEdge(m,a,b,t){const v=m.v.length;m.v.push(vlerp(m.v[a],m.v[b],t));
    for(const f of m.f){const n=f.length;for(let i=0;i<n;i++){const x=f[i],y=f[(i+1)%n];if((x===a&&y===b)||(x===b&&y===a)){f.splice(i+1,0,v);break;}}}
    const k=ekey(a,b);if(m.creases.has(k)){m.creases.delete(k);m.creases.add(ekey(a,v));m.creases.add(ekey(v,b));}m.touch();return v;},
  splitFaceBetween(m,u,w){for(let fi=0;fi<m.f.length;fi++){const f=m.f[fi],n=f.length,i0=f.indexOf(u),j0=f.indexOf(w);if(i0<0||j0<0)continue;
      const i=Math.min(i0,j0),j=Math.max(i0,j0);if(j-i<=1||(i===0&&j===n-1))return false;m.f[fi]=f.slice(i,j+1);m.f.push([...f.slice(j),...f.slice(0,i+1)]);m.touch();return true;}return false;},
  mergeFaces(m,fset){const t=m.topo(),keys=new Set();t.edges.forEach(([a,b],e)=>{const fs=t.eFaces[e];if(fs.length===2&&fset.has(fs[0])&&fset.has(fs[1]))keys.add(ekey(a,b));});
    if(!keys.size)throw 'Select adjacent faces to merge';return Ops.dissolveEdges(m,keys);},
  edgeChains(m,keys){const t=m.topo(),next=new Map();
    for(const k of keys){const [x,y]=eparse(k);if(t.half.has(x+'>'+y)&&!t.half.has(y+'>'+x))next.set(x,y);else if(t.half.has(y+'>'+x)&&!t.half.has(x+'>'+y))next.set(y,x);}
    const prev=new Map();for(const [a,b] of next)prev.set(b,a);const used=new Set(),chains=[];
    for(const [a] of next){if(used.has(a)||prev.has(a))continue;const c=[a];used.add(a);let v=a;while(next.has(v)){v=next.get(v);c.push(v);if(used.has(v))break;used.add(v);}chains.push({c,closed:false});}
    for(const [a] of next){if(used.has(a))continue;const c=[a];used.add(a);let v=next.get(a);while(v!==a&&!used.has(v)){c.push(v);used.add(v);v=next.get(v);}chains.push({c,closed:true});}
    return chains;},
  stitchEdges(m,keys){const ch=Ops.edgeChains(m,keys);if(ch.length!==2)throw 'Select open edges forming two chains';const [A,B]=ch;
    if(A.c.length!==B.c.length||A.closed!==B.closed)throw 'Both chains need the same number of edges';const n=A.c.length;let best=null,bd=Infinity;
    for(const rev of [false,true]){const b=rev?B.c.slice().reverse():B.c;for(let o=0;o<(A.closed?n:1);o++){let d=0;for(let i=0;i<n;i++)d+=vdist2(m.v[A.c[i]],m.v[b[(i+o)%n]]);if(d<bd){bd=d;best=A.c.map((v,i)=>[v,b[(i+o)%n]]);}}}
    return Ops.mergeGroups(m,best);},
  offsetMesh(m,d,solid){
    const n=m.v.length,N=m.v.map((_,i)=>m.vertNormal(i));const O=m.v.map((p,i)=>vadd(p,vmul(N[i],d)));
    if(!solid){const r=new Mesh(O,m.f.map(f=>f.slice()),[...m.creases]);return r;}
    const v=[...m.v.map(p=>p.slice()),...O],f=[...m.f.map(x=>x.slice().reverse()),...m.f.map(x=>x.map(i=>i+n))];
    const t=m.topo();for(const [k] of t.half){const i=k.indexOf('>'),a=+k.slice(0,i),b=+k.slice(i+1);if(!t.half.has(b+'>'+a))f.push([a,b,b+n,a+n]);}
    const c=[];for(const k of m.creases){const [a,b]=eparse(k);c.push(k,ekey(a+n,b+n));}
    const r=new Mesh(v,f,c);if(d<0)Ops.flip(r,null);return r;},
  explodePieces(m){ // Rhino-style: split at creases; with no creases, every face becomes its own SubD
    if(!m.creases.size)return m.f.map((_,i)=>[i]);
    const t=m.topo(),pairs=[];t.edges.forEach(([a,b],e)=>{const fs=t.eFaces[e];if(fs.length===2&&!m.creases.has(ekey(a,b)))pairs.push([fs[0],fs[1]]);});
    const g=Ops.unionGroups(m.f.length,pairs),seen=new Set(),out=g.map(x=>{x.forEach(i=>seen.add(i));return x;});m.f.forEach((_,i)=>{if(!seen.has(i))out.push([i]);});return out;},
  joinWeld(meshes,tol){const r=Ops.join(meshes);const t=r.topo(),bv=new Set();t.edges.forEach(([a,b],e)=>{if(t.eFaces[e].length===1){bv.add(a);bv.add(b);}});
    const before=r.v.length;if(bv.size)Ops.weld(r,bv,tol);return {mesh:r,welded:before-r.v.length};},
  mirrorPoints(pts,axis,c){return pts.map(p=>{const q=p.slice();q[axis]=2*c[axis]-q[axis];return q;});},
});
