import { newell, vnorm } from '../math/vec.js';

/* ================= Binary FBX 7.4 writer ================= */
class BW{constructor(){this.b=new Uint8Array(1<<16);this.d=new DataView(this.b.buffer);this.o=0;}
  need(n){if(this.o+n<=this.b.length)return;let l=this.b.length;while(this.o+n>l)l*=2;const nb=new Uint8Array(l);nb.set(this.b);this.b=nb;this.d=new DataView(nb.buffer);}
  u8(v){this.need(1);this.d.setUint8(this.o,v);this.o+=1;}u32(v){this.need(4);this.d.setUint32(this.o,v,true);this.o+=4;}i32(v){this.need(4);this.d.setInt32(this.o,v,true);this.o+=4;}
  i64(v){this.need(8);this.d.setBigInt64(this.o,BigInt(v),true);this.o+=8;}f64(v){this.need(8);this.d.setFloat64(this.o,v,true);this.o+=8;}
  bytes(a){this.need(a.length);this.b.set(a,this.o);this.o+=a.length;}out(){return this.b.slice(0,this.o);}}
const FN=(name,props=[],kids=[])=>({name,props,kids});
function fbxWriteNode(w,n){
  const st=w.o;w.u32(0);w.u32(n.props.length);w.u32(0);const nm=new TextEncoder().encode(n.name);w.u8(nm.length);w.bytes(nm);const ps=w.o;
  for(const [t,v] of n.props){w.u8(t.charCodeAt(0));
    if(t==='C')w.u8(v?1:0);else if(t==='I')w.i32(v);else if(t==='L')w.i64(v);else if(t==='D')w.f64(v);
    else if(t==='S'){const s=typeof v==='string'?new TextEncoder().encode(v):v;w.u32(s.length);w.bytes(s);}
    else if(t==='d'){w.u32(v.length);w.u32(0);w.u32(v.length*8);for(const x of v)w.f64(x);}
    else if(t==='i'){w.u32(v.length);w.u32(0);w.u32(v.length*4);for(const x of v)w.i32(x);}}
  const pl=w.o-ps;
  if(n.kids.length){for(const k of n.kids)fbxWriteNode(w,k);w.bytes(new Uint8Array(13));}
  w.d.setUint32(st,w.o,true);w.d.setUint32(st+8,pl,true);
}
function fbxName(n,cls){const a=new TextEncoder().encode(n),r=new Uint8Array(a.length+2+cls.length);r.set(a);r[a.length]=0;r[a.length+1]=1;r.set(new TextEncoder().encode(cls),a.length+2);return r;}
export function writeFBX(list){ // list: [{name,P,F,N(per-corner normals)}]
  const P70=ps=>FN('Properties70',[],ps.map(p=>FN('P',p)));
  const gs=P70([[['S','UpAxis'],['S','int'],['S','Integer'],['S',''],['I',2]],[['S','UpAxisSign'],['S','int'],['S','Integer'],['S',''],['I',1]],
    [['S','FrontAxis'],['S','int'],['S','Integer'],['S',''],['I',1]],[['S','FrontAxisSign'],['S','int'],['S','Integer'],['S',''],['I',-1]],
    [['S','CoordAxis'],['S','int'],['S','Integer'],['S',''],['I',0]],[['S','CoordAxisSign'],['S','int'],['S','Integer'],['S',''],['I',1]],
    [['S','OriginalUpAxis'],['S','int'],['S','Integer'],['S',''],['I',2]],[['S','OriginalUpAxisSign'],['S','int'],['S','Integer'],['S',''],['I',1]],
    [['S','UnitScaleFactor'],['S','double'],['S','Number'],['S',''],['D',1]],[['S','OriginalUnitScaleFactor'],['S','double'],['S','Number'],['S',''],['D',1]]]);
  const objs=[],conns=[];let id=100000;
  for(const g of list){const gid=id++,mid=id++;const pvi=[];for(const f of g.F)f.forEach((v,i)=>pvi.push(i===f.length-1?-(v+1):v));
    objs.push(FN('Geometry',[['L',gid],['S',fbxName(g.name,'Geometry')],['S','Mesh']],[
      FN('Vertices',[['d',Array.from(g.P)]]),FN('PolygonVertexIndex',[['i',pvi]]),FN('GeometryVersion',[['I',124]]),
      FN('LayerElementNormal',[['I',0]],[FN('Version',[['I',101]]),FN('Name',[['S','']]),FN('MappingInformationType',[['S','ByPolygonVertex']]),FN('ReferenceInformationType',[['S','Direct']]),FN('Normals',[['d',Array.from(g.N)]])]),
      FN('Layer',[['I',0]],[FN('Version',[['I',100]]),FN('LayerElement',[],[FN('Type',[['S','LayerElementNormal']]),FN('TypedIndex',[['I',0]])])])]));
    objs.push(FN('Model',[['L',mid],['S',fbxName(g.name,'Model')],['S','Mesh']],[FN('Version',[['I',232]]),FN('Shading',[['C',1]]),FN('Culling',[['S','CullingOff']])]));
    conns.push(FN('C',[['S','OO'],['L',gid],['L',mid]]),FN('C',[['S','OO'],['L',mid],['L',0]]));}
  const root=[FN('FBXHeaderExtension',[],[FN('FBXHeaderVersion',[['I',1003]]),FN('FBXVersion',[['I',7400]]),FN('Creator',[['S','SubDi']])]),
    FN('GlobalSettings',[],[FN('Version',[['I',1000]]),gs]),
    FN('Documents',[],[FN('Count',[['I',1]]),FN('Document',[['L',99999],['S',''],['S','Scene']],[FN('RootNode',[['L',0]])])]),
    FN('Definitions',[],[FN('Version',[['I',100]]),FN('Count',[['I',1+2*list.length]]),FN('ObjectType',[['S','GlobalSettings']],[FN('Count',[['I',1]])]),
      FN('ObjectType',[['S','Model']],[FN('Count',[['I',list.length]])]),FN('ObjectType',[['S','Geometry']],[FN('Count',[['I',list.length]])])]),
    FN('Objects',[],objs),FN('Connections',[],conns)];
  const w=new BW();w.bytes(new TextEncoder().encode('Kaydara FBX Binary  '));w.bytes(new Uint8Array([0,0x1a,0]));w.u32(7400);
  for(const n of root)fbxWriteNode(w,n);w.bytes(new Uint8Array(13));
  w.bytes(new Uint8Array([0xfa,0xbc,0xab,0x09,0xd0,0xc8,0xd4,0x66,0xb1,0x76,0xfb,0x83,0x1c,0xf7,0x26,0x7e]));w.bytes(new Uint8Array(4));
  let pad=((w.o+15)&~15)-w.o;if(pad===0)pad=16;w.bytes(new Uint8Array(pad));w.u32(7400);w.bytes(new Uint8Array(120));
  w.bytes(new Uint8Array([0xf8,0x5a,0x8c,0x6a,0xde,0xf5,0xd9,0x7e,0xec,0xe9,0x0c,0xe3,0x75,0x8f,0x29,0x0b]));
  return w.out();
}
export function cornerNormals(P,F){const nv=P.length/3,VN=new Float64Array(nv*3);
  for(const f of F){const pts=f.map(i=>[P[i*3],P[i*3+1],P[i*3+2]]);const n=newell(pts);for(const v of f){VN[v*3]+=n[0];VN[v*3+1]+=n[1];VN[v*3+2]+=n[2];}}
  const out=[];for(const f of F)for(const v of f){const n=vnorm([VN[v*3],VN[v*3+1],VN[v*3+2]]);out.push(n[0],n[1],n[2]);}return out;}
