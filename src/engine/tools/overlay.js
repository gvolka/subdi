import { eparse, vadd, vdot } from '../math/vec.js';
import { AX, AXC, DOC, HOVER, S, SEL, isPickable, isVisible, objById } from '../state/doc.js';
import { ctx, ov } from '../view/scene.js';
import { VPS, project } from '../view/viewports.js';
import { H, W } from '../view/render.js';
import { selVertsOf } from '../select/selection.js';
import { GZ, gizmoFrame, gizmoHandles, setGZ } from './gizmo.js';
import { DRAG, softWeights } from './transform.js';
import { ITOOL, drawITool } from './interactive.js';
import { PTR } from '../input/pointer.js';

/* ================= Overlay drawing ================= */
const HOVC='#0a8fd6';
export function drawOverlay(){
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
