// Procedural fighter bodies: a flat bone set driven by two-bone IK, skinned body tubes, attached armour,
// verlet cloth, and a hidden skeleton used by x-ray supers and finishers. No model files are loaded.
import * as T from '../../vendor/three.bundle.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const RAD = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- poses
// Poses are authored in "body space": a fighter facing +x, y up, +z toward the camera.
// Angles are [yaw toward camera, lean forward, roll toward camera] in degrees.
const LAYOUT = { o: 3, r: 3, h: 3, hr: 3, c: 3, n: 3, l: 3, rh: 3, lf: 5, rf: 5, le: 3, re: 3, lk: 3, rk: 3, g: 2 };
const OFF = {}; let size = 0;
for (const k in LAYOUT) { OFF[k] = size; size += LAYOUT[k]; }
export const POSE_SIZE = size;
const BASE = {
  o: [0, 0, 0], r: [0, 0, 0], h: [-0.02, 0.89, 0], hr: [34, 2, 0], c: [44, 9, 0], n: [10, 6, 0],
  l: [0.4, 1.34, -0.07], rh: [0.24, 1.3, 0.2], lf: [0.27, 0.085, -0.12, 12, 0], rf: [-0.28, 0.085, 0.13, 52, 0],
  le: [-0.25, -1, -0.45], re: [-0.35, -1, 0.35], lk: [1, 0.1, -0.1], rk: [0.8, 0.1, 0.55], g: [0, 0],
};
export function pose(over = {}, base = BASE) {
  const a = new Float32Array(POSE_SIZE);
  for (const k in LAYOUT) { const v = over[k] || (base.length ? null : base[k]); for (let i = 0; i < LAYOUT[k]; i++) a[OFF[k] + i] = v ? (v[i] ?? 0) : base[OFF[k] + i]; }
  return a;
}
export function mix(out, a, b, t) { for (let i = 0; i < POSE_SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * t; return out; }
export const at = (k, i = 0) => OFF[k] + i;

const _qx = new T.Quaternion(), _qy = new T.Quaternion(), _qz = new T.Quaternion();
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
function euler(out, yaw, lean, roll) {
  _qy.setFromAxisAngle(Y, -yaw * RAD); _qx.setFromAxisAngle(X, roll * RAD); _qz.setFromAxisAngle(Z, -lean * RAD);
  return out.copy(_qz).multiply(_qx).multiply(_qy);
}

// ---------------------------------------------------------------- textures
export function canvasTex(w, h, draw, { srgb = true, repeat } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let _grain, _weave;
export function grainTex() {
  return (_grain ??= canvasTex(256, 256, (g, w, h) => {
    const r = rng(7), im = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 120 + r() * 60 + 40 * Math.sin((i % w) * 0.11) * Math.sin(Math.floor(i / w) * 0.13); im.data.set([v, v, v, 255], i * 4); }
    g.putImageData(im, 0, 0);
    g.globalAlpha = 0.25; for (let i = 0; i < 130; i++) { g.strokeStyle = r() > 0.5 ? '#fff' : '#000'; g.lineWidth = 0.4 + r(); g.beginPath(); const x = r() * w, y = r() * h; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 50); g.stroke(); }
  }, { srgb: false, repeat: [2, 2] }));
}
export function weaveTex() {
  return (_weave ??= canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { const a = ((x + y) / 4) % 2; g.fillStyle = a ? '#a2a2a2' : '#5c5c5c'; g.fillRect(x, y, a ? 4 : 3, a ? 3 : 4); }
  }, { srgb: false, repeat: [3, 3] }));
}

// Paints a texture for a body tube. fx(angle) maps degrees (0 = front, + = camera side) to canvas x; fy maps model height.
export function bodyTex(y0, y1, draw, { w = 512, h = 512, seed = 1, grime = 0.35 } = {}) {
  return canvasTex(w, h, (g) => {
    const fx = (a) => w * (0.5 + a / 360), fy = (y) => h * (1 - (y - y0) / (y1 - y0));
    draw(g, fx, fy, w, h);
    const r = rng(seed);
    for (let i = 0; i < 900; i++) { g.globalAlpha = r() * 0.07 * grime * 3; g.fillStyle = r() > 0.35 ? '#000' : '#fff'; const s = 1 + r() * 5; g.fillRect(r() * w, r() * h, s * (1 + r() * 4), s * 0.6); }
    for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, s = 20 + r() * 70, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(0,0,0,.34)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = grime * 0.6; g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); }
    g.globalAlpha = 1;
  });
}
// Soft painted muscle shading used on bare torsos.
export function paintMuscle(g, fx, fy, { dark = 'rgba(40,10,0,.5)', light = 'rgba(255,220,180,.22)', from = -180, to = 180 } = {}) {
  g.save(); g.beginPath(); g.rect(fx(from), 0, fx(to) - fx(from), g.canvas.height); g.clip();
  const blob = (a, y, ra, ry, col) => { const x = fx(a), yy = fy(y), rx = Math.abs(fx(ra) - fx(0)), r2 = Math.abs(fy(ry) - fy(0)); g.save(); g.translate(x, yy); g.scale(rx, r2); const q = g.createRadialGradient(0, 0, 0.1, 0, 0, 1); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
  for (const s of [-1, 1]) {
    blob(s * 30, 1.37, 32, 0.055, light); blob(s * 30, 1.375, 20, 0.03, light);
    blob(s * 32, 1.3, 34, 0.018, dark); blob(s * 62, 1.34, 12, 0.07, dark);
    for (let i = 0; i < 3; i++) { blob(s * 13, 1.235 - i * 0.062, 11, 0.026, light); blob(s * 13, 1.204 - i * 0.062, 13, 0.01, dark); }
    blob(s * 27, 1.14, 5, 0.1, dark); blob(s * 50, 1.2, 14, 0.05, light);
    for (let i = 0; i < 3; i++) blob(s * (55 + i * 5), 1.26 - i * 0.035, 12, 0.009, dark);
    blob(s * 130, 1.36, 34, 0.08, light); blob(s * 145, 1.28, 30, 0.02, dark);
  }
  blob(0, 1.34, 4, 0.06, dark); blob(0, 1.17, 3, 0.1, dark); blob(180, 1.25, 5, 0.2, dark); blob(-180, 1.25, 5, 0.2, dark); blob(0, 1.085, 3, 0.01, dark);
  g.restore();
}

// ---------------------------------------------------------------- materials
// Every fighter material shares a rim light and a hit flash, injected into the standard shader.
export function charMat(rig, o) {
  const { physical, hammer, rim = 1, ...rest } = { side: T.DoubleSide, shadowSide: T.BackSide, ...o };
  const m = physical ? new T.MeshPhysicalMaterial(rest) : new T.MeshStandardMaterial({ roughness: 0.7, metalness: 0, ...rest });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, rig.uni); sh.uniforms.uRimK = { value: rim };
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 uRim; uniform vec3 uFlash; uniform float uRimK;\nvoid main() {')
      .replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.6);
        float rimUp = 0.45 + 0.55 * saturate(normal.y * 0.5 + 0.5 + abs(normal.x) * 0.4);
        outgoingLight += uRim * rimF * rimUp * uRimK + uFlash * (0.35 + rimF);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rim' + (physical ? 'p' : 's');
  return m;
}

// ---------------------------------------------------------------- geometry helpers
function catmull(rows, t) {
  const n = rows.length - 1, f = clamp(t, 0, 1) * n, i = Math.min(Math.floor(f), n - 1), u = f - i;
  const a = rows[Math.max(i - 1, 0)], b = rows[i], c = rows[i + 1], d = rows[Math.min(i + 2, n)];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u));
}
// rows: [y, depth radius, width radius, centre x, centre z] from top to bottom.
export function tube(rows, { rings = 30, seg = 24, sq = 2, bump, disp, weight, x = 0, z = 0 }) {
  const pos = [], uv = [], idx = [], si = [], sw = [];
  const ys = rows.map((r) => r[0]), y1 = Math.max(...ys), y0 = Math.min(...ys);
  for (let i = 0; i <= rings; i++) {
    const [y, rx, rz, cx = 0, cz = 0] = catmull(rows, i / rings);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg - 0.5) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const p = sq === 2 ? 1 : Math.pow(Math.pow(Math.abs(ca), sq) + Math.pow(Math.abs(sa), sq), -1 / sq);
      const k = p * (bump ? 1 + bump(y, a / RAD) : 1), e = disp ? disp(y, a / RAD) : 0;
      pos.push(x + cx + ca * (rx * k + e), y, z + cz + sa * (rz * k + e)); uv.push(j / seg, (y - y0) / (y1 - y0));
      const w = weight(y, a); si.push(w[0], w[1] ?? 0, w[3] ?? 0, 0); const w1 = w[2] ?? 0, w2 = w[4] ?? 0; sw.push(1 - w1 - w2, w1, w2, 0);
      if (i < rings && j < seg) { const q = i * (seg + 1) + j; idx.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; // weld the seam
  for (let i = 0; i <= rings; i++) { const a = i * (seg + 1), b = a + seg, x2 = n.getX(a) + n.getX(b), y2 = n.getY(a) + n.getY(b), z2 = n.getZ(a) + n.getZ(b), l = Math.hypot(x2, y2, z2) || 1; n.setXYZ(a, x2 / l, y2 / l, z2 / l); n.setXYZ(b, x2 / l, y2 / l, z2 / l); }
  return g;
}
const sgn = (s) => (s === 'R' ? 1.7 : 0);
const gauss = (x, s) => Math.exp(-(x * x) / (2 * s * s));
const m4 = new T.Matrix4(), e1 = new T.Euler(), q1 = new T.Quaternion();
export function place(geo, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], s = 1) {
  const sc = Array.isArray(s) ? V(...s) : V(s, s, s);
  m4.compose(V(x, y, z), q1.setFromEuler(e1.set(rx * RAD, ry * RAD, rz * RAD)), sc);
  geo.applyMatrix4(m4); return geo;
}
export const shell = (rx, ry, rz, { p0 = 0, p1 = 360, t0 = 0, t1 = 180, seg = 20 } = {}) => { const g = new T.SphereGeometry(1, seg, Math.ceil(seg * 0.7), p0 * RAD, (p1 - p0) * RAD, t0 * RAD, (t1 - t0) * RAD); g.scale(rx, ry, rz); g.computeVertexNormals(); return g; };
export const lathe = (pts, seg = 20, a0 = 0, a1 = 360) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), seg, a0 * RAD, (a1 - a0) * RAD);
export function horn(pts, r0, r1 = 0.002, seg = 8, n = 14) {
  const c = new T.CatmullRomCurve3(pts.map((p) => V(...p))), g = new T.TubeGeometry(c, n, 1, seg, false), p = g.attributes.position, o = V();
  for (let i = 0; i <= n; i++) { c.getPointAt(i / n, o); const r = lerp(r0, r1, Math.pow(i / n, 0.85)); for (let j = 0; j <= seg; j++) { const k = i * (seg + 1) + j; p.setXYZ(k, o.x + (p.getX(k) - o.x) * r, o.y + (p.getY(k) - o.y) * r, o.z + (p.getZ(k) - o.z) * r); } }
  g.computeVertexNormals(); return g;
}
export function rbox(x, y, z, r = 0.01) {
  const s = new T.Shape(), a = x / 2 - r, b = y / 2 - r;
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: Math.max(z - 2 * r, 0.001), bevelThickness: r, bevelSize: r, bevelSegments: 2, steps: 1, curveSegments: 2 });
  g.translate(0, 0, -(z - 2 * r) / 2); return g;
}
export const ring = (r, t, arc = 360, seg = 28) => new T.TorusGeometry(r, t, 8, seg, arc * RAD);
export const cyl = (r0, r1, h, seg = 14, open = false) => new T.CylinderGeometry(r0, r1, h, seg, 1, open);

const FINGERS = [-0.027, -0.009, 0.009, 0.026];
export function fist(k = 1) {
  const gs = [place(blob(0.029, 0.046, 0.042, 0.7), [0.002, -0.042, 0])];
  FINGERS.forEach((z, i) => { gs.push(place(new T.CapsuleGeometry(0.0115, 0.028, 3, 7), [0.032, -0.07 + Math.abs(i - 1.3) * 0.002, z], [0, 0, 8])); gs.push(place(new T.CapsuleGeometry(0.011, 0.03, 3, 7), [0.014, -0.088, z], [0, 0, 84])); });
  gs.push(place(new T.CapsuleGeometry(0.0125, 0.04, 3, 7), [0.04, -0.045, -0.022], [55, 0, 12]));
  return merge(gs).scale(k, k, k);
}
export function openHand(k = 1, len = 1) {
  const gs = [place(blob(0.018, 0.046, 0.039, 0.7), [0, -0.043, 0])];
  FINGERS.forEach((z, i) => { const l = [0.05, 0.062, 0.06, 0.045][i] * len; gs.push(place(new T.CapsuleGeometry(0.0098, l, 3, 7), [0.008, -0.088 - l / 2, z * 1.25], [(1.5 - i) * -6, 0, 10])); });
  gs.push(place(new T.CapsuleGeometry(0.012, 0.045, 3, 7), [0.022, -0.05, -0.045], [-38, 0, 20]));
  return merge(gs).scale(k, k, k);
}
export function merge(list) {
  return T.mergeGeometries(list.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) q.deleteAttribute(k); return q; }));
}
// A face. off inflates it along its normals (for masks), k exaggerates the features, keep(x, y, z) cuts a region out.
export function headGeo(jaw = 1, fem = 0, { off = 0, k = 1, seg = 36, keep, sx = 1 } = {}) {
  const g = new T.SphereGeometry(1, seg, Math.round(seg * 0.8)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = smooth(0, 0.9, x);
    const low = smooth(0.15, -0.9, y), nx = x, nz = z, az = Math.abs(nz);
    z *= 1 - low * (0.34 / jaw + fem * 0.06); x *= 1 - low * 0.12 * (nx < 0 ? 2.6 : 0.5);
    let px = x * 0.108 * sx, py = y * 0.128, pz = z * 0.084;
    const F = f * k;
    px += F * 0.022 * gauss(nz, 0.11) * gauss(y + 0.16, 0.15) + F * 0.011 * gauss(nz, 0.09) * gauss(y - 0.04, 0.14); // nose
    px += F * 0.008 * gauss(y - 0.22, 0.07) * gauss(nz, 0.5); // brow
    px -= F * 0.015 * gauss(y - 0.04, 0.085) * gauss(az - 0.38, 0.13); // sockets
    px += F * 0.007 * gauss(y + 0.5, 0.045) * gauss(nz, 0.2) + F * 0.006 * gauss(y + 0.6, 0.04) * gauss(nz, 0.17) - F * 0.004 * gauss(y + 0.55, 0.02) * gauss(nz, 0.2); // lips
    px += F * 0.012 * gauss(y + 0.84, 0.12) * gauss(nz, 0.26); // chin
    px += F * 0.005 * gauss(y + 0.12, 0.13) * gauss(az - 0.55, 0.15); pz += Math.sign(pz) * 0.007 * F * gauss(y + 0.1, 0.16) * gauss(az - 0.62, 0.2); // cheekbones
    px -= F * 0.006 * gauss(y + 0.42, 0.14) * gauss(az - 0.5, 0.14); // cheek hollows
    p.setXYZ(i, px + 0.014, py + 0.1, pz);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  // Outside the kept region the shell dives under the skin, so its edge is a clean curve rather than cut triangles.
  if (off) for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = keep ? smooth(-0.009, 0.009, keep(x, y - 0.1, z)) : 1, o = lerp(-0.02, off, d);
    p.setXYZ(i, x + n.getX(i) * o, y + n.getY(i) * o, z + n.getZ(i) * o);
  }
  if (off) g.computeVertexNormals();
  return g;
}
// Smooth superellipsoid, used for palms and other organic blocks.
export function blob(rx, ry, rz, e = 0.6, seg = 18) { const g = new T.SphereGeometry(1, seg, Math.round(seg * 0.7)), p = g.attributes.position, f = (v) => Math.sign(v) * Math.pow(Math.abs(v), e); for (let i = 0; i < p.count; i++) { const x = f(p.getX(i)), y = f(p.getY(i)), z = f(p.getZ(i)); p.setXYZ(i, x * rx, y * ry, z * rz); } g.computeVertexNormals(); return g; }
// A boot lofted from heel to toe: [x, top height, half width, bottom lift]. The ground sits at y = -0.087.
const LAST = [[-0.083, 0.03, 0.0008, 0.02], [-0.081, 0.04, 0.01, 0.02], [-0.076, 0.062, 0.022, 0.008], [-0.06, 0.1, 0.033, 0], [-0.03, 0.124, 0.038, 0], [0.005, 0.122, 0.038, 0.002], [0.035, 0.102, 0.037, 0.004], [0.065, 0.082, 0.04, 0.002], [0.1, 0.067, 0.046, 0], [0.135, 0.056, 0.047, 0], [0.165, 0.047, 0.041, 0.002], [0.188, 0.037, 0.029, 0.006], [0.198, 0.026, 0.016, 0.012], [0.202, 0.016, 0.0008, 0.014]];
function bootGeo(k = 1, pointy = 0) {
  const loft = (grow, y0, yMax, n = 40, m = 26) => {
    const pos = [], idx = []; for (let i = 0; i <= n; i++) { const [x, h, w, l] = catmull(LAST, i / n), toe = smooth(0.08, 0.2, x), W = (w + grow) * (1 - toe * pointy * 0.4), X = x + toe * pointy * 0.035 + grow * (x > 0.05 ? 1 : -1) * 0.9; for (let j = 0; j <= m; j++) { const a = (j / m) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sx = Math.sign(s) * Math.pow(Math.abs(s), 0.62), top = Math.min(h, yMax), cy = c > 0 ? y0 + (top - y0) * (0.3 + 0.7 * Math.pow(c, 0.75)) : y0 + (top - y0) * 0.3 * (1 + Math.max(-1, c * 2.2)) + l * (1 + c) * 0; const nar = c > 0 ? 1 - 0.3 * c * smooth(0.06, 0.12, h) : 1, cap = gauss(x - 0.128, 0.004) * -0.0025 + smooth(0.126, 0.134, x) * 0.002; pos.push(X * k, (-0.087 + cy + (c > 0 ? cap : 0)) * k, sx * (W + cap) * nar * k); if (i < n && j < m) { const q = i * (m + 1) + j; idx.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1); } } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(pos.flatMap((v, i) => (i % 3 === 2 ? [] : [v * 4])), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const heel = place(rbox(0.06, 0.02, 0.074, 0.005), [-0.046 * k, -0.077 * k, 0], [0, 0, 0], k);
  return merge([loft(0, 0.012, 1), loft(0.0055, 0.004, 0.021), heel, place(ring(0.04, 0.006, 360, 24), [-0.012 * k, 0.0, 0], [90, 14, 0], k)]);
}

// ---------------------------------------------------------------- cloth strips
const _a = V(), _b = V(), _c = V(), _d = V();
export class Ribbon {
  constructor(rig, o) {
    Object.assign(this, { bone: 'hips', at: [0, 0, 0], dir: [0, -1, 0], n: 8, len: 0.5, w0: 0.08, w1: 0.06, stiff: 0.25, grav: 0.0042, drag: 0.94, side: [0, 0, 1], collide: true, curl: 0, ...o });
    this.rig = rig; this.seg = this.len / (this.n - 1);
    this.p = Array.from({ length: this.n }, () => V()); this.q = Array.from({ length: this.n }, () => V());
    const g = new T.BufferGeometry(), c = this.n * 2, idx = [], uv = [];
    for (let i = 0; i < this.n; i++) { uv.push(0, 1 - i / (this.n - 1), 1, 1 - i / (this.n - 1)); if (i < this.n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(c * 3), 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(c * 3), 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new T.Mesh(g, o.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.atV = V(...this.at); this.dirV = V(...this.dir).normalize(); this.sideV = V(...this.side).normalize(); this.fresh = true;
  }
  update(wind) {
    const { rig, p, q, n, seg } = this, b = rig.bones[this.bone];
    const root = _a.copy(this.atV).applyQuaternion(b.quaternion).add(b.position).applyMatrix4(rig.root.matrixWorld);
    const mir = rig.face, sc = rig.scale;
    const dir = _b.copy(this.dirV).applyQuaternion(b.quaternion); dir.x *= mir;
    if (this.fresh || root.distanceToSquared(p[0]) > 1.4) { for (let i = 0; i < n; i++) { p[i].copy(root).addScaledVector(dir, seg * i * sc); q[i].copy(p[i]); } this.fresh = false; }
    p[0].copy(root); q[0].copy(root);
    const L = seg * sc;
    for (let i = 1; i < n; i++) {
      const a = p[i], o = q[i];
      const vx = clamp((a.x - o.x) * this.drag, -0.12, 0.12), vy = clamp((a.y - o.y) * this.drag, -0.12, 0.12), vz = clamp((a.z - o.z) * this.drag, -0.12, 0.12);
      o.copy(a); const u = i / n;
      a.x += vx + wind.x * u; a.y += vy - this.grav; a.z += vz + wind.z * u;
      const k = this.stiff * (1 - u) * (1 - u);
      if (k > 0.004) { a.x += (root.x + dir.x * L * i - a.x) * k; a.y += (root.y + dir.y * L * i - a.y) * k; a.z += (root.z + dir.z * L * i - a.z) * k; }
    }
    for (let it = 0; it < 3; it++) for (let i = 1; i < n; i++) {
      const a = p[i - 1], c = p[i], d = _c.copy(c).sub(a), l = d.length() || 1e-4, k = (l - L) / l;
      if (i === 1) c.addScaledVector(d, -k); else { c.addScaledVector(d, -k * 0.55); a.addScaledVector(d, k * 0.45); }
    }
    if (this.collide) for (let i = 1; i < n; i++) { for (const s of rig.capsules) pushOut(p[i], s); }
    for (let i = 1; i < n; i++) if (p[i].y < 0.015) { p[i].y = 0.015; q[i].x = lerp(q[i].x, p[i].x, 0.5); q[i].z = lerp(q[i].z, p[i].z, 0.5); }
    const pos = this.mesh.geometry.attributes.position.array, nor = this.mesh.geometry.attributes.normal.array;
    const side = _c.copy(this.sideV).applyQuaternion(b.quaternion); side.x *= mir;
    for (let i = 0; i < n; i++) {
      const t = _d.copy(p[Math.min(i + 1, n - 1)]).sub(p[Math.max(i - 1, 0)]).normalize(), u = i / (n - 1);
      const w = (this.prof ? this.prof(u) : lerp(this.w0, this.w1, u)) * 0.5 * sc;
      const sx = side.x - t.x * side.dot(t), sy = side.y - t.y * side.dot(t), sz = side.z - t.z * side.dot(t), sl = (Math.hypot(sx, sy, sz) || 1);
      const ax = sx / sl, ay = sy / sl, az = sz / sl, k = i * 6;
      pos[k] = p[i].x - ax * w; pos[k + 1] = p[i].y - ay * w; pos[k + 2] = p[i].z - az * w; pos[k + 3] = p[i].x + ax * w; pos[k + 4] = p[i].y + ay * w; pos[k + 5] = p[i].z + az * w;
      const nx = ay * t.z - az * t.y, ny = az * t.x - ax * t.z, nz = ax * t.y - ay * t.x, fl = 0.35;
      nor[k] = nx - ax * fl; nor[k + 1] = ny - ay * fl; nor[k + 2] = nz - az * fl; nor[k + 3] = nx + ax * fl; nor[k + 4] = ny + ay * fl; nor[k + 5] = nz + az * fl;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}
const _e = V();
function pushOut(p, [a, b, r]) {
  const ab = _e.copy(b).sub(a), t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / (ab.lengthSq() || 1), 0, 1);
  const dx = p.x - (a.x + ab.x * t), dy = p.y - (a.y + ab.y * t), dz = p.z - (a.z + ab.z * t), d = Math.hypot(dx, dy, dz);
  if (d < r && d > 1e-5) { const k = r / d; p.set(a.x + ab.x * t + dx * k, a.y + ab.y * t + dy * k, a.z + ab.z * t + dz * k); }
}

// ---------------------------------------------------------------- rig
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'x0', 'x1'];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
const UPPER = 0.29, FORE = 0.265, THIGH = 0.445, SHIN = 0.43;

export class Rig {
  constructor(look) {
    const b = (this.b = { sh: 0.2, hip: 0.092, chest: 1, waist: 1, hips: 1, depth: 1, arm: 1, fore: 1, leg: 1, calf: 1, fem: 0, jaw: 1, neck: 1, boot: 1, ...look.build });
    this.look = look; this.root = new T.Group(); this.scale = 1; this.face = 1;
    this.uni = { uRim: { value: new T.Color(0.5, 0.55, 0.7) }, uFlash: { value: new T.Color(0, 0, 0) } };
    this.rest = {
      hips: V(0, 0.95, 0), spine: V(0, 1.08, 0), chest: V(0, 1.24, 0), neck: V(0, 1.5, 0), head: V(0.01, 1.58, 0),
      armL: V(0, 1.43, -b.sh), foreL: V(0, 1.43 - UPPER, -b.sh), handL: V(0, 1.43 - UPPER - FORE, -b.sh), armR: V(0, 1.43, b.sh), foreR: V(0, 1.43 - UPPER, b.sh), handR: V(0, 1.43 - UPPER - FORE, b.sh),
      thighL: V(0, 0.93, -b.hip), shinL: V(0, 0.93 - THIGH, -b.hip), footL: V(0, 0.93 - THIGH - SHIN, -b.hip), thighR: V(0, 0.93, b.hip), shinR: V(0, 0.93 - THIGH, b.hip), footR: V(0, 0.93 - THIGH - SHIN, b.hip), x0: V(0, 1.24, 0), x1: V(0, 1.24, 0),
    };
    this.bones = {}; const list = BONES.map((n) => { const o = new T.Bone(); o.position.copy(this.rest[n]); this.root.add(o); this.bones[n] = o; return o; });
    this.root.updateMatrixWorld(true); this.skel = new T.Skeleton(list);
    this.buckets = new Map(); this.meshes = []; this.ribbons = []; this.anchors = {}; this.capsules = [0, 1, 2, 3].map(() => [V(), V(), 0.09]);
    this.split = null; this.headScale = 1; this.extra = null;
    this.mat = (o) => charMat(this, o);
    this.body(look); look.dress?.(this);
    const fl = this.mat({ color: 0x5c0708, roughness: 0.3, rim: 0.4 }), cap = (r0, r1) => { const g = blob(r0, 0.03, r1, 0.9, 20), p = g.attributes.position, q = rng(6); for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.7 + q() * 1.1)); g.computeVertexNormals(); return g; };
    this.add('neck', place(cap(0.05 * b.neck, 0.052 * b.neck), [0.002, 0.066, 0]), fl, 'torso'); this.add('hips', place(cap(0.09 * b.waist, 0.125 * b.waist), [0, 0.05, 0]), fl, 'stump'); this.add('spine', place(cap(0.088 * b.waist, 0.12 * b.waist), [0, 0.06, 0]), fl, 'stump');
    this.bake();
    this.cur = pose();
    this.solve(this.cur);
  }

  // Adds geometry given in bone-local space. part names let finishers hide or swap pieces.
  add(bone, geo, mat, part) {
    const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, r = this.rest[bone];
    g.translate(r.x, r.y, r.z);
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = BI[bone]; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
    this.put(g, mat, part || { head: 'head', neck: 'head', armL: 'armL', foreL: 'armL', handL: 'armL', armR: 'armR', foreR: 'armR', handR: 'armR', thighL: 'legs', shinL: 'legs', footL: 'legs', thighR: 'legs', shinR: 'legs', footR: 'legs' }[bone] || 'torso');
  }
  both(bone, make, mat, part) { for (const s of ['L', 'R']) { const g = make(s === 'R' ? 1 : -1); this.add(bone + s, g, mat, part); } }
  put(g, mat, part) { const k = mat.uuid + part; if (!this.buckets.has(k)) this.buckets.set(k, { mat, part, list: [] }); this.buckets.get(k).list.push(g); }
  ribbon(o) { const r = new Ribbon(this, o); r.part = o.part || 'cloth'; this.ribbons.push(r); return r; }

  body(look) {
    const b = this.b, f = b.fem;
    const w = (a, c, y0, y1, y) => [BI[a], BI[c], smooth(y0, y1, y)];
    // Torso
    const T0 = [
      [1.575, 0.057, 0.058, 0.002], [1.535, 0.061, 0.066, -0.006], [1.507, 0.074, 0.098, -0.013], [1.478, 0.092, 0.148, -0.014], [1.44, 0.113, 0.186, -0.007], [1.39, 0.131, 0.199, 0.002], [1.33, 0.134, 0.193, 0.008], [1.27, 0.126, 0.175, 0.007],
      [1.2, 0.111, 0.151, 0.005], [1.11, 0.1, 0.136, 0.004], [1.03, 0.107, 0.15, 0], [0.96, 0.116, 0.164, -0.004], [0.9, 0.106, 0.155, -0.004], [0.855, 0.06, 0.09, 0],
    ].map(([y, d, wd, cx]) => {
      const ch = gauss(y - 1.37, 0.1), wa = gauss(y - 1.11, 0.07), hp = gauss(y - 0.95, 0.07);
      const k = 1 + (b.chest - 1) * ch + (b.waist - 1) * wa + (b.hips - 1) * hp;
      const nk = y > 1.49 ? b.neck * (1 - f * 0.18 * smooth(1.49, 1.54, y)) : 1;
      return [y, d * (1 + (k - 1) * 0.8) * (y > 1.0 ? b.depth : 1) * nk, wd * k * (1 - f * 0.05 * ch) * nk, cx];
    });
    this.T0 = T0;
    const M = this.M = look.mats(this), dsp = (m) => { const R = m?.userData.relief; return R ? (y, a) => R.at(a, y) : undefined; };
    this.tubes = {}; const reg = (name, part, rows, o) => { this.tubes[name] = { rows, part, ...o }; return tube(rows, o); };
    const torso = reg('torso', 'torso', T0, {
      rings: 72, seg: 72, sq: 2.35, disp: dsp(M.torso),
      bump: (y, a) => {
        const A = Math.abs(a); let k = 0;
        if (f) { k += 0.3 * f * gauss(A - 33, 15) * gauss(y - 1.335, 0.042); k -= 0.05 * f * gauss(a, 9) * gauss(y - 1.34, 0.05); k += 0.1 * f * gauss(A - 150, 24) * gauss(y - 0.93, 0.05); }
        else { k += 0.075 * gauss(A - 30, 17) * gauss(y - 1.37, 0.04); k -= 0.05 * gauss(a, 7) * gauss(y - 1.35, 0.06); k -= 0.03 * gauss(A - 35, 22) * gauss(y - 1.3, 0.012); k += 0.05 * gauss(A - 115, 22) * gauss(y - 1.33, 0.06); }
        k -= 0.06 * gauss(A - 180, 8) * gauss(y - 1.25, 0.16);
        return k;
      },
      weight: (y) => (y < 1.1 ? w('hips', 'spine', 0.98, 1.13, y) : y < 1.44 ? w('spine', 'chest', 1.12, 1.27, y) : w('chest', 'neck', 1.49, 1.57, y)),
    });
    this.put(torso, M.torso, 'torso');
    // Arms
    for (const s of ['L', 'R']) {
      const z = s === 'R' ? b.sh : -b.sh, sg = s === 'R' ? 1 : -1, a = b.arm, fo = b.fore, y = 1.43;
      const rows = [[0.066, 0.012, 0.012, 0, -sg * 0.022], [0.052, 0.05, 0.045, 0, -sg * 0.012], [0.015, 0.079, 0.073, 0, 0], [-0.04, 0.081, 0.075, 0, sg * 0.008], [-0.095, 0.067, 0.064, 0, sg * 0.006], [-0.15, 0.065, 0.058, 0.004, 0], [-0.205, 0.061, 0.054, 0.004, 0], [-0.265, 0.048, 0.046, 0, 0], [-0.3, 0.047, 0.05, 0, 0], [-0.345, 0.055, 0.056, 0, 0], [-0.4, 0.053, 0.051, 0, 0], [-0.47, 0.041, 0.039, 0, 0], [-0.53, 0.031, 0.035, 0, 0], [-0.565, 0.028, 0.034, 0, 0]]
        .map(([q, rx, rz, cx, cz]) => { const k = q > -0.28 ? a : lerp(a, fo, smooth(-0.28, -0.35, q)); return [y + q, rx * k * (1 - f * 0.14), rz * k * (1 - f * 0.14), cx, cz * k]; });
      if (!look.noArms) this.put(reg('arm' + s, 'arm' + s, rows, { rings: 56, seg: 32, z, disp: dsp(M['arm' + s] || M.arm), weight: (yy) => w('arm' + s, 'fore' + s, y - UPPER + 0.045, y - UPPER - 0.045, yy) }), M['arm' + s] || M.arm, 'arm' + s);
      if (!look.noHands) {
        const hk = b.hand || lerp(1.2, 0.95, f);
        this.add('hand' + s, fist(hk), M.hand, 'fist' + s); this.add('hand' + s, openHand(hk, b.finger || 1), M.hand, 'open' + s);
      }
    }
    // Legs
    for (const s of ['L', 'R']) {
      const z = s === 'R' ? b.hip : -b.hip, l = b.leg, c = b.calf;
      const rows = [[1.01, 0.05, 0.05], [0.975, 0.092, 0.082], [0.9, 0.111, 0.101], [0.82, 0.109, 0.099], [0.72, 0.097, 0.087, 0.006], [0.6, 0.077, 0.072, 0.004], [0.52, 0.064, 0.063, 0.004], [0.48, 0.063, 0.061, 0.006], [0.43, 0.058, 0.059, 0], [0.36, 0.067, 0.063, -0.012], [0.3, 0.066, 0.061, -0.015], [0.2, 0.049, 0.047, -0.01], [0.12, 0.039, 0.039, -0.004], [0.065, 0.039, 0.037, 0]]
        .map(([y, rx, rz, cx = 0]) => { const k = y > 0.5 ? l : lerp(l, c, smooth(0.5, 0.42, y)); return [y, rx * k * (1 + f * 0.04 * gauss(y - 0.85, 0.1)), rz * k, cx * k]; });
      const c0 = look.cuffY ?? 0.3;
      this.put(reg('leg' + s, 'legs', rows, {
        rings: 84, seg: 40, z, disp: dsp(M['leg' + s] || M.leg),
        bump: look.baggy
          ? (y, a) => look.baggy * (0.2 * gauss(y - 0.5, 0.1) + 0.12 * gauss(y - 0.36, 0.06) + 0.05 + 0.04 * Math.sin(y * 31 + Math.sin(a * 0.05) * 1.6 + sgn(s))) * smooth(c0, c0 + 0.07, y) * smooth(0.99, 0.86, y)
          : (y, a) => 0.05 * gauss(Math.abs(a) - 28, 20) * gauss(y - 0.6, 0.05) + 0.07 * gauss(Math.abs(a) - 150, 26) * gauss(y - 0.34, 0.06) - 0.05 * gauss(Math.abs(a) - 90, 16) * gauss(y - 0.5, 0.06) + 0.04 * gauss(a, 24) * gauss(y - 0.49, 0.025),
        weight: (y) => (y > 0.93 ? w('hips', 'thigh' + s, 1.0, 0.93, y) : w('thigh' + s, 'shin' + s, 0.535, 0.44, y)),
      }), M.leg, 'legs');
      this.add('foot' + s, bootGeo(b.boot, b.pointy || 0), M.boot);
      const ck = 0.049 * c; if (!look.noCuff) this.add('shin' + s, lathe([[ck * 0.96, -0.43], [ck * 1.02, -0.4], [ck * 1.05, -0.36], [ck * 1.22, -0.315], [ck * 1.32, -0.3], [ck * 1.3, -0.292], [ck * 1.1, -0.3]], 22), M.boot);
    }
    if (!look.noHead) this.add('head', headGeo(b.jaw, f), M.head);
  }

  // A plate or garment cut from an offset copy of a body tube, so it always fits and bends with the limb.
  // keep(angle, y, metresPerDegree) returns a signed distance in metres; outside it the sheet dives under the skin.
  patch(name, mat, { y0, y1, a0 = -180, a1 = 180, off = 0.012, soft = 0.0035, keep, puff = 0, trim, res = 0.0075 } = {}) {
    const s = this.tubes[name]; if (!s) return; s.tab ??= Array.from({ length: 161 }, (_, i) => catmull(s.rows, i / 160)); const tab = s.tab;
    const row = (y) => { let lo = 0, hi = tab.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m][0] > y) lo = m; else hi = m; } const A = tab[lo], B = tab[hi], t = clamp((A[0] - y) / (A[0] - B[0] || 1), 0, 1); return A.map((v, i) => lerp(v, B[i], t)); };
    const full = a1 - a0 >= 359.9, mid = row((y0 + y1) / 2), m = (mid[1] + mid[2]) / 2 * RAD, na = Math.max(6, Math.ceil((a1 - a0) * m / res)), ny = Math.max(4, Math.ceil((y1 - y0) / res)), sq = s.sq || 2, W = na + 1;
    const ty = s.rows.map((r) => r[0]), t1 = Math.max(...ty), t0 = Math.min(...ty), base = [], uv = [], K = [], si = [], sw = [];
    for (let i = 0; i <= ny; i++) { const y = lerp(y1, y0, i / ny), [, rx, rz, cx = 0, cz = 0] = row(y); for (let j = 0; j <= na; j++) {
      const ad = lerp(a0, a1, j / na), a = ad * RAD, ca = Math.cos(a), sa = Math.sin(a), p = (sq === 2 ? 1 : Math.pow(Math.pow(Math.abs(ca), sq) + Math.pow(Math.abs(sa), sq), -1 / sq)) * (s.bump ? 1 + s.bump(y, ad) : 1);
      base.push(cx + ca * rx * p, y, (s.z || 0) + cz + sa * rz * p); uv.push(ad / 360 + 0.5, (y - t0) / (t1 - t0));
      let d = Math.min(y - y0, y1 - y); if (!full) d = Math.min(d, (ad - a0) * m, (a1 - ad) * m); if (keep) d = Math.min(d, keep(ad, y, m)); K.push(d);
      const w = s.weight(y, a), w1 = w[2] ?? 0; si.push(w[0], w[1] ?? 0, 0, 0); sw.push(1 - w1, w1, 0, 0);
    } }
    const nor = new Float32Array(base.length), P = (i, j) => { j = full ? (j + na) % na : clamp(j, 0, na); i = clamp(i, 0, ny); const k = (i * W + j) * 3; return [base[k], base[k + 1], base[k + 2]]; };
    for (let i = 0; i <= ny; i++) for (let j = 0; j <= na; j++) { const u0 = P(i, j - 1), u1 = P(i, j + 1), v0 = P(i + 1, j), v1 = P(i - 1, j), ux = u1[0] - u0[0], uy = u1[1] - u0[1], uz = u1[2] - u0[2], vx = v1[0] - v0[0], vy = v1[1] - v0[1], vz = v1[2] - v0[2]; let x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const l = Math.hypot(x, y, z) || 1, k = (i * W + j) * 3; nor[k] = x / l; nor[k + 1] = y / l; nor[k + 2] = z / l; }
    const build = (D, o, mt, pf) => {
      const pos = new Float32Array(base.length), idx = []; for (let k = 0; k < D.length; k++) { const e = lerp(-0.008, o + (pf ? pf * smooth(0, 0.05, D[k]) : 0), smooth(-soft, soft, D[k])); for (let c = 0; c < 3; c++) pos[k * 3 + c] = base[k * 3 + c] + nor[k * 3 + c] * e; }
      for (let i = 0; i < ny; i++) for (let j = 0; j < na; j++) { const q = i * W + j; if (Math.max(D[q], D[q + 1], D[q + W], D[q + W + 1]) < -soft) continue; idx.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); }
      if (!idx.length) return; const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals();
      if (full) { const n = g.attributes.normal; for (let i = 0; i <= ny; i++) { const a = i * W, b = a + na, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } }
      this.put(g, mt, s.part);
    };
    build(K, off, mat, puff);
    if (trim) this.trace(K, na, ny, full, trim, (i, j) => { const k = i * W + j, e = off + (trim.off ?? 0.001) + puff * 0.25; return [base[k * 3] + nor[k * 3] * e, base[k * 3 + 1] + nor[k * 3 + 1] * e, base[k * 3 + 2] + nor[k * 3 + 2] * e, nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2], lerp(y1, y0, i / ny)]; }, s);
  }

  // Rolled edging: follows the contour K = w/2 of a patch with marching squares, then sweeps an oval along it.
  trace(K, na, ny, full, trim, P, s) {
    const W = na + 1, c = trim.w / 2 + (trim.inset || 0), pts = new Map(), adj = new Map(), v = (i, j) => K[i * W + j] - c, cols = full ? na : na;
    const cut = (i, j, i2, j2) => { const J = full ? j % na : j, J2 = full ? j2 % na : j2, id = i * 4096 + J + ':' + (i2 * 4096 + J2); if (!pts.has(id)) { const a = v(i, j), b = v(i2, j2), t = a / (a - b), A = P(i, j), B = P(i2, j2); pts.set(id, A.map((q, n) => lerp(q, B[n], t))); } return id; };
    for (let i = 0; i < ny; i++) for (let j = 0; j < cols; j++) {
      const q = [v(i, j) > 0, v(i, j + 1) > 0, v(i + 1, j + 1) > 0, v(i + 1, j) > 0], e = []; if (q[0] !== q[1]) e.push(cut(i, j, i, j + 1)); if (q[1] !== q[2]) e.push(cut(i, j + 1, i + 1, j + 1)); if (q[3] !== q[2]) e.push(cut(i + 1, j, i + 1, j + 1)); if (q[0] !== q[3]) e.push(cut(i, j, i + 1, j));
      for (let n = 0; n + 1 < e.length; n += 2) { const [a, b] = [e[n], e[n + 1]]; (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); }
    }
    const seen = new Set(), run = (st) => { const L = [st]; seen.add(st); let cur = st; for (;;) { const nx = adj.get(cur).find((z) => !seen.has(z)); if (!nx) break; seen.add(nx); L.push(nx); cur = nx; } return L; }, lines = [];
    for (const [id, n] of adj) if (n.length === 1 && !seen.has(id)) lines.push([run(id), false]); for (const id of adj.keys()) if (!seen.has(id)) { const L = run(id); lines.push([L, adj.get(L.at(-1)).includes(L[0])]); }
    const rb = trim.w / 2, rn = trim.th ?? clamp(rb * 0.85, 0.0018, 0.005), m = 8;
    for (const [ids, loop] of lines) {
      let L = ids.map((id) => pts.get(id)); if (L.length < 4) continue; const n = L.length, g = (i) => L[loop ? (i + n) % n : clamp(i, 0, n - 1)];
      for (let it = 0; it < 2; it++) L = L.map((p, i) => p.map((q, k) => q * 0.5 + (g(i - 1)[k] + g(i + 1)[k]) * 0.25));
      const N = loop ? n + 1 : n, pos = [], uv = [], si = [], sw = [], idx = [];
      for (let i = 0; i < N; i++) { const p = g(i), a = g(i - 1), b = g(i + 1); let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl; const nl = Math.hypot(p[3], p[4], p[5]) || 1, nx = p[3] / nl, ny2 = p[4] / nl, nz = p[5] / nl, bx = ty * nz - tz * ny2, by = tz * nx - tx * nz, bz = tx * ny2 - ty * nx, wt = s.weight(p[6], 0);
        for (let j = 0; j <= m; j++) { const th = j / m * 6.28319, cn = Math.cos(th) * rn, sb = Math.sin(th) * rb; pos.push(p[0] + nx * cn + bx * sb, p[1] + ny2 * cn + by * sb, p[2] + nz * cn + bz * sb); uv.push(i * 0.02, j / m); si.push(wt[0], wt[1] ?? 0, 0, 0); sw.push(1 - (wt[2] ?? 0), wt[2] ?? 0, 0, 0); if (i < N - 1 && j < m) { const q = i * (m + 1) + j; idx.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1); } } }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); geo.setIndex(idx); geo.computeVertexNormals(); this.put(geo, trim.mat, s.part);
    }
  }

  // A belt or strap that follows the torso profile between two heights.
  band(y0, y1, off, mat, { seg = 48, bulge = 0.3 } = {}) {
    const rows = [], n = this.T0.length - 1, find = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (catmull(this.T0, m)[0] > y) lo = m; else hi = m; } return catmull(this.T0, lo); };
    for (let i = 0; i <= 8; i++) { const u = i / 8, r = find(lerp(y1, y0, u)), e = i === 0 || i === 8 ? -0.006 : off * (1 + bulge * Math.sin(u * Math.PI)); rows.push([lerp(y1, y0, u), r[1] + e, r[2] + e, r[3], 0]); }
    this.put(tube(rows, { rings: 20, seg, sq: 2.35, weight: (y) => (y < 1.1 ? [BI.hips, BI.spine, smooth(0.98, 1.13, y)] : y < 1.44 ? [BI.spine, BI.chest, smooth(1.12, 1.27, y)] : [BI.chest, BI.neck, smooth(1.49, 1.57, y)]) }), mat, 'torso');
  }

  bake() {
    for (const { mat, part, list } of this.buckets.values()) {
      const m = new T.SkinnedMesh(merge(list), mat); m.frustumCulled = false; m.castShadow = !mat.transparent || mat.userData.shadow; m.receiveShadow = true; m.userData.part = part; m.userData.mat = mat;
      m.bind(this.skel, new T.Matrix4()); this.root.add(m); this.meshes.push(m);
    }
    this.buckets.clear();
    this.grip(0, 0);
  }

  buildBones() {
    if (this.boneMeshes) return;
    const mat = (this.boneMat = new T.MeshStandardMaterial({ color: 0xe6dcc0, roughness: 0.55, emissive: 0x000000 }));
    const r = this.rest, geos = [], keep = this.buckets; this.buckets = new Map();
    const long = (bone, len, a, k = 1) => { const g = merge([place(cyl(a * 0.62, a * 0.62, len * 0.9, 9), [0, -len / 2, 0]), place(new T.SphereGeometry(a * 1.15 * k, 10, 8), [0.005, -0.015, a * 0.5]), place(new T.SphereGeometry(a * 1.15 * k, 10, 8), [0.005, -0.015, -a * 0.5]), place(new T.SphereGeometry(a * 1.05 * k, 10, 8), [0.005, -len + 0.01, a * 0.6]), place(new T.SphereGeometry(a * 1.05 * k, 10, 8), [0.005, -len + 0.01, -a * 0.6])]); this.add(bone, g, mat, 'b:' + bone); };
    for (const s of ['L', 'R']) { long('arm' + s, UPPER, 0.021); long('fore' + s, FORE, 0.014); long('fore' + s, FORE * 0.96, 0.011, 0.9); long('thigh' + s, THIGH, 0.028); long('shin' + s, SHIN, 0.021); this.add('hand' + s, openHand(0.95), mat, 'b:hand' + s); this.add('foot' + s, place(rbox(0.2, 0.025, 0.06, 0.008), [0.055, -0.05, 0]), mat, 'b:foot' + s); }
    for (let i = 0; i < 9; i++) { const y = 0.97 + i * 0.062, bone = y < 1.08 ? 'hips' : y < 1.24 ? 'spine' : 'chest'; this.add(bone, place(rbox(0.045, 0.045, 0.05, 0.01), [-0.05, y - r[bone].y, 0]), mat, 'b:spine'); this.add(bone, place(new T.ConeGeometry(0.012, 0.045, 6), [-0.085, y - r[bone].y, 0], [0, 0, 110]), mat, 'b:spine'); }
    for (let i = 0; i < 7; i++) { const y = 1.44 - i * 0.042, k = [0.62, 0.8, 0.92, 1, 1, 0.94, 0.84][i]; this.add('chest', place(ring(1, 0.055, 315, 30), [0.012, y - r.chest.y, 0], [90, 0, 22.5 + 0], [0.098 * k, 0.142 * k * (this.b.chest * 0.5 + 0.5), 0.15]).applyMatrix4(new T.Matrix4().makeRotationZ(-0.16)), mat, 'b:ribs'); }
    this.add('chest', place(rbox(0.018, 0.17, 0.035, 0.006), [0.1, 0.11, 0]), mat, 'b:ribs');
    for (const s of [-1, 1]) { this.add('chest', place(cyl(0.01, 0.012, this.b.sh * 0.95, 8), [0.05, 0.215, s * this.b.sh * 0.5], [90, 0, 0]), mat, 'b:ribs'); this.add('chest', place(rbox(0.015, 0.13, 0.085, 0.006), [-0.088, 0.12, s * 0.1], [0, s * 12, 0]), mat, 'b:ribs'); this.add('hips', place(shell(0.07, 0.085, 0.06, { t0: 20, t1: 130 }), [-0.015, 0.0, s * 0.07], [0, 0, 20]), mat, 'b:pelvis'); }
    this.add('neck', place(cyl(0.02, 0.024, 0.1, 9), [-0.02, 0.03, 0]), mat, 'b:spine');
    const sk = headGeo(1.25); sk.scale(0.93, 0.93, 0.9); this.add('head', sk, mat, 'b:skull');
    const dk = new T.MeshBasicMaterial({ color: 0x120805 });
    for (const s of [-1, 1]) this.add('head', place(new T.SphereGeometry(0.022, 12, 10), [0.1, 0.108, s * 0.034], [0, 0, 0], [0.7, 1, 1]), dk, 'b:skull');
    this.add('head', place(new T.ConeGeometry(0.012, 0.03, 6), [0.118, 0.075, 0]), dk, 'b:skull'); this.add('head', place(rbox(0.016, 0.022, 0.06, 0.004), [0.104, 0.028, 0]), mat, 'b:skull');
    for (let i = -3; i <= 3; i++) this.add('head', place(rbox(0.004, 0.026, 0.002, 0.0008), [0.1145, 0.028, i * 0.008]), dk, 'b:skull');
    this.boneMeshes = [];
    for (const { mat: mt, part, list } of this.buckets.values()) { const m = new T.SkinnedMesh(merge(list), mt); m.frustumCulled = false; m.castShadow = true; m.userData.part = part; m.visible = false; m.bind(this.skel, new T.Matrix4()); this.root.add(m); this.boneMeshes.push(m); }
    this.buckets = keep;
  }

  addTo(scene) { scene.add(this.root); for (const r of this.ribbons) scene.add(r.mesh); }
  removeFrom(scene) { scene.remove(this.root); for (const r of this.ribbons) scene.remove(r.mesh); }
  show(part, v) { for (const m of this.meshes) if (m.userData.part === part || part === '*') m.userData.hide = !v; for (const r of this.ribbons) if (r.part === part || part === '*') r.mesh.visible = v; this.applyVis(); }
  showBones(v, part) { this.buildBones(); for (const m of this.boneMeshes) if (!part || m.userData.part === part) m.visible = v; }
  grip(l, r) { const a = l > 0.5, b = r > 0.5; if (this._gl === a && this._gr === b) return; this._gl = a; this._gr = b; this.applyVis(); }
  applyVis() { for (const m of this.meshes) { const p = m.userData.part; m.visible = !m.userData.hide && !(p === 'fistL' && this._gl) && !(p === 'openL' && !this._gl) && !(p === 'fistR' && this._gr) && !(p === 'openR' && !this._gr) && !(p === 'stump' && !this.split); } }
  // Removes the triangles that bridge hips and spine, so the body can come apart at the waist.
  tear(on) {
    for (const m of this.meshes) { if (m.userData.part !== 'torso') continue; if (on && !m.userData.cut) { const g = m.geometry.clone(), ix = g.index, n = ix ? ix.count : g.attributes.position.count, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, side = (v) => { let h = 0; for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === BI.hips) h += sw.getComponent(v, k); return h > 0.55 ? 1 : h < 0.2 ? -1 : 0; }, keep = []; for (let i = 0; i < n; i += 3) { const t3 = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)), q = t3.map(side); if (q[0] && q[0] === q[1] && q[1] === q[2]) keep.push(...t3); } g.setIndex(keep); m.userData.cut = g; m.userData.whole = m.geometry; } if (m.userData.cut) m.geometry = on ? m.userData.cut : m.userData.whole; }
    this.applyVis();
  }
  skin(mat) { for (const m of this.meshes) m.material = mat || m.userData.mat; for (const r of this.ribbons) { r.mat0 ??= r.mesh.material; r.mesh.material = mat || r.mat0; } }
  skinPart(parts, mat) { for (const m of this.meshes) if (parts.includes(m.userData.part)) m.material = mat; for (const q of this.ribbons) if (parts.includes(q.part)) { q.mat0 ??= q.mesh.material; q.mesh.material = mat; } }
  tintBones(part, mat) { this.buildBones(); for (const m of this.boneMeshes) if (m.material !== mat && (!part || m.userData.part === part) && m.material.type !== 'MeshBasicMaterial') m.material = mat || this.boneMat; }
  // A loose copy of the head (mask, hair and all) for decapitations.
  detachHead() {
    const g = new T.Group(), r = this.rest.head; for (const m of this.meshes) if (m.userData.part === 'head') { const q = m.geometry.clone(); q.translate(-r.x, -r.y - 0.06, -r.z); q.deleteAttribute('skinIndex'); q.deleteAttribute('skinWeight'); const h = new T.Mesh(q, m.userData.mat); h.castShadow = true; g.add(h); }
    g.scale.setScalar(this.scale); return g;
  }
  reset() {
    this.tint?.(); if (this.boneMeshes) this.tintBones(null, this.boneMat); if (this.wing !== undefined) this.wing = 0;
    this.skin(null); if (this.split) { this.split = null; this.tear(false); } this.headScale = 1; for (const m of this.meshes) m.userData.hide = false; for (const r of this.ribbons) { r.mesh.visible = true; r.fresh = true; }
    if (this.boneMeshes) for (const m of this.boneMeshes) m.visible = false; this.uni.uFlash.value.setRGB(0, 0, 0); this.root.visible = true; this.root.rotation.set(0, 0, 0); this.applyVis();
  }

  solve(P) {
    const g = (k, i = 0) => P[OFF[k] + i], B = this.bones, b = this.b;
    const Qb = euler(S.qb, g('r', 0), g('r', 1), g('r', 2));
    const piv = S.piv.set(0, 0.95, 0), off = S.off.set(g('o', 0), g('o', 1), g('o', 2));
    const toRoot = (out, k) => out.set(g(k, 0), g(k, 1), g(k, 2)).sub(piv).applyQuaternion(Qb).add(piv).add(off);
    const hp = toRoot(B.hips.position, 'h'), hq = B.hips.quaternion.copy(Qb).multiply(euler(S.q, g('hr', 0), g('hr', 1), g('hr', 2)));
    const cq = B.chest.quaternion.copy(Qb).multiply(euler(S.q, g('c', 0), g('c', 1), g('c', 2)));
    const sq = B.spine.quaternion.copy(hq).slerp(cq, 0.5);
    B.spine.position.set(0, 0.13, 0).applyQuaternion(hq).add(hp);
    B.chest.position.set(0, 0.16, 0).applyQuaternion(sq).add(B.spine.position);
    B.head.quaternion.copy(Qb).multiply(euler(S.q, g('n', 0), g('n', 1), g('n', 2)));
    B.neck.quaternion.copy(cq).slerp(B.head.quaternion, 0.5);
    B.neck.position.set(0, 0.26, 0).applyQuaternion(cq).add(B.chest.position);
    B.head.position.set(0.01, 0.08, 0).applyQuaternion(B.neck.quaternion).add(B.neck.position);
    B.head.scale.setScalar(this.headScale * (b.head || 0.93));
    for (const s of ['L', 'R']) {
      const sg = s === 'R' ? 1 : -1;
      const A = B['arm' + s].position.set(0, 0.19, sg * b.sh).applyQuaternion(cq).add(B.chest.position);
      const Tg = toRoot(S.t, s === 'L' ? 'l' : 'rh'), pk = s === 'L' ? 'le' : 're';
      // Let the shoulder girdle follow long reaches a little.
      const rd = S.u.copy(Tg).sub(A), over = rd.length() - (UPPER + FORE) * 0.96; if (over > 0) A.addScaledVector(rd.normalize(), Math.min(over, 0.05));
      ik(A, Tg, UPPER, FORE, S.p.set(g(pk, 0), g(pk, 1), g(pk, 2)).applyQuaternion(Qb), -1, B['arm' + s], B['fore' + s], B['hand' + s]);
      B['hand' + s].quaternion.copy(B['fore' + s].quaternion);
      let hq2 = hq, hp2 = hp; if (this.split) hp2 = S.u.copy(hp).add(this.split);
      const H = B['thigh' + s].position.set(0, -0.02, sg * b.hip).applyQuaternion(hq2).add(hp2);
      const fk = s === 'L' ? 'lf' : 'rf', F = toRoot(S.t, fk); if (this.split) F.add(this.split); const kk = s === 'L' ? 'lk' : 'rk';
      ik(H, F, THIGH, SHIN, S.p.set(g(kk, 0), g(kk, 1), g(kk, 2)).applyQuaternion(Qb), 1, B['thigh' + s], B['shin' + s], B['foot' + s]);
      const free = smooth(0.1, 0.3, F.y), Fq = B['foot' + s].quaternion;
      Fq.copy(Qb).multiply(euler(S.q, g(fk, 3), -g(fk, 4), 0));
      if (free > 0) { S.q.setFromAxisAngle(Z, -28 * RAD); S.q2.copy(B['shin' + s].quaternion).multiply(S.q); Fq.slerp(S.q2, free); }
    }
    if (this.split) B.hips.position.add(this.split);
    this.grip(g('g', 0), g('g', 1));
    this.extra?.(this, B);
  }

  place(x, y, face, scale, z = 0, yaw = 0) {
    this.face = face; this.scale = scale;
    this.root.position.set(x, y, z); this.root.scale.set(face * scale, scale, scale); this.root.rotation.y = yaw; this.root.updateMatrixWorld(true);
  }
  cloth(wind) {
    const B = this.bones, M = this.root.matrixWorld, c = this.capsules, r = 0.104 * this.b.leg * this.scale;
    c[0][0].copy(B.thighL.position).applyMatrix4(M); c[0][1].copy(B.shinL.position).applyMatrix4(M); c[1][0].copy(B.thighR.position).applyMatrix4(M); c[1][1].copy(B.shinR.position).applyMatrix4(M);
    c[2][0].copy(c[0][1]); c[2][1].copy(B.footL.position).applyMatrix4(M); c[3][0].copy(c[1][1]); c[3][1].copy(B.footR.position).applyMatrix4(M);
    c[0][2] = c[1][2] = r * 1.15; c[2][2] = c[3][2] = r * 0.68;
    for (const q of this.ribbons) if (q.mesh.visible) q.update(wind);
  }
  world(bone, x = 0, y = 0, z = 0, out = V()) { const b = this.bones[bone]; return out.set(x, y, z).applyQuaternion(b.quaternion).add(b.position).applyMatrix4(this.root.matrixWorld); }
}

const S = { qb: new T.Quaternion(), q: new T.Quaternion(), q2: new T.Quaternion(), piv: V(), off: V(), t: V(), u: V(), p: V() };
const I = { d: V(), e: V(), x: V(), y: V(), z: V(), b: V(), m: new T.Matrix4() };
function orient(q, x, y, z) { I.m.makeBasis(x, y, z); q.setFromRotationMatrix(I.m); }
// Two-bone IK. sign -1: joint bends like an elbow (pole points at the elbow); +1: like a knee.
function ik(A, Tg, la, lb, pole, sign, bu, bl, be) {
  const d = I.d.copy(Tg).sub(A); let L = d.length(); const max = (la + lb) * 0.997, min = Math.abs(la - lb) + 0.06;
  if (L < 1e-4) { d.set(0, -1, 0); L = min; } else d.divideScalar(L); L = clamp(L, min, max);
  const ca = (la * la + L * L - lb * lb) / (2 * la * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const bd = I.b.copy(pole).addScaledVector(d, -pole.dot(d)); if (bd.lengthSq() < 1e-6) bd.set(0, 0, 1).addScaledVector(d, -d.z); bd.normalize();
  const E = I.e.copy(A).addScaledVector(d, ca * la).addScaledVector(bd, sa * la);
  be.position.copy(A).addScaledVector(d, L); bl.position.copy(E);
  // Hinge axis is shared by both bones so the joint never twists.
  const y1 = I.y.copy(A).sub(E).normalize(), f = I.x.copy(bd).multiplyScalar(sign); f.addScaledVector(y1, -f.dot(y1)).normalize();
  const z = I.z.crossVectors(f, y1).normalize(); orient(bu.quaternion, f, y1, z);
  const y2 = I.y.copy(E).sub(be.position).normalize(), x2 = I.x.crossVectors(y2, z).normalize(); orient(bl.quaternion, x2, y2, z);
}
