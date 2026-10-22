import * as THREE from 'three';
import { meshFlat, subdivideLevels } from '../mesh/subdivide.js';
import { meshToOBJ, parseOBJ } from './obj.js';
import { makeZip } from './zip.js';
import { meshFromTris, parseSTL, quadify } from './meshImport.js';
import { cornerNormals, writeFBX } from './fbx.js';
import { writeSTL } from './stl.js';
import { DOC, S, SEL, UNDO, addObject, isSub, isVisible, layerOf, pushUndo, restore, snapshot } from '../state/doc.js';
import { $ } from '../dom.js';
import { VPS } from '../view/viewports.js';
import { zoomBox } from '../view/navigation.js';
import { onSelChange, selClear, setMode } from '../select/selection.js';
import { msg, toast } from '../ui/messages.js';
import { activeVp, objTargets, selBBox } from '../commands/wrappers.js';
import { closeDialog, openDialog } from '../ui/menus.js';
import { escapeHtml, refreshLayers } from '../ui/layers.js';
import { refreshAll } from '../init.js';

/* ================= Files ================= */
export function pickFile(accept,cb){const inp=$('#fileIn');inp.value='';inp.accept=accept;inp.onchange=()=>{const f=inp.files[0];if(f)cb(f);};inp.click();}
async function saveFile(filename,data){
  try{if(window.claude&&window.claude.use){const dl=await window.claude.use('downloads');if(dl){await dl.save({filename,data});toast('Saved '+filename);return;}}}
  catch(e){if(e&&e.code==='declined'){toast('Download cancelled');return;}if(e&&e.code&&!['unavailable','not_granted','capability_disabled','capability_removed'].includes(e.code)){toast('Could not save: '+(e.message||e.code));return;}}
  const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);toast('Saved '+filename);}
export function saveProject(){const d=JSON.parse(snapshot());d.app='subdi';d.version=2;saveFile('model.subd.json',JSON.stringify(d));}
export function openProject(txt){try{const d=JSON.parse(txt);if(!d.objects||!d.layers)throw 0;pushUndo();restore(JSON.stringify(d),false);S.mode='object';refreshAll();VPS.forEach(v=>{if(v.rect)zoomBox(v,selBBox(false));});toast('Project opened');}catch(e){toast('That file is not a SubDi project');}}
let FBXLoader=null;
async function ensureFBX(){if(FBXLoader)return;try{({FBXLoader}=await import('three/examples/jsm/loaders/FBXLoader.js'));}catch(e){throw new Error('Could not load the FBX reader');}}
const DENSE=10000;
export async function importFile(file){
  const name=file.name,ext=(name.split('.').pop()||'').toLowerCase(),base=name.replace(/\.[^.]+$/,'');let parts=[];
  msg('Reading '+name+'…');
  try{
    if(ext==='obj'){const m=parseOBJ(await file.text());parts=[{name:base,make:()=>quadify(m),faces:m.f.length,src:m}];}
    else if(ext==='stl'){const tris=parseSTL(await file.arrayBuffer());parts=[{name:base,tris,faces:tris.length/9}];}
    else if(ext==='fbx'){const buf=await file.arrayBuffer();await ensureFBX();const grp=new FBXLoader().parse(buf,'');grp.updateMatrixWorld(true);const v=new THREE.Vector3();
      grp.traverse(ch=>{if(!ch.isMesh||!ch.geometry||!ch.geometry.attributes.position)return;const g=ch.geometry,pos=g.attributes.position,idx=g.index,arr=[];
        const get=i=>{v.fromBufferAttribute(pos,i).applyMatrix4(ch.matrixWorld);arr.push(v.x,v.y,v.z);};if(idx)for(let i=0;i<idx.count;i++)get(idx.getX(i));else for(let i=0;i<pos.count;i++)get(i);
        parts.push({name:ch.name||base,tris:new Float32Array(arr),faces:arr.length/9});});
      {const hd=new TextDecoder().decode(new Uint8Array(buf.slice(0,Math.min(buf.byteLength,4096))));parts.yup=!(hd.includes('SubDi')||hd.includes('Glasswork'));}}
    else throw 'Use an .obj, .fbx or .stl file';
    if(!parts.length)throw 'No meshes found in '+name;
  }catch(e){toast(typeof e==='string'?e:'Could not read '+name);console.error(e);return;}
  const total=parts.reduce((a,p)=>a+p.faces,0),dense=total>DENSE;
  openDialog(`<h3>Import ${escapeHtml(name)}</h3>
    <p>${parts.length} mesh${parts.length>1?'es':''} · ${total.toLocaleString()} ${ext==='obj'?'polygons':'triangles'}. Triangles are paired into quads and the result becomes the SubD control net on layer “${escapeHtml(layerOf({layer:DOC.current}).name)}”.</p>
    ${dense?`<p style="color:#b4541a"><b>This mesh is dense.</b> SubD editing is designed for light control nets (under ${DENSE.toLocaleString()} faces). Importing ${total.toLocaleString()} faces may be slow and the smooth surface will be very heavy. Continue anyway?</p>`:''}
    <label class="dchk"><input type="checkbox" id="i-yup" ${parts.yup?'checked':''}> Source is Y-up (rotate to Rhino's Z-up)</label>
    <div class="drow"><button class="btn" id="i-cancel">Cancel</button><button class="btn primary" id="i-go">${dense?'Import anyway':'Import'}</button></div>`,d=>{
    d.querySelector('#i-cancel').onclick=()=>{closeDialog();msg('Import cancelled');};
    d.querySelector('#i-go').onclick=()=>{const yup=d.querySelector('#i-yup').checked;closeDialog();msg('Converting to SubD…');
      setTimeout(()=>{try{pushUndo();const made=[];
        for(const p of parts){const m=p.tris?quadify(meshFromTris(p.tris)):p.make();if(yup)m.v=m.v.map(([x,y,z])=>[x,-z,y]);m.touch();if(m.f.length)made.push(addObject(m,p.name));}
        if(!made.length)throw 0;if(S.mode!=='object')setMode('object');selClear();made.forEach(o=>SEL.objs.add(o.id));onSelChange();refreshLayers();zoomBox(activeVp(),selBBox(true));
        const nf=made.reduce((a,o)=>a+o.mesh.f.length,0);toast(`Imported ${made.length} SubD object${made.length>1?'s':''} · ${nf.toLocaleString()} faces`);}
        catch(e){UNDO.pop();toast('Could not convert '+name);console.error(e);}},30);};});
}
function exportList(scope,level){const T=scope==='sel'?objTargets(true):DOC.objects.filter(o=>isVisible(o)&&isSub(o));
  return T.map(o=>{let P,F;if(level>0){const r=subdivideLevels(o.mesh,level);P=r.P;F=r.F;}else{P=meshFlat(o.mesh).P;F=o.mesh.f;}return {name:o.name.replace(/[^\w\-]+/g,'_'),P,F};});}
export function openExportDialog(){
  if(!DOC.objects.some(o=>isVisible(o)&&isSub(o)))return toast('No SubD to download');
  const hasSel=objTargets(true).length>0;
  openDialog(`<h3>Download</h3><p>Exports the SubD as a polygon mesh. Higher smooth levels follow the limit surface more closely.</p>
    <div class="dlab">Format</div><div class="opts">${['OBJ','FBX','STL'].map((f,i)=>`<label><input type="radio" name="x-fmt" value="${f.toLowerCase()}" ${i===0?'checked':''}>${f}</label>`).join('')}</div>
    <div class="dlab">Smooth level</div><div class="opts">${[0,1,2,3,4].map(l=>`<label><input type="radio" name="x-lvl" value="${l}" ${l===4?'checked':''}>${l===0?'Net':l}</label>`).join('')}</div>
    <div class="dlab">Objects</div><div class="opts"><label><input type="radio" name="x-scope" value="sel" ${hasSel?'checked':''} ${hasSel?'':'disabled'}>Selected</label><label><input type="radio" name="x-scope" value="all" ${hasSel?'':'checked'}>All visible</label></div>
    <div class="note" id="x-note"></div>
    <div class="drow"><button class="btn" id="x-cancel">Cancel</button><button class="btn primary" id="x-go">Download</button></div>`,d=>{
    const val=n=>d.querySelector(`input[name=${n}]:checked`).value;
    const upd=()=>{const fmt=val('x-fmt'),lvl=+val('x-lvl'),T=val('x-scope')==='sel'?objTargets(true):DOC.objects.filter(o=>isVisible(o)&&isSub(o));
      let n=0;for(const o of T){if(lvl===0)n+=fmt==='stl'?o.mesh.f.reduce((a,f)=>a+f.length-2,0):o.mesh.f.length;else{const q=o.mesh.f.reduce((a,f)=>a+f.length,0)*Math.pow(4,lvl-1);n+=fmt==='stl'?q*2:q;}}
      d.querySelector('#x-note').textContent=`${T.length} object${T.length>1?'s':''} · about ${n.toLocaleString()} ${fmt==='stl'?'triangles':'faces'}. Saved as subdi-model-${fmt}.zip containing subdi-model.${fmt} (${fmt==='stl'?'binary':fmt==='fbx'?'binary FBX 7.4, Z-up':'Z-up'}).`;};
    d.querySelectorAll('input').forEach(i=>i.onchange=upd);upd();
    d.querySelector('#x-cancel').onclick=closeDialog;
    d.querySelector('#x-go').onclick=()=>{const fmt=val('x-fmt'),lvl=+val('x-lvl'),scope=val('x-scope');closeDialog();
      const L=exportList(scope,lvl);let file;
      if(fmt==='obj'){let s='# SubDi export\n',off=0;for(const g of L){s+=meshToOBJ(g.name,g.P,g.F,off);off+=g.P.length/3;}file={name:'subdi-model.obj',text:s};}
      else if(fmt==='fbx'){file={name:'subdi-model.fbx',data:writeFBX(L.map(g=>({...g,N:cornerNormals(g.P,g.F)})))};}
      else file={name:'subdi-model.stl',data:writeSTL(L)};
      saveFile(`subdi-model-${fmt}.zip`,makeZip([file]));};});
}
