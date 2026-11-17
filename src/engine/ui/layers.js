import { DOC, S, SEL, isPickable, markDirty, pushUndo, scheduleSave } from '../state/doc.js';
import { $ } from '../dom.js';
import { onSelChange, sanitizeSel, selClear, setMode } from '../select/selection.js';
import { msg, toast } from './messages.js';
import { objTargets } from '../commands/wrappers.js';
import { hideTip } from './tooltips.js';
import { svg } from './icons.js';
import { layoutChrome } from './ribbon.js';
import { refreshProps } from './properties.js';

/* ================= Layers panel ================= */
export function addLayer(){pushUndo();const id=Math.max(...DOC.layers.map(l=>l.id))+1;const cols=['#8e4ec6','#f5a524','#12a594','#e5484d','#2f7cf6','#1f9d63'];
  DOC.layers.push({id,name:'Layer '+String(DOC.layers.length).padStart(2,'0'),color:cols[id%cols.length],visible:true,locked:false});DOC.current=id;refreshLayers();refreshProps();msg('New layer created');}
export function refreshLayers(){
  const box=$('#layerlist');box.innerHTML='';
  for(const l of DOC.layers){const n=DOC.objects.filter(o=>o.layer===l.id).length;const row=document.createElement('div');row.className='lrow'+(l.id===DOC.current?' cur':'');
    row.innerHTML=`<span class="dot"></span><input type="color" value="${l.color}" data-tip="Layer colour" id="lc-${l.id}"><span class="nm" data-tip="Click to make current · double-click to rename">${escapeHtml(l.name)}<small>${n||''}</small></span>
      <button class="tb ${l.visible?'':'off'}" data-tip="${l.visible?'Hide':'Show'} layer">${svg(l.visible?'eye':'eyeoff')}</button><button class="tb ${l.locked?'':'off'}" data-tip="${l.locked?'Unlock':'Lock'} layer">${svg(l.locked?'lock':'unlock')}</button>`;
    const [dot,col,nm,eye,lk]=row.children;
    row.onclick=e=>{if(e.target.closest('button,input'))return;DOC.current=l.id;refreshLayers();msg(`Current layer: ${l.name}`);};
    col.oninput=()=>{l.color=col.value;DOC.objects.filter(o=>o.layer===l.id).forEach(markDirty);};col.onchange=()=>scheduleSave();
    nm.ondblclick=()=>{const inp=document.createElement('input');inp.value=l.name;inp.id='ln-'+l.id;nm.innerHTML='';nm.append(inp);inp.focus();inp.select();
      const done=ok=>{if(ok&&inp.value.trim()){l.name=inp.value.trim();scheduleSave();}refreshLayers();refreshProps();};inp.onkeydown=e=>{if(e.key==='Enter')done(true);if(e.key==='Escape')done(false);};inp.onblur=()=>done(true);};
    eye.onclick=()=>{l.visible=!l.visible;sanitizeSel();onSelChange();refreshLayers();scheduleSave();};
    lk.onclick=()=>{l.locked=!l.locked;sanitizeSel();onSelChange();refreshLayers();scheduleSave();};
    box.append(row);}
}
export const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$('#l-add').onclick=addLayer;
$('#l-del').onclick=()=>{const l=DOC.layers.find(x=>x.id===DOC.current);if(DOC.layers.length<2)return toast('Keep at least one layer');
  const n=DOC.objects.filter(o=>o.layer===l.id).length;if(n)return toast(`“${l.name}” has ${n} object(s) — move them first`);pushUndo();DOC.layers=DOC.layers.filter(x=>x!==l);DOC.current=DOC.layers[0].id;refreshLayers();msg('Layer deleted');};
$('#l-assign').onclick=()=>{const T=objTargets(true,true);if(!T.length)return toast('Select objects to move');pushUndo();T.forEach(o=>{o.layer=DOC.current;markDirty(o);});sanitizeSel();onSelChange();refreshLayers();toast(`Moved ${T.length} object(s) to “${DOC.layers.find(l=>l.id===DOC.current).name}”`);};
$('#l-select').onclick=()=>{if(S.mode!=='object')setMode('object');selClear();DOC.objects.filter(o=>o.layer===DOC.current&&isPickable(o)).forEach(o=>SEL.objs.add(o.id));onSelChange();msg(`${SEL.objs.size} object(s) selected`);};
function setPanelMin(p,min){const had=p.contains(document.activeElement);p.classList.toggle('min',min);try{localStorage.setItem('subdi-'+p.id,min?'1':'0');}catch(e){}hideTip();
  if(had){const f=p.querySelector(min?'.expand':'[data-collapse]');if(f)f.focus();}} // keep keyboard focus on the panel's other button
document.querySelectorAll('[data-collapse]').forEach(b=>b.onclick=()=>setPanelMin(b.closest('.panel'),true));
document.querySelectorAll('.panel .expand').forEach(b=>b.onclick=()=>setPanelMin(b.closest('.panel'),false));
$('#ribtoggle').onclick=()=>{hideTip();const rb=$('#ribbon');rb.classList.toggle('open');$('#ribtoggle').classList.toggle('lit',rb.classList.contains('open'));layoutChrome();};
