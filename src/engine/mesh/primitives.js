import { vnorm } from '../math/vec.js';
import { Mesh } from './Mesh.js';

/* ================= Primitives (Z-up, sitting on the XY plane) ================= */
function vidMaker(v){const mp=new Map();return p=>{const k=p.map(x=>Math.round(x*1e5)).join(',');let i=mp.get(k);if(i===undefined){i=v.length;mp.set(k,i);v.push(p);}return i;};}
export function primBox(s=2,d=1){
  const v=[],f=[],vid=vidMaker(v),h=s/2;
  const sides=[[[-h,-h,h],[1,0,0],[0,1,0]],[[-h,h,-h],[1,0,0],[0,-1,0]],[[-h,-h,-h],[1,0,0],[0,0,1]],[[h,h,-h],[-1,0,0],[0,0,1]],[[h,-h,-h],[0,1,0],[0,0,1]],[[-h,h,-h],[0,-1,0],[0,0,1]]];
  for(const [o,u,w] of sides){const P=(i,j)=>vid([0,1,2].map(k=>o[k]+u[k]*s*i/d+w[k]*s*j/d));
    for(let i=0;i<d;i++)for(let j=0;j<d;j++)f.push([P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1)]);}
  v.forEach(p=>p[2]+=h);return new Mesh(v,f);
}
export function primSphere(r=1,d=2){const m=primBox(2,d);m.v=m.v.map(p=>{const n=vnorm([p[0],p[1],p[2]-1]);return [n[0]*r*1.25,n[1]*r*1.25,n[2]*r*1.25+r];});return m;}
export function primCylinder(r=1,h=2,n=8,hs=2){
  const v=[],f=[];for(let k=0;k<=hs;k++)for(let i=0;i<n;i++){const a=i/n*Math.PI*2;v.push([r*Math.cos(a),r*Math.sin(a),h*k/hs]);}
  const id=(k,i)=>k*n+(i%n);
  for(let k=0;k<hs;k++)for(let i=0;i<n;i++)f.push([id(k,i),id(k,i+1),id(k+1,i+1),id(k+1,i)]);
  const top=[],bot=[];for(let i=0;i<n;i++){top.push(id(hs,i));bot.push(id(0,n-1-i));}
  f.push(top,bot);return new Mesh(v,f);
}
export function primTorus(R=1.5,r=0.5,nu=12,nv=6){
  const v=[],f=[];for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const u=i/nu*Math.PI*2,w=j/nv*Math.PI*2;v.push([(R+r*Math.cos(w))*Math.cos(u),(R+r*Math.cos(w))*Math.sin(u),r*Math.sin(w)+r]);}
  const id=(i,j)=>(i%nu)*nv+(j%nv);
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++)f.push([id(i,j),id(i+1,j),id(i+1,j+1),id(i,j+1)]);
  return new Mesh(v,f);
}
export function primPlane(s=4,nx=4,ny=4){
  const v=[],f=[];for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)v.push([-s/2+s*i/nx,-s/2+s*j/ny,0]);
  const id=(i,j)=>j*(nx+1)+i;for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)f.push([id(i,j),id(i+1,j),id(i+1,j+1),id(i,j+1)]);
  return new Mesh(v,f);
}
export function primCone(r=1,h=2,n=8){
  const v=[],f=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2;v.push([r*Math.cos(a),r*Math.sin(a),0]);}
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2;v.push([r*0.5*Math.cos(a),r*0.5*Math.sin(a),h*0.5]);}
  v.push([0,0,h]);const t=2*n;
  for(let i=0;i<n;i++){const j=(i+1)%n;f.push([i,j,n+j,n+i]);f.push([n+i,n+j,t]);}
  const bot=[];for(let i=0;i<n;i++)bot.push(n-1-i);f.push(bot);return new Mesh(v,f);
}
