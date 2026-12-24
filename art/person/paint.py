import os,sys,pickle,numpy as np,time
from PIL import Image
from scipy.ndimage import map_coordinates,gaussian_filter,distance_transform_edt
from scipy.spatial import cKDTree
import scipy.sparse as sp; from scipy.sparse.csgraph import dijkstra
part=sys.argv[1]; SEX=os.environ.get('SEX','male'); PI=['head','hands','body'].index(part); SZ=dict(head=(2048,2048),hands=(2048,1024),body=(1024,1024))[part]
s=pickle.load(open('surf.pkl','rb')); V,F,C,arr=s['V'],s['F'],s['C'],s['arr']; wd,ht=SZ; t0=time.time()
u0,v0,u1,v1=s['box'][part]; on=s['part']==PI; Fp=F[on]; Cp=(C[on]-[u0,v0])/[u1-u0,v1-v0]; Cp=Cp*[wd,-ht]+[0,ht]
# rasterise position into the texture
attr=np.concatenate([V,arr[:,None]],1); buf=np.zeros((ht,wd,4),'f4'); cov=np.zeros((ht,wd),bool)
for tr in ([0,1,2],[0,2,3]):
    A=Cp[:,tr]; Q=attr[Fp[:,tr]]
    for a,q in zip(A,Q):
        x0,y0=np.floor(a.min(0)-1).astype(int); x1,y1=np.ceil(a.max(0)+1).astype(int); x0=max(x0,0);y0=max(y0,0);x1=min(x1,wd-1);y1=min(y1,ht-1)
        if x1<x0 or y1<y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5); d=(a[1,1]-a[2,1])*(a[0,0]-a[2,0])+(a[2,0]-a[1,0])*(a[0,1]-a[2,1])
        if abs(d)<1e-9: continue
        l0=((a[1,1]-a[2,1])*(X-a[2,0])+(a[2,0]-a[1,0])*(Y-a[2,1]))/d; l1=((a[2,1]-a[0,1])*(X-a[2,0])+(a[0,0]-a[2,0])*(Y-a[2,1]))/d; l2=1-l0-l1
        m=(l0>-.02)&(l1>-.02)&(l2>-.02); yy,xx=np.nonzero(m); buf[y0+yy,x0+xx]=l0[m][:,None]*q[0]+l1[m][:,None]*q[1]+l2[m][:,None]*q[2]; cov[y0+yy,x0+xx]=1
near=distance_transform_edt(~cov,return_distances=False,return_indices=True); buf=buf[near[0],near[1]]; P=buf[...,:3].astype('f8'); AR=buf[...,3]
print(part,'raster',round(time.time()-t0,1))
rng=np.random.default_rng(3); NV=rng.random((64,64,64)).astype('f4')
def noise(p,f,o=0): return map_coordinates(NV,((p*f+o)%64).reshape(-1,3).T,order=1,mode='grid-wrap').reshape(p.shape[:-1])
def fbm(p,f,o=0,n=4): return sum(noise(p,f*2.03**i,o+i*7.3)*.5**i for i in range(n))/sum(.5**i for i in range(n))
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def mx(a,b,t): return a*(1-t[...,None])+np.asarray(b)*t[...,None]
crop=lambda n:np.asarray(Image.open(os.environ['MH_ASSETS']+'/textures/'+n).convert('RGB').crop((round(u0*2048),round((1-v1)*2048),round(u1*2048),round((1-v0)*2048))).resize(SZ,Image.LANCZOS)).astype('f4')/255
young,old=crop(f'skin_young_caucasian_{SEX}.jpg'),crop(f'skin_old_caucasian_{SEX}.jpg')
young=young[near[0],near[1]]; old=old[near[0],near[1]]
# ---- veins: shortest-path trees over the surface merge the way vessels do
nV=len(V); e=np.concatenate([F[:,[i,(i+1)%4]] for i in range(4)]+[F[:,[0,2]],F[:,[1,3]]]); ln=np.linalg.norm(V[e[:,0]]-V[e[:,1]],axis=1)
def veins(ntar,seed,rmin,rpow,rscale,focus):
    r=np.random.default_rng(seed); wn=np.exp(3.2*(fbm(V,1.6,seed*3.1,3)-.5)*2+r.normal(0,.35,nV)); w=ln*(wn[e[:,0]]+wn[e[:,1]])/2
    G=sp.coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(nV,nV)).tocsr()
    root=int(np.argmin(np.linalg.norm(V-s['wrist'],axis=1))); d,pre=dijkstra(G,indices=root,return_predecessors=True); us=np.unique(F); pr=focus(V[us]); tar=r.choice(us,ntar,p=pr/pr.sum(),replace=False)
    cnt=np.zeros(nV); 
    for t in tar:
        while t>=0: cnt[t]+=1; t=pre[t]
    a=np.where((cnt>0)&(pre>=0))[0]; Vs=V.copy()
    for _ in range(3): # soften the grid's corners
        acc=np.zeros_like(V);k=np.zeros(nV); np.add.at(acc,a,Vs[pre[a]]);np.add.at(k,a,1);np.add.at(acc,pre[a],Vs[a]);np.add.at(k,pre[a],1); o=k>0; Vs[o]=.5*Vs[o]+.5*acc[o]/k[o][:,None]
    rad=np.minimum(rmin+rscale*cnt**rpow,.05); T=np.linspace(0,1,9)[:-1,None,None]; pts=(Vs[a]*(1-T)+Vs[pre[a]]*T).reshape(-1,3); R=(rad[a]*(1-T[...,0])+rad[pre[a]]*T[...,0]).reshape(-1)
    return pts,R
face=lambda p:.15+1.6*(p[:,1]>5.6)*(p[:,1]<8.3)*(p[:,2]>.1)+2.5*(p[:,0]<-3.6)+.8*(p[:,0]<-1.7)
lo=P.reshape(-1,3); c1=lo.min(0)-.3; c2=lo.max(0)+.3
def field(v,soft):
    pts,R=v; k=((pts>c1)&(pts<c2)).all(1); tr=cKDTree(pts[k]); wob=(np.stack([noise(P,7,o) for o in(1,9,17)],-1)-.5)*.05; d,i=tr.query((P+wob).reshape(-1,3),workers=2); r=R[k][i]; return (1-ss(r*.45,r*soft+.006,d)).reshape(ht,wd)
v1=field(veins(420,1,.007,.36,.0045,face),1.5); v2=field(veins(2600,2,.003,.3,.0022,face),1.5)
patch=ss(.35,.62,fbm(P,1.1,31,3)); vein=np.clip(v1*(.55+.45*patch)+.55*v2*patch,0,1); print(part,'veins',round(time.time()-t0,1))
x,y,z=P[...,0],P[...,1],P[...,2]; front=ss(.2,.7,z)
# ---- the living skin
pore=noise(P,42)*.6+noise(P,75,5)*.4; big=fbm(P,2.2,3,3)
gy=young.mean(-1,keepdims=True); hum=gy+(young-gy)*1.08; hum=hum*np.array([.93,.86,.82])*(.955+.09*pore[...,None])*(.95+.1*big[...,None])
hH=.0022*pore+.0010*noise(P,110,2)
E=np.stack(s['eye']); mo=s['mouth']; de=np.minimum(*[np.sqrt((x-e[0])**2+((y-e[1])*1.15)**2+((z-e[2])*.6)**2) for e in E])
if part=='head':
    nose=np.exp(-(x**2+(y-7.0)**2+(z-1.8)**2)/.03); chk=np.exp(-((np.abs(x)-.42)**2+(y-6.95)**2)/.05)*front; hum=hum*(1-(.10*nose+.07*chk)[...,None]*np.array([.1,1,1]))
    beard=(SEX=='male')*ss(6.95,6.75,y+.35*np.abs(x)*0)*front*ss(5.95,6.2,y)*(1-ss(.0,.09,.13-np.hypot(x/1.5,(y-mo[1]+.03)*1.6))); st=ss(.60,.76,noise(P,60,40))*.6+.25; hum=hum*(1-(beard*st*.42)[...,None]*np.array([.9,.95,1.]))
    hum=mx(hum,hum*np.array([.82,.70,.70]),.5*ss(.34,.18,de))
# ---- the dead skin
g=(.55*old+.45*young); gg=g@np.array([.35,.5,.15]); L=np.clip((gg-.62)*1.35+.60,0,1)
n1,n2,n3=fbm(P,1.5,11,5),fbm(P,3.3,23,4),fbm(P,9.,47,3)
dead=L[...,None]*np.array([.80,.83,.72]); dead=mx(dead,L[...,None]*np.array([.62,.72,.60]),ss(.45,.68,n2)*.7)
dead=mx(dead,L[...,None]*np.array([.52,.36,.44]),ss(.50,.70,n1)*.75); dead=mx(dead,L[...,None]*np.array([.86,.76,.50]),ss(.56,.72,fbm(P,2.4,71,3))*.45)
dead=dead*(.86+.24*pore[...,None])*(.82+.3*n3[...,None])
crack=1-ss(0,.045,np.abs(fbm(P+.05*noise(P,9,3)[...,None],6.5,83,3)-.5)); crack*=ss(.48,.66,fbm(P,1.9,91,3)); dead=dead*(1-.45*crack[...,None])
hZ=.0045*pore+.004*n3+.0022*noise(P,110,2)-.006*crack+.0065*v1
wet=np.zeros((ht,wd)); blood=np.zeros((ht,wd))
if part=='head':
    dead=mx(dead,np.array([.15,.075,.085]),.88*ss(.40,.14,de)); dead=mx(dead,np.array([.36,.09,.08]),.6*ss(.23,.165,de))
    lip=ss(1.15,.75,np.hypot(x/.36,(y-mo[1]+.03)/.125))*ss(.85,1.05,z); dead=mx(dead,np.array([.13,.07,.075])*(.7+.8*n3[...,None]),lip*.85); hZ-=.010*lip*ss(.55,.7,noise(P*np.array([3.,.6,1]),11))
def wound(c,r,o,sq=(1,1,1)):
    q=(P-np.array(c))/np.array(sq); d=np.linalg.norm(q,axis=-1)/r+(fbm(P,5.5,o,4)-.5)*1.5; return d
W=([((-.50,6.66,1.2),.25,6,(.8,1.,1)),((.40,7.88,1.25),.19,17,(1.3,.6,1)),((.66,7.0,.8),.12,27,(1,1,1))] if SEX=='female' else [((.52,6.62,1.25),.24,5,(1,.75,1)),((-.36,7.92,1.3),.17,15,(1.5,.55,1)),((-.72,7.05,.75),.13,25,(1,1,1))])+[((.35,5.95,.55),.17,35,(1,1.3,1)),((.15,8.25,.9),.16,65,(1,1,1.4))]
if part!='head': W=[((-4.45,2.0,2.35),.12,5,(1,1,1)),((-3.4,3.2,.65),.22,55,(.7,1.5,.7)),((-1.9,4.8,.35),.2,75,(1,1,1)),((3.5,3.2,.7),.25,85,(1,1,1)),((4.5,2.05,2.4),.1,95,(1,1,1))]
for c,r,o,sq in W:
    d=wound(c,r,o,sq); rim=ss(1.5,1.05,d)*ss(.8,1.02,d); ins=ss(1.02,.86,d); deep=ss(.75,.3,d); fib=noise(P*np.array([1,.25,1]),30,o)
    dead=mx(dead,np.array([.30,.13,.12]),.7*ss(1.9,1.0,d)); dead=mx(dead,np.stack([.30+.22*fib,.035+.05*fib,.03+.04*fib],-1),ins); dead=mx(dead,np.array([.075,.008,.01]),deep*.85)
    hZ+=.022*rim-.045*ins-.03*deep+.012*ins*fib; wet=np.maximum(wet,ins); hZ=np.where(ins>.5,hZ,hZ)
def drip(x0,y0,ln_,w,o,zmin=.4):
    wob=(noise(np.stack([y*0+o,y,y*0],-1),3.)-.5)*.10+(noise(np.stack([y*0+o,y,y*0],-1),9.)-.5)*.03; f=np.clip((y0-y)/ln_,0,1); wd_=w*(1-.55*f)*(.7+.7*noise(P,8,o)); return (1-ss(wd_*.7,wd_,np.abs(x-x0-wob)))*ss(y0+.02,y0-.02,y)*ss(y0-ln_-.03,y0-ln_+.03,y)*(z>zmin)
if part=='head':
    for a in [(.27,6.72,.75,.040,1),(.18,6.66,.55,.030,2),(-.22,6.70,.95,.034,3),(-.08,6.55,.6,.028,4),(.06,6.55,.42,.022,8),(.10,6.98,.24,.026,5),(-.09,6.98,.20,.022,6),(.30,7.18,.5,.020,7),(-.33,7.17,.7,.018,9),(-.36,7.85,.55,.020,11),(.50,6.5,.6,.028,12)]: blood=np.maximum(blood,drip(*a))
    sm=ss(1.0,.62,np.hypot(x/.40,(y-mo[1]+.13)/.27)+(fbm(P,4,61,5)-.5)*2.6+(noise(P*np.array([1,.3,1]),14,3)-.5)*.5)*ss(1.0,1.3,z); blood=np.maximum(blood,sm*.9)
else: blood=ss(.60,.68,fbm(P,3.1,61,5))*.85*(1 if part=='hands' else .5)
sp_=ss(.735,.77,noise(P,16,77))*ss(.5,.62,n1); blood=np.maximum(blood,sp_*.8)
bc=np.stack([.20+.13*n3,.012+.02*n3,.014+.018*n3],-1); dead=mx(dead,np.array([.055,.035,.055]),vein*.80*(1-wet)); dead=mx(dead,bc,blood*.93); hZ+=.006*blood
if part=='hands':
    tip=np.min([np.linalg.norm(P-V_,axis=-1) for V_ in [V[i] for i in s['tips']]],0) if 0 else None
def nrm(h,k):
    du=np.linalg.norm(np.gradient(P,axis=1),axis=-1); dv=np.linalg.norm(np.gradient(P,axis=0),axis=-1); md=np.median(du[cov]); mv=np.median(dv[cov]); du=np.clip(du,md*.3,md*4); dv=np.clip(dv,mv*.3,mv*4)
    gx=np.gradient(h,axis=1)/du*k; gy=np.gradient(h,axis=0)/dv*k; bad=distance_transform_edt(cov)<2; gx[bad]=0; gy[bad]=0
    n=np.stack([-gx,gy,np.ones_like(gx)],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def lum(im): return gaussian_filter(im@np.array([.3,.6,.1]),1.2)
hH=hH+.035*(lum(young)-gaussian_filter(lum(young),14)); hZ=hZ+.05*(lum(old)-gaussian_filter(lum(old),14))
sv=lambda a,n,q=86,sz=None:(lambda im:(im.resize(sz,Image.LANCZOS) if sz else im).save(f'out/{part}_{n}.webp',quality=q,method=4))(Image.fromarray((np.clip(a,0,1)*255+.5).astype('u1')))
os.makedirs('out',exist_ok=True); H2=(wd//2,ht//2)
sv(hum,'a',84); sv(dead,'z',84); sv(nrm(hH,1.)*.5+.5,'an',88,H2 if part!='body' else None); sv(nrm(hZ,1.)*.5+.5,'zn',90)
rough=np.clip(.62-.10*pore+.12*n3-.42*wet-.34*blood-.10*crack,0.12,1); edge=np.clip((AR-0)/16.+(fbm(P,2.6,13,4)-.5)*.10-.05*v1,0,1)
sv(np.stack([edge,vein,rough],-1),'m',90,H2 if part!='body' else None); print(part,'done',round(time.time()-t0,1))
