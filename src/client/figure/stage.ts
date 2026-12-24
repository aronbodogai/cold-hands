/* The transformation: a CC0 MakeHuman person, acted with a skeleton, facial shapes and painted skin. Built by art/person. */
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { load } from './load';
import { Arm, type Hand } from './rig';

/** Which person to show. */
export type Look = 'm' | 'f';
export type Act = 'human' | 'zombie' | 'turn' | 'cure';
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
type Key = [number, number | number[], string?];
/** Value of a track at time t. 'snap' keys arrive fast, all others ease. */
function at(keys: Key[], t: number): any {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, b, how] = keys[i]!; const [t0, a] = keys[i - 1]!;
    if (t < t1) { let k = (t - t0) / (t1 - t0); k = how === 'snap' ? 1 - (1 - k) ** 4 : how === 'in' ? k * k * k : k * k * (3 - 2 * k);
      return typeof a === 'number' ? a + ((b as number) - a) * k : a.map((x, j) => x + ((b as number[])[j]! - x) * k); }
  }
  return keys.at(-1)![1];
}
const wob = (t: number, f: number, o: number) => Math.sin(t * f + o) * 0.6 + Math.sin(t * f * 2.13 + o * 1.7) * 0.3 + Math.sin(t * f * 4.7 + o * 3.1) * 0.15;

/* Hands: [wrist xyz, elbow xyz, fingers xyz, palm xyz, curl, spread]. x is negative on the figure's right, z points at the camera. */
const HAND: Record<string, number[]> = {
  downR: [-2.25, 1.9, 0.75, -0.6, 0, -1, 0.05, -1, 0.25, 1, 0, 0.1, 0.28, 0.1], downL: [2.25, 1.9, 0.75, 0.6, 0, -1, -0.05, -1, 0.25, -1, 0, 0.1, 0.28, 0.1],
  lookR: [-1.15, 4.35, 2.9, -0.8, -1, 0, 0.42, 0.9, 0.12, 0.25, -0.15, -1, 0.16, 0.7],
  throatR: [-1.05, 5.85, 1.95, -1, -0.8, 0.4, 0.88, 0.42, 0.05, 0.1, 0.3, -1, 0.42, 0.6],
  faceL: [1.45, 6.35, 2.35, 1, -0.5, 0.7, -0.45, 0.85, -0.35, -0.55, 0.05, -0.85, 0.42, 0.9],
  faceR: [-1.4, 6.2, 2.4, -1, -0.5, 0.7, 0.45, 0.85, -0.35, 0.55, 0.05, -0.85, 0.42, 0.9],
  reachR: [-0.75, 7.6, 4.5, -0.8, -0.5, -0.2, 0.18, 0.35, 0.8, 0.2, -0.85, 0.35, 0.42, 1.2], reachL: [1.05, 7.7, 4.1, 0.8, -0.4, -0.2, -0.12, 0.5, 0.75, -0.15, -0.8, 0.45, 0.5, 1.2],
  clawR: [-2.1, 3.2, 2.6, -0.8, -0.2, -0.6, 0.1, -0.35, 0.9, 0.3, -0.9, -0.2, 0.5, 0.8], clawL: [2.2, 2.7, 2.2, 0.8, -0.1, -0.6, -0.1, -0.6, 0.8, -0.4, -0.8, -0.2, 0.42, 0.8],
  jabR: [-1.95, 5.75, 1.2, -1, -0.8, 0, 0.55, 0.5, 0.6, 0.27, -0.81, 0.43, 0.86, 0], armedR: [-2.45, 5.5, 2.3, -1, -0.8, 0, 0.55, 0.5, 0.6, 0.27, -0.81, 0.43, 0.86, 0],
};
const H = (n: string) => HAND[n]!;
const TURN: Record<string, Key[]> = {
  R: [[0, H('downR')], [0.75, H('lookR')], [1.75, H('lookR')], [2.15, H('throatR'), 'snap'], [3.1, H('throatR')], [3.4, H('faceR'), 'snap'], [4.25, H('faceR')], [4.75, H('downR'), 'in'], [6.55, H('downR')], [6.95, H('reachR'), 'snap'], [7.6, H('reachR')], [8.6, H('clawR')]],
  L: [[0, H('downL')], [2.9, H('downL')], [3.35, H('faceL'), 'snap'], [4.3, H('faceL')], [4.8, H('downL'), 'in'], [6.6, H('downL')], [7.0, H('reachL'), 'snap'], [7.6, H('reachL')], [8.6, H('clawL')]],
  // pitch, yaw, roll
  head: [[0, [0, 0, 0]], [0.7, [0.42, -0.24, 0.05]], [1.7, [0.46, -0.26, 0.04]], [2.2, [-0.38, 0.12, -0.12], 'snap'], [3.0, [-0.46, -0.1, 0.12]], [3.45, [0.15, 0.2, 0.2], 'snap'], [4.2, [0.05, -0.2, -0.22]], [4.8, [0.72, 0.04, 0.06], 'in'], [5.55, [0.76, 0.02, 0.04]], [5.68, [-0.04, 0, 0.02], 'snap'], [6.0, [-0.04, 0, 0.02]], [6.12, [-0.02, 0.05, 0.3], 'snap'], [6.6, [0, 0.04, 0.33]], [6.95, [-0.2, 0, 0.05], 'snap'], [7.6, [-0.16, 0.02, 0.05]], [8.6, [0.06, 0.05, 0.2]]],
  spine: [[0, [0, 0, 0]], [0.8, [0.05, -0.05, 0]], [2.2, [-0.12, 0.05, 0], 'snap'], [3.4, [0.12, 0.05, 0.05], 'snap'], [4.25, [0.08, -0.08, -0.05]], [4.85, [0.36, 0, 0], 'in'], [5.55, [0.36, 0, 0]], [5.75, [0.06, 0, 0], 'snap'], [6.55, [0.0, 0, 0]], [6.95, [0.34, 0, 0], 'snap'], [7.6, [0.3, 0, 0]], [8.6, [0.12, -0.04, 0.03]]],
  spread: [[0, 0.0], [0.55, 0.02], [1.7, 0.34], [2.3, 0.56], [3.3, 0.86], [4.5, 1.2]],
  zombie: [[0, 0], [2.4, 0], [3.1, 0.22], [3.5, 0.3], [4.3, 0.75], [4.9, 1]],
  jaw: [[0, 0], [0.9, 0.08], [1.8, 0.14], [2.2, 0.62, 'snap'], [2.7, 0.4], [3.0, 0.7], [3.4, 0.1], [3.9, 0.12], [4.2, 0.65], [4.8, 0.25], [5.6, 0.2], [6.5, 0.32], [6.9, 1.15, 'snap'], [7.6, 1.0], [8.6, 0.4]],
  blink: [[0, 0], [0.4, 0], [0.7, 0.35], [1.7, 0.3], [2.0, 0, 'snap'], [3.25, 0], [3.4, 1, 'snap'], [4.1, 0.9], [4.7, 1], [5.6, 1], [5.68, 0, 'snap'], [9, 0]],
  wide: [[0, 0], [1.2, 0.2], [1.75, 0.35], [2.1, 1, 'snap'], [3.2, 0.9], [3.4, 0, 'snap'], [5.6, 0], [5.7, 0.55, 'snap'], [6.8, 0.4], [7, 0.8], [8.6, 0.25]],
  fear: [[0, 0], [0.8, 0.55], [1.7, 0.8], [2.2, 1, 'snap'], [3.2, 0.9], [3.45, 0.2], [4.8, 0]],
  grit: [[0, 0], [3.2, 0], [3.4, 1, 'snap'], [4.0, 1], [4.3, 0.2], [4.8, 0]],
  snarl: [[0, 0], [5.6, 0], [6.1, 0.35], [6.6, 0.4], [6.9, 1, 'snap'], [7.6, 1], [8.6, 0.35]],
  dead: [[0, 0], [3.6, 0], [4.6, 1]],
  gaze: [[0, [0, 0]], [0.5, [-0.2, 0.42]], [1.7, [-0.2, 0.42]], [2.0, [0, -0.1], 'snap'], [3.2, [0.1, -0.25]], [5.6, [0, 0]]],
  shake: [[0, 0], [0.8, 0.12], [1.7, 0.3], [2.2, 0.35], [3.2, 0.5], [3.5, 1], [4.2, 1], [4.8, 0], [5.5, 0], [5.65, 0.25], [6.0, 0.05], [6.9, 0.35], [7.6, 0.3], [8.6, 0.06]],
  // Distance, height, aim height, sideways
  cam: [[0, [15.2, 6.6, 6.1, 0]], [1.6, [12.6, 6.4, 5.7, -0.5]], [2.3, [11.6, 6.3, 6.4, -0.3]], [4.3, [10.6, 6.6, 6.6, 0.4]], [5.5, [10.4, 6.9, 6.5, 0]], [6.6, [9.8, 6.9, 6.75, 0]], [6.95, [13.2, 6.5, 6.4, 0], 'snap'], [7.6, [12.9, 6.5, 6.4, 0]], [8.8, [12.4, 6.6, 6.25, 0]]],
  key: [[0, 1], [2.0, 1], [2.1, 0.35, 'snap'], [2.2, 1, 'snap'], [3.3, 0.9], [3.4, 0.2, 'snap'], [3.5, 1.1, 'snap'], [4.0, 0.7], [4.05, 0.15, 'snap'], [4.2, 0.9, 'snap'], [4.65, 0.5], [4.75, 0.03, 'snap'], [5.6, 0.03], [5.66, 1.9, 'snap'], [5.8, 0.75], [6.5, 0.7], [6.6, 0.15, 'snap'], [6.78, 0.1], [6.84, 1.7, 'snap'], [7.6, 1], [9, 0.8]],
  red: [[0, 0], [2, 0.1], [3.4, 0.5], [4.7, 0.5], [4.8, 0.22], [5.6, 0.22], [5.7, 1, 'snap'], [9, 0.9]],
};
const last = (k: Record<string, Key[]>) => Object.fromEntries(Object.entries(k).map(([n, v]) => [n, [[0, v.at(-1)![1]] as Key]]));
const HUMAN = { ...Object.fromEntries(Object.entries(TURN).map(([n, v]) => [n, [[0, v[0]![1]] as Key]])), smile: [[0, 0], [0.4, 0], [1.2, 0.75], [4, 0.6]] as Key[], head: [[0, [0.1, 0, 0]], [0.5, [0.1, 0, 0]], [0.9, [-0.05, 0.03, 0.05]], [1.4, [0.03, 0.02, 0.03]]] as Key[], cam: [[0, [15.2, 6.6, 6.1, 0]], [3, [13.4, 6.7, 6.25, 0]]] as Key[] };
const ZOMBIE = last(TURN);
const CURE: Record<string, Key[]> = { ...ZOMBIE,
  R: [[0, H('clawR')], [0.55, H('armedR')], [0.85, H('armedR')], [1.0, H('jabR'), 'snap'], [2.3, H('jabR')], [2.8, H('armedR')], [3.7, H('downR')]], L: [[0, H('clawL')], [1.0, H('clawL')], [1.15, H('faceL'), 'snap'], [2.6, H('faceL')], [3.8, H('downL')]],
  head: [[0, [0.06, 0.05, 0.2]], [0.9, [-0.05, 0.25, 0.2]], [1.05, [-0.3, 0.32, 0.26], 'snap'], [2.2, [-0.42, 0.1, 0.1]], [3.2, [0.5, 0, 0]], [4.0, [0.42, 0, 0]], [4.9, [0, 0, 0]]],
  spine: [[0, [0.12, 0, 0]], [1.1, [-0.1, 0.05, 0], 'snap'], [2.4, [-0.14, 0, 0]], [3.2, [0.16, 0, 0]], [4.8, [0, 0, 0]]],
  spread: [[0, 1.2], [1.15, 1.2], [3.6, 0.0]], zombie: [[0, 1], [1.3, 1], [3.0, 0]], dead: [[0, 1], [1.6, 1], [2.6, 0]], snarl: [[0, 0.35], [1, 0.8], [2.2, 0.3], [2.8, 0]],
  jaw: [[0, 0.4], [1.05, 0.95, 'snap'], [2.2, 0.7], [3, 0.25], [3.6, 0.35], [4.8, 0]], wide: [[0, 0.25], [1.05, 1, 'snap'], [2.2, 0.8], [2.8, 0]], blink: [[0, 0], [2.3, 0], [2.7, 1], [3.7, 1], [4.4, 0]], fear: [[0, 0], [2, 0.6], [3.8, 0.4], [4.8, 0]], smile: [[0, 0], [4.4, 0], [5.2, 0.6]], grit: [[0, 0]], gaze: [[0, [0, 0]]],
  shake: [[0, 0.06], [1.0, 0.7, 'snap'], [2.4, 0.5], [3.2, 0.1], [4.5, 0]], cam: [[0, [12.4, 6.6, 6.25, 0]], [1.1, [10.8, 6.4, 6.3, -0.4], 'snap'], [3.2, [11.5, 6.5, 6.3, 0]], [5.2, [13.4, 6.7, 6.25, 0]]],
  key: [[0, 0.8], [1.0, 0.5], [1.05, 1.5, 'snap'], [1.6, 0.8], [4.5, 1]], red: [[0, 0.9], [1.4, 0.4], [2.4, 0]], cure: [[0, 0], [1.05, 0], [1.4, 1], [2.8, 1], [4.4, 0]], arm: [[0, 0], [0.5, 1], [3.0, 1], [3.4, 0]], push: [[0, 0], [1.15, 0], [2.0, 1]] };
const ACTS: Record<Act, Record<string, Key[]>> = { human: HUMAN as any, zombie: ZOMBIE as any, turn: TURN, cure: CURE };
export const SECONDS: Record<Act, number> = { human: 1.2, zombie: 0, turn: 7.1, cure: 4.6 };

/** Quiet mode, for secrets seen among other players: no colour, no flashes, and every outcome takes equally long. */
export const QUIET_SECONDS = Math.max(...Object.values(SECONDS));
const QUIET_FILTER = 'grayscale(1) contrast(.9) brightness(.8)';
export async function createStage(canvas: HTMLCanvasElement, look: Look, url: (name: string) => string = (n) => `/figure/${n}`) {
  let quiet = false;
  const L = new T.TextureLoader();
  const tex = (n: string, srgb = true) => L.loadAsync(url(n)).then((t) => { if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; return t; });
  const parts = ['head', 'hands', 'body'] as const;
  const [D, skins, rest] = await Promise.all([load(url(`${look}/person.bin`)), Promise.all(parts.map((p) => Promise.all([tex(`${look}/${p}_a.webp`), tex(`${look}/${p}_z.webp`), tex(`${look}/${p}_an.webp`, false), tex(`${look}/${p}_zn.webp`, false), tex(`${look}/${p}_m.webp`, false)]))),
    Promise.all([tex(`${look}/shirt.webp`), tex(`${look}/shirt_n.webp`, false), tex(`${look}/eyes.webp`), tex('teeth.webp'), tex('tongue.webp'), tex('lashes.webp'), tex('brows.webp'), tex(`${look}/hair.webp`)])]);
  const [shirtT, shirtN, eyesT, teethT, tongueT, lashT, browT, hairT] = rest;
  const r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.NoToneMapping;
  const scene = new T.Scene(); scene.background = new T.Color(0x050607); scene.fog = new T.Fog(0x050607, 12, 30);
  const pm = new T.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.1;
  const U = { uSpread: { value: 0 }, uTime: { value: 0 }, uCure: { value: 0 }, uDead: { value: 0 }, uGaze: { value: new T.Vector2() }, uZ: { value: 0 }, uFade: { value: 0 } };
  const NOI = 'float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}';
  const mats: T.Material[] = [];
  const skinMat = (i: number) => {
    const [a, z, an, zn, m] = skins[i]!; const mat = new T.MeshPhysicalMaterial({ map: a, normalMap: an, normalScale: new T.Vector2(1, 1), roughness: 0.6, specularIntensity: 0.7 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { tZ: { value: z }, tZN: { value: zn }, tM: { value: m } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP0=position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vP0;uniform sampler2D tZ,tZN,tM;uniform float uSpread,uTime,uCure;${NOI}\nfloat gS,gV,gF;vec3 gM;`)
        .replace('#include <map_fragment>', `vec4 A=texture2D(map,vMapUv);vec3 Z=texture2D(tZ,vMapUv).rgb;gM=texture2D(tM,vMapUv).rgb;
          float e=gM.r; gS=smoothstep(e-.005,e+.085,uSpread); float lead=smoothstep(e-.13,e-.02,uSpread); gV=gM.g*lead; gF=lead*(1.-gS);
          vec3 c=mix(A.rgb,A.rgb*vec3(.86,.80,.86),lead*.6); c=mix(c,vec3(.022,.010,.026),gV*(1.-gS)*.9); diffuseColor.rgb=mix(c,Z,gS);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.52+.10*n3(vP0*40.),gM.b,gS);')
        .replace('#include <normal_fragment_maps>', T.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(tZN,vNormalMapUv).xyz,gS)*2.0-1.0;'))
        .replace('#include <lights_physical_pars_fragment>', T.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance *', 'vec3 wr=mix(vec3(.34,.10,.05),vec3(.10,.07,.06),gS);reflectedLight.directDiffuse += saturate((vec3(dot(geometryNormal,directLight.direction))+wr)/(1.+wr))*directLight.color *'))
        .replace('#include <emissivemap_fragment>', `float pulse=.7+.3*sin(uTime*9.-gM.r*60.); totalEmissiveRadiance+=vec3(.05,.75,.62)*uCure*(gM.g*1.1*pulse*max(gS,gF)+gF*.35);`)
        .replace('#include <dithering_fragment>','gl_FragColor=clamp(gl_FragColor,0.,40.);');
    };
    mats.push(mat); return mat;
  };
  const std = (o: T.MeshPhysicalMaterialParameters, hook?: (s: T.WebGLProgramParametersWithUniforms) => void) => { const m = new T.MeshPhysicalMaterial(o); if (hook) m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); hook(s); }; mats.push(m); return m; };
  // Eyes turn around their own centres, which move with the shape of the face.
  const mean = (g: T.BufferGeometry, sign: number) => { const p = g.getAttribute('position')!, q = g.morphAttributes.position![D.morphs.indexOf('zombie')]!; const a = new T.Vector3(), b = new T.Vector3(); let n = 0; for (let i = 0; i < p.count; i++) if (p.getX(i) * sign > 0) { a.x += p.getX(i); a.y += p.getY(i); a.z += p.getZ(i); b.x += q.getX(i); b.y += q.getY(i); b.z += q.getZ(i); n++; } return [a.divideScalar(n), b.divideScalar(n)] as const; };
  const cl = mean(D.geo.eyes, 1), cr = mean(D.geo.eyes, -1);
  const gaze = (s: T.WebGLProgramParametersWithUniforms) => { Object.assign(s.uniforms, { cL: { value: cl[0] }, cR: { value: cr[0] }, dL: { value: cl[1] }, dR: { value: cr[1] } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uGaze;uniform float uZ;uniform vec3 cL,cR,dL,dR;').replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
      {vec3 c=position.x>0.?cL+dL*uZ:cR+dR*uZ;vec3 q=transformed-c;float a=uGaze.x,b=uGaze.y;q.yz=mat2(cos(b),sin(b),-sin(b),cos(b))*q.yz;q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz;transformed=c+q;}`); };
  const M: Record<string, T.Material> = {
    head: skinMat(0), hands: skinMat(1), body: skinMat(2),
    shirt: std({ map: shirtT, normalMap: shirtN, color: look === 'f' ? 0x565f4c : 0x39434a, roughness: 0.95, side: T.DoubleSide, specularIntensity: 0.5 }, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP0=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP0;uniform float uZ;${NOI}\nfloat gB;`).replace('#include <map_fragment>', `#include <map_fragment>
        float g0=n3(vP0*2.2)*.6+n3(vP0*6.)*.3+n3(vP0*19.)*.15; float fall=smoothstep(2.9,5.6,vP0.y)*smoothstep(1.5,.1,abs(vP0.x))*step(.3,vP0.z); gB=smoothstep(.62,.72,g0*.75+fall*.42)*uZ; float dirt=smoothstep(.45,.8,g0)*uZ; diffuseColor.rgb*=1.-.45*dirt; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.002,.003),gB*.95);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.82,gB);'); }),
    eyes: std({ map: eyesT, roughness: 0.25, specularIntensity: 0.6 }, (s) => { gaze(s);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uDead;${NOI}`).replace('#include <map_fragment>', `vec4 t=texture2D(map,vMapUv);vec3 c=t.rgb*vec3(.92,.88,.86);vec2 k=vMapUv.x>.5&&vMapUv.y>.5?vec2(.854,.850):vec2(.645,.645);k=distance(vMapUv,vec2(.71,.704))<.17?vec2(.708,.702):vec2(.29,.292);
        float d=distance(vMapUv,k);float iris=1.-smoothstep(.100,.122,d);vec3 q=vec3(vMapUv*30.,1.);float bl=pow(1.-abs(2.*n3(q*vec3(1.,1.,1.)+n3(q*2.)*2.)-1.),9.);
        vec3 dead=mix(vec3(.30,.23,.16),vec3(.20,.015,.012),clamp(bl*.9+smoothstep(.13,.28,d)*.75,0.,1.));dead=mix(dead,mix(vec3(.40,.43,.35),vec3(.17,.22,.19),smoothstep(.05,.115,d)),iris);dead=mix(dead,vec3(.03),1.-smoothstep(.012,.022,d));
        diffuseColor.rgb=mix(c,dead,uDead);`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*uDead*iris*.05;'); }),
    cornea: std({ color: 0x000000, transparent: true, opacity: 0.10, roughness: 0.03, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 5, depthWrite: false }, gaze),
    teeth: std({ map: teethT, alphaTest: 0.5, roughness: 0.28, color: 0xd8d0c4 }, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uZ;${NOI}`).replace('#include <map_fragment>', '#include <map_fragment>\nfloat gr=n3(vec3(vMapUv*45.,2.));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*mix(vec3(.62,.46,.24),vec3(.24,.07,.05),smoothstep(.42,.68,gr)),uZ);'); }),
    tongue: std({ map: tongueT, roughness: 0.35, color: 0xb06a66 }, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uZ;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.03,.045),uZ*.85);'); }),
    lashes: std({ map: lashT, transparent: true, side: T.DoubleSide, roughness: 1, color: 0x222222, depthWrite: false }),
    brows: std({ map: browT, transparent: true, side: T.DoubleSide, roughness: 1, color: 0x6a5040, depthWrite: false }),
    hair: std({ map: hairT, side: T.DoubleSide, roughness: 0.78, color: look === 'f' ? 0xd8b090 : 0xffffff, alphaTest: 0.35, alphaToCoverage: true, specularIntensity: 0.3 }, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP0=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP0;uniform float uZ;${NOI}`).replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a-=uZ*(smoothstep(.55,.80,n3(vP0*2.6+3.)*.5+n3(vP0*vec3(70.,7.,16.))*.5)*.9+.06);diffuseColor.rgb*=1.-.55*uZ;'); }),
  };
  const fig = new T.Group(); fig.add(D.bones[0]!); const meshes: T.SkinnedMesh[] = [];
  for (const k in D.geo) { const m = new T.SkinnedMesh(D.geo[k], M[k]); m.frustumCulled = false; m.bind(D.skel, new T.Matrix4()); m.castShadow = !['cornea', 'lashes', 'brows', 'eyes'].includes(k); m.receiveShadow = !['cornea', 'lashes'].includes(k); if (k === 'cornea') m.renderOrder = 2; if (k === 'lashes') m.renderOrder = 3; fig.add(m); meshes.push(m); }
  scene.add(fig); fig.updateMatrixWorld(true);
  const B = Object.fromEntries(D.bones.map((b) => [b.name, b])); const R = new Arm(B, 'R'), Lf = new Arm(B, 'L');

  // Syringe, held in the right fist.
  const syr = new T.Group(); const glass = std({ color: 0xcfe8e6, transparent: true, opacity: 0.28, roughness: 0.05, clearcoat: 1, envMapIntensity: 5, depthWrite: false }); const fluid = std({ color: 0x18b8a6, emissive: 0x1fd0bc, emissiveIntensity: 1.3, roughness: 0.2 }); const steel = std({ color: 0xc9d0d2, metalness: 1, roughness: 0.25, envMapIntensity: 6 }); const plast = std({ color: 0xdedbd0, roughness: 0.5 });
  const cyl = (a: number, b: number, h: number, y: number, m: T.Material) => { const c = new T.Mesh(new T.CylinderGeometry(a, b, h, 24), m); c.position.y = y; c.castShadow = m !== glass; syr.add(c); return c; };
  cyl(0.13, 0.13, 1.1, 0, glass).renderOrder = 4; const liq = cyl(0.105, 0.105, 0.9, 0.08, fluid); cyl(0.05, 0.09, 0.14, 0.62, plast); cyl(0.012, 0.016, 0.75, 1.02, steel); cyl(0.24, 0.24, 0.045, -0.56, plast); const rod = new T.Group(); syr.add(rod); for (const [a, h, y] of [[0.035, 1, -0.9], [0.17, 0.05, -1.4], [0.11, 0.1, -0.4]] as const) { const c = new T.Mesh(new T.CylinderGeometry(a, a, h, 20), plast); c.position.y = y; rod.add(c); }
  scene.add(syr);

  // Light: one failing tube above, red spill from behind.
  const key = new T.SpotLight(0xe6f1ea, 0, 40, 0.5, 0.7, 1.2); key.position.set(-2.6, 13.2, 8.2); key.target.position.set(0, 6, 0.8); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.camera.near = 3; key.shadow.camera.far = 20; key.shadow.radius = 3; scene.add(key, key.target);
  const rim = new T.SpotLight(0xffffff, 0, 40, 0.8, 0.8, 1.2); rim.position.set(5.2, 8.6, -5); rim.target.position.set(0, 6.4, 0.5); scene.add(rim, rim.target);
  const rim2 = new T.SpotLight(0x8fb4c8, 0, 40, 0.8, 0.8, 1.2); rim2.position.set(-6, 8, -4.5); rim2.target.position.set(0, 6.4, 0.5); scene.add(rim2, rim2.target);
  const fill = new T.PointLight(0xffffff, 0, 20, 1.4); fill.position.set(1.8, 3.6, 6.5); scene.add(fill);
  const warm = new T.Color(0xffd2ae), blood = new T.Color(0xff2412), teal = new T.Color(0x38e0cc), mix = new T.Color();
  // Room: a dim wall with soft light pools, and drifting dust.
  const wall = new T.Mesh(new T.PlaneGeometry(60, 40), new T.ShaderMaterial({ fog: false, depthWrite: false, uniforms: { ...U, uK: { value: 1 }, uC: { value: mix } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float uK,uTime;uniform vec3 uC;${NOI}void main(){vec2 p=(u-.5)*vec2(60.,40.);float s=n3(vec3(p*.35,1.))*.5+n3(vec3(p*1.7,4.))*.3+n3(vec3(p*vec2(6.,.8),7.))*.2;float tile=smoothstep(.0,.05,abs(fract(p.x/3.1)-.5))*smoothstep(.0,.05,abs(fract(p.y/3.1)-.5));vec3 c=vec3(.050,.060,.056)*exp(-dot(p-vec2(-1.5,5.),p-vec2(-1.5,5.))*.012)*uK*2.4+uC*.11*exp(-dot(p-vec2(7.5,-1.),p-vec2(7.5,-1.))*.022);gl_FragColor=vec4(c*(.45+.9*s)*(.72+.28*tile),1.);}` })); wall.position.set(0, 7, -11); scene.add(wall);
  const N = 160, sd = Float32Array.from({ length: N * 4 }, () => Math.random()), dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); dg.setAttribute('s', new T.BufferAttribute(sd, 4));
  const dust = new T.Points(dg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: U.uTime, uC: { value: mix }, uPx: { value: 1 } }, vertexShader: 'attribute vec4 s;uniform float uTime,uPx;varying float a;void main(){vec3 p=vec3((s.x-.5)*12.+sin(uTime*.3+s.w*20.)*.5,1.+mod(s.y*11.-uTime*(.08+.15*s.z),11.),-4.+s.w*12.);vec4 q=modelViewMatrix*vec4(p,1.);a=.10+.35*fract(s.z*7.);gl_PointSize=uPx*(.6+1.8*fract(s.z*13.))*26./-q.z;gl_Position=projectionMatrix*q;}', fragmentShader: 'varying float a;uniform vec3 uC;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4((uC*.7+.3)*a*smoothstep(.5,.0,d),1.);}' })); dust.frustumCulled = false; scene.add(dust);

  // Film look: bloom, lens fringe, grain, vignette.
  const cam = new T.PerspectiveCamera(27, 1, 0.5, 60); const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }), b1 = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }), b2 = b1.clone();
  const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}'; const quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; const flat = new T.Scene(); flat.add(quad); const oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blur = new T.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, d: { value: new T.Vector2() }, k: { value: 0 } }, vertexShader: vs, fragmentShader: 'varying vec2 u;uniform sampler2D t;uniform vec2 d;uniform float k;void main(){vec3 c=vec3(0.);float w=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);vec3 q=clamp(texture2D(t,u+d*float(i)).rgb,0.,6.);c+=max(q-k,0.)*g;w+=g;}gl_FragColor=vec4(c/w,1.);}' });
  const post = new T.ShaderMaterial({ depthTest: false, uniforms: { t: { value: rt.texture }, b: { value: b2.texture }, uTime: U.uTime, hit: { value: 0 }, asp: { value: 1 }, fade: U.uFade }, vertexShader: vs, fragmentShader: `varying vec2 u;uniform sampler2D t,b;uniform float uTime,hit,asp,fade;
    vec3 aces(vec3 x){x*=.92;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}float r(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec2 c=u-.5;float l=dot(c,c);vec2 o=c*(.0022+.02*hit)*(.3+l*3.);float tear=hit*step(.985,r(vec2(floor(u.y*40.),floor(uTime*24.))))*.03;vec2 q=u+vec2(tear,0.);vec3 x=vec3(texture2D(t,q+o).r,texture2D(t,q).g,texture2D(t,q-o).b);x=clamp(x,0.,30.)+texture2D(b,q).rgb*.5;
    x*=1.-smoothstep(.12,.75,length(c*vec2(mix(1.,asp,.5),1.)))*.75;x=aces(x*1.25);x=pow(x,vec3(1./2.2));x=mix(x,x*x*(3.-2.*x),.35);x+=(r(u*vec2(917.,613.)+fract(uTime)*7.)-.5)*.045*(1.-.5*x);gl_FragColor=vec4(x*(1.-fade),1.);}` });
  const pass = (m: T.Material, to: T.WebGLRenderTarget | null) => { quad.material = m; r.setRenderTarget(to); r.render(flat, oc); };
  let size = '', dpr = Math.min(devicePixelRatio, 2);
  const v3 = new T.Vector3();

  function draw(act: Act, t: number, clock: number) {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    if (size !== `${w}x${h}x${dpr}`) { size = `${w}x${h}x${dpr}`; r.setPixelRatio(dpr); r.setSize(w, h, false); const W = Math.round(w * dpr), Hh = Math.round(h * dpr); rt.setSize(W, Hh); b1.setSize(W >> 2, Hh >> 2); b2.setSize(W >> 2, Hh >> 2); cam.aspect = w / h; cam.updateProjectionMatrix(); (dust.material as T.ShaderMaterial).uniforms.uPx!.value = dpr * h / 700; post.uniforms.asp!.value = w / h; }
    const K = ACTS[act], g = (n: string, d: any = 0) => (K[n] ? at(K[n]!, t) : d);
    const z = g('zombie'), sh = g('shake'), calm = 1 - Math.min(1, sh * 2);
    const slow = Math.sin(clock * 1.55);
    // Dead muscles do not move smoothly: hold, then jump.
    const jig = z * (act === 'zombie' || t > 7.4 ? 1 : 0) * Math.max(0, Math.sin(clock * 0.83) * Math.sin(clock * 2.07) - 0.55) * 2;
    const sp = g('spine'), hd = g('head');
    B.spine01!.rotation.set(sp[0] + slow * 0.010 + wob(clock, 17, 1) * sh * 0.035, sp[1] + wob(clock, 0.6, 3) * 0.02 + wob(clock, 15, 2) * sh * 0.045, sp[2] + wob(clock, 0.5, 5) * 0.012 * (1 + 2 * z) + wob(clock, 19, 4) * sh * 0.03);
    B.neck01!.rotation.set(hd[0] * 0.4, hd[1] * 0.35, hd[2] * 0.4); B.neck03!.rotation.set(hd[0] * 0.2, hd[1] * 0.2, hd[2] * 0.2);
    B.head!.rotation.set(hd[0] * 0.4 + wob(clock, 0.7, 1) * 0.015 * calm + wob(clock, 29, 5) * sh * 0.05 + jig * 0.05, hd[1] * 0.45 + wob(clock, 0.53, 2) * 0.03 + wob(clock, 26, 7) * sh * 0.08 + jig * 0.14 * Math.sin(clock * 33), hd[2] * 0.4 + wob(clock, 0.41, 4) * 0.015 + wob(clock, 31, 9) * sh * 0.05 + jig * 0.1);
    for (const s of ['L', 'R']) B['clavicle.' + s]!.rotation.set(0, 0, 0);
    const hand = (k: number[], o: number): Hand => { const q = 0.055 * sh + 0.012; return { at: [k[0]! + wob(clock, 23, o) * q, k[1]! + slow * 0.02 + wob(clock, 21, o + 2) * q, k[2]! + wob(clock, 19, o + 4) * q], elbow: k.slice(3, 6), fingers: k.slice(6, 9), palm: k.slice(9, 12), curl: k[12]! + wob(clock, 16, o + 6) * (0.06 * sh + 0.02 * z), spread: k[13]! }; };
    R.pose(hand(g('R'), 1)); Lf.pose(hand(g('L'), 5));
    // Living eyes blink; dead ones do not.
    const bt = (clock % 3.7) / 0.16, auto = bt < 1 ? Math.sin(bt * Math.PI) : 0;
    const val: Record<string, number> = { zombie: z, jaw: g('jaw') + slow * 0.03 * z + jig * 0.12, blink: clamp(Math.max(g('blink'), auto * (1 - z) * calm)), wide: g('wide'), snarl: g('snarl') + 0.1 * jig, fear: g('fear') + wob(clock, 9, 2) * 0.12 * g('fear'), grit: g('grit'), smile: g('smile') };
    for (const m of meshes) if (m.morphTargetInfluences) D.morphs.forEach((n, i) => { m.morphTargetInfluences![i] = val[n] ?? 0; });
    const gz = g('gaze'), dart = (1 - g('dead')) * (Math.floor(clock * 1.3) % 3 - 1) * 0.03;
    U.uGaze.value.set(gz[0] + dart - (B.head!.rotation.y) * 0.5, gz[1]); U.uSpread.value = g('spread') * 1.0; U.uTime.value = clock; U.uCure.value = g('cure'); U.uDead.value = g('dead'); U.uZ.value = z;
    scene.updateMatrixWorld(true);
    const armed = g('arm'); syr.visible = armed > 0.01;
    if (syr.visible) { const a = B['finger3-1.R']!.getWorldPosition(new T.Vector3()), f = B['finger3-2.R']!.getWorldPosition(new T.Vector3()); const neck = B.neck01!.localToWorld(v3.set(-0.38, 0.35, 0.45)); syr.position.copy(a).add(f).add(B['finger2-2.R']!.getWorldPosition(new T.Vector3())).divideScalar(3); syr.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), neck.clone().sub(syr.position).normalize()); syr.scale.setScalar(1.05 * armed); { const st = ease(0.92, 1.0, t) * (1 - ease(2.3, 2.6, t)); const dir = neck.clone().sub(syr.position).normalize(); syr.position.lerp(neck.clone().addScaledVector(dir, -1.32), st); } const p = g('push'); liq.scale.y = Math.max(0.02, 1 - p); liq.position.y = 0.08 + 0.45 * p; rod.position.y = 0.72 * p; }
    const c = g('cam'); const far = c[0] * Math.max(1, 0.62 / cam.aspect) * (cam.aspect > 0.9 ? 0.92 : 1); const jolt = (act === 'turn' ? ease(6.84, 6.95, t) * (1 - ease(7.0, 7.9, t)) + ease(5.62, 5.68, t) * (1 - ease(5.7, 6.0, t)) * 0.6 : act === 'cure' ? ease(1, 1.05, t) * (1 - ease(1.1, 1.6, t)) * 0.7 : 0) * (quiet ? 0 : 1);
    cam.position.set(c[3] + wob(clock, 0.5, 1) * 0.12 + wob(clock, 34, 2) * jolt * 0.16, c[1] + 0.3 + wob(clock, 0.43, 4) * 0.09 + wob(clock, 37, 6) * jolt * 0.16, far); cam.lookAt(c[3] * 0.4, c[2] + 0.42, 0.6); cam.rotateZ(wob(clock, 0.37, 7) * 0.008 + wob(clock, 29, 8) * jolt * 0.03);
    const red = quiet ? 0 : g('red'), cu = quiet ? 0 : g('cure'); mix.copy(warm).lerp(blood, red).lerp(teal, cu); const buzz = 1 - 0.07 * (Math.sin(clock * 61) > 0.4 ? 1 : 0) * (0.4 + z); const k = quiet ? 0.9 : g('key') * buzz;
    key.intensity = 62 * k; rim.color.copy(mix); rim.intensity = 60 + 95 * red + 90 * cu; rim2.intensity = 45 * (0.3 + 0.7 * k); fill.color.copy(mix); fill.intensity = 2.2 + 3.5 * red + 9 * cu; scene.environmentIntensity = 0.04 + 0.10 * Math.min(1.2, k);
    (wall.material as T.ShaderMaterial).uniforms.uK!.value = k; post.uniforms.hit!.value = jolt; U.uFade.value = act === 'turn' ? 0 : 0;
    r.setRenderTarget(rt); r.render(scene, cam); blur.uniforms.t!.value = rt.texture; blur.uniforms.d!.value.set(1.4 / b1.width, 0); blur.uniforms.k!.value = 0.85; pass(blur, b1); blur.uniforms.t!.value = b1.texture; blur.uniforms.d!.value.set(0, 1.4 / b1.height); blur.uniforms.k!.value = 0; pass(blur, b2); pass(post, null);
  }
  // Compile the shaders now, so the first look does not stutter.
  syr.visible = true; r.setRenderTarget(rt); await r.compileAsync(scene, cam); r.setRenderTarget(null);
  let raf = 0; const stop = () => cancelAnimationFrame(raf);
  return {
    play(act: Act) { stop(); const t0 = performance.now(); let prev = t0, slowN = 0; const f = () => { const n = performance.now(); const dt = n - prev; prev = n; if (dt > 30 && dt < 400) slowN++; else slowN = Math.max(0, slowN - 0.5); if (slowN > 20 && dpr > 1) { dpr = Math.max(1, dpr * 0.75); slowN = 0; } draw(act, (n - t0) / 1000, n / 1000); raf = requestAnimationFrame(f); }; f(); },
    quiet(on: boolean) { quiet = on; canvas.style.filter = on ? QUIET_FILTER : ''; },
    still(act: Act, t: number, clock = t + 10) { stop(); draw(act, t, clock); }, stop,
    dispose() { stop(); for (const m of [...mats, blur, post]) m.dispose(); for (const k in D.geo) D.geo[k].dispose(); for (const x of [...skins.flat(), ...rest]) x.dispose(); r.dispose(); r.forceContextLoss(); },
  };
}
