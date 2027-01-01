// Scanned human bodies on the game's rig: loading, refinement, binding, skin shading, and garments cut from the body surface.
// The meshes come from Microsoft Rocketbox (MIT) through tools/build_models.py.
import * as T from '../../vendor/three.bundle.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const RAD = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Order shared with tools/build_models.py.
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'x0', 'x1', 'clavL', 'clavR', 'upL', 'upR', 'twL', 'twR', 'jaw', 'lid'];
for (const s of 'LR') for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) BONES.push(`f${s}${i}${j}`);
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

// ---------------------------------------------------------------- loading
export const MODELS = {};
// Phones get fewer triangles: k stretches how coarse a garment's mesh may be, and above 1 the scans keep their original mesh.
export const LITE = { k: 1 };
const NAMES = ['man', 'woman', 'orrin', 'sable', 'khepra', 'rusk', 'ilse', 'marek'], HAIR = ['sable', 'khepra', 'ilse', 'marek'];
export async function loadModels(progress = () => {}) {
  let done = 0; const total = NAMES.length * 4 + HAIR.length, tick = (v) => { progress(++done / total); return v; };
  const get = async (u, kind) => { const r = await fetch(`models/${u}`); if (!r.ok) throw new Error(`models/${u}: ${r.status}`); return tick(await r[kind]()); };
  const tl = new T.TextureLoader(), tex = async (u, srgb) => { const t = tick(await tl.loadAsync(`models/${u}.webp`)); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
  await Promise.all(NAMES.map(async (n) => {
    const [info, bin, c, nm, h] = await Promise.all([get(n + '.json', 'json'), get(n + '.bin', 'arrayBuffer'), tex(n + '-c', true), tex(n + '-n'), HAIR.includes(n) ? tex(n + '-h', true) : null]);
    MODELS[n] = { ...(LITE.k > 1 ? unpack(info, bin) : refine(unpack(info, bin))), info, map: c, nor: nm, hair: h };
  }));
}
function unpack(d, buf) {
  const n = d.n; let o = 0; const take = (A, k) => { const a = new A(buf, o, k); o += a.byteLength; return a; };
  const qp = take(Uint16Array, n * 3), qu = take(Uint16Array, n * 2), qn = take(Int8Array, n * 3), si = take(Uint8Array, n * 4), sw = take(Uint8Array, n * 4); o += o % 2; const idx = take(Uint16Array, d.idx);
  const P = new Float32Array(n * 3), U = new Float32Array(n * 2), N = new Float32Array(n * 3), W = new Float32Array(n * 4);
  for (let i = 0; i < n * 3; i++) { P[i] = d.lo[i % 3] + (qp[i] / 65535) * (d.hi[i % 3] - d.lo[i % 3]); N[i] = qn[i] / 127; }
  for (let i = 0; i < n * 2; i++) U[i] = d.ulo[i % 2] + (qu[i] / 65535) * (d.uhi[i % 2] - d.ulo[i % 2]);
  for (let i = 0; i < n * 4; i++) W[i] = sw[i] / 255;
  const parts = {}; for (const k in d.parts) parts[k] = Array.from(idx.subarray(d.parts[k][0], d.parts[k][0] + d.parts[k][1]));
  return { P, N, U, I: Array.from(si), W, parts };
}
// Blends two sets of four bone weights, keeps the strongest four and appends them to oi, ow.
const _bi = new Int32Array(8), _bw = new Float32Array(8);
function blendW(I, W, a, b, t, oi, ow) {
  let n = 0; for (let s = 0; s < 2; s++) { const v = (s ? b : a) * 4, q = s ? t : 1 - t; for (let k = 0; k < 4; k++) { const w = W[v + k] * q; if (w <= 0) continue; const i = I[v + k]; let e = 0; while (e < n && _bi[e] !== i) e++; if (e === n) { _bi[n] = i; _bw[n++] = w; } else _bw[e] += w; } }
  for (let k = 0; k < 4 && k < n; k++) { let m = k; for (let e = k + 1; e < n; e++) if (_bw[e] > _bw[m]) m = e; if (m !== k) { const i = _bi[k], w = _bw[k]; _bi[k] = _bi[m]; _bw[k] = _bw[m]; _bi[m] = i; _bw[m] = w; } }
  const c = Math.min(4, n); let s = 0; for (let k = 0; k < c; k++) s += _bw[k]; for (let k = 0; k < 4; k++) { oi.push(k < c ? _bi[k] : 0); ow.push(k < c ? _bw[k] / (s || 1) : 0); }
}
// One level of Phong tessellation: four times the triangles, with curved outlines.
function refine(g) {
  const P = Array.from(g.P), N = Array.from(g.N), U = Array.from(g.U), I = g.I.slice(), W = Array.from(g.W), n = g.P.length / 3, key = new Map(), id = new Int32Array(n), sm = [];
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`; if (!key.has(k)) { key.set(k, key.size); sm.push(0, 0, 0); } const q = (id[i] = key.get(k)); for (let c = 0; c < 3; c++) sm[q * 3 + c] += N[i * 3 + c]; }
  for (let i = 0; i < sm.length; i += 3) { const l = Math.hypot(sm[i], sm[i + 1], sm[i + 2]) || 1; sm[i] /= l; sm[i + 1] /= l; sm[i + 2] /= l; }
  const mids = new Map(), mid = (a, b) => {
    if (a > b) [a, b] = [b, a]; const k = a * 65536 + b; if (mids.has(k)) return mids.get(k); const q = P.length / 3, m = [0, 1, 2].map((c) => (P[a * 3 + c] + P[b * 3 + c]) / 2), out = [0, 0, 0];
    for (const v of [a, b]) { const s = id[v] * 3, d = (m[0] - P[v * 3]) * sm[s] + (m[1] - P[v * 3 + 1]) * sm[s + 1] + (m[2] - P[v * 3 + 2]) * sm[s + 2]; for (let c = 0; c < 3; c++) out[c] += (m[c] - d * sm[s + c]) / 2; }
    const nn = [0, 1, 2].map((c) => N[a * 3 + c] + N[b * 3 + c]), l = Math.hypot(...nn) || 1; for (let c = 0; c < 3; c++) { P.push(lerp(m[c], out[c], 0.7)); N.push(nn[c] / l); } U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2); blendW(I, W, a, b, 0.5, I, W); mids.set(k, q); return q;
  };
  const parts = {}; for (const k in g.parts) { const t = g.parts[k], o = []; for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a); o.push(a, x, z, x, b, y, z, y, c, x, y, z); } parts[k] = o; }
  return { P: new Float32Array(P), N: new Float32Array(N), U: new Float32Array(U), I, W, parts };
}

// ---------------------------------------------------------------- binding
const frame = (x, y) => { const Y = y.clone().normalize(), X = x.clone().addScaledVector(Y, -x.dot(Y)).normalize(); return [X, Y, X.clone().cross(Y)]; };
// Maps the source segment a0-a1 onto b0-b1: aligned, stretched to length, and thickened by w (depth) and wz (width).
function align(a0, a1, ax, b0, b1, bx, w = 1, wz = w) {
  const [sx, sy, sz] = frame(ax, a0.clone().sub(a1)), [tx, ty, tz] = frame(bx, b0.clone().sub(b1)), L = b0.distanceTo(b1) / a0.distanceTo(a1);
  return new T.Matrix4().makeTranslation(b0.x, b0.y, b0.z).multiply(new T.Matrix4().makeBasis(tx, ty, tz)).multiply(new T.Matrix4().makeScale(w, L, wz)).multiply(new T.Matrix4().makeBasis(sx, sy, sz).transpose()).multiply(new T.Matrix4().makeTranslation(-a0.x, -a0.y, -a0.z));
}
// Works out, for every game bone, the matrix from the scan's A-pose to the rig's rest pose, and the rest joints of the new bones.
export function bindMatrices(rig, info, headInfo) {
  const b = rig.b, R = rig.rest, j = (n, d = info) => V(...d.joints[n]), M = {}, pel = j('Pelvis'), nk = j('Neck'), FX = V(1), sl = (k) => (b.sh / Math.abs(j('R UpperArm').z)) * k, a = (1.5 - 0.935) / (nk.y - pel.y), shear = -(nk.x + 0.008) / (nk.y - pel.y);
  const torso = (w, d) => new T.Matrix4().set(d, d * shear, 0, -d * shear * pel.y + (b.lean || 0), 0, a, 0, 0.935 - a * pel.y, 0, 0, w, 0, 0, 0, 0, 1);
  M.hips = torso(b.hips, b.hips * b.depth); M.spine = torso(b.waist, b.waist * b.depth); M.chest = torso(sl(b.chest), b.chest * b.depth); M.neck = torso(b.neck, b.neck);
  const hd = j('Head', headInfo), ey = j('REye', headInfo), hs = b.headSize || 0.103 / (ey.y - hd.y), hx = 0.112 - (ey.x - hd.x) * hs; M.head = new T.Matrix4().makeTranslation(R.head.x + hx, R.head.y, 0).multiply(new T.Matrix4().makeScale(hs, hs, hs)).multiply(new T.Matrix4().makeTranslation(-hd.x, -hd.y, 0)); M.jaw = M.lid = M.head; // eyes land where the headgear expects them
  R.jaw = j('MJaw', headInfo).applyMatrix4(M.head); R.lid = ey.clone().setZ(0).applyMatrix4(M.head);
  const fx = {};
  for (const s of 'LR') {
    const sh = j(s + ' UpperArm'), el = j(s + ' Forearm'), wr = j(s + ' Hand'), flex = wr.clone().sub(el), up = sh.clone().sub(el);
    M['arm' + s] = M['up' + s] = align(sh, el, flex, R['arm' + s], R['fore' + s], FX, b.arm); const [, , uz] = frame(flex, up), fy = el.clone().sub(wr).normalize(), fxv = fy.clone().cross(uz);
    M['fore' + s] = M['tw' + s] = align(el, wr, fxv, R['fore' + s], R['hand' + s], FX, b.fore);
    const h = b.hand, [x, y, z] = frame(fxv, fy); M['hand' + s] = new T.Matrix4().makeTranslation(R['hand' + s].x, R['hand' + s].y, R['hand' + s].z).multiply(new T.Matrix4().makeScale(h, h, h)).multiply(new T.Matrix4().makeBasis(x, y, z).transpose()).multiply(new T.Matrix4().makeTranslation(-wr.x, -wr.y, -wr.z)); 
    const cl = j(s + ' Clavicle'), c0 = cl.clone().applyMatrix4(M.chest); R['clav' + s] = c0; M['clav' + s] = align(cl, sh, FX, c0, R['arm' + s], FX, b.chest * b.depth, b.chest); R['up' + s] = R['arm' + s].clone(); R['tw' + s] = R['fore' + s].clone();
    const th = j(s + ' Thigh'), kn = j(s + ' Calf'), an = j(s + ' Foot'); M['thigh' + s] = align(th, kn, FX, R['thigh' + s], R['shin' + s], FX, b.leg); M['shin' + s] = align(kn, an, FX, R['shin' + s], R['foot' + s], FX, b.calf); M['foot' + s] = new T.Matrix4().makeTranslation(R['foot' + s].x, R['foot' + s].y, R['foot' + s].z).multiply(new T.Matrix4().makeTranslation(-an.x, -an.y, -an.z));
    // Fingers: rest joints, and the axis each one curls about.
    const p = (i, k) => j(`${s} Finger${i}${k || ''}`).applyMatrix4(M['hand' + s]), K = p(4, 0).sub(p(1, 0)).normalize(), D = p(2, 1).sub(p(2, 0)).normalize(), n = K.clone().cross(D).normalize(); if (p(2, 2).sub(p(2, 1)).normalize().sub(D).dot(n) < 0) n.negate();
    for (let i = 0; i < 5; i++) { const d = p(i, 1).sub(p(i, 0)).normalize(), ax = d.clone().cross(i ? n : n.clone().multiplyScalar(0.55).add(K)).normalize(); for (let k = 0; k < 3; k++) { const id = `f${s}${i}${k}`; R[id] = p(i, k); M[id] = M['hand' + s]; } fx[s + i] = { ax, off: [0, 1, 2].map((k) => (k ? p(i, k).sub(p(i, k - 1)) : p(i, 0).sub(R['hand' + s]))) }; }
  }
  return [M, fx];
}
const _v = V(), _w = V();
// Positions and normals of a mesh in the rig's rest pose.
function toRest(g, mats) {
  const n = g.P.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0; for (let k = 0; k < 4; k++) { const w = g.W[i * 4 + k]; if (!w) continue; const m = mats[g.I[i * 4 + k]]; _v.set(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]).applyMatrix4(m); _w.set(g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]).transformDirection(m); x += _v.x * w; y += _v.y * w; z += _v.z * w; a += _w.x * w; b += _w.y * w; c += _w.z * w; } const l = Math.hypot(a, b, c) || 1; P.set([x, y, z], i * 3); N.set([a / l, b / l, c / l], i * 3); }
  return [P, N];
}

// ---------------------------------------------------------------- skin
export function skinMat(rig, model, o = {}) {
  const { hair, tint = 0xffffff, tone, rough = 1, sss = 0.45, normal = 1, ...rest } = o, c = new T.Color(hair || !tone ? tint : tone); if (!hair && tone) c.setRGB(...c.toArray().map((v, i) => v / model.info.tone[i])); // tone: the average skin colour to end up with
  const m = rig.mat({ map: hair ? model.hair : model.map, color: c, roughness: rough, normalMap: hair ? null : model.nor, rim: 0.8, side: T.FrontSide, ...(hair ? { side: T.DoubleSide, alphaTest: 0.42, roughness: 0.6, rim: 0.15 } : {}), ...rest });
  if (hair) return m; m.normalScale.setScalar(normal); const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r); sh.uniforms.uSss = { value: sss };
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uSss;\nvoid main() {')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * (texture2D(normalMap, vNormalMapUv).b * 0.62 + 0.14), 0.16, 1.0);')
      .replace('#include <normal_fragment_maps>', 'vec2 nxy = texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0; vec3 mapN = vec3(nxy * normalScale, sqrt(max(0.05, 1.0 - dot(nxy, nxy)))); normal = normalize(tbn * mapN);')
      // Light bleeding through skin: shadows keep some red, glancing angles glow.
      .replace('#include <opaque_fragment>', 'float sk = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.2); outgoingLight += uSss * diffuseColor.rgb * vec3(0.16, 0.035, 0.018) * (0.5 + sk) * (1.0 - saturate(dot(outgoingLight, vec3(0.5))));\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'skin'; return m;
}

// ---------------------------------------------------------------- the body on a rig
const AXIS = { torso: [0, 0], mantle: [0, 0], legL: [0, -1], legR: [0, 1], armL: [0, -2], armR: [0, 2], handL: [0, -2], handR: [0, 2], head: [0, 0] };
const SPAN = { torso: [0.855, 1.575], mantle: [0.855, 1.575], legL: [0.065, 1.01], legR: [0.065, 1.01], armL: [0.865, 1.496], armR: [0.865, 1.496], handL: [0.6, 0.88], handR: [0.6, 0.88], head: [1.45, 1.85] };
const OUT = { torso: 'torso', mantle: 'torso', legL: 'legs', legR: 'legs', armL: 'armL', armR: 'armR', handL: 'armL', handR: 'armR', head: 'head' };
const unit = (A, i) => { const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1; A[i] /= l; A[i + 1] /= l; A[i + 2] /= l; };
// A working surface: positions p and normals n in the scan's pose, rest positions r, bone weights, triangles t.
const surf = () => ({ p: [], n: [], r: [], wi: [], ww: [], t: [] });
const edgeOf = (L) => { let s = 0, c = 0; for (let i = 0; i < L.t.length; i += 15) { const a = L.t[i] * 3, b = L.t[i + 1] * 3; s += Math.hypot(L.p[a] - L.p[b], L.p[a + 1] - L.p[b + 1], L.p[a + 2] - L.p[b + 2]); c++; } return s / (c || 1); };
// Splits every triangle into four, bending the new points towards the curved surface.
function split(L) {
  const O = { p: L.p.slice(), n: L.n.slice(), r: L.r.slice(), wi: L.wi.slice(), ww: L.ww.slice(), t: [] }, m = new Map(), { p, n, r, wi, ww } = O;
  const mid = (a, b) => {
    if (a > b) { const q = a; a = b; b = q; } const k = a * 1048576 + b, e = m.get(k); if (e !== undefined) return e; const q = p.length / 3, A = a * 3, B = b * 3, x = (p[A] + p[B]) / 2, y = (p[A + 1] + p[B + 1]) / 2, z = (p[A + 2] + p[B + 2]) / 2;
    const d = (x - p[A]) * n[A] + (y - p[A + 1]) * n[A + 1] + (z - p[A + 2]) * n[A + 2], f = (x - p[B]) * n[B] + (y - p[B + 1]) * n[B + 1] + (z - p[B + 2]) * n[B + 2], h = 0.35;
    p.push(x - (d * n[A] + f * n[B]) * h, y - (d * n[A + 1] + f * n[B + 1]) * h, z - (d * n[A + 2] + f * n[B + 2]) * h); n.push(n[A] + n[B], n[A + 1] + n[B + 1], n[A + 2] + n[B + 2]); unit(n, q * 3); r.push((r[A] + r[B]) / 2, (r[A + 1] + r[B + 1]) / 2, (r[A + 2] + r[B + 2]) / 2); blendW(wi, ww, a, b, 0.5, wi, ww); m.set(k, q); return q;
  };
  for (let i = 0; i < L.t.length; i += 3) { const a = L.t[i], b = L.t[i + 1], c = L.t[i + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a); O.t.push(a, x, z, x, b, y, z, y, c, x, y, z); } return O;
}
// Keeps some triangles and drops the points nobody uses.
function subset(L, keep) {
  const O = surf(), m = new Map(), id = (i) => { let q = m.get(i); if (q === undefined) { q = m.size; m.set(i, q); for (let c = 0; c < 3; c++) { O.p.push(L.p[i * 3 + c]); O.n.push(L.n[i * 3 + c]); O.r.push(L.r[i * 3 + c]); } for (let c = 0; c < 4; c++) { O.wi.push(L.wi[i * 4 + c]); O.ww.push(L.ww[i * 4 + c]); } } return q; };
  for (let i = 0; i < L.t.length; i += 3) if (keep(L.t[i], L.t[i + 1], L.t[i + 2])) O.t.push(id(L.t[i]), id(L.t[i + 1]), id(L.t[i + 2])); return O;
}
// Irons out the anatomy under a garment without letting the cloth sink into the body.
function iron(L, times, cling = 0.9) {
  const n = L.p.length / 3, nb = Array.from({ length: n }, () => new Set()), cnt = new Map(), P0 = L.p.slice(), N0 = L.n.slice(); for (let i = 0; i < L.t.length; i += 3) for (let c = 0; c < 3; c++) { const a = L.t[i + c], b = L.t[i + (c + 1) % 3]; nb[a].add(b); nb[b].add(a); const k = Math.min(a, b) * 1048576 + Math.max(a, b); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const pin = new Uint8Array(n); for (const [k, c] of cnt) if (c === 1) { pin[Math.floor(k / 1048576)] = 1; pin[k % 1048576] = 1; } const N = nb.map((s) => [...s]);
  const pass = (A, k) => { const o = A.slice(); for (let i = 0; i < n; i++) { if (pin[i]) continue; const s = N[i]; let x = 0, y = 0, z = 0; for (const e of s) { x += A[e * 3]; y += A[e * 3 + 1]; z += A[e * 3 + 2]; } const l = s.length || 1; o[i * 3] += (x / l - A[i * 3]) * k; o[i * 3 + 1] += (y / l - A[i * 3 + 1]) * k; o[i * 3 + 2] += (z / l - A[i * 3 + 2]) * k; } return o; };
  let A = L.p, Q = L.n; for (let it = 0; it < times; it++) { A = pass(pass(A, 0.62), -0.52); if (it < 8) Q = pass(Q, 0.6); }
  for (let i = 0; i < n * 3; i += 3) { const d = (A[i] - P0[i]) * N0[i] + (A[i + 1] - P0[i + 1]) * N0[i + 1] + (A[i + 2] - P0[i + 2]) * N0[i + 2]; const k = d < 0 ? d * (1 - cling) : d; for (let c = 0; c < 3; c++) A[i + c] = P0[i + c] + N0[i + c] * k; unit(Q, i); } // only in or out, so heights and edges stay true
  L.p = A; L.n = Q; return L;
}
export class Body {
  constructor(rig, body, head) {
    this.rig = rig; this.b = MODELS[body]; this.h = MODELS[head]; const [M, fx] = bindMatrices(rig, this.b.info, this.h.info); this.fingers = fx; this.mats = BONES.map((n) => M[n] || new T.Matrix4());
    this.inv = BONES.map((n, i) => new T.Matrix4().makeTranslation(-rig.rest[n].x, -rig.rest[n].y, -rig.rest[n].z).multiply(this.mats[i]));
    this.sets = [this.b, this.h].map((m) => { const g = { ...m, cov: new Uint8Array(m.P.length / 3) }; [g.R, g.RN] = toRest(g, this.mats); return g; });
    const [B, H] = this.sets, y = (g, i) => g.R[i * 3 + 1], z = (g, i) => g.R[i * 3 + 2], take = (g, l, f) => { const o = []; for (const k of l) { const t = g.parts[k]; for (let i = 0; i < t.length; i += 3) if (!f || f(t[i], k)) o.push(t[i], t[i + 1], t[i + 2]); } return o; }, sh = rig.b.sh;
    this.cut = { torso: [B, take(B, ['torso', 'legL', 'legR'], (i) => y(B, i) > 0.82)], legL: [B, take(B, ['legL', 'torso'], (i, k) => k !== 'torso' || (y(B, i) < 1.05 && z(B, i) < 0.015))], legR: [B, take(B, ['legR', 'torso'], (i, k) => k !== 'torso' || (y(B, i) < 1.05 && z(B, i) > -0.015))], head: [H, take(H, ['head'])], mantle: [B, take(B, ['torso', 'armL', 'armR'], (i) => y(B, i) > 1.14)] }; // mantle: chest, back and both shoulders in one piece
    for (const s of 'LR') { const g = s === 'R' ? 1 : -1; this.cut['arm' + s] = [B, take(B, ['arm' + s, 'torso'], (i, k) => k !== 'torso' || (y(B, i) > 1.3 && z(B, i) * g > sh * 0.62))]; this.cut['hand' + s] = [B, take(B, ['hand' + s])]; }
    this.surfs = {}; this.irons = { torso: 6, mantle: 6, armL: 3, armR: 3, legL: 5, legR: 5, ...(rig.look.iron || {}) };
  }
  // The welded, ironed surface garments are cut from, at a level of detail.
  surface(name, lvl) {
    const S = (this.surfs[name] ??= []); if (!S[0]) {
      const [g, tris] = this.cut[name], O = surf(), m = new Map(), key = new Map(), id = (i) => { let q = m.get(i); if (q !== undefined) return q; const k = `${Math.round(g.P[i * 3] * 2e4)},${Math.round(g.P[i * 3 + 1] * 2e4)},${Math.round(g.P[i * 3 + 2] * 2e4)}`; q = key.get(k); if (q === undefined) { q = key.size; key.set(k, q); for (let c = 0; c < 3; c++) { O.p.push(g.P[i * 3 + c]); O.n.push(0); O.r.push(g.R[i * 3 + c]); } for (let c = 0; c < 4; c++) { O.wi.push(g.I[i * 4 + c]); O.ww.push(g.W[i * 4 + c]); } } for (let c = 0; c < 3; c++) O.n[q * 3 + c] += g.N[i * 3 + c]; m.set(i, q); return q; };
      for (let i = 0; i < tris.length; i += 3) { const a = id(tris[i]), b = id(tris[i + 1]), c = id(tris[i + 2]); if (a !== b && b !== c && a !== c) O.t.push(a, b, c); } for (let i = 0; i < O.n.length; i += 3) unit(O.n, i); S[0] = this.irons[name] ? iron(O, this.irons[name]) : O;
    }
    for (let l = 1; l <= lvl; l++) S[l] ??= split(S[l - 1]); return S[lvl];
  }
  geometry(g, tris) {
    const o = new T.BufferGeometry(), map = new Map(), v = []; const ix = tris.map((i) => { let q = map.get(i); if (q === undefined) { q = v.length; map.set(i, q); v.push(i); } return q; });
    const pick = (A, k, C = Float32Array) => { const a = new C(v.length * k); v.forEach((i, q) => { for (let c = 0; c < k; c++) a[q * k + c] = A[i * k + c]; }); return new T.BufferAttribute(a, k); };
    o.setAttribute('position', pick(g.P, 3)); o.setAttribute('normal', pick(g.N, 3)); o.setAttribute('uv', pick(g.U, 2)); o.setAttribute('skinIndex', pick(g.I, 4, Uint16Array)); o.setAttribute('skinWeight', pick(g.W, 4)); o.setIndex(ix); return o;
  }
  // Puts on the skin that clothes leave bare. hide lists parts that are never seen; mats overrides the material of a part.
  skin(mat, headMat, hairMat, { hide = [], mats = {} } = {}) {
    const [B, H] = this.sets, bare = (g, t) => { const o = []; for (let i = 0; i < t.length; i += 3) if (!(g.cov[t[i]] && g.cov[t[i + 1]] && g.cov[t[i + 2]])) o.push(t[i], t[i + 1], t[i + 2]); return o; };
    for (const k in B.parts) { if (hide.includes(k)) continue; const o = bare(B, B.parts[k]); if (o.length) this.rig.put(this.geometry(B, o), mats[k] || mat, OUT[k], true); }
    if (!hide.includes('head')) this.rig.put(this.geometry(H, bare(H, H.parts.head)), headMat, 'head', true); if (H.parts.hair && hairMat) this.rig.put(this.geometry(H, H.parts.hair), hairMat, 'head', true);
  }
  polar(name, R, i) { const [x0, kz] = AXIS[name], z0 = kz === 0 ? 0 : Math.abs(kz) === 1 ? Math.sign(kz) * this.rig.b.hip : Math.sign(kz) * this.rig.b.sh, x = R[i * 3] - x0, z = R[i * 3 + 2] - z0; return [Math.atan2(z, x) / RAD, R[i * 3 + 1], Math.hypot(x, z)]; }

  // A garment or plate cut from the body surface. keep(angle, y, metresPerDegree) is a signed distance in metres, positive inside.
  // off lifts it from the body, puff lifts the middle further, relief comes from the material's height field.
  patch(name, mat, { y0 = -9, y1 = 9, a0 = -180, a1 = 180, off = 0.012, keep, puff = 0, trim, part, res = 0.011, cover = true, skirt = true, disp, space } = {}) {
    if (!this.cut[name]) return; const h0 = this.rig.rest.head, ghost = mat.flatShading; if (ghost) { this.facets(name, mat, { y0, y1, a0, a1, off, keep, part }); cover = skirt = false; if (!trim) return; } const [t0, t1] = SPAN[name], full = a1 - a0 >= 359.9, mid = (a0 + a1) / 2, H = mat.userData.relief, rel = disp || (H ? (a, y) => H.at(a, y) : null); y0 = Math.max(y0, name.startsWith('arm') ? t0 - 0.05 : t0 + 0.004); y1 = Math.min(y1, t1 + 0.02);
    if (res > 0.009) res *= LITE.k; let L = this.surface(name, 0), e = edgeOf(L), m = 0, A, D; res = Math.min(res, (y1 - y0) / 2.4);
    { let rs = 0, rn = 0; for (let i = 0; i < L.p.length / 3; i++) { const q = this.polar(name, L.r, i); if (q[1] > y0 - 0.02 && q[1] < y1 + 0.02) { rs += q[2]; rn++; } } m = (rs / (rn || 1)) * RAD; }
    const dist = (a, y) => { if (!full) { while (a < mid - 180) a += 360; while (a > mid + 180) a -= 360; } let d = Math.min(y - y0, y1 - y); if (!full) d = Math.min(d, (a - a0) * m, (a1 - a) * m); return keep ? Math.min(d, keep(a, y, m)) : d; }, at = (a, y, M, i) => { const d = dist(a, y); return space ? Math.min(d, space(M[i * 3] - h0.x, y - h0.y, M[i * 3 + 2])) : d; }; // space: the same, in head coordinates
    const look = () => { const n = L.p.length / 3; A = new Float32Array(n); D = new Float32Array(n); for (let i = 0; i < n; i++) { const q = this.polar(name, L.r, i); A[i] = q[0]; D[i] = at(q[0], q[1], L.r, i); } };
    let lvl = 0; if (e > res * 1.45) { lvl = 1; L = this.surface(name, 1); e /= 2; } look();
    for (;;) { const far = -e * 2.2; L = subset(L, (a, b, c) => Math.max(D[a], D[b], D[c]) > far); if (!L.t.length) return; if (e <= res * 1.45 || lvl > 3) break; L = split(L); e /= 2; lvl++; look(); } look();
    if (cover && !mat.transparent) { const [g, tris] = this.cut[name]; for (const i of tris) if (!g.cov[i]) { const q = this.polar(name, g.R, i); if (at(q[0], q[1], g.R, i) > (space ? 0.008 : 0.016)) g.cov[i] = 1; } }
    const P = [], N = [], U = [], SI = [], SW = [], IX = [], own = [], ids = new Map(), clip = new Set(), p = L.p, n = L.n, R = L.r;
    const wrapA = (a) => { if (!full) { while (a < mid - 180) a += 360; while (a > mid + 180) a -= 360; } return a; };
    const emit = (px, py, pz, nx, ny, nz, a, y, d) => { const q = off + (puff ? puff * smooth(0, 0.05, d) : 0) + (rel ? rel(a, y) : 0); P.push(px + nx * q, py + ny * q, pz + nz * q); N.push(nx, ny, nz); U.push(a / 360 + 0.5, (y - t0) / (t1 - t0)); return P.length / 3 - 1; };
    const vert = (i, w) => { const k = i * 2 + w; let q = ids.get(k); if (q !== undefined) return q; const c = i * 3; q = emit(p[c], p[c + 1], p[c + 2], n[c], n[c + 1], n[c + 2], wrapA(A[i]) + (w ? 360 : 0), R[c + 1], D[i]); for (let b = 0; b < 4; b++) { SI.push(L.wi[i * 4 + b]); SW.push(L.ww[i * 4 + b]); } ids.set(k, q); own.push(i); return q; };
    const cutv = (i, j, wi, wj) => {
      if (i > j) { let q = i; i = j; j = q; q = wi; wi = wj; wj = q; } const o = (i * 1048576 + j) * 4 + 1e15, k = o + wi * 2 + wj; let q = ids.get(k); if (q !== undefined) return q; const t = D[i] / (D[i] - D[j]), a = i * 3, b = j * 3, f = (M, c) => M[a + c] + (M[b + c] - M[a + c]) * t; const nx = f(n, 0), ny = f(n, 1), nz = f(n, 2), l = Math.hypot(nx, ny, nz) || 1;
      q = emit(f(p, 0), f(p, 1), f(p, 2), nx / l, ny / l, nz / l, lerp(wrapA(A[i]) + (wi ? 360 : 0), wrapA(A[j]) + (wj ? 360 : 0), t), f(R, 1), 0); blendW(L.wi, L.ww, i, j, t, SI, SW); ids.set(k, q); own.push(o); clip.add(o); return q;
    };
    for (let i = 0; i < L.t.length; i += 3) {
      const t = [L.t[i], L.t[i + 1], L.t[i + 2]], d = [D[t[0]], D[t[1]], D[t[2]]]; if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) continue; const aa = [A[t[0]], A[t[1]], A[t[2]]], wr = full && Math.max(...aa) - Math.min(...aa) > 180, w = aa.map((a) => (wr && a < 0 ? 1 : 0)), poly = [];
      for (let c = 0; c < 3; c++) { const q = (c + 1) % 3; if (d[c] > 0) poly.push(vert(t[c], w[c])); if (d[c] > 0 !== d[q] > 0) poly.push(cutv(t[c], t[q], w[c], w[q])); } for (let c = 1; c + 1 < poly.length; c++) IX.push(poly[0], poly[c], poly[c + 1]);
    }
    if (!IX.length) return; const nv = P.length / 3, cnt = new Map(); for (let i = 0; i < IX.length; i += 3) for (let c = 0; c < 3; c++) { const a = IX[i + c], b = IX[i + (c + 1) % 3], x = own[a], y = own[b]; if (x === y) continue; const k = x < y ? x + '_' + y : y + '_' + x; const q = cnt.get(k); if (q) q[2] = 2; else cnt.set(k, [a, b, 1]); }
    const rim = [...cnt.values()].filter((q) => q[2] === 1), G = this.make(P, N, U, SI, SW, IX); if (rel || puff || this.irons[name]) { G.computeVertexNormals(); weld(G, own, nv); } const NN = G.attributes.normal.array; if (!ghost) this.rig.put(G, mat, part || OUT[name], true);
    // Turn cut edges inwards so sheets have thickness.
    if (skirt && rim.length) { const sp = [], sn = [], su = [], si = [], sw = [], sx = []; for (const [a, b] of rim) { const q = sp.length / 3, d = off + 0.003; for (const v of [a, b]) for (const k of [0, d]) { sp.push(P[v * 3] - N[v * 3] * k, P[v * 3 + 1] - N[v * 3 + 1] * k, P[v * 3 + 2] - N[v * 3 + 2] * k); sn.push(NN[v * 3], NN[v * 3 + 1], NN[v * 3 + 2]); su.push(U[v * 2], U[v * 2 + 1]); for (let c = 0; c < 4; c++) { si.push(SI[v * 4 + c]); sw.push(SW[v * 4 + c]); } } sx.push(q + 2, q, q + 1, q + 2, q + 1, q + 3); } const g = this.make(sp, sn, su, si, sw, sx); this.rig.put(g, mat, part || OUT[name], true); }
    if (trim) for (const l of chain(rim.filter(([a, b]) => clip.has(own[a]) && clip.has(own[b])), own)) this.hem(l, P, N, SI, SW, trim, part || OUT[name]);
  }
  // Coarse crystal facets that follow the body: a jittered grid pinned to the nearest points of the surface.
  facets(name, mat, { y0, y1, a0, a1, off = 0.02, keep, part, res = 0.05 }) {
    const L = this.surface(name, 1), n = L.p.length / 3, A = new Float32Array(n), Y = new Float32Array(n), t = SPAN[name]; y0 = Math.max(y0, t[0]); y1 = Math.min(y1, t[1]); let rs = 0, rn = 0; for (let i = 0; i < n; i++) { const q = this.polar(name, L.r, i); A[i] = q[0]; Y[i] = q[1]; if (q[1] > y0 && q[1] < y1) { rs += q[2]; rn++; } } const m = (rs / (rn || 1)) * RAD;
    const na = Math.max(3, Math.round(((a1 - a0) * m) / res)), ny = Math.max(2, Math.round((y1 - y0) / res)), P = [], N = [], U = [], SI = [], SW = [], IX = [], own = [], jit = (i, j, k) => { const v = Math.sin(i * 12.9898 + j * 78.233 + k * 37.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
    for (let i = 0; i <= ny; i++) for (let j = 0; j <= na; j++) { const e = (i > 0 && i < ny ? 0.5 : 0), f = (j > 0 && j < na ? 0.5 : 0), y = lerp(y0, y1, (i + jit(i, j, 1) * e) / ny), a = lerp(a0, a1, (j + jit(i, j, 2) * f + (i % 2) * f * 0.6) / na); let b = 0, bd = 1e9; for (let k = 0; k < n; k++) { let d = Math.abs(A[k] - a) % 360; if (d > 180) d = 360 - d; const q = (d * m) ** 2 + (Y[k] - y) ** 2; if (q < bd) { bd = q; b = k; } } own.push(b); const o = off + jit(i, j, 3) * 0.008; for (let c = 0; c < 3; c++) { P.push(L.p[b * 3 + c] + L.n[b * 3 + c] * o); N.push(L.n[b * 3 + c]); } U.push(j / na, i / ny); for (let c = 0; c < 4; c++) { SI.push(L.wi[b * 4 + c]); SW.push(L.ww[b * 4 + c]); } }
    const ok = (q) => { const i = own[q]; return !keep || keep(A[i], Y[i], m) > -0.012; }, tri = (a, b, c) => { if (own[a] !== own[b] && own[b] !== own[c] && own[a] !== own[c] && ok(a) && ok(b) && ok(c)) IX.push(a, b, c); }; for (let i = 0; i < ny; i++) for (let j = 0; j < na; j++) { const q = i * (na + 1) + j, r = q + na + 1; if ((i + j) % 2) { tri(q, r, q + 1); tri(q + 1, r, r + 1); } else { tri(q, r, r + 1); tri(q, r + 1, q + 1); } }
    if (IX.length) this.rig.put(this.make(P, N, U, SI, SW, IX), mat, part || OUT[name], true);
  }
  make(P, N, U, SI, SW, IX) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(SW, 4)); g.setIndex(IX); return g; }
  // Sweeps a rolled cord along a cut edge.
  hem([ids, loop], P, N, SI, SW, trim, part) {
    const lift = trim.off ?? 0.001; let L = ids.map((v) => [P[v * 3] + N[v * 3] * lift, P[v * 3 + 1] + N[v * 3 + 1] * lift, P[v * 3 + 2] + N[v * 3 + 2] * lift, N[v * 3], N[v * 3 + 1], N[v * 3 + 2], v]);
    L = L.filter((p, i) => !i || Math.hypot(p[0] - L[i - 1][0], p[1] - L[i - 1][1], p[2] - L[i - 1][2]) > 0.0012); const n = L.length; if (n < 4) return; const g = (i) => L[loop ? (i + n) % n : clamp(i, 0, n - 1)];
    for (let it = 0; it < 4; it++) L = L.map((p, i) => { const a = g(i - 1), b = g(i + 1); return p.map((q, k) => (k === 6 ? q : q * 0.5 + (a[k] + b[k]) * 0.25)); });
    const rb = trim.w / 2, rn = trim.th ?? clamp(rb * 0.85, 0.0018, 0.005), m = 7, M = loop ? n + 1 : n, pos = [], nor = [], uv = [], si = [], sw = [], ix = [];
    for (let i = 0; i < M; i++) { const p = g(i), a = g(i - 1), b = g(i + 1); let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl; const nl = Math.hypot(p[3], p[4], p[5]) || 1, nx = p[3] / nl, ny = p[4] / nl, nz = p[5] / nl, bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, v = p[6];
      for (let j = 0; j <= m; j++) { const th = (j / m) * 6.28319, c = Math.cos(th), s = Math.sin(th); pos.push(p[0] + nx * c * rn + bx * s * rb, p[1] + ny * c * rn + by * s * rb, p[2] + nz * c * rn + bz * s * rb); nor.push(nx * c + bx * s, ny * c + by * s, nz * c + bz * s); uv.push(i * 0.02, j / m); for (let c2 = 0; c2 < 4; c2++) { si.push(SI[v * 4 + c2]); sw.push(SW[v * 4 + c2]); } if (i < M - 1 && j < m) { const k = i * (m + 1) + j; ix.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); } } }
    this.rig.put(this.make(pos, nor, uv, si, sw, ix), trim.mat, part, true);
  }
  // Distance from the limb axis to the clothes' base surface at an angle and height, for fitting rigid pieces.
  radius(name, a, y, win = 9) { const L = this.surface(name, 0); let best = 0; for (let i = 0; i < L.p.length / 3; i++) { const q = this.polar(name, L.r, i); let d = Math.abs(q[0] - a); if (d > 180) d = 360 - d; if (d < win && Math.abs(q[1] - y) < 0.02) best = Math.max(best, q[2]); } return best; }
}
// Joins cut edges into open or closed outlines.
function chain(rim, own) {
  const adj = new Map(), at = new Map(); for (const [a, b] of rim) { const A = own[a], B = own[b]; at.set(A, a); at.set(B, b); (adj.get(A) || adj.set(A, []).get(A)).push(B); (adj.get(B) || adj.set(B, []).get(B)).push(A); }
  const seen = new Set(), run = (s) => { const L = [s]; seen.add(s); for (let c = s; ;) { const n = adj.get(c).find((z) => !seen.has(z)); if (n === undefined) break; seen.add(n); L.push(n); c = n; } return L; }, out = [];
  for (const [id, n] of adj) if (n.length === 1 && !seen.has(id)) out.push([run(id), false]); for (const id of adj.keys()) if (!seen.has(id)) { const L = run(id); out.push([L, adj.get(L.at(-1)).includes(L[0])]); }
  return out.filter(([L]) => L.length > 4).map(([L, c]) => [L.map((q) => at.get(q)), c]);
}
// Averages normals of vertices that were doubled only for texture wrapping.
function weld(geo, own, n) { const N = geo.attributes.normal, m = new Map(); for (let i = 0; i < n; i++) { let q = m.get(own[i]); if (!q) m.set(own[i], (q = [0, 0, 0])); q[0] += N.getX(i); q[1] += N.getY(i); q[2] += N.getZ(i); } for (let i = 0; i < n; i++) { const q = m.get(own[i]), l = Math.hypot(...q) || 1; N.setXYZ(i, q[0] / l, q[1] / l, q[2] / l); } }
