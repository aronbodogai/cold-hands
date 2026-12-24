"""Builds the person: CC0 MakeHuman body, posed skeleton data, facial shapes. Output geo.npz-like dict used by paint.py and export.py."""
import numpy as np, scipy.sparse as sp
from mh import pack
BM,B=pack('base.pack'); TM,T=pack('targets.pack')
P0=B['positions'].reshape(-1,3).astype('f8')
def dec(lo,hi,s,n):
    d=lo[s:s+n].astype(np.uint16)|(hi[s:s+n].astype(np.uint16)<<8)
    return np.cumsum(d,dtype=np.uint16).astype(np.int16).astype('f8')
def tgt(name):
    v=TM['targets'][name]; s,n=v[0],v[1]; k=v[2] if len(v)>2 else .001
    D=np.zeros_like(P0); i=np.cumsum(T['idx'][s:s+n].astype(int))
    D[i]=np.stack([dec(T[a+'lo'],T[a+'hi'],s,n) for a in 'xyz'],1)*k; return D
def mix(d): return sum(tgt(k)*w for k,w in d.items())
E='expression/units/caucasian/'
import os
SEX=os.environ.get('SEX','male')
U=f'macrodetails/universal-{SEX}-'
HUMAN={f'macrodetails/caucasian-{SEX}-young':1.,U+'young-averagemuscle-averageweight':1.,
f'macrodetails/proportions/{SEX}-young-averagemuscle-averageweight-idealproportions':.5}
def subdiv(F,n):
    e=np.concatenate([F[:,[i,(i+1)%4]] for i in range(4)]); es=np.sort(e,1)
    u,inv,cnt=np.unique(es,axis=0,return_inverse=True,return_counts=True); inv=inv.ravel(); nf=len(F); ne=len(u)
    fi=np.tile(np.arange(nf),4)
    Fm=sp.csr_matrix((np.full(nf*4,.25),(np.repeat(np.arange(nf),4),F.ravel())),(nf,n))
    Mid=sp.csr_matrix((np.full(ne*2,.5),(np.repeat(np.arange(ne),2),u.ravel())),(ne,n))
    inn=(cnt==2).astype(float)
    EF=sp.csr_matrix((np.ones(len(inv)),(inv,fi)),(ne,nf))
    Ep=sp.diags(inn*.5+(1-inn))@Mid+sp.diags(inn*.25)@EF@Fm
    val=np.bincount(F.ravel(),minlength=n).astype(float); bnd=np.zeros(n,bool); bnd[u[cnt==1].ravel()]=True
    VF=sp.csr_matrix((np.ones(nf*4),(F.ravel(),np.repeat(np.arange(nf),4))),(n,nf))
    VE=sp.csr_matrix((np.ones(ne*2),(u.ravel(),np.repeat(np.arange(ne),2))),(n,ne))
    k=np.maximum(val,1); s_=(~bnd).astype(float)
    Vi=sp.diags(s_/k**2)@VF@Fm+sp.diags(2*s_/k**2)@VE@Mid+sp.diags(s_*(k-3)/k)
    VEb=VE@sp.diags((cnt==1).astype(float)); Vb=sp.diags(bnd*.5)+sp.diags(bnd*.25)@VEb@Mid
    S=sp.vstack([Vi+Vb,Ep,Fm]).tocsr()
    E4=inv.reshape(4,nf).T+n; fc=np.arange(nf)+n+ne
    Q=np.stack([np.stack([F[:,i],E4[:,i],fc,E4[:,(i-1)%4]],1) for i in range(4)],1).reshape(-1,4)
    return S,Q
def subuv(C):  # C: faces x 4 x 2
    m=[(C[:,i]+C[:,(i+1)%4])/2 for i in range(4)]; c=C.mean(1)
    return np.stack([np.stack([C[:,i],m[i],c,m[(i-1)%4]],1) for i in range(4)],1).reshape(-1,4,2)
def normals(V,F):
    n=np.zeros_like(V); d=np.cross(V[F[:,2]]-V[F[:,0]],V[F[:,3]]-V[F[:,1]])
    for i in range(4): np.add.at(n,F[:,i],d)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def quads(a):
    assert (a['faceSizes']==4).all() if 'faceSizes' in a else True
    return a['faceVerts'].reshape(-1,4).astype(int),a['uvs'].reshape(-1,2)[a['faceUVs'].reshape(-1,4)]
def fit(meta,a,V):
    r=a['refs'].reshape(-1,3).astype(int); w=a['weights'].reshape(-1,3); o=a['offsets'].reshape(-1,3)
    s=[abs(V[q[0],i]-V[q[1],i])/q[2] if q else 1 for i,q in enumerate(meta['scale'])]
    return (V[r]*w[...,None]).sum(1)+o*np.array(s)
