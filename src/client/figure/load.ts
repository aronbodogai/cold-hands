import * as T from 'three';
export async function load(url:string){
  const buf=url.startsWith('data:')?Uint8Array.from(atob(url.slice(url.indexOf(',')+1)),(c)=>c.charCodeAt(0)).buffer:await (await fetch(url)).arrayBuffer(); const n=new DataView(buf).getUint32(0,true);
  const h=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))); const o=4+n;
  const get=(r:any)=>{const A:any={'<f4':Float32Array,'<i2':Int16Array,'<u2':Uint16Array,'<u4':Uint32Array,'|u1':Uint8Array}[r[2] as string];return new A(buf,o+r[0],r[1]);};
  const bones:T.Bone[]=h.bones.map((b:any)=>{const x=new T.Bone();x.name=b.name;return x;});
  h.bones.forEach((b:any,i:number)=>{const p=b.parent>=0?h.bones[b.parent].at:[0,0,0];bones[i]!.position.set(b.at[0]-p[0],b.at[1]-p[1],b.at[2]-p[2]);if(b.parent>=0)bones[b.parent]!.add(bones[i]!);});
  bones[0]!.updateMatrixWorld(true); const skel=new T.Skeleton(bones);
  const geo:any={};
  for(const m of h.meshes){const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(get(m.pos),3));g.setAttribute('normal',new T.BufferAttribute(get(m.nor),3,true));g.setAttribute('uv',new T.BufferAttribute(get(m.uv),2));
    g.setAttribute('skinIndex',new T.BufferAttribute(get(m.bone),4));g.setAttribute('skinWeight',new T.BufferAttribute(get(m.wt),4,true));g.setAttribute('arr',new T.BufferAttribute(get(m.arr),1));g.setIndex(new T.BufferAttribute(get(m.idx),1));
    const P:any[]=[],N:any[]=[];
    if(Object.keys(m.morph).length){for(const k of h.morphs){const p=new Float32Array(m.n*3),q=new Float32Array(m.n*3),e=m.morph[k];
      if(e){const on=get(e[0]),dp=get(e[1]),dn=get(e[2]);for(let i=0;i<on.length;i++)for(let c=0;c<3;c++){p[on[i]*3+c]=dp[i*3+c]/8000;q[on[i]*3+c]=dn[i*3+c]/16000;}}
      P.push(new T.BufferAttribute(p,3));N.push(new T.BufferAttribute(q,3));}
      g.morphAttributes.position=P;g.morphAttributes.normal=N;g.morphTargetsRelative=true;}
    geo[m.name]=g;}
  return {geo,bones,skel,morphs:h.morphs as string[],eye:h.eye as number[][]};
}
