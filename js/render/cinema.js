// Scripted scenes: x-ray supers and finishers. Timing comes from the simulation clock; everything here is visual.
import * as T from '../../vendor/three.bundle.js';
import { mix, at, lerp, clamp, smooth, rng, POSE_SIZE, charMat, merge, place, cyl } from './rig.js';
import { P, IDLE, from, strikePose, breathe } from './poses.js';
import { V, rr } from './fx.js';
import { ROSTER } from '../roster.js';
import { SUPER_BEATS } from '../sim.js';

const sin = Math.sin, eIO = (t) => t * t * (3 - 2 * t), eIn = (t) => t * t * t, eOut = (t) => 1 - (1 - t) ** 2;
const KNEEL = from(IDLE, { h: [0, 0.5, 0], hr: [10, 4, 0], c: [12, 14, 0], n: [4, 44, 0], l: [0.1, 0.56, -0.26], rh: [0.04, 0.54, 0.28], lf: [-0.36, 0.1, -0.13, 0, -60], rf: [-0.4, 0.1, 0.13, 0, -60], lk: [1, -0.3, 0], rk: [1, -0.3, 0], g: [1, 1] });
const PRONE = from(IDLE, { o: [0.1, -0.8, 0], r: [0, 90, 0], h: [0, 0.95, 0], hr: [0, 0, 0], c: [-6, 0, 0], n: [50, 0, 0], l: [0.06, 1.66, -0.26], rh: [0.08, 1.12, 0.4], lf: [0.04, 0.1, -0.13], rf: [0.02, 0.16, 0.2], g: [1, 1] });
const LIMP = from(IDLE, { h: [0, 0.87, 0], hr: [14, 2, 0], c: [16, 4, 0], n: [6, 6, 0], l: [0.1, 0.84, -0.27], rh: [0.04, 0.84, 0.3], lf: [0.12, 0.085, -0.14, 8], rf: [-0.14, 0.085, 0.14, 40], g: [1, 1] });
const CLUTCH = from(LIMP, { c: [10, -8, 0], n: [6, -10, 0], l: [0.24, 1.5, -0.2], rh: [0.22, 1.5, 0.2], le: [0.2, -0.8, -0.8], re: [0.2, -0.8, 0.8] });
const FLAIL = from(LIMP, { c: [0, -16, 0], n: [0, -30, 0], l: [0.1, 1.75, -0.42], rh: [0.06, 1.8, 0.4], le: [0, -0.5, -1], re: [0, -0.5, 1], h: [0, 0.82, 0] });
const CHOKE = from(LIMP, { c: [14, -12, 0], n: [6, -28, 0], l: [0.18, 1.5, -0.08], rh: [0.18, 1.5, 0.1], h: [0.06, 0.84, 0] });
const COLLAPSE = from(KNEEL, { c: [0, 60, 20], n: [0, 70, 0], h: [0, 0.3, 0] });

// Keyframed pose track: [[frame, pose, easing?], ...]
function track(out, t, keys) { let i = 0; while (i < keys.length - 1 && t >= keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1]; if (!b) { out.set(a[1]); return out; } const u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return mix(out, a[1], b[1], (b[2] || eIO)(u)); }

const BEATS = {
  ribs: { atk: P.A.hp, vic: P.HIT_L, parts: ['b:ribs'], bone: 'chest', at: [0.06, 0.06, 0], cam: [-0.5, 1.45, 1.75], look: [0.02, 1.2], col: 0xff3a1c },
  jaw: { atk: P.A.upper, vic: from(P.HIT_A, { h: [-0.06, 0.95, 0], c: [20, -34, 0], n: [10, -62, 0], lf: [0.2, 0.16, -0.12], rf: [-0.3, 0.12, 0.14] }), parts: ['b:skull'], bone: 'head', at: [0.08, 0.02, 0], cam: [-0.35, 1.5, 1.35], look: [0.02, 1.66], col: 0xff3a1c },
  skull: { atk: P.A.ohp, vic: from(P.HIT_L, { h: [-0.14, 0.72, 0], c: [20, 50, 0], n: [6, 70, 0] }), parts: ['b:skull'], bone: 'head', at: [0.03, 0.2, 0], cam: [0.5, 1.75, 1.45], look: [0.14, 1.42], col: 0xff3a1c },
  knee: { atk: P.A.dlk, vic: from(P.HIT_L, { h: [-0.1, 0.6, 0], c: [30, 34, 10], n: [20, -10, 0], lf: [0.34, 0.085, -0.3, 40], lk: [0.2, 0.1, -1] }), parts: ['b:shinL', 'b:thighL'], bone: 'shinL', at: [0, 0, 0], cam: [-0.6, 0.65, 1.55], look: [0.08, 0.55], col: 0xff3a1c },
  spine: { atk: P.A.hk, vic: from(P.HIT_B, { h: [-0.1, 0.84, 0], hr: [10, 20, 0], c: [0, -46, 0], n: [0, -60, 0], l: [-0.1, 1.5, -0.4], rh: [-0.16, 1.46, 0.42] }), parts: ['b:spine'], bone: 'spine', at: [-0.05, 0.05, 0], cam: [0.75, 1.3, 1.65], look: [-0.06, 1.22], col: 0xff3a1c },
};

export class Cinema {
  constructor(view) { this.v = view; this.last = -1; this.key = ''; this.tmp = new Float32Array(POSE_SIZE); this.xr = false; }
  reset() { this.key = ''; this.last = -1; this.data = null; this.xray(null); }
  // True when fn's frame has just been crossed.
  on(f) { return this.last < f && this.t >= f; }
  every(a, b, n) { return this.t >= a && this.t < b && this.t !== this.last && (this.t - a) % n === 0; }
  sync(key, t) { if (this.key !== key) { this.key = key; this.last = -1; this.data = {}; } this.t = t; }

  xray(vic, parts, col) {
    const v = this.v; if (!vic) { if (this.xr) { const r = this.xr.rig; r.skin(null); r.showBones(false); r.tintBones(null, r.boneMat); v.stage.g.visible = true; v.scene.background = null; v.grade.xray = 0; this.xr = false; } return; }
    const r = vic.rig; r.xmat ??= charMat(r, { color: 0x0a1a2c, transparent: true, opacity: 0.32, blending: T.AdditiveBlending, depthWrite: false, rim: 5, side: T.FrontSide });
    r.xbone ??= new T.MeshStandardMaterial({ color: 0xcfe6f2, emissive: 0x2e5a74, emissiveIntensity: 0.9, roughness: 0.5 }); r.xhot ??= new T.MeshStandardMaterial({ color: 0xff5a30, emissive: col, emissiveIntensity: 3.2 });
    if (!this.xr) { r.skin(r.xmat); r.showBones(true); r.tintBones(null, r.xbone); v.stage.g.visible = false; v.scene.background = new T.Color(0x03070d); v.grade.xray = 1; this.xr = vic; }
    for (const p of parts || []) r.tintBones(p, r.xhot);
  }

  // ---------------------------------------------------------------- super
  super(s) {
    const c = s.cine, v = this.v, A = v.f[c.a], W = v.f[1 - c.a], fa = s.p[c.a], look = ROSTER[fa.c]; this.sync('super' + s.round + c.a + (this.sid ??= 0), c.t);
    const t = c.t; let n = 0; while (n < 2 && t > SUPER_BEATS[n] + 24) n++; const b = SUPER_BEATS[n], q = BEATS[look.super.beats[n]], prev = n ? BEATS[look.super.beats[n - 1]].vic : LIMP, st = n ? SUPER_BEATS[n - 1] + 24 : 0;
    const m = { s: 1, a: 1, r: 1 };
    const u = clamp((t - st) / (b - 7 - st), 0, 1);
    if (t < b - 7) mix(A.cur, n ? BEATS[look.super.beats[n - 1]].atk.h : P.A.super.h, q.atk.w, eIO(u)); else if (t < b) mix(A.cur, q.atk.w, q.atk.h, eIn((t - b + 7) / 7)); else if (t < b + 26 || n < 2) mix(A.cur, q.atk.h, q.atk.f || q.atk.h, eOut(clamp((t - b) / 20, 0, 1))); else mix(A.cur, q.atk.f || q.atk.h, IDLE, eIO(clamp((t - b - 26) / 18, 0, 1)));
    if (t < b) { mix(W.cur, prev, LIMP, eIO(u)); W.cur[at('r', 1)] += sin(t * 0.2) * 2; } else mix(W.cur, LIMP, q.vic, eOut(clamp((t - b) / 7, 0, 1)));
    const X = s.p[1 - c.a].x, f = fa.face, near = t >= b - 12 && t < b + 24;
    if (this.on(0) || this.on(b - 12)) this.side = 1;
    if (near) v.cam.cut([X + f * q.cam[0], q.cam[1] + (t - b) * 0.0015, q.cam[2] - (t - b) * 0.006], [X + f * q.look[0], q.look[1], 0], 42); else v.cam.ease([X - f * 1.5, 1.5, 3.3], [X - f * 0.45, 1.15, 0], 38, 0.12);
    const on = t >= b - 3 && t < b + 23; if (on) this.xray(W, t >= b ? q.parts : [], q.col); else this.xray(null);
    for (let i = 0; i < 3; i++) if (this.on(SUPER_BEATS[i])) { const z = BEATS[look.super.beats[i]]; W.rig.solve(W.cur); const p = W.rig.world(z.bone, ...z.at); v.fx.shake = 0.06; for (let k = 0; k < 14; k++) v.fx.gib(p.x, p.y, 0.05, { geo: v.fx.boneBit, mat: W.rig.xbone, s: rr(0.006, 0.014), v: 0.045, up: 0.05, dir: f * 0.4, trail: false, life: 60 }); v.fx.sparks(p.x, p.y, 0.1, 0xff6a3a, 26, 0.1); v.fx.glow(p.x, p.y, 0.12, 0xff5a30, 0.5, 10); v.fx.bloodBurst(p.x, p.y, 0.1, f, 26, 0.07, 0.03); v.fx.ring(p.x, p.y, 0.1, 0x9fdcff, 0.05, 0.9, 18); v.audio?.bone(i); }
    this.last = t;
  }

  // ---------------------------------------------------------------- finishers
  finisher(s) {
    const v = this.v, A = v.f[s.winner], W = v.f[s.loser], a = s.p[s.winner], b = s.p[s.loser]; this.sync('fin' + s.round, s.pt);
    const id = ROSTER[a.c].id, f = a.face, mid = (a.x + b.x) / 2;
    const c = { s, t: s.pt, A, W, f, ax: a.x, vx: b.x, mid, fx: v.fx, d: this.data, au: v.audio,
      cam: (p, l, fov = 38, k = 0) => (k ? v.cam.ease([mid + f * p[0], p[1], p[2]], [mid + f * l[0], l[1], l[2] || 0], fov, k) : v.cam.cut([mid + f * p[0], p[1], p[2]], [mid + f * l[0], l[1], l[2] || 0], fov)) };
    A.off.set(0, 0, 0); W.off.set(0, 0, 0);
    FIN[id].call(this, c); this.last = s.pt;
  }

  gore(c, p, n = 60, big = 10, dir = 0) { const { fx } = c; fx.bloodBurst(p.x, p.y, p.z, 1, n * 0.5, 0.08, 0.06); fx.bloodBurst(p.x, p.y, p.z, -1, n * 0.5, 0.08, 0.06); if (fx.blood) for (let i = 0; i < big; i++) fx.gib(p.x, p.y, p.z, { dir, v: 0.06, up: 0.1 }); else fx.dust(p.x, p.y, p.z, 24, 0xd8d0c0, 1.4); fx.shake = 0.09; }
  bodyDrop(c, t0) { if (this.on(t0)) { c.fx.dust(c.vx, 0.05, 0.1, 10); c.fx.shake = 0.03; c.au?.thud(); for (let i = 0; i < 4; i++) c.fx.splat(c.vx + rr(-0.4, 0.5) * c.f, rr(-0.25, 0.3), rr(0.4, 0.8)); } }
}

const FIN = {
  // Claps his bell gauntlets on the skull and lets it ring.
  orrin(c) {
    const { t, A, W, fx, f } = c, wide = from(IDLE, { h: [0.08, 0.9, 0], c: [4, -14, 0], l: [0.3, 1.66, -0.62], rh: [0.3, 1.66, 0.64], le: [-0.4, -0.5, -1], re: [-0.4, -0.5, 1] }), clap = from(IDLE, { h: [0.3, 0.84, 0], c: [4, 14, 0], n: [0, 4, 0], l: [0.8, 1.62, -0.17], rh: [0.8, 1.62, 0.17], lf: [0.5, 0.085, -0.14, 6], le: [-0.2, -0.3, -1], re: [-0.2, -0.3, 1] });
    track(A.cur, t, [[0, IDLE], [34, wide], [56, wide], [62, clap, eIn], [132, clap], [150, wide], [190, IDLE], [225, P.WIN.orrin]]);
    track(W.cur, t, [[0, P.DIZZY], [54, LIMP], [62, LIMP], [68, CLUTCH], [131, CLUTCH], [134, LIMP], [176, LIMP], [204, KNEEL, eIn], [236, KNEEL], [256, PRONE, eIn]]);
    if (t >= 62 && t < 132) { const k = 0.3 + (t - 62) / 70; for (const q of ['l', 'rh']) A.cur[at(q, 2)] += sin(t * 2.3) * 0.012 * k; W.cur[at('n', 2)] += sin(t * 2.9) * 7 * k; W.cur[at('r', 2)] += sin(t * 1.7) * 2.5 * k; W.flash.setRGB(0.5 * k * k, 0.24 * k * k, 0.05 * k * k); }
    if (t > 134 && t < 180) W.cur[at('r', 2)] += sin(t * 0.14) * 4;
    A.off.x = f * 0.2 * (smooth(30, 56, t) - smooth(140, 165, t));
    const hp = W.rig.world('head', 0.02, 0.1, 0);
    if (this.on(62)) { c.au?.gong(1); fx.ring(hp.x, hp.y, 0.1, 0xffb347, 0.1, 2.2, 26); fx.shake = 0.07; fx.light(hp.x, hp.y, 1, 0xffa040, 30); fx.bloodBurst(hp.x, hp.y, 0.1, f, 14, 0.04); }
    if (this.every(74, 130, 12)) { c.au?.gong(0.6 + (t - 74) / 90); fx.ring(hp.x, hp.y, 0.1, 0xffb347, 0.15, 1.2 + (t - 74) / 50, 20, false, 1.5); fx.shake = 0.02 + (t - 62) / 1800; fx.bloodBurst(hp.x, hp.y - 0.05, 0.1, f, 8, 0.03, 0.01); }
    if (this.on(132)) { this.gore(c, hp, 130, 16); fx.ring(hp.x, hp.y, 0.1, 0xff4a2a, 0.1, 2.4, 22); W.rig.show('head', false); W.rig.headScale = 0.001; W.flash.setRGB(0, 0, 0); for (let i = 0; i < 9; i++) fx.gib(hp.x, hp.y, 0.05, { geo: fx.boneBit, mat: fx.bone, s: rr(0.012, 0.022), v: 0.07, up: 0.12 }); fx.fountain(() => { const p = W.rig.world('neck', 0, 0.06, 0); return { x: p.x, y: p.y, z: p.z }; }, 110, 1); c.au?.splat(1); }
    this.bodyDrop(c, 254);
    if (t < 56) c.cam([-0.1, 1.5, 4.2 - t * 0.012], [0, 1.2], 38, 0.08); else if (t < 132) c.cam([0.16, 1.72, 2.05 - (t - 56) * 0.007], [0.26, 1.6], 36); else if (t < 200) c.cam([0.9, 0.85, 3.5], [0.24, 1.35], 42); else c.cam([-0.2, 1.3, 4.4], [0.1, 0.95], 38, 0.05);
  },

  // Opens a pool of ink and lets it keep everything but the bones.
  sable(c) {
    const { t, A, W, fx, f } = c, lift = from(IDLE, { c: [30, -12, 0], rh: [0.44, 1.92, 0.24], re: [0.6, -0.6, 0.5], l: [0.1, 1.0, -0.34], g: [1, 1], n: [10, -14, 0] });
    track(A.cur, t, [[0, IDLE], [28, P.TOUCH.w], [40, P.TOUCH.h, eIn], [190, P.TOUCH.h], [212, lift, eIn], [250, lift], [290, P.WIN.sable]]);
    track(W.cur, t, [[0, P.DIZZY], [46, LIMP], [64, FLAIL], [120, FLAIL], [150, CHOKE], [196, CHOKE], [197, FLAIL], [232, FLAIL], [246, P.DOWN, eIn]]);
    if (t > 50 && t < 190) { W.cur[at('l', 0)] += sin(t * 0.5) * 0.14; W.cur[at('rh', 1)] += sin(t * 0.43 + 1) * 0.12; W.cur[at('n', 0)] += sin(t * 0.3) * 20; }
    if (this.on(40)) { fx.puddle(c.vx, 0, 1.35, 250, 34); c.au?.splash(); }
    const sink = -2.15 * smooth(58, 180, t) + 0.1 * sin(t * 0.32) * (t > 60 && t < 170 ? 1 : 0);
    if (t < 196) W.off.y = sink; else { const u = clamp((t - 196) / 50, 0, 1); W.off.y = -2.15 * (1 - eOut(clamp(u * 3, 0, 1))) + Math.max(0, 3.6 * u * (1 - u) * 1.15); if (u < 1) W.cur[at('r', 1)] -= sin(u * Math.PI) * 40; if (u >= 1) W.off.y = 0; }
    if (this.every(58, 186, 5)) { fx.inkBurst(c.vx + rr(-0.35, 0.35), 0.06, 4, 0.05); if (t % 15 === 3) c.au?.splash(0.4); }
    if (this.on(194)) { W.rig.show('*', false); W.rig.showBones(true); }
    if (this.on(198)) { fx.inkBurst(c.vx, 0.3, 70, 0.14); fx.bloodBurst(c.vx, 0.5, 0.1, 1, 50, 0.07, 0.13); fx.bloodBurst(c.vx, 0.5, 0.1, -1, 50, 0.07, 0.13); fx.shake = 0.08; c.au?.splat(0.8); c.au?.splash(1); }
    if (t > 198 && t < 244 && t % 2) fx.p.add({ x: c.vx + rr(-0.3, 0.3), y: W.off.y + 1 + rr(-0.5, 0.5), z: 0.1, vy: -0.02, r: 0.04, g: 0.02, b: 0.12, solid: 1, kind: 3, s0: 0.03, s1: 0.01, life: 40, grav: 0.005, st: 20, floor: 1 });
    if (this.on(246)) { fx.dust(c.vx, 0.05, 0.1, 8); fx.shake = 0.03; c.au?.bone(1); for (let i = 0; i < 6; i++) fx.gib(c.vx, 0.2, 0.1, { geo: fx.boneBit, mat: fx.bone, s: rr(0.01, 0.018), v: 0.04, up: 0.06, trail: false }); }
    if (t < 54) c.cam([-0.3, 1.2, 4.6], [0, 0.95], 38, 0.08); else if (t < 190) c.cam([0.5, 1.0 + t * 0.001, 3.1], [1.05, 0.7], 38, t < 56 ? 0 : 0.05); else c.cam([0.1, 1.5, 4.9], [0.3, 1.15], 40, t < 194 ? 0.12 : 0.1);
  },

  // The swarm strips the flesh, piece by piece.
  khepra(c) {
    const { t, A, W, fx, f, d } = c, call = P.SPECIAL.khepra.s1.w, send = P.SPECIAL.khepra.s1.h;
    track(A.cur, t, [[0, IDLE], [26, call], [52, call], [60, send, eIn], [196, send], [226, P.WIN.khepra]]); A.rig.wing = lerp(A.rig.wing, t > 20 && t < 200 ? 1 : 0, 0.12);
    track(W.cur, t, [[0, P.DIZZY], [60, LIMP], [70, FLAIL], [196, FLAIL], [214, LIMP], [256, LIMP], [268, COLLAPSE, eIn]]);
    if (t > 66 && t < 200) { const k = 1 - smooth(150, 200, t); W.cur[at('l', 0)] += sin(t * 0.7) * 0.2 * k; W.cur[at('rh', 0)] += sin(t * 0.63 + 1) * 0.2 * k; W.cur[at('c', 0)] += sin(t * 0.4) * 24 * k; W.cur[at('r', 2)] += sin(t * 0.3) * 6 * k; }
    const sw = c.d.sw ??= (() => { const g = new T.InstancedMesh(merge([place(new T.SphereGeometry(0.019, 9, 7), [0, 0, 0], [0, 0, 0], [1.25, 0.72, 1]), place(new T.SphereGeometry(0.011, 7, 5), [0.024, 0, 0], [0, 0, 0], [0.8, 0.75, 1.1]), ...[-1, 1].map((s) => place(cyl(0.0014, 0.0008, 0.03, 4), [0.006, -0.004, s * 0.018], [s * 70, 0, 20]))]), new T.MeshPhysicalMaterial({ color: 0x0a5c52, metalness: 0.85, roughness: 0.22, emissive: 0x05352f, emissiveIntensity: 0.7, iridescence: 1, iridescenceIOR: 1.9 }), 420); g.frustumCulled = false; fx.scene.add(g); fx.gibs.push({ m: g, rest: true, t: 0, life: 420, r: 0 }); return g; })();
    const o = (this.o3 ??= new T.Object3D()), r = rng(4);
    for (let i = 0; i < 420; i++) { const a0 = r() * 6.28, h = r() * 1.75, rad = 0.12 + r() * 0.26, dl = r() * 34, sp = 0.08 + r() * 0.14, u = smooth(44 + dl, 84 + dl, t), w = smooth(186 + dl * 0.6, 232 + dl, t), a = a0 + t * sp; const sx = c.ax + f * (0.3 + r() * 0.5), sy = 1.2 + r() * 1.1, px = c.vx + Math.cos(a) * rad, py = 0.1 + ((h + t * 0.006 * (r() - 0.3)) % 1.75), pz = Math.sin(a) * rad; const ex = c.vx + f * (1 + r() * 5), ey = 2.4 + r() * 3; o.position.set(lerp(lerp(sx, px, u), ex, w), lerp(lerp(sy, py, u), ey, w) + sin(t * 0.2 + i) * 0.05, lerp(lerp((r() - 0.5) * 0.6, pz, u), 1.5 * (r() - 0.5), w)); o.rotation.y = a; o.scale.set(1.6, 0.8, 1).multiplyScalar(t < 40 + dl * 0.5 || w > 0.98 ? 0.001 : 0.8 + r() * 0.8); o.updateMatrix(); sw.setMatrixAt(i, o.matrix); } sw.instanceMatrix.needsUpdate = true;
    const strip = [[96, 'armR', ['b:armR', 'b:foreR', 'b:handR']], [112, 'armL', ['b:armL', 'b:foreL', 'b:handL']], [130, 'legs', ['b:thighL', 'b:shinL', 'b:footL', 'b:thighR', 'b:shinR', 'b:footR', 'b:pelvis']], [150, 'torso', ['b:ribs', 'b:spine']], [170, 'head', ['b:skull']]];
    for (const [q, part, bs] of strip) if (this.on(q)) { W.rig.show(part, false); if (part === 'armR' || part === 'armL') for (const k of ['fist', 'open']) W.rig.show(k + part[3], false); if (part === 'torso') { W.rig.show('cloth', false); W.rig.show('wings', false); W.rig.show('hook', false); } for (const z of bs) W.rig.showBones(true, z); const p = W.rig.world({ armR: 'foreR', armL: 'foreL', legs: 'shinR', torso: 'chest', head: 'head' }[part]); fx.bloodBurst(p.x, p.y, 0.1, 1, 30, 0.06); fx.bloodBurst(p.x, p.y, 0.1, -1, 30, 0.06); c.au?.splat(0.5); fx.shake = 0.03; }
    if (this.every(70, 190, 6)) { fx.bloodBurst(c.vx + rr(-0.2, 0.2), rr(0.4, 1.6), 0.15, rr(-1, 1), 5, 0.04, 0.02); if (t % 18 === 4) c.au?.swarm(); }
    if (this.on(44)) c.au?.swarm(1);
    if (this.on(262)) { W.rig.showBones(false); c.au?.bone(2); for (let i = 0; i < 34; i++) fx.gib(c.vx + rr(-0.15, 0.15), rr(0.3, 1.6), rr(-0.1, 0.1), { geo: fx.boneBit, mat: fx.bone, s: rr(0.014, 0.034), v: 0.022, up: 0.02, trail: false, spin: 0.2 }); const sk = new T.Mesh(new T.SphereGeometry(0.11, 16, 12), fx.bone); sk.scale.set(1.05, 1.2, 0.85); fx.gib(c.vx, 1.6, 0.05, { mesh: sk, v: 0.02, up: 0.05, trail: false, r: 0.1 }); fx.shake = 0.03; }
    if (t < 60) c.cam([-0.5, 1.5, 4.8], [-0.2, 1.25], 38, 0.08); else if (t < 205) c.cam([0.7 + sin(t * 0.01) * 0.2, 1.45, 3.2], [1.0, 1.1], 38, t < 62 ? 0 : 0.06); else c.cam([0.2, 1.2, 5], [0.2, 1.05], 38, 0.06);
  },

  // Hoists them overhead and files them in two parts.
  rusk(c) {
    const { t, A, W, fx, f, d } = c, grab = from(IDLE, { h: [0.18, 0.72, 0], c: [4, 30, 0], l: [0.74, 1.0, -0.2], rh: [0.74, 1.0, 0.2], lf: [0.42, 0.085, -0.18, 8] }), hold = from(IDLE, { h: [0, 0.92, 0], c: [4, -10, 0], n: [4, -26, 0], l: [0.24, 1.98, -0.3], rh: [0.2, 1.98, 0.3], le: [0.2, -0.6, -1], re: [0.2, -0.6, 1], lf: [0.26, 0.085, -0.2, 14], rf: [-0.26, 0.085, 0.2, 50] }), pull = from(hold, { l: [0.5, 1.84, -0.56], rh: [-0.24, 1.88, 0.56], c: [30, -16, 0], h: [0, 0.84, 0] });
    track(A.cur, t, [[0, IDLE], [30, grab], [44, grab], [72, hold], [108, hold], [126, pull, eIn], [158, pull], [196, IDLE], [232, P.WIN.rusk]]);
    const over = from(FLAIL, { c: [0, -24, 0], lf: [-0.06, 0.16, -0.16], rf: [-0.1, 0.1, 0.16] }), dead = from(over, { l: [-0.1, 1.6, -0.4], rh: [-0.14, 1.5, 0.4] });
    track(W.cur, t, [[0, P.DIZZY], [34, LIMP], [44, LIMP], [72, over], [118, over], [132, dead]]);
    const up = smooth(44, 72, t), S2 = W.rig.scale, drop = clamp((t - 158) / 24, 0, 1); W.cur[at('r', 1)] = -90 * up; W.off.x = -c.f * (ROSTER[6 - 3].finisher.dist - 0.05) * up; W.off.y = 1.12 * up;
    if (t > 72 && t < 126) { W.cur[at('l', 1)] += sin(t * 0.8) * 0.16; W.cur[at('rf', 0)] += sin(t * 0.7) * 0.16; A.cur[at('c', 2)] += sin(t * 1.5) * 1.5; if (t > 100) { const k = (t - 100) / 26; A.cur[at('o', 0)] += sin(t * 3) * 0.01 * k; W.off.x += sin(t * 2.6) * 0.012 * k; } }
    if (this.on(44)) c.au?.grab(); if (this.every(100, 126, 7)) { const p = W.rig.world('hips'); fx.bloodBurst(p.x, p.y, 0.15, rr(-1, 1), 14, 0.03, 0); c.au?.bone(1); fx.shake = 0.025; }
    if (this.on(126)) { const p = W.rig.world('spine'); this.gore(c, p, 150, 18); fx.ring(p.x, p.y, 0.1, 0xff4a2a, 0.1, 1.9, 20); W.rig.showBones(true, 'b:spine'); c.au?.splat(1); for (const q of ['L', 'R']) fx.fountain(() => { const z = W.rig.world(q === 'L' ? 'spine' : 'hips', 0, -0.05, 0); if (W.rig.split && q === 'R') z.add(d.sw || V()); return { x: z.x, y: z.y, z: z.z, dy: -2 }; }, 90, 0.55); }
    // After the tear the legs carry on in one direction and the torso in the other (body space: +y runs along the spine).
    if (t >= 126) { const u = eOut(clamp((t - 126) / 16, 0, 1)), fall = eIn(drop); if (!W.rig.split) { W.rig.split = V(); W.rig.tear(true); } W.rig.split.set(0.55 * u + 0.5 * fall, -0.05 * fall, 0.12 * u); d.sw = V(c.f * W.rig.split.x * S2, W.rig.split.y * S2, 0); W.off.x -= c.f * (0.25 * u + 0.35 * fall); W.off.y += -1.84 * fall; }
    if (this.every(128, 180, 3)) { const p = W.rig.world('hips'); fx.bloodBurst(p.x + rr(-0.3, 0.3), p.y, 0.1, rr(-1, 1), 7, 0.02, -0.01); A.flash.setRGB(0.02, 0, 0); }
    if (this.on(182)) { c.au?.thud(); fx.shake = 0.05; fx.dust(c.ax, 0.05, 0.1, 10); for (let i = 0; i < 7; i++) fx.splat(c.ax + rr(-0.9, 0.9), rr(-0.2, 0.3), rr(0.4, 0.9)); }
    if (t < 42) c.cam([-0.1, 1.3, 4.2], [0, 1.1], 38, 0.08); else if (t < 100) c.cam([0.7, 0.75, 4.2], [-0.25, 1.5], 42, 0.07); else if (t < 126) c.cam([0.3, 1.3, 3.1], [-0.4, 1.85], 40); else if (t < 190) c.cam([0.1, 1.1, 4.6], [-0.4, 1.45], 42, t < 128 ? 0 : 0.05); else c.cam([-0.5, 1.2, 4.2], [-0.4, 1.0], 38, 0.05);
  },

  // Turns them to glass, then checks the quality.
  ilse(c) {
    const { t, A, W, fx, f, d } = c, touch = from(IDLE, { h: [0.24, 0.84, 0], c: [-20, 12, 0], rh: [0.84, 1.3, 0.03], re: [-0.2, -0.8, 0.6], l: [0.06, 1.1, -0.34], lf: [0.46, 0.085, -0.12, 8], g: [1, 1] });
    track(A.cur, t, [[0, IDLE], [30, touch], [96, touch], [120, P.WIN.ilse], [150, IDLE], [164, P.A.hk.w], [171, P.A.hk.h, eIn], [184, P.A.hk.f], [206, IDLE], [240, P.WIN.ilse]]);
    if (t < 150) A.off.x = f * 0.12 * smooth(0, 30, t) - f * 0.16 * smooth(96, 120, t);
    if (t < 70) track(W.cur, t, [[0, P.DIZZY], [36, LIMP], [56, CLUTCH], [70, CLUTCH]]);
    const gm = (W.rig.gmat ??= charMat(W.rig, { physical: 1, color: 0xffb3cf, roughness: 0.04, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.6, emissive: 0x52142e, iridescence: 1, iridescenceIOR: 1.7, flatShading: true, rim: 3.2 }));
    for (const [q, ps] of [[40, ['torso', 'cloth']], [54, ['armL', 'armR', 'fistL', 'fistR', 'openL', 'openR', 'hook', 'wings']], [64, ['legs']], [76, ['head']]]) if (this.on(q)) { W.rig.skinPart(ps, gm); c.au?.chime(q / 40); const p = W.rig.world(ps[0] === 'legs' ? 'shinR' : ps[0] === 'head' ? 'head' : 'chest'); fx.glass(p.x, p.y, 0.1, 22, 0.04); fx.ring(p.x, p.y, 0.1, 0xff86ab, 0.1, 1, 18); fx.light(p.x, p.y, 1, 0xff9fc0, 18); }
    if (t > 76 && t < 171 && t % 10 === 0) fx.p.add({ x: c.vx + rr(-0.25, 0.25), y: rr(0.3, 1.8), z: 0.2, r: 4, g: 3, b: 3.6, kind: 0, s0: 0.05, s1: 0, life: 14 });
    if (this.on(171)) {
      W.rig.show('*', false); for (const k of W.rig.ribbons) k.mesh.visible = false; const gs = new T.MeshPhysicalMaterial({ color: 0xffb3cf, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.72, emissive: 0x5a1834, flatShading: true }); fx.shake = 0.1; c.au?.shatter(); fx.ring(c.vx, 1.2, 0.1, 0xffb3cf, 0.1, 2.6, 22); fx.light(c.vx, 1.3, 1, 0xffc0d8, 40);
      for (let i = 0; i < 74; i++) fx.gib(c.vx + rr(-0.22, 0.22), rr(0.15, 1.75), rr(-0.16, 0.16), { geo: fx.shardG, mat: gs, s: rr(0.025, 0.13), v: 0.06, up: 0.07, dir: f * 0.9, trail: false, spin: 0.4, r: 0.03 }); fx.glass(c.vx, 1.2, 0.1, 90, 0.13); if (fx.blood) for (let i = 0; i < 12; i++) fx.gib(c.vx, rr(0.8, 1.5), 0, { v: 0.05, up: 0.06, dir: f * 0.6 }); fx.bloodBurst(c.vx, 1.2, 0, f, 60, 0.1, 0.03);
    }
    if (t < 36) c.cam([-0.1, 1.4, 4.2], [0, 1.15], 38, 0.08); else if (t < 104) c.cam([0.0, 1.5, 2.5], [0.5, 1.25], 38, t < 38 ? 0 : 0.04); else if (t < 171) c.cam([0.3, 1.1, 4.3], [0.1, 1.1], 38, 0.07); else if (t < 215) c.cam([1.5, 0.7, 4.4], [0.5, 1.0], 44, t < 173 ? 0 : 0.03); else c.cam([-0.4, 1.3, 4.2], [-0.3, 1.1], 38, 0.05);
  },

  // Hooks the neck, takes the head, feeds the lantern.
  marek(c) {
    const { t, A, W, fx, f, d } = c, S1 = P.SPECIAL.marek.s1, yank = from(IDLE, { h: [-0.2, 0.78, 0], hr: [50, -6, 0], c: [86, -18, 0], rh: [-0.3, 1.3, 0.4], re: [-1, -0.3, 0.6], l: [0.3, 1.2, 0.02], rf: [-0.56, 0.085, 0.16, 60] }), show = from(IDLE, { h: [0, 0.92, 0], hr: [44, 0, 0], c: [50, -6, 0], n: [30, -14, 0], rh: [0.34, 1.78, 0.3], re: [0.3, -0.8, 0.6], l: [0.1, 0.92, -0.2], g: [0, 1] });
    track(A.cur, t, [[0, IDLE], [34, S1.w], [42, S1.h, eIn], [74, S1.h], [84, yank, eIn], [108, yank], [140, show], [290, show]]);
    track(W.cur, t, [[0, P.DIZZY], [46, LIMP], [52, CHOKE, eOut], [78, CHOKE], [84, from(CHOKE, { r: [0, 18, 0], h: [0.1, 0.82, 0] }), eIn], [92, LIMP], [170, LIMP], [196, KNEEL, eIn], [226, KNEEL], [246, PRONE, eIn]]);
    if (t > 52 && t < 82) { W.cur[at('r', 1)] += sin(t * 1.1) * 3; W.cur[at('n', 2)] += sin(t * 1.4) * 8; } if (t > 92 && t < 172) W.cur[at('r', 2)] += sin(t * 0.12) * 4;
    // Chain
    const ch = (d.ch ??= (() => { const g = new T.TorusGeometry(0.03, 0.009, 6, 10); g.scale(1.4, 0.9, 1); const m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: 0x8a9088, metalness: 0.95, roughness: 0.35 }), 90); m.frustumCulled = false; m.castShadow = true; fx.scene.add(m); fx.gibs.push({ m, rest: true, t: 0, life: 130, r: 0 }); return m; })());
    const hand = A.rig.world('handR', 0, -0.06, 0), neck = W.rig.world('neck', 0.02, 0.05, 0), o = (this.o3 ??= new T.Object3D()); let n = 0, tip = null;
    if (t >= 42 && t < 112) { const u = clamp((t - 42) / 9, 0, 1); tip = t < 84 ? hand.clone().lerp(neck, u) : d.head ? d.head.position.clone() : neck; const L = hand.distanceTo(tip); n = Math.min(70, Math.floor(L / 0.06)); const sag = t < 80 ? 0.16 * (1 - smooth(70, 84, t)) * Math.min(1, L) : 0; o.scale.setScalar(1); o.rotation.set(0, 0, Math.atan2(tip.y - hand.y, tip.x - hand.x)); for (let i = 0; i < n; i++) { o.position.lerpVectors(hand, tip, i / n); o.position.y -= sin(i / n * Math.PI) * sag; o.rotation.x = i % 2 ? 1.57 : 0; o.updateMatrix(); ch.setMatrixAt(i, o.matrix); } if (t > 51 && t < 90) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; const p = t < 84 ? neck : tip; o.position.set(p.x + Math.cos(a) * 0.085, p.y - 0.02, p.z + sin(a) * 0.08); o.rotation.set(1.57, 0, a + 1.57); o.updateMatrix(); ch.setMatrixAt(n++, o.matrix); } } ch.count = n; ch.instanceMatrix.needsUpdate = true;
    if (this.on(42)) c.au?.whoosh(1); if (this.on(51)) { c.au?.chain(); fx.sparks(neck.x, neck.y, 0.1, 0xffe0a0, 14, 0.06); fx.bloodBurst(neck.x, neck.y, 0.1, f, 12, 0.03); fx.shake = 0.03; }
    if (this.on(84)) { d.head = W.rig.detachHead(); d.head.position.copy(W.rig.world('head', 0, 0.06, 0)); d.from = d.head.position.clone(); fx.scene.add(d.head); fx.gibs.push({ m: d.head, rest: true, t: 0, life: 99999, r: 0 }); W.rig.show('head', false); W.rig.headScale = 0.001; this.gore(c, neck, 110, 8, -f); fx.fountain(() => { const p = W.rig.world('neck', 0, 0.06, 0); return { x: p.x, y: p.y, z: p.z }; }, 120, 1.1); c.au?.splat(1); }
    if (d.head) { const u = clamp((t - 84) / 24, 0, 1), h = A.rig.world('handR', 0.02, -0.16, 0); d.head.position.lerpVectors(d.from, h, eIO(u)); d.head.position.y += sin(u * Math.PI) * 0.55; d.head.rotation.set(0.1, f > 0 ? -0.9 - u * 11 : 0.9 + Math.PI + u * 11, 0); if (u >= 1) { d.head.rotation.set(0.1, f > 0 ? -1.1 : -2.0, 0.12); } if (t % 2 && t < 250) fx.p.add({ x: d.head.position.x, y: d.head.position.y - 0.1, z: d.head.position.z, vx: rr(-0.006, 0.006), vy: -0.005, r: 0.26, g: 0.006, b: 0.01, solid: 1, kind: 3, s0: 0.014, s1: 0.008, life: 70, grav: 0.005, st: 20, floor: 2, fade: 0.95 }); }
    if (!fx.blood && d.head) d.head.visible = true;
    if (t > 168 && t < 262 && d.head) { const L = A.rig.world('hips', 0.13, -0.13, 0.19), p = d.head.position; for (let i = 0; i < 2; i++) { const u = Math.random(), x = lerp(p.x, L.x, u), y = lerp(p.y, L.y, u), z = lerp(p.z, L.z, u) + sin(u * 3.14) * 0.3; fx.p.add({ x: x + sin(u * 14 + t * 0.3) * 0.07, y, z, vx: (L.x - p.x) * 0.012, vy: (L.y - p.y) * 0.012, r: 1, g: 3, b: 0.4, a: 0.8, kind: 0, s0: 0.055, s1: 0.01, life: 22 }); } if (t % 8 === 0) fx.light(L.x, L.y, 0.8, 0x9dff3a, 12, 0.9); } if (this.on(168)) c.au?.soul();
    this.bodyDrop(c, 244);
    if (t < 40) c.cam([-0.2, 1.4, 4.9], [0, 1.15], 38, 0.08); else if (t < 82) c.cam([0.5, 1.5, 3.7], [0.45, 1.35], 38, 0.1); else if (t < 120) c.cam([0.2, 1.1, 4.5], [0.05, 1.4], 42, t < 84 ? 0 : 0.05); else if (t < 262) c.cam([-0.75, 1.35, 2.9], [-1.05, 1.35], 38, 0.06); else c.cam([-0.5, 1.4, 4.6], [-0.3, 1.0], 38, 0.06);
  },
};
