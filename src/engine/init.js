import { primBox, primCylinder, primTorus } from './mesh/primitives.js';
import { DOC, S, addObject, newDoc, restore } from './state/doc.js';
import { $ } from './dom.js';
import { buildGrids } from './view/scene.js';
import { VPS, updateCam } from './view/viewports.js';
import { zoomBox } from './view/navigation.js';
import { layout, layoutLabels, requestRender } from './view/render.js';
import { sanitizeSel } from './select/selection.js';
import { msg } from './ui/messages.js';
import { selBBox, setPrimCount } from './commands/wrappers.js';
import { buildToolbar, refreshToolbar } from './ui/toolbar.js';
import { buildRibbon, layoutChrome } from './ui/ribbon.js';
import { refreshLayers } from './ui/layers.js';
import { refreshProps } from './ui/properties.js';
import { fillCommandList, setCmdCollapsed } from './ui/commandline.js';
import { openStadium } from './examples/stadium.js';

/* ================= Init ================= */
export function refreshAll(){sanitizeSel();refreshToolbar();buildRibbon();refreshLayers();refreshProps();DOC.objects.forEach(o=>o.dirty=true);layoutLabels();requestRender();}
function starter(){newDoc();const b=primBox(2,2);addObject(b,'Box 1',1);const t=primTorus(1.4,.45,12,6);t.v.forEach(p=>{p[0]+=4.2;});addObject(t,'Torus 1',2);
  const c=primCylinder(.8,2.2,8,2);c.v.forEach(p=>{p[0]-=3.6;});addObject(c,'Cylinder 1',3);setPrimCount({Box:1,Torus:1,Cylinder:1});}
export function init(){
  let loaded=false;try{const s=localStorage.getItem('subdi-doc')||localStorage.getItem('glasswork-subd-doc');if(s){restore(s,false);S.mode='object';loaded=true;}}catch(e){loaded=false;}
  if(!loaded||!DOC)starter();
  // on a phone the panels would cover the model, so they start as small round buttons unless you opened them before
  const phone=matchMedia('(max-width: 760px)').matches;
  try{['layers','props'].forEach(id=>{const v=localStorage.getItem('subdi-'+id);if(v==='1'||(v===null&&phone))$('#'+id).classList.add('min');});}catch(e){}
  try{if(localStorage.getItem('subdi-cmd')==='1')setCmdCollapsed(true);}catch(e){}
  fillCommandList();buildGrids();buildToolbar();buildRibbon();refreshLayers();refreshProps();layout();
  VPS.forEach(v=>{if(!v.rect){v.rect={x:0,y:0,w:800,h:600};updateCam(v);zoomBox(v,selBBox(false));v.rect=null;}else zoomBox(v,selBBox(false));});
  window.addEventListener('resize',()=>{layout();layoutChrome();});
  try{if(location.hash==='#stadium'||!localStorage.getItem('subdi-stadium-shown')){localStorage.setItem('subdi-stadium-shown','1');setTimeout(openStadium,50);}}catch(e){if(location.hash==='#stadium')setTimeout(openStadium,50);}
  if(matchMedia('(pointer: coarse)').matches)msg('Drag to orbit · two fingers to pan · pinch to zoom · tap to select · hold and drag for a window');
  else msg('Right-drag to orbit · Shift+right-drag to pan · wheel to zoom · Ctrl+Shift+click picks any point, edge or face');
  requestRender();
}
