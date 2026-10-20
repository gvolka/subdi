import { D2R, rotateAxis, vadd, vcross, vdist2, vdot, vlerp, vmul, vsub } from '../math/vec.js';
import { mirrorMap } from '../mesh/ops.js';
import { AX, S, UNDO, markDirty, pushUndo, scheduleSave } from '../state/doc.js';
import { axisParam, planeHit, project, vpRay } from '../view/viewports.js';
import { requestRender } from '../view/render.js';
import { affected, gizmoFrame } from './gizmo.js';
import { msg } from '../ui/messages.js';
import { refreshProps } from '../ui/properties.js';

/* ---------- transform drag ---------- */
export let DRAG=null;
export function setDrag(v){DRAG=v;}
export function softWeights(o,sel){const w=new Map();sel.forEach(v=>w.set(v,1));if(!S.soft)return w;const R=S.softR,sp=[...sel].map(v=>o.mesh.v[v]);
  o.mesh.v.forEach((p,i)=>{if(sel.has(i))return;let d=Infinity;for(const q of sp){const dd=vdist2(p,q);if(dd<d)d=dd;}d=Math.sqrt(d);if(d<R)w.set(i,0.5*(1+Math.cos(Math.PI*d/R)));});return w;}
export function collectItems(){
  const items=[];
  for(const {o,verts} of affected()){
    let w;if(!verts){w=new Map();o.mesh.v.forEach((_,i)=>w.set(i,1));}else w=softWeights(o,verts);
    const ax=S.symAxis,useSym=S.sym&&!!verts;let mi=null;const tol=Math.max(1e-4,S.weldTol*0.5);
    if(useSym){mi=mirrorMap(o.mesh,ax,tol);for(const v of [...w.keys()]){const j=mi[v];if(j>=0&&j!==v&&w.has(j)&&o.mesh.v[v][ax]<0)w.delete(v);}}
    const idx=[...w.keys()];
    items.push({o,idx,orig:idx.map(i=>o.mesh.v[i].slice()),w:idx.map(i=>w.get(i)),
      mir:idx.map(i=>useSym&&mi[i]>=0&&mi[i]!==i?mi[i]:-1),plane:idx.map(i=>useSym&&(mi[i]===i||Math.abs(o.mesh.v[i][ax])<tol)),ax});}
  return items;}
export function applyXform(fn){
  for(const it of DRAG.items){const V=it.o.mesh.v;
    for(let k=0;k<it.idx.length;k++){const p0=it.orig[k],p1=fn(p0),w=it.w[k];const p=w>=1?p1:vlerp(p0,p1,w);if(it.plane[k])p[it.ax]=0;V[it.idx[k]]=p;
      if(it.mir[k]>=0){const q=p.slice();q[it.ax]=-q[it.ax];V[it.mir[k]]=q;}}
    markDirty(it.o);}
}
export function beginXform(vp,h,x,y){
  const G=gizmoFrame();if(!G)return false;pushUndo();
  DRAG={vp,h,G:{c:G.c.slice(),axes:G.axes.map(a=>a.slice())},items:collectItems(),x0:x,y0:y};
  const D=DRAG,c=D.G.c,a=h.axis!==undefined?D.G.axes[h.axis]:null;
  if(h.type==='mv-axis'||h.type==='sc-axis'){D.t0=axisParam(vp,x,y,c,a);if(D.t0===null)D.t0=1e-3;if(h.type==='sc-axis'&&Math.abs(D.t0)<1e-6)D.t0=1e-3;}
  else if(h.type==='mv-plane'){D.n=a;D.p0=planeHit(vp,x,y,c,a);}
  else if(h.type==='mv-free'){const f=vp.b.f;D.n=(vp.proj==='persp'&&Math.abs(f[2])>0.22)?[0,0,1]:f;D.p0=planeHit(vp,x,y,c,D.n);}
  else if(h.type==='rot'){D.screen=Math.abs(vdot(vpRay(vp,x,y).d,a))<0.12;const p=planeHit(vp,x,y,c,a);D.v0=p?vsub(p,c):null;if(!D.v0)D.screen=true;}
  else if(h.type==='rot-view'){const pc=project(vp,c);D.pc=pc;D.a0=Math.atan2(-(y-pc[1]),x-pc[0]);}
  return true;}
export function updateXform(x,y,ev){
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
export function endXform(){DRAG=null;refreshProps();scheduleSave();requestRender();}
export function cancelXform(){if(!DRAG)return;applyXform(p=>p);UNDO.pop();DRAG=null;msg('Transform cancelled');requestRender();}
