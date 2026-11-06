import { clamp } from '../math/vec.js';
import { Ops } from '../mesh/ops.js';
import { HOVER, S } from '../state/doc.js';
import { $ } from '../dom.js';
import { ov } from '../view/scene.js';
import { VPS, cplaneN, planeHit, updateCam, viewState } from '../view/viewports.js';
import { navPan, navRotate, navZoom, zoomAt } from '../view/navigation.js';
import { layoutLabels, requestRender } from '../view/render.js';
import { cs, isSelected, onSelChange, selApply, selClear, selCount } from '../select/selection.js';
import { boxSelect, pickAnyComponent, pickCurrent, pickEdge, pickFace, pickVertex } from '../select/picking.js';
import { gizmoFrame, gizmoHandles, hitHandle } from '../tools/gizmo.js';
import { DRAG, beginXform, endXform, updateXform } from '../tools/transform.js';
import { msg } from '../ui/messages.js';
import { ITOOL, finishITool, iToolClick, iToolMove } from '../tools/interactive.js';
import { CMD, runCmd } from '../commands/registry.js';
import { hideTip } from '../ui/tooltips.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { closeMenu } from '../ui/menus.js';
import { touchDown, touchMove, touchUp } from './touch.js';

/* ================= Input ================= */
export let PTR=null;
export function resetPointer(){PTR=null;}
export function setPointer(v){PTR=v;}
export function localXY(e){const r=ov.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
export function vpAt(x,y){return VPS.find(v=>v.rect&&x>=v.rect.x&&x<v.rect.x+v.rect.w&&y>=v.rect.y&&y<v.rect.y+v.rect.h);}
ov.addEventListener('contextmenu',e=>e.preventDefault());
ov.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'){touchDown(e);return;}
  closeMenu();hideTip();if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
  const {x,y}=localXY(e),vp=vpAt(x,y);if(!vp)return;const vi=VPS.indexOf(vp);
  if(S.active!==vi){S.active=vi;layoutLabels();refreshToolbar();requestRender();}
  ov.setPointerCapture(e.pointerId);updateCam(vp);const ctrl=e.ctrlKey||e.metaKey;
  if(e.button===2||e.button===1){const nav=e.button===1?'pan':ctrl&&e.shiftKey?'rot':e.shiftKey?'pan':ctrl?'zoom':vp.proj==='persp'?'rot':'pan';
    PTR={kind:'nav',nav,vp,x,y,sx:x,sy:y,btn:e.button,moved:false,before:viewState(vp)};return;}
  if(e.button!==0)return;
  if(ITOOL){iToolClick(vp,x,y);PTR={kind:'none'};return;}
  if(!DRAG){const G=gizmoFrame();if(G){const h=hitHandle(gizmoHandles(vp,G),x,y);if(h&&beginXform(vp,h,x,y)){PTR={kind:'xform'};requestRender();return;}}}
  if(ctrl&&e.shiftKey){ // Rhino sub-object pick, any type, any mode
    const c=pickAnyComponent(vp,x,y);const was=isSelected(c);if(c&&!was)selApply([c],'add');
    PTR={kind:'left',vp,x,y,sx:x,sy:y,hit:c,mod:'any',was,moved:false};return;}
  const mod=e.shiftKey?'add':ctrl?'remove':'replace';
  PTR={kind:'left',vp,x,y,sx:x,sy:y,hit:pickCurrent(vp,x,y),mod,moved:false};
});
ov.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'){touchMove(e);return;}
  const {x,y}=localXY(e);
  if(!PTR||PTR.kind==='none'){const vp=vpAt(x,y);if(ITOOL){if(vp){updateCam(vp);iToolMove(vp,x,y);}return;}if(!PTR)scheduleHover(x,y,(e.ctrlKey||e.metaKey)&&e.shiftKey);return;}
  const dx=x-PTR.x,dy=y-PTR.y;
  if(PTR.kind==='nav'){if(Math.hypot(x-PTR.sx,y-PTR.sy)>3)PTR.moved=true;const vp=PTR.vp;
    if(PTR.nav==='rot')navRotate(vp,dx,dy);else if(PTR.nav==='pan')navPan(vp,dx,dy);else navZoom(vp,Math.exp(dy*0.006));
    PTR.x=x;PTR.y=y;requestRender();return;}
  if(PTR.kind==='xform'){updateXform(x,y,e);return;}
  if(PTR.kind==='left'){PTR.x=x;PTR.y=y;
    if(!PTR.moved&&Math.hypot(x-PTR.sx,y-PTR.sy)>4){PTR.moved=true;
      if(PTR.hit&&(PTR.mod==='replace'||PTR.mod==='any')){if(PTR.mod==='replace'&&!isSelected(PTR.hit))selApply([PTR.hit],'replace');
        if(beginXform(PTR.vp,{id:'drag',type:'mv-free',kind:'dot'},PTR.sx,PTR.sy)){PTR={kind:'xform'};updateXform(x,y,e);return;}}
      PTR.kind='box';if(PTR.mod==='any'){PTR.mod='add';PTR.anyType=true;}}
    requestRender();return;}
  if(PTR.kind==='box'){PTR.x=x;PTR.y=y;requestRender();}
});
function endPtr(e){
  if(e.pointerType==='touch'){touchUp(e);return;}
  if(!PTR)return;const P=PTR;PTR=null;
  if(P.kind==='nav'){if(!P.moved&&P.btn===2&&ITOOL){finishITool();}else if(!P.moved&&P.btn===2){if(S.lastCmd&&CMD[S.lastCmd]){msg('Repeat: '+CMD[S.lastCmd].label);runCmd(S.lastCmd);}}else if(P.moved){P.vp.hist.push(P.before);P.vp.fut.length=0;}}
  else if(P.kind==='xform')endXform();
  else if(P.kind==='left'){if(P.mod==='any'){if(P.hit&&P.was)selApply([P.hit],'remove');}else if(P.hit)selApply([P.hit],P.mod);else if(P.mod==='replace'&&selCount()){selClear();onSelChange();}}
  else if(P.kind==='box')boxSelect(P.vp,P.sx,P.sy,P.x,P.y,P.mod,P.anyType?(S.mode==='object'?'vertex':S.mode):S.mode);
  requestRender();}
ov.addEventListener('pointerup',endPtr);ov.addEventListener('pointercancel',endPtr);
// double-click (or double tap): edge loop in edge mode, connected faces in face mode
export function pickLoopAt(vp,x,y,add,any,R=8){
  if(S.mode==='edge'||any){const h=pickEdge(vp,x,y,R);if(h){const r=Ops.loopKeys(h.o.mesh,h.id);if(!add)selClear();const c=cs(h.o);r.forEach(k=>c.e.add(k));onSelChange();msg(`Edge loop: ${r.size} edges`);return true;}}
  if(S.mode==='face'){const h=pickFace(vp,x,y);if(h){const comps=Ops.components(h.o.mesh).find(c=>c.includes(h.id));selClear();cs(h.o).f=new Set(comps);onSelChange();return true;}}
  return false;}
let lastType='mouse';ov.addEventListener('pointerdown',e=>{lastType=e.pointerType;},true);
ov.addEventListener('dblclick',e=>{if(lastType==='touch')return;const {x,y}=localXY(e),vp=vpAt(x,y);if(!vp)return;pickLoopAt(vp,x,y,e.shiftKey,(e.ctrlKey||e.metaKey)&&e.shiftKey);});
ov.addEventListener('wheel',e=>{e.preventDefault();const {x,y}=localXY(e),vp=vpAt(x,y);if(!vp)return;
  const d=e.deltaMode===1?e.deltaY*16:e.deltaY;zoomAt(vp,x,y,Math.exp(clamp(d,-200,200)*0.0015));requestRender();},{passive:false});
let hoverReq=null;
function scheduleHover(x,y,any){const first=!hoverReq;hoverReq={x,y,any};if(first)requestAnimationFrame(()=>{const {x,y,any}=hoverReq;hoverReq=null;doHover(x,y,any);});}
function doHover(x,y,any){
  const vp=vpAt(x,y);if(!vp)return;updateCam(vp);
  const G=gizmoFrame();const h=G&&!any?hitHandle(gizmoHandles(vp,G),x,y):null;
  let c=null;if(!h){if(any)c=pickAnyComponent(vp,x,y);else if(S.mode==='vertex')c=pickVertex(vp,x,y);else if(S.mode==='edge')c=pickEdge(vp,x,y);else if(S.mode==='face')c=pickFace(vp,x,y);}
  const key=v=>v?[v.o.id,v.t,v.id].join('|'):'';
  const changed=(HOVER.handle&&HOVER.handle.id)!==(h&&h.id)||key(HOVER.comp)!==key(c)||HOVER.vp!==vp;
  HOVER.handle=h;HOVER.comp=c;HOVER.vp=vp;ov.style.cursor=h?'grab':'default';
  const p=planeHit(vp,x,y,[0,0,0],cplaneN(vp));$('#coords').textContent=p?`x ${p[0].toFixed(3)}  y ${p[1].toFixed(3)}  z ${p[2].toFixed(3)}`:'';
  if(changed)requestRender();}
window.addEventListener('keyup',e=>{if(e.key==='Control'||e.key==='Shift'||e.key==='Meta'){if(hoverReq)hoverReq.any=false;if(HOVER.comp&&S.mode==='object'){HOVER.comp=null;requestRender();}}});
ov.addEventListener('pointerleave',()=>{if(hoverReq)hoverReq.any=false;HOVER.comp=null;HOVER.handle=null;requestRender();});
