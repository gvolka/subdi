import { ekey, eparse } from '../math/vec.js';
import { Ops } from '../mesh/ops.js';
import { CurveOps } from '../mesh/curves.js';
import { AX, DOC, S, SEL, addObject, isPickable, markDirty, newDoc, objById, pushUndo, redo, removeObject, restore, snapshot, undo } from '../state/doc.js';
import { VPS } from '../view/viewports.js';
import { zoomBox } from '../view/navigation.js';
import { layout, layoutLabels, requestRender } from '../view/render.js';
import { onSelChange, sanitizeSel, selClear, selSummary, setMode } from '../select/selection.js';
import { C3, msg, toast } from '../ui/messages.js';
import { activeVp, bridge, compOp, compTargets, creaseEdges, create, deleteMixed, errText, finishOp, growShrink, invertSel, objOp, objTargets, selBBox, selOp, selectAll, stitch } from './wrappers.js';
import { openMirrorDialog, openRevolveDialog } from './dialogs.js';
import { ITOOL, finishITool, startITool } from '../tools/interactive.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { toggleHelp } from '../ui/menus.js';
import { addLayer, refreshLayers } from '../ui/layers.js';
import { importFile, openExportDialog, openProject, pickFile, saveProject } from '../io/files.js';
import { refreshAll } from '../init.js';

/* ================= Command registry ================= */
export const CMD={};
function C(id,label,run,opt={}){CMD[id]={id,label,run,...opt};}
const anySub=s=>s.v+s.e+s.f>0;
['Box','Sphere','Cylinder','Cone','Torus','Plane'].forEach(k=>C(k.toLowerCase(),'SubD '+k,()=>create(k),{alias:['subd'+k.toLowerCase()]}));
C('extrude','Extrude',()=>{const s=selSummary();
  if(s.f){if(compOp('Extruded faces',(m,c)=>C3(null,null,Ops.extrudeFaces(m,c.f,S.extrude,S.indiv)),c=>c.f.size)){if(S.tool==='select')S.tool='gumball';S.orient='normal';refreshToolbar();requestRender();}}
  else compOp('Extruded edges',(m,c)=>{const r=Ops.extrudeEdges(m,c.e,S.extrude);if(!r)throw 'Extrude works on faces or open (border) edges';return C3(null,r);},c=>c.e.size);},
  {key:'Ctrl+E',alias:['extrudesubd'],avail:s=>s.f>0||s.bE>0,why:'Select faces or open border edges'});
C('inset','Inset',()=>compOp('Inset faces',(m,c)=>C3(null,null,Ops.inset(m,c.f,S.inset)),c=>c.f.size),{alias:['insetsubd'],avail:s=>s.f>0,why:'Select faces'});
C('poke','SubD',()=>compOp('Poked faces',(m,c)=>C3(null,null,Ops.poke(m,c.f)),c=>c.f.size),{alias:['poke'],tip:'SubD (poke) — split each face around a centre point',avail:s=>s.f>0,why:'Select faces'});
C('bridge','Bridge',bridge,{alias:['bridgesubd'],avail:s=>s.f===2||s.bE>=2,why:'Select two faces (on one or two objects) or two open border edges'});
C('insertloop','Insert Loop',()=>compOp('Inserted edge loop',(m,c)=>{const out=new Set();for(const k of c.e){if(!m.topo().emap.has(k))continue;const r=Ops.insertLoop(m,k);if(r)r.forEach(x=>out.add(x));}if(!out.size)throw 'No quad ring runs through that edge';return C3(null,out);},c=>c.e.size),{key:'I',alias:['insertedge','insertedgeloop'],avail:s=>s.e>0,why:'Select an edge'});
C('fill','Fill Hole',()=>{const s=selSummary();if(s.bE)compOp('Filled hole',(m,c)=>{const r=Ops.fillHoles(m,c.e);if(!r)throw 'Select an edge on an open border';return C3(null,null,r);},c=>c.e.size);
  else objOp('Filled all holes',T=>T.forEach(o=>Ops.fillHoles(o.mesh,null)));},{alias:['fillsubd','fillhole'],avail:s=>s.bE>0||s.objs>0,why:'Select a border edge or an object'});
C('merge','Merge',()=>{const s=selSummary();
  if(s.f>=2)compOp('Merged faces',(m,c)=>{if(c.f.size<2)return;Ops.mergeFaces(m,c.f);return C3();},c=>c.f.size>=2);
  else compOp('Merged points',(m,c)=>{if(c.v.size<2)throw 'Select two or more points';return C3(Ops.mergeGroups(m,[[...c.v]]));},c=>c.v.size);},
  {alias:['mergeverts','mergetocenter','mergefaces','mergeallfaces'],tip:'Merge points to their centre, or merge adjacent faces into one',avail:s=>s.v>=2||s.f>=2,why:'Select two or more points, or adjacent faces'});
C('collapse','Collapse',()=>compOp('Collapsed',(m,c)=>{const p=[...c.e].map(eparse);c.f.forEach(f=>m.f[f].forEach((v,i)=>{if(i)p.push([m.f[f][0],v]);}));Ops.mergeGroups(m,Ops.unionGroups(m.v.length,p));return C3();},c=>c.e.size||c.f.size),{avail:s=>s.e>0||s.f>0,why:'Select edges or faces'});
C('weld','Weld',()=>{const s=selSummary();if(s.v>=2)compOp('Welded points',(m,c)=>{const r=Ops.weld(m,c.v,S.weldTol);if(!r)throw `No points closer than ${S.weldTol}`;return C3(r);},c=>c.v.size);
  else objOp('Welded coincident points',T=>T.forEach(o=>Ops.weld(o.mesh,null,S.weldTol)));},{avail:s=>s.v>=2||s.objs>0,why:'Select points or an object'});
C('connect','Connect',()=>compOp('Connected points',(m,c)=>{const r=Ops.connect(m,c.v);if(!r)throw 'Pick two non-adjacent points on the same face';return C3(r);},c=>c.v.size),{avail:s=>s.v>=2,why:'Select two points on one face'});
C('crease','Crease',()=>{const s=selSummary();const snap=snapshot();let n=0;
  for(const o of objTargets())o.mesh.topo().edges.forEach(([a,b])=>{o.mesh.creases.add(ekey(a,b));n++;markDirty(o);});
  for(const [o,c] of compTargets()){creaseEdges(o.mesh,c).forEach(k=>{o.mesh.creases.add(k);n++;});markDirty(o);}
  if(!n){toast('No edges to crease');return;}finishOp(snap,`Creased ${n} edge${n>1?'s':''}`);},{alias:['creasesubd'],avail:s=>s.e>0||s.f>0||s.v>=2||s.objs>0,why:'Select edges, faces, points or objects'});
C('uncrease','Uncrease',()=>{const snap=snapshot();let n=0;
  for(const o of objTargets()){n+=o.mesh.creases.size;o.mesh.creases.clear();markDirty(o);}
  for(const [o,c] of compTargets()){creaseEdges(o.mesh,c).forEach(k=>{if(o.mesh.creases.delete(k))n++;});markDirty(o);}
  finishOp(snap,`Removed ${n} crease${n===1?'':'s'}`);},{alias:['removecrease'],avail:s=>s.e>0||s.f>0||s.v>=2||s.objs>0,why:'Select edges, faces, points or objects'});
C('flip','Flip',()=>{const snap=snapshot();objTargets().forEach(o=>{Ops.flip(o.mesh,null);markDirty(o);});compTargets().forEach(([o,c])=>{if(c.f.size){Ops.flip(o.mesh,c.f);markDirty(o);}});finishOp(snap,'Flipped normals');},
  {alias:['dir','flipnormals'],avail:s=>s.f>0||s.objs>0,why:'Select faces or objects'});
C('delete','Delete',()=>{const snap=snapshot();objTargets(false,true).forEach(removeObject);
  for(const [id,c] of [...SEL.comps]){const o=objById(id);if(!o||!o.curve||!c.v.size)continue;o.mesh.v=o.mesh.v.filter((_,i)=>!c.v.has(i));SEL.comps.delete(id);if(o.mesh.v.length<2)removeObject(o);else markDirty(o);}
  try{for(const [o,c] of compTargets()){deleteMixed(o.mesh,c);SEL.comps.delete(o.id);markDirty(o);}}catch(e){restore(snap);toast(errText(e));return;}
  finishOp(snap,'Deleted');},{key:'Del',avail:s=>s.objs+s.v+s.e+s.f+s.crv+s.cv>0,why:'Select something to delete'});
function extractFaces(keep){const T=compTargets().filter(([o,c])=>c.f.size);if(!T.length)return toast('Select faces first');pushUndo();const made=[];
  for(const [o,c] of T){const sub=Ops.subMesh(o.mesh,[...c.f]);made.push(addObject(sub,o.name+(keep?' copy':' part'),o.layer));if(!keep){Ops.deleteFaces(o.mesh,c.f);markDirty(o);}}
  for(const o of [...DOC.objects])if(!o.mesh.f.length)removeObject(o);
  selClear();made.forEach(o=>SEL.objs.add(o.id));setMode('object');onSelChange();refreshLayers();msg(keep?'Duplicated faces as a new object':'Extracted faces to a new object');}
C('extract','Extract Faces',()=>extractFaces(false),{alias:['extractsubdface'],avail:s=>s.f>0,why:'Select faces'});
C('duplicate','Duplicate',()=>{const T=objTargets(false,true);if(T.length){pushUndo();const n=T.map(o=>addObject(o.mesh.clone(),o.name+' copy',o.layer,o.curve?{...o.curve}:null));selClear();n.forEach(o=>SEL.objs.add(o.id));onSelChange();refreshLayers();msg('Duplicated in place — drag the gumball to move');}else extractFaces(true);},
  {key:'Ctrl+D',alias:['copy','copyinplace'],avail:s=>s.objs+s.crv>0||s.f>0,why:'Select objects or faces'});
C('join','Join',()=>objOp('',T=>{const base=T[0];const r=Ops.joinWeld(T.map(o=>o.mesh),Math.max(S.weldTol,1e-6));base.mesh=r.mesh;T.slice(1).forEach(removeObject);
  msg(r.welded?`Joined ${T.length} SubDs — ${r.welded} matching edge point${r.welded>1?'s':''} welded`:`Joined ${T.length} SubDs (no touching edges to weld)`);},2),{key:'Ctrl+J',tip:'Join SubDs, welding edges that touch',avail:s=>s.objs>=2,why:'Select two or more SubDs'});
C('explode','Explode',()=>objOp('',T=>{let n=0;for(const o of T){const pcs=Ops.explodePieces(o.mesh);if(pcs.length<2)continue;pcs.slice(1).forEach((fs,i)=>{addObject(Ops.subMesh(o.mesh,fs),`${o.name} ${i+2}`,o.layer);n++;});o.mesh=Ops.subMesh(o.mesh,pcs[0]);}
  if(!n)throw 'Nothing to explode';msg(`Exploded into ${n+T.length} SubDs`);}),{tip:'Explode — split at creases (or into single faces when there are no creases)',avail:s=>s.objs>0,why:'Select a SubD'});
C('stitch','Stitch',stitch,{tip:'Stitch — weld two open edge chains (or two points) together, across objects too',avail:s=>s.v===2||s.bE>=2,why:'Select two points, or the open edges of two borders'});
C('cut','Cut',()=>startITool('cut'),{alias:['insertpoint','multicut','knife'],tip:'Cut — click edges to insert points; consecutive points split the face',avail:()=>DOC.objects.some(o=>isPickable(o)&&!o.curve),why:'Create a SubD first'});
C('offset','Offset',()=>objOp('',T=>{T.forEach(o=>{const r=Ops.offsetMesh(o.mesh,S.offset,S.offSolid);if(S.offSolid)o.mesh=r;else addObject(r,o.name+' offset',o.layer);});msg(S.offSolid?`Thickened by ${S.offset}`:`Offset copy at ${S.offset}`);},1,true),
  {alias:['offsetsubd','thicken'],tip:'Offset — copy or thicken by the distance in Properties',avail:s=>s.objs>0||s.compObjs>0,why:'Select a SubD'});
C('mirror','Mirror',openMirrorDialog,{tip:'Mirror objects across a plane',avail:s=>s.objs+s.crv+s.compObjs>0,why:'Select objects or curves'});
export const selCurves=()=>[...SEL.objs].map(objById).filter(o=>o&&o.curve&&isPickable(o));
export const crvIn=o=>({pts:o.mesh.v,closed:o.curve.closed});
export function fromCurves(label,make){const snap=snapshot();try{const ms=make();const made=ms.map(([m,n])=>addObject(m,n));selClear();made.forEach(o=>SEL.objs.add(o.id));if(S.mode!=='object')setMode('object');finishOp(snap,label);}catch(e){restore(snap);toast(errText(e));}}
C('curve','Curve',()=>startITool('curve'),{alias:['interpcrv','interpolate','curveinterpolate'],tip:'Curve: interpolate points — click points, Enter to finish'});
C('sweep','Sweep',()=>fromCurves('SubD sweep created',()=>{const c=selCurves();if(c.length<2)throw 'Select the rail curve, then the profile curve';return [[CurveOps.sweep(crvIn(c[0]),crvIn(c[1])),'Sweep']];}),{alias:['subdsweep','sweep1'],tip:'SubD Sweep — select the rail first, then the profile',avail:s=>s.crv>=2,why:'Select a rail curve, then a profile curve'});
C('loft','Loft',()=>fromCurves('SubD loft created',()=>{const c=selCurves();if(c.length<2)throw 'Select two or more curves in order';if(new Set(c.map(x=>x.curve.closed)).size>1)throw 'Loft curves must all be open or all closed';return [[CurveOps.loft(c.map(crvIn)),'Loft']];}),{alias:['subdloft'],tip:'SubD Loft — through curves in the order you selected them',avail:s=>s.crv>=2,why:'Select two or more curves'});
C('revolve','Revolve',openRevolveDialog,{alias:['subdrevolve'],tip:'SubD Revolve — revolve curves around an axis',avail:s=>s.crv>=1,why:'Select a profile curve'});
C('separate','Separate',()=>objOp('Separated parts',T=>{let n=0;for(const o of T){const comps=Ops.components(o.mesh);if(comps.length<2)continue;
  comps.slice(1).forEach((fs,i)=>{addObject(Ops.subMesh(o.mesh,fs),`${o.name} ${i+2}`,o.layer);n++;});o.mesh=Ops.subMesh(o.mesh,comps[0]);}if(!n)throw 'Object is a single connected piece';}),{alias:['explode'],avail:s=>s.objs>0,why:'Select an object'});
C('symmetrize','Symmetrize',()=>objOp(`Symmetrized across ${AX[S.symAxis]} = 0`,T=>T.forEach(o=>{Ops.symmetrize(o.mesh,S.symAxis,Math.max(1e-4,S.weldTol));SEL.comps.delete(o.id);}),1,true),{alias:['reflect','mirror','reflectsubd'],avail:s=>s.objs>0||s.compObjs>0,why:'Select an object'});
C('subdivide','Subdivide',()=>objOp('Subdivided control net',T=>T.forEach(o=>{Ops.subdivideCage(o.mesh);SEL.comps.delete(o.id);}),1,true),{alias:['subdividesubd'],avail:s=>s.objs>0||s.compObjs>0,why:'Select an object'});
C('hide','Hide',()=>{const T=objTargets(false,true);pushUndo();T.forEach(o=>{o.hidden=true;});sanitizeSel();onSelChange();msg(`Hid ${T.length} object(s)`);},{key:'Ctrl+H',avail:s=>s.objs+s.crv>0,why:'Select objects'});
C('showall','Show All',()=>{pushUndo();DOC.objects.forEach(o=>o.hidden=false);onSelChange();msg('All objects shown');},{alias:['show'],avail:()=>DOC.objects.some(o=>o.hidden),why:'Nothing is hidden'});
C('loop','Select Loop',()=>selOp((m,c)=>{const r=new Set(c.e);c.e.forEach(k=>Ops.loopKeys(m,k).forEach(x=>r.add(x)));return C3(c.v,r,c.f);}),{key:'L',alias:['selloop'],avail:s=>s.e>0,why:'Select an edge'});
C('ring','Select Ring',()=>selOp((m,c)=>{const r=new Set(c.e);c.e.forEach(k=>Ops.ringKeys(m,k).forEach(x=>r.add(x)));return C3(c.v,r,c.f);}),{alias:['selring'],avail:s=>s.e>0,why:'Select an edge'});
C('grow','Grow Selection',()=>growShrink(true),{key:'>',alias:['selgrow'],avail:anySub,why:'Select sub-objects'});
C('shrink','Shrink Selection',()=>growShrink(false),{key:'<',alias:['selshrink'],avail:anySub,why:'Select sub-objects'});
C('invert','Invert Selection',invertSel,{key:'Ctrl+I',alias:['selinvert']});
C('selall','Select All',selectAll,{key:'Ctrl+A',alias:['selectall']});
C('selnone','Select None',()=>{selClear();onSelChange();},{key:'Esc',alias:['selectnone']});
C('zs','Zoom Selected',()=>zoomBox(activeVp(),selBBox(true)),{key:'F',alias:['zoomselected','frame']});
C('ze','Zoom Extents',()=>zoomBox(activeVp(),selBBox(false)),{alias:['zoomextents']});
C('zea','Zoom Extents All',()=>VPS.forEach(v=>{if(v.rect)zoomBox(v,selBBox(false));}),{key:'A'});
C('smooth','Smooth / Box Display',()=>{S.smooth=!S.smooth;DOC.objects.forEach(markDirty);refreshToolbar();msg(S.smooth?'Smooth SubD display':'Box (control net) display');},{key:'Tab',alias:['togglesubddisplay']});
C('clean','Clean Display',()=>{const vp=activeVp();vp.display=vp.display==='clean'?'shaded':'clean';layoutLabels();refreshToolbar();requestRender();msg(vp.display==='clean'?'Clean display (arctic lighting)':'Shaded display');},{key:'K',alias:['arctic']});
C('quad','4 Viewports',()=>{S.layout=S.layout==='quad'?'single':'quad';layout();refreshToolbar();},{alias:['4view','4views']});
C('undo','Undo',undo,{key:'Ctrl+Z'});C('redo','Redo',redo,{key:'Ctrl+Y'});
C('new','New',()=>{pushUndo();for(const o of [...DOC.objects])removeObject(o);newDoc();refreshAll();toast('New model');});
C('save','Save Project',saveProject,{key:'Ctrl+S'});
C('open','Open Project',()=>pickFile('.json,application/json',f=>f.text().then(openProject)),{key:'Ctrl+O'});
C('import','Import',()=>pickFile('.obj,.fbx,.stl',importFile),{key:'Ctrl+I',alias:['importobj','importfbx','importstl']});
C('download','Download',openExportDialog,{alias:['export','exportobj','exportfbx','exportstl']});
C('newlayer','New Layer',addLayer,{alias:['layer']});
C('help','Help',()=>toggleHelp(),{key:'?'});
C('move','Move',()=>setTool('move'),{key:'W'});C('rotate','Rotate',()=>setTool('rotate'),{key:'E'});C('scale','Scale',()=>setTool('scale'),{key:'R'});
C('gumball','Gumball',()=>setTool('gumball'),{key:'G'});C('select','Select',()=>setTool('select'),{key:'Q'});
CMD.import.key='';
export function runCmd(id){const c=CMD[id];if(!c)return false;if(ITOOL&&!['undo','redo','help','zs','ze','zea','smooth','clean','quad'].includes(id))finishITool();if(c.avail&&!c.avail(selSummary())){toast(`${c.label}: ${c.why||'not available for this selection'}`);return true;}
  if(!['undo','redo','help'].includes(id))S.lastCmd=id;c.run();return true;}
export function findCmd(name){name=name.trim().toLowerCase().replace(/^[_\-!]+/,'');if(!name)return null;const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  for(const id in CMD){const c=CMD[id];if(id===name||norm(c.label)===norm(name)||(c.alias||[]).includes(name))return id;}
  const m=Object.keys(CMD).filter(id=>id.startsWith(name)||norm(CMD[id].label).startsWith(norm(name)));return m.length===1?m[0]:null;}
export function setTool(t){S.tool=t;refreshToolbar();requestRender();msg({select:'Select',gumball:'Gumball',move:'Move',rotate:'Rotate',scale:'Scale'}[t]+' tool');}
