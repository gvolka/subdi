import * as THREE from 'three';

/* ================= Vector helpers ================= */
const vadd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const vsub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const vmul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const vdot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vcross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const vlen=a=>Math.hypot(a[0],a[1],a[2]);
const vnorm=a=>{const l=vlen(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
const vlerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const vdist2=(a,b)=>{const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];return x*x+y*y+z*z;};
const ekey=(a,b)=>a<b?a+','+b:b+','+a;
const eparse=k=>{const i=k.indexOf(',');return [+k.slice(0,i),+k.slice(i+1)];};
const D2R=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function newell(pts){let x=0,y=0,z=0;const n=pts.length;for(let i=0;i<n;i++){const a=pts[i],b=pts[(i+1)%n];x+=(a[1]-b[1])*(a[2]+b[2]);y+=(a[2]-b[2])*(a[0]+b[0]);z+=(a[0]-b[0])*(a[1]+b[1]);}return [x,y,z];}
function rotateAxis(p,c,axis,ang){ // Rodrigues
  const v=vsub(p,c),k=axis,cs=Math.cos(ang),sn=Math.sin(ang);
  const kv=vcross(k,v),kd=vdot(k,v);
  return vadd(c,[v[0]*cs+kv[0]*sn+k[0]*kd*(1-cs),v[1]*cs+kv[1]*sn+k[1]*kd*(1-cs),v[2]*cs+kv[2]*sn+k[2]*kd*(1-cs)]);
}

/* ================= Mesh (control cage) ================= */
class Mesh{
  constructor(v=[],f=[],c=[]){this.v=v;this.f=f;this.creases=new Set(c);this._t=null;}
  clone(){return new Mesh(this.v.map(p=>p.slice()),this.f.map(f=>f.slice()),[...this.creases]);}
  touch(){this._t=null;}
  toJSON(){return {v:this.v.map(p=>p.map(x=>+x.toFixed(6))),f:this.f,c:[...this.creases]};}
  static from(o){return new Mesh(o.v.map(p=>p.slice()),o.f.map(f=>f.slice()),o.c||[]);}
  topo(){
    if(this._t) return this._t;
    const nv=this.v.length,edges=[],emap=new Map(),eFaces=[],half=new Map();
    const vFaces=Array.from({length:nv},()=>[]),vEdges=Array.from({length:nv},()=>[]);
    this.f.forEach((f,fi)=>{const n=f.length;for(let i=0;i<n;i++){const a=f[i],b=f[(i+1)%n];half.set(a+'>'+b,fi);vFaces[a].push(fi);
      const k=ekey(a,b);let e=emap.get(k);if(e===undefined){e=edges.length;emap.set(k,e);edges.push(a<b?[a,b]:[b,a]);eFaces.push([]);vEdges[a].push(e);vEdges[b].push(e);}eFaces[e].push(fi);}});
    return this._t={edges,emap,eFaces,vFaces,vEdges,half};
  }
  faceCenter(fi){const f=this.f[fi];let c=[0,0,0];for(const i of f)c=vadd(c,this.v[i]);return vmul(c,1/f.length);}
  faceNormal(fi){return vnorm(newell(this.f[fi].map(i=>this.v[i])));}
  vertNormal(vi){const t=this.topo();let n=[0,0,0];for(const fi of t.vFaces[vi])n=vadd(n,newell(this.f[fi].map(i=>this.v[i])));return vnorm(n);}
  bbox(){const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];for(const p of this.v)for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}return {mn,mx};}
}
function compact(m){
  const used=new Uint8Array(m.v.length);m.f.forEach(f=>f.forEach(i=>used[i]=1));
  const map=new Int32Array(m.v.length).fill(-1);const nv=[];
  for(let i=0;i<m.v.length;i++)if(used[i]){map[i]=nv.length;nv.push(m.v[i]);}
  m.v=nv;m.f=m.f.map(f=>f.map(i=>map[i]));
  const nc=new Set();for(const k of m.creases){const [a,b]=eparse(k);if(map[a]>=0&&map[b]>=0)nc.add(ekey(map[a],map[b]));}
  m.creases=nc;m.touch();pruneCreases(m);return map;
}
function pruneCreases(m){const t=m.topo();for(const k of [...m.creases])if(!t.emap.has(k))m.creases.delete(k);}
function cleanFaces(m){
  m.f=m.f.map(f=>{const r=[];for(const i of f){if(!r.length||r[r.length-1]!==i)r.push(i);}while(r.length>1&&r[0]===r[r.length-1])r.pop();return r;})
    .filter(f=>f.length>=3&&new Set(f).size===f.length);
  m.touch();
}

/* ================= Catmull-Clark (with creases) ================= */
function ccSubdivide(P,F,sharp,forig){
  const nv=P.length/3,nf=F.length;
  const emap=new Map(),ea=[],eb=[],ef0=[],ef1=[],fe=new Array(nf);
  for(let fi=0;fi<nf;fi++){const f=F[fi],n=f.length,r=new Array(n);
    for(let i=0;i<n;i++){const a=f[i],b=f[(i+1)%n],k=a<b?a*nv+b:b*nv+a;let e=emap.get(k);
      if(e===undefined){e=ea.length;emap.set(k,e);ea.push(a);eb.push(b);ef0.push(fi);ef1.push(-1);}else if(ef1[e]===-1)ef1[e]=fi;r[i]=e;}
    fe[fi]=r;}
  const ne=ea.length,N=nv+ne+nf,Q=new Float64Array(N*3),fo=(nv+ne)*3,eo=nv*3;
  for(let fi=0;fi<nf;fi++){const f=F[fi],n=f.length;let x=0,y=0,z=0;for(let i=0;i<n;i++){const j=f[i]*3;x+=P[j];y+=P[j+1];z+=P[j+2];}Q[fo+fi*3]=x/n;Q[fo+fi*3+1]=y/n;Q[fo+fi*3+2]=z/n;}
  const es=new Uint8Array(ne);
  for(let e=0;e<ne;e++){const a=ea[e],b=eb[e];if(ef1[e]===-1)es[e]=1;else if(sharp&&sharp.has(a<b?a*nv+b:b*nv+a))es[e]=2;}
  for(let e=0;e<ne;e++){const a=ea[e]*3,b=eb[e]*3,o=eo+e*3;
    if(es[e]){Q[o]=(P[a]+P[b])/2;Q[o+1]=(P[a+1]+P[b+1])/2;Q[o+2]=(P[a+2]+P[b+2])/2;}
    else{const f0=fo+ef0[e]*3,f1=fo+ef1[e]*3;for(let k=0;k<3;k++)Q[o+k]=(P[a+k]+P[b+k]+Q[f0+k]+Q[f1+k])/4;}}
  const val=new Uint16Array(nv),sc=new Uint16Array(nv),ss=new Float64Array(nv*3),ms=new Float64Array(nv*3),fc=new Uint16Array(nv),fs=new Float64Array(nv*3),bnd=new Uint8Array(nv);
  for(let e=0;e<ne;e++){const a=ea[e],b=eb[e];val[a]++;val[b]++;
    for(let k=0;k<3;k++){const m=(P[a*3+k]+P[b*3+k])/2;ms[a*3+k]+=m;ms[b*3+k]+=m;}
    if(es[e]){sc[a]++;sc[b]++;for(let k=0;k<3;k++){ss[a*3+k]+=P[b*3+k];ss[b*3+k]+=P[a*3+k];}}
    if(ef1[e]===-1){bnd[a]=1;bnd[b]=1;}}
  for(let fi=0;fi<nf;fi++){const f=F[fi];for(const v of f){fc[v]++;for(let k=0;k<3;k++)fs[v*3+k]+=Q[fo+fi*3+k];}}
  for(let v=0;v<nv;v++){const o=v*3;
    if(val[v]===0||sc[v]>=3||(bnd[v]&&fc[v]===1&&val[v]===2)){Q[o]=P[o];Q[o+1]=P[o+1];Q[o+2]=P[o+2];}
    else if(sc[v]===2){for(let k=0;k<3;k++)Q[o+k]=(6*P[o+k]+ss[o+k])/8;}
    else if(fc[v]!==val[v]||val[v]<3){Q[o]=P[o];Q[o+1]=P[o+1];Q[o+2]=P[o+2];}
    else{const n=val[v];for(let k=0;k<3;k++)Q[o+k]=(fs[o+k]/n+2*ms[o+k]/n+(n-3)*P[o+k])/n;}}
  const NF=[],nfo=[];
  for(let fi=0;fi<nf;fi++){const f=F[fi],n=f.length,r=fe[fi],c=nv+ne+fi,o=forig?forig[fi]:fi;
    for(let i=0;i<n;i++){NF.push([f[i],nv+r[i],c,nv+r[(i+n-1)%n]]);nfo.push(o);}}
  let ns=null;
  if(sharp&&sharp.size){ns=new Set();for(let e=0;e<ne;e++)if(es[e]===2){const m=nv+e;ns.add(ea[e]*N+m);ns.add(eb[e]*N+m);}}
  return {P:Q,F:NF,sharp:ns,forig:nfo};
}
function meshFlat(m){const P=new Float64Array(m.v.length*3);m.v.forEach((p,i)=>{P[i*3]=p[0];P[i*3+1]=p[1];P[i*3+2]=p[2];});
  const nv=m.v.length,sharp=new Set();for(const k of m.creases){const [a,b]=eparse(k);sharp.add(a<b?a*nv+b:b*nv+a);}return {P,sharp};}
function subdivideLevels(m,level){
  let {P,sharp}=meshFlat(m),F=m.f,forig=null;
  for(let l=0;l<level;l++){const r=ccSubdivide(P,F,sharp,forig);P=r.P;F=r.F;sharp=r.sharp;forig=r.forig;}
  if(!forig)forig=F.map((_,i)=>i);
  return {P,F,sharp,forig};
}
function buildDisplay(m,level){
  const {P,F,sharp,forig}=subdivideLevels(m,level);
  const nv=P.length/3,nf=F.length;
  const FN=new Float64Array(nf*3),VN=new Float64Array(nv*3);
  for(let fi=0;fi<nf;fi++){const f=F[fi],n=f.length;let x=0,y=0,z=0;
    for(let i=0;i<n;i++){const a=f[i]*3,b=f[(i+1)%n]*3;x+=(P[a+1]-P[b+1])*(P[a+2]+P[b+2]);y+=(P[a+2]-P[b+2])*(P[a]+P[b]);z+=(P[a]-P[b])*(P[a+1]+P[b+1]);}
    for(const v of f){VN[v*3]+=x;VN[v*3+1]+=y;VN[v*3+2]+=z;}
    const l=Math.hypot(x,y,z)||1;FN[fi*3]=x/l;FN[fi*3+1]=y/l;FN[fi*3+2]=z/l;}
  for(let v=0;v<nv;v++){const l=Math.hypot(VN[v*3],VN[v*3+1],VN[v*3+2])||1;VN[v*3]/=l;VN[v*3+1]/=l;VN[v*3+2]/=l;}
  const sv=new Uint8Array(nv);let vfl=null;
  if(sharp&&sharp.size){vfl=new Map();for(const k of sharp){const a=Math.floor(k/nv),b=k%nv;sv[a]=1;sv[b]=1;}
    for(let fi=0;fi<nf;fi++)for(const v of F[fi])if(sv[v]){let l=vfl.get(v);if(!l)vfl.set(v,l=[]);l.push(fi);}}
  let nt=0;for(const f of F)nt+=f.length-2;
  const pos=new Float32Array(nt*9),nor=new Float32Array(nt*9),triFace=new Int32Array(nt);
  let t=0;
  const put=(v,fi,o)=>{pos[o]=P[v*3];pos[o+1]=P[v*3+1];pos[o+2]=P[v*3+2];
    if(sv[v]){let x=0,y=0,z=0;const fx=FN[fi*3],fy=FN[fi*3+1],fz=FN[fi*3+2];for(const g of vfl.get(v)){const gx=FN[g*3],gy=FN[g*3+1],gz=FN[g*3+2];if(gx*fx+gy*fy+gz*fz>0.6){x+=gx;y+=gy;z+=gz;}}const l=Math.hypot(x,y,z)||1;nor[o]=x/l;nor[o+1]=y/l;nor[o+2]=z/l;}
    else{nor[o]=VN[v*3];nor[o+1]=VN[v*3+1];nor[o+2]=VN[v*3+2];}};
  for(let fi=0;fi<nf;fi++){const f=F[fi];for(let k=1;k<f.length-1;k++){const o=t*9;put(f[0],fi,o);put(f[k],fi,o+3);put(f[k+1],fi,o+6);triFace[t]=forig[fi];t++;}}
  // surface edges: images of cage edges
  const em=new Map(),wl=[];
  for(let fi=0;fi<nf;fi++){const f=F[fi],n=f.length;for(let i=0;i<n;i++){const a=f[i],b=f[(i+1)%n],k=a<b?a*nv+b:b*nv+a;const g=em.get(k);if(g===undefined)em.set(k,fi);else em.set(k,-2-(forig[g]!==forig[fi]?1:0));}}
  for(const [k,g] of em){if(g>=0||g===-3){const a=Math.floor(k/nv),b=k%nv;wl.push(P[a*3],P[a*3+1],P[a*3+2],P[b*3],P[b*3+1],P[b*3+2]);}}
  return {pos,nor,triFace,wire:new Float32Array(wl),P,F};
}

/* ================= Primitives (Z-up, sitting on the XY plane) ================= */
function vidMaker(v){const mp=new Map();return p=>{const k=p.map(x=>Math.round(x*1e5)).join(',');let i=mp.get(k);if(i===undefined){i=v.length;mp.set(k,i);v.push(p);}return i;};}
function primBox(s=2,d=1){
  const v=[],f=[],vid=vidMaker(v),h=s/2;
  const sides=[[[-h,-h,h],[1,0,0],[0,1,0]],[[-h,h,-h],[1,0,0],[0,-1,0]],[[-h,-h,-h],[1,0,0],[0,0,1]],[[h,h,-h],[-1,0,0],[0,0,1]],[[h,-h,-h],[0,1,0],[0,0,1]],[[-h,h,-h],[0,-1,0],[0,0,1]]];
  for(const [o,u,w] of sides){const P=(i,j)=>vid([0,1,2].map(k=>o[k]+u[k]*s*i/d+w[k]*s*j/d));
    for(let i=0;i<d;i++)for(let j=0;j<d;j++)f.push([P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1)]);}
  v.forEach(p=>p[2]+=h);return new Mesh(v,f);
}
function primSphere(r=1,d=2){const m=primBox(2,d);m.v=m.v.map(p=>{const n=vnorm([p[0],p[1],p[2]-1]);return [n[0]*r*1.25,n[1]*r*1.25,n[2]*r*1.25+r];});return m;}
function primCylinder(r=1,h=2,n=8,hs=2){
  const v=[],f=[];for(let k=0;k<=hs;k++)for(let i=0;i<n;i++){const a=i/n*Math.PI*2;v.push([r*Math.cos(a),r*Math.sin(a),h*k/hs]);}
  const id=(k,i)=>k*n+(i%n);
  for(let k=0;k<hs;k++)for(let i=0;i<n;i++)f.push([id(k,i),id(k,i+1),id(k+1,i+1),id(k+1,i)]);
  const top=[],bot=[];for(let i=0;i<n;i++){top.push(id(hs,i));bot.push(id(0,n-1-i));}
  f.push(top,bot);return new Mesh(v,f);
}
function primTorus(R=1.5,r=0.5,nu=12,nv=6){
  const v=[],f=[];for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const u=i/nu*Math.PI*2,w=j/nv*Math.PI*2;v.push([(R+r*Math.cos(w))*Math.cos(u),(R+r*Math.cos(w))*Math.sin(u),r*Math.sin(w)+r]);}
  const id=(i,j)=>(i%nu)*nv+(j%nv);
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++)f.push([id(i,j),id(i+1,j),id(i+1,j+1),id(i,j+1)]);
  return new Mesh(v,f);
}
function primPlane(s=4,nx=4,ny=4){
  const v=[],f=[];for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)v.push([-s/2+s*i/nx,-s/2+s*j/ny,0]);
  const id=(i,j)=>j*(nx+1)+i;for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)f.push([id(i,j),id(i+1,j),id(i+1,j+1),id(i,j+1)]);
  return new Mesh(v,f);
}
function primCone(r=1,h=2,n=8){
  const v=[],f=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2;v.push([r*Math.cos(a),r*Math.sin(a),0]);}
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2;v.push([r*0.5*Math.cos(a),r*0.5*Math.sin(a),h*0.5]);}
  v.push([0,0,h]);const t=2*n;
  for(let i=0;i<n;i++){const j=(i+1)%n;f.push([i,j,n+j,n+i]);f.push([n+i,n+j,t]);}
  const bot=[];for(let i=0;i<n;i++)bot.push(n-1-i);f.push(bot);return new Mesh(v,f);
}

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
const Ops={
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
function mirrorMap(m,axis,tol){
  const h=new Map(),key=b=>b.join(',');
  m.v.forEach((p,i)=>{const k=key(p.map(x=>Math.round(x/tol)));if(!h.has(k))h.set(k,[]);h.get(k).push(i);});
  const mi=new Int32Array(m.v.length).fill(-1);
  m.v.forEach((p,i)=>{const q=p.slice();q[axis]=-q[axis];const b=q.map(x=>Math.round(x/tol));let best=-1,bd=tol*tol*2.25;
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){const l=h.get((b[0]+dx)+','+(b[1]+dy)+','+(b[2]+dz));if(l)for(const j of l){const d=vdist2(m.v[j],q);if(d<bd){bd=d;best=j;}}}
    mi[i]=best;});
  return mi;
}

/* ================= OBJ / STL / ZIP ================= */
function parseOBJ(txt){
  const v=[],f=[];for(const line of txt.split(/\r?\n/)){const p=line.trim().split(/\s+/);
    if(p[0]==='v')v.push([+p[1],+p[2],+p[3]]);
    else if(p[0]==='f'){const idx=p.slice(1).map(s=>{let i=parseInt(s.split('/')[0],10);return i<0?v.length+i:i-1;});if(idx.length>=3)f.push(idx);}}
  const m=new Mesh(v,f);cleanFaces(m);compact(m);return m;
}
function meshToOBJ(name,P,F,offset){let s=`o ${name}\n`;const n=P.length/3;for(let i=0;i<n;i++)s+=`v ${P[i*3].toFixed(6)} ${P[i*3+1].toFixed(6)} ${P[i*3+2].toFixed(6)}\n`;
  for(const f of F)s+='f '+f.map(i=>i+1+offset).join(' ')+'\n';return s;}
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function makeZip(files){ // [{name, text|data}] stored
  const enc=new TextEncoder(),parts=[],cen=[];let off=0;
  for(const f of files){const nm=enc.encode(f.name),d=f.data||enc.encode(f.text),c=crc32(d);
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint32(14,c,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(h.buffer),nm,d);
    const ch=new DataView(new ArrayBuffer(46));ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint32(16,c,true);ch.setUint32(20,d.length,true);ch.setUint32(24,d.length,true);ch.setUint16(28,nm.length,true);ch.setUint32(42,off,true);
    cen.push(new Uint8Array(ch.buffer),nm);off+=30+nm.length+d.length;}
  let cs=0;cen.forEach(c=>cs+=c.length);
  const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cen,new Uint8Array(e.buffer)],{type:'application/zip'});
}

/* ================= Mesh import helpers ================= */
function parseSTL(buf){
  const dv=new DataView(buf);const pos=[];
  if(buf.byteLength>=84){const n=dv.getUint32(80,true);if(84+n*50===buf.byteLength){for(let i=0;i<n;i++){const o=84+i*50+12;for(let k=0;k<9;k++)pos.push(dv.getFloat32(o+k*4,true));}return new Float32Array(pos);}}
  const txt=new TextDecoder().decode(buf);const re=/vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;let m;while((m=re.exec(txt)))pos.push(+m[1],+m[2],+m[3]);
  return new Float32Array(pos);
}
function meshFromTris(pos){
  const n=pos.length/3;let mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<n;i++)for(let k=0;k<3;k++){const x=pos[i*3+k];if(x<mn[k])mn[k]=x;if(x>mx[k])mx[k]=x;}
  const tol=Math.max(vlen(vsub(mx,mn))*1e-6,1e-9);const h=new Map(),v=[],f=[];
  const id=i=>{const p=[pos[i*3],pos[i*3+1],pos[i*3+2]];const k=p.map(x=>Math.round(x/tol)).join(',');let j=h.get(k);if(j===undefined){j=v.length;h.set(k,j);v.push(p);}return j;};
  for(let t=0;t<n/3;t++){const a=id(t*3),b=id(t*3+1),c=id(t*3+2);if(a!==b&&b!==c&&a!==c)f.push([a,b,c]);}
  const m=new Mesh(v,f);dedupeFaces(m);cleanFaces(m);compact(m);return m;
}
function dedupeFaces(m){const seen=new Set();m.f=m.f.filter(f=>{const k=[...f].sort((a,b)=>a-b).join(',');if(seen.has(k))return false;seen.add(k);return true;});m.touch();}
function quadify(m){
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

/* ================= Binary FBX 7.4 writer ================= */
class BW{constructor(){this.b=new Uint8Array(1<<16);this.d=new DataView(this.b.buffer);this.o=0;}
  need(n){if(this.o+n<=this.b.length)return;let l=this.b.length;while(this.o+n>l)l*=2;const nb=new Uint8Array(l);nb.set(this.b);this.b=nb;this.d=new DataView(nb.buffer);}
  u8(v){this.need(1);this.d.setUint8(this.o,v);this.o+=1;}u32(v){this.need(4);this.d.setUint32(this.o,v,true);this.o+=4;}i32(v){this.need(4);this.d.setInt32(this.o,v,true);this.o+=4;}
  i64(v){this.need(8);this.d.setBigInt64(this.o,BigInt(v),true);this.o+=8;}f64(v){this.need(8);this.d.setFloat64(this.o,v,true);this.o+=8;}
  bytes(a){this.need(a.length);this.b.set(a,this.o);this.o+=a.length;}out(){return this.b.slice(0,this.o);}}
const FN=(name,props=[],kids=[])=>({name,props,kids});
function fbxWriteNode(w,n){
  const st=w.o;w.u32(0);w.u32(n.props.length);w.u32(0);const nm=new TextEncoder().encode(n.name);w.u8(nm.length);w.bytes(nm);const ps=w.o;
  for(const [t,v] of n.props){w.u8(t.charCodeAt(0));
    if(t==='C')w.u8(v?1:0);else if(t==='I')w.i32(v);else if(t==='L')w.i64(v);else if(t==='D')w.f64(v);
    else if(t==='S'){const s=typeof v==='string'?new TextEncoder().encode(v):v;w.u32(s.length);w.bytes(s);}
    else if(t==='d'){w.u32(v.length);w.u32(0);w.u32(v.length*8);for(const x of v)w.f64(x);}
    else if(t==='i'){w.u32(v.length);w.u32(0);w.u32(v.length*4);for(const x of v)w.i32(x);}}
  const pl=w.o-ps;
  if(n.kids.length){for(const k of n.kids)fbxWriteNode(w,k);w.bytes(new Uint8Array(13));}
  w.d.setUint32(st,w.o,true);w.d.setUint32(st+8,pl,true);
}
function fbxName(n,cls){const a=new TextEncoder().encode(n),r=new Uint8Array(a.length+2+cls.length);r.set(a);r[a.length]=0;r[a.length+1]=1;r.set(new TextEncoder().encode(cls),a.length+2);return r;}
function writeFBX(list){ // list: [{name,P,F,N(per-corner normals)}]
  const P70=ps=>FN('Properties70',[],ps.map(p=>FN('P',p)));
  const gs=P70([[['S','UpAxis'],['S','int'],['S','Integer'],['S',''],['I',2]],[['S','UpAxisSign'],['S','int'],['S','Integer'],['S',''],['I',1]],
    [['S','FrontAxis'],['S','int'],['S','Integer'],['S',''],['I',1]],[['S','FrontAxisSign'],['S','int'],['S','Integer'],['S',''],['I',-1]],
    [['S','CoordAxis'],['S','int'],['S','Integer'],['S',''],['I',0]],[['S','CoordAxisSign'],['S','int'],['S','Integer'],['S',''],['I',1]],
    [['S','OriginalUpAxis'],['S','int'],['S','Integer'],['S',''],['I',2]],[['S','OriginalUpAxisSign'],['S','int'],['S','Integer'],['S',''],['I',1]],
    [['S','UnitScaleFactor'],['S','double'],['S','Number'],['S',''],['D',1]],[['S','OriginalUnitScaleFactor'],['S','double'],['S','Number'],['S',''],['D',1]]]);
  const objs=[],conns=[];let id=100000;
  for(const g of list){const gid=id++,mid=id++;const pvi=[];for(const f of g.F)f.forEach((v,i)=>pvi.push(i===f.length-1?-(v+1):v));
    objs.push(FN('Geometry',[['L',gid],['S',fbxName(g.name,'Geometry')],['S','Mesh']],[
      FN('Vertices',[['d',Array.from(g.P)]]),FN('PolygonVertexIndex',[['i',pvi]]),FN('GeometryVersion',[['I',124]]),
      FN('LayerElementNormal',[['I',0]],[FN('Version',[['I',101]]),FN('Name',[['S','']]),FN('MappingInformationType',[['S','ByPolygonVertex']]),FN('ReferenceInformationType',[['S','Direct']]),FN('Normals',[['d',Array.from(g.N)]])]),
      FN('Layer',[['I',0]],[FN('Version',[['I',100]]),FN('LayerElement',[],[FN('Type',[['S','LayerElementNormal']]),FN('TypedIndex',[['I',0]])])])]));
    objs.push(FN('Model',[['L',mid],['S',fbxName(g.name,'Model')],['S','Mesh']],[FN('Version',[['I',232]]),FN('Shading',[['C',1]]),FN('Culling',[['S','CullingOff']])]));
    conns.push(FN('C',[['S','OO'],['L',gid],['L',mid]]),FN('C',[['S','OO'],['L',mid],['L',0]]));}
  const root=[FN('FBXHeaderExtension',[],[FN('FBXHeaderVersion',[['I',1003]]),FN('FBXVersion',[['I',7400]]),FN('Creator',[['S','SubDi']])]),
    FN('GlobalSettings',[],[FN('Version',[['I',1000]]),gs]),
    FN('Documents',[],[FN('Count',[['I',1]]),FN('Document',[['L',99999],['S',''],['S','Scene']],[FN('RootNode',[['L',0]])])]),
    FN('Definitions',[],[FN('Version',[['I',100]]),FN('Count',[['I',1+2*list.length]]),FN('ObjectType',[['S','GlobalSettings']],[FN('Count',[['I',1]])]),
      FN('ObjectType',[['S','Model']],[FN('Count',[['I',list.length]])]),FN('ObjectType',[['S','Geometry']],[FN('Count',[['I',list.length]])])]),
    FN('Objects',[],objs),FN('Connections',[],conns)];
  const w=new BW();w.bytes(new TextEncoder().encode('Kaydara FBX Binary  '));w.bytes(new Uint8Array([0,0x1a,0]));w.u32(7400);
  for(const n of root)fbxWriteNode(w,n);w.bytes(new Uint8Array(13));
  w.bytes(new Uint8Array([0xfa,0xbc,0xab,0x09,0xd0,0xc8,0xd4,0x66,0xb1,0x76,0xfb,0x83,0x1c,0xf7,0x26,0x7e]));w.bytes(new Uint8Array(4));
  let pad=((w.o+15)&~15)-w.o;if(pad===0)pad=16;w.bytes(new Uint8Array(pad));w.u32(7400);w.bytes(new Uint8Array(120));
  w.bytes(new Uint8Array([0xf8,0x5a,0x8c,0x6a,0xde,0xf5,0xd9,0x7e,0xec,0xe9,0x0c,0xe3,0x75,0x8f,0x29,0x0b]));
  return w.out();
}
function cornerNormals(P,F){const nv=P.length/3,VN=new Float64Array(nv*3);
  for(const f of F){const pts=f.map(i=>[P[i*3],P[i*3+1],P[i*3+2]]);const n=newell(pts);for(const v of f){VN[v*3]+=n[0];VN[v*3+1]+=n[1];VN[v*3+2]+=n[2];}}
  const out=[];for(const f of F)for(const v of f){const n=vnorm([VN[v*3],VN[v*3+1],VN[v*3+2]]);out.push(n[0],n[1],n[2]);}return out;}
function writeSTL(list){let n=0;for(const g of list)for(const f of g.F)n+=f.length-2;const b=new ArrayBuffer(84+n*50),d=new DataView(b);
  new TextEncoder().encode('SubDi binary STL').forEach((c,i)=>d.setUint8(i,c));d.setUint32(80,n,true);let o=84;
  for(const g of list){const P=g.P,p=i=>[P[i*3],P[i*3+1],P[i*3+2]];for(const f of g.F)for(let k=1;k<f.length-1;k++){const a=p(f[0]),b2=p(f[k]),c=p(f[k+1]);const nn=vnorm(vcross(vsub(b2,a),vsub(c,a)));
    for(const v of [nn,a,b2,c])for(const x of v){d.setFloat32(o,x,true);o+=4;}d.setUint16(o,0,true);o+=2;}}
  return new Uint8Array(b);}

/* ================= Curves (interpolated, centripetal Catmull-Rom) ================= */
function sampleCurve(P,closed,seg=16){
  const n=P.length;if(n<2)return P.map(p=>p.slice());const out=[];
  const get=i=>{if(closed)return P[((i%n)+n)%n];if(i<0)return vsub(vmul(P[0],2),P[1]);if(i>=n)return vsub(vmul(P[n-1],2),P[n-2]);return P[i];};
  const spans=closed?n:n-1;
  for(let s=0;s<spans;s++){const p0=get(s-1),p1=get(s),p2=get(s+1),p3=get(s+2);
    const t01=Math.pow(Math.max(vlen(vsub(p1,p0)),1e-9),.5),t12=Math.pow(Math.max(vlen(vsub(p2,p1)),1e-9),.5),t23=Math.pow(Math.max(vlen(vsub(p3,p2)),1e-9),.5);
    const m1=vmul(vadd(vsub(vmul(vsub(p1,p0),1/t01),vmul(vsub(p2,p0),1/(t01+t12))),vmul(vsub(p2,p1),1/t12)),t12);
    const m2=vmul(vadd(vsub(vmul(vsub(p2,p1),1/t12),vmul(vsub(p3,p1),1/(t12+t23))),vmul(vsub(p3,p2),1/t23)),t12);
    for(let k=0;k<seg;k++){const t=k/seg,t2=t*t,t3=t2*t;const h00=2*t3-3*t2+1,h10=t3-2*t2+t,h01=-2*t3+3*t2,h11=t3-t2;
      out.push(vadd(vadd(vmul(p1,h00),vmul(m1,h10)),vadd(vmul(p2,h01),vmul(m2,h11))));}}
  if(!closed)out.push(P[n-1].slice());return out;
}
function resampleCurve(P,closed,N){ // N points evenly by arc length (closed: N distinct points)
  const d=sampleCurve(P,closed,24);if(closed)d.push(d[0]);const L=[0];for(let i=1;i<d.length;i++)L.push(L[i-1]+vlen(vsub(d[i],d[i-1])));
  const tot=L[L.length-1]||1,out=[],cnt=closed?N:N-1;let j=0;
  for(let k=0;k<(closed?N:N);k++){const s=tot*k/cnt;while(j<L.length-2&&L[j+1]<s)j++;const t=(s-L[j])/((L[j+1]-L[j])||1);out.push(vlerp(d[j],d[j+1],clamp(t,0,1)));}
  return out;
}
function gridMesh(rows,closedU,closedV){ // rows[i][j] points; i along U, j along V
  const nu=rows.length,nv=rows[0].length,v=[],f=[];rows.forEach(r=>r.forEach(p=>v.push(p.slice())));const id=(i,j)=>(i%nu)*nv+(j%nv);
  for(let i=0;i<(closedU?nu:nu-1);i++)for(let j=0;j<(closedV?nv:nv-1);j++)f.push([id(i,j),id(i+1,j),id(i+1,j+1),id(i,j+1)]);
  const m=new Mesh(v,f);return m;
}
const CurveOps={
  loft(curves){ // curves: [{pts,closed}]
    const closed=curves.every(c=>c.closed);const N=Math.max(6,...curves.map(c=>c.pts.length*2));
    let secs=curves.map(c=>resampleCurve(c.pts,closed,N));
    for(let k=1;k<secs.length;k++){const prev=secs[k-1];let best=null,bd=Infinity;
      for(const s of [secs[k],secs[k].slice().reverse()]){const offs=closed?N:1;for(let o=0;o<offs;o++){let d=0;for(let i=0;i<N;i++)d+=vdist2(prev[i],s[(i+o)%N]);if(d<bd){bd=d;best=s.map((_,i)=>s[(i+o)%N]);}}}
      secs[k]=best;}
    const m=gridMesh(secs,false,closed);Ops.weld(m,null,1e-7);return m;},
  sweep(rail,prof){
    const RN=Math.max(6,rail.pts.length*3),R=resampleCurve(rail.pts,rail.closed,RN);
    const PN=Math.max(4,prof.pts.length*2),Pp=resampleCurve(prof.pts,prof.closed,PN);
    const tan=i=>{const n=R.length;if(rail.closed)return vnorm(vsub(R[(i+1)%n],R[(i-1+n)%n]));return vnorm(vsub(R[Math.min(i+1,n-1)],R[Math.max(i-1,0)]));};
    let T=tan(0),up=Math.abs(T[2])<0.95?[0,0,1]:[1,0,0],N=vnorm(vcross(T,up)),B=vcross(T,N);
    const loc=Pp.map(p=>{const q=vsub(p,R[0]);return [vdot(q,N),vdot(q,B),vdot(q,T)];});
    const rows=[];for(let i=0;i<R.length;i++){if(i){T=tan(i);N=vnorm(vsub(N,vmul(T,vdot(N,T))));B=vcross(T,N);}
      rows.push(loc.map(([a,b,c])=>vadd(R[i],vadd(vadd(vmul(N,a),vmul(B,b)),vmul(T,c)))));}
    const m=gridMesh(rows,rail.closed,prof.closed);Ops.weld(m,null,1e-7);return m;},
  revolve(prof,axis,segs,angle){
    const a=vnorm(axis),full=Math.abs(angle-360)<1e-6,PN=Math.max(4,prof.pts.length*2),Pp=resampleCurve(prof.pts,prof.closed,PN);
    const n=full?segs:segs+1,rows=[];for(let i=0;i<n;i++){const th=angle*D2R*i/segs;rows.push(Pp.map(p=>rotateAxis(p,[0,0,0],a,th)));}
    const m=gridMesh(rows,full,prof.closed);const bb=m.bbox();Ops.weld(m,null,Math.max(vlen(vsub(bb.mx,bb.mn))*1e-5,1e-7));
    // revolve outward-facing: flip if normals point at the axis on average
    let s=0;m.f.forEach((f,i)=>{const c=m.faceCenter(i),r=vsub(c,vmul(a,vdot(c,a)));s+=vdot(m.faceNormal(i),r);});if(s<0)Ops.flip(m,null);
    return m;},
};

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
/* ================= App state ================= */
const $=s=>document.querySelector(s);
const S={mode:'object',tool:'gumball',smooth:true,level:2,showCage:false,snap:false,grid:0.25,angle:15,sym:false,symAxis:0,
  soft:false,softR:1.5,orient:'world',extrude:0.5,offset:0.2,offSolid:true,inset:0.25,indiv:false,weldTol:0.01,layout:'single',active:1,lastCmd:null};
let DOC=null;
// Selection: whole objects + mixed sub-objects per object (Rhino style): {v:Set<vertex>, e:Set<"a,b">, f:Set<face>}
const SEL={objs:new Set(),comps:new Map()};
const HOVER={handle:null,comp:null,vp:null};
const AX=['X','Y','Z'],AXC=['#ff3b30','#28c76f','#1f7bff'];
const TYPE={vertex:'v',edge:'e',face:'f'},TNAME={v:'vertex',e:'edge',f:'face'};
function newDoc(){DOC={layers:[
  {id:1,name:'Default',color:'#1d2433',visible:true,locked:false},
  {id:2,name:'Layer 01',color:'#e5484d',visible:true,locked:false},
  {id:3,name:'Layer 02',color:'#2f7cf6',visible:true,locked:false},
  {id:4,name:'Layer 03',color:'#1f9d63',visible:true,locked:false}],current:1,objects:[],nid:10};}
const objById=id=>DOC.objects.find(o=>o.id===id);
const layerOf=o=>DOC.layers.find(l=>l.id===o.layer)||DOC.layers[0];
const isVisible=o=>layerOf(o).visible&&!o.hidden;
const isPickable=o=>isVisible(o)&&!layerOf(o).locked;
function addObject(mesh,name,layer,curve){const o={id:DOC.nid++,name:name||'SubD',layer:layer||DOC.current,mesh,hidden:false,curve:curve||null,dirty:true};DOC.objects.push(o);return o;}
function addCurve(pts,closed,name,layer){return addObject(new Mesh(pts.map(p=>p.slice()),[]),name||'Curve',layer,{closed:!!closed});}
const isSub=o=>!o.curve;
function removeObject(o){if(o.vis){scene.remove(o.vis.group);disposeVis(o.vis);}DOC.objects=DOC.objects.filter(x=>x!==o);SEL.objs.delete(o.id);SEL.comps.delete(o.id);}
function markDirty(o){o.dirty=true;requestRender();}

/* ---------- undo ---------- */
const UNDO=[],REDO=[];
function snapshot(){return JSON.stringify({layers:DOC.layers,current:DOC.current,nid:DOC.nid,
  objects:DOC.objects.map(o=>({id:o.id,name:o.name,layer:o.layer,hidden:o.hidden,curve:o.curve||undefined,mesh:o.mesh.toJSON()})),
  mode:S.mode,sel:{objs:[...SEL.objs],comps:[...SEL.comps].map(([k,c])=>[k,{v:[...c.v],e:[...c.e],f:[...c.f]}])}});}
function restore(str,keepSel=true){
  const d=JSON.parse(str);
  for(const o of DOC.objects)if(o.vis){scene.remove(o.vis.group);disposeVis(o.vis);}
  DOC={layers:d.layers,current:d.current,nid:d.nid,objects:d.objects.map(o=>({id:o.id,name:o.name,layer:o.layer,hidden:!!o.hidden,curve:o.curve||null,mesh:Mesh.from(o.mesh),dirty:true}))};
  SEL.objs.clear();SEL.comps.clear();
  if(keepSel&&d.sel){S.mode=d.mode||'object';d.sel.objs.forEach(i=>SEL.objs.add(i));
    d.sel.comps.forEach(([k,c])=>{if(Array.isArray(c))return;SEL.comps.set(k,{v:new Set(c.v),e:new Set(c.e),f:new Set(c.f)});});}
  refreshAll();
}
function pushUndo(){UNDO.push(snapshot());if(UNDO.length>80)UNDO.shift();REDO.length=0;scheduleSave();}
function undo(){if(!UNDO.length)return msg('Nothing to undo');REDO.push(snapshot());restore(UNDO.pop());msg('Undo');scheduleSave();}
function redo(){if(!REDO.length)return msg('Nothing to redo');UNDO.push(snapshot());restore(REDO.pop());msg('Redo');scheduleSave();}
let saveT=0;function scheduleSave(){clearTimeout(saveT);saveT=setTimeout(()=>{try{localStorage.setItem('subdi-doc',snapshot());}catch(e){}},600);}

/* ================= three.js scene ================= */
const host=$('#view');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setClearColor(0xffffff,0);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.VSMShadowMap;
host.appendChild(renderer.domElement);
const ov=document.createElement('canvas');ov.id='ov';host.appendChild(ov);
const ctx=ov.getContext('2d');
const scene=new THREE.Scene();
const hemi=new THREE.HemisphereLight(0xf6f8ff,0x6d7380,0.62);scene.add(hemi);
const keyL=new THREE.DirectionalLight(0xffffff,0.78);scene.add(keyL);scene.add(keyL.target);
keyL.shadow.mapSize.set(2048,2048);keyL.shadow.radius=14;keyL.shadow.bias=-0.0006;
const rimL=new THREE.DirectionalLight(0xdfe8ff,0.32);scene.add(rimL);scene.add(rimL.target);
const fillL=new THREE.DirectionalLight(0xffffff,0);scene.add(fillL);scene.add(fillL.target);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShadowMaterial({opacity:.16}));ground.receiveShadow=true;ground.visible=false;ground.renderOrder=-1;scene.add(ground);
const CLEAN_MAT=new THREE.MeshStandardMaterial({color:0xf7f8fa,roughness:.92,metalness:0,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});

/* ---------- grids (Rhino construction planes) ---------- */
const GRIDS={};
function buildGrids(){
  for(const k in GRIDS){scene.remove(GRIDS[k]);GRIDS[k].traverse(c=>{if(c.geometry)c.geometry.dispose();});}
  const minC=0xe9ecf1,majC=0xd5dae2,N=50;
  const mk=(plane,cu,cv)=>{const g=new THREE.Group();const P=(u,v)=>plane==='XY'?[u,v,0]:plane==='XZ'?[u,0,v]:[0,u,v];
    const mi=[],ma=[];for(let i=-N;i<=N;i++){if(i===0)continue;const a=i%5===0?ma:mi;a.push(...P(i,-N),...P(i,N),...P(-N,i),...P(N,i));}
    const L=(arr,c,o)=>{const ge=new THREE.BufferGeometry();ge.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));const l=new THREE.LineSegments(ge,new THREE.LineBasicMaterial({color:c,transparent:true,opacity:o,depthWrite:false}));l.renderOrder=-2;return l;};
    g.add(L(mi,minC,1),L(ma,majC,1));
    g.add(L([...P(0,0),...P(N,0)],cu,.75),L([...P(0,0),...P(0,N)],cv,.75),L([...P(-N,0),...P(0,0)],majC,1),L([...P(0,-N),...P(0,0)],majC,1));
    scene.add(g);return g;};
  GRIDS.XY=mk('XY',0xe0464c,0x2fae66);GRIDS.XZ=mk('XZ',0xe0464c,0x3b7fe6);GRIDS.YZ=mk('YZ',0x2fae66,0x3b7fe6);
}

/* ---------- object visuals ---------- */
function backTint(mat){mat.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <dithering_fragment>','#include <dithering_fragment>\nif(!gl_FrontFacing) gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(0.36,0.40,0.55),0.55);');};return mat;}
function ensureVis(o){
  if(o.vis)return o.vis;
  const g=new THREE.Group();scene.add(g);
  const mk=()=>backTint(new THREE.MeshStandardMaterial({color:0xd4d9e1,roughness:.38,metalness:.06,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  const solid=mk(),ghost=mk();ghost.transparent=true;ghost.opacity=.26;ghost.depthWrite=false;
  const surf=new THREE.Mesh(new THREE.BufferGeometry(),solid);surf.userData.obj=o;surf.castShadow=true;
  const wire=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x222222,transparent:true}));
  const cage=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x3a6fe6,transparent:true,opacity:.9}));cage.renderOrder=2;
  const pts=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0x173a8c,size:6,sizeAttenuation:false}));pts.renderOrder=3;
  const fhi=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color:0xffc21a,transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));fhi.renderOrder=1;
  g.add(surf,wire,cage,pts,fhi);
  for(const m of [surf,wire,cage,pts,fhi])m.frustumCulled=false;
  return o.vis={group:g,surf,wire,cage,pts,fhi,solid,ghost};
}
function disposeVis(v){for(const m of [v.surf,v.wire,v.cage,v.pts,v.fhi])m.geometry.dispose();for(const m of [v.solid,v.ghost,v.wire.material,v.cage.material,v.pts.material,v.fhi.material])m.dispose();}
function setAttr(g,name,arr){const a=g.getAttribute(name);if(a&&a.array.length===arr.length){a.array.set(arr);a.needsUpdate=true;}else{g.setAttribute(name,new THREE.BufferAttribute(arr,3));}}
function setGeo(g,attrs){const a0=g.getAttribute('position');if(a0&&a0.array.length!==attrs.position.length){g.dispose();for(const k in attrs)g.deleteAttribute(k);}
  for(const k in attrs)setAttr(g,k,attrs[k]);g.boundingSphere=null;g.computeBoundingSphere();}
function rebuildVis(o){
  const v=ensureVis(o);
  if(o.curve){const sp=sampleCurve(o.mesh.v,o.curve.closed,16);if(o.curve.closed&&sp.length)sp.push(sp[0]);const w=new Float32Array(Math.max(0,sp.length-1)*6);
    for(let i=0;i<sp.length-1;i++){w.set(sp[i],i*6);w.set(sp[i+1],i*6+3);}o.disp={pos:new Float32Array(0),nor:new Float32Array(0),triFace:new Int32Array(0),wire:w,P:new Float64Array(0),F:[]};
    setGeo(v.surf.geometry,{position:new Float32Array(0),normal:new Float32Array(0)});setGeo(v.wire.geometry,{position:w});setGeo(v.cage.geometry,{position:new Float32Array(0)});
    const pp=new Float32Array(o.mesh.v.length*3);o.mesh.v.forEach((p,i)=>pp.set(p,i*3));setGeo(v.pts.geometry,{position:pp});o.dirty=false;rebuildFhi(o);return;}
  const d=buildDisplay(o.mesh,S.smooth?S.level:0);o.disp=d;
  setGeo(v.surf.geometry,{position:d.pos,normal:d.nor});
  setGeo(v.wire.geometry,{position:d.wire});
  const t=o.mesh.topo(),cl=new Float32Array(t.edges.length*6);t.edges.forEach(([a,b],i)=>{cl.set(o.mesh.v[a],i*6);cl.set(o.mesh.v[b],i*6+3);});
  setGeo(v.cage.geometry,{position:cl});
  const pp=new Float32Array(o.mesh.v.length*3);o.mesh.v.forEach((p,i)=>pp.set(p,i*3));setGeo(v.pts.geometry,{position:pp});
  const l=layerOf(o),c=new THREE.Color(l.color),base=new THREE.Color(0xd4d9e1).lerp(c,.14);v.solid.color.copy(base);v.ghost.color.copy(base);
  o.dirty=false;rebuildFhi(o);
}
function rebuildFhi(o){
  if(!o.vis||!o.disp)return;const c=SEL.comps.get(o.id);const d=o.disp;
  if(!c||!c.f.size){setGeo(o.vis.fhi.geometry,{position:new Float32Array(0)});return;}
  const s=c.f;let n=0;for(let i=0;i<d.triFace.length;i++)if(s.has(d.triFace[i]))n++;
  const a=new Float32Array(n*9);let k=0;for(let i=0;i<d.triFace.length;i++)if(s.has(d.triFace[i])){a.set(d.pos.subarray(i*9,i*9+9),k);k+=9;}
  setGeo(o.vis.fhi.geometry,{position:a});
}
function rebuildDirty(){for(const o of DOC.objects)if(o.dirty||!o.vis)rebuildVis(o);}
function applyDisplay(vp){
  const clean=vp.display==='clean';
  for(const o of DOC.objects){const v=o.vis;if(!v)continue;const show=isVisible(o);v.group.visible=show;if(!show)continue;
    const l=layerOf(o),md=vp.display,c=SEL.comps.get(o.id),hasC=!!(c&&(c.v.size||c.e.size||c.f.size)),comp=S.mode!=="object"||hasC;
    v.surf.visible=md!=='wire'&&!o.curve;v.surf.material=clean?CLEAN_MAT:(md==='ghost'||md==='xray')?v.ghost:v.solid;
    const selO=SEL.objs.has(o.id);
    v.wire.material.color.set(selO?'#f0b400':clean&&!o.curve?'#c4c9d2':(l.locked?'#b3b9c3':l.color));v.wire.material.opacity=clean&&!selO&&!o.curve?.8:1;
    v.cage.visible=!o.curve&&S.smooth&&(comp||S.showCage);v.cage.material.depthTest=md!=='xray';
    v.pts.visible=!!(S.mode==="vertex"||S.showCage||(c&&c.v.size>0)||(o.curve&&selO));v.pts.material.depthTest=md!=='xray';
    v.fhi.visible=true;}
}

/* ================= Viewports & cameras ================= */
const VPS=[
  {name:'Top',proj:'ortho',yaw:90,pitch:-90,target:[0,0,0],dist:20,halfH:6,display:'wire',cplane:'XY'},
  {name:'Perspective',proj:'persp',yaw:58,pitch:-26,target:[0,0,1],dist:13,halfH:6,display:'shaded',cplane:'XY'},
  {name:'Front',proj:'ortho',yaw:90,pitch:0,target:[0,0,1],dist:20,halfH:6,display:'wire',cplane:'XZ'},
  {name:'Right',proj:'ortho',yaw:180,pitch:0,target:[0,0,1],dist:20,halfH:6,display:'wire',cplane:'YZ'}];
VPS.forEach(v=>{v.hist=[];v.fut=[];});
const PRESETS={Top:[90,-90,'XY'],Bottom:[90,90,'XY'],Front:[90,0,'XZ'],Back:[-90,0,'XZ'],Right:[180,0,'YZ'],Left:[0,0,'YZ']};
const DISPLAYS=[['shaded','Shaded'],['clean','Clean'],['ghost','Ghosted'],['wire','Wireframe'],['xray','X-Ray']];
function basis(vp){const y=vp.yaw*D2R,p=vp.pitch*D2R;const f=[Math.cos(p)*Math.cos(y),Math.cos(p)*Math.sin(y),Math.sin(p)];const r=[Math.sin(y),-Math.cos(y),0];return {f,r,u:vcross(r,f)};}
function updateCam(vp){
  const b=basis(vp),r=vp.rect,asp=r.w/Math.max(r.h,1);let cam,eye;
  if(vp.proj==='persp'){cam=vp.pcam||(vp.pcam=new THREE.PerspectiveCamera(40,1,.01,1e5));cam.aspect=asp;cam.near=Math.max(vp.dist*0.002,0.0005);cam.far=vp.dist*300+5000;eye=vsub(vp.target,vmul(b.f,vp.dist));}
  else{cam=vp.ocam||(vp.ocam=new THREE.OrthographicCamera());const h=vp.halfH;cam.left=-h*asp;cam.right=h*asp;cam.top=h;cam.bottom=-h;cam.near=1;cam.far=4000;eye=vsub(vp.target,vmul(b.f,2000));}
  cam.position.set(eye[0],eye[1],eye[2]);
  cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...b.r),new THREE.Vector3(...b.u),new THREE.Vector3(-b.f[0],-b.f[1],-b.f[2])));
  cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
  vp.cam=cam;vp.b=b;vp.eye=eye;vp.asp=asp;vp.m=new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).elements;
}
function project(vp,p){const e=vp.m,x=e[0]*p[0]+e[4]*p[1]+e[8]*p[2]+e[12],y=e[1]*p[0]+e[5]*p[1]+e[9]*p[2]+e[13],w=e[3]*p[0]+e[7]*p[1]+e[11]*p[2]+e[15];
  if(w<=1e-7)return null;const r=vp.rect;return [r.x+(x/w+1)/2*r.w,r.y+(1-y/w)/2*r.h,vdot(vsub(p,vp.eye),vp.b.f)];}
function vpRay(vp,sx,sy){const r=vp.rect,nx=(sx-r.x)/r.w*2-1,ny=1-(sy-r.y)/r.h*2,b=vp.b;
  if(vp.proj==='persp'){const t=Math.tan(20*D2R);return {o:vp.eye,d:vnorm(vadd(b.f,vadd(vmul(b.r,nx*t*vp.asp),vmul(b.u,ny*t))))};}
  return {o:vadd(vp.eye,vadd(vmul(b.r,nx*vp.halfH*vp.asp),vmul(b.u,ny*vp.halfH))),d:b.f};}
function wpp(vp,p){if(vp.proj==='persp'){const d=Math.max(vdot(vsub(p,vp.eye),vp.b.f),1e-3);return 2*d*Math.tan(20*D2R)/vp.rect.h;}return 2*vp.halfH/vp.rect.h;}
function planeHit(vp,sx,sy,c,n){const {o,d}=vpRay(vp,sx,sy);const den=vdot(d,n);if(Math.abs(den)<1e-6)return null;const t=vdot(vsub(c,o),n)/den;if(vp.proj==='persp'&&t<0)return null;return vadd(o,vmul(d,t));}
function axisParam(vp,sx,sy,c,a){const {o,d}=vpRay(vp,sx,sy);const w0=vsub(c,o),b=vdot(a,d),e=vdot(a,w0),f=vdot(d,w0),den=1-b*b;if(den<1e-6)return null;return (b*f-e)/den;}
function cplaneN(vp){return vp.cplane==='XY'?[0,0,1]:vp.cplane==='XZ'?[0,1,0]:[1,0,0];}
const viewState=vp=>({yaw:vp.yaw,pitch:vp.pitch,target:vp.target.slice(),dist:vp.dist,halfH:vp.halfH,proj:vp.proj,name:vp.name,cplane:vp.cplane});
function pushView(vp){vp.hist.push(viewState(vp));if(vp.hist.length>50)vp.hist.shift();vp.fut.length=0;}
function setView(vp,s){Object.assign(vp,JSON.parse(JSON.stringify(s)));layoutLabels();requestRender();}

/* ---------- navigation (Rhino style) ---------- */
function navRotate(vp,dx,dy){vp.yaw-=dx*0.35;vp.pitch=clamp(vp.pitch-dy*0.35,-90,90);if(vp.proj==='persp')vp.pitch=clamp(vp.pitch,-89.5,89.5);
  if(vp.proj==='ortho'&&!/\*$/.test(vp.name)&&PRESETS[vp.name])vp.name+='*';layoutLabels();}
function navPan(vp,dx,dy){const k=wpp(vp,vp.target);vp.target=vadd(vp.target,vadd(vmul(vp.b.r,-dx*k),vmul(vp.b.u,dy*k)));}
function navZoom(vp,f){if(vp.proj==='persp')vp.dist=clamp(vp.dist*f,0.01,1e5);else vp.halfH=clamp(vp.halfH*f,0.005,1e5);}
function zoomAt(vp,sx,sy,f){updateCam(vp);const P=planeHit(vp,sx,sy,vp.target,vp.b.f)||vp.target;vp.target=vadd(P,vmul(vsub(vp.target,P),f));navZoom(vp,f);}
function zoomBox(vp,bb){
  if(!bb)return;const c=vlerp(bb.mn,bb.mx,.5);const rad=Math.max(vlen(vsub(bb.mx,bb.mn))/2,0.2);updateCam(vp);
  vp.target=c;const a=Math.min(1,vp.asp);if(vp.proj==='persp')vp.dist=rad/Math.sin(20*D2R*a)*1.08;else vp.halfH=rad*1.12/a;requestRender();}

/* ---------- layout ---------- */
let W=0,H=0;const LABELS=[];
function layout(){
  W=host.clientWidth;H=host.clientHeight;renderer.setSize(W,H,false);
  const dpr=Math.min(window.devicePixelRatio||1,2);ov.width=W*dpr;ov.height=H*dpr;
  VPS.forEach(v=>v.rect=null);
  if(S.layout==='single')VPS[S.active].rect={x:0,y:0,w:W,h:H};
  else{const w2=Math.floor(W/2),h2=Math.floor(H/2),g=1;
    VPS[0].rect={x:0,y:0,w:w2-g,h:h2-g};VPS[1].rect={x:w2+g,y:0,w:W-w2-g,h:h2-g};
    VPS[2].rect={x:0,y:h2+g,w:w2-g,h:H-h2-g};VPS[3].rect={x:w2+g,y:h2+g,w:W-w2-g,h:H-h2-g};}
  VPS.forEach(v=>{if(v.rect)updateCam(v);});layoutLabels();requestRender();
}
function safeTop(){const r=$('#ribbon').getBoundingClientRect();return r.bottom+10;}
function layoutLabels(){
  const st=safeTop();
  VPS.forEach((vp,i)=>{let el=LABELS[i];if(!el){el=document.createElement('button');el.className='vplabel';host.appendChild(el);LABELS[i]=el;el.dataset.tip='Click for view & display options · double-click to maximize';
      el.addEventListener('click',e=>{e.stopPropagation();openVpMenu(i,el);});
      el.addEventListener('dblclick',e=>{e.stopPropagation();toggleMax(i);});}
    if(!vp.rect){el.hidden=true;return;}el.hidden=false;
    const dm=DISPLAYS.find(d=>d[0]===vp.display)[1];
    el.textContent=`${vp.name} · ${dm} ▾`;el.classList.toggle('act',S.layout==='quad'&&i===S.active);
    const top=Math.max(vp.rect.y+10,vp.rect.y<st?st:0);el.style.left=(vp.rect.x+(vp.rect.x<20?18:10))+'px';el.style.top=top+'px';});
}
function toggleMax(i){if(S.layout==='quad'){S.layout='single';S.active=i;}else S.layout='quad';layout();refreshToolbar();}

/* ================= Render ================= */
let needRender=false;
function requestRender(){if(!needRender){needRender=true;requestAnimationFrame(draw);}}
function sceneBox(){const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let any=false;
  for(const o of DOC.objects){if(!isVisible(o))continue;for(const p of o.mesh.v){any=true;for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}}}return any?{mn,mx}:null;}
function setupClean(on){
  keyL.castShadow=on;ground.visible=false;
  if(!on){hemi.intensity=.62;hemi.color.set(0xf6f8ff);hemi.groundColor.set(0x6d7380);keyL.intensity=.78;rimL.intensity=.32;fillL.intensity=0;return;}
  hemi.intensity=.84;hemi.color.set(0xffffff);hemi.groundColor.set(0xaab1bd);keyL.intensity=.62;rimL.intensity=0;fillL.intensity=.18;
  const bb=sceneBox();if(!bb)return;const c=vlerp(bb.mn,bb.mx,.5),R=Math.max(vlen(vsub(bb.mx,bb.mn))/2,1);
  keyL.position.set(...vadd(c,vmul(vnorm([.25,.35,1]),R*4)));keyL.target.position.set(...c);keyL.target.updateMatrixWorld();
  const sc=keyL.shadow.camera;sc.left=-R*1.6;sc.right=R*1.6;sc.top=R*1.6;sc.bottom=-R*1.6;sc.near=.1;sc.far=R*10;sc.updateProjectionMatrix();
  fillL.position.set(...vadd(c,vmul(vnorm([-.6,-.8,.4]),R*4)));fillL.target.position.set(...c);fillL.target.updateMatrixWorld();
  ground.visible=true;ground.position.set(c[0],c[1],bb.mn[2]-R*0.002);ground.scale.set(R*30,R*30,1);
}
function draw(){
  needRender=false;rebuildDirty();
  renderer.setScissorTest(true);
  for(const vp of VPS){if(!vp.rect)continue;updateCam(vp);const r=vp.rect;
    renderer.setViewport(r.x,H-r.y-r.h,r.w,r.h);renderer.setScissor(r.x,H-r.y-r.h,r.w,r.h);
    const clean=vp.display==='clean';
    applyDisplay(vp);for(const k in GRIDS)GRIDS[k].visible=!clean&&k===vp.cplane;
    setupClean(clean);
    if(!clean){const s=vp.proj==='persp'?vp.dist:vp.halfH*4;
      keyL.position.set(...vadd(vp.eye,vadd(vmul(vp.b.u,s*.6),vmul(vp.b.r,-s*.4))));keyL.target.position.set(...vp.target);
      rimL.position.set(...vadd(vp.target,vadd(vmul(vp.b.f,s),vmul(vp.b.r,s*.5))));rimL.target.position.set(...vp.target);
      keyL.target.updateMatrixWorld();rimL.target.updateMatrixWorld();}
    renderer.render(scene,vp.cam);}
  renderer.setScissorTest(false);
  drawOverlay();
}

/* ================= Selection helpers ================= */
function cs(o){let c=SEL.comps.get(o.id);if(!c){c={v:new Set(),e:new Set(),f:new Set()};SEL.comps.set(o.id,c);}return c;}
const cEmpty=c=>!c||(!c.v.size&&!c.e.size&&!c.f.size);
function selVertsOf(o){const c=SEL.comps.get(o.id),r=new Set();if(!c)return r;
  c.v.forEach(v=>{if(v<o.mesh.v.length)r.add(v);});
  c.e.forEach(k=>{const [a,b]=eparse(k);r.add(a);r.add(b);});
  c.f.forEach(f=>{if(o.mesh.f[f])o.mesh.f[f].forEach(v=>r.add(v));});
  return r;}
function selSummary(){const s={objs:0,v:0,e:0,f:0,bE:0,compObjs:0,crv:0,cv:0,closedCrv:0};
  for(const id of SEL.objs){const o=objById(id);if(o&&isPickable(o)){if(o.curve){s.crv++;if(o.curve.closed)s.closedCrv++;}else s.objs++;}}
  for(const [id,c] of SEL.comps){const o=objById(id);if(!o||cEmpty(c))continue;if(o.curve){s.cv+=c.v.size;continue;}s.compObjs++;s.v+=c.v.size;s.e+=c.e.size;s.f+=c.f.size;
    if(c.e.size){const t=o.mesh.topo();c.e.forEach(k=>{const e=t.emap.get(k);if(e!==undefined&&t.eFaces[e].length===1)s.bE++;});}}
  return s;}
function selCount(){const s=selSummary();return s.objs+s.v+s.e+s.f+s.crv+s.cv;}
function selClear(){SEL.objs.clear();SEL.comps.clear();}
function onSelChange(){for(const o of DOC.objects)rebuildFhi(o);refreshProps();refreshRibbonState();requestRender();}
function sanitizeSel(){
  for(const [id,c] of SEL.comps){const o=objById(id);if(!o||!isPickable(o)){SEL.comps.delete(id);continue;}
    const t=o.mesh.topo();for(const x of [...c.v])if(!(x<o.mesh.v.length))c.v.delete(x);for(const x of [...c.f])if(!o.mesh.f[x])c.f.delete(x);for(const x of [...c.e])if(!t.emap.has(x))c.e.delete(x);
    if(cEmpty(c))SEL.comps.delete(id);}
  for(const id of [...SEL.objs]){const o=objById(id);if(!o||!isPickable(o))SEL.objs.delete(id);}
}
// items: {o} for objects, {o,t:'v'|'e'|'f',id} for sub-objects
function selApply(items,mod){
  if(mod==='replace')selClear();
  for(const it of items){
    if(!it.t){if(mod==='remove')SEL.objs.delete(it.o.id);else if(mod==='toggle'&&SEL.objs.has(it.o.id))SEL.objs.delete(it.o.id);else SEL.objs.add(it.o.id);}
    else{const s=cs(it.o)[it.t];if(mod==='remove')s.delete(it.id);else if(mod==='toggle'&&s.has(it.id))s.delete(it.id);else s.add(it.id);}}
  for(const [id,c] of SEL.comps)if(cEmpty(c))SEL.comps.delete(id);
  onSelChange();
}
function isSelected(hit){if(!hit)return false;if(!hit.t)return SEL.objs.has(hit.o.id);const c=SEL.comps.get(hit.o.id);return !!(c&&c[hit.t].has(hit.id));}
function setMode(m){if(S.mode===m)return;S.mode=m;HOVER.comp=null;onSelChange();refreshToolbar();msg(m==='object'?'Object selection':`Picking ${m}s · Ctrl+Shift+click picks any sub-object`);}

/* ================= Picking ================= */
const rc=new THREE.Raycaster();
function raycast(vp,x,y){const {o,d}=vpRay(vp,x,y);rc.ray.origin.set(...o);rc.ray.direction.set(...d);rc.near=0;rc.far=Infinity;
  const ms=DOC.objects.filter(q=>isPickable(q)&&q.vis&&!q.curve).map(q=>q.vis.surf);const h=rc.intersectObjects(ms,false);
  if(!h.length)return null;return {o:h[0].object.userData.obj,tri:h[0].faceIndex,point:[h[0].point.x,h[0].point.y,h[0].point.z]};}
function pickVertex(vp,x,y,R=11){let best=null,bd=R,bz=Infinity;
  for(const o of DOC.objects){if(!isPickable(o))continue;o.mesh.v.forEach((p,i)=>{const q=project(vp,p);if(!q)return;const d=Math.hypot(q[0]-x,q[1]-y);if(d<bd-2||(d<bd+2&&q[2]<bz&&d<R)){bd=Math.min(bd,d);bz=q[2];best={o,t:'v',id:i};}});}
  return best;}
function segDist(px,py,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;let t=l?((px-a[0])*dx+(py-a[1])*dy)/l:0;t=clamp(t,0,1);return [Math.hypot(px-a[0]-dx*t,py-a[1]-dy*t),t];}
function pickEdge(vp,x,y,R=8){let best=null,bd=R;
  for(const o of DOC.objects){if(!isPickable(o))continue;const pr=o.mesh.v.map(p=>project(vp,p));o.mesh.topo().edges.forEach(([a,b])=>{if(!pr[a]||!pr[b])return;const [d]=segDist(x,y,pr[a],pr[b]);if(d<bd){bd=d;best={o,t:'e',id:ekey(a,b)};}});}
  return best;}
function pickFace(vp,x,y){const h=raycast(vp,x,y);if(!h||!h.o.disp)return null;return {o:h.o,t:'f',id:h.o.disp.triFace[h.tri]};}
function pickWire(vp,x,y){let best=null,bd=6;for(const o of DOC.objects){if(!isPickable(o)||!o.disp)continue;const w=o.disp.wire;
    for(let i=0;i<w.length;i+=6){const a=project(vp,[w[i],w[i+1],w[i+2]]),b=project(vp,[w[i+3],w[i+4],w[i+5]]);if(!a||!b)continue;const [d]=segDist(x,y,a,b);if(d<bd){bd=d;best={o};}}}return best;}
function pickCurrent(vp,x,y){if(S.mode==='object'){const h=raycast(vp,x,y);return h?{o:h.o}:pickWire(vp,x,y);}
  if(S.mode==='vertex')return pickVertex(vp,x,y);if(S.mode==='edge')return pickEdge(vp,x,y);return pickFace(vp,x,y);}
// Rhino Ctrl+Shift: nearest control point, then edge, then face — regardless of the current mode
function pickAnyComponent(vp,x,y){return pickVertex(vp,x,y,8)||pickEdge(vp,x,y,6)||pickFace(vp,x,y);}
function segRect(a,b,r){if(inR(a,r)||inR(b,r))return true;const c=[[r.x0,r.y0],[r.x1,r.y0],[r.x1,r.y1],[r.x0,r.y1]];for(let i=0;i<4;i++)if(segX(a,b,c[i],c[(i+1)%4]))return true;return false;}
function inR(p,r){return p&&p[0]>=r.x0&&p[0]<=r.x1&&p[1]>=r.y0&&p[1]<=r.y1;}
function segX(a,b,c,d){const o=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));return o(a,b,c)!==o(a,b,d)&&o(c,d,a)!==o(c,d,b);}
function boxSelect(vp,x0,y0,x1,y1,mod,type){
  const cross=x1<x0,r={x0:Math.min(x0,x1),x1:Math.max(x0,x1),y0:Math.min(y0,y1),y1:Math.max(y0,y1)};const items=[];
  for(const o of DOC.objects){if(!isPickable(o))continue;const pr=o.mesh.v.map(p=>project(vp,p));
    if(type==='object'){let all=true,any=false;pr.forEach(p=>{if(inR(p,r))any=true;else all=false;});
      if(cross&&!any)any=o.mesh.topo().edges.some(([a,b])=>pr[a]&&pr[b]&&segRect(pr[a],pr[b],r));
      if(cross?any:all)items.push({o});}
    else if(type==='vertex')pr.forEach((p,i)=>{if(inR(p,r))items.push({o,t:'v',id:i});});
    else if(type==='edge')o.mesh.topo().edges.forEach(([a,b])=>{if(!pr[a]||!pr[b])return;if(cross?segRect(pr[a],pr[b],r):(inR(pr[a],r)&&inR(pr[b],r)))items.push({o,t:'e',id:ekey(a,b)});});
    else o.mesh.f.forEach((f,i)=>{const ins=f.map(v=>inR(pr[v],r));if(cross?ins.some(Boolean):ins.every(Boolean))items.push({o,t:'f',id:i});});}
  selApply(items,mod);msg(`${items.length} ${type==='object'?'object':type}${items.length===1?'':'s'} ${mod==='remove'?'deselected':'selected'}`);
}

/* ================= Gumball / gizmo ================= */
function affected(){ // [{o, verts:Set|null(all)}]
  const r=[];for(const o of DOC.objects){if(!isPickable(o))continue;
    if(SEL.objs.has(o.id))r.push({o,verts:null});
    else{const s=selVertsOf(o);if(s.size)r.push({o,verts:s});}}return r;}
function gizmoFrame(){
  const A=affected();if(!A.length)return null;const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let n=[0,0,0];
  for(const {o,verts} of A){const it=verts||o.mesh.v.keys();for(const i of it){const p=o.mesh.v[i];for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}}
    if(S.orient==='normal'&&verts){const c=SEL.comps.get(o.id);
      if(c.f.size)c.f.forEach(f=>{if(o.mesh.f[f])n=vadd(n,o.mesh.faceNormal(f));});
      else verts.forEach(v=>n=vadd(n,o.mesh.vertNormal(v)));}}
  const c=vlerp(mn,mx,.5);let axes=[[1,0,0],[0,1,0],[0,0,1]];
  if(S.orient==='normal'&&vlen(n)>1e-6){const z=vnorm(n);let x=vcross([0,0,1],z);if(vlen(x)<1e-3)x=[1,0,0];x=vnorm(x);const y=vcross(z,x);axes=[x,y,z];}
  return {c,axes};}
let GZ=null;
function setGZ(v){GZ=v;}
function gizmoHandles(vp,G){
  if(!G||S.tool==='select')return [];const c=G.c,pc=project(vp,c);if(!pc)return [];
  const L=wpp(vp,c)*92,H=[],t=S.tool,f=vp.b.f;
  for(let i=0;i<3;i++){const a=G.axes[i];
    if(t==='move'||t==='gumball'){const pe=project(vp,vadd(c,vmul(a,L)));if(pe)H.push({id:'m'+i,type:'mv-axis',axis:i,kind:'arrow',p0:pc,p1:pe});}
    if(t==='scale'||t==='gumball'){const pb=project(vp,vadd(c,vmul(a,L*(t==='gumball'?.6:1))));if(pb)H.push({id:'s'+i,type:'sc-axis',axis:i,kind:'box',p:pb,p0:pc});}
    if(t==='rotate'||t==='gumball'){const j=(i+1)%3,k=(i+2)%3;let aj=G.axes[j],ak=G.axes[k];const pts=[];
      if(t==='rotate'){for(let s=0;s<=64;s++){const th=s/64*Math.PI*2;const q=project(vp,vadd(c,vadd(vmul(aj,Math.cos(th)*L*.85),vmul(ak,Math.sin(th)*L*.85))));if(q)pts.push(q);}}
      else{if(vdot(aj,f)>0)aj=vmul(aj,-1);if(vdot(ak,f)>0)ak=vmul(ak,-1);for(let s=0;s<=20;s++){const th=s/20*Math.PI/2;const q=project(vp,vadd(c,vadd(vmul(aj,Math.cos(th)*L*.78),vmul(ak,Math.sin(th)*L*.78))));if(q)pts.push(q);}}
      H.push({id:'r'+i,type:'rot',axis:i,kind:'poly',pts});}
    if(t==='move'){const j=(i+1)%3,k=(i+2)%3,aj=G.axes[j],ak=G.axes[k],q=[[.22,.22],[.4,.22],[.4,.4],[.22,.4]].map(([u,v])=>project(vp,vadd(c,vadd(vmul(aj,u*L),vmul(ak,v*L)))));
      if(q.every(Boolean))H.push({id:'p'+i,type:'mv-plane',axis:i,kind:'quad',pts:q});}}
  if(t==='rotate'){const pts=[];for(let s=0;s<=64;s++){const th=s/64*Math.PI*2;pts.push([pc[0]+Math.cos(th)*104,pc[1]+Math.sin(th)*104]);}H.push({id:'rv',type:'rot-view',kind:'poly',pts,view:true});}
  if(t==='scale')H.push({id:'u',type:'sc-uni',kind:'box',p:pc,big:true});
  if(t==='move'||t==='gumball')H.push({id:'c',type:'mv-free',kind:'dot',p:pc});
  return H;}
function hitHandle(H,x,y){
  for(const kind of ['dot','box','quad','arrow','poly'])for(const h of H){if(h.kind!==kind)continue;
    if(kind==='dot'&&Math.hypot(h.p[0]-x,h.p[1]-y)<10)return h;
    if(kind==='box'&&Math.abs(h.p[0]-x)<(h.big?10:8)&&Math.abs(h.p[1]-y)<(h.big?10:8))return h;
    if(kind==='quad'&&pointInPoly(x,y,h.pts))return h;
    if(kind==='arrow'&&segDist(x,y,h.p0,h.p1)[0]<7&&Math.hypot(x-h.p0[0],y-h.p0[1])>12)return h;
    if(kind==='poly'){for(let i=0;i<h.pts.length-1;i++)if(segDist(x,y,h.pts[i],h.pts[i+1])[0]<6)return h;}}
  return null;}
function pointInPoly(x,y,P){let ins=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])ins=!ins;}return ins;}

/* ---------- transform drag ---------- */
let DRAG=null;
function setDrag(v){DRAG=v;}
function softWeights(o,sel){const w=new Map();sel.forEach(v=>w.set(v,1));if(!S.soft)return w;const R=S.softR,sp=[...sel].map(v=>o.mesh.v[v]);
  o.mesh.v.forEach((p,i)=>{if(sel.has(i))return;let d=Infinity;for(const q of sp){const dd=vdist2(p,q);if(dd<d)d=dd;}d=Math.sqrt(d);if(d<R)w.set(i,0.5*(1+Math.cos(Math.PI*d/R)));});return w;}
function collectItems(){
  const items=[];
  for(const {o,verts} of affected()){
    let w;if(!verts){w=new Map();o.mesh.v.forEach((_,i)=>w.set(i,1));}else w=softWeights(o,verts);
    const ax=S.symAxis,useSym=S.sym&&!!verts;let mi=null;const tol=Math.max(1e-4,S.weldTol*0.5);
    if(useSym){mi=mirrorMap(o.mesh,ax,tol);for(const v of [...w.keys()]){const j=mi[v];if(j>=0&&j!==v&&w.has(j)&&o.mesh.v[v][ax]<0)w.delete(v);}}
    const idx=[...w.keys()];
    items.push({o,idx,orig:idx.map(i=>o.mesh.v[i].slice()),w:idx.map(i=>w.get(i)),
      mir:idx.map(i=>useSym&&mi[i]>=0&&mi[i]!==i?mi[i]:-1),plane:idx.map(i=>useSym&&(mi[i]===i||Math.abs(o.mesh.v[i][ax])<tol)),ax});}
  return items;}
function applyXform(fn){
  for(const it of DRAG.items){const V=it.o.mesh.v;
    for(let k=0;k<it.idx.length;k++){const p0=it.orig[k],p1=fn(p0),w=it.w[k];const p=w>=1?p1:vlerp(p0,p1,w);if(it.plane[k])p[it.ax]=0;V[it.idx[k]]=p;
      if(it.mir[k]>=0){const q=p.slice();q[it.ax]=-q[it.ax];V[it.mir[k]]=q;}}
    markDirty(it.o);}
}
function beginXform(vp,h,x,y){
  const G=gizmoFrame();if(!G)return false;pushUndo();
  DRAG={vp,h,G:{c:G.c.slice(),axes:G.axes.map(a=>a.slice())},items:collectItems(),x0:x,y0:y};
  const D=DRAG,c=D.G.c,a=h.axis!==undefined?D.G.axes[h.axis]:null;
  if(h.type==='mv-axis'||h.type==='sc-axis'){D.t0=axisParam(vp,x,y,c,a);if(D.t0===null)D.t0=1e-3;if(h.type==='sc-axis'&&Math.abs(D.t0)<1e-6)D.t0=1e-3;}
  else if(h.type==='mv-plane'){D.n=a;D.p0=planeHit(vp,x,y,c,a);}
  else if(h.type==='mv-free'){const f=vp.b.f;D.n=(vp.proj==='persp'&&Math.abs(f[2])>0.22)?[0,0,1]:f;D.p0=planeHit(vp,x,y,c,D.n);}
  else if(h.type==='rot'){D.screen=Math.abs(vdot(vpRay(vp,x,y).d,a))<0.12;const p=planeHit(vp,x,y,c,a);D.v0=p?vsub(p,c):null;if(!D.v0)D.screen=true;}
  else if(h.type==='rot-view'){const pc=project(vp,c);D.pc=pc;D.a0=Math.atan2(-(y-pc[1]),x-pc[0]);}
  return true;}
function updateXform(x,y,ev){
  const D=DRAG,vp=D.vp,c=D.G.c,h=D.h,snap=S.snap!==!!ev.altKey;let txt='';
  const a=h.axis!==undefined?D.G.axes[h.axis]:null;const sg=v=>snap?Math.round(v/S.grid)*S.grid:v;
  if(h.type==='mv-axis'){const t=axisParam(vp,x,y,c,a);if(t===null)return;const d=sg(t-D.t0);D.delta=vmul(a,d);applyXform(p=>vadd(p,vmul(a,d)));txt=`Move ${AX[h.axis]} ${d.toFixed(3)}`;}
  else if(h.type==='mv-plane'||h.type==='mv-free'){const p=planeHit(vp,x,y,c,D.n);if(!p||!D.p0)return;let d=vsub(p,D.p0);if(snap)d=d.map(sg);D.delta=d;applyXform(q=>vadd(q,d));txt=`Move ${d.map(v=>v.toFixed(3)).join(', ')}`;}
  else if(h.type==='rot'||h.type==='rot-view'){let ang,ax=a;
    if(h.type==='rot-view'){ax=vmul(vp.b.f,-1);ang=Math.atan2(-(y-D.pc[1]),x-D.pc[0])-D.a0;}
    else if(D.screen)ang=(x-D.x0)*0.01;
    else{const p=planeHit(vp,x,y,c,a);if(!p)return;const v=vsub(p,c);ang=Math.atan2(vdot(vcross(D.v0,v),a),vdot(D.v0,v));}
    if(snap)ang=Math.round(ang/(S.angle*D2R))*S.angle*D2R;applyXform(p=>rotateAxis(p,c,ax,ang));txt=`Rotate ${h.type==='rot'?AX[h.axis]:'view'} ${(ang/D2R).toFixed(1)}°`;}
  else if(h.type==='sc-axis'){const t=axisParam(vp,x,y,c,a);if(t===null)return;let s=t/D.t0;if(snap)s=Math.round(s*10)/10;applyXform(p=>vadd(p,vmul(a,(s-1)*vdot(vsub(p,c),a))));txt=`Scale ${AX[h.axis]} ×${s.toFixed(3)}`;}
  else if(h.type==='sc-uni'){let s=Math.max(0.001,1+((x-D.x0)-(y-D.y0))/150);if(snap)s=Math.max(.1,Math.round(s*10)/10);applyXform(p=>vadd(c,vmul(vsub(p,c),s)));txt=`Scale ×${s.toFixed(3)}`;}
  msg(txt);requestRender();}
function endXform(){DRAG=null;refreshProps();scheduleSave();requestRender();}
function cancelXform(){if(!DRAG)return;applyXform(p=>p);UNDO.pop();DRAG=null;msg('Transform cancelled');requestRender();}

/* ================= Overlay drawing ================= */
const HOVC='#0a8fd6';
function drawOverlay(){
  const dpr=ov.width/Math.max(W,1);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  setGZ(DRAG||(typeof ITOOL!=='undefined'&&ITOOL)?null:gizmoFrame());
  for(const vp of VPS){if(!vp.rect)continue;const r=vp.rect;ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
    if(S.soft){for(const o of DOC.objects){if(!isPickable(o))continue;const sv=selVertsOf(o);if(!sv.size)continue;const w=softWeights(o,sv);
      for(const [i,wt] of w){if(wt>=1)continue;const q=project(vp,o.mesh.v[i]);if(!q)continue;ctx.fillStyle=`hsla(${20+wt*30},100%,52%,${.35+.6*wt})`;ctx.beginPath();ctx.arc(q[0],q[1],2+3*wt,0,7);ctx.fill();}}}
    for(const [id,c] of SEL.comps){const o=objById(id);if(!o||!isVisible(o))continue;
      if(c.f.size&&(vp.display==='wire')){ctx.strokeStyle='#e0a800';ctx.lineWidth=2;for(const f of c.f){const F=o.mesh.f[f];if(!F)continue;const P=F.map(v=>project(vp,o.mesh.v[v]));if(P.some(p=>!p))continue;ctx.beginPath();P.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fillStyle='rgba(255,194,26,.2)';ctx.fill();ctx.stroke();}}
      if(c.e.size){ctx.strokeStyle='#ffb800';ctx.lineWidth=3.2;ctx.lineCap='round';ctx.beginPath();for(const k of c.e){const [a,b]=eparse(k);if(!o.mesh.v[a]||!o.mesh.v[b])continue;const p=project(vp,o.mesh.v[a]),q=project(vp,o.mesh.v[b]);if(!p||!q)continue;ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);}ctx.stroke();}
      if(c.v.size){ctx.fillStyle='#ffc21a';ctx.strokeStyle='#6b4a00';ctx.lineWidth=1;for(const v of c.v){const p=o.mesh.v[v];if(!p)continue;const q=project(vp,p);if(!q)continue;ctx.fillRect(q[0]-4,q[1]-4,8,8);ctx.strokeRect(q[0]-4,q[1]-4,8,8);}}}
    const hc=HOVER.comp;if(hc&&!DRAG&&HOVER.vp===vp&&objById(hc.o.id)){const o=hc.o;ctx.strokeStyle=HOVC;ctx.lineWidth=2.4;
      if(hc.t==='v'&&o.mesh.v[hc.id]){const q=project(vp,o.mesh.v[hc.id]);if(q){ctx.beginPath();ctx.arc(q[0],q[1],6,0,7);ctx.stroke();}}
      else if(hc.t==='e'){const [a,b]=eparse(hc.id);if(o.mesh.v[a]&&o.mesh.v[b]){const p=project(vp,o.mesh.v[a]),q=project(vp,o.mesh.v[b]);if(p&&q){ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.stroke();}}}
      else if(hc.t==='f'&&o.mesh.f[hc.id]){const P=o.mesh.f[hc.id].map(v=>project(vp,o.mesh.v[v]));if(P.every(Boolean)){ctx.setLineDash([5,4]);ctx.beginPath();P.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.stroke();ctx.setLineDash([]);}}}
    const G=DRAG?{c:DRAG.delta?vadd(DRAG.G.c,DRAG.delta):DRAG.G.c,axes:DRAG.G.axes}:GZ;
    if(G)drawHandles(gizmoHandles(vp,G),DRAG?DRAG.h.id:(HOVER.vp===vp&&HOVER.handle?HOVER.handle.id:null));
    const ox=r.x+34,oy=r.y+r.h-(r.y+r.h>=H-4?74:34);[[1,0,0],[0,1,0],[0,0,1]].forEach((a,i)=>{const sx=vdot(a,vp.b.r),sy=-vdot(a,vp.b.u);if(Math.hypot(sx,sy)<0.05)return;ctx.strokeStyle=AXC[i];ctx.lineWidth=2.2;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(ox,oy);ctx.lineTo(ox+sx*22,oy+sy*22);ctx.stroke();ctx.fillStyle=AXC[i];ctx.font='600 10px '+getComputedStyle(document.body).fontFamily;ctx.fillText(AX[i],ox+sx*29-3,oy+sy*29+3);});
    ctx.restore();
    if(S.layout==='quad'){const act=VPS.indexOf(vp)===S.active;ctx.strokeStyle=act?'rgba(22,25,31,.55)':'rgba(22,25,31,.12)';ctx.lineWidth=act?1.5:1;ctx.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1);}
  }
  if(typeof drawITool==='function')drawITool();
  if(PTR&&PTR.kind==='box'){const x0=PTR.sx,y0=PTR.sy,x1=PTR.x,y1=PTR.y,cross=x1<x0;ctx.save();ctx.strokeStyle='#1d2433';ctx.lineWidth=1;ctx.setLineDash(cross?[5,4]:[]);
    ctx.fillStyle=cross?'rgba(40,199,111,.08)':'rgba(31,123,255,.08)';ctx.fillRect(Math.min(x0,x1),Math.min(y0,y1),Math.abs(x1-x0),Math.abs(y1-y0));ctx.strokeRect(Math.min(x0,x1)+.5,Math.min(y0,y1)+.5,Math.abs(x1-x0),Math.abs(y1-y0));ctx.restore();}
}
function drawHandles(Hs,hot){
  for(const h of Hs){const col=h.id===hot?'#ffb800':(h.axis!==undefined?AXC[h.axis]:(h.view?'#9aa3b5':'#ffffff'));ctx.strokeStyle=col;ctx.fillStyle=col;
    if(h.kind==='arrow'){ctx.lineWidth=2.6;ctx.beginPath();ctx.moveTo(h.p0[0],h.p0[1]);ctx.lineTo(h.p1[0],h.p1[1]);ctx.stroke();const ang=Math.atan2(h.p1[1]-h.p0[1],h.p1[0]-h.p0[0]);
      ctx.beginPath();ctx.moveTo(h.p1[0]+Math.cos(ang)*11,h.p1[1]+Math.sin(ang)*11);ctx.lineTo(h.p1[0]+Math.cos(ang+2.6)*8,h.p1[1]+Math.sin(ang+2.6)*8);ctx.lineTo(h.p1[0]+Math.cos(ang-2.6)*8,h.p1[1]+Math.sin(ang-2.6)*8);ctx.closePath();ctx.fill();}
    else if(h.kind==='box'){const s=h.big?9:6;if(!h.big&&h.p0){ctx.lineWidth=1.4;ctx.globalAlpha=.5;ctx.beginPath();ctx.moveTo(h.p0[0],h.p0[1]);ctx.lineTo(h.p[0],h.p[1]);ctx.stroke();ctx.globalAlpha=1;}ctx.fillRect(h.p[0]-s,h.p[1]-s,2*s,2*s);ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=1;ctx.strokeRect(h.p[0]-s+.5,h.p[1]-s+.5,2*s-1,2*s-1);}
    else if(h.kind==='quad'){ctx.globalAlpha=h.id===hot?.7:.38;ctx.beginPath();h.pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fill();ctx.globalAlpha=1;}
    else if(h.kind==='poly'){ctx.lineWidth=h.view?1.6:3;ctx.beginPath();h.pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.stroke();}
    else if(h.kind==='dot'){ctx.beginPath();ctx.arc(h.p[0],h.p[1],6.5,0,7);ctx.fillStyle=h.id===hot?'#ffb800':'#ffffff';ctx.fill();ctx.strokeStyle='rgba(0,0,0,.5)';ctx.lineWidth=1.2;ctx.stroke();}}
}
/* ================= Messages ================= */
function msg(t){$('#msg').textContent=t||'';}
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2000);msg(t);}
const C3=(v,e,f)=>({v:v||new Set(),e:e||new Set(),f:f||new Set()});

/* ================= Operation wrappers ================= */
function compTargets(){const r=[];for(const [id,c] of SEL.comps){const o=objById(id);if(o&&isPickable(o)&&!o.curve&&!cEmpty(c))r.push([o,c]);}return r;}
function objTargets(withComps=false,curves=false){const r=DOC.objects.filter(o=>SEL.objs.has(o.id)&&isPickable(o)&&(curves||!o.curve));if(withComps)compTargets().forEach(([o])=>{if(!r.includes(o))r.push(o);});return r;}
function finishOp(snap,label){UNDO.push(snap);if(UNDO.length>80)UNDO.shift();REDO.length=0;scheduleSave();
  for(const o of [...DOC.objects])if(o.curve?o.mesh.v.length<2:!o.mesh.f.length)removeObject(o);
  sanitizeSel();onSelChange();refreshLayers();if(label)msg(label);}
function errText(e){if(typeof e==='string')return e;console.error(e);return e.message||String(e);}
function compOp(label,fn,filter){
  const T=compTargets().filter(([o,c])=>!filter||filter(c));if(!T.length){toast('Nothing suitable selected');return false;}
  const snap=snapshot();
  try{for(const [o,c] of T){const r=fn(o.mesh,c,o);if(r){if(cEmpty(r))SEL.comps.delete(o.id);else SEL.comps.set(o.id,r);}markDirty(o);}}
  catch(e){restore(snap);toast(errText(e));return false;}
  finishOp(snap,label);return true;}
function objOp(label,fn,need=1,withComps=false){
  const T=objTargets(withComps);if(T.length<need){toast(need>1?`Select at least ${need} objects`:'Select an object first');return false;}
  const snap=snapshot();
  try{fn(T);T.forEach(o=>{if(DOC.objects.includes(o))markDirty(o);});}
  catch(e){restore(snap);toast(errText(e));return false;}
  finishOp(snap,label);return true;}
function selOp(fn){const T=compTargets();if(!T.length){toast('Select sub-objects first');return;}
  try{for(const [o,c] of T){const r=fn(o.mesh,c,o);if(r)SEL.comps.set(o.id,r);}}catch(e){toast(errText(e));}onSelChange();}

/* ---------- helpers ---------- */
function creaseEdges(m,c){const t=m.topo(),r=new Set(c.e);
  t.edges.forEach(([a,b],e)=>{if(c.v.has(a)&&c.v.has(b))r.add(ekey(a,b));const fs=t.eFaces[e],n=fs.filter(f=>c.f.has(f)).length;if(n>=1&&n<fs.length)r.add(ekey(a,b));});return r;}
const posKey=p=>p.map(x=>x.toFixed(6)).join(',');
function deleteMixed(m,c){
  const vPos=[...c.v].map(v=>posKey(m.v[v])),ePos=[...c.e].map(k=>eparse(k).map(v=>posKey(m.v[v])));
  if(c.f.size)Ops.deleteFaces(m,c.f);
  const look=()=>{const h=new Map();m.v.forEach((p,i)=>h.set(posKey(p),i));return h;};
  if(ePos.length){const h=look(),keys=new Set();ePos.forEach(([a,b])=>{const ia=h.get(a),ib=h.get(b);if(ia!==undefined&&ib!==undefined)keys.add(ekey(ia,ib));});if(keys.size)Ops.dissolveEdges(m,keys);}
  if(vPos.length){const h=look(),vs=new Set(vPos.map(k=>h.get(k)).filter(x=>x!==undefined));if(vs.size)Ops.dissolveVerts(m,vs);}
  return C3();}
function growShrink(grow){
  selOp((m,c)=>{const t=m.topo(),r=C3(new Set(c.v),new Set(c.e),new Set(c.f));
    if(grow){c.v.forEach(v=>t.vEdges[v].forEach(e=>{const [a,b]=t.edges[e];r.v.add(a);r.v.add(b);}));}
    else for(const v of c.v)if(!t.vEdges[v].every(e=>{const [a,b]=t.edges[e];return c.v.has(a)&&c.v.has(b);}))r.v.delete(v);
    if(c.f.size){const vs=new Set();c.f.forEach(f=>m.f[f].forEach(v=>vs.add(v)));
      if(grow)vs.forEach(v=>t.vFaces[v].forEach(f=>r.f.add(f)));
      else{const border=new Set();vs.forEach(v=>{if(t.vFaces[v].some(f=>!c.f.has(f)))border.add(v);});for(const f of c.f)if(m.f[f].some(v=>border.has(v)))r.f.delete(f);}}
    if(c.e.size){const vs=new Set();c.e.forEach(k=>eparse(k).forEach(v=>vs.add(v)));
      if(grow)vs.forEach(v=>t.vEdges[v].forEach(e=>{const [a,b]=t.edges[e];r.e.add(ekey(a,b));}));
      else for(const k of c.e){if(!eparse(k).every(v=>t.vEdges[v].every(e=>{const [a,b]=t.edges[e];return c.e.has(ekey(a,b));})))r.e.delete(k);}}
    return r;});}
function allIds(o,t){if(t==='v')return o.mesh.v.map((_,i)=>i);if(t==='f')return o.mesh.f.map((_,i)=>i);return o.mesh.topo().edges.map(([a,b])=>ekey(a,b));}
function selectAll(){if(S.mode==='object'){DOC.objects.filter(isPickable).forEach(o=>SEL.objs.add(o.id));}
  else{const t=TYPE[S.mode];let T=compTargets().map(([o])=>o);if(!T.length)T=DOC.objects.filter(isPickable);T.forEach(o=>allIds(o,t).forEach(i=>cs(o)[t].add(i)));}onSelChange();}
function invertSel(){if(S.mode==='object'){DOC.objects.filter(isPickable).forEach(o=>SEL.objs.has(o.id)?SEL.objs.delete(o.id):SEL.objs.add(o.id));}
  else{const t=TYPE[S.mode];let T=compTargets().map(([o])=>o);if(!T.length)T=DOC.objects.filter(isPickable);T.forEach(o=>{const s=cs(o)[t],r=new Set();allIds(o,t).forEach(i=>{if(!s.has(i))r.add(i);});cs(o)[t]=r;});}
  sanitizeSel();onSelChange();}
function selBBox(onlySel){const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let any=false;
  const add=p=>{any=true;for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],p[k]);mx[k]=Math.max(mx[k],p[k]);}};
  if(onlySel){for(const {o,verts} of affected()){if(verts)verts.forEach(v=>add(o.mesh.v[v]));else o.mesh.v.forEach(add);}}
  if(!any)DOC.objects.filter(isVisible).forEach(o=>o.mesh.v.forEach(add));return any?{mn,mx}:null;}
function activeVp(){return VPS[S.active];}
let primCount={};
function setPrimCount(v){primCount=v;}
function create(kind){
  const f={Box:()=>primBox(2,2),Sphere:()=>primSphere(1,2),Cylinder:()=>primCylinder(1,2,8,2),Cone:()=>primCone(1,2,8),Torus:()=>primTorus(1.5,.5,12,6),Plane:()=>primPlane(4,4,4)}[kind];
  pushUndo();primCount[kind]=(primCount[kind]||0)+1;const o=addObject(f(),`${kind} ${primCount[kind]}`);
  if(S.mode!=='object')setMode('object');selClear();SEL.objs.add(o.id);onSelChange();refreshLayers();toast(`${kind} created on “${layerOf(o).name}”`);}
// append object b into object a (keeping b's selection), used by cross-object bridge
function joinInto(a,b){const vo=a.mesh.v.length,fo=a.mesh.f.length;a.mesh=Ops.join([a.mesh,b.mesh]);const cb=SEL.comps.get(b.id),ca=cs(a);
  if(cb){cb.v.forEach(v=>ca.v.add(v+vo));cb.e.forEach(k=>{const [x,y]=eparse(k);ca.e.add(ekey(x+vo,y+vo));});cb.f.forEach(f=>ca.f.add(f+fo));}removeObject(b);markDirty(a);}
function bridge(){
  const s=selSummary(),snap=snapshot();
  try{const useF=s.f===2;const T=compTargets().filter(([o,c])=>useF?c.f.size:c.e.size);
    if(!T.length)throw 'Select two faces, or open edges on two borders';
    if(T.length>2)throw 'Bridge works between two objects at most';
    const tgt=T[0][0];if(T.length===2)joinInto(tgt,T[1][0]);const c=cs(tgt);
    if(useF){Ops.bridgeFaces(tgt.mesh,c.f);}else{Ops.bridgeEdges(tgt.mesh,c.e);}
    SEL.comps.delete(tgt.id);markDirty(tgt);
    finishOp(snap,T.length===2?'Bridged two objects into one':'Bridged');}
  catch(e){restore(snap);toast(errText(e));}}

function stitch(){
  const s=selSummary(),snap=snapshot();
  try{const useV=s.v===2&&s.bE<2;const T=compTargets().filter(([o,c])=>useV?c.v.size:c.e.size);
    if(!T.length)throw 'Select two points, or open edges on two borders';if(T.length>2)throw 'Stitch works between two objects at most';
    const tgt=T[0][0];if(T.length===2)joinInto(tgt,T[1][0]);const c=cs(tgt);
    if(useV)Ops.mergeGroups(tgt.mesh,[[...c.v]]);else Ops.stitchEdges(tgt.mesh,c.e);
    SEL.comps.delete(tgt.id);markDirty(tgt);finishOp(snap,T.length===2?'Stitched two objects together':'Stitched');}
  catch(e){restore(snap);toast(errText(e));}}
const radio=(name,opts,def)=>`<div class="opts">${opts.map(([v,l])=>`<label><input type="radio" name="${name}" value="${v}" ${v==def?'checked':''}>${l}</label>`).join('')}</div>`;
const rval=(d,n)=>d.querySelector(`input[name=${n}]:checked`).value;
function openMirrorDialog(){
  const T=objTargets(true,true);if(!T.length)return toast('Select objects or curves to mirror');
  openDialog(`<h3>Mirror</h3><p>Mirror ${T.length} object${T.length>1?'s':''} across a plane.</p>
    <div class="dlab">Mirror plane</div>${radio('m-ax',[[0,'YZ (flip X)'],[1,'XZ (flip Y)'],[2,'XY (flip Z)']],S.symAxis)}
    <div class="dlab">Plane passes through</div>${radio('m-at',[['o','World origin'],['c','Selection centre']],'o')}
    <label class="dchk"><input type="checkbox" id="m-copy" checked> Keep the original (mirror a copy)</label>
    <div class="drow"><button class="btn" id="m-cancel">Cancel</button><button class="btn primary" id="m-go">Mirror</button></div>`,d=>{
    d.querySelector('#m-cancel').onclick=closeDialog;
    d.querySelector('#m-go').onclick=()=>{const ax=+rval(d,'m-ax'),at=rval(d,'m-at'),copy=d.querySelector('#m-copy').checked;closeDialog();
      const snap=snapshot();const G=gizmoFrame();const c=at==='o'||!G?[0,0,0]:G.c;const made=[];
      for(const o of T){const pts=Ops.mirrorPoints(o.mesh.v,ax,c);
        if(copy){const m=o.mesh.clone();m.v=pts;if(!o.curve)Ops.flip(m,null);made.push(addObject(m,o.name+' mirror',o.layer,o.curve?{...o.curve}:null));}
        else{o.mesh.v=pts;if(!o.curve)Ops.flip(o.mesh,null);o.mesh.touch();markDirty(o);}}
      if(made.length){selClear();made.forEach(o=>SEL.objs.add(o.id));if(S.mode!=='object')setMode('object');}
      finishOp(snap,`Mirrored across ${['YZ','XZ','XY'][ax]}`);};});}
function openRevolveDialog(){
  const C=selCurves();if(!C.length)return toast('Select a profile curve');
  openDialog(`<h3>SubD Revolve</h3><p>Revolve ${C.length} curve${C.length>1?'s':''} around an axis through the world origin.</p>
    <div class="dlab">Axis</div>${radio('r-ax',[[0,'X'],[1,'Y'],[2,'Z']],2)}
    <div class="dlab">Segments</div>${radio('r-seg',[[4,'4'],[6,'6'],[8,'8'],[12,'12'],[16,'16']],8)}
    <div class="kv" style="padding:0"><label for="r-ang">Angle °</label><input class="fld" id="r-ang" value="360"></div>
    <div class="drow"><button class="btn" id="r-cancel">Cancel</button><button class="btn primary" id="r-go">Revolve</button></div>`,d=>{
    d.querySelector('#r-cancel').onclick=closeDialog;
    d.querySelector('#r-go').onclick=()=>{const ax=+rval(d,'r-ax'),seg=+rval(d,'r-seg'),ang=clamp(parseFloat(d.querySelector('#r-ang').value)||360,1,360);closeDialog();
      const axis=[0,0,0];axis[ax]=1;fromCurves('SubD revolve created',()=>C.map(c=>[CurveOps.revolve(crvIn(c),axis,seg,ang),'Revolve']));};});}

/* ================= Interactive tools: Curve (interpolate points) & Cut ================= */
let ITOOL=null;
function startITool(kind){if(ITOOL)finishITool();
  ITOOL=kind==='cut'?{kind,chain:null,hover:null,undo:false}:{kind,pts:[],cursor:null,closed:false};
  msg(kind==='cut'?'Cut: click edges or points to insert points — two points on one face split it · Enter or right-click to finish':'Curve: click points on the construction plane · click the first point to close · Enter or right-click to finish · Backspace removes the last point');
  ov.style.cursor='crosshair';refreshToolbar();requestRender();}
function finishITool(cancel){const t=ITOOL;if(!t)return;ITOOL=null;ov.style.cursor='default';
  if(t.kind==='curve'){if(!cancel&&t.pts.length>=2){pushUndo();primCount.Curve=(primCount.Curve||0)+1;const o=addCurve(t.pts,t.closed,'Curve '+primCount.Curve);if(S.mode!=='object')setMode('object');selClear();SEL.objs.add(o.id);onSelChange();refreshLayers();toast(`${t.closed?'Closed':'Open'} curve with ${t.pts.length} points`);}
    else msg('Curve cancelled');}
  else{msg(t.undo?'Cut finished':'Cut cancelled');sanitizeSel();onSelChange();scheduleSave();}
  requestRender();}
function cutCandidate(vp,x,y){const v=pickVertex(vp,x,y,9);if(v&&!v.o.curve)return {o:v.o,v:v.id,p:v.o.mesh.v[v.id]};
  let best=null,bd=10;for(const o of DOC.objects){if(!isPickable(o)||o.curve)continue;const pr=o.mesh.v.map(p=>project(vp,p));
    o.mesh.topo().edges.forEach(([a,b])=>{if(!pr[a]||!pr[b])return;const [d,t]=segDist(x,y,pr[a],pr[b]);if(d<bd){bd=d;best={o,a,b,t:clamp(t,.03,.97)};}});}
  if(best)best.p=vlerp(best.o.mesh.v[best.a],best.o.mesh.v[best.b],best.t);return best;}
function curvePoint(vp,x,y){let p=planeHit(vp,x,y,[0,0,0],cplaneN(vp));if(p&&S.snap)p=p.map(v=>Math.round(v/S.grid)*S.grid);return p;}
function iToolMove(vp,x,y){const t=ITOOL;if(t.kind==='curve')t.cursor=curvePoint(vp,x,y);else t.hover=cutCandidate(vp,x,y);HOVER.vp=vp;requestRender();}
function iToolClick(vp,x,y){const t=ITOOL;
  if(t.kind==='curve'){const p=curvePoint(vp,x,y);if(!p)return;if(t.pts.length>=3){const q=project(vp,t.pts[0]);if(q&&Math.hypot(q[0]-x,q[1]-y)<10){t.closed=true;finishITool();return;}}
    t.pts.push(p);msg(`Curve: ${t.pts.length} point${t.pts.length>1?'s':''} · Enter or right-click to finish`);requestRender();return;}
  const c=cutCandidate(vp,x,y);if(!c){msg('Cut: click on an edge or point of a SubD');return;}
  if(!t.undo){pushUndo();t.undo=true;}const m=c.o.mesh;const v=c.v!==undefined?c.v:Ops.splitEdge(m,c.a,c.b,c.t);
  if(t.chain&&t.chain.o===c.o&&t.chain.v!==v&&!m.topo().emap.has(ekey(t.chain.v,v))){if(!Ops.splitFaceBetween(m,t.chain.v,v))msg('Cut: those points are not on one face — started a new cut');else msg('Cut: face split · keep clicking, Enter to finish');}
  t.chain={o:c.o,v};t.hover=null;markDirty(c.o);requestRender();}
function drawITool(){const t=ITOOL;if(!t)return;
  for(const vp of VPS){if(!vp.rect)continue;const r=vp.rect;ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
    if(t.kind==='curve'){const pts=t.pts.slice();if(t.cursor&&HOVER.vp===vp)pts.push(t.cursor);
      if(pts.length>=2){const sp=sampleCurve(pts,false,12).map(p=>project(vp,p));ctx.strokeStyle='#16191f';ctx.lineWidth=1.6;ctx.beginPath();let m=false;sp.forEach(q=>{if(!q)return;m?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]);m=true;});ctx.stroke();}
      pts.forEach((p,i)=>{const q=project(vp,p);if(!q)return;ctx.beginPath();ctx.arc(q[0],q[1],i===0&&t.pts.length>=3?6:4,0,7);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#16191f';ctx.lineWidth=1.4;ctx.stroke();});}
    else{const mk=(p,col)=>{const q=project(vp,p);if(!q)return null;ctx.beginPath();ctx.arc(q[0],q[1],5,0,7);ctx.fillStyle=col;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();return q;};
      const a=t.chain&&objById(t.chain.o.id)?mk(t.chain.o.mesh.v[t.chain.v],'#16191f'):null;
      if(t.hover&&HOVER.vp===vp){const b=mk(t.hover.p,'#ff7a1a');if(a&&b&&t.hover.o===t.chain.o){ctx.setLineDash([5,4]);ctx.strokeStyle='#ff7a1a';ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();ctx.setLineDash([]);}}}
    ctx.restore();}}

/* ================= Command registry ================= */
const CMD={};
function C(id,label,run,opt={}){CMD[id]={id,label,run,...opt};}
const anySub=s=>s.v+s.e+s.f>0;
['Box','Sphere','Cylinder','Cone','Torus','Plane'].forEach(k=>C(k.toLowerCase(),'SubD '+k,()=>create(k),{alias:['subd'+k.toLowerCase()]}));
C('extrude','Extrude',()=>{const s=selSummary();
  if(s.f){if(compOp('Extruded faces',(m,c)=>C3(null,null,Ops.extrudeFaces(m,c.f,S.extrude,S.indiv)),c=>c.f.size)){if(S.tool==='select')S.tool='gumball';S.orient='normal';refreshToolbar();requestRender();}}
  else compOp('Extruded edges',(m,c)=>{const r=Ops.extrudeEdges(m,c.e,S.extrude);if(!r)throw 'Extrude works on faces or open (border) edges';return C3(null,r);},c=>c.e.size);},
  {key:'Ctrl+E',alias:['extrudesubd'],avail:s=>s.f>0||s.bE>0,why:'Select faces or open border edges'});
C('inset','Inset',()=>compOp('Inset faces',(m,c)=>C3(null,null,Ops.inset(m,c.f,S.inset)),c=>c.f.size),{alias:['insetsubd'],avail:s=>s.f>0,why:'Select faces'});
C('poke','SubD',()=>compOp('Poked faces',(m,c)=>C3(null,null,Ops.poke(m,c.f)),c=>c.f.size),{alias:['poke'],tip:'SubD (poke) — split each face around a centre point',avail:s=>s.f>0,why:'Select faces'});
C('bridge','Bridge',bridge,{alias:['bridgesubd'],avail:s=>s.f===2||s.bE>=2,why:'Select two faces (on one or two objects) or two open border edges'});
C('insertloop','Insert Loop',()=>compOp('Inserted edge loop',(m,c)=>{const out=new Set();for(const k of c.e){if(!m.topo().emap.has(k))continue;const r=Ops.insertLoop(m,k);if(r)r.forEach(x=>out.add(x));}if(!out.size)throw 'No quad ring runs through that edge';return C3(null,out);},c=>c.e.size),{key:'I',alias:['insertedge','insertedgeloop'],avail:s=>s.e>0,why:'Select an edge'});
C('fill','Fill Hole',()=>{const s=selSummary();if(s.bE)compOp('Filled hole',(m,c)=>{const r=Ops.fillHoles(m,c.e);if(!r)throw 'Select an edge on an open border';return C3(null,null,r);},c=>c.e.size);
  else objOp('Filled all holes',T=>T.forEach(o=>Ops.fillHoles(o.mesh,null)));},{alias:['fillsubd','fillhole'],avail:s=>s.bE>0||s.objs>0,why:'Select a border edge or an object'});
C('merge','Merge',()=>{const s=selSummary();
  if(s.f>=2)compOp('Merged faces',(m,c)=>{if(c.f.size<2)return;Ops.mergeFaces(m,c.f);return C3();},c=>c.f.size>=2);
  else compOp('Merged points',(m,c)=>{if(c.v.size<2)throw 'Select two or more points';return C3(Ops.mergeGroups(m,[[...c.v]]));},c=>c.v.size);},
  {alias:['mergeverts','mergetocenter','mergefaces','mergeallfaces'],tip:'Merge points to their centre, or merge adjacent faces into one',avail:s=>s.v>=2||s.f>=2,why:'Select two or more points, or adjacent faces'});
C('collapse','Collapse',()=>compOp('Collapsed',(m,c)=>{const p=[...c.e].map(eparse);c.f.forEach(f=>m.f[f].forEach((v,i)=>{if(i)p.push([m.f[f][0],v]);}));Ops.mergeGroups(m,Ops.unionGroups(m.v.length,p));return C3();},c=>c.e.size||c.f.size),{avail:s=>s.e>0||s.f>0,why:'Select edges or faces'});
C('weld','Weld',()=>{const s=selSummary();if(s.v>=2)compOp('Welded points',(m,c)=>{const r=Ops.weld(m,c.v,S.weldTol);if(!r)throw `No points closer than ${S.weldTol}`;return C3(r);},c=>c.v.size);
  else objOp('Welded coincident points',T=>T.forEach(o=>Ops.weld(o.mesh,null,S.weldTol)));},{avail:s=>s.v>=2||s.objs>0,why:'Select points or an object'});
C('connect','Connect',()=>compOp('Connected points',(m,c)=>{const r=Ops.connect(m,c.v);if(!r)throw 'Pick two non-adjacent points on the same face';return C3(r);},c=>c.v.size),{avail:s=>s.v>=2,why:'Select two points on one face'});
C('crease','Crease',()=>{const s=selSummary();const snap=snapshot();let n=0;
  for(const o of objTargets())o.mesh.topo().edges.forEach(([a,b])=>{o.mesh.creases.add(ekey(a,b));n++;markDirty(o);});
  for(const [o,c] of compTargets()){creaseEdges(o.mesh,c).forEach(k=>{o.mesh.creases.add(k);n++;});markDirty(o);}
  if(!n){toast('No edges to crease');return;}finishOp(snap,`Creased ${n} edge${n>1?'s':''}`);},{alias:['creasesubd'],avail:s=>s.e>0||s.f>0||s.v>=2||s.objs>0,why:'Select edges, faces, points or objects'});
C('uncrease','Uncrease',()=>{const snap=snapshot();let n=0;
  for(const o of objTargets()){n+=o.mesh.creases.size;o.mesh.creases.clear();markDirty(o);}
  for(const [o,c] of compTargets()){creaseEdges(o.mesh,c).forEach(k=>{if(o.mesh.creases.delete(k))n++;});markDirty(o);}
  finishOp(snap,`Removed ${n} crease${n===1?'':'s'}`);},{alias:['removecrease'],avail:s=>s.e>0||s.f>0||s.v>=2||s.objs>0,why:'Select edges, faces, points or objects'});
C('flip','Flip',()=>{const snap=snapshot();objTargets().forEach(o=>{Ops.flip(o.mesh,null);markDirty(o);});compTargets().forEach(([o,c])=>{if(c.f.size){Ops.flip(o.mesh,c.f);markDirty(o);}});finishOp(snap,'Flipped normals');},
  {alias:['dir','flipnormals'],avail:s=>s.f>0||s.objs>0,why:'Select faces or objects'});
C('delete','Delete',()=>{const snap=snapshot();objTargets(false,true).forEach(removeObject);
  for(const [id,c] of [...SEL.comps]){const o=objById(id);if(!o||!o.curve||!c.v.size)continue;o.mesh.v=o.mesh.v.filter((_,i)=>!c.v.has(i));SEL.comps.delete(id);if(o.mesh.v.length<2)removeObject(o);else markDirty(o);}
  try{for(const [o,c] of compTargets()){deleteMixed(o.mesh,c);SEL.comps.delete(o.id);markDirty(o);}}catch(e){restore(snap);toast(errText(e));return;}
  finishOp(snap,'Deleted');},{key:'Del',avail:s=>s.objs+s.v+s.e+s.f+s.crv+s.cv>0,why:'Select something to delete'});
function extractFaces(keep){const T=compTargets().filter(([o,c])=>c.f.size);if(!T.length)return toast('Select faces first');pushUndo();const made=[];
  for(const [o,c] of T){const sub=Ops.subMesh(o.mesh,[...c.f]);made.push(addObject(sub,o.name+(keep?' copy':' part'),o.layer));if(!keep){Ops.deleteFaces(o.mesh,c.f);markDirty(o);}}
  for(const o of [...DOC.objects])if(!o.mesh.f.length)removeObject(o);
  selClear();made.forEach(o=>SEL.objs.add(o.id));setMode('object');onSelChange();refreshLayers();msg(keep?'Duplicated faces as a new object':'Extracted faces to a new object');}
C('extract','Extract Faces',()=>extractFaces(false),{alias:['extractsubdface'],avail:s=>s.f>0,why:'Select faces'});
C('duplicate','Duplicate',()=>{const T=objTargets(false,true);if(T.length){pushUndo();const n=T.map(o=>addObject(o.mesh.clone(),o.name+' copy',o.layer,o.curve?{...o.curve}:null));selClear();n.forEach(o=>SEL.objs.add(o.id));onSelChange();refreshLayers();msg('Duplicated in place — drag the gumball to move');}else extractFaces(true);},
  {key:'Ctrl+D',alias:['copy','copyinplace'],avail:s=>s.objs+s.crv>0||s.f>0,why:'Select objects or faces'});
C('join','Join',()=>objOp('',T=>{const base=T[0];const r=Ops.joinWeld(T.map(o=>o.mesh),Math.max(S.weldTol,1e-6));base.mesh=r.mesh;T.slice(1).forEach(removeObject);
  msg(r.welded?`Joined ${T.length} SubDs — ${r.welded} matching edge point${r.welded>1?'s':''} welded`:`Joined ${T.length} SubDs (no touching edges to weld)`);},2),{key:'Ctrl+J',tip:'Join SubDs, welding edges that touch',avail:s=>s.objs>=2,why:'Select two or more SubDs'});
C('explode','Explode',()=>objOp('',T=>{let n=0;for(const o of T){const pcs=Ops.explodePieces(o.mesh);if(pcs.length<2)continue;pcs.slice(1).forEach((fs,i)=>{addObject(Ops.subMesh(o.mesh,fs),`${o.name} ${i+2}`,o.layer);n++;});o.mesh=Ops.subMesh(o.mesh,pcs[0]);}
  if(!n)throw 'Nothing to explode';msg(`Exploded into ${n+T.length} SubDs`);}),{tip:'Explode — split at creases (or into single faces when there are no creases)',avail:s=>s.objs>0,why:'Select a SubD'});
C('stitch','Stitch',stitch,{tip:'Stitch — weld two open edge chains (or two points) together, across objects too',avail:s=>s.v===2||s.bE>=2,why:'Select two points, or the open edges of two borders'});
C('cut','Cut',()=>startITool('cut'),{alias:['insertpoint','multicut','knife'],tip:'Cut — click edges to insert points; consecutive points split the face',avail:()=>DOC.objects.some(o=>isPickable(o)&&!o.curve),why:'Create a SubD first'});
C('offset','Offset',()=>objOp('',T=>{T.forEach(o=>{const r=Ops.offsetMesh(o.mesh,S.offset,S.offSolid);if(S.offSolid)o.mesh=r;else addObject(r,o.name+' offset',o.layer);});msg(S.offSolid?`Thickened by ${S.offset}`:`Offset copy at ${S.offset}`);},1,true),
  {alias:['offsetsubd','thicken'],tip:'Offset — copy or thicken by the distance in Properties',avail:s=>s.objs>0||s.compObjs>0,why:'Select a SubD'});
C('mirror','Mirror',openMirrorDialog,{tip:'Mirror objects across a plane',avail:s=>s.objs+s.crv+s.compObjs>0,why:'Select objects or curves'});
const selCurves=()=>[...SEL.objs].map(objById).filter(o=>o&&o.curve&&isPickable(o));
const crvIn=o=>({pts:o.mesh.v,closed:o.curve.closed});
function fromCurves(label,make){const snap=snapshot();try{const ms=make();const made=ms.map(([m,n])=>addObject(m,n));selClear();made.forEach(o=>SEL.objs.add(o.id));if(S.mode!=='object')setMode('object');finishOp(snap,label);}catch(e){restore(snap);toast(errText(e));}}
C('curve','Curve',()=>startITool('curve'),{alias:['interpcrv','interpolate','curveinterpolate'],tip:'Curve: interpolate points — click points, Enter to finish'});
C('sweep','Sweep',()=>fromCurves('SubD sweep created',()=>{const c=selCurves();if(c.length<2)throw 'Select the rail curve, then the profile curve';return [[CurveOps.sweep(crvIn(c[0]),crvIn(c[1])),'Sweep']];}),{alias:['subdsweep','sweep1'],tip:'SubD Sweep — select the rail first, then the profile',avail:s=>s.crv>=2,why:'Select a rail curve, then a profile curve'});
C('loft','Loft',()=>fromCurves('SubD loft created',()=>{const c=selCurves();if(c.length<2)throw 'Select two or more curves in order';if(new Set(c.map(x=>x.curve.closed)).size>1)throw 'Loft curves must all be open or all closed';return [[CurveOps.loft(c.map(crvIn)),'Loft']];}),{alias:['subdloft'],tip:'SubD Loft — through curves in the order you selected them',avail:s=>s.crv>=2,why:'Select two or more curves'});
C('revolve','Revolve',openRevolveDialog,{alias:['subdrevolve'],tip:'SubD Revolve — revolve curves around an axis',avail:s=>s.crv>=1,why:'Select a profile curve'});
C('separate','Separate',()=>objOp('Separated parts',T=>{let n=0;for(const o of T){const comps=Ops.components(o.mesh);if(comps.length<2)continue;
  comps.slice(1).forEach((fs,i)=>{addObject(Ops.subMesh(o.mesh,fs),`${o.name} ${i+2}`,o.layer);n++;});o.mesh=Ops.subMesh(o.mesh,comps[0]);}if(!n)throw 'Object is a single connected piece';}),{alias:['explode'],avail:s=>s.objs>0,why:'Select an object'});
C('symmetrize','Symmetrize',()=>objOp(`Symmetrized across ${AX[S.symAxis]} = 0`,T=>T.forEach(o=>{Ops.symmetrize(o.mesh,S.symAxis,Math.max(1e-4,S.weldTol));SEL.comps.delete(o.id);}),1,true),{alias:['reflect','mirror','reflectsubd'],avail:s=>s.objs>0||s.compObjs>0,why:'Select an object'});
C('subdivide','Subdivide',()=>objOp('Subdivided control net',T=>T.forEach(o=>{Ops.subdivideCage(o.mesh);SEL.comps.delete(o.id);}),1,true),{alias:['subdividesubd'],avail:s=>s.objs>0||s.compObjs>0,why:'Select an object'});
C('hide','Hide',()=>{const T=objTargets(false,true);pushUndo();T.forEach(o=>{o.hidden=true;});sanitizeSel();onSelChange();msg(`Hid ${T.length} object(s)`);},{key:'Ctrl+H',avail:s=>s.objs+s.crv>0,why:'Select objects'});
C('showall','Show All',()=>{pushUndo();DOC.objects.forEach(o=>o.hidden=false);onSelChange();msg('All objects shown');},{alias:['show'],avail:()=>DOC.objects.some(o=>o.hidden),why:'Nothing is hidden'});
C('loop','Select Loop',()=>selOp((m,c)=>{const r=new Set(c.e);c.e.forEach(k=>Ops.loopKeys(m,k).forEach(x=>r.add(x)));return C3(c.v,r,c.f);}),{key:'L',alias:['selloop'],avail:s=>s.e>0,why:'Select an edge'});
C('ring','Select Ring',()=>selOp((m,c)=>{const r=new Set(c.e);c.e.forEach(k=>Ops.ringKeys(m,k).forEach(x=>r.add(x)));return C3(c.v,r,c.f);}),{alias:['selring'],avail:s=>s.e>0,why:'Select an edge'});
C('grow','Grow Selection',()=>growShrink(true),{key:'>',alias:['selgrow'],avail:anySub,why:'Select sub-objects'});
C('shrink','Shrink Selection',()=>growShrink(false),{key:'<',alias:['selshrink'],avail:anySub,why:'Select sub-objects'});
C('invert','Invert Selection',invertSel,{key:'Ctrl+I',alias:['selinvert']});
C('selall','Select All',selectAll,{key:'Ctrl+A',alias:['selectall']});
C('selnone','Select None',()=>{selClear();onSelChange();},{key:'Esc',alias:['selectnone']});
C('zs','Zoom Selected',()=>zoomBox(activeVp(),selBBox(true)),{key:'F',alias:['zoomselected','frame']});
C('ze','Zoom Extents',()=>zoomBox(activeVp(),selBBox(false)),{alias:['zoomextents']});
C('zea','Zoom Extents All',()=>VPS.forEach(v=>{if(v.rect)zoomBox(v,selBBox(false));}),{key:'A'});
C('smooth','Smooth / Box Display',()=>{S.smooth=!S.smooth;DOC.objects.forEach(markDirty);refreshToolbar();msg(S.smooth?'Smooth SubD display':'Box (control net) display');},{key:'Tab',alias:['togglesubddisplay']});
C('clean','Clean Display',()=>{const vp=activeVp();vp.display=vp.display==='clean'?'shaded':'clean';layoutLabels();refreshToolbar();requestRender();msg(vp.display==='clean'?'Clean display (arctic lighting)':'Shaded display');},{key:'K',alias:['arctic']});
C('quad','4 Viewports',()=>{S.layout=S.layout==='quad'?'single':'quad';layout();refreshToolbar();},{alias:['4view','4views']});
C('undo','Undo',undo,{key:'Ctrl+Z'});C('redo','Redo',redo,{key:'Ctrl+Y'});
C('new','New',()=>{pushUndo();for(const o of [...DOC.objects])removeObject(o);newDoc();refreshAll();toast('New model');});
C('save','Save Project',saveProject,{key:'Ctrl+S'});
C('open','Open Project',()=>pickFile('.json,application/json',f=>f.text().then(openProject)),{key:'Ctrl+O'});
C('import','Import',()=>pickFile('.obj,.fbx,.stl',importFile),{key:'Ctrl+I',alias:['importobj','importfbx','importstl']});
C('download','Download',openExportDialog,{alias:['export','exportobj','exportfbx','exportstl']});
C('newlayer','New Layer',addLayer,{alias:['layer']});
C('help','Help',()=>toggleHelp(),{key:'?'});
C('move','Move',()=>setTool('move'),{key:'W'});C('rotate','Rotate',()=>setTool('rotate'),{key:'E'});C('scale','Scale',()=>setTool('scale'),{key:'R'});
C('gumball','Gumball',()=>setTool('gumball'),{key:'G'});C('select','Select',()=>setTool('select'),{key:'Q'});
CMD.import.key='';
function runCmd(id){const c=CMD[id];if(!c)return false;if(ITOOL&&!['undo','redo','help','zs','ze','zea','smooth','clean','quad'].includes(id))finishITool();if(c.avail&&!c.avail(selSummary())){toast(`${c.label}: ${c.why||'not available for this selection'}`);return true;}
  if(!['undo','redo','help'].includes(id))S.lastCmd=id;c.run();return true;}
function findCmd(name){name=name.trim().toLowerCase().replace(/^[_\-!]+/,'');if(!name)return null;const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  for(const id in CMD){const c=CMD[id];if(id===name||norm(c.label)===norm(name)||(c.alias||[]).includes(name))return id;}
  const m=Object.keys(CMD).filter(id=>id.startsWith(name)||norm(CMD[id].label).startsWith(norm(name)));return m.length===1?m[0]:null;}
function setTool(t){S.tool=t;refreshToolbar();requestRender();msg({select:'Select',gumball:'Gumball',move:'Move',rotate:'Rotate',scale:'Scale'}[t]+' tool');}

/* ================= Input ================= */
let PTR=null;
function resetPointer(){PTR=null;}
function localXY(e){const r=ov.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
function vpAt(x,y){return VPS.find(v=>v.rect&&x>=v.rect.x&&x<v.rect.x+v.rect.w&&y>=v.rect.y&&y<v.rect.y+v.rect.h);}
ov.addEventListener('contextmenu',e=>e.preventDefault());
ov.addEventListener('pointerdown',e=>{
  closeMenu();hideTip();if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
  const {x,y}=localXY(e),vp=vpAt(x,y);if(!vp)return;const vi=VPS.indexOf(vp);
  if(S.active!==vi){S.active=vi;layoutLabels();refreshToolbar();requestRender();}
  ov.setPointerCapture(e.pointerId);updateCam(vp);const ctrl=e.ctrlKey||e.metaKey;
  if(e.button===2||e.button===1){const nav=e.button===1?'pan':ctrl&&e.shiftKey?'rot':e.shiftKey?'pan':ctrl?'zoom':vp.proj==='persp'?'rot':'pan';
    PTR={kind:'nav',nav,vp,x,y,sx:x,sy:y,btn:e.button,moved:false,before:viewState(vp)};return;}
  if(e.button!==0)return;
  if(ITOOL){iToolClick(vp,x,y);PTR={kind:'none'};return;}
  if(!DRAG){const G=gizmoFrame();if(G){const h=hitHandle(gizmoHandles(vp,G),x,y);if(h&&beginXform(vp,h,x,y)){PTR={kind:'xform'};requestRender();return;}}}
  if(ctrl&&e.shiftKey){ // Rhino sub-object pick, any type, any mode
    const c=pickAnyComponent(vp,x,y);const was=isSelected(c);if(c&&!was)selApply([c],'add');
    PTR={kind:'left',vp,x,y,sx:x,sy:y,hit:c,mod:'any',was,moved:false};return;}
  const mod=e.shiftKey?'add':ctrl?'remove':'replace';
  PTR={kind:'left',vp,x,y,sx:x,sy:y,hit:pickCurrent(vp,x,y),mod,moved:false};
});
ov.addEventListener('pointermove',e=>{
  const {x,y}=localXY(e);
  if(!PTR||PTR.kind==='none'){const vp=vpAt(x,y);if(ITOOL){if(vp){updateCam(vp);iToolMove(vp,x,y);}return;}if(!PTR)scheduleHover(x,y,(e.ctrlKey||e.metaKey)&&e.shiftKey);return;}
  const dx=x-PTR.x,dy=y-PTR.y;
  if(PTR.kind==='nav'){if(Math.hypot(x-PTR.sx,y-PTR.sy)>3)PTR.moved=true;const vp=PTR.vp;
    if(PTR.nav==='rot')navRotate(vp,dx,dy);else if(PTR.nav==='pan')navPan(vp,dx,dy);else navZoom(vp,Math.exp(dy*0.006));
    PTR.x=x;PTR.y=y;requestRender();return;}
  if(PTR.kind==='xform'){updateXform(x,y,e);return;}
  if(PTR.kind==='left'){PTR.x=x;PTR.y=y;
    if(!PTR.moved&&Math.hypot(x-PTR.sx,y-PTR.sy)>4){PTR.moved=true;
      if(PTR.hit&&(PTR.mod==='replace'||PTR.mod==='any')){if(PTR.mod==='replace'&&!isSelected(PTR.hit))selApply([PTR.hit],'replace');
        if(beginXform(PTR.vp,{id:'drag',type:'mv-free',kind:'dot'},PTR.sx,PTR.sy)){PTR={kind:'xform'};updateXform(x,y,e);return;}}
      PTR.kind='box';if(PTR.mod==='any'){PTR.mod='add';PTR.anyType=true;}}
    requestRender();return;}
  if(PTR.kind==='box'){PTR.x=x;PTR.y=y;requestRender();}
});
function endPtr(e){
  if(!PTR)return;const P=PTR;PTR=null;
  if(P.kind==='nav'){if(!P.moved&&P.btn===2&&ITOOL){finishITool();}else if(!P.moved&&P.btn===2){if(S.lastCmd&&CMD[S.lastCmd]){msg('Repeat: '+CMD[S.lastCmd].label);runCmd(S.lastCmd);}}else if(P.moved){P.vp.hist.push(P.before);P.vp.fut.length=0;}}
  else if(P.kind==='xform')endXform();
  else if(P.kind==='left'){if(P.mod==='any'){if(P.hit&&P.was)selApply([P.hit],'remove');}else if(P.hit)selApply([P.hit],P.mod);else if(P.mod==='replace'&&selCount()){selClear();onSelChange();}}
  else if(P.kind==='box')boxSelect(P.vp,P.sx,P.sy,P.x,P.y,P.mod,P.anyType?(S.mode==='object'?'vertex':S.mode):S.mode);
  requestRender();}
ov.addEventListener('pointerup',endPtr);ov.addEventListener('pointercancel',endPtr);
ov.addEventListener('dblclick',e=>{const {x,y}=localXY(e),vp=vpAt(x,y);if(!vp)return;const any=(e.ctrlKey||e.metaKey)&&e.shiftKey;
  if(S.mode==='edge'||any){const h=pickEdge(vp,x,y);if(h){const r=Ops.loopKeys(h.o.mesh,h.id);if(!e.shiftKey)selClear();const c=cs(h.o);r.forEach(k=>c.e.add(k));onSelChange();msg(`Edge loop: ${r.size} edges`);return;}}
  if(S.mode==='face'){const h=pickFace(vp,x,y);if(h){const comps=Ops.components(h.o.mesh).find(c=>c.includes(h.id));selClear();cs(h.o).f=new Set(comps);onSelChange();}}});
ov.addEventListener('wheel',e=>{e.preventDefault();const {x,y}=localXY(e),vp=vpAt(x,y);if(!vp)return;
  const d=e.deltaMode===1?e.deltaY*16:e.deltaY;zoomAt(vp,x,y,Math.exp(clamp(d,-200,200)*0.0015));requestRender();},{passive:false});
let hoverReq=null;
function scheduleHover(x,y,any){const first=!hoverReq;hoverReq={x,y,any};if(first)requestAnimationFrame(()=>{const {x,y,any}=hoverReq;hoverReq=null;doHover(x,y,any);});}
function doHover(x,y,any){
  const vp=vpAt(x,y);if(!vp)return;updateCam(vp);
  const G=gizmoFrame();const h=G&&!any?hitHandle(gizmoHandles(vp,G),x,y):null;
  let c=null;if(!h){if(any)c=pickAnyComponent(vp,x,y);else if(S.mode==='vertex')c=pickVertex(vp,x,y);else if(S.mode==='edge')c=pickEdge(vp,x,y);else if(S.mode==='face')c=pickFace(vp,x,y);}
  const key=v=>v?[v.o.id,v.t,v.id].join('|'):'';
  const changed=(HOVER.handle&&HOVER.handle.id)!==(h&&h.id)||key(HOVER.comp)!==key(c)||HOVER.vp!==vp;
  HOVER.handle=h;HOVER.comp=c;HOVER.vp=vp;ov.style.cursor=h?'grab':'default';
  const p=planeHit(vp,x,y,[0,0,0],cplaneN(vp));$('#coords').textContent=p?`x ${p[0].toFixed(3)}  y ${p[1].toFixed(3)}  z ${p[2].toFixed(3)}`:'';
  if(changed)requestRender();}
window.addEventListener('keyup',e=>{if(e.key==='Control'||e.key==='Shift'||e.key==='Meta'){if(hoverReq)hoverReq.any=false;if(HOVER.comp&&S.mode==='object'){HOVER.comp=null;requestRender();}}});
ov.addEventListener('pointerleave',()=>{if(hoverReq)hoverReq.any=false;HOVER.comp=null;HOVER.handle=null;requestRender();});

window.addEventListener('keydown',e=>{
  const tag=(e.target.tagName||'').toLowerCase();const typing=tag==='input'||tag==='textarea'||tag==='select';
  if(!$('#dialog').hidden){if(e.key==='Escape')closeDialog();return;}
  if(typing){if(e.key==='Escape')e.target.blur();return;}
  const k=e.key,ctrl=e.ctrlKey||e.metaKey;
  if(ITOOL){if(k==='Escape'){finishITool(ITOOL.kind==='curve');return;}if(k==='Enter'){finishITool();return;}if(k==='Backspace'&&ITOOL.kind==='curve'){e.preventDefault();ITOOL.pts.pop();requestRender();return;}}
  if(k==='Escape'){if(DRAG){cancelXform();resetPointer();}else if(!$('#menu').hidden)closeMenu();else if(!$('#help').hidden)toggleHelp(false);else{selClear();onSelChange();}return;}
  if(ctrl){const map={z:e.shiftKey?'redo':'undo',y:'redo',a:'selall',i:'invert',d:'duplicate',e:'extrude',j:'join',s:'save',h:'hide',o:'open'};const id=map[k.toLowerCase()];if(id){e.preventDefault();runCmd(id);}return;}
  if(e.altKey)return;
  const vp=activeVp();
  switch(k){
    case 'Tab':e.preventDefault();runCmd('smooth');break;
    case '1':case 'F8':e.preventDefault();setMode('object');break;
    case '2':case 'F9':e.preventDefault();setMode('vertex');break;
    case '3':case 'F10':e.preventDefault();setMode('edge');break;
    case '4':case 'F11':e.preventDefault();setMode('face');break;
    case 'q':case 'Q':setTool('select');break;case 'w':case 'W':setTool('move');break;case 'e':case 'E':setTool('rotate');break;case 'r':case 'R':setTool('scale');break;case 'g':case 'G':setTool('gumball');break;
    case 'f':case 'F':runCmd('zs');break;case 'a':case 'A':runCmd('zea');break;case 'k':case 'K':runCmd('clean');break;
    case 'i':case 'I':runCmd('insertloop');break;case 'l':case 'L':runCmd('loop');break;
    case 'b':case 'B':S.soft=!S.soft;refreshToolbar();requestRender();msg('Soft selection '+(S.soft?'on':'off'));break;
    case 'x':case 'X':S.snap=!S.snap;refreshToolbar();msg('Grid snap '+(S.snap?'on':'off'));break;
    case 'c':case 'C':S.showCage=!S.showCage;refreshToolbar();requestRender();break;
    case 'Delete':case 'Backspace':e.preventDefault();runCmd('delete');break;
    case '>':case '.':runCmd('grow');break;case '<':case ',':runCmd('shrink');break;
    case '?':toggleHelp();break;
    case ' ':e.preventDefault();setCmdCollapsed(false);$('#cmd').focus();break;
    case 'Enter':if(S.lastCmd){msg('Repeat: '+CMD[S.lastCmd].label);runCmd(S.lastCmd);}break;
    case 'Home':if(vp.hist.length){vp.fut.push(viewState(vp));setView(vp,vp.hist.pop());}break;
    case 'End':if(vp.fut.length){vp.hist.push(viewState(vp));setView(vp,vp.fut.pop());}break;
    case 'PageUp':navZoom(vp,1/1.15);requestRender();break;case 'PageDown':navZoom(vp,1.15);requestRender();break;
    case 'ArrowLeft':case 'ArrowRight':case 'ArrowUp':case 'ArrowDown':{e.preventDefault();const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[k];
      if(e.shiftKey||vp.proj==='ortho')navPan(vp,-d[0]*30,-d[1]*30);else navRotate(vp,d[0]*15,d[1]*15);requestRender();break;}
  }
});

/* ================= Tooltips (labels + shortcuts only on hover) ================= */
const tipEl=$('#tip');let tipFor=null,tipT=0;
function showTip(el){const t=el.dataset.tip;if(!t)return;const k=el.dataset.key;tipEl.innerHTML='';const s=document.createElement('span');s.textContent=t;tipEl.append(s);
  if(k){const kb=document.createElement('kbd');kb.textContent=k;tipEl.append(kb);}tipEl.hidden=false;
  const r=el.getBoundingClientRect(),w=tipEl.offsetWidth,h=tipEl.offsetHeight;let top=r.bottom+8;if(top+h>innerHeight-8)top=r.top-h-8;
  tipEl.style.left=clamp(r.left+r.width/2-w/2,8,innerWidth-w-8)+'px';tipEl.style.top=top+'px';}
function hideTip(){clearTimeout(tipT);tipEl.hidden=true;tipFor=null;}
document.addEventListener('mouseover',e=>{const el=e.target.closest&&e.target.closest('[data-tip]');if(el===tipFor)return;hideTip();if(!el)return;tipFor=el;tipT=setTimeout(()=>showTip(el),350);});
document.addEventListener('pointerdown',hideTip,true);

/* ================= UI: icons, toolbar ================= */
const IC={
  file:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  import:'<path d="M3.5 12h11m0 0-4-4m4 4-4 4"/><path d="M13 4h4.5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H13"/>',
  download:'<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  box:'<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  sphere:'<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3.2"/><path d="M12 3.5c2.3 2 3.4 5 3.4 8.5s-1.1 6.5-3.4 8.5"/>',
  cylinder:'<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6"/>',
  cone:'<path d="M12 3 5 18M12 3l7 15"/><ellipse cx="12" cy="18" rx="7" ry="2.6"/>',
  torus:'<ellipse cx="12" cy="12" rx="9" ry="5.6"/><ellipse cx="12" cy="11.4" rx="3.8" ry="1.7"/>',
  plane:'<path d="M3 16 8 8h13l-5 8z"/><path d="M5.5 12h13M11.5 8l-2.5 8"/>',
  object:'<path d="M7.5 5.2C11 3 17 3.5 19 8.5s-.5 11-6 11.3S4.5 17 4.3 12.6 5 6.8 7.5 5.2z"/>',
  vertex:'<path d="M6 6h12v12H6z" opacity=".45"/><rect x="3.8" y="3.8" width="4.4" height="4.4" fill="currentColor" stroke="none"/><rect x="15.8" y="3.8" width="4.4" height="4.4" fill="currentColor" stroke="none"/><rect x="3.8" y="15.8" width="4.4" height="4.4" fill="currentColor" stroke="none"/><rect x="15.8" y="15.8" width="4.4" height="4.4" fill="currentColor" stroke="none"/>',
  edge:'<path d="M6 6h12v12H6z" opacity=".45"/><path d="M6 5v14" stroke-width="3.2"/>',
  face:'<path d="M6 6h12v12H6z" fill="currentColor" fill-opacity=".38"/>',
  select:'<path d="M6 3.5 18.5 10l-5.3 1.8-2 5.6z"/>',
  gumball:'<path d="M12 12V4.5m0 0-2.3 2.3M12 4.5l2.3 2.3M12 12h7.5m0 0-2.3-2.3M19.5 12l-2.3 2.3M12 12l-5.5 5.5"/><path d="M6.8 8.5a7 7 0 0 0 8.7 8.7"/>',
  move:'<path d="M12 3v18M3 12h18M12 3 9.7 5.3M12 3l2.3 2.3M12 21l-2.3-2.3M12 21l2.3-2.3M3 12l2.3-2.3M3 12l2.3 2.3M21 12l-2.3-2.3M21 12l-2.3 2.3"/>',
  rotate:'<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.5H15"/>',
  scale:'<path d="M4 20h7v-7H4z"/><path d="M13 11l7-7m0 0h-5m5 0v5"/>',
  smooth:'<path d="M4 17c2.5-8 13.5-8 16 0"/><path d="M4 17 8 8l8 0 4 9" opacity=".4"/>',
  cage:'<path d="M4 6h16v12H4zM9.3 6v12M14.7 6v12M4 12h16"/>',
  clean:'<circle cx="12" cy="10" r="4.2"/><path d="M5 19.5h14" /><path d="M7.5 17h9" opacity=".45"/>',
  curve:'<path d="M4 18c3-10 6-12 8-8s5 2 8-6"/><circle cx="4" cy="18" r="1.6" fill="currentColor"/><circle cx="20" cy="4" r="1.6" fill="currentColor"/>',
  snap:'<path d="M6 4v8a6 6 0 0 0 12 0V4"/><path d="M6 8h3.5M14.5 8H18"/>',
  sym:'<path d="M12 3v18" stroke-dasharray="2 2.2"/><path d="M9 7 4 12l5 5zM15 7l5 5-5 5z"/>',
  soft:'<circle cx="12" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="12" r="5.8" opacity=".6"/><circle cx="12" cy="12" r="9.2" opacity=".3"/>',
  orient:'<path d="M5 19 19 5M19 5h-5M19 5v5"/><path d="M4 20h7" opacity=".5"/>',
  quad:'<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M12 3.5v17M3.5 12h17"/>',
  frame:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><circle cx="12" cy="12" r="3"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .9-1 1.6v.4"/><circle cx="12" cy="17" r=".7" fill="currentColor"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeoff:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><path d="M4 4l16 16"/>',
  lock:'<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  unlock:'<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7"/>'};
const svg=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const TB=[
  {brand:1},
  {id:'file',icon:'file',tip:'Project — new, open, save',menu:'file'},{id:'import',icon:'import',tip:'Import OBJ, FBX or STL as SubD',cmd:'import'},{id:'download',icon:'download',tip:'Download as OBJ, FBX or STL',cmd:'download'},{sep:1},
  {id:'undo',icon:'undo',tip:'Undo',key:'Ctrl+Z',cmd:'undo'},{id:'redo',icon:'redo',tip:'Redo',key:'Ctrl+Y',cmd:'redo'},{sep:1},
  {id:'box',icon:'box',tip:'SubD Box',cmd:'box'},{id:'sphere',icon:'sphere',tip:'SubD Sphere',cmd:'sphere'},{id:'cylinder',icon:'cylinder',tip:'SubD Cylinder',cmd:'cylinder'},
  {id:'cone',icon:'cone',tip:'SubD Cone',cmd:'cone'},{id:'torus',icon:'torus',tip:'SubD Torus',cmd:'torus'},{id:'plane',icon:'plane',tip:'SubD Plane',cmd:'plane'},{sep:1},
  {seg:[{id:'m-object',icon:'object',tip:'Pick objects',key:'1',mode:'object'},{id:'m-vertex',icon:'vertex',tip:'Pick points',key:'2',mode:'vertex'},{id:'m-edge',icon:'edge',tip:'Pick edges',key:'3',mode:'edge'},{id:'m-face',icon:'face',tip:'Pick faces',key:'4',mode:'face'}]},{sep:1},
  {seg:[{id:'t-select',icon:'select',tip:'Select only',key:'Q',tool:'select'},{id:'t-gumball',icon:'gumball',tip:'Gumball — move, rotate, scale',key:'G',tool:'gumball'},{id:'t-move',icon:'move',tip:'Move',key:'W',tool:'move'},{id:'t-rotate',icon:'rotate',tip:'Rotate',key:'E',tool:'rotate'},{id:'t-scale',icon:'scale',tip:'Scale',key:'R',tool:'scale'}]},{sep:1},
  {id:'orient',icon:'orient',tip:'Gumball aligned to normal',tog:'orient'},{id:'snap',icon:'snap',tip:'Grid & angle snap (hold Alt to invert)',key:'X',tog:'snap'},
  {id:'sym',icon:'sym',tip:'Symmetry modelling',tog:'sym'},{id:'soft',icon:'soft',tip:'Soft selection',key:'B',tog:'soft'},{sep:1},
  {id:'smooth',icon:'smooth',tip:'Smooth / box display',key:'Tab',cmd:'smooth'},{id:'cage',icon:'cage',tip:'Show control net in object mode',key:'C',tog:'showCage'},{id:'clean',icon:'clean',tip:'Clean display — arctic-style ambient lighting',key:'K',cmd:'clean'},
  {spacer:1},{id:'frame',icon:'frame',tip:'Zoom selected',key:'F',cmd:'zs'},{id:'quad',icon:'quad',tip:'Single / 4 viewports',cmd:'quad'},{id:'help',icon:'help',tip:'Shortcuts & navigation',key:'?',cmd:'help'}];
function buildToolbar(){
  const bar=$('#topbar');bar.innerHTML='';
  const mkBtn=b=>{const el=document.createElement('button');el.className='tb';el.id='b-'+b.id;el.dataset.tip=b.tip;if(b.key)el.dataset.key=b.key;el.innerHTML=svg(b.icon);el.setAttribute('aria-label',b.tip);
    el.onclick=()=>{hideTip();if(b.cmd)runCmd(b.cmd);else if(b.mode)setMode(b.mode);else if(b.tool)setTool(b.tool);else if(b.menu)openFileMenu(el);
      else if(b.tog){if(b.tog==='orient')S.orient=S.orient==='world'?'normal':'world';else S[b.tog]=!S[b.tog];refreshToolbar();refreshProps();requestRender();
        msg({orient:'Gumball orientation: '+S.orient,snap:'Snap '+(S.snap?'on':'off'),sym:`Symmetry ${S.sym?'on':'off'} (${AX[S.symAxis]} axis)`,soft:'Soft selection '+(S.soft?'on':'off'),showCage:'Control net '+(S.showCage?'shown':'hidden')}[b.tog]);}};return el;};
  for(const b of TB){
    if(b.brand){const d=document.createElement('div');d.className='brand';d.innerHTML='<i></i><span>SubDi</span>';bar.append(d);}
    else if(b.sep){const d=document.createElement('div');d.className='sep';bar.append(d);}
    else if(b.spacer){const d=document.createElement('div');d.className='spacer';bar.append(d);}
    else if(b.seg){const d=document.createElement('div');d.className='seg';b.seg.forEach(x=>d.append(mkBtn(x)));bar.append(d);}
    else bar.append(mkBtn(b));}
  refreshToolbar();}
function refreshToolbar(){
  const on=(id,v,cls='on')=>{const el=document.getElementById('b-'+id);if(el)el.classList.toggle(cls,!!v);};
  ['object','vertex','edge','face'].forEach(m=>on('m-'+m,S.mode===m));
  ['select','gumball','move','rotate','scale'].forEach(t=>on('t-'+t,S.tool===t));
  on('orient',S.orient==='normal','lit');on('snap',S.snap,'lit');on('sym',S.sym,'lit');on('soft',S.soft,'lit');on('smooth',S.smooth,'lit');on('cage',S.showCage,'lit');on('quad',S.layout==='quad','lit');
  on('clean',VPS[S.active]&&VPS[S.active].display==='clean','lit');
  const ob=document.getElementById('b-orient');if(ob)ob.dataset.tip='Gumball orientation: '+(S.orient==='world'?'World':'Normal')+' — click to switch';
  $('#modechip').textContent={object:'Objects',vertex:'Points',edge:'Edges',face:'Faces'}[S.mode]+(S.sym?' · Sym '+AX[S.symAxis]:'')+(S.soft?' · Soft':'');}
const RIB=['crease','uncrease','insertloop','poke','inset','extrude','bridge','stitch','cut','merge','collapse','weld','connect','fill','offset','mirror','flip','delete','duplicate','extract','join','explode','separate','symmetrize','subdivide','hide','showall'];
const SELROW=[['loop','Loop'],['ring','Ring'],['grow','Grow'],['shrink','Shrink'],['invert','Invert'],['selall','All'],['selnone','None']];
const CRVROW=[['curve','Curve'],['sweep','Sweep'],['loft','Loft'],['revolve','Revolve']];
function mkPill(id,label){const c=CMD[id],b=document.createElement('button');b.className='pill';b.id='p-'+id;b.textContent=label||c.label;
  b.dataset.tip=(c.tip||c.label)+(c.why&&c.avail?' · needs: '+c.why.toLowerCase():'');if(c.key)b.dataset.key=c.key;b.onclick=()=>{hideTip();runCmd(id);};return b;}
function buildRibbon(){
  const w=$('#ribwrap');w.innerHTML='';RIB.forEach(id=>w.append(mkPill(id)));
  const sr=$('#selrow');sr.innerHTML='<span class="rlabel">Select</span>';SELROW.forEach(([id,l])=>sr.append(mkPill(id,l)));
  const cr=$('#crvrow');cr.innerHTML='';const tg=document.createElement('button');tg.className='tb';tg.id='crvtoggle';tg.dataset.tip='Curves & SubD from curves';tg.innerHTML=svg('curve');
  tg.onclick=()=>{hideTip();cr.classList.toggle('open');tg.classList.toggle('lit',cr.classList.contains('open'));layoutChrome();};cr.append(tg);
  const lab=document.createElement('span');lab.className='rlabel';lab.textContent='Curves';cr.append(lab);CRVROW.forEach(([id,l])=>cr.append(mkPill(id,l)));
  refreshRibbonState();requestAnimationFrame(layoutChrome);}
function refreshRibbonState(){const s=selSummary();document.querySelectorAll('.pill[id^="p-"]').forEach(b=>{const c=CMD[b.id.slice(2)];if(c)b.disabled=!!(c.avail&&!c.avail(s));});}
function layoutChrome(){
  const rb=$('#ribbon'),wrap=$('#ribwrap');if(!rb||!wrap)return;const open=rb.classList.contains('open');
  wrap.querySelectorAll('.pill').forEach(p=>p.classList.remove('clip'));let hidden=0;
  if(!open){const wr=wrap.getBoundingClientRect();wrap.querySelectorAll('.pill').forEach(p=>{if(p.getBoundingClientRect().right>wr.right+0.5){p.classList.add('clip');hidden++;}});}
  const t=$('#ribtoggle');t.dataset.tip=open?'Show fewer commands':`Show all commands${hidden?` (${hidden} more)`:''}`;
  const row2=$('#row2');row2.style.top=(rb.getBoundingClientRect().bottom+8)+'px';
  $('#side').style.top=(row2.getBoundingClientRect().bottom+10)+'px';layoutLabels();}

/* ================= Menus & dialogs ================= */
function openMenu(items,anchor){
  const m=$('#menu');m.innerHTML='';
  for(const it of items){if(it==='hr'){m.append(document.createElement('hr'));continue;}
    if(it.head){const h=document.createElement('div');h.className='mh';h.textContent=it.head;m.append(h);continue;}
    const b=document.createElement('button');const sp=document.createElement('span');sp.textContent=it.label;sp.style.flex='1';b.append(sp);
    if(it.key){const kb=document.createElement('kbd');kb.textContent=it.key;b.append(kb);}
    if(it.check!==undefined){b.classList.add('chk');b.classList.toggle('on',!!it.check);}
    if(it.disabled)b.disabled=true;b.onclick=()=>{closeMenu();it.run();};m.append(b);}
  m.hidden=false;const r=anchor.getBoundingClientRect();const mw=m.offsetWidth,mh=m.offsetHeight;
  m.style.left=clamp(r.left,8,innerWidth-mw-8)+'px';m.style.top=clamp(r.bottom+8,8,innerHeight-mh-8)+'px';}
function closeMenu(){$('#menu').hidden=true;}
document.addEventListener('pointerdown',e=>{if(!$('#menu').hidden&&!$('#menu').contains(e.target)&&!e.target.closest('.tb,.vplabel,.pill'))closeMenu();});
function openFileMenu(el){openMenu([{label:'New model',run:()=>runCmd('new')},{label:'Open example: organic stadium',run:openStadium},{label:'Open project…',key:'Ctrl+O',run:()=>runCmd('open')},{label:'Save project',key:'Ctrl+S',run:()=>runCmd('save')},'hr',
  {label:'Import OBJ / FBX / STL…',run:()=>runCmd('import')},{label:'Download OBJ / FBX / STL…',run:()=>runCmd('download')}],el);}
function openVpMenu(i,el){const vp=VPS[i];S.active=i;refreshToolbar();
  const proj=n=>()=>{pushView(vp);if(n==='Perspective'){vp.proj='persp';vp.name='Perspective';if(Math.abs(vp.pitch)>85)vp.pitch=-26;vp.cplane='XY';}
    else if(n==='Parallel'){vp.proj='ortho';vp.halfH=vp.dist*Math.tan(20*D2R);vp.name='Parallel';}
    else{const [y,p,c]=PRESETS[n];vp.proj='ortho';vp.yaw=y;vp.pitch=p;vp.cplane=c;vp.name=n;if(vp.halfH<0.1)vp.halfH=6;}layoutLabels();requestRender();};
  const disp=d=>()=>{vp.display=d;layoutLabels();refreshToolbar();requestRender();};
  openMenu([{head:'View'},...['Perspective','Parallel','Top','Bottom','Front','Back','Right','Left'].map(n=>({label:n,check:vp.name.replace('*','')===n,run:proj(n)})),
    {head:'Display'},...DISPLAYS.map(([d,l])=>({label:l,check:vp.display===d,run:disp(d)})),'hr',
    {label:S.layout==='quad'?'Maximize viewport':'Show 4 viewports',run:()=>toggleMax(i)},{label:'Zoom extents',run:()=>zoomBox(vp,selBBox(false))},
    {label:'Previous view',key:'Home',run:()=>{if(vp.hist.length){vp.fut.push(viewState(vp));setView(vp,vp.hist.pop());}}}],el);}
function openDialog(html,mount){closeMenu();hideTip();$('#scrim').hidden=false;const d=$('#dialog');d.innerHTML=html;d.hidden=false;mount(d);const f=d.querySelector('.btn.primary');if(f)f.focus();}
function closeDialog(){$('#scrim').hidden=true;$('#dialog').hidden=true;}
$('#scrim').addEventListener('pointerdown',closeDialog);
function toggleHelp(force){const h=$('#help');const show=force===undefined?h.hidden:force;h.hidden=!show;
  if(show&&!h.innerHTML)h.innerHTML=`<h3>SubDi — controls</h3><div class="info">Rhino viewport navigation and sub-object picking, Maya-style component editing. Type any command in the command line (Space to focus).</div>
  <div class="cols"><div><h4>Viewport (Rhino)</h4><dl><dt>Right-drag</dt><dd>Rotate (perspective) · pan (parallel)</dd><dt>Shift + Right-drag</dt><dd>Pan</dd><dt>Ctrl + Right-drag</dt><dd>Zoom</dd><dt>Ctrl+Shift + Right-drag</dt><dd>Rotate any view</dd><dt>Wheel</dt><dd>Zoom at cursor</dd><dt>Middle-drag</dt><dd>Pan</dd><dt>Right-click</dt><dd>Repeat last command</dd><dt>Arrows · PgUp/PgDn</dt><dd>Rotate/pan · zoom</dd><dt>Home / End</dt><dd>Undo / redo view</dd><dt>F · A</dt><dd>Zoom selected · extents all</dd><dt>K</dt><dd>Clean (arctic) display</dd></dl><h4>Curves</h4><dl><dt>Curve</dt><dd>Click points on the view's construction plane; Enter / right-click to finish, click the first point to close</dd><dt>Sweep · Loft · Revolve</dt><dd>Select curves (rail first for Sweep) and run</dd></dl></div>
  <div><h4>Selection</h4><dl><dt>Ctrl+Shift + click</dt><dd>Pick any point, edge or face in any mode (click again to deselect)</dd><dt>Ctrl+Shift + drag</dt><dd>Window-add sub-objects</dd><dt>Click</dt><dd>Select by pick filter</dd><dt>Shift / Ctrl + click</dt><dd>Add / remove</dd><dt>Drag left→right</dt><dd>Window</dd><dt>Drag right→left</dt><dd>Crossing</dd><dt>Dbl-click edge</dt><dd>Edge loop</dd><dt>1 2 3 4</dt><dd>Pick objects · points · edges · faces</dd><dt>&gt; &lt;</dt><dd>Grow · shrink</dd></dl></div>
  <div><h4>Transform & edit</h4><dl><dt>G · W · E · R · Q</dt><dd>Gumball · move · rotate · scale · select</dd><dt>Drag selection</dt><dd>Free move on the construction plane</dd><dt>X / hold Alt</dt><dd>Snap</dd><dt>B</dt><dd>Soft selection</dd><dt>Tab</dt><dd>Smooth ↔ box display</dd><dt>Ctrl+E</dt><dd>Extrude</dd><dt>I · L</dt><dd>Insert loop · select loop</dd><dt>Del</dt><dd>Delete / dissolve</dd><dt>Cut</dt><dd>Click edges to insert points; two points on a face split it</dd><dt>Ctrl+D · Ctrl+J</dt><dd>Duplicate · join</dd><dt>Enter</dt><dd>Repeat last command</dd></dl></div></div>`;}

/* ================= Layers panel ================= */
function addLayer(){pushUndo();const id=Math.max(...DOC.layers.map(l=>l.id))+1;const cols=['#8e4ec6','#f5a524','#12a594','#e5484d','#2f7cf6','#1f9d63'];
  DOC.layers.push({id,name:'Layer '+String(DOC.layers.length).padStart(2,'0'),color:cols[id%cols.length],visible:true,locked:false});DOC.current=id;refreshLayers();refreshProps();msg('New layer created');}
function refreshLayers(){
  const box=$('#layerlist');box.innerHTML='';
  for(const l of DOC.layers){const n=DOC.objects.filter(o=>o.layer===l.id).length;const row=document.createElement('div');row.className='lrow'+(l.id===DOC.current?' cur':'');
    row.innerHTML=`<span class="dot"></span><input type="color" value="${l.color}" data-tip="Layer colour" id="lc-${l.id}"><span class="nm" data-tip="Click to make current · double-click to rename">${escapeHtml(l.name)}<small>${n||''}</small></span>
      <button class="tb ${l.visible?'':'off'}" data-tip="${l.visible?'Hide':'Show'} layer">${svg(l.visible?'eye':'eyeoff')}</button><button class="tb ${l.locked?'':'off'}" data-tip="${l.locked?'Unlock':'Lock'} layer">${svg(l.locked?'lock':'unlock')}</button>`;
    const [dot,col,nm,eye,lk]=row.children;
    row.onclick=e=>{if(e.target.closest('button,input'))return;DOC.current=l.id;refreshLayers();msg(`Current layer: ${l.name}`);};
    col.oninput=()=>{l.color=col.value;DOC.objects.filter(o=>o.layer===l.id).forEach(markDirty);};col.onchange=()=>scheduleSave();
    nm.ondblclick=()=>{const inp=document.createElement('input');inp.value=l.name;inp.id='ln-'+l.id;nm.innerHTML='';nm.append(inp);inp.focus();inp.select();
      const done=ok=>{if(ok&&inp.value.trim()){l.name=inp.value.trim();scheduleSave();}refreshLayers();refreshProps();};inp.onkeydown=e=>{if(e.key==='Enter')done(true);if(e.key==='Escape')done(false);};inp.onblur=()=>done(true);};
    eye.onclick=()=>{l.visible=!l.visible;sanitizeSel();onSelChange();refreshLayers();scheduleSave();};
    lk.onclick=()=>{l.locked=!l.locked;sanitizeSel();onSelChange();refreshLayers();scheduleSave();};
    box.append(row);}
}
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$('#l-add').onclick=addLayer;
$('#l-del').onclick=()=>{const l=DOC.layers.find(x=>x.id===DOC.current);if(DOC.layers.length<2)return toast('Keep at least one layer');
  const n=DOC.objects.filter(o=>o.layer===l.id).length;if(n)return toast(`“${l.name}” has ${n} object(s) — move them first`);pushUndo();DOC.layers=DOC.layers.filter(x=>x!==l);DOC.current=DOC.layers[0].id;refreshLayers();msg('Layer deleted');};
$('#l-assign').onclick=()=>{const T=objTargets(true,true);if(!T.length)return toast('Select objects to move');pushUndo();T.forEach(o=>{o.layer=DOC.current;markDirty(o);});sanitizeSel();onSelChange();refreshLayers();toast(`Moved ${T.length} object(s) to “${DOC.layers.find(l=>l.id===DOC.current).name}”`);};
$('#l-select').onclick=()=>{if(S.mode!=='object')setMode('object');selClear();DOC.objects.filter(o=>o.layer===DOC.current&&isPickable(o)).forEach(o=>SEL.objs.add(o.id));onSelChange();msg(`${SEL.objs.size} object(s) selected`);};
function setPanelMin(p,min){p.classList.toggle('min',min);try{localStorage.setItem('subdi-'+p.id,min?'1':'0');}catch(e){}hideTip();}
document.querySelectorAll('[data-collapse]').forEach(b=>b.onclick=()=>setPanelMin(b.closest('.panel'),true));
document.querySelectorAll('.panel .expand').forEach(b=>b.onclick=()=>setPanelMin(b.closest('.panel'),false));
$('#ribtoggle').onclick=()=>{hideTip();const rb=$('#ribbon');rb.classList.toggle('open');$('#ribtoggle').classList.toggle('lit',rb.classList.contains('open'));layoutChrome();};

/* ================= Properties panel ================= */
function refreshProps(){
  const el=$('#propbody');if(!el)return;const s=selSummary();let h='';
  const T=objTargets();
  const TC=objTargets(false,true);
  if(TC.length===1&&TC[0].curve&&!s.compObjs){const o=TC[0];h+=`<div class="sec">Curve</div><div class="kv"><label for="p-name">Name</label><input class="fld" id="p-name" value="${escapeHtml(o.name)}"><label for="p-layer">Layer</label><select class="fld" id="p-layer">${DOC.layers.map(l=>`<option value="${l.id}" ${l.id===o.layer?'selected':''}>${escapeHtml(l.name)}</option>`).join('')}</select></div><div class="info stat">Interpolated · ${o.mesh.v.length} points · ${o.curve.closed?'closed':'open'}</div>`;}
  else if(T.length===1&&!s.compObjs&&!s.crv){const o=T[0];const t=o.mesh.topo();
    h+=`<div class="sec">Object</div><div class="kv"><label for="p-name">Name</label><input class="fld" id="p-name" value="${escapeHtml(o.name)}">
      <label for="p-layer">Layer</label><select class="fld" id="p-layer">${DOC.layers.map(l=>`<option value="${l.id}" ${l.id===o.layer?'selected':''}>${escapeHtml(l.name)}</option>`).join('')}</select></div>
      <div class="info stat">${o.mesh.v.length} points · ${t.edges.length} edges · ${o.mesh.f.length} faces · ${o.mesh.creases.size} creases</div>`;}
  else{const parts=[];if(s.objs)parts.push(`<b>${s.objs}</b> object${s.objs>1?'s':''}`);if(s.v)parts.push(`<b>${s.v}</b> point${s.v>1?'s':''}`);if(s.e)parts.push(`<b>${s.e}</b> edge${s.e>1?'s':''}`);if(s.f)parts.push(`<b>${s.f}</b> face${s.f>1?'s':''}`);if(s.crv)parts.push(`<b>${s.crv}</b> curve${s.crv>1?'s':''}`);if(s.cv)parts.push(`<b>${s.cv}</b> curve point${s.cv>1?'s':''}`);
    h+=`<div class="info">${parts.length?parts.join(' · ')+' selected':'Nothing selected. Click to pick, drag a window, or Ctrl+Shift+click any point, edge or face.'}</div>`;
    if(TC.length>1)h+=`<div class="kv"><label for="p-layer">Layer</label><select class="fld" id="p-layer"><option value="">—</option>${DOC.layers.map(l=>`<option value="${l.id}">${escapeHtml(l.name)}</option>`).join('')}</select></div>`;}
  const G=gizmoFrame();
  if(G){h+=`<div class="sec">Selection centre</div><div class="xyz">${[0,1,2].map(i=>`<input class="fld" id="p-c${i}" value="${G.c[i].toFixed(3)}" aria-label="${AX[i]}" inputmode="decimal">`).join('')}</div>`;}
  h+=`<div class="sec">Display</div><div class="kv"><label for="p-level">Smooth level</label><input type="range" id="p-level" min="1" max="4" value="${S.level}"></div>`;
  h+=`<div class="sec">Tool options</div><div class="kv">
    <label for="p-ext">Extrude</label><input class="fld" id="p-ext" value="${S.extrude}">
    <label for="p-indiv">Faces apart</label><label class="dchk" style="margin:0"><input type="checkbox" id="p-indiv" ${S.indiv?'checked':''}> Extrude individually</label>
    <label for="p-ins">Inset</label><input class="fld" id="p-ins" value="${S.inset}">
    <label for="p-off">Offset</label><input class="fld" id="p-off" value="${S.offset}">
    <label for="p-offs">Offset type</label><label class="dchk" style="margin:0"><input type="checkbox" id="p-offs" ${S.offSolid?'checked':''}> Solid (thicken)</label>
    <label for="p-soft">Soft radius</label><input class="fld" id="p-soft" value="${S.softR}">
    <label for="p-grid">Grid snap</label><input class="fld" id="p-grid" value="${S.grid}">
    <label for="p-ang">Angle snap°</label><input class="fld" id="p-ang" value="${S.angle}">
    <label for="p-weld">Weld tol.</label><input class="fld" id="p-weld" value="${S.weldTol}">
    <label for="p-sym">Symmetry</label><select class="fld" id="p-sym">${AX.map((a,i)=>`<option value="${i}" ${i===S.symAxis?'selected':''}>${a} = 0 plane</option>`).join('')}</select></div>`;
  el.innerHTML=h;
  const num=(id,fn)=>{const i=document.getElementById(id);if(i)i.onchange=()=>{const v=parseFloat(i.value);if(isFinite(v))fn(v);refreshProps();};};
  const nm=$('#p-name');if(nm)nm.onchange=()=>{const o=objTargets(false,true)[0];if(o){pushUndo();o.name=nm.value||o.name;}};
  const ly=$('#p-layer');if(ly)ly.onchange=()=>{if(!ly.value)return;pushUndo();objTargets(false,true).forEach(o=>{o.layer=+ly.value;markDirty(o);});sanitizeSel();onSelChange();refreshLayers();};
  [0,1,2].forEach(i=>num('p-c'+i,v=>{const G=gizmoFrame();if(!G)return;const d=[0,0,0];d[i]=v-G.c[i];pushUndo();setDrag({items:collectItems()});applyXform(p=>vadd(p,d));setDrag(null);scheduleSave();}));
  const lv=$('#p-level');lv.oninput=()=>{S.level=+lv.value;DOC.objects.forEach(markDirty);msg('Smooth display level '+S.level);};
  $('#p-indiv').onchange=e=>{S.indiv=e.target.checked;};$('#p-offs').onchange=e=>{S.offSolid=e.target.checked;};num('p-off',v=>S.offset=v);
  num('p-ext',v=>S.extrude=v);num('p-ins',v=>S.inset=clamp(v,0.01,0.99));num('p-soft',v=>{S.softR=Math.max(0.01,v);requestRender();});num('p-grid',v=>S.grid=Math.max(1e-4,v));num('p-ang',v=>S.angle=Math.max(0.1,v));num('p-weld',v=>S.weldTol=Math.max(1e-6,v));
  $('#p-sym').onchange=e=>{S.symAxis=+e.target.value;refreshToolbar();};
}

/* ================= Files ================= */
function pickFile(accept,cb){const inp=$('#fileIn');inp.value='';inp.accept=accept;inp.onchange=()=>{const f=inp.files[0];if(f)cb(f);};inp.click();}
async function saveFile(filename,data){
  try{if(window.claude&&window.claude.use){const dl=await window.claude.use('downloads');if(dl){await dl.save({filename,data});toast('Saved '+filename);return;}}}
  catch(e){if(e&&e.code==='declined'){toast('Download cancelled');return;}if(e&&e.code&&!['unavailable','not_granted','capability_disabled','capability_removed'].includes(e.code)){toast('Could not save: '+(e.message||e.code));return;}}
  const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);toast('Saved '+filename);}
function saveProject(){const d=JSON.parse(snapshot());d.app='subdi';d.version=2;saveFile('model.subd.json',JSON.stringify(d));}
function openProject(txt){try{const d=JSON.parse(txt);if(!d.objects||!d.layers)throw 0;pushUndo();restore(JSON.stringify(d),false);S.mode='object';refreshAll();VPS.forEach(v=>{if(v.rect)zoomBox(v,selBBox(false));});toast('Project opened');}catch(e){toast('That file is not a SubDi project');}}
let FBXLoader=null;
async function ensureFBX(){if(FBXLoader)return;try{({FBXLoader}=await import('three/examples/jsm/loaders/FBXLoader.js'));}catch(e){throw new Error('Could not load the FBX reader');}}
const DENSE=10000;
async function importFile(file){
  const name=file.name,ext=(name.split('.').pop()||'').toLowerCase(),base=name.replace(/\.[^.]+$/,'');let parts=[];
  msg('Reading '+name+'…');
  try{
    if(ext==='obj'){const m=parseOBJ(await file.text());parts=[{name:base,make:()=>quadify(m),faces:m.f.length,src:m}];}
    else if(ext==='stl'){const tris=parseSTL(await file.arrayBuffer());parts=[{name:base,tris,faces:tris.length/9}];}
    else if(ext==='fbx'){const buf=await file.arrayBuffer();await ensureFBX();const grp=new FBXLoader().parse(buf,'');grp.updateMatrixWorld(true);const v=new THREE.Vector3();
      grp.traverse(ch=>{if(!ch.isMesh||!ch.geometry||!ch.geometry.attributes.position)return;const g=ch.geometry,pos=g.attributes.position,idx=g.index,arr=[];
        const get=i=>{v.fromBufferAttribute(pos,i).applyMatrix4(ch.matrixWorld);arr.push(v.x,v.y,v.z);};if(idx)for(let i=0;i<idx.count;i++)get(idx.getX(i));else for(let i=0;i<pos.count;i++)get(i);
        parts.push({name:ch.name||base,tris:new Float32Array(arr),faces:arr.length/9});});
      {const hd=new TextDecoder().decode(new Uint8Array(buf.slice(0,Math.min(buf.byteLength,4096))));parts.yup=!(hd.includes('SubDi')||hd.includes('Glasswork'));}}
    else throw 'Use an .obj, .fbx or .stl file';
    if(!parts.length)throw 'No meshes found in '+name;
  }catch(e){toast(typeof e==='string'?e:'Could not read '+name);console.error(e);return;}
  const total=parts.reduce((a,p)=>a+p.faces,0),dense=total>DENSE;
  openDialog(`<h3>Import ${escapeHtml(name)}</h3>
    <p>${parts.length} mesh${parts.length>1?'es':''} · ${total.toLocaleString()} ${ext==='obj'?'polygons':'triangles'}. Triangles are paired into quads and the result becomes the SubD control net on layer “${escapeHtml(layerOf({layer:DOC.current}).name)}”.</p>
    ${dense?`<p style="color:#b4541a"><b>This mesh is dense.</b> SubD editing is designed for light control nets (under ${DENSE.toLocaleString()} faces). Importing ${total.toLocaleString()} faces may be slow and the smooth surface will be very heavy. Continue anyway?</p>`:''}
    <label class="dchk"><input type="checkbox" id="i-yup" ${parts.yup?'checked':''}> Source is Y-up (rotate to Rhino's Z-up)</label>
    <div class="drow"><button class="btn" id="i-cancel">Cancel</button><button class="btn primary" id="i-go">${dense?'Import anyway':'Import'}</button></div>`,d=>{
    d.querySelector('#i-cancel').onclick=()=>{closeDialog();msg('Import cancelled');};
    d.querySelector('#i-go').onclick=()=>{const yup=d.querySelector('#i-yup').checked;closeDialog();msg('Converting to SubD…');
      setTimeout(()=>{try{pushUndo();const made=[];
        for(const p of parts){const m=p.tris?quadify(meshFromTris(p.tris)):p.make();if(yup)m.v=m.v.map(([x,y,z])=>[x,-z,y]);m.touch();if(m.f.length)made.push(addObject(m,p.name));}
        if(!made.length)throw 0;if(S.mode!=='object')setMode('object');selClear();made.forEach(o=>SEL.objs.add(o.id));onSelChange();refreshLayers();zoomBox(activeVp(),selBBox(true));
        const nf=made.reduce((a,o)=>a+o.mesh.f.length,0);toast(`Imported ${made.length} SubD object${made.length>1?'s':''} · ${nf.toLocaleString()} faces`);}
        catch(e){UNDO.pop();toast('Could not convert '+name);console.error(e);}},30);};});
}
function exportList(scope,level){const T=scope==='sel'?objTargets(true):DOC.objects.filter(o=>isVisible(o)&&isSub(o));
  return T.map(o=>{let P,F;if(level>0){const r=subdivideLevels(o.mesh,level);P=r.P;F=r.F;}else{P=meshFlat(o.mesh).P;F=o.mesh.f;}return {name:o.name.replace(/[^\w\-]+/g,'_'),P,F};});}
function openExportDialog(){
  if(!DOC.objects.some(o=>isVisible(o)&&isSub(o)))return toast('No SubD to download');
  const hasSel=objTargets(true).length>0;
  openDialog(`<h3>Download</h3><p>Exports the SubD as a polygon mesh. Higher smooth levels follow the limit surface more closely.</p>
    <div class="dlab">Format</div><div class="opts">${['OBJ','FBX','STL'].map((f,i)=>`<label><input type="radio" name="x-fmt" value="${f.toLowerCase()}" ${i===0?'checked':''}>${f}</label>`).join('')}</div>
    <div class="dlab">Smooth level</div><div class="opts">${[0,1,2,3,4].map(l=>`<label><input type="radio" name="x-lvl" value="${l}" ${l===4?'checked':''}>${l===0?'Net':l}</label>`).join('')}</div>
    <div class="dlab">Objects</div><div class="opts"><label><input type="radio" name="x-scope" value="sel" ${hasSel?'checked':''} ${hasSel?'':'disabled'}>Selected</label><label><input type="radio" name="x-scope" value="all" ${hasSel?'':'checked'}>All visible</label></div>
    <div class="note" id="x-note"></div>
    <div class="drow"><button class="btn" id="x-cancel">Cancel</button><button class="btn primary" id="x-go">Download</button></div>`,d=>{
    const val=n=>d.querySelector(`input[name=${n}]:checked`).value;
    const upd=()=>{const fmt=val('x-fmt'),lvl=+val('x-lvl'),T=val('x-scope')==='sel'?objTargets(true):DOC.objects.filter(o=>isVisible(o)&&isSub(o));
      let n=0;for(const o of T){if(lvl===0)n+=fmt==='stl'?o.mesh.f.reduce((a,f)=>a+f.length-2,0):o.mesh.f.length;else{const q=o.mesh.f.reduce((a,f)=>a+f.length,0)*Math.pow(4,lvl-1);n+=fmt==='stl'?q*2:q;}}
      d.querySelector('#x-note').textContent=`${T.length} object${T.length>1?'s':''} · about ${n.toLocaleString()} ${fmt==='stl'?'triangles':'faces'}. Saved as subdi-model-${fmt}.zip containing subdi-model.${fmt} (${fmt==='stl'?'binary':fmt==='fbx'?'binary FBX 7.4, Z-up':'Z-up'}).`;};
    d.querySelectorAll('input').forEach(i=>i.onchange=upd);upd();
    d.querySelector('#x-cancel').onclick=closeDialog;
    d.querySelector('#x-go').onclick=()=>{const fmt=val('x-fmt'),lvl=+val('x-lvl'),scope=val('x-scope');closeDialog();
      const L=exportList(scope,lvl);let file;
      if(fmt==='obj'){let s='# SubDi export\n',off=0;for(const g of L){s+=meshToOBJ(g.name,g.P,g.F,off);off+=g.P.length/3;}file={name:'subdi-model.obj',text:s};}
      else if(fmt==='fbx'){file={name:'subdi-model.fbx',data:writeFBX(L.map(g=>({...g,N:cornerNormals(g.P,g.F)})))};}
      else file={name:'subdi-model.stl',data:writeSTL(L)};
      saveFile(`subdi-model-${fmt}.zip`,makeZip([file]));};});
}

/* ================= Command line ================= */
const cmdIn=$('#cmd');
function fillCommandList(){$('#cmdlist').innerHTML=Object.values(CMD).map(c=>`<option value="${c.label.replace(/[^A-Za-z0-9 ]/g,'').replace(/\s+/g,'')}">`).join('');}
cmdIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const v=cmdIn.value.trim();cmdIn.value='';
  if(!v){if(S.lastCmd)runCmd(S.lastCmd);cmdIn.blur();return;}const id=findCmd(v);if(id){msg('Command: '+CMD[id].label);cmdIn.blur();runCmd(id);}else toast(`Unknown command: ${v}`);}});
function setCmdCollapsed(c){const bar=$('#cmdbar');bar.classList.toggle('collapsed',c);const t=$('#cmdtoggle');t.dataset.tip=c?'Show command line':'Collapse command line';try{localStorage.setItem('subdi-cmd',c?'1':'0');}catch(e){}requestRender();}
$('#cmdtoggle').onclick=()=>{hideTip();setCmdCollapsed(!$('#cmdbar').classList.contains('collapsed'));};

/* ================= Example: organic stadium ================= */
const STADIUM_DOC="{\"layers\":[{\"id\":1,\"name\":\"Shell\",\"color\":\"#1d2433\",\"visible\":true,\"locked\":false},{\"id\":2,\"name\":\"Canopies\",\"color\":\"#2f7cf6\",\"visible\":true,\"locked\":false},{\"id\":3,\"name\":\"Roof rim\",\"color\":\"#8e4ec6\",\"visible\":true,\"locked\":false},{\"id\":4,\"name\":\"Landscape\",\"color\":\"#1f9d63\",\"visible\":true,\"locked\":false},{\"id\":5,\"name\":\"Glazing\",\"color\":\"#3a5a7a\",\"visible\":true,\"locked\":false}],\"current\":1,\"nid\":16,\"objects\":[{\"id\":10,\"name\":\"Stadium shell\",\"layer\":1,\"hidden\":false,\"mesh\":{\"v\":[[10.8,0,0],[11.438883,0.82253,0.9],[12.289353,2.15531,2.119346],[12.52817,3.796058,3.403101],[11.768652,5.171052,4.487515],[10.192187,5.668982,5.149367],[8.363089,5.363731,5.463647],[6.891942,4.78941,5.297776],[5.768732,4.256791,4.820789],[5.075726,3.89847,4.366289],[10.707605,1.010273,0],[11.322694,1.907682,0.9],[11.85679,3.304614,2.049238],[11.70757,4.926239,3.261691],[10.631585,6.172782,4.266983],[8.947699,6.483466,4.929394],[7.201298,6.005628,5.257908],[5.960688,5.393135,5.114192],[4.944092,4.760003,4.664503],[4.322276,4.33992,4.231109],[10.431999,2.003259,0],[10.954669,2.97122,0.9],[11.150429,4.384269,1.985578],[10.630421,5.934727,3.145291],[9.294606,7.022483,4.090949],[7.57163,7.152875,4.766268],[5.959963,6.53369,5.11017],[4.927444,5.904581,4.983666],[4.034857,5.181769,4.553611],[3.49487,4.707113,4.135034],[9.977899,2.96197,0],[10.333598,3.975849,0.9],[10.194988,5.357474,1.940096],[9.345373,6.796034,3.064411],[7.815489,7.712842,3.961861],[6.112296,7.684538,4.650516],[4.668637,6.960232,5.003907],[3.80989,6.314998,4.887513],[3.056585,5.514874,4.469767],[2.607667,4.993767,4.060851],[9.353074,3.87,0],[9.47834,4.886449,0.9],[9.032674,6.197162,1.918674],[7.908941,7.499518,3.018616],[6.24741,8.250534,3.870207],[4.605232,8.093566,4.563747],[3.34302,7.298087,4.917598],[2.627148,6.617364,4.804926],[2.026014,5.753618,4.394597],[1.675845,5.194975,3.992477],[8.568216,4.711813,0],[8.425008,5.675855,0.9],[7.715428,6.88972,1.920205],[6.37541,8.048961,2.99816],[4.630938,8.651593,3.800067],[3.070286,8.396401,4.486954],[1.986988,7.555083,4.833902],[1.399455,6.806505,4.721722],[0.960777,5.893916,4.317407],[0.715349,5.307297,3.921724],[7.636753,5.473006,0],[7.220437,6.328846,0.9],[6.295516,7.435483,1.93735],[4.788249,8.458712,2.988088],[2.990161,8.934734,3.736139],[1.513495,8.604431,4.408478],[0.598158,7.730245,4.747059],[0.147817,6.879184,4.636616],[-0.120899,5.933367,4.24015],[-0.257386,5.328808,3.852297],[6.574623,6.140555,0],[5.91367,6.843289,0.9],[4.816907,7.845898,1.95898],[3.175198,8.747464,2.973645],[1.333849,9.114423,3.670163],[-0.066936,8.719416,4.329335],[-0.82465,7.812765,4.666355],[-1.106351,6.834159,4.563177],[-1.200506,5.871297,4.178179],[-1.225718,5.259143,3.799839],[5.4,6.703037,0],[4.547658,7.228175,0.9],[3.309626,8.138138,1.973603],[1.548218,8.931322,2.945412],[-0.338834,9.195588,3.604861],[-1.672316,8.731967,4.264307],[-2.274207,7.784052,4.614591],[-2.341588,6.6722,4.526816],[-2.259573,5.708768,4.156497],[-2.173077,5.099492,3.787945],[4.132981,7.150828,0],[3.153317,7.499064,0.9],[1.788489,8.328618,1.972831],[-0.091872,9.018059,2.902738],[-2.029793,9.171384,3.554232],[-3.295236,8.623505,4.238415],[-3.730013,7.622337,4.621886],[-3.536761,6.396077,4.55759],[-3.279977,5.448559,4.202486],[-3.083254,4.852587,3.841187],[2.795246,7.476266,0],[1.747399,7.672188,0.9],[0.256376,8.427166,1.953931],[-1.747472,9.004096,2.854476],[-3.733103,9.024633,3.540035],[-4.913788,8.371208,4.279701],[-5.157219,7.308633,4.716506],[-4.671418,6.010516,4.680761],[-4.24426,5.095125,4.3371],[-3.940676,4.522653,3.977073],[1.409683,7.673783,0],[0.334634,7.758794,0.9],[-1.288963,8.433419,1.92076],[-3.415316,8.875031,2.816785],[-5.428338,8.732575,3.585404],[-6.489968,7.954629,4.410274],[-6.509762,6.832476,4.915228],[-5.726146,5.522113,4.907748],[-5.135923,4.654511,4.566982],[-4.730672,4.115336,4.199191],[0,7.74,0],[-1.08659,7.761256,0.9],[-2.8466,8.336429,1.882814],[-5.07918,8.609596,2.808578],[-7.078086,8.273667,3.70733],[-7.972834,7.362232,4.638125],[-7.736977,6.195915,5.215971],[-6.682898,4.939225,5.230035],[-5.939708,4.134258,4.879772],[-5.439725,3.637603,4.493522],[-1.409683,7.673783,0],[-2.516691,7.671994,0.9],[-4.405,8.117584,1.852637],[-6.706334,8.185985,2.84586],[-8.630495,7.634616,3.91012],[-9.305722,6.596121,4.95206],[-8.792015,5.41471,5.594871],[-7.525304,4.271826,5.617891],[-6.641864,3.543266,5.244067],[-6.055703,3.097631,4.829094],[-2.795246,7.476266,0],[-3.947679,7.475508,0.9],[-5.937639,7.756085,1.842306],[-8.24885,7.588877,2.936491],[-10.026312,6.815786,4.181727],[-10.435687,5.673671,5.321297],[-9.639899,4.516395,6.008808],[-8.23895,3.531335,6.024479],[-7.230375,2.891648,5.614261],[-6.568065,2.504657,5.163019],[-4.132981,7.150828,0],[-5.35836,7.152995,0.9],[-7.403011,7.235516,1.859916],[-9.649569,6.815275,3.07687],[-11.208665,5.833511,4.494094],[-11.322752,4.625653,5.700082],[-10.263086,3.535727,6.40298],[-8.811625,2.730421,6.39451],[-7.695173,2.190553,5.939221],[-6.968047,1.868828,5.44878],[-5.4,6.703037,0],[-6.713393,6.688295,0.9],[-8.74917,6.54975,1.907051],[-10.85127,5.877599,3.251487],[-12.133065,4.718706,4.807624],[-11.946534,3.491306,6.036326],[-10.663117,2.508699,6.721762],[-9.233531,1.882789,6.675408],[-8.028304,1.451977,6.172714],[-7.248803,1.201022,5.645766],[-6.574623,6.140555,0],[-7.966604,6.073606,0.9],[-9.921715,5.706628,1.977931],[-11.806689,4.803202,3.435571],[-12.775028,3.512119,5.078785],[-12.308518,2.31167,6.282191],[-10.857895,1.466683,6.920206],[-9.497448,1.002943,6.828218],[-8.224069,0.688557,6.283011],[-7.40553,0.512667,5.727704],[-7.636753,5.473006,0],[-9.067779,5.313422,0.9],[-10.873198,4.728396,2.060491],[-12.486779,3.630423,3.600232],[-13.133324,2.25747,5.269016],[-12.429403,1.122906,6.404031],[-10.875342,0.432215,6.973324],[-9.598862,0.105935,6.835573],[-8.279117,-0.086644,6.259289],[-7.435547,-0.18446,5.687892],[-8.568216,4.711813,0],[-9.971245,4.425639,0.9],[-11.571506,3.648798,2.139144],[-12.885066,2.402203,3.718805],[-13.228,0.994274,5.352735],[-12.342201,-0.048663,6.389211],[-10.745116,-0.582519,6.880866],[-9.536036,-0.792885,6.704739],[-8.192508,-0.860363,6.113251],[-7.338339,-0.878431,5.539958],[-9.353074,3.87,0],[-10.643992,3.439522,0.9],[-12.005034,2.507562,2.198512],[-13.016945,1.158937,3.772805],[-13.093712,-0.247802,5.322464],[-12.082942,-1.188539,6.248128],[-10.490574,-1.574193,6.666431],[-9.310046,-1.678138,6.465039],[-7.965722,-1.61936,5.875631],[-7.11557,-1.557372,5.314001],[-9.977899,2.96197,0],[-11.071251,2.391067,0.9],[-12.183304,1.343732,2.227158],[-12.91413,-0.067572,3.755981],[-12.77012,-1.451598,5.189813],[-11.681418,-2.292623,6.010987],[-10.123114,-2.544314,6.371227],[-8.924759,-2.534679,6.160387],[-7.602641,-2.35065,5.588526],[-6.771052,-2.209666,5.049182],[-10.431999,2.003259,0],[-11.258044,1.316953,0.9],[-12.132852,0.18958,2.220344],[-12.615696,-1.257522,3.67542],[-12.29188,-2.611519,4.982134],[-11.154407,-3.362863,5.720226],[-9.640366,-3.493875,6.044133],[-8.386767,-3.34785,5.838905],[-7.109476,-3.04172,5.295589],[-6.310679,-2.824151,4.784684],[-10.707605,1.010273,0],[-11.226317,0.248683,0.9],[-11.889496,-0.933329,2.181104],[-12.1581,-2.40304,3.549484],[-11.680862,-3.729356,4.735743],[-10.503141,-4.401252,5.420582],[-9.02868,-4.418203,5.730664],[-7.705274,-4.103738,5.542313],[-6.494667,-3.680745,5.0326],[-5.742329,-3.390315,4.551381],[-10.8,0,0],[-11.008411,-0.791576,0.9],[-11.489001,-2.014944,2.119346],[-11.566786,-3.504757,3.403101],[-10.942601,-4.808092,4.487515],[-9.715617,-5.403909,5.149367],[-8.269203,-5.303516,5.463647],[-6.891942,-4.78941,5.297776],[-5.768732,-4.256791,4.820789],[-5.075726,-3.89847,4.366289],[-10.707605,-1.010273,0],[-10.638584,-1.792421,0.9],[-10.95861,-3.054281,2.049238],[-10.851555,-4.56605,3.261691],[-10.067873,-5.845486,4.266983],[-8.773091,-6.356946,4.929394],[-7.345882,-6.126206,5.257908],[-5.960688,-5.393135,5.114192],[-4.944092,-4.760003,4.664503],[-4.322276,-4.33992,4.231109],[-10.431999,-2.003259,0],[-10.144829,-2.751568,0.9],[-10.311639,-4.054463,1.985578],[-10.006882,-5.586619,3.145291],[-9.038883,-6.829273,4.090949],[-7.658937,-7.235354,4.766268],[-6.253198,-6.855153,5.11017],[-4.927444,-5.904581,4.983666],[-4.034857,-5.181769,4.553611],[-3.49487,-4.707113,4.135034],[-9.977899,-2.96197,0],[-9.543102,-3.671706,0.9],[-9.546526,-5.016706,1.940096],[-9.016997,-6.557236,3.064411],[-7.838341,-7.735394,3.961861],[-6.367449,-8.005323,4.650516],[-5.001535,-7.456532,5.003907],[-3.80989,-6.314998,4.887513],[-3.056585,-5.514874,4.469767],[-2.607667,-4.993767,4.060851],[-9.353074,-3.87,0],[-8.835465,-4.555022,0.9],[-8.650504,-5.934961,1.918674],[-7.864311,-7.457199,3.018616],[-6.458918,-8.529858,3.870207],[-4.91016,-8.629468,4.563747],[-3.618702,-7.899924,4.917598],[-2.627148,-6.617364,4.804926],[-2.026014,-5.753618,4.394597],[-1.675845,-5.194975,3.992477],[-8.568216,-4.711813,0],[-8.012549,-5.397985,0.9],[-7.60685,-6.792762,1.920205],[-6.538839,-8.255289,2.99816],[-4.91048,-9.173838,3.800067],[-3.317941,-9.073671,4.486954],[-2.147169,-8.164133,4.833902],[-1.399455,-6.806505,4.721722],[-0.960777,-5.893916,4.317407],[-0.715349,-5.307297,3.921724],[-7.636753,-5.473006,0],[-7.059621,-6.187888,0.9],[-6.403692,-7.563247,1.93735],[-5.046031,-8.9141,2.988088],[-3.223091,-9.630739,3.736139],[-1.638264,-9.313761,4.408478],[-0.637696,-8.241215,4.747059],[-0.147817,-6.879184,4.636616],[0.120899,-5.933367,4.24015],[0.257386,-5.328808,3.852297],[-6.574623,-6.140555,0],[-5.964554,-6.902172,0.9],[-5.041946,-8.212448,1.95898],[-3.410845,-9.396657,2.973645],[-1.444926,-9.873431,3.670163],[0.071702,-9.34031,4.329335],[0.858944,-8.137664,4.666355],[1.106351,-6.834159,4.563177],[1.200506,-5.871297,4.178179],[1.225718,-5.259143,3.799839],[-5.4,-6.703037,0],[-4.72549,-7.510826,0.9],[-3.540183,-8.705061,1.973603],[-1.6769,-9.673657,2.945412],[0.364413,-9.889758,3.604861],[1.754346,-9.160288,4.264307],[2.300028,-7.87243,4.614591],[2.341588,-6.6722,4.526816],[2.259573,-5.708768,4.156497],[2.173077,-5.099492,3.787945],[-4.132981,-7.150828,0],[-3.35609,-7.981288,0.9],[-1.935075,-9.011242,1.972831],[0.099119,-9.729441,2.902738],[2.143443,-9.6849,3.554232],[3.36082,-8.795136,4.238415],[3.656597,-7.47231,4.621886],[3.536761,-6.396077,4.55759],[3.279977,-5.448559,4.202486],[3.083254,-4.852587,3.841187],[-2.795246,-7.476266,0],[-1.88689,-8.284642,0.9],[-0.277231,-9.112666,1.953931],[1.856359,-9.565151,2.854476],[3.838718,-9.279953,3.540035],[4.857773,-8.275781,4.279701],[4.915379,-6.965905,4.716506],[4.671418,-6.010516,4.680761],[4.24426,-5.095125,4.3371],[3.940676,-4.522653,3.977073],[-1.409683,-7.673783,0],[-0.362353,-8.401488,0.9],[1.376518,-9.006272,1.92076],[3.539693,-9.198237,2.816785],[5.412512,-8.707116,3.585404],[6.229905,-7.635875,4.410274],[6.076479,-6.377713,4.915228],[5.726146,-5.522113,4.907748],[5.135923,-4.654511,4.566982],[4.730672,-4.115336,4.199191],[0,-7.74,0],[1.165652,-8.325971,0.9],[2.97236,-8.704724,1.882814],[5.108004,-8.658456,2.808578],[6.846302,-8.002732,3.70733],[7.47771,-6.905027,4.638125],[7.147554,-5.723894,5.215971],[6.682898,-4.939225,5.230035],[5.939708,-4.134258,4.879772],[5.439725,-3.637603,4.493522],[1.409683,-7.673783,0],[2.646242,-8.066922,0.9],[4.467876,-8.233452,1.852637],[6.53872,-7.981389,2.84586],[8.139182,-7.199996,3.91012],[8.611131,-6.103778,4.95206],[8.136126,-5.010769,5.594871],[7.525304,-4.271826,5.617891],[6.641864,-3.543266,5.244067],[6.055703,-3.097631,4.829094],[2.795246,-7.476266,0],[4.037606,-7.645798,0.9],[5.837336,-7.625064,1.842306],[7.827447,-7.20119,2.936491],[9.301719,-6.323215,4.181727],[9.640912,-5.241568,5.321297],[9.042208,-4.23637,6.008808],[8.23895,-3.531335,6.024479],[7.230375,-2.891648,5.614261],[6.568065,-2.504657,5.163019],[4.132981,-7.150828,0],[5.312648,-7.091973,0.9],[7.072589,-6.91257,1.859916],[8.982902,-6.344423,3.07687],[10.347012,-5.385067,4.494094],[10.570076,-4.318164,5.700082],[9.85333,-3.394562,6.40298],[8.811625,-2.730421,6.39451],[7.695173,-2.190553,5.939221],[6.968047,-1.868828,5.44878],[5.4,-6.703037,0],[6.460752,-6.436599,0.9],[8.179375,-6.123194,1.907051],[10.018568,-5.426565,3.251487],[11.281435,-4.387496,4.807624],[11.387933,-3.328058,6.036326],[10.543411,-2.480536,6.721762],[9.233531,-1.882789,6.675408],[8.028304,-1.451977,6.172714],[7.248803,-1.201022,5.645766],[6.574623,-6.140555,0],[7.485267,-5.706643,0.9],[9.170121,-5.274337,1.977931],[10.943427,-4.452009,3.435571],[12.097666,-3.325898,5.078785],[12.068326,-2.26656,6.282191],[11.075895,-1.49613,6.920206],[9.497448,-1.002943,6.828218],[8.224069,-0.688557,6.283011],[7.40553,-0.512667,5.727704],[7.636753,-5.473006,0],[8.39743,-4.920619,0.9],[10.055263,-4.372703,2.060491],[11.754354,-3.417477,3.600232],[12.771986,-2.19536,5.269016],[12.572725,-1.135854,6.404031],[11.410417,-0.453481,6.973324],[9.598862,-0.105935,6.835573],[8.279117,0.086644,6.259289],[7.435547,0.18446,5.687892],[8.568216,-4.711813,0],[9.208469,-4.087088,0.9],[10.835489,-3.416713,2.139144],[12.432312,-2.317795,3.718805],[13.266679,-0.997181,5.352735],[12.857417,0.050694,6.389211],[11.511297,0.624056,6.880866],[9.536036,0.792885,6.704739],[8.192508,0.860363,6.113251],[7.338339,0.878431,5.539958],[9.353074,-3.87,0],[9.922056,-3.206234,0.9],[11.497104,-2.401468,2.198512],[12.94349,-1.152397,3.772805],[13.537004,0.256192,5.322464],[12.882994,1.267236,6.248128],[11.355679,1.704009,6.666431],[9.310046,1.678138,6.465039],[7.965722,1.61936,5.875631],[7.11557,1.557372,5.314001],[9.977899,-2.96197,0],[10.52924,-2.274008,0.9],[12.01185,-1.324822,2.227158],[13.245173,0.069304,3.755981],[13.540975,1.539222,5.189813],[12.623663,2.47755,6.010987],[10.939184,2.749423,6.371227],[8.924759,2.534679,6.160387],[7.602641,2.35065,5.588526],[6.771052,2.209666,5.049182],[10.431999,-2.003259,0],[11.007301,-1.287621,0.9],[12.341331,-0.192838,2.220344],[13.294881,1.325223,3.67542],[13.249403,2.814953,4.982134],[12.073951,3.640089,5.720226],[10.277595,3.72482,6.044133],[8.386767,3.34785,5.838905],[7.109476,3.04172,5.295589],[6.310679,2.824151,4.784684],[10.707605,-1.010273,0],[11.322914,-0.250823,0.9],[12.444957,0.976932,2.181104],[13.060414,2.581382,3.549484],[12.653591,4.03992,4.735743],[11.25105,4.714657,5.420582],[9.404143,4.601937,5.730664],[7.705274,4.103738,5.542313],[6.494667,3.680745,5.0326],[5.742329,3.390315,4.551381],[10.527671,0.027233,0.165817],[11.178807,0.833375,1.086126],[12.027202,2.122083,2.299825],[12.250334,3.686205,3.51773],[11.523574,4.976146,4.421575],[10.095067,5.49919,4.896111],[8.379922,5.289872,5.152742],[6.965336,4.789134,4.986306],[5.883809,4.322381,4.52949],[5.206081,3.995907,4.090765],[10.482045,0.93968,0.21573],[11.098762,1.816946,1.109814],[11.636944,3.164116,2.234517],[11.496098,4.716186,3.378127],[10.464314,5.909878,4.194168],[8.88507,6.303844,4.672074],[7.218998,5.949024,4.943452],[6.024253,5.420202,4.801739],[5.039054,4.853097,4.373443],[4.429065,4.465261,3.956727],[10.217593,1.911584,0.219148],[10.742673,2.858438,1.111513],[10.945772,4.222327,2.170755],[10.437222,5.707959,3.262126],[9.144011,6.749951,4.017143],[7.514905,6.971748,4.508634],[5.963354,6.463948,4.797881],[4.979905,5.953242,4.671769],[4.110213,5.294477,4.263752],[3.579143,4.852014,3.862451],[9.784846,2.831535,0.219357],[10.139547,3.837387,1.113477],[10.00704,5.17502,2.123905],[9.172131,6.553523,3.180925],[7.682741,7.43138,3.887311],[6.074454,7.523292,4.376713],[4.671448,6.895145,4.690608],[3.852575,6.377983,4.57669],[3.115215,5.639885,4.18109],[2.672522,5.150925,3.789751],[9.179028,3.702592,0.209958],[9.318266,4.699017,1.104072],[8.909306,5.960082,2.094666],[7.803831,7.22119,3.136452],[6.171316,7.9486,3.79641],[4.582871,7.927566,4.291086],[3.347726,7.235248,4.603864],[2.662231,6.688341,4.494875],[2.070892,5.885854,4.106674],[1.724135,5.359348,3.7222],[8.412075,4.50805,0.191051],[8.287763,5.457828,1.08981],[7.605773,6.644529,2.09415],[6.283503,7.766433,3.117034],[4.565989,8.346811,3.72734],[3.04862,8.202553,4.233274],[1.995524,7.494467,4.519812],[1.427895,6.881001,4.411816],[0.992904,6.030431,4.029776],[0.747794,5.475772,3.651607],[7.499094,5.234137,0.162455],[7.094447,6.089621,1.071166],[6.199929,7.182758,2.108793],[4.710255,8.172382,3.107806],[2.936979,8.627392,3.664636],[1.498007,8.408439,4.155995],[0.611559,7.699285,4.428842],[0.168016,6.95403,4.326149],[-0.10361,6.072012,3.952263],[-0.243099,5.498878,3.581608],[6.457486,5.870477,0.125446],[5.818999,6.573998,1.044635],[4.765034,7.576936,2.124414],[3.138701,8.455554,3.099568],[1.319683,8.801434,3.605068],[-0.06073,8.520152,4.079025],[-0.811489,7.786712,4.347689],[-1.09861,6.905992,4.25144],[-1.20302,6.008872,3.889272],[-1.234605,5.427216,3.527677],[5.305866,6.409116,0.084554],[4.477646,6.946954,1.035694],[3.266332,7.867604,2.138941],[1.520327,8.639244,3.073133],[-0.343741,8.88202,3.541215],[-1.66218,8.532925,4.013949],[-2.268007,7.734165,4.298564],[-2.351871,6.735912,4.213392],[-2.288241,5.839514,3.865837],[-2.211366,5.259546,3.513507],[4.063448,6.842073,0.047282],[3.103661,7.207035,1.02105],[1.76183,8.056337,2.13882],[-0.101923,8.726266,3.033716],[-2.01518,8.857609,3.493143],[-3.278075,8.424893,3.988098],[-3.734552,7.569221,4.306358],[-3.569723,6.444332,4.242971],[-3.340083,5.563868,3.910097],[-3.155985,4.995932,3.564488],[2.750594,7.160098,0.02108],[1.717521,7.374045,1.012332],[0.24604,8.155295,2.122392],[-1.737796,8.713352,2.987797],[-3.696778,8.712328,3.480487],[-4.890462,8.172456,4.029994],[-5.174541,7.244794,4.403418],[-4.728318,6.035194,4.366829],[-4.337238,5.185219,4.04446],[-4.048985,4.639592,3.699594],[1.389678,7.354584,0.010564],[0.324846,7.458836,1.011038],[-1.281499,8.163878,2.093073],[-3.382084,8.586423,2.950953],[-5.366923,8.424147,3.526242],[-6.45916,7.754926,4.162141],[-6.537332,6.751835,4.606785],[-5.803422,5.517509,4.597252],[-5.257666,4.712091,4.276701],[-4.870198,4.198722,3.923548],[0.004891,7.420499,0.017176],[-1.080957,7.453285,0.986731],[-2.829671,8.068672,2.057226],[-5.033311,8.322662,2.942613],[-7.003644,7.968125,3.648146],[-7.937795,7.161954,4.39102],[-7.781759,6.112608,4.910268],[-6.773059,4.905173,4.924893],[-6.081589,4.158162,4.593943],[-5.601732,3.686371,4.221906],[-1.378981,7.357745,0.039713],[-2.47813,7.37247,1.005824],[-4.338958,7.863551,2.035682],[-6.59376,7.915483,2.97453],[-8.488754,7.354491,3.848155],[-9.236932,6.401334,4.707671],[-8.830256,5.311662,5.29434],[-7.619776,4.214648,5.317548],[-6.794091,3.539519,4.96262],[-6.230455,3.117675,4.561775],[-2.737957,7.170293,0.074153],[-3.88792,7.197854,1.047433],[-5.856119,7.507696,2.026852],[-8.115782,7.32688,3.063181],[-9.863564,6.547617,4.118491],[-10.353572,5.485868,5.075559],[-9.653817,4.397712,5.711957],[-8.330916,3.462595,5.725786],[-7.385152,2.871619,5.334899],[-6.747866,2.506817,4.898317],[-4.049525,6.863604,0.113745],[-5.272274,6.892804,1.065196],[-7.289238,7.0014,2.04605],[-9.476169,6.575667,3.19902],[-11.004686,5.595809,4.428594],[-11.212462,4.458396,5.45056],[-10.258707,3.425184,6.102712],[-8.897539,2.664926,6.093297],[-7.847959,2.168003,5.658957],[-7.148319,1.865713,5.184409],[-5.292146,6.442397,0.151111],[-6.60006,6.449891,1.080884],[-8.600676,6.335651,2.092822],[-10.637641,5.670322,3.368956],[-11.888046,4.524294,4.740023],[-11.806112,3.359045,5.781006],[-10.638266,2.422399,6.414623],[-9.313412,1.836119,6.369073],[-8.177543,1.439838,5.889906],[-7.427662,1.203722,5.380432],[-6.444461,5.911143,0.181185],[-7.825314,5.860871,1.092824],[-9.737927,5.519832,2.161586],[-11.556565,4.63862,3.548489],[-12.494602,3.374211,5.009917],[-12.141575,2.229729,6.021777],[-10.815237,1.420397,6.606458],[-9.574309,0.987318,6.517979],[-8.370341,0.695234,5.998477],[-7.582873,0.527508,5.461754],[-7.485435,5.276366,0.202077],[-8.910673,5.120524,1.101265],[-10.672578,4.557678,2.242168],[-12.221143,3.49011,3.710457],[-12.839299,2.151541,5.200251],[-12.251751,1.070611,6.143061],[-10.84785,0.42592,6.654569],[-9.677161,0.124895,6.52588],[-8.424209,-0.060435,5.975279],[-7.612208,-0.158122,5.422379],[-8.395289,4.548057,0.213729],[-9.774783,4.280137,1.106475],[-11.316049,3.564121,2.312266],[-12.583457,2.372146,3.821415],[-12.915887,1.021332,5.287517],[-12.158909,0.01928,6.135858],[-10.720175,-0.52119,6.567789],[-9.619436,-0.746441,6.399309],[-8.338349,-0.821844,5.831034],[-7.515197,-0.847945,5.275021],[-9.156466,3.739617,0.216207],[-10.42079,3.331201,1.102107],[-11.741729,2.447188,2.370051],[-12.713607,1.154574,3.874624],[-12.784897,-0.193429,5.258616],[-11.905374,-1.09905,5.997406],[-10.447528,-1.488378,6.361173],[-9.399657,-1.618064,6.163774],[-8.113105,-1.58082,5.594218],[-7.292377,-1.534299,5.048281],[-9.754542,2.867182,0.208631],[-10.835694,2.307894,1.099988],[-11.913804,1.308188,2.395997],[-12.611036,-0.046054,3.856336],[-12.466963,-1.370027,5.12783],[-11.540824,-2.175081,5.748656],[-10.093307,-2.439967,6.07019],[-9.018607,-2.475979,5.860142],[-7.750006,-2.325738,5.305571],[-6.94524,-2.206595,4.780762],[-10.179547,1.948702,0.188922],[-10.999202,1.298517,1.087246],[-11.863683,0.242878,2.384987],[-12.329794,-1.155706,3.776878],[-12.018656,-2.45459,4.926258],[-11.034775,-3.217123,5.461676],[-9.623422,-3.38659,5.74313],[-8.480256,-3.30298,5.536173],[-7.252391,-3.042183,5.009276],[-6.476908,-2.851498,4.512618],[-10.427849,1.002219,0.155152],[-10.958386,0.276241,1.072781],[-11.624932,-0.862771,2.346716],[-11.878652,-2.286299,3.65283],[-11.415452,-3.559213,4.680886],[-10.368272,-4.242109,5.177922],[-9.02105,-4.319631,5.42632],[-7.792445,-4.080501,5.235293],[-6.626695,-3.713554,4.742958],[-5.893619,-3.45336,4.276542],[-10.509378,0.017789,0.132748],[-10.738887,-0.741428,1.065052],[-11.230035,-1.926867,2.285415],[-11.294812,-3.372844,3.508121],[-10.685988,-4.624598,4.433854],[-9.587229,-5.240695,4.905896],[-8.283047,-5.234376,5.151512],[-6.967465,-4.789831,4.986816],[-5.883809,-4.322381,4.52949],[-5.206081,-3.995907,4.090765],[-10.412288,-0.893885,0.040521],[-10.379702,-1.666989,1.040167],[-10.73086,-2.913006,2.224086],[-10.616251,-4.382786,3.377648],[-9.851867,-5.615229,4.214799],[-8.669764,-6.185201,4.67994],[-7.359768,-6.075854,4.9422],[-6.021886,-5.414002,4.800793],[-5.039054,-4.853097,4.373443],[-4.429065,-4.465261,3.956727],[-10.144199,-1.866144,0.027759],[-9.892639,-2.610536,1.037515],[-10.093433,-3.90199,2.163169],[-9.783132,-5.39123,3.264284],[-8.836012,-6.587529,4.038003],[-7.563743,-7.061053,4.515355],[-6.251204,-6.79737,4.795436],[-4.975075,-5.939902,4.669208],[-4.110213,-5.294477,4.263752],[-3.579143,-4.852014,3.862451],[-9.709928,-2.787595,0.013603],[-9.290812,-3.502465,1.000535],[-9.338462,-4.853244,2.120066],[-8.80572,-6.350019,3.186159],[-7.649422,-7.482726,3.908304],[-6.302756,-7.850244,4.378183],[-5.001148,-7.404927,4.688095],[-3.847174,-6.359051,4.57276],[-3.115215,-5.639885,4.18109],[-2.672522,-5.150925,3.789751],[-9.109299,-3.663805,0.021378],[-8.615273,-4.348947,1.006996],[-8.488694,-5.730615,2.104309],[-7.7123,-7.207701,3.149168],[-6.338778,-8.239654,3.808987],[-4.872844,-8.468186,4.289894],[-3.622582,-7.851117,4.601366],[-2.657688,-6.666703,4.490231],[-2.070892,-5.885854,4.106674],[-1.724135,-5.359348,3.7222],[-8.353103,-4.479663,0.04725],[-7.826978,-5.181745,1.045615],[-7.458035,-6.578803,2.105881],[-6.403274,-7.997268,3.130247],[-4.809674,-8.877019,3.735749],[-3.286684,-8.888188,4.228073],[-2.157078,-8.117096,4.517533],[-1.425035,-6.860193,4.407296],[-0.992904,-6.030431,4.029776],[-0.747794,-5.475772,3.651607],[-7.455308,-5.222974,0.083436],[-6.889935,-5.952868,1.035545],[-6.267811,-7.340508,2.122616],[-4.927334,-8.64844,3.121264],[-3.142071,-9.328537,3.668987],[-1.619229,-9.128383,4.148337],[-0.652093,-8.216948,4.428305],[-0.166945,-6.937428,4.322544],[0.10361,-6.072012,3.952263],[0.243099,-5.498878,3.581608],[-6.430056,-5.881719,0.120434],[-5.840008,-6.648983,1.050943],[-4.962631,-7.960581,2.139734],[-3.361366,-9.111277,3.109696],[-1.442424,-9.56382,3.589323],[0.04824,-9.165398,4.062399],[0.841999,-8.117255,4.347457],[1.098589,-6.8961,4.249325],[1.20302,-6.008872,3.889272],[1.234605,-5.427216,3.527677],[-5.292162,-6.442389,0.151109],[-4.633214,-7.257045,1.071699],[-3.47617,-8.448258,2.153477],[-1.644768,-9.38608,3.082039],[0.349155,-9.58134,3.520923],[1.72442,-8.988444,3.996027],[2.286314,-7.829483,4.297782],[2.352203,-6.73393,4.213006],[2.288241,-5.839514,3.865837],[2.211366,-5.259546,3.513507],[-4.059323,-6.891657,0.172642],[-3.295539,-7.722164,1.077731],[-1.901995,-8.747552,2.151081],[0.096158,-9.440314,3.039839],[2.094055,-9.38146,3.465434],[3.32092,-8.627645,3.968684],[3.651892,-7.423587,4.305652],[3.57229,-6.449947,4.244164],[3.340083,-5.563868,3.910097],[3.155985,-4.995932,3.564488],[-2.752757,-7.218714,0.1851],[-1.857509,-8.023106,1.082032],[-0.275973,-8.846649,2.131788],[1.818178,-9.278414,2.991313],[3.758937,-8.983639,3.449299],[4.812681,-8.10754,4.011258],[4.922831,-6.903739,4.402692],[4.734771,-6.046575,4.369175],[4.337238,-5.185219,4.04446],[4.048985,-4.639592,3.699594],[-1.396243,-7.416148,0.189324],[-0.363458,-8.139993,1.084443],[1.345543,-8.742631,2.099461],[3.466382,-8.917704,2.95216],[5.305599,-8.418869,3.496616],[6.181071,-7.460843,4.146874],[6.094917,-6.295234,4.60659],[5.814263,-5.531756,4.60027],[5.257666,-4.712091,4.276701],[4.870198,-4.198722,3.923548],[-0.014934,-7.479864,0.185759],[1.145238,-8.064946,1.083981],[2.924982,-8.44386,2.061992],[5.017278,-8.382419,2.942641],[6.726728,-7.718861,3.620615],[7.426834,-6.725178,4.378384],[7.186889,-5.638296,4.910151],[6.787111,-4.919336,4.928134],[6.081589,-4.158162,4.593943],[5.601732,-3.686371,4.221906],[1.365574,-7.408956,0.174129],[2.585555,-7.809596,1.080279],[4.358481,-7.994023,2.034588],[6.383209,-7.731083,2.970614],[7.971155,-6.936761,3.8403],[8.535005,-5.904396,4.713624],[8.171004,-4.897895,5.297478],[7.63457,-4.226692,5.320529],[6.794091,-3.539519,4.96262],[6.230455,-3.117675,4.561775],[2.720093,-7.205853,0.153717],[3.947245,-7.39355,1.074944],[5.713957,-7.392471,2.024181],[7.657655,-6.958804,3.058226],[9.120943,-6.067309,4.11667],[9.552955,-5.042233,5.086927],[9.051448,-4.104082,5.717579],[8.343556,-3.471666,5.728004],[7.385152,-2.871619,5.334899],[6.747866,-2.506817,4.898317],[4.024836,-6.876547,0.124399],[5.192363,-6.845254,1.064503],[6.922532,-6.694884,2.040182],[8.787384,-6.118959,3.192363],[10.141598,-5.146271,4.437688],[10.45596,-4.125321,5.471634],[9.845784,-3.268752,6.108846],[8.905336,-2.671036,6.094357],[7.847959,-2.168003,5.658957],[7.148319,-1.865713,5.184409],[5.258305,-6.430112,0.088514],[6.310974,-6.19773,1.051355],[8.005751,-5.920819,2.083967],[9.800874,-5.219316,3.361293],[11.051034,-4.171051,4.757958],[11.244153,-3.155628,5.808301],[10.517597,-2.378851,6.419448],[9.314261,-1.839759,6.368763],[8.177543,-1.439838,5.889906],[7.427662,-1.203722,5.380432],[6.401097,-5.876826,0.052305],[7.307676,-5.479097,1.038145],[8.975973,-5.087514,2.150568],[10.706078,-4.265065,3.541011],[11.842044,-3.138836,5.033341],[11.895854,-2.131272,6.049059],[11.035453,-1.435605,6.608595],[9.56718,-0.989319,6.516205],[8.370341,-0.695234,5.998477],[7.582873,-0.527508,5.461754],[7.434424,-5.226306,0.024526],[8.196508,-4.692269,0.999429],[9.851879,-4.193747,2.230813],[11.508135,-3.241278,3.703818],[12.504557,-2.025201,5.225113],[12.38759,-1.02425,6.168087],[11.388958,-0.443487,6.6542],[9.662708,-0.126548,6.522685],[8.424209,0.060435,5.975279],[7.612208,0.158122,5.422379],[8.339504,-4.488372,0.012844],[8.976121,-3.888673,0.995112],[10.599154,-3.277991,2.304378],[12.151608,-2.203361,3.821323],[12.957561,-0.92848,5.306623],[12.659682,0.031523,6.138346],[11.493006,0.570931,6.565837],[9.600065,0.743581,6.395111],[8.338349,0.821844,5.831034],[7.515197,0.847945,5.275021],[9.099665,-3.675799,0.021681],[9.679815,-3.042298,1.029786],[11.253168,-2.27761,2.364508],[12.655238,-1.060212,3.876788],[13.222646,0.291144,5.273911],[12.693925,1.216277,5.995035],[11.323942,1.627645,6.357301],[9.378782,1.612963,6.15938],[8.113105,1.58082,5.594218],[7.292377,1.534299,5.048281],[9.703715,-2.805213,0.051483],[10.269689,-2.128391,1.017594],[11.761139,-1.215792,2.39346],[12.950957,0.138851,3.860863],[13.224977,1.539653,5.139359],[12.483763,2.379345,5.740462],[10.920949,2.652517,6.066798],[8.999682,2.46881,5.856335],[7.750006,2.325738,5.305571],[6.94524,2.206595,4.780762],[10.147147,-1.89409,0.096651],[10.734074,-1.204954,1.044615],[12.074419,-0.17106,2.395512],[12.998885,1.277767,3.787377],[12.968243,2.674927,4.920963],[11.970287,3.496101,5.453915],[10.271361,3.621726,5.741259],[8.46602,3.29528,5.533364],[7.252391,3.042183,5.009276],[6.476908,2.851498,4.512618],[10.427496,-0.955824,0.144827],[11.059278,-0.214114,1.07762],[12.179413,0.971347,2.359584],[12.77191,2.502644,3.663353],[12.38902,3.871633,4.671855],[11.141371,4.552116,5.167698],[9.405995,4.503083,5.426322],[7.784341,4.074871,5.233581],[6.626695,3.713554,4.742958],[5.893619,3.45336,4.276542]],\"f\":[[6,16,17,7],[7,17,18,8],[8,18,19,9],[10,20,21,11],[11,21,22,12],[12,22,23,13],[13,23,24,14],[14,24,25,15],[15,25,26,16],[16,26,27,17],[17,27,28,18],[18,28,29,19],[20,30,31,21],[21,31,32,22],[22,32,33,23],[23,33,34,24],[24,34,35,25],[25,35,36,26],[26,36,37,27],[27,37,38,28],[28,38,39,29],[30,40,41,31],[35,45,46,36],[36,46,47,37],[37,47,48,38],[38,48,49,39],[40,50,51,41],[41,51,52,42],[42,52,53,43],[43,53,54,44],[44,54,55,45],[45,55,56,46],[46,56,57,47],[47,57,58,48],[48,58,59,49],[50,60,61,51],[51,61,62,52],[52,62,63,53],[53,63,64,54],[54,64,65,55],[55,65,66,56],[56,66,67,57],[57,67,68,58],[58,68,69,59],[60,70,71,61],[66,76,77,67],[67,77,78,68],[68,78,79,69],[70,80,81,71],[71,81,82,72],[72,82,83,73],[73,83,84,74],[74,84,85,75],[75,85,86,76],[76,86,87,77],[77,87,88,78],[78,88,89,79],[80,90,91,81],[81,91,92,82],[82,92,93,83],[83,93,94,84],[84,94,95,85],[85,95,96,86],[86,96,97,87],[87,97,98,88],[88,98,99,89],[90,100,101,91],[91,101,102,92],[92,102,103,93],[93,103,104,94],[94,104,105,95],[95,105,106,96],[96,106,107,97],[97,107,108,98],[98,108,109,99],[100,110,111,101],[101,111,112,102],[102,112,113,103],[103,113,114,104],[104,114,115,105],[105,115,116,106],[106,116,117,107],[107,117,118,108],[108,118,119,109],[110,120,121,111],[111,121,122,112],[112,122,123,113],[113,123,124,114],[114,124,125,115],[115,125,126,116],[116,126,127,117],[117,127,128,118],[118,128,129,119],[120,130,131,121],[126,136,137,127],[127,137,138,128],[128,138,139,129],[130,140,141,131],[131,141,142,132],[132,142,143,133],[133,143,144,134],[134,144,145,135],[135,145,146,136],[136,146,147,137],[137,147,148,138],[138,148,149,139],[140,150,151,141],[141,151,152,142],[142,152,153,143],[143,153,154,144],[144,154,155,145],[145,155,156,146],[146,156,157,147],[147,157,158,148],[148,158,159,149],[150,160,161,151],[151,161,162,152],[152,162,163,153],[153,163,164,154],[154,164,165,155],[155,165,166,156],[156,166,167,157],[157,167,168,158],[158,168,169,159],[160,170,171,161],[161,171,172,162],[162,172,173,163],[163,173,174,164],[164,174,175,165],[165,175,176,166],[166,176,177,167],[167,177,178,168],[168,178,179,169],[170,180,181,171],[171,181,182,172],[172,182,183,173],[173,183,184,174],[174,184,185,175],[175,185,186,176],[176,186,187,177],[177,187,188,178],[178,188,189,179],[180,190,191,181],[186,196,197,187],[187,197,198,188],[188,198,199,189],[190,200,201,191],[191,201,202,192],[192,202,203,193],[193,203,204,194],[194,204,205,195],[195,205,206,196],[196,206,207,197],[197,207,208,198],[198,208,209,199],[200,210,211,201],[201,211,212,202],[202,212,213,203],[203,213,214,204],[204,214,215,205],[205,215,216,206],[206,216,217,207],[207,217,218,208],[208,218,219,209],[210,220,221,211],[215,225,226,216],[216,226,227,217],[217,227,228,218],[218,228,229,219],[220,230,231,221],[221,231,232,222],[222,232,233,223],[223,233,234,224],[224,234,235,225],[225,235,236,226],[226,236,237,227],[227,237,238,228],[228,238,239,229],[230,240,241,231],[231,241,242,232],[232,242,243,233],[233,243,244,234],[234,244,245,235],[235,245,246,236],[236,246,247,237],[237,247,248,238],[238,248,249,239],[246,256,257,247],[247,257,258,248],[248,258,259,249],[250,260,261,251],[251,261,262,252],[252,262,263,253],[253,263,264,254],[254,264,265,255],[255,265,266,256],[256,266,267,257],[257,267,268,258],[258,268,269,259],[260,270,271,261],[261,271,272,262],[262,272,273,263],[263,273,274,264],[264,274,275,265],[265,275,276,266],[266,276,277,267],[267,277,278,268],[268,278,279,269],[270,280,281,271],[275,285,286,276],[276,286,287,277],[277,287,288,278],[278,288,289,279],[280,290,291,281],[281,291,292,282],[282,292,293,283],[283,293,294,284],[284,294,295,285],[285,295,296,286],[286,296,297,287],[287,297,298,288],[288,298,299,289],[290,300,301,291],[291,301,302,292],[292,302,303,293],[293,303,304,294],[294,304,305,295],[295,305,306,296],[296,306,307,297],[297,307,308,298],[298,308,309,299],[300,310,311,301],[306,316,317,307],[307,317,318,308],[308,318,319,309],[310,320,321,311],[311,321,322,312],[312,322,323,313],[313,323,324,314],[314,324,325,315],[315,325,326,316],[316,326,327,317],[317,327,328,318],[318,328,329,319],[320,330,331,321],[321,331,332,322],[322,332,333,323],[323,333,334,324],[324,334,335,325],[325,335,336,326],[326,336,337,327],[327,337,338,328],[328,338,339,329],[330,340,341,331],[331,341,342,332],[332,342,343,333],[333,343,344,334],[334,344,345,335],[335,345,346,336],[336,346,347,337],[337,347,348,338],[338,348,349,339],[340,350,351,341],[341,351,352,342],[342,352,353,343],[343,353,354,344],[344,354,355,345],[345,355,356,346],[346,356,357,347],[347,357,358,348],[348,358,359,349],[350,360,361,351],[351,361,362,352],[352,362,363,353],[353,363,364,354],[354,364,365,355],[355,365,366,356],[356,366,367,357],[357,367,368,358],[358,368,369,359],[360,370,371,361],[366,376,377,367],[367,377,378,368],[368,378,379,369],[370,380,381,371],[371,381,382,372],[372,382,383,373],[373,383,384,374],[374,384,385,375],[375,385,386,376],[376,386,387,377],[377,387,388,378],[378,388,389,379],[380,390,391,381],[381,391,392,382],[382,392,393,383],[383,393,394,384],[384,394,395,385],[385,395,396,386],[386,396,397,387],[387,397,398,388],[388,398,399,389],[390,400,401,391],[391,401,402,392],[392,402,403,393],[393,403,404,394],[394,404,405,395],[395,405,406,396],[396,406,407,397],[397,407,408,398],[398,408,409,399],[400,410,411,401],[401,411,412,402],[402,412,413,403],[403,413,414,404],[404,414,415,405],[405,415,416,406],[406,416,417,407],[407,417,418,408],[408,418,419,409],[410,420,421,411],[411,421,422,412],[412,422,423,413],[413,423,424,414],[414,424,425,415],[415,425,426,416],[416,426,427,417],[417,427,428,418],[418,428,429,419],[420,430,431,421],[426,436,437,427],[427,437,438,428],[428,438,439,429],[430,440,441,431],[431,441,442,432],[432,442,443,433],[433,443,444,434],[434,444,445,435],[435,445,446,436],[436,446,447,437],[437,447,448,438],[438,448,449,439],[440,450,451,441],[441,451,452,442],[442,452,453,443],[443,453,454,444],[444,454,455,445],[445,455,456,446],[446,456,457,447],[447,457,458,448],[448,458,459,449],[450,460,461,451],[455,465,466,456],[456,466,467,457],[457,467,468,458],[458,468,469,459],[460,470,471,461],[461,471,472,462],[462,472,473,463],[463,473,474,464],[464,474,475,465],[465,475,476,466],[466,476,477,467],[467,477,478,468],[468,478,479,469],[470,0,1,471],[471,1,2,472],[472,2,3,473],[473,3,4,474],[474,4,5,475],[475,5,6,476],[476,6,7,477],[477,7,8,478],[478,8,9,479],[487,497,496,486],[488,498,497,487],[489,499,498,488],[491,501,500,490],[492,502,501,491],[493,503,502,492],[494,504,503,493],[495,505,504,494],[496,506,505,495],[497,507,506,496],[498,508,507,497],[499,509,508,498],[501,511,510,500],[502,512,511,501],[503,513,512,502],[504,514,513,503],[505,515,514,504],[506,516,515,505],[507,517,516,506],[508,518,517,507],[509,519,518,508],[511,521,520,510],[516,526,525,515],[517,527,526,516],[518,528,527,517],[519,529,528,518],[521,531,530,520],[522,532,531,521],[523,533,532,522],[524,534,533,523],[525,535,534,524],[526,536,535,525],[527,537,536,526],[528,538,537,527],[529,539,538,528],[531,541,540,530],[532,542,541,531],[533,543,542,532],[534,544,543,533],[535,545,544,534],[536,546,545,535],[537,547,546,536],[538,548,547,537],[539,549,548,538],[541,551,550,540],[547,557,556,546],[548,558,557,547],[549,559,558,548],[551,561,560,550],[552,562,561,551],[553,563,562,552],[554,564,563,553],[555,565,564,554],[556,566,565,555],[557,567,566,556],[558,568,567,557],[559,569,568,558],[561,571,570,560],[562,572,571,561],[563,573,572,562],[564,574,573,563],[565,575,574,564],[566,576,575,565],[567,577,576,566],[568,578,577,567],[569,579,578,568],[571,581,580,570],[572,582,581,571],[573,583,582,572],[574,584,583,573],[575,585,584,574],[576,586,585,575],[577,587,586,576],[578,588,587,577],[579,589,588,578],[581,591,590,580],[582,592,591,581],[583,593,592,582],[584,594,593,583],[585,595,594,584],[586,596,595,585],[587,597,596,586],[588,598,597,587],[589,599,598,588],[591,601,600,590],[592,602,601,591],[593,603,602,592],[594,604,603,593],[595,605,604,594],[596,606,605,595],[597,607,606,596],[598,608,607,597],[599,609,608,598],[601,611,610,600],[607,617,616,606],[608,618,617,607],[609,619,618,608],[611,621,620,610],[612,622,621,611],[613,623,622,612],[614,624,623,613],[615,625,624,614],[616,626,625,615],[617,627,626,616],[618,628,627,617],[619,629,628,618],[621,631,630,620],[622,632,631,621],[623,633,632,622],[624,634,633,623],[625,635,634,624],[626,636,635,625],[627,637,636,626],[628,638,637,627],[629,639,638,628],[631,641,640,630],[632,642,641,631],[633,643,642,632],[634,644,643,633],[635,645,644,634],[636,646,645,635],[637,647,646,636],[638,648,647,637],[639,649,648,638],[641,651,650,640],[642,652,651,641],[643,653,652,642],[644,654,653,643],[645,655,654,644],[646,656,655,645],[647,657,656,646],[648,658,657,647],[649,659,658,648],[651,661,660,650],[652,662,661,651],[653,663,662,652],[654,664,663,653],[655,665,664,654],[656,666,665,655],[657,667,666,656],[658,668,667,657],[659,669,668,658],[661,671,670,660],[667,677,676,666],[668,678,677,667],[669,679,678,668],[671,681,680,670],[672,682,681,671],[673,683,682,672],[674,684,683,673],[675,685,684,674],[676,686,685,675],[677,687,686,676],[678,688,687,677],[679,689,688,678],[681,691,690,680],[682,692,691,681],[683,693,692,682],[684,694,693,683],[685,695,694,684],[686,696,695,685],[687,697,696,686],[688,698,697,687],[689,699,698,688],[691,701,700,690],[696,706,705,695],[697,707,706,696],[698,708,707,697],[699,709,708,698],[701,711,710,700],[702,712,711,701],[703,713,712,702],[704,714,713,703],[705,715,714,704],[706,716,715,705],[707,717,716,706],[708,718,717,707],[709,719,718,708],[711,721,720,710],[712,722,721,711],[713,723,722,712],[714,724,723,713],[715,725,724,714],[716,726,725,715],[717,727,726,716],[718,728,727,717],[719,729,728,718],[727,737,736,726],[728,738,737,727],[729,739,738,728],[731,741,740,730],[732,742,741,731],[733,743,742,732],[734,744,743,733],[735,745,744,734],[736,746,745,735],[737,747,746,736],[738,748,747,737],[739,749,748,738],[741,751,750,740],[742,752,751,741],[743,753,752,742],[744,754,753,743],[745,755,754,744],[746,756,755,745],[747,757,756,746],[748,758,757,747],[749,759,758,748],[751,761,760,750],[756,766,765,755],[757,767,766,756],[758,768,767,757],[759,769,768,758],[761,771,770,760],[762,772,771,761],[763,773,772,762],[764,774,773,763],[765,775,774,764],[766,776,775,765],[767,777,776,766],[768,778,777,767],[769,779,778,768],[771,781,780,770],[772,782,781,771],[773,783,782,772],[774,784,783,773],[775,785,784,774],[776,786,785,775],[777,787,786,776],[778,788,787,777],[779,789,788,778],[781,791,790,780],[787,797,796,786],[788,798,797,787],[789,799,798,788],[791,801,800,790],[792,802,801,791],[793,803,802,792],[794,804,803,793],[795,805,804,794],[796,806,805,795],[797,807,806,796],[798,808,807,797],[799,809,808,798],[801,811,810,800],[802,812,811,801],[803,813,812,802],[804,814,813,803],[805,815,814,804],[806,816,815,805],[807,817,816,806],[808,818,817,807],[809,819,818,808],[811,821,820,810],[812,822,821,811],[813,823,822,812],[814,824,823,813],[815,825,824,814],[816,826,825,815],[817,827,826,816],[818,828,827,817],[819,829,828,818],[821,831,830,820],[822,832,831,821],[823,833,832,822],[824,834,833,823],[825,835,834,824],[826,836,835,825],[827,837,836,826],[828,838,837,827],[829,839,838,828],[831,841,840,830],[832,842,841,831],[833,843,842,832],[834,844,843,833],[835,845,844,834],[836,846,845,835],[837,847,846,836],[838,848,847,837],[839,849,848,838],[841,851,850,840],[847,857,856,846],[848,858,857,847],[849,859,858,848],[851,861,860,850],[852,862,861,851],[853,863,862,852],[854,864,863,853],[855,865,864,854],[856,866,865,855],[857,867,866,856],[858,868,867,857],[859,869,868,858],[861,871,870,860],[862,872,871,861],[863,873,872,862],[864,874,873,863],[865,875,874,864],[866,876,875,865],[867,877,876,866],[868,878,877,867],[869,879,878,868],[871,881,880,870],[872,882,881,871],[873,883,882,872],[874,884,883,873],[875,885,884,874],[876,886,885,875],[877,887,886,876],[878,888,887,877],[879,889,888,878],[881,891,890,880],[882,892,891,881],[883,893,892,882],[884,894,893,883],[885,895,894,884],[886,896,895,885],[887,897,896,886],[888,898,897,887],[889,899,898,888],[891,901,900,890],[892,902,901,891],[893,903,902,892],[894,904,903,893],[895,905,904,894],[896,906,905,895],[897,907,906,896],[898,908,907,897],[899,909,908,898],[901,911,910,900],[907,917,916,906],[908,918,917,907],[909,919,918,908],[911,921,920,910],[912,922,921,911],[913,923,922,912],[914,924,923,913],[915,925,924,914],[916,926,925,915],[917,927,926,916],[918,928,927,917],[919,929,928,918],[921,931,930,920],[922,932,931,921],[923,933,932,922],[924,934,933,923],[925,935,934,924],[926,936,935,925],[927,937,936,926],[928,938,937,927],[929,939,938,928],[931,941,940,930],[936,946,945,935],[937,947,946,936],[938,948,947,937],[939,949,948,938],[941,951,950,940],[942,952,951,941],[943,953,952,942],[944,954,953,943],[945,955,954,944],[946,956,955,945],[947,957,956,946],[948,958,957,947],[949,959,958,948],[951,481,480,950],[952,482,481,951],[953,483,482,952],[954,484,483,953],[955,485,484,954],[956,486,485,955],[957,487,486,956],[958,488,487,957],[959,489,488,958],[486,496,16,6],[499,489,9,19],[490,500,20,10],[491,490,10,11],[492,491,11,12],[493,492,12,13],[494,493,13,14],[495,494,14,15],[496,495,15,16],[509,499,19,29],[500,510,30,20],[511,512,32,31],[512,513,33,32],[513,514,34,33],[514,515,35,34],[519,509,29,39],[510,520,40,30],[521,511,31,41],[515,525,45,35],[529,519,39,49],[520,530,50,40],[522,521,41,42],[523,522,42,43],[524,523,43,44],[525,524,44,45],[539,529,49,59],[530,540,60,50],[541,542,62,61],[542,543,63,62],[543,544,64,63],[544,545,65,64],[545,546,66,65],[549,539,59,69],[540,550,70,60],[551,541,61,71],[546,556,76,66],[559,549,69,79],[550,560,80,70],[552,551,71,72],[553,552,72,73],[554,553,73,74],[555,554,74,75],[556,555,75,76],[569,559,79,89],[560,570,90,80],[579,569,89,99],[570,580,100,90],[589,579,99,109],[580,590,110,100],[599,589,109,119],[590,600,120,110],[601,602,122,121],[602,603,123,122],[603,604,124,123],[604,605,125,124],[605,606,126,125],[609,599,119,129],[600,610,130,120],[611,601,121,131],[606,616,136,126],[619,609,129,139],[610,620,140,130],[612,611,131,132],[613,612,132,133],[614,613,133,134],[615,614,134,135],[616,615,135,136],[629,619,139,149],[620,630,150,140],[639,629,149,159],[630,640,160,150],[649,639,159,169],[640,650,170,160],[659,649,169,179],[650,660,180,170],[661,662,182,181],[662,663,183,182],[663,664,184,183],[664,665,185,184],[665,666,186,185],[669,659,179,189],[660,670,190,180],[671,661,181,191],[666,676,196,186],[679,669,189,199],[670,680,200,190],[672,671,191,192],[673,672,192,193],[674,673,193,194],[675,674,194,195],[676,675,195,196],[689,679,199,209],[680,690,210,200],[691,692,212,211],[692,693,213,212],[693,694,214,213],[694,695,215,214],[699,689,209,219],[690,700,220,210],[701,691,211,221],[695,705,225,215],[709,699,219,229],[700,710,230,220],[702,701,221,222],[703,702,222,223],[704,703,223,224],[705,704,224,225],[719,709,229,239],[710,720,240,230],[720,721,241,240],[721,722,242,241],[722,723,243,242],[723,724,244,243],[724,725,245,244],[725,726,246,245],[729,719,239,249],[726,736,256,246],[739,729,249,259],[730,740,260,250],[731,730,250,251],[732,731,251,252],[733,732,252,253],[734,733,253,254],[735,734,254,255],[736,735,255,256],[749,739,259,269],[740,750,270,260],[751,752,272,271],[752,753,273,272],[753,754,274,273],[754,755,275,274],[759,749,269,279],[750,760,280,270],[761,751,271,281],[755,765,285,275],[769,759,279,289],[760,770,290,280],[762,761,281,282],[763,762,282,283],[764,763,283,284],[765,764,284,285],[779,769,289,299],[770,780,300,290],[781,782,302,301],[782,783,303,302],[783,784,304,303],[784,785,305,304],[785,786,306,305],[789,779,299,309],[780,790,310,300],[791,781,301,311],[786,796,316,306],[799,789,309,319],[790,800,320,310],[792,791,311,312],[793,792,312,313],[794,793,313,314],[795,794,314,315],[796,795,315,316],[809,799,319,329],[800,810,330,320],[819,809,329,339],[810,820,340,330],[829,819,339,349],[820,830,350,340],[839,829,349,359],[830,840,360,350],[841,842,362,361],[842,843,363,362],[843,844,364,363],[844,845,365,364],[845,846,366,365],[849,839,359,369],[840,850,370,360],[851,841,361,371],[846,856,376,366],[859,849,369,379],[850,860,380,370],[852,851,371,372],[853,852,372,373],[854,853,373,374],[855,854,374,375],[856,855,375,376],[869,859,379,389],[860,870,390,380],[879,869,389,399],[870,880,400,390],[889,879,399,409],[880,890,410,400],[899,889,409,419],[890,900,420,410],[901,902,422,421],[902,903,423,422],[903,904,424,423],[904,905,425,424],[905,906,426,425],[909,899,419,429],[900,910,430,420],[911,901,421,431],[906,916,436,426],[919,909,429,439],[910,920,440,430],[912,911,431,432],[913,912,432,433],[914,913,433,434],[915,914,434,435],[916,915,435,436],[929,919,439,449],[920,930,450,440],[931,932,452,451],[932,933,453,452],[933,934,454,453],[934,935,455,454],[939,929,449,459],[930,940,460,450],[941,931,451,461],[935,945,465,455],[949,939,459,469],[940,950,470,460],[942,941,461,462],[943,942,462,463],[944,943,463,464],[945,944,464,465],[959,949,469,479],[950,480,0,470],[480,481,1,0],[481,482,2,1],[482,483,3,2],[483,484,4,3],[484,485,5,4],[485,486,6,5],[489,959,479,9]],\"c\":[\"10,20\",\"490,500\",\"20,30\",\"500,510\",\"30,40\",\"510,520\",\"40,50\",\"520,530\",\"50,60\",\"530,540\",\"60,70\",\"540,550\",\"70,80\",\"550,560\",\"80,90\",\"560,570\",\"90,100\",\"570,580\",\"100,110\",\"580,590\",\"110,120\",\"590,600\",\"120,130\",\"600,610\",\"130,140\",\"610,620\",\"140,150\",\"620,630\",\"150,160\",\"630,640\",\"160,170\",\"640,650\",\"170,180\",\"650,660\",\"180,190\",\"660,670\",\"190,200\",\"670,680\",\"200,210\",\"680,690\",\"210,220\",\"690,700\",\"220,230\",\"700,710\",\"230,240\",\"710,720\",\"250,260\",\"730,740\",\"260,270\",\"740,750\",\"270,280\",\"750,760\",\"280,290\",\"760,770\",\"290,300\",\"770,780\",\"300,310\",\"780,790\",\"310,320\",\"790,800\",\"320,330\",\"800,810\",\"330,340\",\"810,820\",\"340,350\",\"820,830\",\"350,360\",\"830,840\",\"360,370\",\"840,850\",\"370,380\",\"850,860\",\"380,390\",\"860,870\",\"390,400\",\"870,880\",\"400,410\",\"880,890\",\"410,420\",\"890,900\",\"420,430\",\"900,910\",\"430,440\",\"910,920\",\"440,450\",\"920,930\",\"450,460\",\"930,940\",\"460,470\",\"940,950\",\"0,470\",\"480,950\"]}},{\"id\":11,\"name\":\"Glazing skin\",\"layer\":5,\"hidden\":false,\"mesh\":{\"v\":[[10.638161,0.764953,0.9],[11.736332,2.058321,2.119346],[11.964402,3.625235,3.403101],[11.239063,4.938355,4.487515],[9.733539,5.413877,5.149367],[7.98675,5.122363,5.313647],[10.530105,1.774144,0.9],[11.323235,3.155906,2.049238],[11.18073,4.704558,3.261691],[10.153163,5.895006,4.266983],[8.545052,6.19171,4.929394],[6.877239,5.735375,5.107908],[10.187842,2.763235,0.9],[10.64866,4.186977,1.985578],[10.152052,5.667664,3.145291],[8.876349,6.706471,4.090949],[7.230906,6.830996,4.766268],[5.691765,6.239674,4.96017],[9.610246,3.69754,0.9],[9.736214,5.116388,1.940096],[8.924831,6.490213,3.064411],[7.463792,7.365764,3.961861],[5.837243,7.338733,4.650516],[4.458548,6.647022,4.853907],[8.814857,4.544398,0.9],[8.626204,5.91829,1.918674],[7.553039,7.16204,3.018616],[5.966277,7.87926,3.870207],[4.397997,7.729356,4.563747],[3.192584,6.969673,4.767598],[7.835258,5.278545,0.9],[7.368234,6.579683,1.920205],[6.088517,7.686757,2.99816],[4.422546,8.262272,3.800067],[2.932123,8.018563,4.486954],[1.897574,7.215105,4.683902],[6.715007,5.885827,0.9],[6.012218,7.100886,1.93735],[4.572777,8.07807,2.988088],[2.855604,8.532671,3.736139],[1.445387,8.217232,4.408478],[0.571241,7.382384,4.597059],[5.499713,6.364259,0.9],[4.600146,7.492833,1.95898],[3.032314,8.353828,2.973645],[1.273826,8.704274,3.670163],[-0.063924,8.327043,4.329335],[-0.787541,7.461191,4.516355],[4.229322,6.722203,0.9],[3.160693,7.771922,1.973603],[1.478548,8.529412,2.945412],[-0.323587,8.781787,3.604861],[-1.597062,8.339028,4.264307],[-2.171868,7.43377,4.464591],[2.932585,6.97413,0.9],[1.708007,7.953831,1.972831],[-0.087737,8.612247,2.902738],[-1.938452,8.758672,3.554232],[-3.14695,8.235447,4.238415],[-3.562162,7.279331,4.471886],[1.625081,7.135134,0.9],[0.244839,8.047944,1.953931],[-1.668836,8.598912,2.854476],[-3.565113,8.618525,3.540035],[-4.692667,7.994504,4.279701],[-4.925144,6.979745,4.566506],[0.311209,7.215679,0.9],[-1.230959,8.053915,1.92076],[-3.261626,8.475655,2.816785],[-5.184063,8.339609,3.585404],[-6.197919,7.59667,4.410274],[-6.216823,6.525015,4.765228],[-1.010529,7.217968,0.9],[-2.718503,7.96129,1.882814],[-4.850617,8.222164,2.808578],[-6.759572,7.901352,3.70733],[-7.614057,7.030932,4.638125],[-7.388813,5.917099,5.065971],[-2.340523,7.134954,0.9],[-4.206775,7.752293,1.852637],[-6.404549,7.817615,2.84586],[-8.242122,7.291058,3.91012],[-8.886964,6.299295,4.95206],[-8.396375,5.171048,5.444871],[-3.671342,6.952223,0.9],[-5.670445,7.407061,1.842306],[-7.877652,7.247378,2.936491],[-9.575128,6.509075,4.181727],[-9.966081,5.418356,5.321297],[-9.206103,4.313157,5.858808],[-4.983275,6.652286,0.9],[-7.069876,6.909917,1.859916],[-9.215338,6.508588,3.07687],[-10.704275,5.571003,4.494094],[-10.813229,4.417499,5.700082],[-9.801247,3.37662,6.25298],[-6.243456,6.220115,0.9],[-8.355457,6.255012,1.907051],[-10.362963,5.613107,3.251487],[-11.587077,4.506364,4.807624],[-11.40894,3.334197,6.036326],[-10.183277,2.395808,6.571762],[-7.408941,5.648454,0.9],[-9.475238,5.44983,1.977931],[-11.275388,4.587058,3.435571],[-12.200152,3.354073,5.078785],[-11.754635,2.207645,6.282191],[-10.369289,1.400682,6.770206],[-8.433035,4.941483,0.9],[-10.383905,4.515619,2.060491],[-11.924874,3.467054,3.600232],[-12.542324,2.155884,5.269016],[-11.87008,1.072375,6.404031],[-10.385952,0.412766,6.823324],[-9.273258,4.115844,0.9],[-11.050788,3.484602,2.139144],[-12.305238,2.294104,3.718805],[-12.63274,0.949532,5.352735],[-11.786802,-0.046473,6.389211],[-10.261586,-0.556306,6.730866],[-9.898913,3.198756,0.9],[-11.464808,2.394722,2.198512],[-12.431183,1.106785,3.772805],[-12.504495,-0.236651,5.322464],[-11.53921,-1.135054,6.248128],[-10.018498,-1.503354,6.516431],[-10.296263,2.223692,0.9],[-11.635055,1.283264,2.227158],[-12.332994,-0.064531,3.755981],[-12.195465,-1.386276,5.189813],[-11.155754,-2.189455,6.010987],[-9.667574,-2.42982,6.221227],[-10.46998,1.224766,0.9],[-11.586874,0.181049,2.220344],[-12.04799,-1.200934,3.67542],[-11.738745,-2.494,4.982134],[-10.652459,-3.211534,5.720226],[-9.206549,-3.336651,5.894133],[-10.440475,0.231276,0.9],[-11.354469,-0.891329,2.181104],[-11.610986,-2.294904,3.549484],[-11.155223,-3.561535,4.735743],[-10.030499,-4.203196,5.420582],[-8.622389,-4.219384,5.580664],[-10.237822,-0.736166,0.9],[-10.971996,-1.924272,2.119346],[-11.04628,-3.347043,3.403101],[-10.450184,-4.591728,4.487515],[-9.278414,-5.160733,5.149367],[-7.897089,-5.064858,5.313647],[-9.893883,-1.666951,0.9],[-10.465472,-2.916838,2.049238],[-10.363235,-4.360578,3.261691],[-9.614819,-5.582439,4.266983],[-8.378302,-6.070883,4.929394],[-7.015318,-5.850527,5.107908],[-9.434691,-2.558958,0.9],[-9.847615,-3.872012,1.985578],[-9.556572,-5.335221,3.145291],[-8.632133,-6.521955,4.090949],[-7.314285,-6.909763,4.766268],[-5.971804,-6.546671,4.96017],[-8.875085,-3.414687,0.9],[-9.116932,-4.790955,1.940096],[-8.611232,-6.262161,3.064411],[-7.485616,-7.387301,3.961861],[-6.080914,-7.645083,4.650516],[-4.776465,-7.120988,4.853907],[-8.216983,-4.236171,0.9],[-8.261231,-5.667888,1.918674],[-7.510417,-7.121625,3.018616],[-6.168267,-8.146014,3.870207],[-4.689203,-8.241142,4.563747],[-3.455861,-7.544428,4.767598],[-7.451671,-5.020126,0.9],[-7.264542,-6.487088,1.920205],[-6.244591,-7.883801,2.99816],[-4.689508,-8.761015,3.800067],[-3.168634,-8.665356,4.486954],[-2.050546,-7.796747,4.683902],[-6.565448,-5.754735,0.9],[-6.115526,-7.222901,1.93735],[-4.81896,-8.512965,2.988088],[-3.078052,-9.197356,3.736139],[-1.564542,-8.894641,4.408478],[-0.609,-7.870361,4.597059],[-5.547035,-6.41902,0.9],[-4.815059,-7.842888,1.95898],[-3.257357,-8.973808,2.973645],[-1.379905,-9.429126,3.670163],[0.068476,-8.919996,4.329335],[0.820291,-7.771469,4.516355],[-4.394706,-6.985068,0.9],[-3.380875,-8.313333,1.973603],[-1.601439,-9.238342,2.945412],[0.348014,-9.444719,3.604861],[1.675401,-8.748075,4.264307],[2.196527,-7.51817,4.464591],[-3.121164,-7.422598,0.9],[-1.847997,-8.605736,1.972831],[0.094658,-9.291616,2.902738],[2.046988,-9.24908,3.554232],[3.209583,-8.399355,4.238415],[3.49205,-7.136056,4.471886],[-1.754808,-7.704717,0.9],[-0.264755,-8.702596,1.953931],[1.772823,-9.134719,2.854476],[3.665976,-8.862355,3.540035],[4.639174,-7.903371,4.279701],[4.694187,-6.65244,4.566506],[-0.336988,-7.813384,0.9],[1.314574,-8.60099,1.92076],[3.380407,-8.784317,2.816785],[5.168949,-8.315296,3.585404],[5.949559,-7.29226,4.410274],[5.803037,-6.090716,4.765228],[1.084056,-7.743153,0.9],[2.838604,-8.313012,1.882814],[4.878144,-8.268825,2.808578],[6.538218,-7.642609,3.70733],[7.141213,-6.594301,4.638125],[6.825914,-5.466319,5.065971],[2.461005,-7.502238,0.9],[4.266822,-7.862947,1.852637],[6.244477,-7.622226,2.84586],[7.772918,-6.875996,3.91012],[8.22363,-5.829108,4.95206],[7.77,-4.785285,5.444871],[3.754974,-7.110592,0.9],[5.574656,-7.281936,1.842306],[7.475212,-6.877136,2.936491],[8.883142,-6.03867,4.181727],[9.207071,-5.005698,5.321297],[8.635308,-4.045734,5.858808],[4.940762,-6.595535,0.9],[6.754323,-6.601504,1.859916],[8.578672,-6.058924,3.07687],[9.881397,-5.142739,4.494094],[10.094423,-4.123847,5.700082],[9.40993,-3.241807,6.25298],[6.0085,-5.986037,0.9],[7.811303,-5.84765,1.907051],[9.567732,-5.18237,3.251487],[10.773771,-4.190059,4.807624],[10.875476,-3.178295,6.036326],[10.068957,-2.368912,6.571762],[6.961298,-5.307178,0.9],[8.757466,-5.036992,1.977931],[10.450973,-4.251669,3.435571],[11.553271,-3.176232,5.078785],[11.525252,-2.164564,6.282191],[10.57748,-1.428804,6.770206],[7.80961,-4.576176,0.9],[9.602776,-4.175932,2.060491],[11.225408,-3.263691,3.600232],[12.197247,-2.096569,5.269016],[12.006953,-1.084741,6.404031],[10.896948,-0.433074,6.823324],[8.563876,-3.800992,0.9],[10.347892,-3.262961,2.139144],[11.872858,-2.213494,3.718805],[12.669678,-0.952308,5.352735],[12.278834,0.048413,6.389211],[10.993289,0.595973,6.730866],[9.227512,-2.981798,0.9],[10.979734,-2.293402,2.198512],[12.361033,-1.100539,3.772805],[12.927839,0.244663,5.322464],[12.30326,1.21021,6.248128],[10.844674,1.627328,6.516431],[9.792194,-2.114828,0.9],[11.471317,-1.265205,2.227158],[12.64914,0.066186,3.755981],[12.931631,1.469957,5.189813],[12.055598,2.36606,6.010987],[10.446921,2.625699,6.221227],[10.23679,-1.197487,0.9],[11.785972,-0.18416,2.220344],[12.696612,1.265588,3.67542],[12.65318,2.68828,4.982134],[11.530623,3.476285,5.720226],[9.815103,3.557203,5.894133],[10.53031,-0.233266,0.9],[11.884934,0.93297,2.181104],[12.472695,2.46522,3.549484],[12.08418,3.858123,4.735743],[10.744753,4.502498,5.420582],[8.980956,4.394849,5.580664],[10.581858,0.759385,0.956559],[11.674613,2.043592,2.168067],[11.897921,3.590511,3.430929],[11.182379,4.884309,4.471209],[9.713112,5.371773,5.084482],[7.984012,5.094804,5.238593],[10.477362,1.756541,0.957518],[11.266731,3.128188,2.098625],[11.122664,4.657198,3.289717],[10.106283,5.832482,4.249869],[8.528764,6.148783,4.86388],[6.875698,5.710522,5.031882],[10.140509,2.734497,0.957738],[10.599258,4.147983,2.034964],[10.103466,5.610637,3.173351],[8.838612,6.638178,4.073286],[7.217791,6.787649,4.700321],[5.690651,6.217138,4.883418],[9.569372,3.659268,0.957136],[9.694752,5.068441,1.988902],[8.88565,6.426368,3.092494],[7.434202,7.293625,3.943957],[5.826857,7.294758,4.584498],[4.457778,6.625855,4.776762],[8.780706,4.498368,0.955812],[8.592591,5.863688,1.966516],[7.522461,7.093714,3.046838],[5.943809,7.804574,3.852396],[4.390329,7.684441,4.497991],[3.192566,6.94902,4.69031],[7.80756,5.226417,0.953995],[7.341791,6.520368,1.966923],[6.065399,7.615693,3.026715],[4.406272,8.185902,3.782664],[2.92731,7.972658,4.421611],[1.898763,7.194623,4.606578],[6.693211,5.829097,0.952026],[5.992007,7.038384,1.983011],[4.555921,8.005486,3.0172],[2.84476,8.4552,3.719384],[1.443409,8.170623,4.343488],[0.573682,7.36222,4.51968],[5.483145,6.304289,0.950291],[4.585209,7.42831,2.003855],[3.020696,8.280525,3.003507],[1.267889,8.626111,3.65418],[-0.063404,8.280173,4.264505],[-0.784435,7.441572,4.43886],[4.217303,6.660213,0.94912],[3.150234,7.706271,2.018106],[1.471526,8.455876,2.976121],[-0.324815,8.703258,3.589639],[-1.594647,8.292219,4.199476],[-2.169177,7.414489,4.386996],[2.924554,6.911175,0.948705],[1.701539,7.887736,2.017437],[-0.090269,8.538755,2.934242],[-1.934793,8.680102,3.539623],[-3.143263,8.188676,4.173617],[-3.560993,7.259456,4.394403],[1.620733,7.072112,0.949085],[0.242296,7.981955,1.999087],[-1.666398,8.525665,2.886553],[-3.556018,8.540329,3.525796],[-4.687985,7.947409,4.215202],[-4.926029,6.95781,4.489577],[0.310585,7.153366,0.950168],[-1.229202,7.988524,1.966813],[-3.253254,8.402938,2.849068],[-5.168686,8.262386,3.571258],[-6.191864,7.548836,4.346436],[-6.219301,6.499685,4.689384],[-1.007057,7.157065,0.951756],[-2.711705,7.897008,1.929948],[-4.835066,8.150535,2.840631],[-6.736864,7.825987,3.693028],[-7.605536,6.982351,4.575138],[-7.391461,5.887922,4.991528],[-2.332348,7.076091,0.953557],[-4.193984,7.689734,1.900833],[-6.380553,7.748062,2.877268],[-8.210936,7.218858,3.895473],[-8.874395,6.250759,4.88972],[-8.397252,5.138865,5.371635],[-3.657744,6.895952,0.955215],[-5.650674,7.347011,1.891327],[-7.844153,7.181422,2.966949],[-9.534371,6.441918,4.166603],[-9.947767,5.371651,5.258981],[-9.203308,4.280099,5.786012],[-4.963496,6.599115,0.956406],[-7.042259,6.853416,1.909362],[-9.171708,6.448298,3.106222],[-10.653186,5.511468,4.478427],[-10.787774,4.375465,5.636954],[-9.793367,3.345898,6.179536],[-6.216755,6.170677,0.956947],[-8.319412,6.20344,1.956459],[-10.309236,5.560978,3.2797],[-11.525702,4.457665,4.791453],[-11.375752,3.300611,5.971746],[-10.169768,2.371425,6.496776],[-7.374716,5.603762,0.956844],[-9.430647,5.404929,2.026875],[-11.212512,4.545685,3.462679],[-12.129902,3.319526,5.062309],[-11.714557,2.186571,6.216239],[-10.350879,1.386713,6.693616],[-8.391072,4.90307,0.956245],[-10.33132,4.479335,2.108641],[-11.854811,3.438562,3.626296],[-12.466145,2.137804,5.252591],[-11.825698,1.066662,6.337716],[-10.364774,0.411883,6.746183],[-9.224038,4.085603,0.955344],[-10.991567,3.458713,2.186288],[-12.230704,2.279504,3.743935],[-12.554364,0.948191,5.336753],[-11.741668,-0.036756,6.323877],[-10.240492,-0.544281,6.654639],[-9.843809,3.178444,0.954323],[-11.401014,2.380331,2.24459],[-12.355008,1.105689,3.797224],[-12.427156,-0.223034,5.307193],[-11.496282,-1.112569,6.184475],[-9.999815,-1.481302,6.441834],[-10.237415,2.214301,0.953374],[-11.569079,1.280445,2.272315],[-12.257484,-0.053619,3.780046],[-12.12112,-1.360519,5.17534],[-11.116521,-2.158044,5.948744],[-9.652394,-2.401772,6.147859],[-10.409831,1.226142,0.952727],[-11.520934,0.18889,2.264958],[-11.974676,-1.179946,3.699599],[-11.668214,-2.458831,4.968405],[-10.617147,-3.174783,5.658561],[-9.194837,-3.306411,5.821],[-10.381209,0.242247,0.952604],[-11.290287,-0.874311,2.225725],[-11.540801,-2.265583,3.574272],[-11.088784,-3.518944,4.722629],[-9.998715,-4.163773,5.35865],[-8.613422,-4.189843,5.506861],[-10.181051,-0.717278,0.953106],[-10.910777,-1.899611,2.164557],[-10.979917,-3.310591,3.42893],[-10.388154,-4.542826,4.474831],[-9.249717,-5.120219,5.086636],[-7.889944,-5.037686,5.238743],[-9.840628,-1.641751,0.954118],[-10.408077,-2.885739,2.095484],[-10.301447,-4.317629,3.288849],[-9.557876,-5.527657,4.254477],[-8.352593,-6.029851,4.865712],[-7.00932,-5.826129,5.031956],[-9.385527,-2.528585,0.95532],[-9.794743,-3.835226,2.033027],[-9.500291,-5.286074,3.173875],[-8.581355,-6.461447,4.078293],[-7.291965,-6.868109,4.701718],[-5.966829,-6.524513,4.883461],[-8.830304,-3.37969,0.956302],[-9.069204,-4.748885,1.988595],[-8.561485,-6.207108,3.094319],[-7.442275,-7.321364,3.948672],[-6.062778,-7.602545,4.585235],[-4.772933,-7.100242,4.776724],[-8.176744,-4.19663,0.956722],[-8.219184,-5.620805,1.967819],[-7.468131,-7.061196,3.049604],[-6.133547,-8.075337,3.856093],[-4.676139,-8.197762,4.497811],[-3.454424,-7.524566,4.690116],[-7.416162,-4.975912,0.956429],[-7.228619,-6.435314,1.96949],[-6.210443,-7.818807,3.029935],[-4.664262,-8.686678,3.784684],[-3.161244,-8.621668,4.420344],[-2.051636,-7.777776,4.606192],[-6.535023,-5.705814,0.955507],[-6.086099,-7.166921,1.986342],[-4.793344,-8.444407,3.020393],[-3.062687,-9.120687,3.719231],[-1.562826,-8.851508,4.341124],[-0.612445,-7.852628,4.519125],[-5.522241,-6.365681,0.954224],[-4.79247,-7.783379,2.007441],[-3.24046,-8.902757,3.006299],[-1.374371,-9.351504,3.651612],[0.06524,-8.878199,4.261199],[0.815407,-7.755173,4.438185],[-4.376185,-6.928023,0.952942],[-3.365452,-8.251162,2.021529],[-1.593341,-9.165865,2.978296],[0.344188,-9.36738,3.58476],[1.668542,-8.707848,4.195498],[2.191677,-7.502845,4.386222],[-3.109493,-7.362934,0.952001],[-1.840028,-8.541928,2.020423],[0.093912,-9.218744,2.935739],[2.034599,-9.172962,3.532959],[3.200648,-8.36007,4.1693],[3.488786,-7.120292,4.393523],[-1.750369,-7.643772,0.951633],[-0.264451,-8.638276,2.0015],[1.7632,-9.062451,2.887412],[3.64596,-8.788013,3.518295],[4.629361,-7.863611,4.210978],[4.693473,-6.634083,4.488644],[-0.339903,-7.752585,0.951914],[1.307117,-8.537313,1.96861],[3.361933,-8.713625,2.849363],[5.142129,-8.242989,3.564134],[5.939169,-7.250378,4.34291],[5.804666,-6.06763,4.688649],[1.073929,-7.683859,0.952742],[2.823429,-8.251067,1.93111],[4.851011,-8.20063,2.84041],[6.505113,-7.572543,3.687459],[7.129416,-6.54926,4.57307],[6.828355,-5.437404,4.991419],[2.444027,-7.445564,0.95385],[4.244141,-7.803648,1.901312],[6.209158,-7.557334,2.876545],[7.733725,-6.808571,3.892297],[8.20874,-5.781121,4.889806],[7.770884,-4.751144,5.372527],[3.731635,-7.057257,0.954869],[5.544869,-7.225917,1.891037],[7.432491,-6.81615,2.965742],[8.837865,-5.974577,4.166166],[9.187138,-4.956335,5.261581],[8.632233,-4.00865,5.78799],[4.911587,-6.545789,0.955445],[6.718015,-6.54908,1.908222],[8.52951,-6.002232,3.104604],[9.829973,-5.082958,4.480609],[10.067809,-4.075805,5.641913],[9.401132,-3.205352,6.182315],[5.973993,-5.939767,0.955393],[7.769187,-5.798888,1.954471],[9.513025,-5.130287,3.27784],[10.716109,-4.13589,4.795754],[10.841274,-3.13517,5.97827],[10.053778,-2.337578,6.499736],[6.921941,-5.264152,0.95477],[8.710263,-4.991934,2.024209],[10.39135,-4.204708,3.460866],[11.489309,-3.129426,5.067926],[11.483718,-2.130655,6.222818],[10.556788,-1.407424,6.695945],[7.76585,-4.536357,0.953847],[9.551085,-4.134879,2.105688],[11.161207,-3.222837,3.624914],[12.127148,-2.059476,5.258514],[11.960029,-1.064445,6.342498],[10.87335,-0.425401,6.74727],[8.516106,-3.764817,0.953004],[10.292145,-3.226729,2.183636],[11.804308,-2.180372,3.743375],[12.594271,-0.927865,5.341953],[12.230282,0.052116,6.325736],[10.970392,0.589159,6.654516],[9.176099,-2.950329,0.952597],[10.920312,-2.263432,2.242906],[12.288633,-1.077385,3.797748],[12.849169,0.25341,5.31086],[12.257524,1.197455,6.183742],[10.825487,1.608635,6.441049],[9.737633,-2.089736,0.952854],[11.408822,-1.243496,2.272137],[12.574124,0.076822,3.78166],[12.853176,1.460932,5.177031],[12.015896,2.340043,5.946591],[10.432821,2.599461,6.146979],[10.179961,-1.180828,0.953787],[11.721574,-0.172968,2.266471],[12.621261,1.261503,3.701984],[12.579108,2.661535,4.96806],[11.498076,3.441405,5.656007],[9.805962,3.527667,5.820349],[10.472705,-0.227041,0.955163],[11.820588,0.931686,2.228622],[12.400164,2.445425,3.576823],[12.017921,3.815978,4.720463],[10.71888,4.462653,5.356216],[8.975725,4.365293,5.506509]],\"f\":[[0,6,7,1],[1,7,8,2],[2,8,9,3],[3,9,10,4],[4,10,11,5],[6,12,13,7],[7,13,14,8],[8,14,15,9],[9,15,16,10],[10,16,17,11],[12,18,19,13],[13,19,20,14],[14,20,21,15],[15,21,22,16],[16,22,23,17],[18,24,25,19],[19,25,26,20],[20,26,27,21],[21,27,28,22],[22,28,29,23],[24,30,31,25],[25,31,32,26],[26,32,33,27],[27,33,34,28],[28,34,35,29],[30,36,37,31],[31,37,38,32],[32,38,39,33],[33,39,40,34],[34,40,41,35],[36,42,43,37],[37,43,44,38],[38,44,45,39],[39,45,46,40],[40,46,47,41],[42,48,49,43],[43,49,50,44],[44,50,51,45],[45,51,52,46],[46,52,53,47],[48,54,55,49],[49,55,56,50],[50,56,57,51],[51,57,58,52],[52,58,59,53],[54,60,61,55],[55,61,62,56],[56,62,63,57],[57,63,64,58],[58,64,65,59],[60,66,67,61],[61,67,68,62],[62,68,69,63],[63,69,70,64],[64,70,71,65],[66,72,73,67],[67,73,74,68],[68,74,75,69],[69,75,76,70],[70,76,77,71],[72,78,79,73],[73,79,80,74],[74,80,81,75],[75,81,82,76],[76,82,83,77],[78,84,85,79],[79,85,86,80],[80,86,87,81],[81,87,88,82],[82,88,89,83],[84,90,91,85],[85,91,92,86],[86,92,93,87],[87,93,94,88],[88,94,95,89],[90,96,97,91],[91,97,98,92],[92,98,99,93],[93,99,100,94],[94,100,101,95],[96,102,103,97],[97,103,104,98],[98,104,105,99],[99,105,106,100],[100,106,107,101],[102,108,109,103],[103,109,110,104],[104,110,111,105],[105,111,112,106],[106,112,113,107],[108,114,115,109],[109,115,116,110],[110,116,117,111],[111,117,118,112],[112,118,119,113],[114,120,121,115],[115,121,122,116],[116,122,123,117],[117,123,124,118],[118,124,125,119],[120,126,127,121],[121,127,128,122],[122,128,129,123],[123,129,130,124],[124,130,131,125],[126,132,133,127],[127,133,134,128],[128,134,135,129],[129,135,136,130],[130,136,137,131],[132,138,139,133],[133,139,140,134],[134,140,141,135],[135,141,142,136],[136,142,143,137],[138,144,145,139],[139,145,146,140],[140,146,147,141],[141,147,148,142],[142,148,149,143],[144,150,151,145],[145,151,152,146],[146,152,153,147],[147,153,154,148],[148,154,155,149],[150,156,157,151],[151,157,158,152],[152,158,159,153],[153,159,160,154],[154,160,161,155],[156,162,163,157],[157,163,164,158],[158,164,165,159],[159,165,166,160],[160,166,167,161],[162,168,169,163],[163,169,170,164],[164,170,171,165],[165,171,172,166],[166,172,173,167],[168,174,175,169],[169,175,176,170],[170,176,177,171],[171,177,178,172],[172,178,179,173],[174,180,181,175],[175,181,182,176],[176,182,183,177],[177,183,184,178],[178,184,185,179],[180,186,187,181],[181,187,188,182],[182,188,189,183],[183,189,190,184],[184,190,191,185],[186,192,193,187],[187,193,194,188],[188,194,195,189],[189,195,196,190],[190,196,197,191],[192,198,199,193],[193,199,200,194],[194,200,201,195],[195,201,202,196],[196,202,203,197],[198,204,205,199],[199,205,206,200],[200,206,207,201],[201,207,208,202],[202,208,209,203],[204,210,211,205],[205,211,212,206],[206,212,213,207],[207,213,214,208],[208,214,215,209],[210,216,217,211],[211,217,218,212],[212,218,219,213],[213,219,220,214],[214,220,221,215],[216,222,223,217],[217,223,224,218],[218,224,225,219],[219,225,226,220],[220,226,227,221],[222,228,229,223],[223,229,230,224],[224,230,231,225],[225,231,232,226],[226,232,233,227],[228,234,235,229],[229,235,236,230],[230,236,237,231],[231,237,238,232],[232,238,239,233],[234,240,241,235],[235,241,242,236],[236,242,243,237],[237,243,244,238],[238,244,245,239],[240,246,247,241],[241,247,248,242],[242,248,249,243],[243,249,250,244],[244,250,251,245],[246,252,253,247],[247,253,254,248],[248,254,255,249],[249,255,256,250],[250,256,257,251],[252,258,259,253],[253,259,260,254],[254,260,261,255],[255,261,262,256],[256,262,263,257],[258,264,265,259],[259,265,266,260],[260,266,267,261],[261,267,268,262],[262,268,269,263],[264,270,271,265],[265,271,272,266],[266,272,273,267],[267,273,274,268],[268,274,275,269],[270,276,277,271],[271,277,278,272],[272,278,279,273],[273,279,280,274],[274,280,281,275],[276,282,283,277],[277,283,284,278],[278,284,285,279],[279,285,286,280],[280,286,287,281],[282,0,1,283],[283,1,2,284],[284,2,3,285],[285,3,4,286],[286,4,5,287],[289,295,294,288],[290,296,295,289],[291,297,296,290],[292,298,297,291],[293,299,298,292],[295,301,300,294],[296,302,301,295],[297,303,302,296],[298,304,303,297],[299,305,304,298],[301,307,306,300],[302,308,307,301],[303,309,308,302],[304,310,309,303],[305,311,310,304],[307,313,312,306],[308,314,313,307],[309,315,314,308],[310,316,315,309],[311,317,316,310],[313,319,318,312],[314,320,319,313],[315,321,320,314],[316,322,321,315],[317,323,322,316],[319,325,324,318],[320,326,325,319],[321,327,326,320],[322,328,327,321],[323,329,328,322],[325,331,330,324],[326,332,331,325],[327,333,332,326],[328,334,333,327],[329,335,334,328],[331,337,336,330],[332,338,337,331],[333,339,338,332],[334,340,339,333],[335,341,340,334],[337,343,342,336],[338,344,343,337],[339,345,344,338],[340,346,345,339],[341,347,346,340],[343,349,348,342],[344,350,349,343],[345,351,350,344],[346,352,351,345],[347,353,352,346],[349,355,354,348],[350,356,355,349],[351,357,356,350],[352,358,357,351],[353,359,358,352],[355,361,360,354],[356,362,361,355],[357,363,362,356],[358,364,363,357],[359,365,364,358],[361,367,366,360],[362,368,367,361],[363,369,368,362],[364,370,369,363],[365,371,370,364],[367,373,372,366],[368,374,373,367],[369,375,374,368],[370,376,375,369],[371,377,376,370],[373,379,378,372],[374,380,379,373],[375,381,380,374],[376,382,381,375],[377,383,382,376],[379,385,384,378],[380,386,385,379],[381,387,386,380],[382,388,387,381],[383,389,388,382],[385,391,390,384],[386,392,391,385],[387,393,392,386],[388,394,393,387],[389,395,394,388],[391,397,396,390],[392,398,397,391],[393,399,398,392],[394,400,399,393],[395,401,400,394],[397,403,402,396],[398,404,403,397],[399,405,404,398],[400,406,405,399],[401,407,406,400],[403,409,408,402],[404,410,409,403],[405,411,410,404],[406,412,411,405],[407,413,412,406],[409,415,414,408],[410,416,415,409],[411,417,416,410],[412,418,417,411],[413,419,418,412],[415,421,420,414],[416,422,421,415],[417,423,422,416],[418,424,423,417],[419,425,424,418],[421,427,426,420],[422,428,427,421],[423,429,428,422],[424,430,429,423],[425,431,430,424],[427,433,432,426],[428,434,433,427],[429,435,434,428],[430,436,435,429],[431,437,436,430],[433,439,438,432],[434,440,439,433],[435,441,440,434],[436,442,441,435],[437,443,442,436],[439,445,444,438],[440,446,445,439],[441,447,446,440],[442,448,447,441],[443,449,448,442],[445,451,450,444],[446,452,451,445],[447,453,452,446],[448,454,453,447],[449,455,454,448],[451,457,456,450],[452,458,457,451],[453,459,458,452],[454,460,459,453],[455,461,460,454],[457,463,462,456],[458,464,463,457],[459,465,464,458],[460,466,465,459],[461,467,466,460],[463,469,468,462],[464,470,469,463],[465,471,470,464],[466,472,471,465],[467,473,472,466],[469,475,474,468],[470,476,475,469],[471,477,476,470],[472,478,477,471],[473,479,478,472],[475,481,480,474],[476,482,481,475],[477,483,482,476],[478,484,483,477],[479,485,484,478],[481,487,486,480],[482,488,487,481],[483,489,488,482],[484,490,489,483],[485,491,490,484],[487,493,492,486],[488,494,493,487],[489,495,494,488],[490,496,495,489],[491,497,496,490],[493,499,498,492],[494,500,499,493],[495,501,500,494],[496,502,501,495],[497,503,502,496],[499,505,504,498],[500,506,505,499],[501,507,506,500],[502,508,507,501],[503,509,508,502],[505,511,510,504],[506,512,511,505],[507,513,512,506],[508,514,513,507],[509,515,514,508],[511,517,516,510],[512,518,517,511],[513,519,518,512],[514,520,519,513],[515,521,520,514],[517,523,522,516],[518,524,523,517],[519,525,524,518],[520,526,525,519],[521,527,526,520],[523,529,528,522],[524,530,529,523],[525,531,530,524],[526,532,531,525],[527,533,532,526],[529,535,534,528],[530,536,535,529],[531,537,536,530],[532,538,537,531],[533,539,538,532],[535,541,540,534],[536,542,541,535],[537,543,542,536],[538,544,543,537],[539,545,544,538],[541,547,546,540],[542,548,547,541],[543,549,548,542],[544,550,549,543],[545,551,550,544],[547,553,552,546],[548,554,553,547],[549,555,554,548],[550,556,555,549],[551,557,556,550],[553,559,558,552],[554,560,559,553],[555,561,560,554],[556,562,561,555],[557,563,562,556],[559,565,564,558],[560,566,565,559],[561,567,566,560],[562,568,567,561],[563,569,568,562],[565,571,570,564],[566,572,571,565],[567,573,572,566],[568,574,573,567],[569,575,574,568],[571,289,288,570],[572,290,289,571],[573,291,290,572],[574,292,291,573],[575,293,292,574],[288,294,6,0],[299,293,5,11],[294,300,12,6],[305,299,11,17],[300,306,18,12],[311,305,17,23],[306,312,24,18],[317,311,23,29],[312,318,30,24],[323,317,29,35],[318,324,36,30],[329,323,35,41],[324,330,42,36],[335,329,41,47],[330,336,48,42],[341,335,47,53],[336,342,54,48],[347,341,53,59],[342,348,60,54],[353,347,59,65],[348,354,66,60],[359,353,65,71],[354,360,72,66],[365,359,71,77],[360,366,78,72],[371,365,77,83],[366,372,84,78],[377,371,83,89],[372,378,90,84],[383,377,89,95],[378,384,96,90],[389,383,95,101],[384,390,102,96],[395,389,101,107],[390,396,108,102],[401,395,107,113],[396,402,114,108],[407,401,113,119],[402,408,120,114],[413,407,119,125],[408,414,126,120],[419,413,125,131],[414,420,132,126],[425,419,131,137],[420,426,138,132],[431,425,137,143],[426,432,144,138],[437,431,143,149],[432,438,150,144],[443,437,149,155],[438,444,156,150],[449,443,155,161],[444,450,162,156],[455,449,161,167],[450,456,168,162],[461,455,167,173],[456,462,174,168],[467,461,173,179],[462,468,180,174],[473,467,179,185],[468,474,186,180],[479,473,185,191],[474,480,192,186],[485,479,191,197],[480,486,198,192],[491,485,197,203],[486,492,204,198],[497,491,203,209],[492,498,210,204],[503,497,209,215],[498,504,216,210],[509,503,215,221],[504,510,222,216],[515,509,221,227],[510,516,228,222],[521,515,227,233],[516,522,234,228],[527,521,233,239],[522,528,240,234],[533,527,239,245],[528,534,246,240],[539,533,245,251],[534,540,252,246],[545,539,251,257],[540,546,258,252],[551,545,257,263],[546,552,264,258],[557,551,263,269],[552,558,270,264],[563,557,269,275],[558,564,276,270],[569,563,275,281],[564,570,282,276],[575,569,281,287],[570,288,0,282],[293,575,287,5]],\"c\":[]}},{\"id\":12,\"name\":\"Canopy east\",\"layer\":2,\"hidden\":false,\"mesh\":{\"v\":[[10.56,-5,1.5],[10.774583,-3.899242,1.5],[10.970702,-2.795157,1.5],[11.091994,-1.680416,1.5],[11.152321,-0.560678,1.5],[11.152321,0.560678,1.5],[11.091994,1.680416,1.5],[10.970702,2.795157,1.5],[10.774583,3.899242,1.5],[10.56,5,1.5],[11.6,-4.58,1.959597],[11.855838,-3.578763,1.907665],[12.090692,-2.57244,1.858196],[12.237145,-1.549173,1.818403],[12.310576,-0.517727,1.787459],[12.3106,0.516627,1.769884],[12.2372,1.548521,1.764817],[12.090707,2.572375,1.782187],[11.855829,3.57882,1.828656],[11.6,4.58,1.88168],[12.64,-4.16,2.511017],[12.934908,-3.262343,2.383371],[13.207552,-2.357201,2.26088],[13.380445,-1.425494,2.15917],[13.468465,-0.479925,2.078028],[13.468686,0.472214,2.036459],[13.380895,1.421232,2.032993],[13.207673,2.356871,2.083101],[12.934839,3.262707,2.199221],[12.64,4.16,2.329468],[13.68,-3.74,3.075266],[14.009402,-2.9528,2.852169],[14.317743,-2.155004,2.637956],[14.519663,-1.314559,2.465451],[14.625545,-0.449321,2.33475],[14.626249,0.430301,2.283579],[14.520946,1.304835,2.312001],[14.318009,2.154595,2.425123],[14.00921,2.953657,2.633219],[13.68,3.74,2.859498],[14.72,-3.32,3.592958],[15.076865,-2.649468,3.277253],[15.417157,-1.965537,2.973104],[15.652178,-1.213707,2.740047],[15.781546,-0.418092,2.581536],[15.782333,0.401838,2.553172],[15.65349,1.206312,2.657219],[15.417294,1.965653,2.861611],[15.07667,2.650187,3.163777],[14.72,3.32,3.481175],[15.76,-2.9,4.03528],[16.138022,-2.344705,3.656125],[16.505618,-1.775535,3.288162],[16.778525,-1.108268,3.020106],[16.93711,-0.370153,2.871535],[16.935049,0.395734,2.907914],[16.776151,1.118228,3.1207],[16.505662,1.774621,3.418262],[16.138398,2.343575,3.787078],[15.76,2.9,4.164247],[10.420659,-4.961214,1.807701],[10.645961,-3.864116,1.812766],[10.861877,-2.770254,1.821149],[10.998556,-1.666123,1.826596],[11.068974,-0.554268,1.829564],[11.073961,0.560041,1.830847],[11.012611,1.67203,1.830497],[10.88166,2.775443,1.827541],[10.667296,3.868633,1.821174],[10.441845,4.965562,1.816944],[11.44761,-4.523421,2.258221],[11.715939,-3.526917,2.213181],[11.974439,-2.534315,2.175421],[12.139956,-1.52564,2.143365],[12.226208,-0.505804,2.116609],[12.232222,0.51752,2.100726],[12.156662,1.537003,2.09494],[11.99723,2.54276,2.10774],[11.739629,3.5326,2.144823],[11.470715,4.528396,2.191878],[12.470959,-4.063326,2.789728],[12.781361,-3.172152,2.673007],[13.084455,-2.287888,2.570142],[13.282509,-1.379807,2.481538],[13.386745,-0.455323,2.407142],[13.39217,0.474609,2.367728],[13.296916,1.398666,2.361684],[13.102292,2.299811,2.401282],[12.798183,3.1766,2.498404],[12.48672,4.065822,2.617974],[13.509872,-3.596627,3.332366],[13.856526,-2.816732,3.123673],[14.199188,-2.047295,2.937862],[14.428429,-1.242551,2.784969],[14.548661,-0.412861,2.66393],[14.548107,0.426073,2.61445],[14.425719,1.25727,2.634909],[14.193316,2.054876,2.725303],[13.85044,2.815915,2.900463],[13.504529,3.593936,3.111441],[14.557347,-3.128947,3.822398],[14.930873,-2.465097,3.522801],[15.30364,-1.816229,3.256689],[15.562497,-1.116534,3.05328],[15.699211,-0.377985,2.908968],[15.689524,0.374661,2.879129],[15.536143,1.115274,2.963065],[15.270783,1.81327,3.127908],[14.903065,2.460955,3.386605],[14.533058,3.125077,3.687713],[15.603117,-2.685647,4.247508],[15.99672,-2.136347,3.884643],[16.393764,-1.604893,3.560137],[16.68689,-0.999252,3.328843],[16.848116,-0.331435,3.197389],[16.8312,0.351707,3.228659],[16.646389,1.001176,3.412352],[16.350214,1.595957,3.662219],[15.961372,2.131391,3.985168],[15.571702,2.683684,4.346869]],\"f\":[[1,11,10,0],[2,12,11,1],[3,13,12,2],[4,14,13,3],[5,15,14,4],[6,16,15,5],[7,17,16,6],[8,18,17,7],[9,19,18,8],[11,21,20,10],[12,22,21,11],[13,23,22,12],[14,24,23,13],[15,25,24,14],[16,26,25,15],[17,27,26,16],[18,28,27,17],[19,29,28,18],[21,31,30,20],[22,32,31,21],[23,33,32,22],[24,34,33,23],[25,35,34,24],[26,36,35,25],[27,37,36,26],[28,38,37,27],[29,39,38,28],[31,41,40,30],[32,42,41,31],[33,43,42,32],[34,44,43,33],[35,45,44,34],[36,46,45,35],[37,47,46,36],[38,48,47,37],[39,49,48,38],[41,51,50,40],[42,52,51,41],[43,53,52,42],[44,54,53,43],[45,55,54,44],[46,56,55,45],[47,57,56,46],[48,58,57,47],[49,59,58,48],[60,70,71,61],[61,71,72,62],[62,72,73,63],[63,73,74,64],[64,74,75,65],[65,75,76,66],[66,76,77,67],[67,77,78,68],[68,78,79,69],[70,80,81,71],[71,81,82,72],[72,82,83,73],[73,83,84,74],[74,84,85,75],[75,85,86,76],[76,86,87,77],[77,87,88,78],[78,88,89,79],[80,90,91,81],[81,91,92,82],[82,92,93,83],[83,93,94,84],[84,94,95,85],[85,95,96,86],[86,96,97,87],[87,97,98,88],[88,98,99,89],[90,100,101,91],[91,101,102,92],[92,102,103,93],[93,103,104,94],[94,104,105,95],[95,105,106,96],[96,106,107,97],[97,107,108,98],[98,108,109,99],[100,110,111,101],[101,111,112,102],[102,112,113,103],[103,113,114,104],[104,114,115,105],[105,115,116,106],[106,116,117,107],[107,117,118,108],[108,118,119,109],[0,10,70,60],[1,0,60,61],[2,1,61,62],[3,2,62,63],[4,3,63,64],[5,4,64,65],[6,5,65,66],[7,6,66,67],[8,7,67,68],[19,9,69,79],[9,8,68,69],[10,20,80,70],[29,19,79,89],[20,30,90,80],[39,29,89,99],[30,40,100,90],[49,39,99,109],[40,50,110,100],[50,51,111,110],[51,52,112,111],[52,53,113,112],[53,54,114,113],[54,55,115,114],[55,56,116,115],[56,57,117,116],[57,58,118,117],[58,59,119,118],[59,49,109,119]],\"c\":[]}},{\"id\":13,\"name\":\"Canopy west\",\"layer\":2,\"hidden\":false,\"mesh\":{\"v\":[[-10.56,-5,1.5],[-10.774583,-3.899242,1.5],[-10.970702,-2.795157,1.5],[-11.091994,-1.680416,1.5],[-11.152321,-0.560678,1.5],[-11.152321,0.560678,1.5],[-11.091994,1.680416,1.5],[-10.970702,2.795157,1.5],[-10.774583,3.899242,1.5],[-10.56,5,1.5],[-11.6,-4.58,1.959597],[-11.855838,-3.578763,1.907665],[-12.090692,-2.57244,1.858196],[-12.237145,-1.549173,1.818403],[-12.310576,-0.517727,1.787459],[-12.3106,0.516627,1.769884],[-12.2372,1.548521,1.764817],[-12.090707,2.572375,1.782187],[-11.855829,3.57882,1.828656],[-11.6,4.58,1.88168],[-12.64,-4.16,2.511017],[-12.934908,-3.262343,2.383371],[-13.207552,-2.357201,2.26088],[-13.380445,-1.425494,2.15917],[-13.468465,-0.479925,2.078028],[-13.468686,0.472214,2.036459],[-13.380895,1.421232,2.032993],[-13.207673,2.356871,2.083101],[-12.934839,3.262707,2.199221],[-12.64,4.16,2.329468],[-13.68,-3.74,3.075266],[-14.009402,-2.9528,2.852169],[-14.317743,-2.155004,2.637956],[-14.519663,-1.314559,2.465451],[-14.625545,-0.449321,2.33475],[-14.626249,0.430301,2.283579],[-14.520946,1.304835,2.312001],[-14.318009,2.154595,2.425123],[-14.00921,2.953657,2.633219],[-13.68,3.74,2.859498],[-14.72,-3.32,3.592958],[-15.076865,-2.649468,3.277253],[-15.417157,-1.965537,2.973104],[-15.652178,-1.213707,2.740047],[-15.781546,-0.418092,2.581536],[-15.782333,0.401838,2.553172],[-15.65349,1.206312,2.657219],[-15.417294,1.965653,2.861611],[-15.07667,2.650187,3.163777],[-14.72,3.32,3.481175],[-15.76,-2.9,4.03528],[-16.138022,-2.344705,3.656125],[-16.505618,-1.775535,3.288162],[-16.778525,-1.108268,3.020106],[-16.93711,-0.370153,2.871535],[-16.935049,0.395734,2.907914],[-16.776151,1.118228,3.1207],[-16.505662,1.774621,3.418262],[-16.138398,2.343575,3.787078],[-15.76,2.9,4.164247],[-10.699341,-5.038786,1.192299],[-10.903205,-3.934369,1.187234],[-11.079527,-2.820059,1.178851],[-11.185432,-1.694708,1.173404],[-11.235667,-0.567087,1.170436],[-11.23068,0.561315,1.169153],[-11.171377,1.688801,1.169503],[-11.059743,2.814871,1.172459],[-10.88187,3.929852,1.178826],[-10.678155,5.034438,1.183056],[-11.75239,-4.636579,1.660973],[-11.995737,-3.630609,1.602149],[-12.206945,-2.610565,1.540971],[-12.334334,-1.572705,1.49344],[-12.394943,-0.529649,1.458309],[-12.388979,0.515734,1.439043],[-12.317737,1.56004,1.434694],[-12.184185,2.601991,1.456633],[-11.972028,3.625041,1.512489],[-11.729285,4.631604,1.571483],[-12.809041,-4.256674,2.232307],[-13.088454,-3.352534,2.093735],[-13.33065,-2.426514,1.951618],[-13.478381,-1.471181,1.836802],[-13.550185,-0.504526,1.748913],[-13.545202,0.469819,1.705189],[-13.464875,1.443799,1.704301],[-13.313054,2.413931,1.76492],[-13.071495,3.348814,1.900037],[-12.79328,4.254178,2.040962],[-13.850128,-3.883373,2.818166],[-14.162278,-3.088868,2.580665],[-14.436299,-2.262712,2.33805],[-14.610896,-1.386566,2.145934],[-14.702429,-0.485782,2.00557],[-14.704392,0.434529,1.952708],[-14.616173,1.352401,1.989093],[-14.442702,2.254314,2.124944],[-14.16798,3.0914,2.365976],[-13.855471,3.886064,2.607555],[-14.882653,-3.511053,3.363518],[-15.222856,-2.833838,3.031705],[-15.530675,-2.114846,2.689518],[-15.741858,-1.310879,2.426814],[-15.863882,-0.458199,2.254103],[-15.875142,0.429015,2.227215],[-15.770837,1.29735,2.351373],[-15.563805,2.118036,2.595314],[-15.250275,2.839419,2.940949],[-14.906942,3.514923,3.274638],[-15.916883,-3.114353,3.823052],[-16.279325,-2.553063,3.427607],[-16.617472,-1.946176,3.016187],[-16.87016,-1.217284,2.711369],[-17.026104,-0.408872,2.54568],[-17.038898,0.439762,2.58717],[-16.905914,1.235279,2.829049],[-16.661111,1.953284,3.174305],[-16.315424,2.555759,3.588988],[-15.948298,3.116316,3.981624]],\"f\":[[1,11,10,0],[2,12,11,1],[3,13,12,2],[4,14,13,3],[5,15,14,4],[6,16,15,5],[7,17,16,6],[8,18,17,7],[9,19,18,8],[11,21,20,10],[12,22,21,11],[13,23,22,12],[14,24,23,13],[15,25,24,14],[16,26,25,15],[17,27,26,16],[18,28,27,17],[19,29,28,18],[21,31,30,20],[22,32,31,21],[23,33,32,22],[24,34,33,23],[25,35,34,24],[26,36,35,25],[27,37,36,26],[28,38,37,27],[29,39,38,28],[31,41,40,30],[32,42,41,31],[33,43,42,32],[34,44,43,33],[35,45,44,34],[36,46,45,35],[37,47,46,36],[38,48,47,37],[39,49,48,38],[41,51,50,40],[42,52,51,41],[43,53,52,42],[44,54,53,43],[45,55,54,44],[46,56,55,45],[47,57,56,46],[48,58,57,47],[49,59,58,48],[60,70,71,61],[61,71,72,62],[62,72,73,63],[63,73,74,64],[64,74,75,65],[65,75,76,66],[66,76,77,67],[67,77,78,68],[68,78,79,69],[70,80,81,71],[71,81,82,72],[72,82,83,73],[73,83,84,74],[74,84,85,75],[75,85,86,76],[76,86,87,77],[77,87,88,78],[78,88,89,79],[80,90,91,81],[81,91,92,82],[82,92,93,83],[83,93,94,84],[84,94,95,85],[85,95,96,86],[86,96,97,87],[87,97,98,88],[88,98,99,89],[90,100,101,91],[91,101,102,92],[92,102,103,93],[93,103,104,94],[94,104,105,95],[95,105,106,96],[96,106,107,97],[97,107,108,98],[98,108,109,99],[100,110,111,101],[101,111,112,102],[102,112,113,103],[103,113,114,104],[104,114,115,105],[105,115,116,106],[106,116,117,107],[107,117,118,108],[108,118,119,109],[0,10,70,60],[1,0,60,61],[2,1,61,62],[3,2,62,63],[4,3,63,64],[5,4,64,65],[6,5,65,66],[7,6,66,67],[8,7,67,68],[19,9,69,79],[9,8,68,69],[10,20,80,70],[29,19,79,89],[20,30,90,80],[39,29,89,99],[30,40,100,90],[49,39,99,109],[40,50,110,100],[50,51,111,110],[51,52,112,111],[52,53,113,112],[53,54,114,113],[54,55,115,114],[55,56,116,115],[56,57,117,116],[57,58,118,117],[58,59,119,118],[59,49,109,119]],\"c\":[]}},{\"id\":14,\"name\":\"Oculus rim\",\"layer\":3,\"hidden\":false,\"mesh\":{\"v\":[[5.473454,3.781515,4.416289],[5.320888,3.781515,4.542484],[5.127061,3.781515,4.605424],[4.923454,3.781515,4.621342],[4.719847,3.781515,4.605424],[4.52602,3.781515,4.542484],[4.373454,3.781515,4.416289],[4.52602,3.781515,4.290093],[4.719847,3.781515,4.227154],[4.923454,3.781515,4.211236],[5.127061,3.781515,4.227154],[5.320888,3.781515,4.290093],[4.755407,4.263591,4.245673],[4.613141,4.243574,4.381913],[4.42551,4.220028,4.457876],[4.224859,4.196267,4.487609],[4.021957,4.173122,4.485593],[3.82542,4.152014,4.436015],[3.665297,4.136884,4.320544],[3.807564,4.156901,4.184304],[3.995195,4.180446,4.108341],[4.195845,4.204208,4.078608],[4.398748,4.227353,4.080624],[4.595285,4.248461,4.130202],[3.983394,4.65832,4.139932],[3.849037,4.623482,4.281128],[3.667691,4.580797,4.363722],[3.471703,4.536771,4.400593],[3.272232,4.493261,4.405824],[3.077115,4.452613,4.363311],[2.915148,4.421859,4.253663],[3.049505,4.456697,4.112468],[3.230851,4.499381,4.029874],[3.426839,4.543407,3.993002],[3.62631,4.586918,3.987771],[3.821427,4.627566,4.030285],[3.178917,4.974225,4.061722],[3.049375,4.928092,4.204174],[2.873348,4.869411,4.288443],[2.682535,4.807734,4.327114],[2.487978,4.746033,4.33417],[2.297147,4.687261,4.293433],[2.137924,4.640944,4.185245],[2.267465,4.687077,4.042793],[2.443493,4.745757,3.958525],[2.634306,4.807435,3.919854],[2.828863,4.869136,3.912797],[3.019694,4.927908,3.953535],[2.349592,5.213214,3.98012],[2.225375,5.156593,4.123528],[2.055755,5.082827,4.209073],[1.871489,5.004394,4.249116],[1.683361,4.925363,4.257563],[1.498476,4.849228,4.218179],[1.343651,4.787859,4.111105],[1.467868,4.84448,3.967696],[1.637488,4.918246,3.882152],[1.821754,4.996678,3.842109],[2.009881,5.07571,3.833662],[2.194767,5.151844,3.873045],[1.501691,5.374455,3.903007],[1.384934,5.308098,4.048494],[1.223564,5.220471,4.136876],[1.047331,5.126709,4.180001],[0.866836,5.03186,4.191596],[0.688614,4.939935,4.155306],[0.538069,4.864962,4.050822],[0.654826,4.931319,3.905336],[0.816195,5.018946,3.816953],[0.992428,5.112709,3.773828],[1.172923,5.207558,3.762233],[1.351145,5.299482,3.798523],[0.642588,5.463673,3.839225],[0.534403,5.388495,3.98703],[0.382503,5.28816,4.078622],[0.215485,5.180274,4.125257],[0.043741,5.07081,4.140449],[-0.126848,4.964236,4.107713],[-0.272503,4.876549,4.006237],[-0.164318,4.951727,3.858433],[-0.012418,5.052062,3.766841],[0.1546,5.159948,3.720205],[0.326345,5.269412,3.705014],[0.496933,5.375986,3.737749],[-0.22146,5.480627,3.794906],[-0.32152,5.397328,3.944074],[-0.463569,5.28503,4.037568],[-0.620483,5.16373,4.086288],[-0.782277,5.040314,4.10362],[-0.943625,4.919651,4.073005],[-1.082379,4.819579,3.97333],[-0.982319,4.902878,3.824162],[-0.840269,5.015176,3.730668],[-0.683355,5.136476,3.681947],[-0.521561,5.259892,3.664616],[-0.360213,5.380555,3.695231],[-1.08472,5.424527,3.747905],[-1.174644,5.333949,3.899269],[-1.305028,5.210675,3.99588],[-1.45031,5.076954,4.048045],[-1.600868,4.940553,4.068928],[-1.752113,4.80668,4.041854],[-1.883867,4.69485,3.945226],[-1.793942,4.785429,3.793862],[-1.663559,4.908702,3.69725],[-1.518277,5.042423,3.645086],[-1.367719,5.178825,3.624203],[-1.216473,5.312698,3.651277],[-1.947659,5.297336,3.714673],[-2.019813,5.20107,3.871926],[-2.132709,5.068075,3.977267],[-2.262246,4.922857,4.039246],[-2.398723,4.774144,4.070351],[-2.539061,4.627326,4.053621],[-2.666236,4.503345,3.966117],[-2.594082,4.599611,3.808864],[-2.481186,4.732605,3.703522],[-2.351649,4.877823,3.641544],[-2.215172,5.026537,3.610439],[-2.074834,5.173354,3.627169],[-2.801672,5.092938,3.743494],[-2.849098,4.993544,3.908034],[-2.938437,4.852811,4.025265],[-3.047277,4.697525,4.101088],[-3.165626,4.537512,4.146899],[-3.292563,4.378091,4.145459],[-3.415374,4.241226,4.072062],[-3.367948,4.34062,3.907522],[-3.278609,4.481352,3.790291],[-3.169769,4.636639,3.714467],[-3.05142,4.796652,3.668657],[-2.924483,4.956073,3.670097],[-3.623309,4.810772,3.867624],[-3.646176,4.710371,4.036735],[-3.711009,4.564107,4.162963],[-3.797559,4.400816,4.249881],[-3.895806,4.231409,4.307828],[-4.006892,4.060958,4.319507],[-4.122496,3.912063,4.258947],[-4.09963,4.012464,4.089836],[-4.034796,4.158728,3.963608],[-3.948247,4.322019,3.87669],[-3.85,4.491426,3.818742],[-3.738914,4.661877,3.807063],[-4.401388,4.459592,4.06639],[-4.402835,4.358551,4.236655],[-4.44439,4.207502,4.366992],[-4.508514,4.03714,4.459589],[-4.585623,3.859364,4.524079],[-4.678517,3.678997,4.543283],[-4.782898,3.519173,4.490726],[-4.781451,3.620214,4.32046],[-4.739896,3.771262,4.190123],[-4.675772,3.941624,4.097527],[-4.598663,4.119401,4.033036],[-4.50577,4.299767,4.013832],[-5.131043,4.031033,4.308324],[-5.109101,3.93175,4.478216],[-5.124651,3.77821,4.611309],[-5.163371,3.602795,4.708467],[-5.216288,3.41842,4.778574],[-5.287973,3.229454,4.804711],[-5.37858,3.05914,4.760154],[-5.400522,3.158423,4.590262],[-5.384972,3.311963,4.457169],[-5.346252,3.487378,4.360011],[-5.293335,3.671753,4.289904],[-5.22165,3.860719,4.263767],[-5.7873,3.53117,4.615927],[-5.741577,3.436479,4.783692],[-5.730091,3.283479,4.917815],[-5.742046,3.105903,5.01798],[-5.769235,2.917636,5.092316],[-5.817986,2.722367,5.124309],[-5.893039,2.542926,5.087301],[-5.938762,2.637617,4.919537],[-5.950248,2.790617,4.785413],[-5.938293,2.968193,4.685248],[-5.911104,3.15646,4.610913],[-5.862353,3.351729,4.578919],[-6.362709,2.977045,4.992884],[-6.299703,2.881557,5.154483],[-6.264539,2.72545,5.280673],[-6.250735,2.543528,5.372452],[-6.251603,2.350232,5.438368],[-6.274452,2.149146,5.462298],[-6.327764,1.963477,5.418863],[-6.390769,2.058965,5.257264],[-6.425933,2.215073,5.131074],[-6.439737,2.396994,5.039295],[-6.438869,2.590291,4.973379],[-6.41602,2.791376,4.949449],[-6.860848,2.326828,5.349133],[-6.783782,2.223824,5.499642],[-6.724095,2.061266,5.607079],[-6.681097,1.874168,5.676754],[-6.650593,1.676708,5.719043],[-6.64031,1.47318,5.718192],[-6.6623,1.288029,5.651581],[-6.739366,1.391033,5.501073],[-6.799053,1.55359,5.393636],[-6.842051,1.740688,5.32396],[-6.872555,1.938148,5.281671],[-6.882838,2.141676,5.282522],[-7.243411,1.552654,5.595495],[-7.150027,1.445218,5.733113],[-7.062684,1.28262,5.819503],[-6.987066,1.098359,5.864661],[-6.921679,0.905565,5.880906],[-6.87479,0.70922,5.85297],[-6.862516,0.534122,5.761363],[-6.9559,0.641558,5.623745],[-7.043243,0.804156,5.537356],[-7.118861,0.988416,5.492197],[-7.184249,1.181211,5.475952],[-7.231138,1.377556,5.503888],[-7.492517,0.692142,5.743994],[-7.380577,0.584579,5.866881],[-7.262886,0.430782,5.930329],[-7.151897,0.260388,5.949208],[-7.048926,0.084388,5.937792],[-6.962934,-0.091569,5.881449],[-6.91455,-0.243565,5.764154],[-7.026491,-0.136002,5.641267],[-7.144182,0.017795,5.577819],[-7.25517,0.18819,5.55894],[-7.358142,0.364189,5.570356],[-7.444134,0.540146,5.626699],[-7.550926,-0.216014,5.728633],[-7.419645,-0.320201,5.834047],[-7.271812,-0.455102,5.872481],[-7.126287,-0.598118,5.863633],[-6.986958,-0.741963,5.82357],[-6.863622,-0.880144,5.738574],[-6.781457,-0.990908,5.59651],[-6.912739,-0.886721,5.491096],[-7.060572,-0.75182,5.452662],[-7.206097,-0.608804,5.46151],[-7.345425,-0.464958,5.501573],[-7.468762,-0.326777,5.586569],[-7.402982,-1.072478,5.50411],[-7.256286,-1.163553,5.600999],[-7.086394,-1.27273,5.628332],[-6.916423,-1.384053,5.607686],[-6.751838,-1.493242,5.555735],[-6.603245,-1.593983,5.459292],[-6.499252,-1.668141,5.308004],[-6.645948,-1.577067,5.211115],[-6.81584,-1.467889,5.183782],[-6.985812,-1.356567,5.204428],[-7.150396,-1.247378,5.256379],[-7.29899,-1.146637,5.352823],[-7.104748,-1.860326,5.20381],[-6.949949,-1.929257,5.306219],[-6.766126,-2.010486,5.339998],[-6.579646,-2.092545,5.325829],[-6.397364,-2.172531,5.280171],[-6.230139,-2.245563,5.189438],[-6.108618,-2.298056,5.0422],[-6.263418,-2.229125,4.939792],[-6.447241,-2.147896,4.906013],[-6.633721,-2.065837,4.920182],[-6.816003,-1.985851,4.96584],[-6.983228,-1.912819,5.056572],[-6.665166,-2.58325,4.923179],[-6.507125,-2.629212,5.033234],[-6.315048,-2.682023,5.076219],[-6.117767,-2.734621,5.071459],[-5.923331,-2.785395,5.035044],[-5.742508,-2.830991,4.952861],[-5.607029,-2.862487,4.811952],[-5.76507,-2.816525,4.701897],[-5.957147,-2.763714,4.658912],[-6.154429,-2.711116,4.663672],[-6.348864,-2.660342,4.700087],[-6.529688,-2.614746,4.78227],[-6.112426,-3.217579,4.650314],[-5.955246,-3.243151,4.767967],[-5.760216,-3.270637,4.820294],[-5.557747,-3.29693,4.825188],[-5.3568,-3.321587,4.798324],[-5.167792,-3.342605,4.725082],[-5.022685,-3.355211,4.590967],[-5.179866,-3.329638,4.473314],[-5.374895,-3.302153,4.420987],[-5.577365,-3.27586,4.416093],[-5.778312,-3.251203,4.442957],[-5.96732,-3.230185,4.516199],[-5.473353,-3.777736,4.406461],[-5.323092,-3.782142,4.535317],[-5.130437,-3.785149,4.601688],[-4.927155,-3.786972,4.621236],[-4.723297,-3.787948,4.608965],[-4.528371,-3.787605,4.549521],[-4.373555,-3.785295,4.426117],[-4.523816,-3.780889,4.297261],[-4.716471,-3.777882,4.23089],[-4.919754,-3.776059,4.211342],[-5.123611,-3.775083,4.223613],[-5.318537,-3.775426,4.283057],[-4.755039,-4.259999,4.23573],[-4.614754,-4.244593,4.374599],[-4.42819,-4.224117,4.454002],[-4.227913,-4.202141,4.4874],[-4.02491,-4.17987,4.48908],[-3.827565,-4.158225,4.443071],[-3.665665,-4.140476,4.330487],[-3.805951,-4.155882,4.191618],[-3.992515,-4.176358,4.112215],[-4.192792,-4.198334,4.078817],[-4.395795,-4.220605,4.077137],[-4.593139,-4.24225,4.123146],[-3.983019,-4.654732,4.129934],[-3.850272,-4.624694,4.273732],[-3.66981,-4.585172,4.359764],[-3.474151,-4.542954,4.400316],[-3.274629,-4.500292,4.409269],[-3.078893,-4.459011,4.370364],[-2.915524,-4.425447,4.263661],[-3.04827,-4.455485,4.119863],[-3.228732,-4.495007,4.033831],[-3.424391,-4.537225,3.99328],[-3.623913,-4.579887,3.984326],[-3.819649,-4.621168,4.023231],[-3.178801,-4.970533,4.051707],[-3.050444,-4.929367,4.19673],[-2.875032,-4.873955,4.284425],[-2.684408,-4.814142,4.326778],[-2.489748,-4.75331,4.337568],[-2.298383,-4.693873,4.300463],[-2.13804,-4.644636,4.195261],[-2.266396,-4.685802,4.050238],[-2.441808,-4.741214,3.962543],[-2.632433,-4.801027,3.92019],[-2.827092,-4.861859,3.9094],[-3.018457,-4.921296,3.946504],[-2.349769,-5.209435,3.97009],[-2.226296,-5.157909,4.116039],[-2.057009,-5.087494,4.204998],[-1.872776,-5.01097,4.248723],[-1.684484,-4.932827,4.260914],[-1.49914,-4.856006,4.225185],[-1.343474,-4.791637,4.121135],[-1.466947,-4.843163,3.975186],[-1.636234,-4.913579,3.886227],[-1.820466,-4.990102,3.842502],[-2.008759,-5.068246,3.830311],[-2.194103,-5.145067,3.866039],[-1.502045,-5.370641,3.892952],[-1.38563,-5.309456,4.040958],[-1.224355,-5.225225,4.132749],[-1.048046,-5.133394,4.179563],[-0.867364,-5.039438,4.194914],[-0.688798,-4.946806,4.162302],[-0.537714,-4.868777,4.060877],[-0.65413,-4.929961,3.912871],[-0.815405,-5.014192,3.82108],[-0.991714,-5.106024,3.774267],[-1.172395,-5.19998,3.758916],[-1.350961,-5.292612,3.791528],[-0.643078,-5.459842,3.829142],[-0.534849,-5.389877,3.979452],[-0.382821,-5.292961,4.074453],[-0.215634,-5.187017,4.124784],[-0.043696,-5.078447,4.143745],[0.127111,-4.971154,4.114708],[0.272993,-4.88038,4.016321],[0.164764,-4.950345,3.866011],[0.012736,-5.047261,3.77101],[-0.154451,-5.153205,3.720679],[-0.326389,-5.261775,3.701718],[-0.497196,-5.369069,3.730755],[0.220745,-5.476789,3.784797],[0.321264,-5.398711,3.93646],[0.463696,-5.289839,4.033362],[0.620907,-5.170483,4.085785],[0.782933,-5.047964,4.106898],[0.944403,-4.92658,4.08],[1.083094,-4.823417,3.983439],[0.982575,-4.901495,3.831776],[0.840143,-5.010367,3.734874],[0.682932,-5.129723,3.682451],[0.520906,-5.252242,3.661338],[0.359436,-5.373626,3.688236],[1.083874,-5.420696,3.737763],[1.174648,-5.335313,3.891619],[1.305637,-5.215451,3.991645],[1.451309,-5.08367,4.047523],[1.602103,-4.948165,4.072201],[1.75334,-4.813581,4.048861],[1.884713,-4.698682,3.955368],[1.793938,-4.784064,3.801512],[1.66295,-4.903927,3.701486],[1.517277,-5.035708,3.645608],[1.366483,-5.171213,3.62093],[1.215247,-5.305797,3.64427],[1.947106,-5.293463,3.704496],[2.020409,-5.202341,3.864262],[2.133997,-5.072742,3.973036],[2.263864,-4.929471,4.038743],[2.40042,-4.781678,4.073655],[2.540456,-4.634195,4.060666],[2.666789,-4.507217,3.976294],[2.593486,-4.598339,3.816528],[2.479898,-4.727939,3.707753],[2.350031,-4.871209,3.642047],[2.213475,-5.019003,3.607135],[2.073439,-5.166485,3.620124],[2.801738,-5.088929,3.733344],[2.850544,-4.994605,3.900445],[2.940557,-4.85726,4.021126],[3.049549,-4.703956,4.100675],[3.167698,-4.544928,4.150275],[3.293914,-4.384946,4.152539],[3.415309,-4.245234,4.082212],[3.366502,-4.339558,3.915111],[3.276489,-4.476904,3.79443],[3.167497,-4.630207,3.714881],[3.049349,-4.789235,3.665281],[2.923132,-4.949218,3.663017],[3.623917,-4.806589,3.857546],[3.648397,-4.711161,4.02929],[3.713905,-4.568272,4.158988],[3.800455,-4.407011,4.249616],[3.898252,-4.238672,4.311315],[4.008235,-4.067794,4.326627],[4.121889,-3.916246,4.269025],[4.097409,-4.011674,4.097281],[4.031901,-4.154563,3.967582],[3.945351,-4.315824,3.876954],[3.847554,-4.484163,3.815255],[3.737571,-4.655041,3.799943],[4.40227,-4.455287,4.05634],[4.405632,-4.359073,4.229353],[4.447953,-4.211353,4.363211],[4.512024,-4.043044,4.459522],[4.588534,-3.866402,4.527738],[4.680039,-3.685741,4.550504],[4.782016,-3.523477,4.500775],[4.778654,-3.619692,4.327763],[4.736333,-3.767411,4.193905],[4.672262,-3.935721,4.097593],[4.595753,-4.112362,4.029377],[4.504247,-4.293024,4.006611],[5.13222,-4.026561,4.298329],[5.112489,-3.931918,4.471115],[5.128891,-3.781649,4.607792],[5.167495,-3.608319,4.708665],[5.219656,-3.425171,4.782457],[5.28966,-3.236084,4.812056],[5.377403,-3.063612,4.770149],[5.397134,-3.158255,4.597363],[5.380732,-3.308524,4.460686],[5.342128,-3.481855,4.359813],[5.289967,-3.665003,4.286021],[5.219963,-3.854089,4.256422],[5.788777,-3.52648,4.606023],[5.745527,-3.436213,4.776853],[5.734957,-3.286423,4.914627],[5.746728,-3.110977,5.018498],[5.773007,-2.924052,5.096459],[5.8198,-2.728879,5.131785],[5.891562,-2.547616,5.097205],[5.934812,-2.637883,4.926375],[5.945382,-2.787673,4.788602],[5.933611,-2.96312,4.68473],[5.907332,-3.150044,4.606769],[5.860539,-3.345217,4.571444],[6.363944,-2.972606,4.982716],[6.303863,-2.881092,5.147693],[6.269894,-2.727916,5.277744],[6.256044,-2.547984,5.373358],[6.256043,-2.355985,5.442968],[6.276827,-2.155096,5.470203],[6.326528,-1.967916,5.429031],[6.386609,-2.05943,5.264055],[6.420579,-2.212606,5.134003],[6.434428,-2.392538,5.03839],[6.43443,-2.584537,4.96878],[6.413646,-2.785426,4.941545],[6.861298,-2.323472,5.338324],[6.787836,-2.223517,5.492643],[6.72985,-2.063199,5.604294],[6.687156,-1.877611,5.678074],[6.656016,-1.681126,5.724262],[6.643714,-1.477724,5.726815],[6.66185,-1.291385,5.66239],[6.735312,-1.39134,5.508071],[6.793298,-1.551658,5.39642],[6.835992,-1.737246,5.32264],[6.867132,-1.933731,5.276453],[6.879434,-2.137132,5.273899],[7.243167,-1.550764,5.584127],[7.153978,-1.445162,5.725886],[7.06878,-1.283884,5.816775],[6.993773,-1.100489,5.866266],[6.927956,-0.908228,5.886594],[6.879094,-0.711896,5.862172],[6.862761,-0.536012,5.772731],[6.95195,-0.641613,5.630972],[7.037148,-0.802892,5.540084],[7.112155,-0.986287,5.490592],[7.177972,-1.178547,5.470264],[7.226833,-1.374879,5.494686],[7.491768,-0.692204,5.732242],[7.384446,-0.584917,5.859416],[7.269219,-0.431245,5.927517],[7.159064,-0.260864,5.950877],[7.055814,-0.084805,5.943682],[6.967886,0.09132,5.890968],[6.9153,0.243626,5.775906],[7.022622,0.13634,5.648732],[7.137849,-0.017333,5.580631],[7.248003,-0.187713,5.557271],[7.351254,-0.363772,5.564466],[7.439181,-0.539897,5.61718],[7.550032,0.213317,5.716924],[7.423481,0.319141,5.826412],[7.278198,0.455437,5.869384],[7.13357,0.599563,5.864976],[6.994007,0.744295,5.829142],[6.86875,0.882983,5.747861],[6.782352,0.993605,5.608219],[6.908903,0.88778,5.498731],[7.054186,0.751485,5.455759],[7.198814,0.607358,5.460167],[7.338377,0.462626,5.496001],[7.463634,0.323939,5.577282],[7.402393,1.068069,5.49266],[7.260191,1.162202,5.593255],[7.092667,1.273849,5.624888],[6.92346,1.387036,5.608547],[6.758547,1.497625,5.560768],[6.608001,1.599005,5.468095],[6.499841,1.672551,5.319454],[6.642043,1.578418,5.218859],[6.809567,1.46677,5.187226],[6.978774,1.353584,5.203567],[7.143687,1.242994,5.251346],[7.294233,1.141615,5.344019],[7.104338,1.855507,5.192327],[6.953708,1.92833,5.298201],[6.772052,2.012532,5.336166],[6.586236,2.096698,5.326284],[6.403594,2.178145,5.284841],[6.234491,2.2516,5.198016],[6.109029,2.302875,5.053684],[6.259659,2.230052,4.94781],[6.441314,2.14585,4.909844],[6.62713,2.061684,4.919727],[6.809772,1.980237,4.961169],[6.978875,1.906782,5.047994],[6.664902,2.578211,4.911618],[6.510607,2.628755,5.024932],[6.320455,2.684929,5.072018],[6.123735,2.739794,5.071545],[5.928934,2.792032,5.039402],[5.746372,2.837816,4.961268],[5.607294,2.867526,4.823513],[5.761589,2.816982,4.710199],[5.95174,2.760808,4.663113],[6.14846,2.705943,4.663586],[6.343261,2.653705,4.695729],[6.525823,2.607922,4.773863],[6.112261,3.212429,4.638677],[5.958378,3.243099,4.759429],[5.765028,3.27423,4.815793],[5.56303,3.302892,4.824979],[5.361734,3.328994,4.802439],[5.171163,3.349996,4.733363],[5.022851,3.360361,4.602604],[5.176734,3.32969,4.481852],[5.370084,3.29856,4.425488],[5.572082,3.269897,4.416302],[5.773377,3.243796,4.438842],[5.963949,3.222793,4.507918]],\"f\":[[0,12,13,1],[1,13,14,2],[2,14,15,3],[3,15,16,4],[4,16,17,5],[5,17,18,6],[6,18,19,7],[7,19,20,8],[8,20,21,9],[9,21,22,10],[10,22,23,11],[11,23,12,0],[12,24,25,13],[13,25,26,14],[14,26,27,15],[15,27,28,16],[16,28,29,17],[17,29,30,18],[18,30,31,19],[19,31,32,20],[20,32,33,21],[21,33,34,22],[22,34,35,23],[23,35,24,12],[24,36,37,25],[25,37,38,26],[26,38,39,27],[27,39,40,28],[28,40,41,29],[29,41,42,30],[30,42,43,31],[31,43,44,32],[32,44,45,33],[33,45,46,34],[34,46,47,35],[35,47,36,24],[36,48,49,37],[37,49,50,38],[38,50,51,39],[39,51,52,40],[40,52,53,41],[41,53,54,42],[42,54,55,43],[43,55,56,44],[44,56,57,45],[45,57,58,46],[46,58,59,47],[47,59,48,36],[48,60,61,49],[49,61,62,50],[50,62,63,51],[51,63,64,52],[52,64,65,53],[53,65,66,54],[54,66,67,55],[55,67,68,56],[56,68,69,57],[57,69,70,58],[58,70,71,59],[59,71,60,48],[60,72,73,61],[61,73,74,62],[62,74,75,63],[63,75,76,64],[64,76,77,65],[65,77,78,66],[66,78,79,67],[67,79,80,68],[68,80,81,69],[69,81,82,70],[70,82,83,71],[71,83,72,60],[72,84,85,73],[73,85,86,74],[74,86,87,75],[75,87,88,76],[76,88,89,77],[77,89,90,78],[78,90,91,79],[79,91,92,80],[80,92,93,81],[81,93,94,82],[82,94,95,83],[83,95,84,72],[84,96,97,85],[85,97,98,86],[86,98,99,87],[87,99,100,88],[88,100,101,89],[89,101,102,90],[90,102,103,91],[91,103,104,92],[92,104,105,93],[93,105,106,94],[94,106,107,95],[95,107,96,84],[96,108,109,97],[97,109,110,98],[98,110,111,99],[99,111,112,100],[100,112,113,101],[101,113,114,102],[102,114,115,103],[103,115,116,104],[104,116,117,105],[105,117,118,106],[106,118,119,107],[107,119,108,96],[108,120,121,109],[109,121,122,110],[110,122,123,111],[111,123,124,112],[112,124,125,113],[113,125,126,114],[114,126,127,115],[115,127,128,116],[116,128,129,117],[117,129,130,118],[118,130,131,119],[119,131,120,108],[120,132,133,121],[121,133,134,122],[122,134,135,123],[123,135,136,124],[124,136,137,125],[125,137,138,126],[126,138,139,127],[127,139,140,128],[128,140,141,129],[129,141,142,130],[130,142,143,131],[131,143,132,120],[132,144,145,133],[133,145,146,134],[134,146,147,135],[135,147,148,136],[136,148,149,137],[137,149,150,138],[138,150,151,139],[139,151,152,140],[140,152,153,141],[141,153,154,142],[142,154,155,143],[143,155,144,132],[144,156,157,145],[145,157,158,146],[146,158,159,147],[147,159,160,148],[148,160,161,149],[149,161,162,150],[150,162,163,151],[151,163,164,152],[152,164,165,153],[153,165,166,154],[154,166,167,155],[155,167,156,144],[156,168,169,157],[157,169,170,158],[158,170,171,159],[159,171,172,160],[160,172,173,161],[161,173,174,162],[162,174,175,163],[163,175,176,164],[164,176,177,165],[165,177,178,166],[166,178,179,167],[167,179,168,156],[168,180,181,169],[169,181,182,170],[170,182,183,171],[171,183,184,172],[172,184,185,173],[173,185,186,174],[174,186,187,175],[175,187,188,176],[176,188,189,177],[177,189,190,178],[178,190,191,179],[179,191,180,168],[180,192,193,181],[181,193,194,182],[182,194,195,183],[183,195,196,184],[184,196,197,185],[185,197,198,186],[186,198,199,187],[187,199,200,188],[188,200,201,189],[189,201,202,190],[190,202,203,191],[191,203,192,180],[192,204,205,193],[193,205,206,194],[194,206,207,195],[195,207,208,196],[196,208,209,197],[197,209,210,198],[198,210,211,199],[199,211,212,200],[200,212,213,201],[201,213,214,202],[202,214,215,203],[203,215,204,192],[204,216,217,205],[205,217,218,206],[206,218,219,207],[207,219,220,208],[208,220,221,209],[209,221,222,210],[210,222,223,211],[211,223,224,212],[212,224,225,213],[213,225,226,214],[214,226,227,215],[215,227,216,204],[216,228,229,217],[217,229,230,218],[218,230,231,219],[219,231,232,220],[220,232,233,221],[221,233,234,222],[222,234,235,223],[223,235,236,224],[224,236,237,225],[225,237,238,226],[226,238,239,227],[227,239,228,216],[228,240,241,229],[229,241,242,230],[230,242,243,231],[231,243,244,232],[232,244,245,233],[233,245,246,234],[234,246,247,235],[235,247,248,236],[236,248,249,237],[237,249,250,238],[238,250,251,239],[239,251,240,228],[240,252,253,241],[241,253,254,242],[242,254,255,243],[243,255,256,244],[244,256,257,245],[245,257,258,246],[246,258,259,247],[247,259,260,248],[248,260,261,249],[249,261,262,250],[250,262,263,251],[251,263,252,240],[252,264,265,253],[253,265,266,254],[254,266,267,255],[255,267,268,256],[256,268,269,257],[257,269,270,258],[258,270,271,259],[259,271,272,260],[260,272,273,261],[261,273,274,262],[262,274,275,263],[263,275,264,252],[264,276,277,265],[265,277,278,266],[266,278,279,267],[267,279,280,268],[268,280,281,269],[269,281,282,270],[270,282,283,271],[271,283,284,272],[272,284,285,273],[273,285,286,274],[274,286,287,275],[275,287,276,264],[276,288,289,277],[277,289,290,278],[278,290,291,279],[279,291,292,280],[280,292,293,281],[281,293,294,282],[282,294,295,283],[283,295,296,284],[284,296,297,285],[285,297,298,286],[286,298,299,287],[287,299,288,276],[288,300,301,289],[289,301,302,290],[290,302,303,291],[291,303,304,292],[292,304,305,293],[293,305,306,294],[294,306,307,295],[295,307,308,296],[296,308,309,297],[297,309,310,298],[298,310,311,299],[299,311,300,288],[300,312,313,301],[301,313,314,302],[302,314,315,303],[303,315,316,304],[304,316,317,305],[305,317,318,306],[306,318,319,307],[307,319,320,308],[308,320,321,309],[309,321,322,310],[310,322,323,311],[311,323,312,300],[312,324,325,313],[313,325,326,314],[314,326,327,315],[315,327,328,316],[316,328,329,317],[317,329,330,318],[318,330,331,319],[319,331,332,320],[320,332,333,321],[321,333,334,322],[322,334,335,323],[323,335,324,312],[324,336,337,325],[325,337,338,326],[326,338,339,327],[327,339,340,328],[328,340,341,329],[329,341,342,330],[330,342,343,331],[331,343,344,332],[332,344,345,333],[333,345,346,334],[334,346,347,335],[335,347,336,324],[336,348,349,337],[337,349,350,338],[338,350,351,339],[339,351,352,340],[340,352,353,341],[341,353,354,342],[342,354,355,343],[343,355,356,344],[344,356,357,345],[345,357,358,346],[346,358,359,347],[347,359,348,336],[348,360,361,349],[349,361,362,350],[350,362,363,351],[351,363,364,352],[352,364,365,353],[353,365,366,354],[354,366,367,355],[355,367,368,356],[356,368,369,357],[357,369,370,358],[358,370,371,359],[359,371,360,348],[360,372,373,361],[361,373,374,362],[362,374,375,363],[363,375,376,364],[364,376,377,365],[365,377,378,366],[366,378,379,367],[367,379,380,368],[368,380,381,369],[369,381,382,370],[370,382,383,371],[371,383,372,360],[372,384,385,373],[373,385,386,374],[374,386,387,375],[375,387,388,376],[376,388,389,377],[377,389,390,378],[378,390,391,379],[379,391,392,380],[380,392,393,381],[381,393,394,382],[382,394,395,383],[383,395,384,372],[384,396,397,385],[385,397,398,386],[386,398,399,387],[387,399,400,388],[388,400,401,389],[389,401,402,390],[390,402,403,391],[391,403,404,392],[392,404,405,393],[393,405,406,394],[394,406,407,395],[395,407,396,384],[396,408,409,397],[397,409,410,398],[398,410,411,399],[399,411,412,400],[400,412,413,401],[401,413,414,402],[402,414,415,403],[403,415,416,404],[404,416,417,405],[405,417,418,406],[406,418,419,407],[407,419,408,396],[408,420,421,409],[409,421,422,410],[410,422,423,411],[411,423,424,412],[412,424,425,413],[413,425,426,414],[414,426,427,415],[415,427,428,416],[416,428,429,417],[417,429,430,418],[418,430,431,419],[419,431,420,408],[420,432,433,421],[421,433,434,422],[422,434,435,423],[423,435,436,424],[424,436,437,425],[425,437,438,426],[426,438,439,427],[427,439,440,428],[428,440,441,429],[429,441,442,430],[430,442,443,431],[431,443,432,420],[432,444,445,433],[433,445,446,434],[434,446,447,435],[435,447,448,436],[436,448,449,437],[437,449,450,438],[438,450,451,439],[439,451,452,440],[440,452,453,441],[441,453,454,442],[442,454,455,443],[443,455,444,432],[444,456,457,445],[445,457,458,446],[446,458,459,447],[447,459,460,448],[448,460,461,449],[449,461,462,450],[450,462,463,451],[451,463,464,452],[452,464,465,453],[453,465,466,454],[454,466,467,455],[455,467,456,444],[456,468,469,457],[457,469,470,458],[458,470,471,459],[459,471,472,460],[460,472,473,461],[461,473,474,462],[462,474,475,463],[463,475,476,464],[464,476,477,465],[465,477,478,466],[466,478,479,467],[467,479,468,456],[468,480,481,469],[469,481,482,470],[470,482,483,471],[471,483,484,472],[472,484,485,473],[473,485,486,474],[474,486,487,475],[475,487,488,476],[476,488,489,477],[477,489,490,478],[478,490,491,479],[479,491,480,468],[480,492,493,481],[481,493,494,482],[482,494,495,483],[483,495,496,484],[484,496,497,485],[485,497,498,486],[486,498,499,487],[487,499,500,488],[488,500,501,489],[489,501,502,490],[490,502,503,491],[491,503,492,480],[492,504,505,493],[493,505,506,494],[494,506,507,495],[495,507,508,496],[496,508,509,497],[497,509,510,498],[498,510,511,499],[499,511,512,500],[500,512,513,501],[501,513,514,502],[502,514,515,503],[503,515,504,492],[504,516,517,505],[505,517,518,506],[506,518,519,507],[507,519,520,508],[508,520,521,509],[509,521,522,510],[510,522,523,511],[511,523,524,512],[512,524,525,513],[513,525,526,514],[514,526,527,515],[515,527,516,504],[516,528,529,517],[517,529,530,518],[518,530,531,519],[519,531,532,520],[520,532,533,521],[521,533,534,522],[522,534,535,523],[523,535,536,524],[524,536,537,525],[525,537,538,526],[526,538,539,527],[527,539,528,516],[528,540,541,529],[529,541,542,530],[530,542,543,531],[531,543,544,532],[532,544,545,533],[533,545,546,534],[534,546,547,535],[535,547,548,536],[536,548,549,537],[537,549,550,538],[538,550,551,539],[539,551,540,528],[540,552,553,541],[541,553,554,542],[542,554,555,543],[543,555,556,544],[544,556,557,545],[545,557,558,546],[546,558,559,547],[547,559,560,548],[548,560,561,549],[549,561,562,550],[550,562,563,551],[551,563,552,540],[552,564,565,553],[553,565,566,554],[554,566,567,555],[555,567,568,556],[556,568,569,557],[557,569,570,558],[558,570,571,559],[559,571,572,560],[560,572,573,561],[561,573,574,562],[562,574,575,563],[563,575,564,552],[564,0,1,565],[565,1,2,566],[566,2,3,567],[567,3,4,568],[568,4,5,569],[569,5,6,570],[570,6,7,571],[571,7,8,572],[572,8,9,573],[573,9,10,574],[574,10,11,575],[575,11,0,564]],\"c\":[]}},{\"id\":15,\"name\":\"Podium\",\"layer\":4,\"hidden\":false,\"mesh\":{\"v\":[[11.4,0,0.04],[13.69392,0.412407,0.7],[15.376243,0.971802,0.295],[16.524974,1.64221,0],[11.180952,1.593888,0.04],[13.367783,2.422783,0.599362],[14.407297,3.221128,0.249713],[15.313576,4.131375,0],[10.532227,3.126524,0.04],[12.07995,4.198672,0.371553],[12.857024,5.183013,0.147199],[13.92432,6.459906,0],[9.478754,4.539009,0.04],[10.324098,5.653095,0.159908],[11.214107,6.990207,0.051958],[12.417754,8.779757,0],[8.061017,5.777062,0.04],[8.555467,6.974786,0.04375],[9.511606,8.805403,-0.000312],[10.446031,10.970144,0],[6.333501,6.793107,0.04],[6.774234,8.332194,0.006353],[7.422937,10.484932,-0.017141],[7.756563,12.61461,0],[4.362591,7.548096,0.04],[4.677975,9.563352,0.000322],[4.761958,11.611317,-0.019855],[4.542425,13.386374,0],[2.22403,8.013016,0.04],[2.148828,10.257759,0.000001],[1.763935,11.897669,-0.019999],[1.243319,13.395106,0],[0,8.17,0.04],[-0.540823,10.168806,0],[-1.169177,11.496675,-0.02],[-1.911326,13.06402,0],[-2.22403,8.013016,0.04],[-3.034724,9.481503,0.000001],[-3.898321,10.836071,-0.019999],[-5.027238,12.657313,0],[-4.362591,7.548096,0.04],[-5.287445,8.614142,0.000322],[-6.588746,10.157357,-0.019855],[-8.196326,12.000438,0],[-6.333501,6.793107,0.04],[-7.521531,7.778307,0.006353],[-9.315045,9.287084,-0.017141],[-11.150985,10.712822,0],[-8.061017,5.777062,0.04],[-9.793488,6.802416,0.04375],[-11.757078,7.892667,-0.000313],[-13.404788,8.670199,0],[-9.478754,4.539009,0.04],[-11.736232,5.403094,0.159908],[-13.418058,5.903636,0.051958],[-14.742208,6.157269,0],[-10.532227,3.126524,0.04],[-12.849843,3.559251,0.371553],[-14.137584,3.603288,0.147199],[-15.45077,3.561271,0],[-11.180952,1.593888,0.04],[-13.028173,1.545417,0.599362],[-14.272134,1.315011,0.249713],[-15.972403,1.007017,0],[-11.4,0,0.04],[-12.684963,-0.382021,0.7],[-14.288576,-0.90306,0.295],[-16.356848,-1.625502,0],[-11.180952,-1.593888,0.04],[-12.298277,-2.228945,0.599362],[-14.223545,-3.180046,0.249713],[-16.162924,-4.360517,0],[-10.532227,-3.126524,0.04],[-11.886954,-4.131592,0.371553],[-13.639574,-5.49848,0.147199],[-14.937233,-6.929826,0],[-9.478754,-4.539009,0.04],[-11.022616,-6.035578,0.159908],[-12.129997,-7.561119,0.051958],[-12.719719,-8.993256,0],[-8.061017,-5.777062,0.04],[-9.350714,-7.623106,0.04375],[-9.782904,-9.056558,-0.000312],[-10.001343,-10.503144,0],[-6.333501,-6.793107,0.04],[-7.00329,-8.613929,0.006353],[-7.080501,-10.001239,-0.017141],[-7.214931,-11.733745,0],[-4.362591,-7.548096,0.04],[-4.441429,-9.079772,0.000322],[-4.39305,-10.711792,-0.019855],[-4.377843,-12.901354,0],[-2.22403,-8.013016,0.04],[-1.962003,-9.365922,0.000001],[-1.69082,-11.404513,-0.019999],[-1.282922,-13.821774,0],[0,-8.17,0.04],[0.514895,-9.681303,0],[1.209084,-11.889091,-0.02],[2.053543,-14.036082,0],[2.22403,-8.013016,0.04],[3.146973,-9.832207,0.000001],[4.221562,-11.734576,-0.019999],[5.276372,-13.284569,0],[4.362591,-7.548096,0.04],[5.782673,-9.420953,0.000322],[6.960716,-10.730794,-0.019855],[8.050064,-11.786292,0],[6.333501,-6.793107,0.04],[8.011589,-8.285095,0.006353],[9.143297,-9.115851,-0.017141],[10.413844,-10.004646,0],[8.061017,-5.777062,0.04],[9.605705,-6.671985,0.04375],[10.900801,-7.317838,-0.000313],[12.649756,-8.181845,0],[9.478754,-4.539009,0.04],[10.783533,-4.964493,0.159908],[12.568629,-5.529907,0.051958],[14.800791,-6.181737,0],[10.532227,-3.126524,0.04],[11.925073,-3.303101,0.371553],[14.179256,-3.613909,0.147199],[16.445362,-3.790516,0],[11.180952,-1.593888,0.04],[13.049807,-1.547984,0.599362],[15.286659,-1.408488,0.249713],[17.051112,-1.075027,0],[11.44886,-0.002328,-0.133226],[13.701027,0.410438,0.520151],[15.340778,0.966856,0.118598],[16.491881,1.633604,-0.176722],[11.223004,1.599681,-0.134923],[13.378071,2.415006,0.419825],[14.378931,3.200409,0.073174],[15.288374,4.114631,-0.177439],[10.563537,3.136496,-0.136975],[12.090578,4.191275,0.192019],[12.845124,5.164625,-0.031464],[13.913704,6.448212,-0.179306],[9.496367,4.546531,-0.138978],[10.33086,5.648161,-0.019898],[11.212005,6.981187,-0.127803],[12.41549,8.774866,-0.179919],[8.065921,5.777846,-0.139931],[8.557529,6.971505,-0.136208],[9.512025,8.802379,-0.180287],[10.446521,10.969242,-0.179997],[6.332899,6.790239,-0.139976],[6.773852,8.329601,-0.173627],[7.423249,10.484365,-0.19714],[7.757357,12.615659,-0.179995],[4.361519,7.544734,-0.139965],[4.677238,9.560786,-0.179658],[4.761935,11.611385,-0.199855],[4.54281,13.388309,-0.179989],[2.223606,8.009655,-0.139968],[2.148565,10.254971,-0.179977],[1.763853,11.89778,-0.199999],[1.243242,13.397333,-0.179986],[0.000292,8.16638,-0.139963],[-0.540482,10.165775,-0.179974],[-1.169173,11.49678,-0.2],[-1.911639,13.066096,-0.179988],[-2.223024,8.008783,-0.139947],[-3.033924,9.478339,-0.179969],[-3.89828,10.836202,-0.199999],[-5.027608,12.659104,-0.179991],[-4.361108,7.543344,-0.139931],[-5.286543,8.610984,-0.179648],[-6.588814,10.157338,-0.199855],[-8.196827,12.001966,-0.179993],[-6.332883,6.789278,-0.139958],[-7.521115,7.774795,-0.173612],[-9.315283,9.286,-0.197138],[-11.151677,10.713657,-0.179997],[-8.064304,5.775442,-0.139963],[-9.794246,6.797375,-0.136178],[-11.756276,7.888122,-0.180253],[-13.40441,8.668868,-0.179995],[-9.490648,4.538812,-0.139606],[-11.738503,5.395679,-0.019925],[-13.410442,5.893265,-0.127581],[-14.735342,6.152147,-0.179796],[-10.559311,3.125428,-0.137947],[-12.853792,3.550606,0.191804],[-14.11467,3.590749,-0.030896],[-15.431878,3.554105,-0.178862],[-11.23051,1.589403,-0.132985],[-13.034507,1.538589,0.419604],[-14.238732,1.308138,0.072973],[-15.946727,1.001721,-0.178081],[-11.47078,-0.007977,-0.125307],[-12.694146,-0.383074,0.520238],[-14.257632,-0.901386,0.117688],[-16.332117,-1.62581,-0.178293],[-11.248396,-1.601547,-0.126711],[-12.309215,-2.222873,0.419798],[-14.202202,-3.170387,0.071244],[-16.144147,-4.354545,-0.178918],[-10.57116,-3.131041,-0.135681],[-11.896933,-4.123252,0.192023],[-13.629283,-5.485524,-0.032039],[-14.927013,-6.920752,-0.17948],[-9.493895,-4.540681,-0.139354],[-11.028903,-6.029642,-0.019885],[-12.127558,-7.551502,-0.127768],[-12.716911,-8.98704,-0.179871],[-8.064958,-5.776375,-0.139956],[-9.352972,-7.619508,-0.1362],[-9.783276,-9.052661,-0.18027],[-10.001786,-10.50205,-0.179996],[-6.333541,-6.79037,-0.139979],[-7.003304,-8.610852,-0.17362],[-7.080928,-10.00047,-0.197139],[-7.215701,-11.735064,-0.179994],[-4.361804,-7.543766,-0.139946],[-4.440892,-9.076554,-0.179648],[-4.39323,-10.711786,-0.199855],[-4.378388,-12.902989,-0.179992],[-2.223368,-8.007922,-0.139927],[-1.961557,-9.362789,-0.179971],[-1.690865,-11.404623,-0.199999],[-1.283234,-13.823387,-0.179992],[0.000229,-8.165301,-0.139939],[0.515062,-9.678393,-0.179976],[1.209158,-11.889198,-0.2],[2.053571,-14.037796,-0.179992],[2.223683,-8.009154,-0.139958],[3.146691,-9.829463,-0.179977],[4.221727,-11.734629,-0.199999],[5.276923,-13.286465,-0.179989],[4.361743,-7.544885,-0.139969],[5.781858,-9.418256,-0.179656],[6.960899,-10.730674,-0.199855],[8.0512,-11.788167,-0.179987],[6.332968,-6.790404,-0.139979],[8.0106,-8.282021,-0.173618],[9.143217,-9.114751,-0.197138],[10.415001,-10.00558,-0.179994],[8.064386,-5.775597,-0.139963],[9.605868,-6.667009,-0.136181],[10.899439,-7.313232,-0.180248],[12.649646,-8.180053,-0.179991],[9.495745,-4.542436,-0.139163],[10.786222,-4.955266,-0.019836],[12.563431,-5.518777,-0.127622],[14.797041,-6.17553,-0.179854],[10.570416,-3.137253,-0.135575],[11.929392,-3.291275,0.191994],[14.165538,-3.597385,-0.031515],[16.433523,-3.781169,-0.179367],[11.23034,-1.60391,-0.132802],[13.054756,-1.540736,0.419577],[15.260128,-1.396028,0.072116],[17.026607,-1.069977,-0.178253]],\"f\":[[0,1,5,4],[1,2,6,5],[2,3,7,6],[4,5,9,8],[5,6,10,9],[6,7,11,10],[8,9,13,12],[9,10,14,13],[10,11,15,14],[12,13,17,16],[13,14,18,17],[14,15,19,18],[16,17,21,20],[17,18,22,21],[18,19,23,22],[20,21,25,24],[21,22,26,25],[22,23,27,26],[24,25,29,28],[25,26,30,29],[26,27,31,30],[28,29,33,32],[29,30,34,33],[30,31,35,34],[32,33,37,36],[33,34,38,37],[34,35,39,38],[36,37,41,40],[37,38,42,41],[38,39,43,42],[40,41,45,44],[41,42,46,45],[42,43,47,46],[44,45,49,48],[45,46,50,49],[46,47,51,50],[48,49,53,52],[49,50,54,53],[50,51,55,54],[52,53,57,56],[53,54,58,57],[54,55,59,58],[56,57,61,60],[57,58,62,61],[58,59,63,62],[60,61,65,64],[61,62,66,65],[62,63,67,66],[64,65,69,68],[65,66,70,69],[66,67,71,70],[68,69,73,72],[69,70,74,73],[70,71,75,74],[72,73,77,76],[73,74,78,77],[74,75,79,78],[76,77,81,80],[77,78,82,81],[78,79,83,82],[80,81,85,84],[81,82,86,85],[82,83,87,86],[84,85,89,88],[85,86,90,89],[86,87,91,90],[88,89,93,92],[89,90,94,93],[90,91,95,94],[92,93,97,96],[93,94,98,97],[94,95,99,98],[96,97,101,100],[97,98,102,101],[98,99,103,102],[100,101,105,104],[101,102,106,105],[102,103,107,106],[104,105,109,108],[105,106,110,109],[106,107,111,110],[108,109,113,112],[109,110,114,113],[110,111,115,114],[112,113,117,116],[113,114,118,117],[114,115,119,118],[116,117,121,120],[117,118,122,121],[118,119,123,122],[120,121,125,124],[121,122,126,125],[122,123,127,126],[124,125,1,0],[125,126,2,1],[126,127,3,2],[132,133,129,128],[133,134,130,129],[134,135,131,130],[136,137,133,132],[137,138,134,133],[138,139,135,134],[140,141,137,136],[141,142,138,137],[142,143,139,138],[144,145,141,140],[145,146,142,141],[146,147,143,142],[148,149,145,144],[149,150,146,145],[150,151,147,146],[152,153,149,148],[153,154,150,149],[154,155,151,150],[156,157,153,152],[157,158,154,153],[158,159,155,154],[160,161,157,156],[161,162,158,157],[162,163,159,158],[164,165,161,160],[165,166,162,161],[166,167,163,162],[168,169,165,164],[169,170,166,165],[170,171,167,166],[172,173,169,168],[173,174,170,169],[174,175,171,170],[176,177,173,172],[177,178,174,173],[178,179,175,174],[180,181,177,176],[181,182,178,177],[182,183,179,178],[184,185,181,180],[185,186,182,181],[186,187,183,182],[188,189,185,184],[189,190,186,185],[190,191,187,186],[192,193,189,188],[193,194,190,189],[194,195,191,190],[196,197,193,192],[197,198,194,193],[198,199,195,194],[200,201,197,196],[201,202,198,197],[202,203,199,198],[204,205,201,200],[205,206,202,201],[206,207,203,202],[208,209,205,204],[209,210,206,205],[210,211,207,206],[212,213,209,208],[213,214,210,209],[214,215,211,210],[216,217,213,212],[217,218,214,213],[218,219,215,214],[220,221,217,216],[221,222,218,217],[222,223,219,218],[224,225,221,220],[225,226,222,221],[226,227,223,222],[228,229,225,224],[229,230,226,225],[230,231,227,226],[232,233,229,228],[233,234,230,229],[234,235,231,230],[236,237,233,232],[237,238,234,233],[238,239,235,234],[240,241,237,236],[241,242,238,237],[242,243,239,238],[244,245,241,240],[245,246,242,241],[246,247,243,242],[248,249,245,244],[249,250,246,245],[250,251,247,246],[252,253,249,248],[253,254,250,249],[254,255,251,250],[128,129,253,252],[129,130,254,253],[130,131,255,254],[132,128,0,4],[131,135,7,3],[136,132,4,8],[135,139,11,7],[140,136,8,12],[139,143,15,11],[144,140,12,16],[143,147,19,15],[148,144,16,20],[147,151,23,19],[152,148,20,24],[151,155,27,23],[156,152,24,28],[155,159,31,27],[160,156,28,32],[159,163,35,31],[164,160,32,36],[163,167,39,35],[168,164,36,40],[167,171,43,39],[172,168,40,44],[171,175,47,43],[176,172,44,48],[175,179,51,47],[180,176,48,52],[179,183,55,51],[184,180,52,56],[183,187,59,55],[188,184,56,60],[187,191,63,59],[192,188,60,64],[191,195,67,63],[196,192,64,68],[195,199,71,67],[200,196,68,72],[199,203,75,71],[204,200,72,76],[203,207,79,75],[208,204,76,80],[207,211,83,79],[212,208,80,84],[211,215,87,83],[216,212,84,88],[215,219,91,87],[220,216,88,92],[219,223,95,91],[224,220,92,96],[223,227,99,95],[228,224,96,100],[227,231,103,99],[232,228,100,104],[231,235,107,103],[236,232,104,108],[235,239,111,107],[240,236,108,112],[239,243,115,111],[244,240,112,116],[243,247,119,115],[248,244,116,120],[247,251,123,119],[252,248,120,124],[251,255,127,123],[128,252,124,0],[255,131,3,127]],\"c\":[]}}],\"mode\":\"object\",\"sel\":{\"objs\":[],\"comps\":[]},\"app\":\"subdi\",\"version\":3}";
function openStadium(){openProject(STADIUM_DOC);const vp=activeVp();vp.yaw=58;vp.pitch=-16;zoomBox(vp,selBBox(false));toast('Opened example: organic stadium · Ctrl+Z returns to your previous model');}
/* ================= Init ================= */
function refreshAll(){sanitizeSel();refreshToolbar();buildRibbon();refreshLayers();refreshProps();DOC.objects.forEach(o=>o.dirty=true);layoutLabels();requestRender();}
function starter(){newDoc();const b=primBox(2,2);addObject(b,'Box 1',1);const t=primTorus(1.4,.45,12,6);t.v.forEach(p=>{p[0]+=4.2;});addObject(t,'Torus 1',2);
  const c=primCylinder(.8,2.2,8,2);c.v.forEach(p=>{p[0]-=3.6;});addObject(c,'Cylinder 1',3);setPrimCount({Box:1,Torus:1,Cylinder:1});}
export function init(){
  let loaded=false;try{const s=localStorage.getItem('subdi-doc')||localStorage.getItem('glasswork-subd-doc');if(s){restore(s,false);S.mode='object';loaded=true;}}catch(e){loaded=false;}
  if(!loaded||!DOC)starter();
  try{if(localStorage.getItem('subdi-cmd')==='1')setCmdCollapsed(true);['layers','props'].forEach(id=>{if(localStorage.getItem('subdi-'+id)==='1')$('#'+id).classList.add('min');});}catch(e){}
  fillCommandList();buildGrids();buildToolbar();buildRibbon();refreshLayers();refreshProps();layout();
  VPS.forEach(v=>{if(!v.rect){v.rect={x:0,y:0,w:800,h:600};updateCam(v);zoomBox(v,selBBox(false));v.rect=null;}else zoomBox(v,selBBox(false));});
  window.addEventListener('resize',()=>{layout();layoutChrome();});
  try{if(location.hash==='#stadium'||!localStorage.getItem('subdi-stadium-shown')){localStorage.setItem('subdi-stadium-shown','1');setTimeout(openStadium,50);}}catch(e){if(location.hash==='#stadium')setTimeout(openStadium,50);}
  msg('Right-drag to orbit · Shift+right-drag to pan · wheel to zoom · Ctrl+Shift+click picks any point, edge or face');
  requestRender();
}
