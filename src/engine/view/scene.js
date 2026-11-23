import * as THREE from 'three';
import { $ } from '../dom.js';

/* ================= three.js scene ================= */
export const host=$('#view');
export const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setClearColor(0xffffff,0);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.VSMShadowMap;
renderer.domElement.setAttribute('aria-hidden','true');host.appendChild(renderer.domElement);
export const ov=document.createElement('canvas');ov.id='ov';ov.setAttribute('role','img');ov.setAttribute('aria-label','Model view. Use the toolbar, the ribbon or the command line to model; press ? for controls.');host.appendChild(ov);
export const ctx=ov.getContext('2d');
export const scene=new THREE.Scene();
export const hemi=new THREE.HemisphereLight(0xf6f8ff,0x6d7380,0.62);scene.add(hemi);
export const keyL=new THREE.DirectionalLight(0xffffff,0.78);scene.add(keyL);scene.add(keyL.target);
keyL.shadow.mapSize.set(2048,2048);keyL.shadow.radius=14;keyL.shadow.bias=-0.0006;
export const rimL=new THREE.DirectionalLight(0xdfe8ff,0.32);scene.add(rimL);scene.add(rimL.target);
export const fillL=new THREE.DirectionalLight(0xffffff,0);scene.add(fillL);scene.add(fillL.target);
export const ground=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShadowMaterial({opacity:.16}));ground.receiveShadow=true;ground.visible=false;ground.renderOrder=-1;scene.add(ground);
export const CLEAN_MAT=new THREE.MeshStandardMaterial({color:0xf7f8fa,roughness:.92,metalness:0,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});

/* ---------- grids (Rhino construction planes) ---------- */
export const GRIDS={};
export function buildGrids(){
  for(const k in GRIDS){scene.remove(GRIDS[k]);GRIDS[k].traverse(c=>{if(c.geometry)c.geometry.dispose();});}
  const minC=0xe9ecf1,majC=0xd5dae2,N=50;
  const mk=(plane,cu,cv)=>{const g=new THREE.Group();const P=(u,v)=>plane==='XY'?[u,v,0]:plane==='XZ'?[u,0,v]:[0,u,v];
    const mi=[],ma=[];for(let i=-N;i<=N;i++){if(i===0)continue;const a=i%5===0?ma:mi;a.push(...P(i,-N),...P(i,N),...P(-N,i),...P(N,i));}
    const L=(arr,c,o)=>{const ge=new THREE.BufferGeometry();ge.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));const l=new THREE.LineSegments(ge,new THREE.LineBasicMaterial({color:c,transparent:true,opacity:o,depthWrite:false}));l.renderOrder=-2;return l;};
    g.add(L(mi,minC,1),L(ma,majC,1));
    g.add(L([...P(0,0),...P(N,0)],cu,.75),L([...P(0,0),...P(0,N)],cv,.75),L([...P(-N,0),...P(0,0)],majC,1),L([...P(0,-N),...P(0,0)],majC,1));
    scene.add(g);return g;};
  GRIDS.XY=mk('XY',0xe0464c,0x2fae66);GRIDS.XZ=mk('XZ',0xe0464c,0x3b7fe6);GRIDS.YZ=mk('YZ',0x2fae66,0x3b7fe6);
}
