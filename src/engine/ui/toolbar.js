import { AX, S } from '../state/doc.js';
import { $ } from '../dom.js';
import { VPS } from '../view/viewports.js';
import { requestRender } from '../view/render.js';
import { setMode } from '../select/selection.js';
import { msg } from './messages.js';
import { runCmd, setTool } from '../commands/registry.js';
import { hideTip } from './tooltips.js';
import { svg } from './icons.js';
import { openFileMenu } from './menus.js';
import { refreshProps } from './properties.js';
import { layoutChrome } from './ribbon.js';

const TB=[
  {brand:1},
  {id:'file',icon:'file',tip:'Project — new, open, save',menu:'file'},{id:'import',icon:'import',tip:'Import OBJ, FBX or STL as SubD',cmd:'import'},{id:'download',icon:'download',tip:'Download as OBJ, FBX or STL',cmd:'download'},{sep:1},
  {id:'undo',icon:'undo',tip:'Undo',key:'Ctrl+Z',cmd:'undo'},{id:'redo',icon:'redo',tip:'Redo',key:'Ctrl+Y',cmd:'redo'},{sep:1},
  {id:'box',icon:'box',tip:'SubD Box',cmd:'box'},{id:'sphere',icon:'sphere',tip:'SubD Sphere',cmd:'sphere'},{id:'cylinder',icon:'cylinder',tip:'SubD Cylinder',cmd:'cylinder'},
  {id:'cone',icon:'cone',tip:'SubD Cone',cmd:'cone'},{id:'torus',icon:'torus',tip:'SubD Torus',cmd:'torus'},{id:'plane',icon:'plane',tip:'SubD Plane',cmd:'plane'},{sep:1},
  {seg:[{id:'m-object',icon:'object',tip:'Pick objects',key:'1',mode:'object'},{id:'m-vertex',icon:'vertex',tip:'Pick points',key:'2',mode:'vertex'},{id:'m-edge',icon:'edge',tip:'Pick edges',key:'3',mode:'edge'},{id:'m-face',icon:'face',tip:'Pick faces',key:'4',mode:'face'}]},{sep:1},
  {seg:[{id:'t-select',icon:'select',tip:'Select only',key:'Q',tool:'select'},{id:'t-gumball',icon:'gumball',tip:'Gumball — move, rotate, scale',key:'G',tool:'gumball'},{id:'t-move',icon:'move',tip:'Move',key:'W',tool:'move'},{id:'t-rotate',icon:'rotate',tip:'Rotate',key:'E',tool:'rotate'},{id:'t-scale',icon:'scale',tip:'Scale',key:'R',tool:'scale'}]},{sep:1},
  {id:'orient',icon:'orient',tip:'Gumball aligned to normal',tog:'orient'},{id:'snap',icon:'snap',tip:'Grid & angle snap (hold Alt to invert)',key:'X',tog:'snap'},
  {id:'sym',icon:'sym',tip:'Symmetry modelling',tog:'sym'},{id:'soft',icon:'soft',tip:'Soft selection',key:'B',tog:'soft'},{sep:1},
  {id:'smooth',icon:'smooth',tip:'Smooth / box display',key:'Tab',cmd:'smooth'},{id:'cage',icon:'cage',tip:'Show control net in object mode',key:'C',tog:'showCage'},{id:'clean',icon:'clean',tip:'Clean display — arctic-style ambient lighting',key:'K',cmd:'clean'},
  {spacer:1},{id:'frame',icon:'frame',tip:'Zoom selected',key:'F',cmd:'zs'},{id:'quad',icon:'quad',tip:'Single / 4 viewports',cmd:'quad'},{id:'help',icon:'help',tip:'Shortcuts & navigation',key:'?',cmd:'help'}];
export function buildToolbar(){
  const bar=$('#topbar');bar.innerHTML='';
  const mkBtn=b=>{const el=document.createElement('button');el.className='tb';el.id='b-'+b.id;el.dataset.tip=b.tip;if(b.key)el.dataset.key=b.key;el.innerHTML=svg(b.icon);el.setAttribute('aria-label',b.tip);
    el.onclick=()=>{hideTip();if(b.cmd)runCmd(b.cmd);else if(b.mode)setMode(b.mode);else if(b.tool)setTool(b.tool);else if(b.menu)openFileMenu(el);
      else if(b.tog){if(b.tog==='orient')S.orient=S.orient==='world'?'normal':'world';else S[b.tog]=!S[b.tog];refreshToolbar();refreshProps();requestRender();
        msg({orient:'Gumball orientation: '+S.orient,snap:'Snap '+(S.snap?'on':'off'),sym:`Symmetry ${S.sym?'on':'off'} (${AX[S.symAxis]} axis)`,soft:'Soft selection '+(S.soft?'on':'off'),showCage:'Control net '+(S.showCage?'shown':'hidden')}[b.tog]);}};return el;};
  for(const b of TB){
    if(b.brand){const d=document.createElement('div');d.className='brand';d.innerHTML='<i></i><span>SubDi</span>';bar.append(d);}
    else if(b.sep){const d=document.createElement('div');d.className='sep';bar.append(d);}
    else if(b.spacer){const d=document.createElement('div');d.className='spacer';bar.append(d);}
    else if(b.seg){const d=document.createElement('div');d.className='seg';b.seg.forEach(x=>d.append(mkBtn(x)));bar.append(d);}
    else bar.append(mkBtn(b));}
  // on narrow screens the toolbar doesn't fit, so a button at the end opens it into several rows
  const more=document.createElement('button');more.className='tb more';more.id='b-more';more.innerHTML=svg('more');
  more.setAttribute('aria-expanded','false');more.setAttribute('aria-label','Show all tools');more.dataset.tip='Show all tools';
  more.onclick=()=>{hideTip();const open=bar.classList.toggle('open');more.setAttribute('aria-expanded',String(open));more.dataset.tip=open?'Show fewer tools':'Show all tools';more.setAttribute('aria-label',more.dataset.tip);more.classList.toggle('lit',open);layoutChrome();};
  bar.append(more);
  refreshToolbar();}
export function refreshToolbar(){
  const on=(id,v,cls='on')=>{const el=document.getElementById('b-'+id);if(el){el.classList.toggle(cls,!!v);el.setAttribute('aria-pressed',String(!!v));}};
  ['object','vertex','edge','face'].forEach(m=>on('m-'+m,S.mode===m));
  ['select','gumball','move','rotate','scale'].forEach(t=>on('t-'+t,S.tool===t));
  on('orient',S.orient==='normal','lit');on('snap',S.snap,'lit');on('sym',S.sym,'lit');on('soft',S.soft,'lit');on('smooth',S.smooth,'lit');on('cage',S.showCage,'lit');on('quad',S.layout==='quad','lit');
  on('clean',VPS[S.active]&&VPS[S.active].display==='clean','lit');
  const ob=document.getElementById('b-orient');if(ob)ob.dataset.tip='Gumball orientation: '+(S.orient==='world'?'World':'Normal')+' — click to switch';
  $('#modechip').textContent={object:'Objects',vertex:'Points',edge:'Edges',face:'Faces'}[S.mode]+(S.sym?' · Sym '+AX[S.symAxis]:'')+(S.soft?' · Soft':'');}
