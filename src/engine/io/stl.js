import { vcross, vnorm, vsub } from '../math/vec.js';

export function writeSTL(list){let n=0;for(const g of list)for(const f of g.F)n+=f.length-2;const b=new ArrayBuffer(84+n*50),d=new DataView(b);
  new TextEncoder().encode('SubDi binary STL').forEach((c,i)=>d.setUint8(i,c));d.setUint32(80,n,true);let o=84;
  for(const g of list){const P=g.P,p=i=>[P[i*3],P[i*3+1],P[i*3+2]];for(const f of g.F)for(let k=1;k<f.length-1;k++){const a=p(f[0]),b2=p(f[k]),c=p(f[k+1]);const nn=vnorm(vcross(vsub(b2,a),vsub(c,a)));
    for(const v of [nn,a,b2,c])for(const x of v){d.setFloat32(o,x,true);o+=4;}d.setUint16(o,0,true);o+=2;}}
  return new Uint8Array(b);}
