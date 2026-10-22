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
    if(it.disabled)b.disabled=true;b.onclick=()=>{closeMenu();it.run();};m.append(b);}
  m.hidden=false;const r=anchor.getBoundingClientRect();const mw=m.offsetWidth,mh=m.offsetHeight;
  m.style.left=clamp(r.left,8,innerWidth-mw-8)+'px';m.style.top=clamp(r.bottom+8,8,innerHeight-mh-8)+'px';}
export function closeMenu(){$('#menu').hidden=true;}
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
export function openDialog(html,mount){closeMenu();hideTip();$('#scrim').hidden=false;const d=$('#dialog');d.innerHTML=html;d.hidden=false;mount(d);const f=d.querySelector('.btn.primary');if(f)f.focus();}
export function closeDialog(){$('#scrim').hidden=true;$('#dialog').hidden=true;}
$('#scrim').addEventListener('pointerdown',closeDialog);
export function toggleHelp(force){const h=$('#help');const show=force===undefined?h.hidden:force;h.hidden=!show;
  if(show&&!h.innerHTML)h.innerHTML=`<h3>SubDi — controls</h3><div class="info">Rhino viewport navigation and sub-object picking, Maya-style component editing. Type any command in the command line (Space to focus).</div>
  <div class="cols"><div><h4>Viewport (Rhino)</h4><dl><dt>Right-drag</dt><dd>Rotate (perspective) · pan (parallel)</dd><dt>Shift + Right-drag</dt><dd>Pan</dd><dt>Ctrl + Right-drag</dt><dd>Zoom</dd><dt>Ctrl+Shift + Right-drag</dt><dd>Rotate any view</dd><dt>Wheel</dt><dd>Zoom at cursor</dd><dt>Middle-drag</dt><dd>Pan</dd><dt>Right-click</dt><dd>Repeat last command</dd><dt>Arrows · PgUp/PgDn</dt><dd>Rotate/pan · zoom</dd><dt>Home / End</dt><dd>Undo / redo view</dd><dt>F · A</dt><dd>Zoom selected · extents all</dd><dt>K</dt><dd>Clean (arctic) display</dd></dl><h4>Curves</h4><dl><dt>Curve</dt><dd>Click points on the view's construction plane; Enter / right-click to finish, click the first point to close</dd><dt>Sweep · Loft · Revolve</dt><dd>Select curves (rail first for Sweep) and run</dd></dl></div>
  <div><h4>Selection</h4><dl><dt>Ctrl+Shift + click</dt><dd>Pick any point, edge or face in any mode (click again to deselect)</dd><dt>Ctrl+Shift + drag</dt><dd>Window-add sub-objects</dd><dt>Click</dt><dd>Select by pick filter</dd><dt>Shift / Ctrl + click</dt><dd>Add / remove</dd><dt>Drag left→right</dt><dd>Window</dd><dt>Drag right→left</dt><dd>Crossing</dd><dt>Dbl-click edge</dt><dd>Edge loop</dd><dt>1 2 3 4</dt><dd>Pick objects · points · edges · faces</dd><dt>&gt; &lt;</dt><dd>Grow · shrink</dd></dl></div>
  <div><h4>Transform & edit</h4><dl><dt>G · W · E · R · Q</dt><dd>Gumball · move · rotate · scale · select</dd><dt>Drag selection</dt><dd>Free move on the construction plane</dd><dt>X / hold Alt</dt><dd>Snap</dd><dt>B</dt><dd>Soft selection</dd><dt>Tab</dt><dd>Smooth ↔ box display</dd><dt>Ctrl+E</dt><dd>Extrude</dd><dt>I · L</dt><dd>Insert loop · select loop</dd><dt>Del</dt><dd>Delete / dissolve</dd><dt>Cut</dt><dd>Click edges to insert points; two points on a face split it</dd><dt>Ctrl+D · Ctrl+J</dt><dd>Duplicate · join</dd><dt>Enter</dt><dd>Repeat last command</dd></dl></div></div>`;}
