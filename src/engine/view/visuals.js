import * as THREE from 'three';
import { buildDisplay } from '../mesh/subdivide.js';
import { sampleCurve } from '../mesh/curves.js';
import { DOC, S, SEL, isVisible, layerOf } from '../state/doc.js';
import { CLEAN_MAT, scene } from './scene.js';

/* ---------- object visuals ---------- */
function backTint(mat){mat.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <dithering_fragment>','#include <dithering_fragment>\nif(!gl_FrontFacing) gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(0.36,0.40,0.55),0.55);');};return mat;}
function ensureVis(o){
  if(o.vis)return o.vis;
  const g=new THREE.Group();scene.add(g);
  const mk=()=>backTint(new THREE.MeshStandardMaterial({color:0xd4d9e1,roughness:.38,metalness:.06,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  const solid=mk(),ghost=mk();ghost.transparent=true;ghost.opacity=.26;ghost.depthWrite=false;
  const surf=new THREE.Mesh(new THREE.BufferGeometry(),solid);surf.userData.obj=o;surf.castShadow=true;
  const wire=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x222222,transparent:true}));
  const cage=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x3a6fe6,transparent:true,opacity:.9}));cage.renderOrder=2;
  const pts=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0x173a8c,size:6,sizeAttenuation:false}));pts.renderOrder=3;
  const fhi=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color:0xffc21a,transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));fhi.renderOrder=1;
  g.add(surf,wire,cage,pts,fhi);
  for(const m of [surf,wire,cage,pts,fhi])m.frustumCulled=false;
  return o.vis={group:g,surf,wire,cage,pts,fhi,solid,ghost};
}
export function disposeVis(v){for(const m of [v.surf,v.wire,v.cage,v.pts,v.fhi])m.geometry.dispose();for(const m of [v.solid,v.ghost,v.wire.material,v.cage.material,v.pts.material,v.fhi.material])m.dispose();}
function setAttr(g,name,arr){const a=g.getAttribute(name);if(a&&a.array.length===arr.length){a.array.set(arr);a.needsUpdate=true;}else{g.setAttribute(name,new THREE.BufferAttribute(arr,3));}}
function setGeo(g,attrs){const a0=g.getAttribute('position');if(a0&&a0.array.length!==attrs.position.length){g.dispose();for(const k in attrs)g.deleteAttribute(k);}
  for(const k in attrs)setAttr(g,k,attrs[k]);g.boundingSphere=null;g.computeBoundingSphere();}
function rebuildVis(o){
  const v=ensureVis(o);
  if(o.curve){const sp=sampleCurve(o.mesh.v,o.curve.closed,16);if(o.curve.closed&&sp.length)sp.push(sp[0]);const w=new Float32Array(Math.max(0,sp.length-1)*6);
    for(let i=0;i<sp.length-1;i++){w.set(sp[i],i*6);w.set(sp[i+1],i*6+3);}o.disp={pos:new Float32Array(0),nor:new Float32Array(0),triFace:new Int32Array(0),wire:w,P:new Float64Array(0),F:[]};
    setGeo(v.surf.geometry,{position:new Float32Array(0),normal:new Float32Array(0)});setGeo(v.wire.geometry,{position:w});setGeo(v.cage.geometry,{position:new Float32Array(0)});
    const pp=new Float32Array(o.mesh.v.length*3);o.mesh.v.forEach((p,i)=>pp.set(p,i*3));setGeo(v.pts.geometry,{position:pp});o.dirty=false;rebuildFhi(o);return;}
  const d=buildDisplay(o.mesh,S.smooth?S.level:0);o.disp=d;
  setGeo(v.surf.geometry,{position:d.pos,normal:d.nor});
  setGeo(v.wire.geometry,{position:d.wire});
  const t=o.mesh.topo(),cl=new Float32Array(t.edges.length*6);t.edges.forEach(([a,b],i)=>{cl.set(o.mesh.v[a],i*6);cl.set(o.mesh.v[b],i*6+3);});
  setGeo(v.cage.geometry,{position:cl});
  const pp=new Float32Array(o.mesh.v.length*3);o.mesh.v.forEach((p,i)=>pp.set(p,i*3));setGeo(v.pts.geometry,{position:pp});
  const l=layerOf(o),c=new THREE.Color(l.color),base=new THREE.Color(0xd4d9e1).lerp(c,.14);v.solid.color.copy(base);v.ghost.color.copy(base);
  o.dirty=false;rebuildFhi(o);
}
export function rebuildFhi(o){
  if(!o.vis||!o.disp)return;const c=SEL.comps.get(o.id);const d=o.disp;
  if(!c||!c.f.size){setGeo(o.vis.fhi.geometry,{position:new Float32Array(0)});return;}
  const s=c.f;let n=0;for(let i=0;i<d.triFace.length;i++)if(s.has(d.triFace[i]))n++;
  const a=new Float32Array(n*9);let k=0;for(let i=0;i<d.triFace.length;i++)if(s.has(d.triFace[i])){a.set(d.pos.subarray(i*9,i*9+9),k);k+=9;}
  setGeo(o.vis.fhi.geometry,{position:a});
}
export function rebuildDirty(){for(const o of DOC.objects)if(o.dirty||!o.vis)rebuildVis(o);}
export function applyDisplay(vp){
  const clean=vp.display==='clean';
  for(const o of DOC.objects){const v=o.vis;if(!v)continue;const show=isVisible(o);v.group.visible=show;if(!show)continue;
    const l=layerOf(o),md=vp.display,c=SEL.comps.get(o.id),hasC=!!(c&&(c.v.size||c.e.size||c.f.size)),comp=S.mode!=="object"||hasC;
    v.surf.visible=md!=='wire'&&!o.curve;v.surf.material=clean?CLEAN_MAT:(md==='ghost'||md==='xray')?v.ghost:v.solid;
    const selO=SEL.objs.has(o.id);
    v.wire.material.color.set(selO?'#f0b400':clean&&!o.curve?'#c4c9d2':(l.locked?'#b3b9c3':l.color));v.wire.material.opacity=clean&&!selO&&!o.curve?.8:1;
    v.cage.visible=!o.curve&&S.smooth&&(comp||S.showCage);v.cage.material.depthTest=md!=='xray';
    v.pts.visible=!!(S.mode==="vertex"||S.showCage||(c&&c.v.size>0)||(o.curve&&selO));v.pts.material.depthTest=md!=='xray';
    v.fhi.visible=true;}
}
