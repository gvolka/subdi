import { eparse } from '../math/vec.js';

/* ================= Catmull-Clark (with creases) ================= */
export function ccSubdivide(P,F,sharp,forig){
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
export function meshFlat(m){const P=new Float64Array(m.v.length*3);m.v.forEach((p,i)=>{P[i*3]=p[0];P[i*3+1]=p[1];P[i*3+2]=p[2];});
  const nv=m.v.length,sharp=new Set();for(const k of m.creases){const [a,b]=eparse(k);sharp.add(a<b?a*nv+b:b*nv+a);}return {P,sharp};}
export function subdivideLevels(m,level){
  let {P,sharp}=meshFlat(m),F=m.f,forig=null;
  for(let l=0;l<level;l++){const r=ccSubdivide(P,F,sharp,forig);P=r.P;F=r.F;sharp=r.sharp;forig=r.forig;}
  if(!forig)forig=F.map((_,i)=>i);
  return {P,F,sharp,forig};
}
export function buildDisplay(m,level){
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
