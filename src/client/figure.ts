import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PerspectiveCamera, PointLight, Points, PointsMaterial, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
  ACESFilmicToneMapping, WebGLRenderer,
} from 'three';

/** What the figure plays. `turn` and `cure` run once and stay on their last pose. */
export type Act = 'human' | 'zombie' | 'turn' | 'cure';
/** Every act that runs once takes this long, so the light in the room gives nothing away. */
export const ACT_SECONDS = 4.2;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface Pose {
  /** 0 = person, 1 = zombie. */
  shape: number;
  /** How far the infection has climbed over the skin. */
  spread: number;
  eyes: number;
  shake: number;
  lunge: number;
  /** Light of the antidote. */
  cure: number;
}

export function poseAt(act: Act, t: number): Pose {
  if (act === 'human') return { shape: 0, spread: 0, eyes: 0, shake: 0, lunge: 0, cure: 0 };
  if (act === 'zombie') return { shape: 1, spread: 1, eyes: 1, shake: 0.05, lunge: 0.15, cure: 0 };
  if (act === 'turn')
    return {
      shape: 0.22 * ease(1.1, 1.7, t) + 0.78 * ease(2.0, 3.0, t),
      spread: ease(0.4, 2.9, t),
      eyes: ease(2.75, 2.95, t),
      shake: 0.6 * ease(0.9, 1.3, t) * (1 - ease(2.9, 3.4, t)) + ease(1.9, 2.4, t) * (1 - ease(2.8, 3.3, t)) + 0.05,
      lunge: ease(2.7, 3.05, t) - 0.85 * ease(3.3, 4.2, t),
      cure: 0,
    };
  return {
    shape: 1 - ease(0.9, 3.0, t),
    spread: 1 - ease(0.5, 3.0, t),
    eyes: 1 - ease(0.5, 1.1, t),
    shake: 0.7 * ease(0.2, 0.5, t) * (1 - ease(1.4, 2.2, t)),
    lunge: 0.15 * (1 - ease(0.4, 1.4, t)),
    cure: ease(0.15, 0.6, t) * (1 - ease(2.4, 4.0, t)),
  };
}

const NOISE = /* glsl */ `
float h3(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*n3(p) + .25*n3(p*2.03+7.) + .125*n3(p*4.1+3.) + .0625*n3(p*8.3+5.); }
float ridge(vec3 p, float w){ return 1. - smoothstep(0., w, abs(n3(p) - .5)); }
// Vessels: thick trunks that thin out and break, with finer branches between them.
float vein(vec3 p){
  vec3 w = p + .35*vec3(fbm(p*2.2), fbm(p*2.2+9.), fbm(p*2.2+17.)) + .05*vec3(n3(p*13.), n3(p*13.+5.), n3(p*13.+8.));
  float life = smoothstep(.36,.62,n3(p*2.3+21.)), fine = smoothstep(.42,.7,n3(p*3.1+40.));
  return max(ridge(w*3.1, .012 + .05*life) * life, .75 * ridge(w*6.7+13., .012 + .04*fine) * fine); }
`;

interface Shapes {
  /** Person and zombie in one mesh, for the change. */
  morph: BufferGeometry;
  /** The person at rest, with a cleaner face. */
  rest: BufferGeometry;
}

async function loadShapes(): Promise<Shapes> {
  const buf = await (await fetch('/figure.bin')).arrayBuffer();
  const [n = 0, m = 0, k = 0, l = 0] = new Uint32Array(buf, 0, 4);
  let at = 16;
  const take = (bytes: number) => ((at += bytes), at - bytes);
  const place = (c: number) => new BufferAttribute(Float32Array.from(new Int16Array(buf, take(c * 6), c * 3), (x) => (x / 32767) * 2), 3);
  const index = (c: number) => new BufferAttribute(new Uint16Array(buf, take(c * 2), c), 1);
  const normal = (c: number) => new BufferAttribute(new Int8Array(buf, take(c * 3), c * 3), 3, true);
  const shade = (c: number) => new BufferAttribute(new Uint8Array(buf, take(c), c), 1, true);
  const make = (position: BufferAttribute, posB: BufferAttribute, idx: BufferAttribute) => {
    const g = new BufferGeometry();
    g.setAttribute('position', position);
    g.setAttribute('posB', posB);
    g.setIndex(idx);
    return g;
  };
  const morph = make(place(n), place(n), index(m));
  const own = place(k);
  const rest = make(own, own, index(l));
  morph.setAttribute('normal', normal(n));
  morph.setAttribute('normB', normal(n));
  morph.setAttribute('aoA', shade(n));
  morph.setAttribute('aoB', shade(n));
  const nr = normal(k);
  const sr = shade(k);
  rest.setAttribute('normal', nr);
  rest.setAttribute('normB', nr);
  rest.setAttribute('aoA', sr);
  rest.setAttribute('aoB', sr);
  return { morph, rest };
}

function dot(stops: [number, string][]): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, col] of stops) g.addColorStop(at, col);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface Figure {
  play: (act: Act) => void;
  /** Draw one moment and stay there: for reduced motion and tests. */
  still: (act: Act, t: number) => void;
  dispose: () => void;
}

let shared: Promise<Shapes> | null = null;
/** Fetch the model early so the first look has no delay. */
export const preload = (): Promise<Shapes> => (shared ??= loadShapes().catch((e: unknown) => {
  shared = null;
  throw e;
}));

export async function createFigure(canvas: HTMLCanvasElement): Promise<Figure> {
  const shapes = await preload();
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 0.1, 30);

  const u = { uShape: { value: 0 }, uSpread: { value: 0 }, uCure: { value: 0 }, uTime: { value: 0 } };
  const skin = new MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  skin.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 posB; attribute vec3 normB; attribute float aoA; attribute float aoB;\nuniform float uShape; uniform float uTime; varying vec3 vP; varying vec3 vPb; varying float vAo; varying vec3 vN0;\n${NOISE}`)
      .replace('#include <beginnormal_vertex>', 'float local = clamp(uShape * 1.35 - .35 * n3(position * 2.4 + 4.) * (1. - uShape) * 2., 0., 1.);\nvec3 objectNormal = normalize(mix(normal, normB, local)); vN0 = objectNormal;')
      .replace('#include <begin_vertex>', `vec3 transformed = mix(position, posB, local);
        float mid = 4. * uShape * (1. - uShape);
        transformed += objectNormal * mid * .035 * (n3(position * 7. + vec3(0., -uTime * 5., 0.)) - .4);
        vP = position; vPb = posB; vAo = mix(aoA, aoB, local);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uSpread; uniform float uCure; uniform float uTime; varying vec3 vP; varying vec3 vPb; varying float vAo; varying vec3 vN0;\n${NOISE}\nfloat gFront; float gVein; float gSick;`)
      .replace('#include <color_fragment>', `
        float rough = fbm(vP * 3.2);
        // It climbs from the neck to the crown.
        float reach = (vP.y + 1.9) / 3.2 + (rough - .45) * .55;
        float edge = uSpread * 1.45 - .18;
        gSick = smoothstep(edge, edge - .16, reach);
        gFront = smoothstep(edge + .05, edge - .01, reach) * smoothstep(edge - .16, edge - .02, reach);
        gVein = vein(vP * 1.25) * smoothstep(edge + .22, edge - .05, reach);
        float pores = n3(vP * 60.) * .5 + n3(vP * 28.) * .5;
        vec3 alive = mix(vec3(.60,.43,.34), vec3(.70,.54,.43), fbm(vP * 2.1 + 2.));
        alive = mix(alive, vec3(.62,.31,.25), .22 * smoothstep(.30, .05, length(vec3(abs(vP.x), vP.yz) - vec3(.34, -.18, .62))));
        alive *= .93 + .14 * pores;
        // Closed lids: one dark line of lashes.
        vec3 mp = vec3(abs(vP.x), vP.yz); float ex = (mp.x - .235) / .135;
        float lash = (1. - smoothstep(.004, .013, abs(mp.y - (.022 + .030 * ex * ex)))) * step(abs(ex), 1.) * (1. - .7 * ex * ex) * step(.5, vP.z);
        alive = mix(alive, vec3(.07,.035,.03), lash * .92);
        float lip = 1. - smoothstep(.75, 1.15, length(vec2(mp.x / .175, (mp.y + .465) / .068)));
        alive = mix(alive, vec3(.50,.215,.19), lip * step(.45, vP.z) * .62);
        vec3 dead = mix(vec3(.20,.245,.195), vec3(.42,.43,.34), smoothstep(.25,.7,fbm(vP * 4.3)));
        dead = mix(dead, vec3(.20,.075,.075), smoothstep(.52,.72, fbm(vP * 3.1 + 11.)) * .75);
        dead *= .72 + .5 * pores;
        float lipsAndSockets = smoothstep(.35, .0, vAo);
        dead = mix(dead, vec3(.05,.018,.018), lipsAndSockets);
        float gum = (1. - smoothstep(.80, 1.02, length((vPb.xy - vec2(.035,-.597)) / vec2(.165,.155)))) * (1. - smoothstep(.62, .74, vPb.z)) * step(.2, vPb.z);
        dead = mix(dead, vec3(.045,.008,.008), gum);
        vec3 col = mix(alive, dead, gSick);
        col = mix(col, vec3(.045,.02,.035), gVein * .82 * step(.001, uSpread));
        diffuseColor.rgb = col * mix(.16, 1., pow(vAo, 1.25));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.60, .44 + .4 * n3(vP * 14.), gSick) ;')
      .replace('#include <normal_fragment_maps>', `{
        float e = .012; float amp = mix(.05, .30, gSick); vec3 q = vP * 17.;
        float c0 = n3(q) + .5 * n3(q * 2.7) - gVein * .9;
        vec3 g = vec3(n3(q + vec3(e*17.,0,0)) + .5*n3((q + vec3(e*17.,0,0))*2.7), n3(q + vec3(0,e*17.,0)) + .5*n3((q + vec3(0,e*17.,0))*2.7), n3(q + vec3(0,0,e*17.)) + .5*n3((q + vec3(0,0,e*17.))*2.7)) - c0 - gVein * .9;
        normal = normalize(normal - amp * g); }`)
      .replace('#include <emissivemap_fragment>', `
        float on = step(.001, uSpread) * step(uSpread, .999);
        totalEmissiveRadiance += on * gFront * vec3(.95,.10,.03) * (.35 + .9 * rough) * (1. - uCure);
        totalEmissiveRadiance += gFront * uCure * vec3(.12,.80,.72) * .42;
        totalEmissiveRadiance += gVein * uCure * gSick * vec3(.06,.62,.56);`);
  };
  const body = new Group();
  const morph = new Mesh(shapes.morph, skin);
  const rest = new Mesh(shapes.rest, skin);
  body.add(morph, rest);

  // Teeth: they come out with the shape.
  const teeth = new Group();
  const ivory = new MeshStandardMaterial({ color: 0x8d8263, roughness: 0.4 });
  const drop = new SphereGeometry(1, 10, 8);
  const lower = new Group();
  for (const [row, y, count] of [[teeth, -0.415, 8], [lower, -0.665, 7]] as const)
    for (let i = 0; i < count; i++) {
      const f = (i - (count - 1) / 2) / ((count - 1) / 2);
      const tooth = new Mesh(drop, ivory);
      const r = 0.72 + 0.28 * Math.abs(Math.sin(i * 7.3));
      tooth.scale.set(0.0175, 0.045 * r, 0.014);
      tooth.position.set(f * 0.128, y + (row === teeth ? -1 : 1) * 0.012 * r, 0.715 - 0.085 * f * f - (row === lower ? 0.05 : 0));
      tooth.rotation.z = 0.16 * Math.sin(i * 3.1);
      if (!(row === teeth && i === 5)) row.add(tooth);
    }
  lower.position.x = 0.035;
  teeth.add(lower);
  body.add(teeth);

  const eyeMat = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const glowMat = new SpriteMaterial({ map: dot([[0, 'rgba(255,214,150,1)'], [0.18, 'rgba(255,120,40,.55)'], [0.5, 'rgba(200,30,10,.14)'], [1, 'rgba(120,0,0,0)']]), blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
  const eyes = [-1, 1].map((side) => {
    const ball = new Mesh(new SphereGeometry(0.043, 20, 14), eyeMat);
    ball.position.set(side * 0.232, 0.055, 0.575);
    const glow = new Sprite(glowMat);
    glow.position.set(side * 0.232, 0.055, 0.6);
    body.add(ball, glow);
    return { ball, glow };
  });
  scene.add(body);

  const COUNT = 130;
  const seeds = Float32Array.from({ length: COUNT * 4 }, () => Math.random());
  const ash = new BufferGeometry();
  ash.setAttribute('position', new BufferAttribute(new Float32Array(COUNT * 3), 3));
  const ashMat = new PointsMaterial({ size: 0.028, map: dot([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, blending: AdditiveBlending });
  const points = new Points(ash, ashMat);
  points.frustumCulled = false;
  scene.add(points);

  const hemi = new HemisphereLight(0x8fa3ad, 0x1a1210, 0.35);
  const key = new DirectionalLight(0xdfe9ee, 2.6);
  key.position.set(-2.4, 2.6, 2.6);
  const rim = new DirectionalLight(0xffffff, 3.2);
  rim.position.set(2.6, 1.2, -2.2);
  const fill = new PointLight(0xffffff, 0, 6, 1.6);
  fill.position.set(0.9, -1.1, 2);
  scene.add(hemi, key, rim, fill);
  const warm = new Color(0xffb27a);
  const blood = new Color(0xff2a14);
  const teal = new Color(0x4fe3d2);
  const mix = new Color();

  let act: Act = 'human';
  let start = performance.now();
  let frame = 0;
  let size = '';

  const draw = (t: number, clock: number) => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const p = poseAt(act, t);
    u.uShape.value = p.shape;
    u.uSpread.value = p.spread;
    u.uCure.value = p.cure;
    u.uTime.value = clock;

    const breath = Math.sin(clock * 1.7);
    const jerk = (f: number, o: number) => Math.sin(clock * f + o) * Math.sin(clock * f * 0.37 + o * 2) * p.shake;
    const twitch = p.shape > 0.95 ? Math.max(0, Math.sin(clock * 0.9) * Math.sin(clock * 2.3) - 0.75) * 0.5 * Math.sin(clock * 38) : 0;
    body.rotation.set(0.05 - 0.10 * p.lunge + 0.1 * p.shape + jerk(31, 1) * 0.07, -0.34 + 0.24 * p.lunge + Math.sin(clock * 0.45) * 0.06 + jerk(27, 4) * 0.11 + twitch * 0.2, 0.13 * p.shape + jerk(23, 2) * 0.09 + twitch * 0.12);
    body.position.set(jerk(41, 3) * 0.03, breath * 0.008, 0);
    body.scale.setScalar(1 + breath * 0.0025);
    // Portrait phones need more distance to keep the shoulders in view.
    const far = (7.1 - 2.15 * p.lunge) * Math.max(1, 0.72 / camera.aspect);
    camera.position.set(0, 0.02, far);
    camera.lookAt(0, -0.18 - 0.02 * p.lunge, 0);

    rest.visible = p.shape < 0.004;
    morph.visible = !rest.visible;
    teeth.visible = p.shape > 0.3;
    teeth.scale.setScalar(1);
    lower.position.y = (1 - p.shape) * 0.2;
    const flicker = 0.88 + 0.12 * Math.sin(clock * 13) * Math.sin(clock * 5.1);
    for (const e of eyes) {
      e.ball.visible = e.glow.visible = p.eyes > 0.01;
      e.glow.scale.setScalar(0.001 + (0.36 + 0.3 * p.lunge) * p.eyes * flicker);
    }
    eyeMat.color.setRGB(p.eyes, 0.62 * p.eyes, 0.2 * p.eyes);

    mix.copy(warm).lerp(blood, p.spread).lerp(teal, p.cure);
    rim.color.copy(mix);
    rim.intensity = 3 + 2.2 * p.spread + 3 * p.cure;
    fill.color.copy(mix);
    fill.intensity = 0.8 + 2.4 * p.spread + 5 * p.cure;
    key.intensity = 2.5 - 0.7 * p.spread;

    const pos = ash.getAttribute('position') as BufferAttribute;
    const lively = 0.25 + p.shake + p.cure;
    for (let i = 0; i < COUNT; i++) {
      const [a = 0, b = 0, c = 0, d = 0] = seeds.subarray(i * 4, i * 4 + 4);
      const y = (b + clock * (0.03 + 0.06 * c)) % 1;
      pos.setXYZ(i, (a - 0.5) * 4 + Math.sin(clock * 0.6 + d * 9) * 0.12, y * 3.6 - 1.9, (c - 0.62) * 2.6);
    }
    pos.needsUpdate = true;
    ashMat.color.copy(mix);
    ashMat.opacity = clamp(0.35 + 0.4 * lively);
    renderer.render(scene, camera);
  };

  const loop = () => {
    const now = performance.now();
    draw((now - start) / 1000, now / 1000);
    frame = requestAnimationFrame(loop);
  };

  return {
    play(next) {
      cancelAnimationFrame(frame);
      act = next;
      start = performance.now();
      loop();
    },
    still(next, t) {
      cancelAnimationFrame(frame);
      act = next;
      draw(t, t + 3);
    },
    dispose() {
      cancelAnimationFrame(frame);
      for (const e of eyes) e.ball.geometry.dispose();
      drop.dispose();
      ash.dispose();
      glowMat.map?.dispose();
      ashMat.map?.dispose();
      for (const x of [skin, ivory, eyeMat, glowMat, ashMat]) x.dispose();
      renderer.dispose();
    },
  };
}
