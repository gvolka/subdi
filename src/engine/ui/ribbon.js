import { $ } from '../dom.js';
import { layoutLabels } from '../view/render.js';
import { selSummary } from '../select/selection.js';
import { CMD, runCmd } from '../commands/registry.js';
import { hideTip } from './tooltips.js';
import { svg } from './icons.js';

const RIB=['crease','uncrease','insertloop','poke','inset','extrude','bridge','stitch','cut','merge','collapse','weld','connect','fill','offset','mirror','flip','delete','duplicate','extract','join','explode','separate','symmetrize','subdivide','hide','showall'];
const SELROW=[['loop','Loop'],['ring','Ring'],['grow','Grow'],['shrink','Shrink'],['invert','Invert'],['selall','All'],['selnone','None']];
const CRVROW=[['curve','Curve'],['sweep','Sweep'],['loft','Loft'],['revolve','Revolve']];
function mkPill(id,label){const c=CMD[id],b=document.createElement('button');b.className='pill';b.id='p-'+id;b.textContent=label||c.label;
  b.dataset.tip=(c.tip||c.label)+(c.why&&c.avail?' · needs: '+c.why.toLowerCase():'');if(c.key)b.dataset.key=c.key;b.onclick=()=>{hideTip();runCmd(id);};return b;}
export function buildRibbon(){
  const w=$('#ribwrap');w.innerHTML='';RIB.forEach(id=>w.append(mkPill(id)));
  const sr=$('#selrow');sr.innerHTML='<span class="rlabel">Select</span>';
  const st=document.createElement('button');st.className='tb more';st.id='seltoggle';st.innerHTML=svg('more');st.dataset.tip='Selection tools';
  st.setAttribute('aria-label','Selection tools');st.setAttribute('aria-expanded','false');
  st.onclick=()=>{hideTip();const open=sr.classList.toggle('open');st.setAttribute('aria-expanded',String(open));st.classList.toggle('lit',open);layoutChrome();};sr.append(st); // only shown on phones
  SELROW.forEach(([id,l])=>sr.append(mkPill(id,l)));
  const cr=$('#crvrow');cr.innerHTML='';const tg=document.createElement('button');tg.className='tb';tg.id='crvtoggle';tg.dataset.tip='Curves & SubD from curves';tg.innerHTML=svg('curve');
  tg.setAttribute('aria-expanded','false');
  tg.onclick=()=>{hideTip();const open=cr.classList.toggle('open');tg.classList.toggle('lit',open);tg.setAttribute('aria-expanded',String(open));layoutChrome();};cr.append(tg);
  const lab=document.createElement('span');lab.className='rlabel';lab.textContent='Curves';cr.append(lab);CRVROW.forEach(([id,l])=>cr.append(mkPill(id,l)));
  refreshRibbonState();requestAnimationFrame(layoutChrome);}
export function refreshRibbonState(){const s=selSummary();document.querySelectorAll('.pill[id^="p-"]').forEach(b=>{const c=CMD[b.id.slice(2)];if(c)b.disabled=!!(c.avail&&!c.avail(s));});}
export function layoutChrome(){
  const rb=$('#ribbon'),wrap=$('#ribwrap');if(!rb||!wrap)return;const open=rb.classList.contains('open');
  wrap.querySelectorAll('.pill').forEach(p=>p.classList.remove('clip'));let hidden=0;
  if(!open){const wr=wrap.getBoundingClientRect();wrap.querySelectorAll('.pill').forEach(p=>{if(p.getBoundingClientRect().right>wr.right+0.5){p.classList.add('clip');hidden++;}});}
  const t=$('#ribtoggle');t.setAttribute('aria-expanded',String(open));t.dataset.tip=open?'Show fewer commands':`Show all commands${hidden?` (${hidden} more)`:''}`;
  rb.style.top=($('#topbar').getBoundingClientRect().bottom+8)+'px'; // the toolbar can grow when opened on a phone
  const row2=$('#row2');row2.style.top=(rb.getBoundingClientRect().bottom+8)+'px';
  $('#side').style.top=(row2.getBoundingClientRect().bottom+10)+'px';layoutLabels();}
