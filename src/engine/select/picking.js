import * as THREE from 'three';
import { clamp, ekey } from '../math/vec.js';
import { DOC, S, isPickable } from '../state/doc.js';
import { project, vpRay } from '../view/viewports.js';
import { selApply } from './selection.js';
import { msg } from '../ui/messages.js';

/* ================= Picking ================= */
const rc=new THREE.Raycaster();
function raycast(vp,x,y){const {o,d}=vpRay(vp,x,y);rc.ray.origin.set(...o);rc.ray.direction.set(...d);rc.near=0;rc.far=Infinity;
  const ms=DOC.objects.filter(q=>isPickable(q)&&q.vis&&!q.curve).map(q=>q.vis.surf);const h=rc.intersectObjects(ms,false);
  if(!h.length)return null;return {o:h[0].object.userData.obj,tri:h[0].faceIndex,point:[h[0].point.x,h[0].point.y,h[0].point.z]};}
export function pickVertex(vp,x,y,R=11){let best=null,bd=R,bz=Infinity;
  for(const o of DOC.objects){if(!isPickable(o))continue;o.mesh.v.forEach((p,i)=>{const q=project(vp,p);if(!q)return;const d=Math.hypot(q[0]-x,q[1]-y);if(d<bd-2||(d<bd+2&&q[2]<bz&&d<R)){bd=Math.min(bd,d);bz=q[2];best={o,t:'v',id:i};}});}
  return best;}
export function segDist(px,py,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;let t=l?((px-a[0])*dx+(py-a[1])*dy)/l:0;t=clamp(t,0,1);return [Math.hypot(px-a[0]-dx*t,py-a[1]-dy*t),t];}
export function pickEdge(vp,x,y,R=8){let best=null,bd=R;
  for(const o of DOC.objects){if(!isPickable(o))continue;const pr=o.mesh.v.map(p=>project(vp,p));o.mesh.topo().edges.forEach(([a,b])=>{if(!pr[a]||!pr[b])return;const [d]=segDist(x,y,pr[a],pr[b]);if(d<bd){bd=d;best={o,t:'e',id:ekey(a,b)};}});}
  return best;}
export function pickFace(vp,x,y){const h=raycast(vp,x,y);if(!h||!h.o.disp)return null;return {o:h.o,t:'f',id:h.o.disp.triFace[h.tri]};}
function pickWire(vp,x,y){let best=null,bd=6;for(const o of DOC.objects){if(!isPickable(o)||!o.disp)continue;const w=o.disp.wire;
    for(let i=0;i<w.length;i+=6){const a=project(vp,[w[i],w[i+1],w[i+2]]),b=project(vp,[w[i+3],w[i+4],w[i+5]]);if(!a||!b)continue;const [d]=segDist(x,y,a,b);if(d<bd){bd=d;best={o};}}}return best;}
export function pickCurrent(vp,x,y){if(S.mode==='object'){const h=raycast(vp,x,y);return h?{o:h.o}:pickWire(vp,x,y);}
  if(S.mode==='vertex')return pickVertex(vp,x,y);if(S.mode==='edge')return pickEdge(vp,x,y);return pickFace(vp,x,y);}
// Rhino Ctrl+Shift: nearest control point, then edge, then face — regardless of the current mode
export function pickAnyComponent(vp,x,y){return pickVertex(vp,x,y,8)||pickEdge(vp,x,y,6)||pickFace(vp,x,y);}
function segRect(a,b,r){if(inR(a,r)||inR(b,r))return true;const c=[[r.x0,r.y0],[r.x1,r.y0],[r.x1,r.y1],[r.x0,r.y1]];for(let i=0;i<4;i++)if(segX(a,b,c[i],c[(i+1)%4]))return true;return false;}
function inR(p,r){return p&&p[0]>=r.x0&&p[0]<=r.x1&&p[1]>=r.y0&&p[1]<=r.y1;}
function segX(a,b,c,d){const o=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));return o(a,b,c)!==o(a,b,d)&&o(c,d,a)!==o(c,d,b);}
export function boxSelect(vp,x0,y0,x1,y1,mod,type){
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
