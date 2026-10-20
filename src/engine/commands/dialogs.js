import { clamp } from '../math/vec.js';
import { Ops } from '../mesh/ops.js';
import { CurveOps } from '../mesh/curves.js';
import { S, SEL, addObject, markDirty, snapshot } from '../state/doc.js';
import { selClear, setMode } from '../select/selection.js';
import { gizmoFrame } from '../tools/gizmo.js';
import { toast } from '../ui/messages.js';
import { finishOp, objTargets } from './wrappers.js';
import { crvIn, fromCurves, selCurves } from './registry.js';
import { closeDialog, openDialog } from '../ui/menus.js';

const radio=(name,opts,def)=>`<div class="opts">${opts.map(([v,l])=>`<label><input type="radio" name="${name}" value="${v}" ${v==def?'checked':''}>${l}</label>`).join('')}</div>`;
const rval=(d,n)=>d.querySelector(`input[name=${n}]:checked`).value;
export function openMirrorDialog(){
  const T=objTargets(true,true);if(!T.length)return toast('Select objects or curves to mirror');
  openDialog(`<h3>Mirror</h3><p>Mirror ${T.length} object${T.length>1?'s':''} across a plane.</p>
    <div class="dlab">Mirror plane</div>${radio('m-ax',[[0,'YZ (flip X)'],[1,'XZ (flip Y)'],[2,'XY (flip Z)']],S.symAxis)}
    <div class="dlab">Plane passes through</div>${radio('m-at',[['o','World origin'],['c','Selection centre']],'o')}
    <label class="dchk"><input type="checkbox" id="m-copy" checked> Keep the original (mirror a copy)</label>
    <div class="drow"><button class="btn" id="m-cancel">Cancel</button><button class="btn primary" id="m-go">Mirror</button></div>`,d=>{
    d.querySelector('#m-cancel').onclick=closeDialog;
    d.querySelector('#m-go').onclick=()=>{const ax=+rval(d,'m-ax'),at=rval(d,'m-at'),copy=d.querySelector('#m-copy').checked;closeDialog();
      const snap=snapshot();const G=gizmoFrame();const c=at==='o'||!G?[0,0,0]:G.c;const made=[];
      for(const o of T){const pts=Ops.mirrorPoints(o.mesh.v,ax,c);
        if(copy){const m=o.mesh.clone();m.v=pts;if(!o.curve)Ops.flip(m,null);made.push(addObject(m,o.name+' mirror',o.layer,o.curve?{...o.curve}:null));}
        else{o.mesh.v=pts;if(!o.curve)Ops.flip(o.mesh,null);o.mesh.touch();markDirty(o);}}
      if(made.length){selClear();made.forEach(o=>SEL.objs.add(o.id));if(S.mode!=='object')setMode('object');}
      finishOp(snap,`Mirrored across ${['YZ','XZ','XY'][ax]}`);};});}
export function openRevolveDialog(){
  const C=selCurves();if(!C.length)return toast('Select a profile curve');
  openDialog(`<h3>SubD Revolve</h3><p>Revolve ${C.length} curve${C.length>1?'s':''} around an axis through the world origin.</p>
    <div class="dlab">Axis</div>${radio('r-ax',[[0,'X'],[1,'Y'],[2,'Z']],2)}
    <div class="dlab">Segments</div>${radio('r-seg',[[4,'4'],[6,'6'],[8,'8'],[12,'12'],[16,'16']],8)}
    <div class="kv" style="padding:0"><label for="r-ang">Angle °</label><input class="fld" id="r-ang" value="360"></div>
    <div class="drow"><button class="btn" id="r-cancel">Cancel</button><button class="btn primary" id="r-go">Revolve</button></div>`,d=>{
    d.querySelector('#r-cancel').onclick=closeDialog;
    d.querySelector('#r-go').onclick=()=>{const ax=+rval(d,'r-ax'),seg=+rval(d,'r-seg'),ang=clamp(parseFloat(d.querySelector('#r-ang').value)||360,1,360);closeDialog();
      const axis=[0,0,0];axis[ax]=1;fromCurves('SubD revolve created',()=>C.map(c=>[CurveOps.revolve(crvIn(c),axis,seg,ang),'Revolve']));};});}
