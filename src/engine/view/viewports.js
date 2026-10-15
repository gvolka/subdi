import * as THREE from 'three';
import { D2R, vadd, vcross, vdot, vmul, vnorm, vsub } from '../math/vec.js';
import { layoutLabels, requestRender } from './render.js';

/* ================= Viewports & cameras ================= */
export const VPS=[
  {name:'Top',proj:'ortho',yaw:90,pitch:-90,target:[0,0,0],dist:20,halfH:6,display:'wire',cplane:'XY'},
  {name:'Perspective',proj:'persp',yaw:58,pitch:-26,target:[0,0,1],dist:13,halfH:6,display:'shaded',cplane:'XY'},
  {name:'Front',proj:'ortho',yaw:90,pitch:0,target:[0,0,1],dist:20,halfH:6,display:'wire',cplane:'XZ'},
  {name:'Right',proj:'ortho',yaw:180,pitch:0,target:[0,0,1],dist:20,halfH:6,display:'wire',cplane:'YZ'}];
VPS.forEach(v=>{v.hist=[];v.fut=[];});
export const PRESETS={Top:[90,-90,'XY'],Bottom:[90,90,'XY'],Front:[90,0,'XZ'],Back:[-90,0,'XZ'],Right:[180,0,'YZ'],Left:[0,0,'YZ']};
export const DISPLAYS=[['shaded','Shaded'],['clean','Clean'],['ghost','Ghosted'],['wire','Wireframe'],['xray','X-Ray']];
function basis(vp){const y=vp.yaw*D2R,p=vp.pitch*D2R;const f=[Math.cos(p)*Math.cos(y),Math.cos(p)*Math.sin(y),Math.sin(p)];const r=[Math.sin(y),-Math.cos(y),0];return {f,r,u:vcross(r,f)};}
export function updateCam(vp){
  const b=basis(vp),r=vp.rect,asp=r.w/Math.max(r.h,1);let cam,eye;
  if(vp.proj==='persp'){cam=vp.pcam||(vp.pcam=new THREE.PerspectiveCamera(40,1,.01,1e5));cam.aspect=asp;cam.near=Math.max(vp.dist*0.002,0.0005);cam.far=vp.dist*300+5000;eye=vsub(vp.target,vmul(b.f,vp.dist));}
  else{cam=vp.ocam||(vp.ocam=new THREE.OrthographicCamera());const h=vp.halfH;cam.left=-h*asp;cam.right=h*asp;cam.top=h;cam.bottom=-h;cam.near=1;cam.far=4000;eye=vsub(vp.target,vmul(b.f,2000));}
  cam.position.set(eye[0],eye[1],eye[2]);
  cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...b.r),new THREE.Vector3(...b.u),new THREE.Vector3(-b.f[0],-b.f[1],-b.f[2])));
  cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
  vp.cam=cam;vp.b=b;vp.eye=eye;vp.asp=asp;vp.m=new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).elements;
}
export function project(vp,p){const e=vp.m,x=e[0]*p[0]+e[4]*p[1]+e[8]*p[2]+e[12],y=e[1]*p[0]+e[5]*p[1]+e[9]*p[2]+e[13],w=e[3]*p[0]+e[7]*p[1]+e[11]*p[2]+e[15];
  if(w<=1e-7)return null;const r=vp.rect;return [r.x+(x/w+1)/2*r.w,r.y+(1-y/w)/2*r.h,vdot(vsub(p,vp.eye),vp.b.f)];}
export function vpRay(vp,sx,sy){const r=vp.rect,nx=(sx-r.x)/r.w*2-1,ny=1-(sy-r.y)/r.h*2,b=vp.b;
  if(vp.proj==='persp'){const t=Math.tan(20*D2R);return {o:vp.eye,d:vnorm(vadd(b.f,vadd(vmul(b.r,nx*t*vp.asp),vmul(b.u,ny*t))))};}
  return {o:vadd(vp.eye,vadd(vmul(b.r,nx*vp.halfH*vp.asp),vmul(b.u,ny*vp.halfH))),d:b.f};}
export function wpp(vp,p){if(vp.proj==='persp'){const d=Math.max(vdot(vsub(p,vp.eye),vp.b.f),1e-3);return 2*d*Math.tan(20*D2R)/vp.rect.h;}return 2*vp.halfH/vp.rect.h;}
export function planeHit(vp,sx,sy,c,n){const {o,d}=vpRay(vp,sx,sy);const den=vdot(d,n);if(Math.abs(den)<1e-6)return null;const t=vdot(vsub(c,o),n)/den;if(vp.proj==='persp'&&t<0)return null;return vadd(o,vmul(d,t));}
export function axisParam(vp,sx,sy,c,a){const {o,d}=vpRay(vp,sx,sy);const w0=vsub(c,o),b=vdot(a,d),e=vdot(a,w0),f=vdot(d,w0),den=1-b*b;if(den<1e-6)return null;return (b*f-e)/den;}
export function cplaneN(vp){return vp.cplane==='XY'?[0,0,1]:vp.cplane==='XZ'?[0,1,0]:[1,0,0];}
export const viewState=vp=>({yaw:vp.yaw,pitch:vp.pitch,target:vp.target.slice(),dist:vp.dist,halfH:vp.halfH,proj:vp.proj,name:vp.name,cplane:vp.cplane});
export function pushView(vp){vp.hist.push(viewState(vp));if(vp.hist.length>50)vp.hist.shift();vp.fut.length=0;}
export function setView(vp,s){Object.assign(vp,JSON.parse(JSON.stringify(s)));layoutLabels();requestRender();}
