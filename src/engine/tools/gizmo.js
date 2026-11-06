import { vadd, vcross, vdot, vlen, vlerp, vmul, vnorm } from '../math/vec.js';
import { DOC, S, SEL, isPickable } from '../state/doc.js';
import { project, wpp } from '../view/viewports.js';
import { selVertsOf } from '../select/selection.js';
import { segDist } from '../select/picking.js';

/* ================= Gumball / gizmo ================= */
export function affected(){ // [{o, verts:Set|null(all)}]
  const r=[];for(const o of DOC.objects){if(!isPickable(o))continue;
    if(SEL.objs.has(o.id))r.push({o,verts:null});
    else{const s=selVertsOf(o);if(s.size)r.push({o,verts:s});}}return r;}
export function gizmoFrame(){
  const A=affected();if(!A.length)return null;const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let n=[0,0,0];
  for(const {o,verts} of A){const it=verts||o.mesh.v.keys();for(const i of it){const p=o.mesh.v[i];for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}}
    if(S.orient==='normal'&&verts){const c=SEL.comps.get(o.id);
      if(c.f.size)c.f.forEach(f=>{if(o.mesh.f[f])n=vadd(n,o.mesh.faceNormal(f));});
      else verts.forEach(v=>n=vadd(n,o.mesh.vertNormal(v)));}}
  const c=vlerp(mn,mx,.5);let axes=[[1,0,0],[0,1,0],[0,0,1]];
  if(S.orient==='normal'&&vlen(n)>1e-6){const z=vnorm(n);let x=vcross([0,0,1],z);if(vlen(x)<1e-3)x=[1,0,0];x=vnorm(x);const y=vcross(z,x);axes=[x,y,z];}
  return {c,axes};}
export let GZ=null;
export function setGZ(v){GZ=v;}
export function gizmoHandles(vp,G){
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
export function hitHandle(H,x,y,pad=0){ // pad widens the hit area, used for touch
  for(const kind of ['dot','box','quad','arrow','poly'])for(const h of H){if(h.kind!==kind)continue;
    if(kind==='dot'&&Math.hypot(h.p[0]-x,h.p[1]-y)<10+pad)return h;
    if(kind==='box'&&Math.abs(h.p[0]-x)<(h.big?10:8)+pad&&Math.abs(h.p[1]-y)<(h.big?10:8)+pad)return h;
    if(kind==='quad'&&pointInPoly(x,y,h.pts))return h;
    if(kind==='arrow'&&segDist(x,y,h.p0,h.p1)[0]<7+pad&&Math.hypot(x-h.p0[0],y-h.p0[1])>12)return h;
    if(kind==='poly'){for(let i=0;i<h.pts.length-1;i++)if(segDist(x,y,h.pts[i],h.pts[i+1])[0]<6+pad)return h;}}
  return null;}
function pointInPoly(x,y,P){let ins=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])ins=!ins;}return ins;}
