import { S } from '../state/doc.js';
import { $ } from '../dom.js';
import { setView, viewState } from '../view/viewports.js';
import { navPan, navRotate, navZoom } from '../view/navigation.js';
import { requestRender } from '../view/render.js';
import { onSelChange, selClear, setMode } from '../select/selection.js';
import { DRAG, cancelXform } from '../tools/transform.js';
import { msg } from '../ui/messages.js';
import { activeVp } from '../commands/wrappers.js';
import { ITOOL, finishITool } from '../tools/interactive.js';
import { CMD, runCmd, setTool } from '../commands/registry.js';
import { resetPointer } from './pointer.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { closeDialog, closeMenu, toggleHelp } from '../ui/menus.js';
import { setCmdCollapsed } from '../ui/commandline.js';

window.addEventListener('keydown',e=>{
  const tag=(e.target.tagName||'').toLowerCase();const typing=tag==='input'||tag==='textarea'||tag==='select';
  if(!$('#dialog').hidden){if(e.key==='Escape')closeDialog();return;}
  if(typing){if(e.key==='Escape')e.target.blur();return;}
  if(tag==='button'&&(e.key==='Enter'||e.key===' '))return; // let a focused button handle its own Enter and Space
  if($('#menu').contains(e.target)&&e.key!=='Escape')return;
  const k=e.key,ctrl=e.ctrlKey||e.metaKey;
  if(ITOOL){if(k==='Escape'){finishITool(ITOOL.kind==='curve');return;}if(k==='Enter'){finishITool();return;}if(k==='Backspace'&&ITOOL.kind==='curve'){e.preventDefault();ITOOL.pts.pop();requestRender();return;}}
  if(k==='Escape'){if(DRAG){cancelXform();resetPointer();}else if(!$('#menu').hidden)closeMenu();else if(!$('#help').hidden)toggleHelp(false);else{selClear();onSelChange();}return;}
  if(ctrl){const map={z:e.shiftKey?'redo':'undo',y:'redo',a:'selall',i:'invert',d:'duplicate',e:'extrude',j:'join',s:'save',h:'hide',o:'open'};const id=map[k.toLowerCase()];if(id){e.preventDefault();runCmd(id);}return;}
  if(e.altKey)return;
  const vp=activeVp();
  switch(k){
    case 'Tab':e.preventDefault();runCmd('smooth');break;
    case '1':case 'F8':e.preventDefault();setMode('object');break;
    case '2':case 'F9':e.preventDefault();setMode('vertex');break;
    case '3':case 'F10':e.preventDefault();setMode('edge');break;
    case '4':case 'F11':e.preventDefault();setMode('face');break;
    case 'q':case 'Q':setTool('select');break;case 'w':case 'W':setTool('move');break;case 'e':case 'E':setTool('rotate');break;case 'r':case 'R':setTool('scale');break;case 'g':case 'G':setTool('gumball');break;
    case 'f':case 'F':runCmd('zs');break;case 'a':case 'A':runCmd('zea');break;case 'k':case 'K':runCmd('clean');break;
    case 'i':case 'I':runCmd('insertloop');break;case 'l':case 'L':runCmd('loop');break;
    case 'b':case 'B':S.soft=!S.soft;refreshToolbar();requestRender();msg('Soft selection '+(S.soft?'on':'off'));break;
    case 'x':case 'X':S.snap=!S.snap;refreshToolbar();msg('Grid snap '+(S.snap?'on':'off'));break;
    case 'c':case 'C':S.showCage=!S.showCage;refreshToolbar();requestRender();break;
    case 'Delete':case 'Backspace':e.preventDefault();runCmd('delete');break;
    case '>':case '.':runCmd('grow');break;case '<':case ',':runCmd('shrink');break;
    case '?':toggleHelp();break;
    case ' ':e.preventDefault();setCmdCollapsed(false);$('#cmd').focus();break;
    case 'Enter':if(S.lastCmd){msg('Repeat: '+CMD[S.lastCmd].label);runCmd(S.lastCmd);}break;
    case 'Home':if(vp.hist.length){vp.fut.push(viewState(vp));setView(vp,vp.hist.pop());}break;
    case 'End':if(vp.fut.length){vp.hist.push(viewState(vp));setView(vp,vp.fut.pop());}break;
    case 'PageUp':navZoom(vp,1/1.15);requestRender();break;case 'PageDown':navZoom(vp,1.15);requestRender();break;
    case 'ArrowLeft':case 'ArrowRight':case 'ArrowUp':case 'ArrowDown':{e.preventDefault();const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[k];
      if(e.shiftKey||vp.proj==='ortho')navPan(vp,-d[0]*30,-d[1]*30);else navRotate(vp,d[0]*15,d[1]*15);requestRender();break;}
  }
});
