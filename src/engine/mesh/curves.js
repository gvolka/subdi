import { D2R, clamp, rotateAxis, vadd, vcross, vdist2, vdot, vlen, vlerp, vmul, vnorm, vsub } from '../math/vec.js';
import { Mesh } from './Mesh.js';
import { Ops } from './ops.js';

/* ================= Curves (interpolated, centripetal Catmull-Rom) ================= */
export function sampleCurve(P,closed,seg=16){
  const n=P.length;if(n<2)return P.map(p=>p.slice());const out=[];
  const get=i=>{if(closed)return P[((i%n)+n)%n];if(i<0)return vsub(vmul(P[0],2),P[1]);if(i>=n)return vsub(vmul(P[n-1],2),P[n-2]);return P[i];};
  const spans=closed?n:n-1;
  for(let s=0;s<spans;s++){const p0=get(s-1),p1=get(s),p2=get(s+1),p3=get(s+2);
    const t01=Math.pow(Math.max(vlen(vsub(p1,p0)),1e-9),.5),t12=Math.pow(Math.max(vlen(vsub(p2,p1)),1e-9),.5),t23=Math.pow(Math.max(vlen(vsub(p3,p2)),1e-9),.5);
    const m1=vmul(vadd(vsub(vmul(vsub(p1,p0),1/t01),vmul(vsub(p2,p0),1/(t01+t12))),vmul(vsub(p2,p1),1/t12)),t12);
    const m2=vmul(vadd(vsub(vmul(vsub(p2,p1),1/t12),vmul(vsub(p3,p1),1/(t12+t23))),vmul(vsub(p3,p2),1/t23)),t12);
    for(let k=0;k<seg;k++){const t=k/seg,t2=t*t,t3=t2*t;const h00=2*t3-3*t2+1,h10=t3-2*t2+t,h01=-2*t3+3*t2,h11=t3-t2;
      out.push(vadd(vadd(vmul(p1,h00),vmul(m1,h10)),vadd(vmul(p2,h01),vmul(m2,h11))));}}
  if(!closed)out.push(P[n-1].slice());return out;
}
function resampleCurve(P,closed,N){ // N points evenly by arc length (closed: N distinct points)
  const d=sampleCurve(P,closed,24);if(closed)d.push(d[0]);const L=[0];for(let i=1;i<d.length;i++)L.push(L[i-1]+vlen(vsub(d[i],d[i-1])));
  const tot=L[L.length-1]||1,out=[],cnt=closed?N:N-1;let j=0;
  for(let k=0;k<(closed?N:N);k++){const s=tot*k/cnt;while(j<L.length-2&&L[j+1]<s)j++;const t=(s-L[j])/((L[j+1]-L[j])||1);out.push(vlerp(d[j],d[j+1],clamp(t,0,1)));}
  return out;
}
function gridMesh(rows,closedU,closedV){ // rows[i][j] points; i along U, j along V
  const nu=rows.length,nv=rows[0].length,v=[],f=[];rows.forEach(r=>r.forEach(p=>v.push(p.slice())));const id=(i,j)=>(i%nu)*nv+(j%nv);
  for(let i=0;i<(closedU?nu:nu-1);i++)for(let j=0;j<(closedV?nv:nv-1);j++)f.push([id(i,j),id(i+1,j),id(i+1,j+1),id(i,j+1)]);
  const m=new Mesh(v,f);return m;
}
export const CurveOps={
  loft(curves){ // curves: [{pts,closed}]
    const closed=curves.every(c=>c.closed);const N=Math.max(6,...curves.map(c=>c.pts.length*2));
    let secs=curves.map(c=>resampleCurve(c.pts,closed,N));
    for(let k=1;k<secs.length;k++){const prev=secs[k-1];let best=null,bd=Infinity;
      for(const s of [secs[k],secs[k].slice().reverse()]){const offs=closed?N:1;for(let o=0;o<offs;o++){let d=0;for(let i=0;i<N;i++)d+=vdist2(prev[i],s[(i+o)%N]);if(d<bd){bd=d;best=s.map((_,i)=>s[(i+o)%N]);}}}
      secs[k]=best;}
    const m=gridMesh(secs,false,closed);Ops.weld(m,null,1e-7);return m;},
  sweep(rail,prof){
    const RN=Math.max(6,rail.pts.length*3),R=resampleCurve(rail.pts,rail.closed,RN);
    const PN=Math.max(4,prof.pts.length*2),Pp=resampleCurve(prof.pts,prof.closed,PN);
    const tan=i=>{const n=R.length;if(rail.closed)return vnorm(vsub(R[(i+1)%n],R[(i-1+n)%n]));return vnorm(vsub(R[Math.min(i+1,n-1)],R[Math.max(i-1,0)]));};
    let T=tan(0),up=Math.abs(T[2])<0.95?[0,0,1]:[1,0,0],N=vnorm(vcross(T,up)),B=vcross(T,N);
    const loc=Pp.map(p=>{const q=vsub(p,R[0]);return [vdot(q,N),vdot(q,B),vdot(q,T)];});
    const rows=[];for(let i=0;i<R.length;i++){if(i){T=tan(i);N=vnorm(vsub(N,vmul(T,vdot(N,T))));B=vcross(T,N);}
      rows.push(loc.map(([a,b,c])=>vadd(R[i],vadd(vadd(vmul(N,a),vmul(B,b)),vmul(T,c)))));}
    const m=gridMesh(rows,rail.closed,prof.closed);Ops.weld(m,null,1e-7);return m;},
  revolve(prof,axis,segs,angle){
    const a=vnorm(axis),full=Math.abs(angle-360)<1e-6,PN=Math.max(4,prof.pts.length*2),Pp=resampleCurve(prof.pts,prof.closed,PN);
    const n=full?segs:segs+1,rows=[];for(let i=0;i<n;i++){const th=angle*D2R*i/segs;rows.push(Pp.map(p=>rotateAxis(p,[0,0,0],a,th)));}
    const m=gridMesh(rows,full,prof.closed);const bb=m.bbox();Ops.weld(m,null,Math.max(vlen(vsub(bb.mx,bb.mn))*1e-5,1e-7));
    // revolve outward-facing: flip if normals point at the axis on average
    let s=0;m.f.forEach((f,i)=>{const c=m.faceCenter(i),r=vsub(c,vmul(a,vdot(c,a)));s+=vdot(m.faceNormal(i),r);});if(s<0)Ops.flip(m,null);
    return m;},
};
