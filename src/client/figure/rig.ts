import { Matrix4, Quaternion, Vector3, type Bone } from 'three';

const v = (a: number[]) => new Vector3(a[0], a[1], a[2]);
const basis = (d: Vector3, n: Vector3) => {
  const x = d.clone().normalize();
  const z = n.clone().addScaledVector(x, -n.dot(x)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
};
export interface Hand {
  /** Where the wrist goes, which way the elbow points, the fingers and the palm; all in the space of the chest. */
  at: number[];
  elbow: number[];
  fingers: number[];
  palm: number[];
  /** 0 = flat, 1 = fist. */
  curl: number;
  spread: number;
}

/** Places a hand in space and solves the arm behind it. */
export class Arm {
  private rest: Record<string, Vector3> = {};
  private side: number;
  private lengths: [number, number];
  private inv: Record<'up' | 'low' | 'hand', Quaternion>;
  constructor(private bones: Record<string, Bone>, private s: 'L' | 'R') {
    this.side = s === 'L' ? 1 : -1;
    const at = (n: string) => bones[`${n}.${s}`]!.getWorldPosition(new Vector3());
    for (const n of ['upperarm01', 'lowerarm01', 'wrist', 'finger2-1', 'finger3-1', 'finger5-1']) this.rest[n] = at(n);
    const r = this.rest;
    const up = r.lowerarm01!.clone().sub(r.upperarm01!);
    const low = r.wrist!.clone().sub(r.lowerarm01!);
    this.lengths = [up.length(), low.length()];
    const n = up.clone().cross(low);
    const d = r['finger3-1']!.clone().sub(r.wrist!);
    this.inv = { up: basis(up, n).invert(), low: basis(low, n).invert(), hand: basis(d, this.palmOf(d)).invert() };
  }
  private palmOf(d: Vector3): Vector3 {
    return d.clone().cross(this.rest['finger2-1']!.clone().sub(this.rest['finger5-1']!)).multiplyScalar(this.side);
  }
  pose(h: Hand): void {
    const b = (n: string) => this.bones[`${n}.${this.s}`]!;
    const S = this.rest.upperarm01!;
    const T = v(h.at);
    const [a, c] = this.lengths;
    const to = T.clone().sub(S);
    const dist = Math.min(to.length(), (a + c) * 0.995);
    const dir = to.normalize();
    const cos = (a * a + dist * dist - c * c) / (2 * a * dist);
    const pole = v(h.elbow).addScaledVector(dir, -v(h.elbow).dot(dir)).normalize();
    const E = S.clone().addScaledVector(dir, a * cos).addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - cos * cos)));
    const W = S.clone().addScaledVector(dir, dist);
    const up = E.clone().sub(S);
    const low = W.clone().sub(E);
    const n = up.clone().cross(low);
    const qu = basis(up, n).multiply(this.inv.up);
    const ql = basis(low, n).multiply(this.inv.low);
    const qh = basis(v(h.fingers), v(h.palm)).multiply(this.inv.hand);
    b('upperarm01').quaternion.copy(qu);
    b('lowerarm01').quaternion.copy(qu.clone().invert().multiply(ql));
    // The forearm carries half of the hand's roll, as the real bones do.
    const rel = ql.clone().invert().multiply(qh);
    const ax = this.rest.wrist!.clone().sub(this.rest.lowerarm01!).normalize();
    const p = ax.dot(new Vector3(rel.x, rel.y, rel.z));
    let ang = 2 * Math.atan2(p, rel.w);
    if (ang > Math.PI) ang -= 2 * Math.PI;
    if (ang < -Math.PI) ang += 2 * Math.PI;
    const half = new Quaternion().setFromAxisAngle(ax, ang * 0.55);
    b('lowerarm02').quaternion.copy(half);
    b('wrist').quaternion.copy(half.clone().invert().multiply(rel));
    const d = this.rest['finger3-1']!.clone().sub(this.rest.wrist!).normalize();
    const palm = this.palmOf(d).normalize();
    const bend = d.clone().cross(palm).normalize();
    for (let f = 1; f <= 5; f++)
      for (let j = 1; j <= 3; j++) {
        const thumb = f === 1;
        const k = thumb ? [0.25, 0.5, 0.7][j - 1]! : [0.95, 1.35, 0.9][j - 1]! + (f - 3) * 0.05;
        const q = new Quaternion().setFromAxisAngle(bend, h.curl * k + (thumb ? 0 : 0.03 * f * (1 - h.curl)));
        if (j === 1 && !thumb) q.premultiply(new Quaternion().setFromAxisAngle(palm, (f - 3.4) * -0.13 * h.spread * this.side));
        if (j === 1 && thumb) q.premultiply(new Quaternion().setFromAxisAngle(palm, 0.35 * h.spread * this.side));
        b(`finger${f}-${j}`).quaternion.copy(q);
      }
  }
}
