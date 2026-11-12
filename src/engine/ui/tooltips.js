import { clamp } from '../math/vec.js';
import { $ } from '../dom.js';

/* ================= Tooltips (labels + shortcuts only on hover) ================= */
const tipEl=$('#tip');let tipFor=null,tipT=0;
function showTip(el){const t=el.dataset.tip;if(!t)return;const k=el.dataset.key;tipEl.innerHTML='';const s=document.createElement('span');s.textContent=t;tipEl.append(s);
  if(k){const kb=document.createElement('kbd');kb.textContent=k;tipEl.append(kb);}tipEl.hidden=false;
  const r=el.getBoundingClientRect(),w=tipEl.offsetWidth,h=tipEl.offsetHeight;let top=r.bottom+8;if(top+h>innerHeight-8)top=r.top-h-8;
  tipEl.style.left=clamp(r.left+r.width/2-w/2,8,innerWidth-w-8)+'px';tipEl.style.top=top+'px';}
export function hideTip(){clearTimeout(tipT);tipEl.hidden=true;tipFor=null;}
// touch screens fire mouseover after a tap, which would leave a tooltip hanging, so tooltips are for mouse and pen only
let lastPointer='mouse';
document.addEventListener('pointerdown',e=>{lastPointer=e.pointerType;},true);
document.addEventListener('mouseover',e=>{if(lastPointer==='touch')return;const el=e.target.closest&&e.target.closest('[data-tip]');if(el===tipFor)return;hideTip();if(!el)return;tipFor=el;tipT=setTimeout(()=>showTip(el),350);});
document.addEventListener('pointerdown',hideTip,true);
