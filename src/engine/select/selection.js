import { eparse } from '../math/vec.js';
import { DOC, HOVER, S, SEL, isPickable, objById } from '../state/doc.js';
import { rebuildFhi } from '../view/visuals.js';
import { requestRender } from '../view/render.js';
import { msg } from '../ui/messages.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { refreshRibbonState } from '../ui/ribbon.js';
import { refreshProps } from '../ui/properties.js';

/* ================= Selection helpers ================= */
export function cs(o){let c=SEL.comps.get(o.id);if(!c){c={v:new Set(),e:new Set(),f:new Set()};SEL.comps.set(o.id,c);}return c;}
export const cEmpty=c=>!c||(!c.v.size&&!c.e.size&&!c.f.size);
export function selVertsOf(o){const c=SEL.comps.get(o.id),r=new Set();if(!c)return r;
  c.v.forEach(v=>{if(v<o.mesh.v.length)r.add(v);});
  c.e.forEach(k=>{const [a,b]=eparse(k);r.add(a);r.add(b);});
  c.f.forEach(f=>{if(o.mesh.f[f])o.mesh.f[f].forEach(v=>r.add(v));});
  return r;}
export function selSummary(){const s={objs:0,v:0,e:0,f:0,bE:0,compObjs:0,crv:0,cv:0,closedCrv:0};
  for(const id of SEL.objs){const o=objById(id);if(o&&isPickable(o)){if(o.curve){s.crv++;if(o.curve.closed)s.closedCrv++;}else s.objs++;}}
  for(const [id,c] of SEL.comps){const o=objById(id);if(!o||cEmpty(c))continue;if(o.curve){s.cv+=c.v.size;continue;}s.compObjs++;s.v+=c.v.size;s.e+=c.e.size;s.f+=c.f.size;
    if(c.e.size){const t=o.mesh.topo();c.e.forEach(k=>{const e=t.emap.get(k);if(e!==undefined&&t.eFaces[e].length===1)s.bE++;});}}
  return s;}
export function selCount(){const s=selSummary();return s.objs+s.v+s.e+s.f+s.crv+s.cv;}
export function selClear(){SEL.objs.clear();SEL.comps.clear();}
export function onSelChange(){for(const o of DOC.objects)rebuildFhi(o);refreshProps();refreshRibbonState();requestRender();}
export function sanitizeSel(){
  for(const [id,c] of SEL.comps){const o=objById(id);if(!o||!isPickable(o)){SEL.comps.delete(id);continue;}
    const t=o.mesh.topo();for(const x of [...c.v])if(!(x<o.mesh.v.length))c.v.delete(x);for(const x of [...c.f])if(!o.mesh.f[x])c.f.delete(x);for(const x of [...c.e])if(!t.emap.has(x))c.e.delete(x);
    if(cEmpty(c))SEL.comps.delete(id);}
  for(const id of [...SEL.objs]){const o=objById(id);if(!o||!isPickable(o))SEL.objs.delete(id);}
}
// items: {o} for objects, {o,t:'v'|'e'|'f',id} for sub-objects
export function selApply(items,mod){
  if(mod==='replace')selClear();
  for(const it of items){
    if(!it.t){if(mod==='remove')SEL.objs.delete(it.o.id);else if(mod==='toggle'&&SEL.objs.has(it.o.id))SEL.objs.delete(it.o.id);else SEL.objs.add(it.o.id);}
    else{const s=cs(it.o)[it.t];if(mod==='remove')s.delete(it.id);else if(mod==='toggle'&&s.has(it.id))s.delete(it.id);else s.add(it.id);}}
  for(const [id,c] of SEL.comps)if(cEmpty(c))SEL.comps.delete(id);
  onSelChange();
}
export function isSelected(hit){if(!hit)return false;if(!hit.t)return SEL.objs.has(hit.o.id);const c=SEL.comps.get(hit.o.id);return !!(c&&c[hit.t].has(hit.id));}
export function setMode(m){if(S.mode===m)return;S.mode=m;HOVER.comp=null;onSelChange();refreshToolbar();msg(m==='object'?'Object selection':`Picking ${m}s · Ctrl+Shift+click picks any sub-object`);}
