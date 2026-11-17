import { S } from '../state/doc.js';
import { $ } from '../dom.js';
import { requestRender } from '../view/render.js';
import { msg, toast } from './messages.js';
import { CMD, findCmd, runCmd } from '../commands/registry.js';
import { hideTip } from './tooltips.js';

/* ================= Command line ================= */
const cmdIn=$('#cmd');
export function fillCommandList(){$('#cmdlist').innerHTML=Object.values(CMD).map(c=>`<option value="${c.label.replace(/[^A-Za-z0-9 ]/g,'').replace(/\s+/g,'')}">`).join('');}
cmdIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const v=cmdIn.value.trim();cmdIn.value='';
  if(!v){if(S.lastCmd)runCmd(S.lastCmd);cmdIn.blur();return;}const id=findCmd(v);if(id){msg('Command: '+CMD[id].label);cmdIn.blur();runCmd(id);}else toast(`Unknown command: ${v}`);}});
export function setCmdCollapsed(c){const bar=$('#cmdbar');bar.classList.toggle('collapsed',c);const t=$('#cmdtoggle');t.setAttribute('aria-expanded',String(!c));t.dataset.tip=c?'Show command line':'Collapse command line';try{localStorage.setItem('subdi-cmd',c?'1':'0');}catch(e){}requestRender();}
$('#cmdtoggle').onclick=()=>{hideTip();setCmdCollapsed(!$('#cmdbar').classList.contains('collapsed'));};
