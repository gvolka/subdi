import { vadd, vlen, vlerp, vmul, vnorm, vsub } from '../math/vec.js';
import { DOC, S, isVisible } from '../state/doc.js';
import { $ } from '../dom.js';
import { GRIDS, fillL, ground, hemi, host, keyL, ov, renderer, rimL, scene } from './scene.js';
import { applyDisplay, rebuildDirty } from './visuals.js';
import { DISPLAYS, VPS, updateCam } from './viewports.js';
import { drawOverlay } from '../tools/overlay.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { openVpMenu } from '../ui/menus.js';

/* ---------- layout ---------- */
export let W=0,H=0;const LABELS=[];
export function layout(){
  W=host.clientWidth;H=host.clientHeight;renderer.setSize(W,H,false);
  const dpr=Math.min(window.devicePixelRatio||1,2);ov.width=W*dpr;ov.height=H*dpr;
  VPS.forEach(v=>v.rect=null);
  if(S.layout==='single')VPS[S.active].rect={x:0,y:0,w:W,h:H};
  else{const w2=Math.floor(W/2),h2=Math.floor(H/2),g=1;
    VPS[0].rect={x:0,y:0,w:w2-g,h:h2-g};VPS[1].rect={x:w2+g,y:0,w:W-w2-g,h:h2-g};
    VPS[2].rect={x:0,y:h2+g,w:w2-g,h:H-h2-g};VPS[3].rect={x:w2+g,y:h2+g,w:W-w2-g,h:H-h2-g};}
  VPS.forEach(v=>{if(v.rect)updateCam(v);});layoutLabels();requestRender();
}
function safeTop(){const r=$('#ribbon').getBoundingClientRect();if(innerWidth<=760){const r2=$('#row2').getBoundingClientRect();return Math.max(r.bottom,r2.bottom)+10;}return r.bottom+10;} // on phones the curve and select rows sit under the ribbon
export function layoutLabels(){
  const st=safeTop();
  VPS.forEach((vp,i)=>{let el=LABELS[i];if(!el){el=document.createElement('button');el.className='vplabel';host.appendChild(el);LABELS[i]=el;el.dataset.tip='Click for view & display options · double-click to maximize';
      el.addEventListener('click',e=>{e.stopPropagation();openVpMenu(i,el);});
      el.addEventListener('dblclick',e=>{e.stopPropagation();toggleMax(i);});}
    if(!vp.rect){el.hidden=true;return;}el.hidden=false;
    const dm=DISPLAYS.find(d=>d[0]===vp.display)[1];
    el.textContent=`${vp.name} · ${dm} ▾`;el.classList.toggle('act',S.layout==='quad'&&i===S.active);
    const top=Math.max(vp.rect.y+10,vp.rect.y<st?st:0);el.style.left=(vp.rect.x+(vp.rect.x<20?18:10))+'px';el.style.top=top+'px';});
}
export function toggleMax(i){if(S.layout==='quad'){S.layout='single';S.active=i;}else S.layout='quad';layout();refreshToolbar();}

/* ================= Render ================= */
let needRender=false;
export function requestRender(){if(!needRender){needRender=true;requestAnimationFrame(draw);}}
function sceneBox(){const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];let any=false;
  for(const o of DOC.objects){if(!isVisible(o))continue;for(const p of o.mesh.v){any=true;for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}}}return any?{mn,mx}:null;}
function setupClean(on){
  keyL.castShadow=on;ground.visible=false;
  if(!on){hemi.intensity=.62;hemi.color.set(0xf6f8ff);hemi.groundColor.set(0x6d7380);keyL.intensity=.78;rimL.intensity=.32;fillL.intensity=0;return;}
  hemi.intensity=.84;hemi.color.set(0xffffff);hemi.groundColor.set(0xaab1bd);keyL.intensity=.62;rimL.intensity=0;fillL.intensity=.18;
  const bb=sceneBox();if(!bb)return;const c=vlerp(bb.mn,bb.mx,.5),R=Math.max(vlen(vsub(bb.mx,bb.mn))/2,1);
  keyL.position.set(...vadd(c,vmul(vnorm([.25,.35,1]),R*4)));keyL.target.position.set(...c);keyL.target.updateMatrixWorld();
  const sc=keyL.shadow.camera;sc.left=-R*1.6;sc.right=R*1.6;sc.top=R*1.6;sc.bottom=-R*1.6;sc.near=.1;sc.far=R*10;sc.updateProjectionMatrix();
  fillL.position.set(...vadd(c,vmul(vnorm([-.6,-.8,.4]),R*4)));fillL.target.position.set(...c);fillL.target.updateMatrixWorld();
  ground.visible=true;ground.position.set(c[0],c[1],bb.mn[2]-R*0.002);ground.scale.set(R*30,R*30,1);
}
function draw(){
  needRender=false;rebuildDirty();
  renderer.setScissorTest(true);
  for(const vp of VPS){if(!vp.rect)continue;updateCam(vp);const r=vp.rect;
    renderer.setViewport(r.x,H-r.y-r.h,r.w,r.h);renderer.setScissor(r.x,H-r.y-r.h,r.w,r.h);
    const clean=vp.display==='clean';
    applyDisplay(vp);for(const k in GRIDS)GRIDS[k].visible=!clean&&k===vp.cplane;
    setupClean(clean);
    if(!clean){const s=vp.proj==='persp'?vp.dist:vp.halfH*4;
      keyL.position.set(...vadd(vp.eye,vadd(vmul(vp.b.u,s*.6),vmul(vp.b.r,-s*.4))));keyL.target.position.set(...vp.target);
      rimL.position.set(...vadd(vp.target,vadd(vmul(vp.b.f,s),vmul(vp.b.r,s*.5))));rimL.target.position.set(...vp.target);
      keyL.target.updateMatrixWorld();rimL.target.updateMatrixWorld();}
    renderer.render(scene,vp.cam);}
  renderer.setScissorTest(false);
  drawOverlay();
}
