import { clamp, ekey, vlerp } from '../math/vec.js';
import { Ops } from '../mesh/ops.js';
import { sampleCurve } from '../mesh/curves.js';
import { DOC, HOVER, S, SEL, addCurve, isPickable, markDirty, objById, pushUndo, scheduleSave } from '../state/doc.js';
import { ctx, ov } from '../view/scene.js';
import { VPS, cplaneN, planeHit, project } from '../view/viewports.js';
import { requestRender } from '../view/render.js';
import { onSelChange, sanitizeSel, selClear, setMode } from '../select/selection.js';
import { pickVertex, segDist } from '../select/picking.js';
import { msg, toast } from '../ui/messages.js';
import { primCount } from '../commands/wrappers.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { refreshLayers } from '../ui/layers.js';

/* ================= Interactive tools: Curve (interpolate points) & Cut ================= */
export let ITOOL=null;
export function startITool(kind){if(ITOOL)finishITool();
  ITOOL=kind==='cut'?{kind,chain:null,hover:null,undo:false}:{kind,pts:[],cursor:null,closed:false};
  msg(kind==='cut'?'Cut: click edges or points to insert points — two points on one face split it · Enter or right-click to finish':'Curve: click points on the construction plane · click the first point to close · Enter or right-click to finish · Backspace removes the last point');
  ov.style.cursor='crosshair';refreshToolbar();requestRender();}
export function finishITool(cancel){const t=ITOOL;if(!t)return;ITOOL=null;ov.style.cursor='default';
  if(t.kind==='curve'){if(!cancel&&t.pts.length>=2){pushUndo();primCount.Curve=(primCount.Curve||0)+1;const o=addCurve(t.pts,t.closed,'Curve '+primCount.Curve);if(S.mode!=='object')setMode('object');selClear();SEL.objs.add(o.id);onSelChange();refreshLayers();toast(`${t.closed?'Closed':'Open'} curve with ${t.pts.length} points`);}
    else msg('Curve cancelled');}
  else{msg(t.undo?'Cut finished':'Cut cancelled');sanitizeSel();onSelChange();scheduleSave();}
  requestRender();}
function cutCandidate(vp,x,y){const v=pickVertex(vp,x,y,9);if(v&&!v.o.curve)return {o:v.o,v:v.id,p:v.o.mesh.v[v.id]};
  let best=null,bd=10;for(const o of DOC.objects){if(!isPickable(o)||o.curve)continue;const pr=o.mesh.v.map(p=>project(vp,p));
    o.mesh.topo().edges.forEach(([a,b])=>{if(!pr[a]||!pr[b])return;const [d,t]=segDist(x,y,pr[a],pr[b]);if(d<bd){bd=d;best={o,a,b,t:clamp(t,.03,.97)};}});}
  if(best)best.p=vlerp(best.o.mesh.v[best.a],best.o.mesh.v[best.b],best.t);return best;}
function curvePoint(vp,x,y){let p=planeHit(vp,x,y,[0,0,0],cplaneN(vp));if(p&&S.snap)p=p.map(v=>Math.round(v/S.grid)*S.grid);return p;}
export function iToolMove(vp,x,y){const t=ITOOL;if(t.kind==='curve')t.cursor=curvePoint(vp,x,y);else t.hover=cutCandidate(vp,x,y);HOVER.vp=vp;requestRender();}
export function iToolClick(vp,x,y){const t=ITOOL;
  if(t.kind==='curve'){const p=curvePoint(vp,x,y);if(!p)return;if(t.pts.length>=3){const q=project(vp,t.pts[0]);if(q&&Math.hypot(q[0]-x,q[1]-y)<10){t.closed=true;finishITool();return;}}
    t.pts.push(p);msg(`Curve: ${t.pts.length} point${t.pts.length>1?'s':''} · Enter or right-click to finish`);requestRender();return;}
  const c=cutCandidate(vp,x,y);if(!c){msg('Cut: click on an edge or point of a SubD');return;}
  if(!t.undo){pushUndo();t.undo=true;}const m=c.o.mesh;const v=c.v!==undefined?c.v:Ops.splitEdge(m,c.a,c.b,c.t);
  if(t.chain&&t.chain.o===c.o&&t.chain.v!==v&&!m.topo().emap.has(ekey(t.chain.v,v))){if(!Ops.splitFaceBetween(m,t.chain.v,v))msg('Cut: those points are not on one face — started a new cut');else msg('Cut: face split · keep clicking, Enter to finish');}
  t.chain={o:c.o,v};t.hover=null;markDirty(c.o);requestRender();}
export function drawITool(){const t=ITOOL;if(!t)return;
  for(const vp of VPS){if(!vp.rect)continue;const r=vp.rect;ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
    if(t.kind==='curve'){const pts=t.pts.slice();if(t.cursor&&HOVER.vp===vp)pts.push(t.cursor);
      if(pts.length>=2){const sp=sampleCurve(pts,false,12).map(p=>project(vp,p));ctx.strokeStyle='#16191f';ctx.lineWidth=1.6;ctx.beginPath();let m=false;sp.forEach(q=>{if(!q)return;m?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]);m=true;});ctx.stroke();}
      pts.forEach((p,i)=>{const q=project(vp,p);if(!q)return;ctx.beginPath();ctx.arc(q[0],q[1],i===0&&t.pts.length>=3?6:4,0,7);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#16191f';ctx.lineWidth=1.4;ctx.stroke();});}
    else{const mk=(p,col)=>{const q=project(vp,p);if(!q)return null;ctx.beginPath();ctx.arc(q[0],q[1],5,0,7);ctx.fillStyle=col;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();return q;};
      const a=t.chain&&objById(t.chain.o.id)?mk(t.chain.o.mesh.v[t.chain.v],'#16191f'):null;
      if(t.hover&&HOVER.vp===vp){const b=mk(t.hover.p,'#ff7a1a');if(a&&b&&t.hover.o===t.chain.o){ctx.setLineDash([5,4]);ctx.strokeStyle='#ff7a1a';ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();ctx.setLineDash([]);}}}
    ctx.restore();}}
