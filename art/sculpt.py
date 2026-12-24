"""Sculpts the figure as a signed distance field that changes from a sleeping person (t=0) to a zombie (t=1).
One mesh is cut at t=1, where the open mouth and sockets need the detail, and every vertex is then followed back to t=0, so the two shapes share a topology and morph cleanly.
Output: ../public/figure.bin. Run: python3 sculpt.py (numpy, scipy, scikit-image)."""
import numpy as np, struct, sys
from skimage import measure
from scipy import sparse
import scipy.sparse.csgraph
from scipy.ndimage import map_coordinates
A = np.array
def L(a, b, t): return A(a, float) * (1 - t) + A(b, float) * t
def ell(p, c, r):
    r = A(r, float); q = p - A(c, float)
    k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1) + 1e-9
    return k0 * (k0 - 1) / k1
def cap(p, a, b, ra, rb=None):
    a, b = A(a, float), A(b, float); rb = ra if rb is None else rb
    ab = b - a; h = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - h[..., None] * ab, axis=-1) - (ra + (rb - ra) * h)
def su(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def ss(a, b, k): return -su(-a, b, k)
def mirror(p): q = p.copy(); q[..., 0] = np.abs(q[..., 0]); return q
_n = np.random.default_rng(4).random((24, 24, 24))
def noise(p, f): return map_coordinates(_n, (p * f % 24).reshape(-1, 3).T, order=1, mode='wrap').reshape(p.shape[:-1]) - .5

CLEAN = False  # the resting person: mouth closed
def sdf(p, t):
    m = mirror(p)
    # the jaw hangs open and to one side
    j = L([0, 0, 0], [.07, -.25, -.05], t)
    d = ell(p, [0, .36, -.12], L([.71, .80, .88], [.68, .79, .86], t))
    d = su(d, ell(p, [0, .0, .17], L([.575, .74, .61], [.50, .70, .57], t)), .16)
    d = su(d, ell(p, A([0, -.50, .20]) + j, L([.455, .36, .49], [.37, .29, .46], t)), L(.16, .13, t))
    d = su(d, ell(p, A([0, -.73, .54]) + j, L([.17, .12, .14], [.15, .12, .13], t)), .13)
    d = su(d, cap(m, A([.42, -.42, .02]) + j * .5, [.52, .02, -.02], .11, .10), .14)
    # neck and shoulders
    d = su(d, cap(p, [0, -.55, -.16], [0, -1.45, -.26], L(.36, .29, t), L(.39, .33, t)), .13)
    d = su(d, cap(m, [.40, -.38, -.18], [.10, -1.42, .10], L(.085, .085, t), .075), L(.12, .05, t))
    d = su(d, cap(m, [.14, -1.46, .08], [1.05, -1.52, -.14], .10, .11), .16)
    d = su(d, ell(p, [0, -1.86, -.22], [1.32, .44, .56]), .22)
    d = su(d, cap(m, [.18, -1.0, -.38], [.95, -1.55, -.28], .16, .2), .25)
    # brow, cheekbones
    d = su(d, cap(m, [.07, .245, .72], [.36, .25, .56], L(.075, .10, t), L(.06, .09, t)), .10)
    d = su(d, ell(m, [.40, -.09, .47], L([.15, .10, .15], [.16, .085, .17], t)), .14)
    # full cheeks waste away
    d = su(d, ell(m, L([.27, -.26, .47], [.24, -.22, .32], t), L([.225, .23, .235], [.12, .12, .12], t)), .14)
    # sockets
    d = ss(d, ell(m, L([.235, .10, .84], [.235, .065, .74], t), L([.165, .10, .135], [.165, .14, .22], t)), L(.10, .06, t))
    # hollow cheeks and temples
    d = ss(d, ell(m, [.50, -.33, .42], [.15, .19, .17]) + (1 - t) * .3, .16)
    d = ss(d, ell(m, [.72, .27, .32], [.10, .17, .16]) + (1 - t) * .3, .16)
    # closed lids: they shrink back into the skull
    lid = ell(m, L([.235, .075, .635], [.235, .07, .47], t), L([.145, .112, .115], [.10, .09, .08], t))
    d = su(d, lid, L(.06, .035, t))
    # nose: it wears down
    d = su(d, cap(p, [0, .20, .73], L([0, -.17, .93], [.01, -.13, .80], t), L(.055, .05, t), L(.085, .055, t)), .075)
    d = su(d, ell(m, L([.075, -.20, .86], [.075, -.18, .76], t), L([.062, .05, .075], [.055, .05, .06], t)), .05)
    d = ss(d, ell(m, L([.05, -.245, .885], [.05, -.20, .84], t), L([.028, .024, .045], [.032, .050, .06], t)), .02)
    # lips and mouth
    up = L([0, 0, 0], [0, .02, -.03], t)
    d = su(d, cap(m, A([0, -.425, .80]) + up, A([.17 - .04 * t, -.452, .70 - .02 * t]) + up, L(.038, .026, t), .018), .05)
    d = su(d, cap(m, A([0, -.505, .785]) + j, A([.155 - .05 * t, -.472, .69]) + j, L(.047, .010, t), .020 - .012 * t), .055)
    d = ss(d, cap(m, A([0, -.463, .845]) + j * .5, A([.185, -.460, .725]) + j * .5, .006), .022)
    if not CLEAN: d = ss(d, ell(p, L([0, -.462, .635], [.035, -.597, .69], t), L([.145, .034, .105], [.165, .155, .30], t)), L(.012, .035, t))
    # ears
    d = su(d, ell(m, [.70, .02, -.06], [.075, .185, .115]), .07)
    d = ss(d, ell(m, [.785, .04, -.03], [.035, .105, .055]), .04)
    # wasting and wounds
    if t > 0:
        front = np.clip(p[..., 2] * 1.4 + .6, 0, 1)
        d = d + t * front * (.030 * noise(p, 5.) + .018 * noise(p, 11.))
        d = ss(d, ell(p, [-.44, .52, .50], [.13 * t + .001, .10 * t + .001, .12 * t + .001]), .05)
        d = ss(d, cap(p, [.30, -.30, .64], [.47, -.50, .42], .035 * t), .04)
    return d

def grad(p, t, e=2e-3):
    g = np.stack([sdf(p + A(o) * e, t) - sdf(p - A(o) * e, t) for o in np.eye(3)], -1)
    return g / (np.linalg.norm(g, axis=-1, keepdims=True) + 1e-9)

def build(N, end=1.):
    lo, hi = A([-1.5, -1.78, -1.15]), A([1.5, 1.28, 1.12]); h = (hi - lo)[1] / N
    ax = [np.arange(lo[i], hi[i], h) for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    v, f, _, _ = measure.marching_cubes(np.stack([sdf(s, end) for s in P]), 0., spacing=(h,) * 3); v += lo
    n = len(v); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    lab = sparse.csgraph.connected_components(sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]
    keep = lab == np.bincount(lab).argmax(); new = np.cumsum(keep) - 1  # drop loose crumbs
    f = new[f[keep[f[:, 0]]]]; v = v[keep]; n = len(v); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    M = sparse.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); M.data[:] = 1
    M = sparse.diags(1 / np.asarray(M.sum(1)).ravel()) @ M
    edge = v[:, 1] < lo[1] + h * 1.5
    def relax(v, t, it, s=.5):
        for _ in range(it):
            g = grad(v, t); lap = M @ v - v; lap -= (lap * g).sum(1, keepdims=True) * g; lap[edge] = 0
            v = v + s * lap; step = np.clip(sdf(v, t), -h, h)[:, None] * grad(v, t); step[edge] = 0; v = v - step
        return v
    if end == 0: return relax(v, 0., 8), f, M
    b = relax(v, 1., 4); a = b.copy()
    for t in np.linspace(1, 0, 41)[1:]: a = relax(a, t, 2, .3)
    a = relax(a, 0., 40, .5)
    return a, b, f, M

def ao(v, n, t, M):
    o = np.zeros(len(v)); w = 0
    for i, s in enumerate([.03, .07, .14, .26]): k = .62 ** i; o += k * np.clip((s - sdf(v + n * s, t)) / s, 0, 1); w += k
    o = np.clip(1 - 1.15 * o / w, 0, 1)
    for _ in range(4): o = .4 * o + .6 * (M @ o)
    return o

q = lambda x: np.round(x / 2 * 32767).astype('<i2').tobytes()
qn = lambda x: np.round(x * 127).astype('i1').tobytes()
qa = lambda x: (x * 255).astype('u1').tobytes()
def outward(v, f, n):
    s = np.einsum('ij,ij->i', np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), n[f[:, 0]]).mean()
    return f if s > 0 else f[:, ::-1]

def normals(v, t, M):
    n = grad(v, t)
    for _ in range(1): n = n + M @ n
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

if __name__ == '__main__':
    N = int(sys.argv[1]) if len(sys.argv) > 1 else 104
    a, b, f, M = build(N); na, nb = normals(a, 0., M), normals(b, 1., M); f = outward(b, f, nb)
    morph = [q(a), q(b), f.astype('<u2').tobytes(), qn(na), qn(nb), qa(ao(a, na, 0., M)), qa(ao(b, nb, 1., M))]
    CLEAN = True
    c, g, K = build(int(N * .8), 0.); nc = normals(c, 0., K); g = outward(c, g, nc)
    rest = [q(c), g.astype('<u2').tobytes(), qn(nc), qa(ao(c, nc, 0., K))]
    assert max(len(a), len(c)) < 65536
    with open('../public/figure.bin', 'wb') as o:
        o.write(struct.pack('<IIII', len(a), len(f) * 3, len(c), len(g) * 3))
        o.write(morph[0] + morph[1] + morph[2] + rest[0] + rest[1])  # 2-byte data first, so it stays aligned
        o.write(b''.join(morph[3:] + rest[2:]))
    print(len(a), len(f), len(c), len(g))
