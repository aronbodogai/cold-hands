import gzip, json, struct, numpy as np
import os
A=os.environ['MH_ASSETS'].rstrip('/')+'/'  # the assets folder of the npm package ara3d-data 1.4.0 (CC0)
def pack(p):
    b=open(A+p,'rb').read(); b=gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b
    n=struct.unpack('<I',b[4:8])[0]; h=json.loads(b[8:8+n]); o=b[8+n:]
    T=dict(Float32Array='<f4',Uint32Array='<u4',Uint16Array='<u2',Int16Array='<i2',Uint8Array='u1')
    return h['meta'],{a['name']:np.frombuffer(o,T[a['type']],a['length'],a['offset']) for a in h['arrays']}
