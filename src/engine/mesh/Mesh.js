import { ekey, eparse, newell, vadd, vmul, vnorm } from '../math/vec.js';

/* ================= Mesh (control cage) ================= */
export class Mesh{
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
export function compact(m){
  const used=new Uint8Array(m.v.length);m.f.forEach(f=>f.forEach(i=>used[i]=1));
  const map=new Int32Array(m.v.length).fill(-1);const nv=[];
  for(let i=0;i<m.v.length;i++)if(used[i]){map[i]=nv.length;nv.push(m.v[i]);}
  m.v=nv;m.f=m.f.map(f=>f.map(i=>map[i]));
  const nc=new Set();for(const k of m.creases){const [a,b]=eparse(k);if(map[a]>=0&&map[b]>=0)nc.add(ekey(map[a],map[b]));}
  m.creases=nc;m.touch();pruneCreases(m);return map;
}
export function pruneCreases(m){const t=m.topo();for(const k of [...m.creases])if(!t.emap.has(k))m.creases.delete(k);}
export function cleanFaces(m){
  m.f=m.f.map(f=>{const r=[];for(const i of f){if(!r.length||r[r.length-1]!==i)r.push(i);}while(r.length>1&&r[0]===r[r.length-1])r.pop();return r;})
    .filter(f=>f.length>=3&&new Set(f).size===f.length);
  m.touch();
}
