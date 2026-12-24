import json,sys,heapq
from geo import *
from scipy.sparse.csgraph import dijkstra
FACE=dict(male={'nose/nose-scale-horiz-decr':.25,'chin/chin-width-incr':.25,'cheek/l-cheek-bones-incr':.35,'cheek/r-cheek-bones-incr':.35,'eyebrows/eyebrows-trans-down':.25,'head/head-fat-decr':.05,'chin/chin-prominent-incr':.2,'nose/nose-hump-incr':.15,'mouth/mouth-scale-horiz-incr':.2,'eyes/l-eye-trans-out':.1},
 female={'nose/nose-scale-horiz-decr':.35,'nose/nose-point-up':.25,'head/head-oval':.3,'cheek/l-cheek-bones-incr':.35,'cheek/r-cheek-bones-incr':.35,'chin/chin-width-decr':.2,'eyes/l-eye-scale-incr':.25,'eyes/r-eye-scale-incr':.25,'mouth/mouth-upperlip-volume-incr':.3,'mouth/mouth-lowerlip-volume-incr':.3})
H=P0+mix(HUMAN)+mix(FACE[SEX]); SC=1.
if SEX=='female':
    # Bring her to the same eye line and size, so both share the camera and the performance.
    e=lambda V,b:V[BM['joints'][b+'____head']].mean(0)
    EM,SM=np.array([0,7.28,1.25]),np.array([0,4.33,-.07]); eh=(e(H,'eye.L')+e(H,'eye.R'))/2; sh=e(H,'spine01'); SC=np.linalg.norm(EM-SM)/np.linalg.norm(eh-sh); H=(H-eh)*SC+EM; print('scale',SC)
Y='young-averagemuscle-averageweight'
def both(k,w): return {k.replace('*','l'):w,k.replace('*','r'):w}
def lr(k,w): return {E+k.replace('*','left'):w,E+k.replace('*','right'):w}
Z=mix({f'macrodetails/caucasian-{SEX}-young':-.45,f'macrodetails/caucasian-{SEX}-old':.45,U+Y:-.6,U+'old-minmuscle-minweight':.6,'head/head-fat-decr':.8,
 **both('cheek/*-cheek-volume-decr',1.1),**both('cheek/*-cheek-inner-decr',1.),**both('cheek/*-cheek-bones-incr',.7),**both('eyes/*-eye-bag-incr',.25),**both('eyes/*-eye-push2-in',.6),**both('eyes/*-eye-push1-in',.5),**both('eyes/*-eye-eyefold-concave',.7),
 'forehead/forehead-temple-decr':1.,'neck/neck-double-decr':.6,'nose/nose-volume-decr':.7,'nose/nose-point-width-decr':.5,'mouth/mouth-upperlip-height-decr':.5,'mouth/mouth-lowerlip-volume-decr':.8,'mouth/mouth-upperlip-volume-decr':.8,'mouth/mouth-laugh-lines-in':.8})
Z[H[:,1]<5.0]*=0  # the skeleton belongs to the living body; arms thin through the texture only
MORPH={'zombie':Z,'jaw':mix({E+'mouth-open':1.}),'blink':mix(lr('eye-*-closure',1.)),'wide':mix({**lr('eye-*-opened-up',1.),**lr('eyebrows-*-up',.5)}),
 'snarl':mix({E+'mouth-upward-retraction':.9,**lr('nose-*-elevation',1.),**lr('nose-*-dilatation',.6),**lr('eyebrows-*-down',1.),E+'nose-compression':.4}),
 'fear':mix({**lr('eyebrows-*-inner-up',1.),E+'mouth-retraction':.8,E+'neck-platysma':1.,E+'mouth-depression-retraction':.3}),
 'grit':mix({E+'mouth-parling':.8,E+'mouth-retraction':.8,E+'neck-platysma':.8,**lr('eyebrows-*-down',.8),**lr('eye-*-slit',.7)}),
 'smile':mix({E+'mouth-corner-puller':.8,**lr('eye-*-slit',.25)})}
MORPH={k:d*SC for k,d in MORPH.items()}
names=[b['name'] for b in BM['bones']]; par={b['name']:b['parent'] for b in BM['bones']}
KEEP=['spine02','spine01','neck01','neck03','head']+[f'{b}.{s}' for s in 'LR' for b in ['clavicle','upperarm01','lowerarm01','lowerarm02','wrist']+[f'finger{i}-{j}' for i in range(1,6) for j in (1,2,3)]]
def up(b):
    while b is not None and b not in KEEP: b=par[b]
    return b or 'spine02'
kb={n:KEEP.index(up(n)) for n in names}
W=np.zeros((len(P0),len(KEEP))); o=B['wOff']
for v in range(len(P0)):
    for q in range(o[v],o[v+1]): W[v,kb[names[B['wBone'][q]]]]+=B['wVal'][q]
s=W.sum(1); W[s==0,KEEP.index('head')]=1; W/=W.sum(1,keepdims=True)
J=BM['joints']; bones=[]
for b in KEEP:
    p=par[b]
    while p is not None and p not in KEEP: p=par[p]
    bones.append(dict(name=b,parent=KEEP.index(p) if p else -1,at=H[J[b+'____head']].mean(0).round(4).tolist()))
F,C=quads(B)
# what the camera can see: chest, arms, neck, head
low=H[F].mean(1)[:,1]<3.0; arm=W[F][:,:,5:].sum(2).mean(1)>.6; keepf=~low|arm
F,C=F[keepf],C[keepf]
used=np.zeros(len(P0),bool);used[F]=1
e=np.concatenate([F[:,[i,(i+1)%4]] for i in range(4)]); G=sp.coo_matrix((np.linalg.norm(H[e[:,0]]-H[e[:,1]],axis=1),(e[:,0],e[:,1])),(len(P0),)*2)
tip=[int(np.where(used)[0][np.argmin(np.linalg.norm(H[used]-H[J[f'finger{i}-3.R____tail']].mean(0),axis=1))]) for i in range(1,6)]
arr=dijkstra(G.tocsr(),directed=False,indices=tip,min_only=True); arr[~np.isfinite(arr)]=np.nanmax(arr[np.isfinite(arr)&used]); print('reach',arr[used].max())
out=[];blob=b''
def put(x):
    global blob
    blob+=b'\0'*(-len(blob)%4); r=[len(blob),int(x.size),x.dtype.str]; blob+=x.tobytes(); return r
def add(name,V,F,C,Ds,Wt,arrive,sub=1):
    for _ in range(sub):
        S,Q=subdiv(F,len(V)); C=subuv(C); V=S@V; Ds={k:S@d for k,d in Ds.items()}; Wt=S@Wt; arrive=S@arrive; F=Q
    N=normals(V,F); key=np.round(np.concatenate([F.reshape(-1,1),C.reshape(-1,2)*8192],1)).astype(int)
    u,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); vi=F.ravel()[first]; uv=C.reshape(-1,2)[first]
    q=inv.reshape(-1,4); tri=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])
    w=Wt[vi]; top=np.argsort(-w,1)[:,:4]; ww=np.take_along_axis(w,top,1); ww/=ww.sum(1,keepdims=True)
    m=dict(name=name,n=len(u),pos=put(V[vi].astype('<f4')),nor=put(np.round(N[vi]*32767).astype('<i2')),uv=put(uv.astype('<f4')),idx=put(tri.astype('<u4').ravel()),
      bone=put(top.astype('u1')),wt=put(np.round(ww*65535).astype('<u2')),arr=put(arrive[vi].astype('<f4')),morph={})
    for k,d in Ds.items():
        dn=normals(V+d,F)-N; on=np.where((np.abs(d[vi]).max(1)>4e-4)|(np.abs(dn[vi]).max(1)>.02))[0]
        if len(on)>8: m['morph'][k]=[put(on.astype('<u4')),put(np.round(d[vi][on]*8000).clip(-32767,32767).astype('<i2')),put(np.round(dn[vi][on]*16000).astype('<i2'))]
    out.append(m); print(name,len(u),len(tri),{k:v[0][1] for k,v in m['morph'].items()}); return V,F,C,Ds
BOX=dict(head=(.632,.14,1.,.84),hands=(.355,0.,.775,.175),body=(0.,.12,.78,1.))
def remap(C,n): u0,v0,u1,v1=BOX[n]; return (C-[u0,v0])/[u1-u0,v1-v0]
isl=(C[:,:,0].mean(1)>.632)&(C[:,:,1].mean(1)>.14)&(C[:,:,1].mean(1)<.84)
def proxy(file,name,sub=0,flt=None):
    m,a=pack(f'proxies/{file}.pack'); f,c=quads(a); V=fit(m,a,H); r=a['refs'].reshape(-1,3).astype(int)
    aw=np.abs(a['weights'].reshape(-1,3)); aw/=aw.sum(1,keepdims=True); w=(W[r]*aw[...,None]).sum(1)
    if name in('eyes','cornea','teeth','tongue','lashes','brows','hair'): w=np.zeros_like(w); w[:,KEEP.index('head')]=1
    if name=='hair': # long hair lies on the shoulders
        k=np.clip((V[:,1]-5.0)/1.7,0,1); k=k*k*(3-2*k); w[:,KEEP.index('head')]=k; w[:,KEEP.index('spine01')]=1-k
    if flt is not None: f0=flt(V,f,w); f,c=f[f0],c[f0]
    add(name,V,f,c,{k:fit(m,a,H+d)-V for k,d in MORPH.items()},w,(arr[r]*aw).sum(1),sub); return a
shirt,hair=sys.argv[1],sys.argv[2]
arms=lambda w:w[:,5:].sum(1)
a=proxy(shirt,'shirt',1,lambda V,f,w:(V[f].mean(1)[:,1]>2.7)|(arms(w)[f].mean(1)>.6))
hide=np.zeros(len(P0),bool); hide[a['deleteVerts'].astype(int)]=1; vis=~hide[F].all(1)
hnd=(C[:,:,1].mean(1)<.175)&(C[:,:,0].mean(1)>.355)&(C[:,:,0].mean(1)<.775)&(W[F][:,:,[i for i,b in enumerate(KEEP) if 'wrist' in b or 'finger' in b]].sum(2).mean(1)>.3)
import pickle
some=lambda *k:{x:MORPH[x] for x in k}
add('head',H,F[isl],remap(C[isl],'head'),MORPH,W,arr); f2=vis&~isl&~hnd
# under the shirt the chest sinks and stays still, so it never shows through the cloth
sink=1-np.clip((H[:,1]-5.35)/.45,0,1); sink*=np.clip(1-W[:,5:].sum(1)*1.6,0,1); inn=H-normals(H,F)*(.07*sink)[:,None]
add('body',inn,F[f2],remap(C[f2],'body'),{k:d*(1-sink)[:,None] for k,d in some('zombie','fear','grit').items()},W,arr)
add('hands',H,F[hnd],remap(C[hnd],'hands'),{},W,arr)
S,Q=subdiv(F,len(H)); C2=subuv(C); g=lambda m:np.tile(m,1)
part=np.repeat(np.where(isl,0,np.where(hnd,1,2)),4)
pickle.dump(dict(V=S@H,F=Q,C=C2,part=part,arr=S@arr,box=BOX,Z=S@MORPH['zombie'],tips=tip,eye=[H[J[f'eye.{s}____head']].mean(0) for s in 'LR'],mouth=H[J['oris04.L____head']].mean(0),neck=H[J['neck01____head']].mean(0),wrist=H[J['wrist.R____head']].mean(0)),open('surf.pkl','wb'))
cm=lambda V,f,w:C_eye[f_i(f)]; m_,a_=pack('proxies/eyes_high-poly.pack'); f_,c_=quads(a_); cor=(c_[:,:,0].mean(1)>.9)&(c_[:,:,1].mean(1)<.15);  proxy('eyes_high-poly','eyes',0,lambda V,f,w:~cor); proxy('eyes_high-poly','cornea',0,lambda V,f,w:cor); proxy('teeth_teeth_base','teeth'); proxy('tongue_tongue01','tongue',1); proxy('eyelashes_eyelashes01','lashes'); proxy('eyebrows_eyebrow001','brows'); proxy(hair,'hair',1)
eye=[H[J[f'eye.{s}____head']].mean(0).tolist() for s in 'LR']
h=json.dumps(dict(bones=bones,meshes=out,morphs=list(MORPH),eye=eye)).encode(); h+=b' '*(-len(h)%4)
open('person.bin','wb').write(np.uint32(len(h)).tobytes()+h+blob); print(len(blob)/1e6,'MB')
