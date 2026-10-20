import { ekey, eparse } from '../math/vec.js';
import { primBox, primCone, primCylinder, primPlane, primSphere, primTorus } from '../mesh/primitives.js';
import { Ops } from '../mesh/ops.js';
import { DOC, REDO, S, SEL, TYPE, UNDO, addObject, isPickable, isVisible, layerOf, markDirty, objById, pushUndo, removeObject, restore, scheduleSave, snapshot } from '../state/doc.js';
import { VPS } from '../view/viewports.js';
import { cEmpty, cs, onSelChange, sanitizeSel, selClear, selSummary, setMode } from '../select/selection.js';
import { affected } from '../tools/gizmo.js';
import { C3, msg, toast } from '../ui/messages.js';
import { refreshLayers } from '../ui/layers.js';

/* ================= Operation wrappers ================= */
export function compTargets(){const r=[];for(const [id,c] of SEL.comps){const o=objById(id);if(o&&isPickable(o)&&!o.curve&&!cEmpty(c))r.push([o,c]);}return r;}
export function objTargets(withComps=false,curves=false){const r=DOC.objects.filter(o=>SEL.objs.has(o.id)&&isPickable(o)&&(curves||!o.curve));if(withComps)compTargets().forEach(([o])=>{if(!r.includes(o))r.push(o);});return r;}
export function finishOp(snap,label){UNDO.push(snap);if(UNDO.length>80)UNDO.shift();REDO.length=0;scheduleSave();
  for(const o of [...DOC.objects])if(o.curve?o.mesh.v.length<2:!o.mesh.f.length)removeObject(o);
  sanitizeSel();onSelChange();refreshLayers();if(label)msg(label);}
export function errText(e){if(typeof e==='string')return e;console.error(e);return e.message||String(e);}
export function compOp(label,fn,filter){
  const T=compTargets().filter(([o,c])=>!filter||filter(c));if(!T.length){toast('Nothing suitable selected');return false;}
  const snap=snapshot();
  try{for(const [o,c] of T){const r=fn(o.mesh,c,o);if(r){if(cEmpty(r))SEL.comps.delete(o.id);else SEL.comps.set(o.id,r);}markDirty(o);}}
  catch(e){restore(snap);toast(errText(e));return false;}
  finishOp(snap,label);return true;}
export function objOp(label,fn,need=1,withComps=false){
  const T=objTargets(withComps);if(T.length<need){toast(need>1?`Select at least ${need} objects`:'Select an object first');return false;}
  const snap=snapshot();
  try{fn(T);T.forEach(o=>{if(DOC.objects.includes(o))markDirty(o);});}
  catch(e){restore(snap);toast(errText(e));return false;}
  finishOp(snap,label);return true;}
export function selOp(fn){const T=compTargets();if(!T.length){toast('Select sub-objects first');return;}
  try{for(const [o,c] of T){const r=fn(o.mesh,c,o);if(r)SEL.comps.set(o.id,r);}}catch(e){toast(errText(e));}onSelChange();}

/* ---------- helpers ---------- */
export function creaseEdges(m,c){const t=m.topo(),r=new Set(c.e);
  t.edges.forEach(([a,b],e)=>{if(c.v.has(a)&&c.v.has(b))r.add(ekey(a,b));const fs=t.eFaces[e],n=fs.filter(f=>c.f.has(f)).length;if(n>=1&&n<fs.length)r.add(ekey(a,b));});return r;}
const posKey=p=>p.map(x=>x.toFixed(6)).join(',');
export function deleteMixed(m,c){
  const vPos=[...c.v].map(v=>posKey(m.v[v])),ePos=[...c.e].map(k=>eparse(k).map(v=>posKey(m.v[v])));
  if(c.f.size)Ops.deleteFaces(m,c.f);
  const look=()=>{const h=new Map();m.v.forEach((p,i)=>h.set(posKey(p),i));return h;};
  if(ePos.length){const h=look(),keys=new Set();ePos.forEach(([a,b])=>{const ia=h.get(a),ib=h.get(b);if(ia!==undefined&&ib!==undefined)keys.add(ekey(ia,ib));});if(keys.size)Ops.dissolveEdges(m,keys);}
  if(vPos.length){const h=look(),vs=new Set(vPos.map(k=>h.get(k)).filter(x=>x!==undefined));if(vs.size)Ops.dissolveVerts(m,vs);}
  return C3();}
export function growShrink(grow){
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
export function selectAll(){if(S.mode==='object'){DOC.objects.filter(isPickable).forEach(o=>SEL.objs.add(o.id));}
  else{const t=TYPE[S.mode];let T=compTargets().map(([o])=>o);if(!T.length)T=DOC.objects.filter(isPickable);T.forEach(o=>allIds(o,t).forEach(i=>cs(o)[t].add(i)));}onSelChange();}
export function invertSel(){if(S.mode==='object'){DOC.objects.filter(isPickable).forEach(o=>SEL.objs.has(o.id)?SEL.objs.delete(o.id):SEL.objs.add(o.id));}
  else{const t=TYPE[S.mode];let T=compTargets().map(([o])=>o);if(!T.length)T=DOC.objects.filter(isPickable);T.forEach(o=>{const s=cs(o)[t],r=new Set();allIds(o,t).forEach(i=>{if(!s.has(i))r.add(i);});cs(o)[t]=r;});}
  sanitizeSel();onSelChange();}
export function selBBox(onlySel){const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let any=false;
  const add=p=>{any=true;for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],p[k]);mx[k]=Math.max(mx[k],p[k]);}};
  if(onlySel){for(const {o,verts} of affected()){if(verts)verts.forEach(v=>add(o.mesh.v[v]));else o.mesh.v.forEach(add);}}
  if(!any)DOC.objects.filter(isVisible).forEach(o=>o.mesh.v.forEach(add));return any?{mn,mx}:null;}
export function activeVp(){return VPS[S.active];}
export let primCount={};
export function setPrimCount(v){primCount=v;}
export function create(kind){
  const f={Box:()=>primBox(2,2),Sphere:()=>primSphere(1,2),Cylinder:()=>primCylinder(1,2,8,2),Cone:()=>primCone(1,2,8),Torus:()=>primTorus(1.5,.5,12,6),Plane:()=>primPlane(4,4,4)}[kind];
  pushUndo();primCount[kind]=(primCount[kind]||0)+1;const o=addObject(f(),`${kind} ${primCount[kind]}`);
  if(S.mode!=='object')setMode('object');selClear();SEL.objs.add(o.id);onSelChange();refreshLayers();toast(`${kind} created on “${layerOf(o).name}”`);}
// append object b into object a (keeping b's selection), used by cross-object bridge
function joinInto(a,b){const vo=a.mesh.v.length,fo=a.mesh.f.length;a.mesh=Ops.join([a.mesh,b.mesh]);const cb=SEL.comps.get(b.id),ca=cs(a);
  if(cb){cb.v.forEach(v=>ca.v.add(v+vo));cb.e.forEach(k=>{const [x,y]=eparse(k);ca.e.add(ekey(x+vo,y+vo));});cb.f.forEach(f=>ca.f.add(f+fo));}removeObject(b);markDirty(a);}
export function bridge(){
  const s=selSummary(),snap=snapshot();
  try{const useF=s.f===2;const T=compTargets().filter(([o,c])=>useF?c.f.size:c.e.size);
    if(!T.length)throw 'Select two faces, or open edges on two borders';
    if(T.length>2)throw 'Bridge works between two objects at most';
    const tgt=T[0][0];if(T.length===2)joinInto(tgt,T[1][0]);const c=cs(tgt);
    if(useF){Ops.bridgeFaces(tgt.mesh,c.f);}else{Ops.bridgeEdges(tgt.mesh,c.e);}
    SEL.comps.delete(tgt.id);markDirty(tgt);
    finishOp(snap,T.length===2?'Bridged two objects into one':'Bridged');}
  catch(e){restore(snap);toast(errText(e));}}

export function stitch(){
  const s=selSummary(),snap=snapshot();
  try{const useV=s.v===2&&s.bE<2;const T=compTargets().filter(([o,c])=>useV?c.v.size:c.e.size);
    if(!T.length)throw 'Select two points, or open edges on two borders';if(T.length>2)throw 'Stitch works between two objects at most';
    const tgt=T[0][0];if(T.length===2)joinInto(tgt,T[1][0]);const c=cs(tgt);
    if(useV)Ops.mergeGroups(tgt.mesh,[[...c.v]]);else Ops.stitchEdges(tgt.mesh,c.e);
    SEL.comps.delete(tgt.id);markDirty(tgt);finishOp(snap,T.length===2?'Stitched two objects together':'Stitched');}
  catch(e){restore(snap);toast(errText(e));}}
