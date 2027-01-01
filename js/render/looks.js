// Costumes. Each look returns proportions, sculpted materials and the geometry that dresses the rig.
import * as T from '../../vendor/three.bundle.js';
import { bodyTex, canvasTex, headGeo, grainTex, weaveTex, place, shell, lathe, horn, rbox, blob, ring, cyl, merge, lerp, rng, clamp, smooth } from './rig.js';
import { Relief, torsoMuscle, armMuscle, legMuscle, foldRelief, crushRelief, wrapRelief, groove, hammerTex } from './relief.js';

const TY = [0.855, 1.575], AY = [0.865, 1.496], LY = [0.065, 1.01];
const TG = 0.98, AG = 0.34, LG = 0.5; // average girths, in metres
const hex = (c) => new T.Color(c);
const lit = (c, k) => hex(c).multiplyScalar(k);
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

// Paints a colour map, sculpts a matching height field, and returns a material that carries both.
function sculpt(rig, range, girth, paint, relief, mat = {}, { w = 512, h = 512, k = 0.9, ao = 1, seed = 1, grime = 0.25, scale = 1 } = {}) {
  const R = new Relief(range[0], range[1], girth, w, h); relief(R);
  const map = bodyTex(range[0], range[1], (g, fx, fy) => { paint(g, fx, fy, w, h); R.shade(g, ao); }, { w, h, seed, grime });
  const { bare, ...rest } = mat, m = rig.mat({ map, normalMap: R.normalMap(k), roughness: 0.9, ...rest }); if (scale !== 1) m.normalScale.setScalar(scale); if (!bare) m.userData.relief = R; return m;
}
const flat = (c) => (g, fx, fy, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };
// Skin with a little colour variation: flushed joints, pale ridges.
function flesh(g, w, h, c, seed = 1, warm = 'rgba(150,40,20,.16)') {
  g.fillStyle = c; g.fillRect(0, 0, w, h); const r = rng(seed); for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, s = 20 + r() * 80, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, r() > 0.45 ? warm : 'rgba(255,225,190,.1)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); }
}
const cloth = (rig, map, o = {}) => rig.mat({ map, roughness: 0.92, rim: 0.5, bumpMap: weaveTex(), bumpScale: 0.22, ...o });
const leather = (rig, color, o = {}) => rig.mat({ color, roughness: 0.52, metalness: 0.05, bumpMap: grainTex(), bumpScale: 0.5, ...o });
const metal = (rig, color, o = {}) => { const m = rig.mat({ color, metalness: 0.95, roughness: 0.34, normalMap: hammerTex(), ...o }); m.normalScale.setScalar(o.hammer ?? 0.55); return m; };
const glow = (rig, color, k = 3) => rig.mat({ color: 0x050505, emissive: hex(color), emissiveIntensity: k, rim: 0 });

let _sn; // shared normal map for hanging cloth
const stripNormal = () => { if (_sn) return _sn; const R = new Relief(0, 1, 1, 128, 256), q = rng(5); for (let i = 0; i < 11; i++) { const a = (i / 11 - 0.48 + (q() - 0.5) * 0.08) * 360, d = (q() - 0.5) * 70; R.s([[a, 1.05], [a + d * 0.4, 0.5], [a + d, -0.05]], 0.02 + q() * 0.05, 0.004 + q() * 0.012, { taper: 0 }); } R.noise(0.0035, 3, 4); _sn = R.normalMap(1); return _sn; };
// A hanging strip of cloth texture with a trimmed edge and frayed alpha.
function strip(base, trim, { seed = 1, fray = 0.06, mark } = {}) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); const r = rng(seed);
    for (let i = 0; i < 18; i++) { g.strokeStyle = r() > 0.4 ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.07)'; g.lineWidth = 2 + r() * 9; g.beginPath(); const a = r() * w; g.moveTo(a, 0); g.bezierCurveTo(a + 8 * r(), h * 0.3, a - 8 * r(), h * 0.6, a + 10 * (r() - 0.5), h); g.stroke(); }
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(0,0,0,.35)'); q.addColorStop(0.25, 'rgba(0,0,0,0)'); q.addColorStop(0.75, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    if (trim) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 11; g.strokeRect(10, -10, w - 20, h - 8); g.strokeStyle = trim; g.lineWidth = 7; g.strokeRect(9, -10, w - 18, h - 9); g.globalAlpha = 0.5; g.lineWidth = 2; g.strokeRect(18, -10, w - 36, h - 18); g.globalAlpha = 1; }
    mark?.(g, w, h);
    g.globalCompositeOperation = 'destination-out'; for (let x = 0; x < w; x += 5) { const d = r() * h * fray; g.fillRect(x, h - d, 6, d + 2); }
  });
}
const clothStrip = (rig, map, o = {}) => rig.mat({ map, side: T.DoubleSide, alphaTest: 0.5, roughness: 0.92, rim: 0.45, normalMap: stripNormal(), ...o });

// ---------------------------------------------------------------- armour kit
// A domed plate with a rolled rim. Returns [plate, rim].
const lame = (rx, ry, rz, t1 = 84, th = 0.06) => { const s = Math.sin(t1 * Math.PI / 180), c = Math.cos(t1 * Math.PI / 180); return [shell(rx, ry, rz, { t1, seg: 26 }), place(ring(1, th, 360, 40), [0, ry * c, 0], [90, 0, 0], [rx * s, rz * s, rx])]; };
// Stacked shoulder lames following the upper arm.
function pauldron(rig, s, mats, rimMat, { n = 3, r = 0.108, h = 0.082, drop = 0.044, tilt = 20, step = 7, out = 0.014, t1 = 84, shrink = 0.006 } = {}) {
  const k = s === 'R' ? 1 : -1; for (let i = n - 1; i >= 0; i--) { const q = r - i * shrink, [a, b] = lame(q, h, q * 1.04, t1), P = [0, 0.016 - i * drop, k * (out + i * 0.004)], E = [k * (tilt + i * step), 0, 0]; rig.add('arm' + s, place(a, P, E), mats[i % mats.length]); rig.add('arm' + s, place(b, P, E), rimMat); }
}
const cop = (rig, bone, mat, rimMat, { r = 0.062, at = [0.03, 0.005, 0], dir = -90 } = {}) => { const [a, b] = lame(r, r * 0.82, r * 0.98, 80, 0.075); rig.add(bone, place(a, at, [0, 0, dir]), mat); rig.add(bone, place(b, at, [0, 0, dir]), rimMat); rig.add(bone, place(new T.SphereGeometry(r * 0.2, 12, 10), [at[0] + Math.sign(-dir) * r * 0.82, at[1], at[2]]), rimMat); };
// Overlapping plates over the outside of each thigh.
function tassets(rig, mat, trim, { n = 3, y = 0.93, h = 0.085, step = 0.06, off = 0.04, wide = 58, w = 0.007, at = 84 } = {}) {
  for (const s of ['L', 'R']) { const k = s === 'R' ? 1 : -1; for (let i = 0; i < n; i++) { const c = k * at, hw = wide - i * 5, y1 = y - i * step; rig.patch('leg' + s, mat, { y0: y1 - h, y1, a0: c - hw, a1: c + hw, off: off - i * 0.006, soft: 0.004, puff: 0.004, keep: (a, yy) => yy - (y1 - h) - Math.pow(Math.abs(a - c) / hw, 2) * 0.026, trim: { w, mat: trim } }); } }
}
function greaves(rig, mat, trim, { y0 = 0.13, y1 = 0.44, arc = 78, off = 0.012, w = 0.007 } = {}) { for (const s of ['L', 'R']) rig.patch('leg' + s, mat, { y0, y1, a0: -arc, a1: arc, off, puff: 0.006, keep: (a, y) => y1 - 0.02 * Math.abs(a) / arc * 1.6 - y, trim: { w, mat: trim } }); }
const buckle = (x, y, z = 0, k = 1) => merge([place(ring(0.02, 0.0045, 360, 4), [x, y, z], [0, 90, 0], [1.25 * k, 1.05 * k, k]), place(rbox(0.006, 0.006, 0.036, 0.002), [x + 0.002, y, z], [0, 0, 0], k)]);
// Hood: an opening arc swept back to the nape. th is measured from the top of the opening.
function hoodGeo({ w = 0.115, h = 0.165, front = 0.1, back = -0.155, peak = 0.045, open = 128, cy = 0.105, n = 44, m = 26, off = 0 } = {}) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= m; i++) { const v = i / m, r = Math.pow(1 - Math.pow(v, 2.5), 0.5) * (1 + 0.1 * Math.sin(v * Math.PI)); for (let j = 0; j <= n; j++) { const th = (j / n - 0.5) * 2 * open * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), x = lerp(front + peak * Math.pow(Math.max(0, c), 2) - 0.045 * Math.max(0, -c), back, v), sag = 0.02 * Math.sin(v * Math.PI) * Math.max(0, c); pos.push(x, cy + c * (h + off) * r * (c > 0 ? 1 : 1.05) + sag, s * (w + off) * r); uv.push(j / n, 1 - v); if (i < m && j < n) { const q = i * (n + 1) + j; idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const e = []; for (let j = 0; j <= n; j++) e.push(new T.Vector3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2])); return [g, new T.TubeGeometry(new T.CatmullRomCurve3(e), 50, 0.0075, 8)];
}
function hoodMat(rig, c, seed = 1, o = {}) { const R = new Relief(0, 1, 1, 256, 256), q = rng(seed); for (let i = 0; i < 22; i++) { const a = (q() - 0.5) * 340, y = q() * 0.5; R.s([[a, y + 0.55], [a * 0.8, y + 0.25], [a * 0.55, y]], 0.02 + q() * 0.035, 0.009); } R.noise(0.0022, 4, seed); return rig.mat({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); R.shade(g, 0.3); }), normalMap: R.normalMap(0.9), roughness: 0.95, rim: 0.45, ...o }); }
// Cloth trousers and sleeves.
const trouser = (rig, c, { seed = 1, knee = 1, amp = 0.0065, paint, extra, ...o } = {}) => sculpt(rig, LY, LG, (g, fx, fy, w, h) => { flat(c)(g, fx, fy, w, h); paint?.(g, fx, fy, w, h); }, (R) => { foldRelief(R, { y0: 0.5, y1: 1.0, n: 24, amp, r: 0.012, lean: 26, seed }); foldRelief(R, { y0: 0.34, y1: 0.58, n: 14, amp: amp * 0.8, r: 0.01, lean: 34, seed: seed + 1 }); crushRelief(R, { y: 0.49, span: 0.15, n: 7, amp: amp * knee, r: 0.01, seed }); crushRelief(R, { y: 0.9, span: 0.06, n: 3, amp: amp * 0.8, r: 0.009, seed: seed + 4, at: 0, arc: 150 }); R.noise(0.0008, 5, seed); extra?.(R); }, { rim: 0.5, ...o }, { seed, grime: 0.5, ao: 0.5 });
const sleeve = (rig, side, c, { seed = 1, amp = 0.005, paint, extra, ...o } = {}) => sculpt(rig, AY, AG, (g, fx, fy, w, h) => { flat(c)(g, fx, fy, w, h); paint?.(g, fx, fy, w, h); }, (R) => { armMuscle(R, side, 0.35); foldRelief(R, { y0: 1.12, y1: 1.47, n: 15, amp, r: 0.009, lean: 40, seed }); foldRelief(R, { y0: 0.9, y1: 1.15, n: 12, amp: amp * 0.8, r: 0.008, lean: 40, seed: seed + 3 }); crushRelief(R, { y: 1.14, span: 0.12, n: 7, amp, r: 0.008, seed, at: 0, arc: 150 }); R.noise(0.0007, 4, seed); extra?.(R); }, { rim: 0.5, ...o }, { w: 256, seed, grime: 0.45, ao: 0.5 });
const bareArm = (rig, side, c, k, o = {}, paint) => sculpt(rig, AY, AG, (g, fx, fy, w, h) => { flesh(g, w, h, c, 3); paint?.(g, fx, fy, w, h); }, (R) => { armMuscle(R, side, k); R.noise(0.0004, 5, 2); }, { roughness: 0.5, ...o }, { w: 256, seed: 5, grime: 0.18, ao: 1.05 });

// ================================================================ ORRIN
function orrin(alt) {
  const robe = alt ? '#3d4f74' : '#a8660f', robeD = alt ? '#1b2233' : '#35261a', trim = alt ? '#c9d2e4' : '#f0c868', skin = alt ? '#8a5a3c' : '#a56a42', bronze = alt ? 0x9aa4b4 : 0xc08a40, hood = alt ? '#1c2538' : '#3d220b';
  return {
    baggy: 1, cuffY: 0.4, noCuff: true,
    build: { sh: 0.226, chest: 1.14, arm: 1.16, fore: 1.06, leg: 1.12, calf: 1.02, waist: 1.0, depth: 1.08, jaw: 1.1, neck: 1.14, boot: 1.04 },
    mats: (rig) => ({
      torso: sculpt(rig, TY, TG, (g, fx, fy, w, h) => flesh(g, w, h, skin, 4), (R) => torsoMuscle(R, 1.15).noise(0.0004, 5, 3), { roughness: 0.48 }, { seed: 4, grime: 0.15 }),
      armR: bareArm(rig, 1, skin, 1.15), armL: sleeve(rig, -1, robe, { seed: 9, amp: 0.0065 }), hand: rig.mat({ color: skin, roughness: 0.55, bumpMap: grainTex(), bumpScale: 0.35 }),
      leg: trouser(rig, robeD, { seed: 2, amp: 0.008, extra: (R) => wrapRelief(R, { y0: 0.065, y1: 0.43, n: 9, amp: 0.005 }), paint: (g, fx, fy, w, h) => { g.fillStyle = '#9b8360'; g.fillRect(0, fy(0.43), w, h); } }),
      head: rig.mat({ color: 0x140c06, roughness: 0.9 }), boot: leather(rig, 0x3a2312),
    }),
    dress: (rig) => {
      const br = metal(rig, bronze, { roughness: 0.3 }), dark = metal(rig, 0x3a2a18, { roughness: 0.55 }), eye = glow(rig, alt ? 0x9fd0ff : 0xffa030, 6), rope = cloth(rig, null, { color: 0x9a7c4c }), lea = leather(rig, 0x3b2210);
      const edge = cloth(rig, null, { color: hex(trim), roughness: 0.55, metalness: 0.35 });
      // Robe thrown over the left shoulder
      const rb = sculpt(rig, TY, TG, flat(robe), (R) => { const q = rng(7); for (let i = 0; i < 26; i++) { const o = (q() - 0.3) * 0.36; R.s([[-150 + q() * 40, 1.52 - o * 0.5], [-70, 1.42 - o], [0, 1.24 - o], [70, 1.05 - o]], 0.01 + q() * 0.012, 0.008 * (q() > 0.35 ? 1 : -0.9)); R.s([[150 + q() * 40, 1.45 - o * 0.5], [210, 1.36 - o], [110, 1.02 - o]], 0.01 + q() * 0.01, 0.007 * (q() > 0.35 ? 1 : -0.9)); } R.noise(0.0008, 5, 2); }, { bare: true, rim: 0.5 }, { seed: 5, grime: 0.3, ao: 0.45 });
      const line = (a) => 1.265 - 0.25 * Math.sin(a * Math.PI / 180) + 0.03 * Math.cos(a * Math.PI / 180);
      rig.patch('torso', rb, { y0: 0.87, y1: 1.535, off: 0.014, puff: 0.006, keep: (a, y) => (line(a) - y) * 0.75, trim: { w: 0.02, th: 0.004, mat: edge, off: 0.002 } });
      // Hood and death mask
      const [hg, he] = hoodGeo({ front: 0.092, peak: 0.05, w: 0.118 }); rig.add('head', hg, hoodMat(rig, hood, 3)); rig.add('head', he, edge);
      rig.add('chest', place(lathe([[0.088, 0.3], [0.118, 0.268], [0.172, 0.222], [0.2, 0.18], [0.196, 0.176], [0.16, 0.21], [0.1, 0.25]], 44), [-0.02, 0, 0], [0, 0, 5], [0.84, 1, 1.02]), hoodMat(rig, hood, 8)); rig.add('chest', place(ring(0.199, 0.006, 360, 44), [-0.02, 0.178, 0], [90, 5, 0], [0.84, 1.02, 1]), edge);
      rig.add('head', headGeo(1.1, 0, { off: 0.011, k: 1.6, seg: 110, keep: (x, y) => x + 0.012 - Math.max(0, y) * 0.3 }), br);
      for (const s of [-1, 1]) {
        rig.add('head', place(rbox(0.012, 0.0085, 0.032, 0.003), [0.1235, 0.104, s * 0.034], [s * -14, s * 20, 0]), eye);
        rig.add('head', place(rbox(0.016, 0.011, 0.05, 0.004), [0.128, 0.126, s * 0.032], [s * -18, s * 18, 0]), dark);
        for (let i = 0; i < 4; i++) rig.add('head', place(rbox(0.008, 0.05 - i * 0.006, 0.0045, 0.0015), [0.1345 - i * i * 0.0022, 0.026, s * (0.006 + i * 0.0125)], [0, s * (6 + i * 9), -6]), dark);
        for (let i = 0; i < 3; i++) rig.add('head', place(rbox(0.006, 0.004, 0.034, 0.0015), [0.118 - i * 0.004, 0.066 - i * 0.012, s * 0.056], [s * 20, s * 44, 0]), dark);
      }
      rig.add('head', place(rbox(0.012, 0.075, 0.012, 0.004), [0.133, 0.165, 0], [0, 0, 14]), br);
      // Bell halo
      for (const [r, t] of [[0.25, 0.013], [0.222, 0.0055], [0.276, 0.0055]]) rig.add('chest', place(ring(r, t, 360, 52), [-0.2, 0.35, 0], [0, 90, 0]), br);
      for (let i = 0; i < 11; i++) { const a = (-40 + i * 26) * Math.PI / 180; rig.add('chest', place(lathe([[0, 0.03], [0.014, 0.028], [0.019, 0.006], [0.029, -0.014], [0.027, -0.016], [0, -0.01]], 14), [-0.2, 0.35 + Math.sin(a) * 0.305, Math.cos(a) * 0.305], [a * 57.3 - 90, 0, 0], 1.3), br); }
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; rig.add('chest', place(cyl(0.0035, 0.0035, 0.06, 6), [-0.2, 0.35 + Math.sin(a) * 0.249, Math.cos(a) * 0.249], [a * 57.3 - 90, 0, 0]), dark); }
      rig.add('chest', place(cyl(0.013, 0.013, 0.34, 8), [-0.185, 0.16, 0], [0, 0, 6]), dark);
      // Bell gauntlets
      const bell = [[0.054, 0.02], [0.066, 0.0], [0.07, -0.04], [0.073, -0.1], [0.08, -0.16], [0.096, -0.215], [0.126, -0.262], [0.128, -0.274], [0.114, -0.268], [0.086, -0.215], [0.068, -0.15]];
      rig.both('fore', () => lathe(bell, 36), br); rig.both('fore', () => merge([place(ring(0.0725, 0.006), [0, -0.055, 0], [90, 0, 0]), place(ring(0.0735, 0.0035), [0, -0.075, 0], [90, 0, 0]), place(ring(0.08, 0.006), [0, -0.14, 0], [90, 0, 0]), place(ring(0.124, 0.009), [0, -0.264, 0], [90, 0, 0])]), dark);
      rig.both('fore', () => merge(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.283; return place(new T.SphereGeometry(0.0062, 8, 6), [Math.cos(a) * 0.076, -0.107, Math.sin(a) * 0.076]); })), dark);
      // Right pauldron, chest strap, upper arm band
      pauldron(rig, 'R', [br, dark], br, { n: 4, r: 0.108, h: 0.082, drop: 0.038 });
      rig.add('armR', place(ring(0.05, 0.0075), [0.03, 0.098, 0.03], [20, 30, 0]), dark);
      rig.patch('torso', lea, { y0: 1.02, y1: 1.5, off: 0.0175, keep: (a, y) => { const c = a > 90 || a < -90 ? 1.27 - 0.17 * Math.sin((a - 180) * -Math.PI / 180) : 1.25 + 0.22 * Math.sin(a * Math.PI / 180); return 0.018 - Math.abs(y - c) * 0.8; }, trim: { w: 0.004, off: 0.002, mat: dark } });
      rig.patch('armR', lea, { y0: 1.205, y1: 1.245, off: 0.006, trim: { w: 0.005, mat: br } });
      // Belt, bell pendant, beads
      rig.band(0.995, 1.085, 0.022, lea); rig.band(1.005, 1.025, 0.03, rope, { bulge: 0.5 }); rig.band(1.055, 1.075, 0.03, rope, { bulge: 0.5 });
      rig.add('hips', place(lathe([[0, 0.05], [0.02, 0.046], [0.027, 0.01], [0.046, -0.03], [0.042, -0.033], [0, -0.02]], 22), [0.165, 0.015, 0.055], [0, 0, 8], 1.25), br); rig.add('hips', place(ring(0.014, 0.004), [0.155, 0.088, 0.055], [0, 90, 0]), br);
      for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2, c = Math.cos(a), f = Math.max(0, c); rig.add('chest', place(new T.SphereGeometry(i % 5 === 0 ? 0.021 : 0.0155, 12, 10), [0.012 + c * 0.145 + (f > 0 ? f * 0.01 : 0), 0.2 - f * 0.15, Math.sin(a) * 0.17 * (1 - f * 0.15)]), i % 5 === 0 ? br : dark); }
      cop(rig, 'shinL', br, dark, { r: 0.068, at: [0.052, 0.012, 0] }); cop(rig, 'shinR', br, dark, { r: 0.068, at: [0.052, 0.012, 0] }); greaves(rig, br, dark, { y0: 0.14, y1: 0.43, off: 0.014 });
      const tab = clothStrip(rig, strip(robe, trim, { seed: 3, mark: (g, w, h) => { g.strokeStyle = trim; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, h * 0.66, 24, 0, 7); g.moveTo(w / 2, h * 0.54); g.lineTo(w / 2, h * 0.8); g.stroke(); } }));
      rig.ribbon({ mat: tab, at: [0.14, 0.06, 0], dir: [0.15, -1, 0], len: 0.62, n: 9, w0: 0.2, w1: 0.18 });
      rig.ribbon({ mat: tab, at: [-0.14, 0.06, 0], dir: [-0.2, -1, 0], len: 0.68, n: 9, w0: 0.24, w1: 0.24 });
      for (const s of [-1, 1]) rig.ribbon({ mat: clothStrip(rig, strip(robeD, trim, { seed: 14 })), at: [-0.03, 0.06, s * 0.165], dir: [-0.1, -1, s * 0.25], len: 0.5, n: 8, w0: 0.16, w1: 0.2, side: [1, 0, 0.1 * s] });
      const sash = clothStrip(rig, strip(hood, null, { seed: 6, fray: 0.12 }));
      for (const z of [-0.1, 0.06]) rig.ribbon({ mat: sash, at: [-0.15, 0.17, z], bone: 'chest', dir: [-0.6, -1, z], len: 0.8, n: 10, w0: 0.16, w1: 0.13, side: [0, 0, 1], stiff: 0.1 });
    },
  };
}

// ================================================================ SABLE
function sable(alt) {
  const ink = alt ? '#23070d' : '#0e0a1c', sheen = alt ? '#c02c40' : '#6a48e6', pale = '#cdbfcb', eyeC = alt ? 0xff4a4a : 0xa98cff;
  return {
    noCuff: true,
    build: { fem: 1, sh: 0.168, hip: 0.09, chest: 0.87, waist: 0.78, hips: 1.04, arm: 0.86, fore: 0.88, leg: 1.04, calf: 0.97, pointy: 0.9, boot: 0.98, finger: 1.35, neck: 0.92 },
    mats: (rig) => {
      const lac = { physical: 1, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.16, metalness: 0.1, rim: 1.3 };
      const arm = (side) => sculpt(rig, AY, AG, (g, fx, fy, w, h) => { flesh(g, w, h, pale, 6, 'rgba(120,70,130,.14)'); const r = rng(8); g.fillStyle = ink; g.fillRect(0, fy(1.1), w, h); for (let x = 0; x < w; x += 9) { const d = 30 + r() * 110; g.beginPath(); g.ellipse(x, fy(1.1), 5 + r() * 4, d, 0, 0, 7); g.fill(); } }, (R) => armMuscle(R, side, 0.55), { ...lac, clearcoat: 0.35 }, { w: 256, grime: 0.08 });
      return {
        torso: sculpt(rig, TY, TG, (g, fx, fy, w, h) => { flesh(g, w, h, pale, 7, 'rgba(120,70,130,.14)'); g.fillStyle = ink; g.fillRect(0, fy(1.3), w, h); const r = rng(5); for (let i = 0; i < 70; i++) { g.beginPath(); g.ellipse(r() * w, fy(1.3), 2 + r() * 7, 10 + r() * 60, 0, 0, 7); g.fill(); } }, (R) => { torsoMuscle(R, 0.6, 1); R.both([[4, 1.452], [60, 1.475]], 0.009, 0.004); }, { roughness: 0.42 }, { seed: 9, grime: 0.1 }),
        armR: arm(1), armL: arm(-1), hand: rig.mat({ color: ink, ...lac }),
        leg: sculpt(rig, LY, LG, (g, fx, fy, w, h) => { flat(ink)(g, fx, fy, w, h); g.fillStyle = pale; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(fx(s * 92), fy(0.79), 34, 52, 0, 0, 7); g.fill(); } g.strokeStyle = sheen; g.lineWidth = 2; g.globalAlpha = 0.8; for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(fx(s * 75), fy(0.87 - i * 0.04)); g.lineTo(fx(s * 109), fy(0.85 - i * 0.04)); g.moveTo(fx(s * 109), fy(0.87 - i * 0.04)); g.lineTo(fx(s * 75), fy(0.85 - i * 0.04)); g.stroke(); } g.globalAlpha = 1; }, (R) => { legMuscle(R, 0.6); foldRelief(R, { y0: 0.52, y1: 0.98, n: 12, amp: 0.0024, r: 0.007, seed: 5 }); }, lac, { grime: 0.08 }),
        head: rig.mat({ color: pale, roughness: 0.5 }), boot: rig.mat({ color: ink, ...lac }),
      };
    },
    dress: (rig) => {
      const por = rig.mat({ physical: 1, color: 0xf1ebe6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }), blk = rig.mat({ physical: 1, color: lit(ink, 1.5), roughness: 0.22, clearcoat: 1, metalness: 0.3, rim: 1.4 }), eye = glow(rig, eyeC, 6), gold = metal(rig, alt ? 0xd8a070 : 0xa79be0, { roughness: 0.22 });
      const line = rig.mat({ color: hex(sheen), roughness: 0.25, metalness: 0.75, emissive: lit(sheen, 0.25) });
      // Boned corset
      const cor = sculpt(rig, TY, TG, (g, fx, fy, w, h) => { flat(ink)(g, fx, fy, w, h); g.strokeStyle = sheen; g.globalAlpha = 0.5; g.lineWidth = 2; for (let a = -165; a < 180; a += 30) { g.beginPath(); g.moveTo(fx(a * 1.02), fy(1.4)); g.quadraticCurveTo(fx(a * 0.9), fy(1.15), fx(a), fy(0.95)); g.stroke(); } g.globalAlpha = 1; }, (R) => { for (let a = -165; a < 180; a += 30) R.s([[a * 1.02, 1.42], [a * 0.9, 1.15], [a, 0.94]], 0.006, 0.0042, { taper: 0 }); for (let i = 0; i < 8; i++) { const y = 1.27 - i * 0.03; R.s([[-5, y], [5, y - 0.018]], 0.004, 0.004).s([[5, y], [-5, y - 0.018]], 0.004, 0.004); } R.noise(0.0006, 2, 3); }, { physical: 1, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, metalness: 0.25, bare: true }, { grime: 0.05 });
      rig.patch('torso', cor, { y0: 0.975, y1: 1.41, off: 0.011, keep: (a, y) => { const A = Math.abs(a); const top = A < 100 ? 1.318 + 0.062 * Math.exp(-Math.pow((A - 34) / 17, 2)) + 0.03 * smooth(50, 95, A) : 1.348 - 0.05 * smooth(100, 170, A), bot = 0.985 + 0.035 * smooth(0, 90, A) - 0.03 * Math.exp(-(A * A) / 200); return Math.min(top - y, y - bot) * 0.85; }, trim: { w: 0.008, mat: line } });
      // Porcelain face
      rig.add('head', headGeo(1, 1, { off: 0.0085, k: 0.85, seg: 110, keep: (x, y) => x - 0.012 - Math.max(0, y) * 0.28 }), por);
      for (const s of [-1, 1]) { rig.add('head', place(new T.SphereGeometry(0.0185, 16, 12), [0.1135, 0.105, s * 0.034], [s * 16, 0, 0], [0.4, 0.5, 1.1]), blk); rig.add('head', place(new T.SphereGeometry(0.0095, 12, 10), [0.121, 0.105, s * 0.034], [s * 16, 0, 0], [0.4, 0.45, 1.3]), eye); rig.add('head', place(rbox(0.005, 0.004, 0.04, 0.0015), [0.123, 0.128, s * 0.036], [s * -14, s * 18, 0]), blk); }
      rig.add('head', merge([place(rbox(0.005, 0.075, 0.008, 0.002), [0.1225, 0.066, 0.036], [0, -18, 3]), place(rbox(0.005, 0.045, 0.006, 0.002), [0.1245, 0.08, 0.026], [0, -12, 4]), place(rbox(0.006, 0.0055, 0.022, 0.002), [0.1395, 0.033, 0]), place(rbox(0.005, 0.022, 0.007, 0.002), [0.138, 0.024, 0.003])]), blk);
      // Hair, bun and brush pins
      const hg = headGeo(1, 1, { off: 0.016, k: 0, seg: 90, keep: (x, y) => Math.min(0.034 + y * 0.42 - x, y + 0.075) }); rig.add('head', hg, blk);
      for (const s of [-1, 1]) rig.add('head', horn([[0.055, 0.205, s * 0.03], [0.075, 0.13, s * 0.088], [0.055, 0.05, s * 0.092], [0.05, -0.05, s * 0.08]], 0.014, 0.003, 8, 18), blk);
      rig.add('head', place(new T.SphereGeometry(0.066, 20, 16), [-0.085, 0.228, 0], [0, 0, 0], [1, 0.9, 1.1]), blk); rig.add('head', place(ring(0.05, 0.008), [-0.066, 0.2, 0], [0, 50, 90]), line);
      for (const [a, l] of [[-58, 0.28], [-22, 0.35], [22, 0.35], [58, 0.28]]) { const o = [-0.095, 0.225, 0], e = [a, 0, 30]; rig.add('head', place(place(cyl(0.0055, 0.0055, l, 8), [0, l / 2, 0]), o, e), gold); rig.add('head', place(merge([place(new T.ConeGeometry(0.016, 0.07, 12), [0, l + 0.032, 0]), place(cyl(0.01, 0.01, 0.024, 10), [0, l - 0.01, 0])]), o, e), blk); rig.add('head', place(place(ring(0.011, 0.003), [0, l - 0.024, 0], [90, 0, 0]), o, e), line); }
      // High collar with a lit edge
      rig.add('chest', place(lathe([[0.078, 0.0], [0.094, 0.05], [0.13, 0.135], [0.126, 0.137], [0.086, 0.045]], 34, 112, 428), [-0.014, 0.205, 0], [0, 0, 10]), blk); rig.add('chest', place(ring(0.128, 0.0045, 316, 44), [-0.038, 0.339, 0], [90, 10, 22], [1, 1, 1]).rotateY(0), line);
      for (const s of ['L', 'R']) { const k = s === 'R' ? 1 : -1; pauldron(rig, s, [blk], line, { n: 3, r: 0.082, h: 0.07, drop: 0.035, shrink: 0.007 }); rig.add('arm' + s, horn([[0, 0.05, k * 0.04], [-0.02, 0.12, k * 0.1], [-0.08, 0.2, k * 0.11]], 0.026), blk); rig.add('fore' + s, horn([[-0.03, -0.18, 0], [-0.07, -0.08, 0], [-0.14, 0.07, 0]], 0.025), blk); rig.patch('arm' + s, blk, { y0: 0.905, y1: 1.085, a0: 70, a1: 290, off: 0.01, keep: (a, y) => y - 0.905 - 0.00012 * Math.pow(Math.abs(a - 180) / 10, 2) * 2, trim: { w: 0.005, mat: line } }); }
      // Needle fingers
      for (const s of ['L', 'R']) rig.add('hand' + s, merge([-0.032, -0.011, 0.011, 0.031].map((z, i) => place(new T.ConeGeometry(0.0095, 0.1, 8), [0.008, -0.19 - [0, 0.014, 0.012, -0.006][i], z], [180 + (i - 1.5) * 6, 0, 0]))), blk, 'open' + s);
      // Lacquered skirt plates, long boots
      tassets(rig, blk, line, { n: 4, y: 0.95, h: 0.082, step: 0.055, off: 0.034, wide: 54, w: 0.005 });
      for (const s of ['L', 'R']) rig.patch('leg' + s, blk, { y0: 0.07, y1: 0.67, off: 0.007, keep: (a, y) => 0.62 + 0.04 * Math.cos(a * Math.PI / 180) - y, trim: { w: 0.006, mat: line } });
      cop(rig, 'shinL', blk, line, { r: 0.056, at: [0.03, 0.01, 0] }); cop(rig, 'shinR', blk, line, { r: 0.056, at: [0.03, 0.01, 0] });
      rig.band(1.005, 1.045, 0.02, gold); rig.add('hips', place(new T.OctahedronGeometry(0.032), [0.137, 0.075, 0], [0, 0, 0], [0.5, 1.3, 1]), line);
      const inkT = canvasTex(64, 256, (g, w, h) => { g.fillStyle = ink; g.fillRect(0, 0, w, h); const r = rng(4); for (let i = 0; i < 24; i++) { g.strokeStyle = r() > 0.5 ? sheen : '#000'; g.globalAlpha = 0.35; g.lineWidth = 1 + r() * 2; g.beginPath(); const x = r() * w; g.moveTo(x, 0); g.lineTo(x + (r() - 0.5) * 14, h); g.stroke(); } g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; for (let x = 0; x < w; x += 4) { const d = 20 + r() * 110; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 2, h - d); g.lineTo(x + 4, h); g.fill(); } });
      const hair = clothStrip(rig, inkT, { roughness: 0.3, rim: 1.6 });
      for (let i = 0; i < 7; i++) rig.ribbon({ part: 'head', mat: hair, bone: 'head', at: [-0.12, 0.2 - i * 0.012, (i - 3) * 0.022], dir: [-1, -0.4, 0], len: 0.66 + (i % 3) * 0.12, n: 10, w0: 0.06, w1: 0.05, side: [0, 0.3, 1], stiff: 0.08, grav: 0.0026, drag: 0.955 });
      const sk = clothStrip(rig, inkT, { roughness: 0.4, rim: 1.3 });
      rig.ribbon({ mat: sk, at: [0.12, 0.07, 0], dir: [0.1, -1, 0], len: 0.72, n: 10, w0: 0.13, w1: 0.07 }); rig.ribbon({ mat: sk, at: [-0.115, 0.08, 0.06], dir: [-0.4, -1, 0], len: 0.88, n: 11, w0: 0.2, w1: 0.18 }); rig.ribbon({ mat: sk, at: [-0.11, 0.08, -0.07], dir: [-0.4, -1, 0], len: 0.86, n: 11, w0: 0.18, w1: 0.16 });
    },
  };
}

// ================================================================ KHEPRA
function khepra(alt) {
  const skin = '#7a4a2e', lin = alt ? '#4a2040' : '#e0d3b2', tq = alt ? '#e0578a' : '#16a892', gold = alt ? 0xd9dfe8 : 0xe8ab3c, goldS = alt ? '#cfd6e2' : '#dfa63f', red = alt ? '#4b2b8a' : '#a8321f';
  return {
    noCuff: true,
    build: { fem: 0.85, sh: 0.18, hip: 0.092, chest: 0.94, waist: 0.83, hips: 1.05, arm: 0.95, fore: 0.96, leg: 1.07, calf: 1.02, boot: 0.96 },
    mats: (rig) => {
      const arm = (side) => bareArm(rig, side, skin, 0.9, { roughness: 0.42 });
      return {
        torso: sculpt(rig, TY, TG, (g, fx, fy, w, h) => flesh(g, w, h, skin, 12), (R) => torsoMuscle(R, 1, 0.55), { roughness: 0.42 }, { seed: 12, grime: 0.12 }), armR: arm(1), armL: arm(-1), hand: rig.mat({ color: skin, roughness: 0.45, bumpMap: grainTex(), bumpScale: 0.3 }),
        leg: sculpt(rig, LY, LG, (g, fx, fy, w, h) => { flesh(g, w, h, skin, 5); g.fillStyle = lin; g.fillRect(0, fy(0.36), w, h); }, (R) => { legMuscle(R, 0.95); wrapRelief(R, { y0: 0.065, y1: 0.36, n: 9, amp: 0.004 }); }, { roughness: 0.46 }, { grime: 0.15 }),
        head: rig.mat({ color: skin, roughness: 0.45, bumpMap: grainTex(), bumpScale: 0.3 }), boot: leather(rig, 0x8a5f26),
      };
    },
    dress: (rig) => {
      const au = metal(rig, gold, { roughness: 0.22, hammer: 0.4 }), tqm = rig.mat({ physical: 1, color: hex(tq), roughness: 0.2, metalness: 0.55, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.9, rim: 1.3 }), eye = glow(rig, tq, 6), dk = metal(rig, 0x1a2a2c, { roughness: 0.45 });
      // Scale bodice and broad collar
      const scaleAt = (f) => { for (let y = 1.435, k = 0; y > 1.235; y -= 0.0165, k++) for (let a = -180; a < 180; a += 8) f(a + (k % 2) * 4, y, k); };
      const bod = sculpt(rig, TY, TG, (g, fx, fy, w, h) => { flat(goldS)(g, fx, fy, w, h); scaleAt((a, y, k) => { g.fillStyle = k % 3 === 1 ? tq : goldS; g.strokeStyle = 'rgba(40,18,0,.85)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(fx(a), fy(y), 6, 12, 0, 0, Math.PI); g.fill(); g.stroke(); }); }, (R) => scaleAt((a, y) => R.s([[a, y - 0.009]], 0.0085, 0.004, { flat: 1 })), { metalness: 0.8, roughness: 0.32, bare: true }, { grime: 0.1, ao: 1.4 });
      rig.patch('torso', bod, { y0: 1.245, y1: 1.47, off: 0.011, keep: (a, y) => (y - 1.262 - 0.018 * Math.cos(a * Math.PI / 90)) * 0.9, trim: { w: 0.01, mat: au, off: 0.004 } });
      const rows = [[1.575, goldS], [1.548, tq], [1.525, goldS], [1.512, red], [1.487, goldS], [1.474, tq], [1.447, goldS], [1.434, red], [1.408, goldS]];
      const col = sculpt(rig, TY, TG, (g, fx, fy, w, h) => { rows.forEach(([y, c], i) => { g.fillStyle = c; const y2 = rows[i + 1]?.[0] ?? 1.3; g.fillRect(0, fy(y), w, fy(y2) - fy(y)); }); }, (R) => { rows.forEach(([y], i) => { groove(R, [[-180, y], [-90, y], [0, y], [90, y], [180, y]], 0.003, i % 2 ? 0.004 : -0.003); if (i % 2) for (let a = -180; a < 180; a += 7) groove(R, [[a, y - 0.004], [a, (rows[i + 1]?.[0] ?? y) + 0.003]], 0.0035, 0.0035); }); }, { metalness: 0.55, roughness: 0.3, bare: true }, { grime: 0.1, ao: 1.4 });
      rig.patch('torso', col, { y0: 1.395, y1: 1.56, off: 0.021, keep: (a, y) => y - 1.41 + 0.03 * Math.cos(a * Math.PI / 180), trim: { w: 0.008, mat: au, off: 0.005 } });
      for (let i = 0; i < 21; i++) { const a = (i - 10) * 8.2 / 57.3; rig.add('chest', place(new T.SphereGeometry(0.009, 8, 8), [0.01 + Math.cos(a) * 0.148, 0.128 + (1 - Math.cos(a)) * 0.05, Math.sin(a) * 0.19], [0, 0, 0], [0.7, 1.7, 0.9]), i % 2 ? tqm : au); }
      // Scarab half-mask
      rig.add('head', headGeo(1, 0.85, { off: 0.01, k: 1.5, seg: 110, keep: (x, y, z) => Math.min(x - Math.max(0, y) * 0.28, y + 0.045 + Math.max(0, 0.05 - Math.abs(z)) * 0.3) }), au);
      for (const s of [-1, 1]) { rig.add('head', place(new T.SphereGeometry(0.017, 14, 10), [0.1165, 0.105, s * 0.034], [s * 16, 0, 0], [0.35, 0.5, 1.15]), eye); rig.add('head', place(rbox(0.008, 0.0065, 0.054, 0.002), [0.117, 0.1185, s * 0.043], [s * -8, s * 26, 0]), dk); rig.add('head', place(rbox(0.006, 0.006, 0.05, 0.002), [0.105, 0.099, s * 0.064], [s * 6, s * 42, 0]), dk); rig.add('head', place(rbox(0.005, 0.03, 0.005, 0.002), [0.114, 0.078, s * 0.046], [s * -14, 0, 0]), dk); rig.add('head', horn([[0.128, 0.056, s * 0.024], [0.152, 0.026, s * 0.044], [0.15, -0.018, s * 0.018]], 0.0105), au); }
      // Headdress: ribbed nemes, lappets, crown disc and scarab horns
      const nm = new Relief(0, 1, 1, 256, 256); for (let i = 0; i < 22; i++) nm.s([[-178, i / 22], [0, i / 22], [178, i / 22]], 0.014, 0.011, { taper: 0 });
      const nem = rig.mat({ map: canvasTex(64, 256, (g, w, h) => { for (let i = 0; i < 22; i++) { g.fillStyle = i % 2 ? tq : goldS; g.fillRect(0, h * i / 22, w, h / 22 + 1); } }), normalMap: nm.normalMap(1), metalness: 0.5, roughness: 0.34 });
      rig.add('head', headGeo(1.2, 0, { off: 0.022, k: 0, seg: 90, keep: (x, y) => 0.02 + y * 0.44 - x }), nem); rig.add('head', headGeo(1.1, 0, { off: 0.027, k: 0, seg: 110, keep: (x, y) => { const e = x - y * 0.44; return Math.min(e - 0.004, 0.032 - e, y + 0.04); } }), au);
      for (const s of [-1, 1]) { rig.add('head', place(rbox(0.032, 0.27, 0.058, 0.012), [0.002, -0.02, s * 0.11], [s * -7, 0, 0]), tqm); for (let i = 0; i < 8; i++) rig.add('head', place(rbox(0.037, 0.012, 0.063, 0.004), [0.002, 0.09 - i * 0.034, s * (0.101 + i * 0.0038)], [s * -7, 0, 0]), au); rig.add('head', horn([[0.02, 0.2, s * 0.06], [0.0, 0.3, s * 0.165], [0.04, 0.43, s * 0.17], [0.1, 0.51, s * 0.085]], 0.025, 0.004, 12, 24), au); for (let i = 0; i < 3; i++) rig.add('head', place(ring(0.024 - i * 0.002, 0.004), [0.012 - i * 0.005, 0.235 + i * 0.022, s * (0.1 + i * 0.022)], [90 - s * 42, 0, 0]), tqm); }
      rig.add('head', place(new T.SphereGeometry(0.05, 24, 18), [0.045, 0.325, 0], [0, 0, 0], [0.4, 1, 1]), glow(rig, alt ? 0xff6fa5 : 0xffb43c, 1.6)); rig.add('head', place(ring(0.056, 0.008), [0.045, 0.325, 0], [0, 90, 0]), au); rig.add('head', place(cyl(0.014, 0.022, 0.06, 10), [0.035, 0.25, 0]), au); rig.add('head', horn([[0.1, 0.19, 0], [0.135, 0.215, 0], [0.125, 0.255, 0], [0.15, 0.275, 0]], 0.011, 0.006), au);
      // Shoulder wings, bracers, greaves
      for (const s of ['L', 'R']) { pauldron(rig, s, [au, tqm], au, { n: 4, r: 0.092, h: 0.068, drop: 0.032, tilt: 24, step: 9 }); rig.patch('arm' + s, tqm, { y0: 1.205, y1: 1.232, off: 0.006, trim: { w: 0.005, mat: au } }); }
      for (const s of ['L', 'R']) { rig.patch('arm' + s, au, { y0: 0.9, y1: 1.085, off: 0.01, puff: 0.004, trim: { w: 0.007, mat: au, off: 0.005 } }); for (const y of [0.945, 0.985, 1.025]) rig.patch('arm' + s, tqm, { y0: y - 0.007, y1: y + 0.007, off: 0.0175 }); }
      greaves(rig, au, tqm, { y0: 0.11, y1: 0.45, off: 0.011, arc: 95 }); cop(rig, 'shinL', au, tqm, { r: 0.06, at: [0.032, 0.012, 0] }); cop(rig, 'shinR', au, tqm, { r: 0.06, at: [0.032, 0.012, 0] });
      // Pleated linen kilt
      const pleat = (R, n = 30) => { for (let i = 0; i < n; i++) R.s([[i / n * 360 - 180, 1.05], [i / n * 360 - 180, 0.5]], 0.0065, 0.005, { taper: 0 }); };
      const kt = sculpt(rig, TY, TG, flat(lin), (R) => pleat(R, 44), { roughness: 0.85, bare: true }, { grime: 0.15 }), kl = sculpt(rig, LY, LG, flat(lin), (R) => pleat(R, 24), { roughness: 0.85, bare: true }, { grime: 0.15 });
      rig.patch('torso', kt, { y0: 0.86, y1: 1.05, off: 0.014 }); for (const s of ['L', 'R']) rig.patch('leg' + s, kl, { y0: 0.79, y1: 1.0, off: 0.012, trim: { w: 0.01, mat: au } });
      const pl = clothStrip(rig, strip(lin, goldS, { seed: 5, fray: 0.01 })); for (let i = 0; i < 8; i++) { const a = (28 + i * 43.4) / 57.3, c = Math.cos(a), sn = Math.sin(a); rig.ribbon({ mat: pl, at: [c * 0.13, 0.07, sn * 0.172], dir: [c * 0.55, -1, sn * 0.5], len: 0.37, n: 6, w0: 0.13, w1: 0.19, side: [-sn, 0, c], stiff: 0.45 }); }
      // Belt buckle scarab
      rig.band(1.03, 1.09, 0.02, au); rig.band(1.05, 1.07, 0.026, tqm); rig.add('hips', place(new T.SphereGeometry(0.044, 20, 16), [0.142, 0.085, 0], [0, 0, 0], [0.55, 1.15, 0.9]), tqm); rig.add('hips', place(ring(0.046, 0.006), [0.146, 0.085, 0], [0, 90, 0], [0.9, 1.15, 1]), au);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) rig.add('hips', horn([[0.143, 0.1 - i * 0.016, s * 0.03], [0.14, 0.118 - i * 0.022, s * (0.09 - i * 0.008)], [0.11, 0.145 - i * 0.03, s * (0.14 - i * 0.012)]], 0.009), au);
      // Elytra: two wing cases that open while diving
      const el = new Relief(0, 1, 1, 256, 256); for (let i = 0; i < 9; i++) el.s([[-160 + i * 40, 1], [-150 + i * 38, 0.5], [-130 + i * 32, 0]], 0.012, -0.012, { taper: 0 }); const ely = tqm.clone(); ely.onBeforeCompile = tqm.onBeforeCompile; ely.customProgramCacheKey = tqm.customProgramCacheKey; ely.normalMap = el.normalMap(1);
      for (const s of [0, 1]) { const k = s ? 1 : -1; rig.add('x' + s, place(shell(0.056, 0.29, 0.1, { seg: 28 }), [-0.034, -0.18, k * 0.064], [k * 7, 0, -6]), ely, 'torso'); rig.add('x' + s, place(ring(0.285, 0.0075, 180, 30), [-0.055, -0.18, k * 0.02], [0, 90, 90], [1, 0.3, 1]), au, 'torso');
        const wg = new T.PlaneGeometry(0.34, 0.62, 1, 1); rig.add('x' + s, place(wg, [-0.02, -0.27, k * 0.2], [0, 90, k * 0]), rig.wingMat ??= new T.MeshBasicMaterial({ color: hex(tq), transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, map: canvasTex(128, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 2; for (let i = 0; i < 9; i++) { g.globalAlpha = 0.7; g.beginPath(); g.moveTo(w / 2, 4); g.quadraticCurveTo(w * (i / 8), h * 0.5, w * (0.2 + 0.6 * i / 8), h * 0.96); g.stroke(); } g.globalAlpha = 0.25; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.42, h * 0.48, 0, 0, 7); g.fill(); }) }), 'wings'); }
      rig.wing = 0;
      const q = new T.Quaternion(), ax = new T.Vector3(1, 0, 0), az = new T.Vector3(0, 0, 1), q2 = new T.Quaternion();
      rig.extra = (R, B) => { for (const s of [0, 1]) { const k = s ? 1 : -1, b = B['x' + s], o = R.wing || 0; b.position.set(-0.14, 0.2, k * 0.012).applyQuaternion(B.chest.quaternion).add(B.chest.position); q.setFromAxisAngle(ax, -k * o * 1.35); q2.setFromAxisAngle(az, -o * 0.5); b.quaternion.copy(B.chest.quaternion).multiply(q).multiply(q2); } if (R.wingMat) R.wingMat.opacity = 0.8 * (R.wing || 0); };
      const li = clothStrip(rig, strip(lin, goldS, { seed: 8, mark: (g, w, h) => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? red : tq; g.fillRect(26, h * 0.35 + i * 22, w - 52, 9); } } }));
      rig.ribbon({ mat: li, at: [0.135, 0.06, 0], dir: [0.1, -1, 0], len: 0.64, n: 9, w0: 0.13, w1: 0.15 }); rig.ribbon({ mat: clothStrip(rig, strip(lin, goldS, { seed: 2 })), at: [-0.13, 0.06, 0], dir: [-0.2, -1, 0], len: 0.68, n: 9, w0: 0.26, w1: 0.3 });
      for (const s of [-1, 1]) rig.ribbon({ mat: clothStrip(rig, strip(red, goldS, { seed: 11 })), at: [0.02, 0.07, s * 0.165], dir: [0, -1, s * 0.15], len: 0.5, n: 8, w0: 0.08, w1: 0.09, side: [1, 0, 0] });
    },
  };
}

// ================================================================ RUSK
function rusk(alt) {
  const skin = alt ? '#8c8f92' : '#a4603f', iron = alt ? 0x7a6650 : 0x565a62, hot = alt ? 0x46c7ff : 0xff5a14, lea = alt ? '#20303a' : '#40230f';
  return {
    noArms: true, noHands: true, baggy: 1.1, cuffY: 0.36, noCuff: true,
    build: { sh: 0.28, hip: 0.114, chest: 1.36, waist: 1.2, hips: 1.16, depth: 1.22, leg: 1.3, calf: 1.22, boot: 1.3, jaw: 1.25, neck: 1.5, head: 0.98 },
    mats: (rig) => ({
      torso: sculpt(rig, TY, TG * 1.25, (g, fx, fy, w, h) => {
        flesh(g, w, h, skin, 14, 'rgba(160,30,10,.22)'); const r = rng(5); g.strokeStyle = 'rgba(110,22,10,.8)'; for (let i = 0; i < 20; i++) { g.lineWidth = 1 + r() * 4; g.beginPath(); const x = fx(-60 + r() * 120), y = fy(1.3 + (r() - 0.5) * 0.2); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 60); g.stroke(); }
        const q = g.createRadialGradient(fx(0), fy(1.34), 10, fx(0), fy(1.34), 110); q.addColorStop(0, 'rgba(25,5,0,.95)'); q.addColorStop(0.5, 'rgba(90,20,5,.55)'); q.addColorStop(1, 'rgba(90,20,5,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
      }, (R) => { torsoMuscle(R, 1.5); const q = rng(8); for (let i = 0; i < 12; i++) { const a = -100 + q() * 200, y = 1.05 + q() * 0.4; R.s([[a, y], [a + (q() - 0.5) * 40, y + (q() - 0.5) * 0.1]], 0.005, 0.004); } }, { roughness: 0.42 }, { seed: 14, grime: 0.4 }),
      leg: trouser(rig, '#2b2723', { seed: 4, amp: 0.0095, paint: (g, fx, fy, w, h) => { g.fillStyle = lea; g.fillRect(0, fy(0.36), w, h); } }), head: rig.mat({ color: skin, roughness: 0.5 }), boot: leather(rig, 0x241810),
    }),
    dress: (rig) => {
      const fe = metal(rig, iron, { roughness: 0.42, hammer: 1 }), fd = metal(rig, 0x2b2d33, { roughness: 0.5, hammer: 0.9 }), br = metal(rig, 0xb07a3c, { roughness: 0.32 }), fire = glow(rig, hot, 4.5), chrome = metal(rig, 0xc4c9d0, { roughness: 0.16, hammer: 0.15 }), le = leather(rig, hex(lea));
      rig.fire = fire; const rivets = (bone, pts, r = 0.0095, m = br) => rig.add(bone, merge(pts.map((p) => place(new T.SphereGeometry(r, 9, 7), p))), m);
      // Harness and gut plate
      rig.patch('torso', le, { y0: 1.04, y1: 1.52, off: 0.013, keep: (a, y, m) => { const A = Math.abs(a), c = A < 90 ? 34 + (y - 1.05) * 78 : 158 - (y - 1.05) * 90; return 0.023 - Math.abs(A - c) * m; }, trim: { w: 0.005, mat: br, off: 0.002 } });
      rig.patch('torso', fe, { y0: 1.0, y1: 1.235, a0: -74, a1: 74, off: 0.02, puff: 0.01, keep: (a, y) => Math.min(1.225 - 0.05 * Math.pow(Math.abs(a) / 74, 2) - y + 0.0, y - 1.0), trim: { w: 0.011, mat: br } }); rig.patch('torso', fd, { y0: 1.0, y1: 1.21, a0: -3.4, a1: 3.4, off: 0.036 }); for (const y of [1.08, 1.145]) rig.patch('torso', fd, { y0: y - 0.004, y1: y + 0.004, a0: -66, a1: 66, off: 0.0335, soft: 0.002, res: 0.004 });
      // Chest furnace
      rig.add('chest', place(cyl(0.104, 0.118, 0.06, 30), [0.168, 0.098, 0], [0, 0, 84]), fe); rig.add('chest', place(cyl(0.08, 0.08, 0.01, 24), [0.2, 0.1, 0], [0, 0, 84]), fire); rig.add('chest', place(ring(0.09, 0.015, 360, 36), [0.199, 0.101, 0], [0, 90, 6]), br); rig.add('chest', place(ring(0.117, 0.008, 360, 36), [0.146, 0.097, 0], [0, 90, 6]), br);
      for (let i = -2; i <= 2; i++) rig.add('chest', place(rbox(0.014, 0.17 - Math.abs(i) * 0.022, 0.012, 0.004), [0.209, 0.101, i * 0.029], [0, 0, 6]), fd); rig.add('chest', place(rbox(0.014, 0.012, 0.165, 0.004), [0.21, 0.101, 0]), fd);
      rivets('chest', Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.283; return [0.19 - Math.sin(a) * 0.01, 0.1 + Math.sin(a) * 0.109, Math.cos(a) * 0.109]; }));
      // Ox helm
      rig.add('head', place(shell(0.135, 0.155, 0.115, { t0: 0, t1: 118, seg: 30 }), [0.012, 0.096, 0]), fe); rig.add('head', place(cyl(0.118, 0.112, 0.15, 26), [0.018, 0.045, 0], [0, 0, 0], [1.08, 1, 0.98]), fe); rig.add('head', place(ring(0.123, 0.013, 360, 36), [0.018, 0.12, 0], [90, 0, 0], [1.08, 0.98, 1]), br); rig.add('head', place(ring(0.113, 0.011, 360, 36), [0.018, -0.028, 0], [90, 0, 0], [1.1, 1, 1]), br);
      rig.add('head', place(rbox(0.016, 0.02, 0.022, 0.005), [0.14, 0.19, 0], [0, 0, 30]), br); rig.add('head', horn([[0.145, 0.12, 0], [0.115, 0.215, 0], [0.02, 0.258, 0], [-0.08, 0.215, 0], [-0.118, 0.12, 0]], 0.013, 0.01, 8, 24), br);
      rig.add('head', place(rbox(0.085, 0.105, 0.108, 0.022), [0.13, 0.03, 0], [0, 0, -8]), fe); rig.add('head', place(rbox(0.014, 0.012, 0.112, 0.004), [0.17, 0.07, 0]), br);
      for (const s of [-1, 1]) {
        rig.add('head', place(rbox(0.022, 0.016, 0.05, 0.004), [0.143, 0.099, s * 0.047], [s * 14, 0, 0]), fire); rig.add('head', place(rbox(0.03, 0.012, 0.06, 0.004), [0.147, 0.1155, s * 0.048], [s * 16, 0, 0]), fe); rig.add('head', place(cyl(0.014, 0.014, 0.03, 12), [0.172, 0.05, s * 0.028], [0, 0, 78]), fd); for (let i = 0; i < 2; i++) rig.add('head', place(rbox(0.012, 0.01, 0.075, 0.003), [0.173, 0.018 - i * 0.02, 0]), i ? fire : fd);
        rig.add('head', horn([[0.0, 0.15, s * 0.09], [-0.015, 0.165, s * 0.215], [0.07, 0.2, s * 0.285], [0.18, 0.3, s * 0.25]], 0.043, 0.004, 14, 26), chrome); rig.add('head', place(ring(0.043, 0.01), [-0.003, 0.153, s * 0.128], [0, 12 * s, 0]), br); rig.add('head', place(ring(0.039, 0.006), [-0.007, 0.157, s * 0.158], [0, 10 * s, 0]), br);
        rivets('head', [0, 1, 2, 3].map((i) => [0.018 + Math.cos(0.9 + i * 0.5) * 0.133, 0.075, s * Math.sin(0.9 + i * 0.5) * 0.119]), 0.007);
      }
      rig.add('head', place(ring(0.028, 0.006), [0.176, -0.014, 0], [0, 90, 0]), br);
      // Piston arms
      for (const s of ['L', 'R']) { const k = s === 'R' ? 1 : -1; pauldron(rig, s, [fe, fd], br, { n: 3, r: 0.152, h: 0.142, drop: 0.052, tilt: 26, step: 6, out: 0.03, shrink: 0.012, t1: 88 }); rivets('arm' + s, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i / 8 * 6.283; return [Math.cos(a) * 0.13, 0.085 - Math.sin(a) * k * 0.05, k * 0.05 + Math.sin(a) * 0.125]; }), 0.011); rig.add('arm' + s, horn([[0, 0.13, k * 0.07], [-0.01, 0.2, k * 0.12], [0.02, 0.27, k * 0.13]], 0.03, 0.003, 10), chrome); }
      rig.both('arm', (k) => merge([place(new T.SphereGeometry(0.108, 22, 16), [0, 0.004, k * 0.02], [0, 0, 0], [1, 0.95, 1]), place(cyl(0.068, 0.062, 0.2, 22), [0, -0.15, 0])]), fd);
      rig.both('arm', () => merge([place(ring(0.07, 0.012), [0, -0.12, 0], [90, 0, 0]), place(ring(0.067, 0.012), [0, -0.21, 0], [90, 0, 0])]), br); rig.both('arm', () => merge([[0.07, 0.034], [0.07, -0.034], [-0.07, 0.03], [-0.07, -0.03]].map(([x, z]) => place(cyl(0.013, 0.013, 0.22, 10), [x, -0.17, z]))), chrome);
      rig.both('arm', () => place(new T.SphereGeometry(0.078, 20, 16), [0, -0.29, 0]), fd); rig.both('arm', () => place(cyl(0.035, 0.035, 0.17, 16), [0, -0.29, 0], [90, 0, 0]), br);
      rig.both('fore', () => merge([place(cyl(0.076, 0.108, 0.16, 24), [0, -0.1, 0]), place(cyl(0.112, 0.112, 0.07, 24), [0, -0.205, 0])]), fe); rig.both('fore', () => merge([place(ring(0.085, 0.01), [0, -0.05, 0], [90, 0, 0]), place(ring(0.111, 0.012), [0, -0.172, 0], [90, 0, 0]), place(ring(0.113, 0.012), [0, -0.24, 0], [90, 0, 0])]), br);
      rig.both('fore', () => merge([0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i / 8 * 6.283; return place(rbox(0.016, 0.046, 0.014, 0.003), [Math.cos(a) * 0.112, -0.206, Math.sin(a) * 0.112], [0, -a * 57.3, 0]); })), fire);
      rig.both('fore', () => merge([45, 135, 225, 315].map((d) => place(rbox(0.02, 0.1, 0.03, 0.006), [Math.cos(d / 57.3) * 0.098, -0.11, Math.sin(d / 57.3) * 0.098], [0, -d, 9]))), fd);
      rig.both('hand', (k) => merge([place(rbox(0.145, 0.145, 0.165, 0.026), [0.005, -0.08, 0]), ...[-0.06, -0.02, 0.02, 0.06].map((z) => place(rbox(0.062, 0.084, 0.036, 0.011), [0.073, -0.122, z])), place(rbox(0.055, 0.09, 0.04, 0.011), [0.078, -0.05, -k * 0.06], [20, 0, 0])]), fd);
      rig.both('hand', () => merge([-0.06, -0.02, 0.02, 0.06].map((z) => place(rbox(0.05, 0.028, 0.033, 0.008), [0.05, -0.168, z]))), br); rig.both('hand', () => place(rbox(0.02, 0.1, 0.13, 0.008), [-0.075, -0.075, 0]), fe);
      // Exhaust stacks and boiler
      for (const s of [-1, 1]) for (const i of [0, 1]) { rig.add('chest', place(cyl(0.03, 0.034, 0.3 - i * 0.07, 16, true), [-0.18 - i * 0.01, 0.31 - i * 0.03, s * (0.075 + i * 0.07)], [s * 9, 0, 16]), i ? fd : fe); rig.add('chest', place(ring(0.033, 0.0075), [-0.18 - i * 0.01 - 0.04 + i * 0.008, 0.45 - i * 0.065, s * (0.097 + i * 0.076)], [90 + s * 9, 16, 0]), br); rig.add('chest', place(cyl(0.024, 0.024, 0.01, 12), [-0.217 - i * 0.002, 0.436 - i * 0.065, s * (0.095 + i * 0.075)], [s * 9, 0, 16]), fire); }
      rig.add('chest', place(rbox(0.13, 0.32, 0.34, 0.04), [-0.155, 0.08, 0]), fd); rig.add('chest', merge([place(rbox(0.14, 0.024, 0.35, 0.008), [-0.158, 0.17, 0]), place(rbox(0.14, 0.024, 0.35, 0.008), [-0.158, -0.01, 0])]), br); rig.add('chest', place(cyl(0.05, 0.05, 0.02, 20), [-0.225, 0.08, 0], [0, 0, 90]), fire); rig.add('chest', place(ring(0.055, 0.009), [-0.228, 0.08, 0], [0, 90, 0]), br);
      // Belt and apron
      rig.band(0.975, 1.07, 0.034, le); rig.band(0.975, 0.988, 0.041, br); rig.band(1.057, 1.07, 0.041, br); rig.add('hips', place(rbox(0.04, 0.1, 0.13, 0.014), [0.2, 0.072, 0]), br); rig.add('hips', place(ring(0.03, 0.007), [0.222, 0.072, 0], [0, 90, 0]), fd); rig.add('hips', place(new T.SphereGeometry(0.017, 12, 10), [0.221, 0.072, 0]), fire);
      tassets(rig, fe, br, { n: 2, y: 0.95, h: 0.12, step: 0.08, off: 0.038, wide: 64, w: 0.01 });
      const ap = clothStrip(rig, strip(lea, '#7a5230', { seed: 9 }), { roughness: 0.65 });
      rig.ribbon({ mat: ap, at: [0.185, 0.04, 0], dir: [0.1, -1, 0], len: 0.56, n: 8, w0: 0.26, w1: 0.24, stiff: 0.4 }); rig.ribbon({ mat: ap, at: [-0.18, 0.04, 0], dir: [-0.1, -1, 0], len: 0.5, n: 8, w0: 0.34, w1: 0.32, stiff: 0.4 });
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) rig.add('hips', place(ring(0.02, 0.0055, 360, 10), [0.17 - i * 0.036, 0.015 - Math.sin(i / 8 * Math.PI) * 0.07, s * (0.165 + Math.sin(i / 8 * 3.14) * 0.07)], [i % 2 ? 90 : 0, 60 * s, 30]), chrome);
      greaves(rig, fe, br, { y0: 0.12, y1: 0.45, off: 0.018, arc: 92, w: 0.01 }); cop(rig, 'shinL', fe, br, { r: 0.088, at: [0.06, 0.015, 0] }); cop(rig, 'shinR', fe, br, { r: 0.088, at: [0.06, 0.015, 0] }); rig.both('foot', () => place(shell(0.085, 0.062, 0.069, { t1: 92 }), [0.165, -0.098, 0]), fe);
    },
  };
}

// ================================================================ ILSE
function ilse(alt) {
  const suit = alt ? '#12303a' : '#3a1630', tint = alt ? 0x2fa6d8 : 0xd4366e, pale = '#e8d3cf', trim = alt ? '#9be8ff' : '#ffb4cc';
  return {
    noCuff: true,
    build: { fem: 1, sh: 0.17, hip: 0.09, chest: 0.88, waist: 0.77, hips: 1.05, arm: 0.88, fore: 0.9, leg: 1.05, calf: 0.97, pointy: 0.7, boot: 0.96 },
    mats: (rig) => {
      const sat = { physical: 1, roughness: 0.44, clearcoat: 0.4, clearcoatRoughness: 0.25, rim: 1.2 };
      const quilt = (R, y0, y1, n, st = 0.045) => { for (let y = y0; y < y1; y += st) for (let i = 0; i < n; i++) { const a = (i / n) * 360 - 180, d = 180 / n; groove(R, [[a, y], [a + d, y + st / 2]], 0.0042, -0.0036); groove(R, [[a + d, y + st / 2], [a, y + st]], 0.0042, -0.0036); groove(R, [[a + 2 * d, y], [a + d, y + st / 2]], 0.0042, -0.0036); groove(R, [[a + d, y + st / 2], [a + 2 * d, y + st]], 0.0042, -0.0036); } };
      const arm = (side) => sculpt(rig, AY, AG, (g, fx, fy, w, h) => { flat(suit)(g, fx, fy, w, h); g.fillStyle = pale; g.fillRect(0, fy(1.35), w, fy(1.2) - fy(1.35)); g.fillStyle = trim; g.fillRect(0, fy(1.35), w, 6); g.fillRect(0, fy(1.2), w, 6); }, (R) => { armMuscle(R, side, 0.55); quilt(R, 0.9, 1.15, 7, 0.036); }, sat, { w: 256, grime: 0.08 });
      return {
        torso: sculpt(rig, TY, TG, (g, fx, fy, w, h) => { flat(suit)(g, fx, fy, w, h); g.fillStyle = pale; poly(g, [[fx(-30), 0], [fx(30), 0], [fx(18), fy(1.475)], [fx(0), fy(1.4)], [fx(-18), fy(1.475)]]); g.fill(); g.strokeStyle = trim; g.lineWidth = 3; g.stroke(); }, (R) => { torsoMuscle(R, 0.5, 1); quilt(R, 0.87, 1.3, 16); }, sat, { seed: 21, grime: 0.1, ao: 1.3 }),
        armR: arm(1), armL: arm(-1), hand: rig.mat({ color: hex(suit), ...sat }), leg: sculpt(rig, LY, LG, (g, fx, fy, w, h) => { flat(suit)(g, fx, fy, w, h); g.fillStyle = trim; g.globalAlpha = 0.8; for (const s of [-1, 1]) { poly(g, [[fx(s * 84), 0], [fx(s * 92), 0], [fx(s * 88), h], [fx(s * 86), h]]); g.fill(); } g.globalAlpha = 1; }, (R) => { legMuscle(R, 0.6); quilt(R, 0.56, 0.95, 9); }, sat, { grime: 0.1, ao: 1.3 }), head: rig.mat({ color: pale, roughness: 0.5 }), boot: rig.mat({ color: hex(suit), ...sat }),
      };
    },
    dress: (rig) => {
      const gl = rig.mat({ physical: 1, color: tint, roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.66, flatShading: true, emissive: lit(tint, 0.12), iridescence: 0.8, iridescenceIOR: 1.6, rim: 2.2, side: T.DoubleSide, depthWrite: true }); gl.userData.shadow = true;
      const mir = rig.mat({ color: 0xf3eef2, roughness: 0.05, metalness: 1, flatShading: true, rim: 1.2 }), sil = metal(rig, 0xe4d7dd, { roughness: 0.16, hammer: 0.2 }), eye = glow(rig, alt ? 0x9fe8ff : 0xff9fc2, 2.6);
      const shard = (l, w, t = 0.35) => { const g = new T.ConeGeometry(w, l, 5, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) < 0.001) { p.setX(i, p.getX(i) * 1.35); p.setZ(i, p.getZ(i) * 1.35); } g.scale(1, 1, t); g.translate(0, l / 2, 0); return g; };
      // Glass cuirass: coarse facets cut from the torso
      rig.patch('torso', gl, { y0: 1.08, y1: 1.45, off: 0.02, res: 0.04, soft: 0.02, keep: (a, y) => { const A = Math.abs(a); return Math.min(1.44 - 0.06 * smooth(40, 0, A) - y, y - 1.09 - 0.06 * smooth(10, 90, A)) + 0.01; }, trim: { w: 0.009, mat: sil, inset: 0.008, off: 0.002 } });
      rig.patch('torso', sil, { y0: 1.1, y1: 1.38, a0: -2.2, a1: 2.2, off: 0.03 });
      // Mirror mask: faceted
      const mk = new T.IcosahedronGeometry(1, 1); mk.scale(0.114, 0.14, 0.092); const p = mk.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) < -0.01) p.setX(i, -0.01); mk.computeVertexNormals(); rig.add('head', place(mk, [0.03, 0.094, 0]), mir);
      rig.add('head', merge([place(rbox(0.006, 0.008, 0.066, 0.002), [0.136, 0.112, 0.026], [14, -12, 0]), place(rbox(0.006, 0.006, 0.05, 0.002), [0.138, 0.082, -0.014], [-22, 8, 0]), place(rbox(0.005, 0.05, 0.005, 0.002), [0.134, 0.05, 0.022], [18, 0, 8])]), eye);
      // Crystal crest
      const r = rng(6); for (let i = 0; i < 19; i++) { const u = i / 18, row = (i % 3) - 1; rig.add('head', place(shard(0.16 + r() * 0.17, 0.026 + r() * 0.014), [0.06 - u * 0.17, 0.2 - u * u * 0.17, row * 0.047], [row * 28 + (r() - 0.5) * 12, r() * 40, 14 + u * 96]), gl); }
      rig.add('head', headGeo(1, 1, { off: 0.013, k: 0, seg: 90, keep: (x, y) => 0.03 + y * 0.42 - x }), rig.M.boot); rig.add('head', headGeo(1, 1, { off: 0.019, k: 0, seg: 110, keep: (x, y) => { const e = x - y * 0.42; return Math.min(e - 0.014, 0.038 - e, y + 0.05); } }), sil);
      rig.add('chest', place(lathe([[0.066, 0.0], [0.082, 0.045], [0.104, 0.085], [0.1, 0.087], [0.076, 0.045]], 9, 120, 420), [-0.012, 0.215, 0], [0, 0, 8]), gl);
      // Shoulders, forearm blades
      for (const s of ['L', 'R']) { const k = s === 'R' ? 1 : -1; pauldron(rig, s, [sil], sil, { n: 2, r: 0.078, h: 0.062, drop: 0.036 }); for (let i = 0; i < 6; i++) rig.add('arm' + s, place(shard(0.18 - i * 0.014, 0.045, 0.34), [-0.03 + (i % 2) * 0.055, 0.042 - i * 0.022, k * 0.04], [k * (40 + i * 15), 0, (i % 2 ? -16 : 20)]), gl); for (let i = 0; i < 4; i++) rig.add('fore' + s, place(shard(0.24 - i * 0.03, 0.032, 0.28), [-0.034, -0.18 + i * 0.045, k * 0.012], [0, 0, 28 + i * 8]), gl); rig.add('fore' + s, place(shard(0.32, 0.03, 0.24), [0.03, -0.12, k * 0.038], [180 - k * 4, 0, 0]), gl); rig.patch('arm' + s, sil, { y0: 0.9, y1: 1.07, a0: 60, a1: 300, off: 0.009, keep: (a, y) => 1.07 - 0.03 * Math.abs(a - 180) / 120 - y, trim: { w: 0.005, mat: eye, off: 0.0005, inset: 0.008 } }); }
      tassets(rig, gl, sil, { n: 3, y: 0.95, h: 0.11, step: 0.072, off: 0.032, wide: 50, w: 0.0045 });
      rig.band(1.01, 1.06, 0.014, sil); rig.add('hips', place(new T.OctahedronGeometry(0.036), [0.13, 0.085, 0], [0, 0, 0], [0.5, 1.4, 1]), gl);
      // Skirt of hanging shards
      for (let i = 0; i < 7; i++) { const a = (62 + i * 39.5) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a); rig.ribbon({ mat: gl, at: [c * 0.14, 0.07, sn * 0.17], dir: [c * 0.5, -1, sn * 0.35], len: 0.46 + (i === 3 ? 0.26 : (i % 2) * 0.1), n: 4, side: [-sn, 0, c], stiff: 0.5, drag: 0.9, prof: (u) => (u < 0.3 ? 0.05 + u * 0.24 : 0.122 * (1 - (u - 0.3) / 0.7) + 0.002) }); }
      // Silver boots with glass shins
      for (const s of ['L', 'R']) rig.patch('leg' + s, sil, { y0: 0.07, y1: 0.47, a0: -100, a1: 100, off: 0.008, keep: (a, y) => 0.47 - 0.05 * Math.pow(Math.abs(a) / 100, 2) - y }); cop(rig, 'shinL', sil, eye, { r: 0.054, at: [0.03, 0.012, 0] }); cop(rig, 'shinR', sil, eye, { r: 0.054, at: [0.03, 0.012, 0] });
      rig.both('shin', () => merge([0, 1, 2].map((i) => place(shard(0.22 - i * 0.03, 0.036, 0.34), [0.052, -0.2 + i * 0.075, 0], [0, 0, -12 - i * 7]))), gl);
    },
  };
}

// ================================================================ MAREK
function marek(alt) {
  const coat = alt ? '#4a2c3c' : '#34402f', coatD = alt ? '#2b1722' : '#1e2720', lin = alt ? '#70333a' : '#55623f', sack = '#a68f64', ghost = alt ? 0xff5060 : 0xa6ff3c;
  return {
    baggy: 1, cuffY: 0.36, noCuff: true,
    build: { sh: 0.218, chest: 1.1, waist: 1.02, arm: 1.14, fore: 1.12, leg: 1.1, calf: 1.16, boot: 1.16, hand: 1.2, neck: 1.1 },
    mats: (rig) => {
      const arm = (s) => sleeve(rig, s, coat, { seed: 33 + s, amp: 0.0068, extra: (R) => wrapRelief(R, { y0: 0.865, y1: 1.02, n: 6, amp: 0.004 }), paint: (g, fx, fy, w, h) => { g.fillStyle = '#93866a'; g.fillRect(0, fy(1.02), w, h); } });
      return {
        torso: sculpt(rig, TY, TG, (g, fx, fy, w, h) => { flat(lin)(g, fx, fy, w, h); g.fillStyle = '#d0b878'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(fx(0), fy(1.4 - i * 0.07), 5, 0, 7); g.fill(); } }, (R) => { torsoMuscle(R, 0.3); foldRelief(R, { y0: 1.02, y1: 1.5, n: 24, amp: 0.005, seed: 31 }); groove(R, [[5, 1.56], [5, 0.9]], 0.004, -0.005); for (let i = 0; i < 6; i++) R.s([[0, 1.4 - i * 0.07]], 0.008, 0.005, { flat: 1 }); R.noise(0.0008, 5, 3); }, { rim: 0.5 }, { seed: 32, grime: 0.5, ao: 0.6 }),
        armR: arm(1), armL: arm(-1), hand: leather(rig, 0x5c4428), leg: trouser(rig, '#26271f', { seed: 34, amp: 0.008, paint: (g, fx, fy, w, h) => { g.fillStyle = '#5a4c34'; for (const a of [-70, 40, 120]) { g.fillRect(fx(a), fy(0.64), 42, 48); g.strokeStyle = '#c8b27a'; g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeRect(fx(a) + 3, fy(0.64) + 3, 36, 42); } } }),
        head: sculpt(rig, [0, 1], 1, flat(sack), (R) => { const q = rng(35); for (let i = 0; i < 30; i++) { const a = (q() - 0.5) * 360, y = q(); R.s([[a, y], [a + (q() - 0.5) * 60, y - 0.25]], 0.03, 0.01 * (q() > 0.4 ? 1 : -1)); } R.noise(0.0025, 4, 7); }, { bare: true, rim: 0.5 }, { w: 256, h: 256, grime: 0.5, ao: 0.5 }), boot: leather(rig, 0x2a1d10),
      };
    },
    dress: (rig) => {
      const felt = hoodMat(rig, alt ? '#2f1c26' : '#20281f', 5, { side: T.DoubleSide }), band = cloth(rig, null, { color: hex(lin) }), eye = glow(rig, ghost, 7), stitch = cloth(rig, null, { color: 0x1b140a }), fe = metal(rig, 0x666b64, { roughness: 0.42, hammer: 0.9 }), br = metal(rig, 0x9c7a3c, { roughness: 0.4 }), le = leather(rig, 0x3c2713), ld = leather(rig, 0x1f150b);
      // Open coat with lapels over a waistcoat
      const ct = sculpt(rig, TY, TG, flat(coat), (R) => { foldRelief(R, { y0: 0.86, y1: 1.5, n: 30, amp: 0.007, r: 0.013, lean: 22, seed: 31 }); R.s([[180, 1.5], [180, 0.9]], 0.004, -0.004).noise(0.0008, 5, 2); }, { bare: true, rim: 0.5 }, { seed: 32, grime: 0.55, ao: 0.5 }), cs = hoodMat(rig, coat, 9);
      const open = (y) => 24 - 9 * smooth(1.45, 1.15, y) + 24 * smooth(1.05, 0.87, y); rig.patch('torso', ct, { y0: 0.87, y1: 1.53, off: 0.016, puff: 0.006, keep: (a, y, m) => (Math.abs(a) - open(y)) * m, trim: { w: 0.006, mat: le, off: 0.002 } });
      rig.patch('torso', hoodMat(rig, coatD, 12), { y0: 1.16, y1: 1.52, off: 0.027, keep: (a, y, m) => { const A = Math.abs(a), o = open(y), w = y > 1.42 ? 26 : 26 * smooth(1.17, 1.42, y); return Math.min((A - o) * m, (o + w - A) * m, y > 1.405 && y < 1.418 ? -(A - o - 12) * m : 1); }, trim: { w: 0.004, mat: le, off: 0.0015 } });
      // Bandolier of grave lanterns
      rig.patch('torso', le, { y0: 1.0, y1: 1.52, off: 0.031, keep: (a, y) => { const c = Math.abs(a) > 90 ? 1.27 - 0.17 * Math.sin((a - 180) * Math.PI / 180) * -1 : 1.25 - 0.2 * Math.sin(a * Math.PI / 180); return 0.022 - Math.abs(y - c) * 0.8; }, trim: { w: 0.004, off: 0.002, mat: br } });
      for (let i = 0; i < 4; i++) { const a = (-38 + i * 27) / 57.3, y = 0.01 - 0.2 * Math.sin(a), P = [0.012 + Math.cos(a) * 0.168, y, Math.sin(a) * 0.2], E = [0, -a * 57.3, 0]; rig.add('chest', place(cyl(0.0125, 0.0125, 0.05, 12), P, E), glow(rig, ghost, 2.4)); rig.add('chest', place(merge([place(cyl(0.015, 0.015, 0.012, 12), [0, 0.029, 0]), place(cyl(0.015, 0.015, 0.009, 12), [0, -0.027, 0])]), P, E), br); }
      // Wide hat with a battered brim
      const brim = lathe([[0.095, 0.02], [0.13, 0.008], [0.2, -0.002], [0.275, 0.012], [0.277, 0.005], [0.2, -0.011], [0.12, -0.002]], 60), bp = brim.attributes.position; const wob = Array.from({ length: 61 }, (_, i) => { const q = i / 60 * 6.2832; return Math.sin(q * 3 + 1) * 0.018 + Math.sin(q * 7) * 0.009; });
      for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), q = Math.hypot(x, z), a = Math.round(((Math.atan2(z, x) / 6.2832) + 1) * 60) % 60; bp.setY(i, bp.getY(i) + wob[a] * clamp((q - 0.1) / 0.16, 0, 1) - Math.max(0, x) * 0.17); } brim.computeVertexNormals();
      rig.add('head', place(brim, [0.0, 0.158, 0], [0, 0, 4]), felt); rig.add('head', place(lathe([[0.108, 0], [0.106, 0.05], [0.098, 0.11], [0.094, 0.145], [0.07, 0.15], [0.035, 0.13], [0, 0.124]], 32), [-0.002, 0.155, 0], [0, 0, 8], [1.1, 1, 0.92]), felt); rig.add('head', place(cyl(0.108, 0.1115, 0.034, 30, true), [-0.003, 0.177, 0], [0, 0, 8], [1.1, 1, 0.93]), band); rig.add('head', place(buckle(0.118, 0.19, 0.03, 0.9)), br);
      for (let i = 0; i < 3; i++) rig.add('head', horn([[-0.03 - i * 0.012, 0.18, 0.1], [-0.07 - i * 0.03, 0.27 - i * 0.02, 0.135], [-0.15 - i * 0.02, 0.31 - i * 0.04, 0.125]], 0.009, 0.001, 6), i % 2 ? band : stitch);
      // Sack mask, stitched mouth
      rig.add('head', place(lathe([[0.1, 0], [0.095, -0.04], [0.088, -0.09], [0.115, -0.13], [0.11, -0.132], [0.08, -0.09]], 30), [0.006, 0.055, 0], [0, 0, 0], [1, 1, 0.86]), rig.M.head);
      for (const s of [-1, 1]) { rig.add('head', place(new T.SphereGeometry(0.021, 14, 12), [0.113, 0.102, s * 0.037], [s * 12, 0, 0], [0.5, 0.95, 1.05]), stitch); rig.add('head', place(new T.SphereGeometry(0.0115, 12, 10), [0.122, 0.102, s * 0.037], [0, 0, 0], [0.5, 1, 1]), eye); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.78; rig.add('head', place(rbox(0.004, 0.014, 0.003, 0.001), [0.1185, 0.102 + Math.sin(a) * 0.024, s * 0.037 + Math.cos(a) * 0.023], [90 - a * 57.3, 0, 0]), stitch); } }
      rig.add('head', place(rbox(0.006, 0.006, 0.075, 0.002), [0.119, 0.036, 0]), stitch); for (let i = -3; i <= 3; i++) rig.add('head', place(rbox(0.006, 0.028, 0.005, 0.002), [0.12 - Math.abs(i) * 0.003, 0.036, i * 0.0118], [i * 6, 0, 0]), stitch); rig.add('head', place(rbox(0.005, 0.09, 0.004, 0.0015), [0.112, 0.15, -0.018], [14, 0, 20]), stitch);
      for (let i = 0; i < 3; i++) rig.add('neck', place(ring(0.078 + (i % 2) * 0.004, 0.011, 360, 26), [0, 0.008 + i * 0.016, 0], [90 + (i - 1) * 7, 0, 0]), cloth(rig, null, { color: 0x86703f }));
      // Turned-up collar, layered capelet
      rig.add('chest', place(lathe([[0.1, 0.0], [0.124, 0.07], [0.156, 0.14], [0.152, 0.142], [0.114, 0.065]], 34, 118, 422), [-0.018, 0.205, 0], [0, 0, 8], [1, 1, 1.05]), cs);
      const cape = (r, d, m, seed) => { const g = lathe([[0.085, 0.25], [0.15, 0.218], [0.225 * r, 0.15], [0.27 * r, 0.05 - d], [0.265 * r, 0.048 - d], [0.215 * r, 0.145], [0.14, 0.208]], 60, 62, 478), c = g.attributes.position, q = rng(seed), w = Array.from({ length: 64 }, () => q()); for (let i = 0; i < c.count; i++) { const y = c.getY(i), a = Math.atan2(c.getZ(i), c.getX(i)), u = clamp((0.16 - y) / 0.12, 0, 1), f = 1 + 0.05 * u * Math.sin(a * 9 + seed); c.setXYZ(i, c.getX(i) * f, y - u * w[Math.round((a + 3.2) * 9.5) % 64] * 0.05, c.getZ(i) * f); } g.computeVertexNormals(); rig.add('chest', place(g, [-0.006, 0.005, 0], [0, 0, 2], [0.76, 1, 1.08]), m); };
      cape(1.04, 0.05, hoodMat(rig, coatD, 21), 3); cape(0.9, -0.02, cs, 8); rig.add('chest', place(buckle(0.13, 0.19, 0, 1.1)), br);
      // Chain round the right forearm, hook in hand
      for (let i = 0; i < 38; i++) { const a = i * 0.62, rr = 0.066 - i * 0.00036, g = ring(0.0175, 0.0055, 360, 10); g.scale(1.35, 0.85, 1); g.rotateX(i % 2 ? 1.57 : 0.15); g.rotateY(Math.PI / 2 - a); g.translate(Math.cos(a) * rr, -0.035 - i * 0.0054, Math.sin(a) * rr); rig.add('foreR', g, fe); }
      rig.add('handR', horn([[0.03, -0.08, -0.03], [0.035, -0.085, 0.07], [0.045, -0.15, 0.135], [0.05, -0.245, 0.11], [0.05, -0.265, 0.03], [0.05, -0.2, -0.005]], 0.0145, 0.002, 10, 26), fe, 'hook');
      rig.patch('armL', le, { y0: 0.9, y1: 1.09, off: 0.011, trim: { w: 0.006, mat: ld } }); for (const y of [0.94, 1.0, 1.06]) { rig.patch('armL', ld, { y0: y - 0.008, y1: y + 0.008, off: 0.016 }); rig.add('foreL', place(buckle(0.06, y - 1.14, 0, 0.62)), br); }
      for (const s of ['L', 'R']) rig.patch('arm' + s, le, { y0: 1.19, y1: 1.215, off: 0.01 });
      // Hip lantern
      const L = [0.13, -0.13, 0.22]; rig.add('hips', place(cyl(0.034, 0.034, 0.08, 14), L), glow(rig, ghost, 5)); rig.add('hips', merge([place(cyl(0.05, 0.05, 0.014, 14), [L[0], L[1] - 0.047, L[2]]), place(cyl(0.022, 0.05, 0.034, 14), [L[0], L[1] + 0.058, L[2]]), place(ring(0.022, 0.0045), [L[0], L[1] + 0.09, L[2]]), ...[0, 1, 2, 3, 4, 5].map((i) => place(cyl(0.004, 0.004, 0.096, 6), [L[0] + Math.cos(i * 1.047) * 0.043, L[1], L[2] + Math.sin(i * 1.047) * 0.043]))]), br); rig.add('hips', place(cyl(0.005, 0.005, 0.14, 6), [0.13, 0.0, 0.2], [-14, 0, 0]), fe);
      rig.band(0.985, 1.045, 0.03, le); rig.band(0.985, 0.991, 0.034, ld); rig.band(1.039, 1.045, 0.034, ld); rig.add('hips', place(buckle(0.166, 0.065, 0, 1.9)), br); rig.add('hips', place(rbox(0.06, 0.09, 0.08, 0.014), [0.06, 0.02, 0.2], [0, 20, 0]), le); rig.add('hips', place(rbox(0.064, 0.035, 0.084, 0.012), [0.06, 0.05, 0.201], [0, 20, 0]), ld);
      // Strapped boots
      for (const s of ['L', 'R']) { rig.patch('leg' + s, le, { y0: 0.07, y1: 0.43, off: 0.011, keep: (a, y) => 0.4 + 0.025 * Math.cos(a * Math.PI / 180) - y, trim: { w: 0.012, mat: ld, off: 0.004 } }); for (const y of [0.16, 0.24, 0.32]) { rig.patch('leg' + s, ld, { y0: y - 0.01, y1: y + 0.01, off: 0.0165 }); rig.add('shin' + s, place(buckle(0.045 + (y - 0.16) * 0.09, y - 0.485, (s === 'R' ? 1 : -1) * 0.045, 0.7).rotateY(0), [0, 0, 0]), br); } }
      cop(rig, 'shinL', le, br, { r: 0.066, at: [0.054, 0.014, 0] }); cop(rig, 'shinR', le, br, { r: 0.066, at: [0.054, 0.014, 0] });
      // Coat tails
      const tail = clothStrip(rig, strip(coat, '#2a1a0c', { seed: 36, fray: 0.14 }));
      for (const [a, l, w] of [[68, 0.72, 0.18], [112, 0.8, 0.2], [158, 0.86, 0.21], [202, 0.86, 0.21], [248, 0.8, 0.2], [292, 0.72, 0.18]]) { const c = Math.cos(a / 57.3), s = Math.sin(a / 57.3); rig.ribbon({ mat: tail, at: [c * 0.14, 0.08, s * 0.18], dir: [c * 0.35, -1, s * 0.3], len: l, n: 9, w0: w, w1: w * 1.3, side: [-s, 0, c], stiff: 0.18 }); }
    },
  };
}

export const LOOKS = { orrin, sable, khepra, rusk, ilse, marek };
