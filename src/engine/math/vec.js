/* ================= Vector helpers ================= */
export const vadd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const vsub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const vmul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
export const vdot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const vcross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const vlen=a=>Math.hypot(a[0],a[1],a[2]);
export const vnorm=a=>{const l=vlen(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const vlerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
export const vdist2=(a,b)=>{const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];return x*x+y*y+z*z;};
export const ekey=(a,b)=>a<b?a+','+b:b+','+a;
export const eparse=k=>{const i=k.indexOf(',');return [+k.slice(0,i),+k.slice(i+1)];};
export const D2R=Math.PI/180;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function newell(pts){let x=0,y=0,z=0;const n=pts.length;for(let i=0;i<n;i++){const a=pts[i],b=pts[(i+1)%n];x+=(a[1]-b[1])*(a[2]+b[2]);y+=(a[2]-b[2])*(a[0]+b[0]);z+=(a[0]-b[0])*(a[1]+b[1]);}return [x,y,z];}
export function rotateAxis(p,c,axis,ang){ // Rodrigues
  const v=vsub(p,c),k=axis,cs=Math.cos(ang),sn=Math.sin(ang);
  const kv=vcross(k,v),kd=vdot(k,v);
  return vadd(c,[v[0]*cs+kv[0]*sn+k[0]*kd*(1-cs),v[1]*cs+kv[1]*sn+k[1]*kd*(1-cs),v[2]*cs+kv[2]*sn+k[2]*kd*(1-cs)]);
}
