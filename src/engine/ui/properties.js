import { clamp, vadd } from '../math/vec.js';
import { AX, DOC, S, markDirty, pushUndo, scheduleSave } from '../state/doc.js';
import { $ } from '../dom.js';
import { requestRender } from '../view/render.js';
import { onSelChange, sanitizeSel, selSummary } from '../select/selection.js';
import { gizmoFrame } from '../tools/gizmo.js';
import { applyXform, collectItems, setDrag } from '../tools/transform.js';
import { msg } from './messages.js';
import { objTargets } from '../commands/wrappers.js';
import { refreshToolbar } from './toolbar.js';
import { escapeHtml, refreshLayers } from './layers.js';

/* ================= Properties panel ================= */
export function refreshProps(){
  const el=$('#propbody');if(!el)return;const s=selSummary();let h='';
  const T=objTargets();
  const TC=objTargets(false,true);
  if(TC.length===1&&TC[0].curve&&!s.compObjs){const o=TC[0];h+=`<div class="sec">Curve</div><div class="kv"><label for="p-name">Name</label><input class="fld" id="p-name" value="${escapeHtml(o.name)}"><label for="p-layer">Layer</label><select class="fld" id="p-layer">${DOC.layers.map(l=>`<option value="${l.id}" ${l.id===o.layer?'selected':''}>${escapeHtml(l.name)}</option>`).join('')}</select></div><div class="info stat">Interpolated · ${o.mesh.v.length} points · ${o.curve.closed?'closed':'open'}</div>`;}
  else if(T.length===1&&!s.compObjs&&!s.crv){const o=T[0];const t=o.mesh.topo();
    h+=`<div class="sec">Object</div><div class="kv"><label for="p-name">Name</label><input class="fld" id="p-name" value="${escapeHtml(o.name)}">
      <label for="p-layer">Layer</label><select class="fld" id="p-layer">${DOC.layers.map(l=>`<option value="${l.id}" ${l.id===o.layer?'selected':''}>${escapeHtml(l.name)}</option>`).join('')}</select></div>
      <div class="info stat">${o.mesh.v.length} points · ${t.edges.length} edges · ${o.mesh.f.length} faces · ${o.mesh.creases.size} creases</div>`;}
  else{const parts=[];if(s.objs)parts.push(`<b>${s.objs}</b> object${s.objs>1?'s':''}`);if(s.v)parts.push(`<b>${s.v}</b> point${s.v>1?'s':''}`);if(s.e)parts.push(`<b>${s.e}</b> edge${s.e>1?'s':''}`);if(s.f)parts.push(`<b>${s.f}</b> face${s.f>1?'s':''}`);if(s.crv)parts.push(`<b>${s.crv}</b> curve${s.crv>1?'s':''}`);if(s.cv)parts.push(`<b>${s.cv}</b> curve point${s.cv>1?'s':''}`);
    h+=`<div class="info">${parts.length?parts.join(' · ')+' selected':'Nothing selected. Click to pick, drag a window, or Ctrl+Shift+click any point, edge or face.'}</div>`;
    if(TC.length>1)h+=`<div class="kv"><label for="p-layer">Layer</label><select class="fld" id="p-layer"><option value="">—</option>${DOC.layers.map(l=>`<option value="${l.id}">${escapeHtml(l.name)}</option>`).join('')}</select></div>`;}
  const G=gizmoFrame();
  if(G){h+=`<div class="sec">Selection centre</div><div class="xyz">${[0,1,2].map(i=>`<input class="fld" id="p-c${i}" value="${G.c[i].toFixed(3)}" aria-label="${AX[i]}" inputmode="decimal">`).join('')}</div>`;}
  h+=`<div class="sec">Display</div><div class="kv"><label for="p-level">Smooth level</label><input type="range" id="p-level" min="1" max="4" value="${S.level}"></div>`;
  h+=`<div class="sec">Tool options</div><div class="kv">
    <label for="p-ext">Extrude</label><input class="fld" id="p-ext" value="${S.extrude}">
    <label for="p-indiv">Faces apart</label><label class="dchk" style="margin:0"><input type="checkbox" id="p-indiv" ${S.indiv?'checked':''}> Extrude individually</label>
    <label for="p-ins">Inset</label><input class="fld" id="p-ins" value="${S.inset}">
    <label for="p-off">Offset</label><input class="fld" id="p-off" value="${S.offset}">
    <label for="p-offs">Offset type</label><label class="dchk" style="margin:0"><input type="checkbox" id="p-offs" ${S.offSolid?'checked':''}> Solid (thicken)</label>
    <label for="p-soft">Soft radius</label><input class="fld" id="p-soft" value="${S.softR}">
    <label for="p-grid">Grid snap</label><input class="fld" id="p-grid" value="${S.grid}">
    <label for="p-ang">Angle snap°</label><input class="fld" id="p-ang" value="${S.angle}">
    <label for="p-weldtol">Weld tol.</label><input class="fld" id="p-weldtol" value="${S.weldTol}">
    <label for="p-sym">Symmetry</label><select class="fld" id="p-sym">${AX.map((a,i)=>`<option value="${i}" ${i===S.symAxis?'selected':''}>${a} = 0 plane</option>`).join('')}</select></div>`;
  el.innerHTML=h;
  const num=(id,fn)=>{const i=document.getElementById(id);if(i)i.onchange=()=>{const v=parseFloat(i.value);if(isFinite(v))fn(v);refreshProps();};};
  const nm=$('#p-name');if(nm)nm.onchange=()=>{const o=objTargets(false,true)[0];if(o){pushUndo();o.name=nm.value||o.name;}};
  const ly=$('#p-layer');if(ly)ly.onchange=()=>{if(!ly.value)return;pushUndo();objTargets(false,true).forEach(o=>{o.layer=+ly.value;markDirty(o);});sanitizeSel();onSelChange();refreshLayers();};
  [0,1,2].forEach(i=>num('p-c'+i,v=>{const G=gizmoFrame();if(!G)return;const d=[0,0,0];d[i]=v-G.c[i];pushUndo();setDrag({items:collectItems()});applyXform(p=>vadd(p,d));setDrag(null);scheduleSave();}));
  const lv=$('#p-level');lv.oninput=()=>{S.level=+lv.value;DOC.objects.forEach(markDirty);msg('Smooth display level '+S.level);};
  $('#p-indiv').onchange=e=>{S.indiv=e.target.checked;};$('#p-offs').onchange=e=>{S.offSolid=e.target.checked;};num('p-off',v=>S.offset=v);
  num('p-ext',v=>S.extrude=v);num('p-ins',v=>S.inset=clamp(v,0.01,0.99));num('p-soft',v=>{S.softR=Math.max(0.01,v);requestRender();});num('p-grid',v=>S.grid=Math.max(1e-4,v));num('p-ang',v=>S.angle=Math.max(0.1,v));num('p-weldtol',v=>S.weldTol=Math.max(1e-6,v));
  $('#p-sym').onchange=e=>{S.symAxis=+e.target.value;refreshToolbar();};
}
