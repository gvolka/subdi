import { D2R, clamp, vadd, vlen, vlerp, vmul, vsub } from '../math/vec.js';
import { PRESETS, planeHit, updateCam, wpp } from './viewports.js';
import { layoutLabels, requestRender } from './render.js';

/* ---------- navigation (Rhino style) ---------- */
export function navRotate(vp,dx,dy){vp.yaw-=dx*0.35;vp.pitch=clamp(vp.pitch-dy*0.35,-90,90);if(vp.proj==='persp')vp.pitch=clamp(vp.pitch,-89.5,89.5);
  if(vp.proj==='ortho'&&!/\*$/.test(vp.name)&&PRESETS[vp.name])vp.name+='*';layoutLabels();}
export function navPan(vp,dx,dy){const k=wpp(vp,vp.target);vp.target=vadd(vp.target,vadd(vmul(vp.b.r,-dx*k),vmul(vp.b.u,dy*k)));}
export function navZoom(vp,f){if(vp.proj==='persp')vp.dist=clamp(vp.dist*f,0.01,1e5);else vp.halfH=clamp(vp.halfH*f,0.005,1e5);}
export function zoomAt(vp,sx,sy,f){updateCam(vp);const P=planeHit(vp,sx,sy,vp.target,vp.b.f)||vp.target;vp.target=vadd(P,vmul(vsub(vp.target,P),f));navZoom(vp,f);}
export function zoomBox(vp,bb){
  if(!bb)return;const c=vlerp(bb.mn,bb.mx,.5);const rad=Math.max(vlen(vsub(bb.mx,bb.mn))/2,0.2);updateCam(vp);
  vp.target=c;const a=Math.min(1,vp.asp);if(vp.proj==='persp')vp.dist=rad/Math.sin(20*D2R*a)*1.08;else vp.halfH=rad*1.12/a;requestRender();}
