// Height-field sculpting. Muscles, folds and engraving are drawn as soft strokes into a height buffer measured in
// metres, which then yields a tangent-space normal map and a cavity (ambient occlusion) pass for the colour map.
import * as T from '../../vendor/three.bundle.js';
import { rng, lerp } from './rig.js';

// Stroke profiles, tabulated over squared distance, plus scratch buffers shared by every stroke.
const SOFT = Float32Array.from({ length: 4002 }, (_, i) => Math.exp(-(i + 0.5) / 800)), FLAT = Float32Array.from({ length: 4002 }, (_, i) => Math.min(1, 1.35 * Math.exp((-(i + 0.5) / 800) * 1.2)));
let SCR = null, HIT = null;

export class Relief {
  // Covers 360 degrees by y0..y1 metres; girth is the average circumference, used to scale slopes correctly.
  constructor(y0, y1, girth, w = 512, h = 512) { this.y0 = y0; this.y1 = y1; this.w = w; this.h = h; this.H = new Float32Array(w * h); this.mx = girth / w; this.my = (y1 - y0) / h; }
  // Stamps a gaussian stroke. pts are [angle, y]; r is the radius in metres; amp the height in metres.
  s(pts, r, amp, { taper = 1, flat = 0 } = {}) {
    const { w, h, H, mx, my } = this, rx = Math.ceil((r * 2.3) / mx), ry = Math.ceil((r * 2.3) / my), P = pts.map(([a, y]) => [w * (0.5 + a / 360), h * (1 - (y - this.y0) / (this.y1 - this.y0))]);
    const path = []; let L = 0;
    if (P.length === 1) path.push([...P[0], 1]); else {
      for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(2, Math.ceil(Math.hypot((c[0] - b[0]) * mx, (c[1] - b[1]) * my) / (r * 0.5))); for (let k = 0; k < n; k++) { const t = k / n, q = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); path.push([q(0), q(1), 1]); } }
      path.push([...P.at(-1), 1]); L = path.length; if (taper) path.forEach((q, i) => { q[2] = Math.min(1, Math.sin(Math.PI * (i + 0.5) / L) * 1.6); });
    }
    // Max-blend inside one stroke so overlapping stamps do not pile up, then add the stroke to the field.
    const n = w * h; if (!SCR || SCR.length < n) { SCR = new Float32Array(n); HIT = new Int32Array(n); } let hits = 0; const lut = flat ? FLAT : SOFT, ix = mx / r, iy = my / r;
    for (const [cx, cy, k] of path) {
      const x0 = Math.round(cx) - rx, x1 = x0 + 2 * rx, y0 = Math.max(0, Math.round(cy) - ry), y1 = Math.min(h - 1, Math.round(cy) + ry);
      for (let y = y0; y <= y1; y++) {
        const dy = (y - cy) * iy, dy2 = dy * dy, row = y * w; if (dy2 > 5) continue;
        for (let x = x0; x <= x1; x++) { const dx = (x - cx) * ix, d2 = dx * dx + dy2; if (d2 > 5) continue; const v = k * lut[(d2 * 800) | 0]; if (v <= 0) continue; let q = x; while (q < 0) q += w; while (q >= w) q -= w; q += row; const o = SCR[q]; if (o === 0) HIT[hits++] = q; if (v > o) SCR[q] = v; }
      }
    }
    for (let i = 0; i < hits; i++) { const q = HIT[i]; H[q] += SCR[q] * amp; SCR[q] = 0; } return this;
  }
  both(pts, r, amp, o) { this.s(pts, r, amp, o); return this.s(pts.map(([a, y]) => [-a, y]), r, amp, o); }
  noise(amp, scale = 1, seed = 1) { const r = rng(seed), n = 64, g = new Float32Array(n * n).map(() => r() - 0.5), { w, h, H } = this; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w * n * scale, v = y / h * n * scale, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (p, t) => g[((t % n) + n) % n * n + ((p % n) + n) % n]; H[y * w + x] += amp * (lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b)); } return this; }
  fn(f) { const { w, h, H } = this; for (let y = 0; y < h; y++) { const yy = this.y1 - (y / h) * (this.y1 - this.y0); for (let x = 0; x < w; x++) H[y * w + x] += f((x / w - 0.5) * 360, yy); } return this; }
  at(a, y) { const { w, h, H } = this, x = ((a / 360 + 0.5) % 1 + 1) % 1 * w, v = Math.min(h - 1.001, Math.max(0, h * (1 - (y - this.y0) / (this.y1 - this.y0)))), i = Math.floor(x), j = Math.floor(v), p = x - i, q = v - j, i0 = i % w, i1 = (i + 1) % w; return lerp(lerp(H[j * w + i0], H[j * w + i1], p), lerp(H[(j + 1) * w + i0], H[(j + 1) * w + i1], p), q); }
  normalMap(k = 1) {
    const { w, h, H, mx, my } = this, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), D = im.data;
    for (let y = 0; y < h; y++) { const yu = Math.max(0, y - 1) * w, yd = Math.min(h - 1, y + 1) * w; for (let x = 0; x < w; x++) { const xl = (x + w - 1) % w, xr = (x + 1) % w; let nx = -(H[y * w + xr] - H[y * w + xl]) / (2 * mx) * k, ny = (H[yd + x] - H[yu + x]) / (2 * my) * k; const l = 1 / Math.sqrt(nx * nx + ny * ny + 1), i = (y * w + x) * 4; D[i] = (nx * l * 0.5 + 0.5) * 255; D[i + 1] = (ny * l * 0.5 + 0.5) * 255; D[i + 2] = (l * 0.5 + 0.5) * 255; D[i + 3] = 255; } }
    g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.anisotropy = 4; t.wrapS = T.RepeatWrapping; return t;
  }
  // Darkens hollows and lifts ridges in a colour canvas of the same aspect.
  shade(g, k = 1, rad = 9) {
    const { w, h, H } = this, A = new Float32Array(w * h), B = new Float32Array(w * h), n = 2 * rad + 1;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -rad; x <= rad; x++) s += H[y * w + ((x % w) + w) % w]; for (let x = 0; x < w; x++) { A[y * w + x] = s / n; s += H[y * w + (x + rad + 1) % w] - H[y * w + ((x - rad) % w + w) % w]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -rad; y <= rad; y++) s += A[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { B[y * w + x] = s / n; s += A[Math.min(h - 1, y + rad + 1) * w + x] - A[Math.max(0, y - rad) * w + x]; } }
    const im = g.getImageData(0, 0, w, h), D = im.data; for (let i = 0; i < w * h; i++) { const d = (H[i] - B[i]) * 260 * k, m = d < 0 ? Math.max(0.28, 1 + d * 1.5) : Math.min(1.42, 1 + d * 0.8); D[i * 4] = Math.min(255, D[i * 4] * m); D[i * 4 + 1] = Math.min(255, D[i * 4 + 1] * m); D[i * 4 + 2] = Math.min(255, D[i * 4 + 2] * m); }
    g.putImageData(im, 0, 0);
  }
}

export function armMuscle(R, side, k = 1, sh = 1.43) {
  const y = (v) => sh + v, o = (a) => a * side; // side +1: right arm, so + angles face outward
  R.s([[o(80), y(0.01)], [o(70), y(-0.06)], [o(66), y(-0.125)]], 0.022, 0.007 * k).s([[o(20), y(-0.02)], [o(40), y(-0.09)], [o(64), y(-0.145)]], 0.0075, -0.0075 * k).s([[o(150), y(-0.02)], [o(118), y(-0.09)], [o(74), y(-0.145)]], 0.0075, -0.0075 * k);
  R.s([[0, y(-0.13)], [4, y(-0.2)]], 0.027, 0.0095 * k).s([[o(46), y(-0.13)], [o(48), y(-0.25)]], 0.007, -0.0065 * k).s([[o(-52), y(-0.1)], [o(-46), y(-0.25)]], 0.007, -0.0055 * k).s([[0, y(-0.255)], [o(10), y(-0.285)]], 0.008, -0.005 * k);
  R.s([[o(132), y(-0.1)], [o(128), y(-0.19)]], 0.022, 0.0082 * k).s([[o(-150), y(-0.1)], [o(-155), y(-0.2)]], 0.022, 0.0072 * k).s([[178, y(-0.14)], [180, y(-0.27)]], 0.009, -0.0068 * k).s([[180, y(-0.285)]], 0.014, 0.006 * k);
  R.s([[o(50), y(-0.25)], [o(34), y(-0.34)], [o(10), y(-0.43)]], 0.018, 0.0074 * k).s([[o(70), y(-0.29)], [o(58), y(-0.38)], [o(44), y(-0.5)]], 0.0055, -0.0054 * k).s([[o(120), y(-0.3)], [o(108), y(-0.4)], [o(92), y(-0.5)]], 0.0055, -0.0046 * k).s([[o(-40), y(-0.3)], [o(-30), y(-0.4)], [o(-14), y(-0.5)]], 0.006, -0.0046 * k).s([[o(95), y(-0.31)], [o(86), y(-0.42)]], 0.013, 0.005 * k).s([[o(-70), y(-0.31)], [o(-50), y(-0.43)]], 0.016, 0.0055 * k);
  for (const [a, b] of [[8, 30], [-14, -2], [24, 50]]) R.s([[o(a), y(-0.15)], [o(a + 12), y(-0.24)], [o(b), y(-0.36)], [o(b - 14), y(-0.46)]], 0.0026, 0.0017 * k);
  return R;
}

// ---------------------------------------------------------------- cloth
// Long tension folds between two heights, each a ridge with a hollow beside it.
export function foldRelief(R, { y0, y1, n = 26, amp = 0.006, r = 0.011, lean = 20, seed = 1, a0 = -180, a1 = 180 }) {
  const q = rng(seed); for (let i = 0; i < n; i++) { const a = lerp(a0, a1, (i + q() * 0.8) / n), l = (0.35 + q() * 0.65) * (y1 - y0), s = lerp(y0, y1 - l, q()), d = (q() - 0.5) * lean * 2, k = amp * (0.5 + q() * 0.7), w = r * (0.6 + q() * 0.8); R.s([[a, s + l], [a + d * 0.3, s + l * 0.6], [a + d, s]], w, k).s([[a + 7, s + l * 0.95], [a + 7 + d * 0.35, s + l * 0.55], [a + 7 + d, s + l * 0.05]], w * 0.7, -k * 0.9); } return R;
}
// Crescent compression folds, as at the back of a knee or the crook of an elbow.
export function crushRelief(R, { y, span = 0.12, n = 7, amp = 0.007, r = 0.009, seed = 1, at = 180, arc = 110 }) { const q = rng(seed); for (let i = 0; i < n; i++) { const c = y + (i / (n - 1) - 0.5) * span, k = amp * (0.6 + q() * 0.6), b = (q() - 0.5) * 0.03, w = arc * (0.4 + q() * 0.6); R.s([[at - w / 2, c + b], [at, c - 0.012 - q() * 0.014], [at + w / 2, c - b]], r * (0.7 + q() * 0.6), k).s([[at - w / 2, c + b - r * 1.5], [at, c - 0.026 - r], [at + w / 2, c - b - r * 1.5]], r * 0.6, -k * 0.8); } return R; }
export function wrapRelief(R, { y0, y1, n, amp = 0.004, tilt = 0.02 }) { const s = (y1 - y0) / n; return R.fn((a, y) => { if (y < y0 || y > y1) return 0; const u = ((y - y0 + tilt * Math.sin(a * Math.PI / 180 + Math.floor((y - y0) / s) * 2.1)) / s) % 1, v = u < 0 ? u + 1 : u; return amp * (v < 0.82 ? 0.35 + 0.65 * (v / 0.82) : (1 - v) / 0.18 * 0.9 - 0.2); }); }
export function groove(R, pts, r = 0.004, amp = -0.003) { return R.s(pts, r, amp, { taper: 0 }); }

// Hammered, engraved metal shared by armour pieces.
let _hammer;
export function hammerTex() {
  if (_hammer) return _hammer; const R = new Relief(0, 1, 1, 256, 256), q = rng(17);
  for (let i = 0; i < 210; i++) R.s([[(q() - 0.5) * 360, q()]], 0.02 + q() * 0.025, -0.0022 * q()); for (let i = 0; i < 46; i++) { const a = (q() - 0.5) * 360, y = q(), d = (q() - 0.5) * 70, e = (q() - 0.5) * 0.2; R.s([[a, y], [a + d, y + e]], 0.0035, -0.0016); }
  _hammer = R.normalMap(1.6); _hammer.wrapT = T.RepeatWrapping; _hammer.repeat.set(2, 2); return _hammer;
}
