import { D2R, clamp } from '../math/vec.js';
import { S } from '../state/doc.js';
import { $ } from '../dom.js';
import { DISPLAYS, PRESETS, VPS, pushView, setView, viewState } from '../view/viewports.js';
import { zoomBox } from '../view/navigation.js';
import { layoutLabels, requestRender, toggleMax } from '../view/render.js';
import { selBBox } from '../commands/wrappers.js';
import { runCmd } from '../commands/registry.js';
import { hideTip } from './tooltips.js';
import { refreshToolbar } from './toolbar.js';
import { openStadium } from '../examples/stadium.js';

/* ================= Menus & dialogs ================= */
function openMenu(items,anchor){
  const m=$('#menu');m.innerHTML='';
  for(const it of items){if(it==='hr'){m.append(document.createElement('hr'));continue;}
    if(it.head){const h=document.createElement('div');h.className='mh';h.textContent=it.head;m.append(h);continue;}
    const b=document.createElement('button');const sp=document.createElement('span');sp.textContent=it.label;sp.style.flex='1';b.append(sp);
    if(it.key){const kb=document.createElement('kbd');kb.textContent=it.key;b.append(kb);}
    if(it.check!==undefined){b.classList.add('chk');b.classList.toggle('on',!!it.check);}
    b.setAttribute('role',it.check!==undefined?'menuitemcheckbox':'menuitem');if(it.check!==undefined)b.setAttribute('aria-checked',String(!!it.check));b.tabIndex=-1;
    if(it.disabled)b.disabled=true;b.onclick=()=>{closeMenu(true);it.run();};m.append(b);}
  m.setAttribute('role','menu');menuReturn=anchor;anchor.setAttribute('aria-expanded','true');m.hidden=false;const r=anchor.getBoundingClientRect();const mw=m.offsetWidth,mh=m.offsetHeight;
  m.style.left=clamp(r.left,8,innerWidth-mw-8)+'px';m.style.top=clamp(r.bottom+8,8,innerHeight-mh-8)+'px';
  if(anchor.matches(':focus-visible')){const f=m.querySelector('button:not([disabled])');if(f)f.focus();}} // opened from the keyboard: start on the first item
let menuReturn=null;
export function closeMenu(refocus){const m=$('#menu');if(m.hidden)return;m.hidden=true;const r=menuReturn;menuReturn=null;
  if(r){r.setAttribute('aria-expanded','false');if(refocus&&r.isConnected)r.focus();}}
// arrow keys move through a menu, Escape closes it and goes back to the button that opened it
$('#menu').addEventListener('keydown',e=>{const items=[...$('#menu').querySelectorAll('button:not([disabled])')];const i=items.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();const n=items.length;items[((i<0?(e.key==='ArrowDown'?-1:0):i)+(e.key==='ArrowDown'?1:-1)+n)%n].focus();}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();e.stopPropagation();items[e.key==='Home'?0:items.length-1].focus();}
  else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();closeMenu(true);}});
document.addEventListener('pointerdown',e=>{if(!$('#menu').hidden&&!$('#menu').contains(e.target)&&!e.target.closest('.tb,.vplabel,.pill'))closeMenu();});
export function openFileMenu(el){openMenu([{label:'New model',run:()=>runCmd('new')},{label:'Open example: organic stadium',run:openStadium},{label:'Open project…',key:'Ctrl+O',run:()=>runCmd('open')},{label:'Save project',key:'Ctrl+S',run:()=>runCmd('save')},'hr',
  {label:'Import OBJ / FBX / STL…',run:()=>runCmd('import')},{label:'Download OBJ / FBX / STL…',run:()=>runCmd('download')}],el);}
export function openVpMenu(i,el){const vp=VPS[i];S.active=i;refreshToolbar();
  const proj=n=>()=>{pushView(vp);if(n==='Perspective'){vp.proj='persp';vp.name='Perspective';if(Math.abs(vp.pitch)>85)vp.pitch=-26;vp.cplane='XY';}
    else if(n==='Parallel'){vp.proj='ortho';vp.halfH=vp.dist*Math.tan(20*D2R);vp.name='Parallel';}
    else{const [y,p,c]=PRESETS[n];vp.proj='ortho';vp.yaw=y;vp.pitch=p;vp.cplane=c;vp.name=n;if(vp.halfH<0.1)vp.halfH=6;}layoutLabels();requestRender();};
  const disp=d=>()=>{vp.display=d;layoutLabels();refreshToolbar();requestRender();};
  openMenu([{head:'View'},...['Perspective','Parallel','Top','Bottom','Front','Back','Right','Left'].map(n=>({label:n,check:vp.name.replace('*','')===n,run:proj(n)})),
    {head:'Display'},...DISPLAYS.map(([d,l])=>({label:l,check:vp.display===d,run:disp(d)})),'hr',
    {label:S.layout==='quad'?'Maximize viewport':'Show 4 viewports',run:()=>toggleMax(i)},{label:'Zoom extents',run:()=>zoomBox(vp,selBBox(false))},
    {label:'Previous view',key:'Home',run:()=>{if(vp.hist.length){vp.fut.push(viewState(vp));setView(vp,vp.hist.pop());}}}],el);}
// Dialogs keep keyboard focus inside them while open and hand it back to where it was when they close.
let dialogReturn=null;
export function openDialog(html,mount){closeMenu();hideTip();dialogReturn=document.activeElement;$('#scrim').hidden=false;const d=$('#dialog');d.innerHTML=html;d.hidden=false;
  const h=d.querySelector('h3');if(h){h.id='dialog-title';d.setAttribute('aria-labelledby','dialog-title');}
  mount(d);const f=d.querySelector('.btn.primary');if(f)f.focus();}
export function closeDialog(){$('#scrim').hidden=true;$('#dialog').hidden=true;const r=dialogReturn;dialogReturn=null;if(r&&r.isConnected&&r.focus)r.focus();}
$('#dialog').addEventListener('keydown',e=>{if(e.key!=='Tab')return;
  const f=[...$('#dialog').querySelectorAll('button,input:not([disabled]),select,[tabindex]:not([tabindex="-1"])')].filter(x=>x.offsetParent!==null);if(!f.length)return;
  const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
$('#scrim').addEventListener('pointerdown',closeDialog);
let helpReturn=null;
export function toggleHelp(force){const h=$('#help');const show=force===undefined?h.hidden:force;if(show===!h.hidden)return;h.hidden=!show;
  if(show){helpReturn=document.activeElement;h.querySelector('.help-close').focus();}else if(helpReturn&&helpReturn.isConnected){helpReturn.focus();helpReturn=null;}}
