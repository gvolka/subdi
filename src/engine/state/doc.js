import { Mesh } from '../mesh/Mesh.js';
import { scene } from '../view/scene.js';
import { disposeVis } from '../view/visuals.js';
import { requestRender } from '../view/render.js';
import { msg } from '../ui/messages.js';
import { refreshAll } from '../init.js';

/* ================= App state ================= */
export const S={mode:'object',tool:'gumball',smooth:true,level:2,showCage:false,snap:false,grid:0.25,angle:15,sym:false,symAxis:0,
  soft:false,softR:1.5,orient:'world',extrude:0.5,offset:0.2,offSolid:true,inset:0.25,indiv:false,weldTol:0.01,layout:'single',active:1,lastCmd:null};
export let DOC=null;
// Selection: whole objects + mixed sub-objects per object (Rhino style): {v:Set<vertex>, e:Set<"a,b">, f:Set<face>}
export const SEL={objs:new Set(),comps:new Map()};
export const HOVER={handle:null,comp:null,vp:null};
export const AX=['X','Y','Z'],AXC=['#ff3b30','#28c76f','#1f7bff'];
export const TYPE={vertex:'v',edge:'e',face:'f'},TNAME={v:'vertex',e:'edge',f:'face'};
export function newDoc(){DOC={layers:[
  {id:1,name:'Default',color:'#1d2433',visible:true,locked:false},
  {id:2,name:'Layer 01',color:'#e5484d',visible:true,locked:false},
  {id:3,name:'Layer 02',color:'#2f7cf6',visible:true,locked:false},
  {id:4,name:'Layer 03',color:'#1f9d63',visible:true,locked:false}],current:1,objects:[],nid:10};}
export const objById=id=>DOC.objects.find(o=>o.id===id);
export const layerOf=o=>DOC.layers.find(l=>l.id===o.layer)||DOC.layers[0];
export const isVisible=o=>layerOf(o).visible&&!o.hidden;
export const isPickable=o=>isVisible(o)&&!layerOf(o).locked;
export function addObject(mesh,name,layer,curve){const o={id:DOC.nid++,name:name||'SubD',layer:layer||DOC.current,mesh,hidden:false,curve:curve||null,dirty:true};DOC.objects.push(o);return o;}
export function addCurve(pts,closed,name,layer){return addObject(new Mesh(pts.map(p=>p.slice()),[]),name||'Curve',layer,{closed:!!closed});}
export const isSub=o=>!o.curve;
export function removeObject(o){if(o.vis){scene.remove(o.vis.group);disposeVis(o.vis);}DOC.objects=DOC.objects.filter(x=>x!==o);SEL.objs.delete(o.id);SEL.comps.delete(o.id);}
export function markDirty(o){o.dirty=true;requestRender();}

/* ---------- undo ---------- */
export const UNDO=[],REDO=[];
export function snapshot(){return JSON.stringify({layers:DOC.layers,current:DOC.current,nid:DOC.nid,
  objects:DOC.objects.map(o=>({id:o.id,name:o.name,layer:o.layer,hidden:o.hidden,curve:o.curve||undefined,mesh:o.mesh.toJSON()})),
  mode:S.mode,sel:{objs:[...SEL.objs],comps:[...SEL.comps].map(([k,c])=>[k,{v:[...c.v],e:[...c.e],f:[...c.f]}])}});}
export function restore(str,keepSel=true){
  const d=JSON.parse(str);
  for(const o of DOC.objects)if(o.vis){scene.remove(o.vis.group);disposeVis(o.vis);}
  DOC={layers:d.layers,current:d.current,nid:d.nid,objects:d.objects.map(o=>({id:o.id,name:o.name,layer:o.layer,hidden:!!o.hidden,curve:o.curve||null,mesh:Mesh.from(o.mesh),dirty:true}))};
  SEL.objs.clear();SEL.comps.clear();
  if(keepSel&&d.sel){S.mode=d.mode||'object';d.sel.objs.forEach(i=>SEL.objs.add(i));
    d.sel.comps.forEach(([k,c])=>{if(Array.isArray(c))return;SEL.comps.set(k,{v:new Set(c.v),e:new Set(c.e),f:new Set(c.f)});});}
  refreshAll();
}
export function pushUndo(){UNDO.push(snapshot());if(UNDO.length>80)UNDO.shift();REDO.length=0;scheduleSave();}
export function undo(){if(!UNDO.length)return msg('Nothing to undo');REDO.push(snapshot());restore(UNDO.pop());msg('Undo');scheduleSave();}
export function redo(){if(!REDO.length)return msg('Nothing to redo');UNDO.push(snapshot());restore(REDO.pop());msg('Redo');scheduleSave();}
let saveT=0;export function scheduleSave(){clearTimeout(saveT);saveT=setTimeout(()=>{try{localStorage.setItem('subdi-doc',snapshot());}catch(e){}},600);}
