// The renderer. Reads simulation state, never writes it.
import * as T from '../../vendor/three.bundle.js';
import { Rig, POSE_SIZE, mix, clamp, lerp, smooth } from './rig.js';
import { LOOKS } from './looks.js';
import { IDLE, P, poseFor, dataOf } from './poses.js';
import { FX, Trail, V, rr } from './fx.js';
import { Stage } from './stage.js';
import { Cinema } from './cinema.js';
import { ROSTER } from '../roster.js';

const LIMB = { lp: 'handL', lp2: 'handR', hp: 'handR', ohp: 'handR', lk: 'footL', hk: 'footR', knee: 'shinR', dlp: 'handL', dlk: 'footL', upper: 'handR', sweep: 'footR', jp: 'handR', jk: 'footR', super: 'handR' };
const PARENT = { handL: 'foreL', handR: 'foreR', footL: 'shinL', footR: 'shinR', shinR: 'thighR' };

class FighterView {
  constructor(rig, c, scene) { this.rig = rig; this.c = c; this.cur = IDLE.slice(); this.goal = IDLE.slice(); this.st = { walk: 0, seed: Math.random() * 9 }; this.off = V(); this.flash = new T.Color(0, 0, 0); this.trail = new Trail(scene, ROSTER[c].accent); this.px = null; this.a = V(); this.b = V(); this.wind = { x: 0, z: 0 }; }
  tick(f, s, i, view, cine) {
    const r = this.rig, sc = ROSTER[f.c].scale, look = ROSTER[f.c];
    if (this.px !== null) this.st.walk += Math.abs(f.x - this.px) * (f.st === 'walkb' ? -1 : 1); this.px = f.x;
    if (!cine) {
      // After a finisher both bodies stay exactly where the scene left them.
      if (f.st !== 'finv' && f.st !== 'fin') { this.off.set(0, 0, 0); mix(this.cur, this.cur, this.goal, poseFor(this.goal, f, s, this.st, view.time)); }
      // Wind-up reading aid: a faint glow on armoured moves.
      if (f.st === 'atk' && f.armor > 0) this.flash.lerp(ARM, 0.3);
    }
    if (r.wing !== undefined && !cine) r.wing = lerp(r.wing, f.st === 'atk' && f.mv === 's2' ? 1 : f.st === 'win' || f.st === 'fin' ? 0.7 : 0, 0.25);
    let sx = 0; if (s.stop > 0 && (f.st === 'hit' || f.st === 'hitl' || f.st === 'fall' || f.st === 'blk')) sx = (s.stop % 2 ? 1 : -1) * 0.022;
    this.face(f, s, view.time); r.solve(this.cur); r.place(f.x + sx + this.off.x, f.y + this.off.y, f.face, sc, this.off.z);
    this.flash.multiplyScalar(0.82); r.uni.uFlash.value.copy(this.flash);
    this.wind.x = Math.sin(view.time * 0.9 + i) * 0.00035 - 0.0002; this.wind.z = Math.sin(view.time * 1.3 + i * 2) * 0.00025; r.cloth(this.wind);
    // Limb trail during the live part of a strike
    const m = f.st === 'atk' && f.mv ? dataOf(f) : null, on = !!m && !cine && m.type !== 'shot' && m.type !== 'at' && m.type !== 'trap' && f.t >= m.s - 3 && f.t <= m.s + Math.min(m.a, 14) + 1;
    if (on) { this.limb = LIMB[f.mv] || 'handR'; r.world(this.limb, 0.02, this.limb[0] === 'f' ? -0.04 : -0.1, 0, this.a); r.world(PARENT[this.limb], 0, -0.06, 0, this.b); } this.trail.tick(on, this.a, this.b);
  }
  // Blinks, shouts behind a strike, winces when hurt, goes slack when knocked out.
  face(f, s, time) {
    const r = this.rig, out = f.st === 'ko' || f.st === 'finv', hurt = f.st === 'hit' || f.st === 'hitl' || f.st === 'fall' || f.st === 'held' || f.st === 'hook', m = f.st === 'atk' && f.mv ? dataOf(f) : null, b = (time + this.st.seed * 3.1) % 3.7;
    let jaw = 0, lid = b < 0.13 ? 1 : 0; if (out) { jaw = 0.5; lid = f.st === 'ko' ? 1 : 0; } else if (hurt) { jaw = 0.9 - Math.min(0.5, f.t * 0.02); lid = 0.75; } else if (m) { const live = f.t > m.s - 4 && f.t < m.s + m.a + 5, big = m.d >= 7 || f.mv === 'super'; jaw = live ? (big ? 1 : 0.45) : 0.1; lid = live ? 0.2 : 0; } else if (f.st === 'down' || f.st === 'dizzy' || f.st === 'stag') { jaw = 0.35; lid = 0.6; } else if (f.st === 'getup' || f.st === 'dash') jaw = 0.2;
    r.jaw = lerp(r.jaw, -0.42 * jaw * (r.look?.jaw ?? 1), 0.4); r.lid = lerp(r.lid, -0.85 * lid, 0.55);
  }
  dispose(scene) { this.trail.dispose(); this.rig.removeFrom(scene); this.rig.reset(); }
}
const ARM = new T.Color(0.3, 0.1, 0.02);

class Cam {
  constructor() { this.c = new T.PerspectiveCamera(38, 1, 0.1, 120); this.p = V(0, 1.4, 6); this.l = V(0, 1.05, 0); this.fov = 38; this.roll = 0; this.fit = 1; this.shift = 0; this.sh = 0; }
  cut(p, l, fov = 38) { this.p.set(...p); this.l.set(...l); this.fov = fov; }
  ease(p, l, fov, k) { this.p.lerp(_v.set(...p), k); this.l.lerp(_v.set(...l), k); this.fov = lerp(this.fov, fov, k); }
  apply(shake, time) {
    const c = this.c, s = shake; this.sh = lerp(this.sh, this.shift, 0.08); if (Math.abs(this.sh) > 0.002) c.setViewOffset(1000, 1000 / c.aspect, -this.sh * 1000, 0, 1000, 1000 / c.aspect); else if (c.view?.enabled) { this.sh = 0; c.clearViewOffset(); } c.position.copy(this.p); const z = (this.fit - 1); c.position.addScaledVector(_v.copy(this.p).sub(this.l), z * 0.9); if (c.position.y < 0.28) c.position.y = 0.28;
    c.position.x += (Math.random() - 0.5) * s * 1.2; c.position.y += (Math.random() - 0.5) * s * 1.2; c.lookAt(this.l.x + (Math.random() - 0.5) * s * 0.4, this.l.y + (Math.random() - 0.5) * s * 0.4, this.l.z); c.rotateZ((Math.random() - 0.5) * s * 0.25); if (c.fov !== this.fov) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }
}
const _v = V();

const GRADE = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, ca: { value: 0 }, xr: { value: 0 }, desat: { value: 0 }, vig: { value: 1 }, red: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float t,ca,xr,desat,vig,red;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+t)*43758.5453); }
    void main(){ vec2 d=v-.5; float r2=dot(d,d); vec2 o=d*(ca*.018+.0009)*(.3+r2*3.); vec3 c=vec3(texture2D(tDiffuse,v-o).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v+o).b);
      float l=dot(c,vec3(.3,.59,.11)); c=mix(c,vec3(l),desat); c=mix(c,c*c*(3.-2.*c),.28); c=mix(c,mix(c,vec3(l)*vec3(.72,.95,1.15),.35),xr); c=mix(c,vec3(l*1.1,l*.25,l*.2),red);
      c*=1.-vig*smoothstep(.12,.62,r2)*.72; c+=(h(v*733.)-.5)*.028; gl_FragColor=vec4(c,1.); }`,
};

export const QUALITY = { low: { dpr: 1, shadow: 0, bloom: false, msaa: 0 }, medium: { dpr: 1.25, shadow: 1024, bloom: true, msaa: 2 }, high: { dpr: 2, shadow: 2048, bloom: true, msaa: 4 } };

export class View {
  constructor(canvas, { quality = 'high', blood = true, audio } = {}) {
    this.canvas = canvas; this.q = QUALITY[quality]; this.audio = audio; this.time = 0;
    const r = (this.r = new T.WebGLRenderer({ canvas, antialias: !this.q.bloom, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.setClearColor(0x050507);
    this.scene = new T.Scene(); this.cam = new Cam(); this.fx = new FX(this.scene); this.fx.blood = blood; this.f = [null, null]; this.rigs = new Map(); this.grade = { xray: 0, desat: 0, ca: 0, red: 0 }; this.cinema = new Cinema(this); this.setupPost();
    addEventListener('resize', () => this.resize()); this.resize();
  }
  setupPost() {
    this.comp?.dispose?.(); this.comp = null; const q = this.q;
    if (q.bloom) { const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: q.msaa }); const c = (this.comp = new T.EffectComposer(this.r, rt)); c.addPass(new T.RenderPass(this.scene, this.cam.c)); this.bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.34, 0.55, 1.0); c.addPass(this.bloom); c.addPass(new T.OutputPass()); this.gp = new T.ShaderPass(GRADE); c.addPass(this.gp); }
  }
  setQuality(name) { if (this.q === QUALITY[name]) return; this.q = QUALITY[name]; this.setupPost(); if (this.stage) { const id = this.stage.id; this.stage.dispose(); this.stage = null; this.setStage(id); } this.resize(); }
  setBlood(b) { this.fx.blood = b; if (!b) { this.fx.decals.count = 0; this.fx.dc = this.fx.dn = 0; } }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; this.w = w; this.h = h;
    const d = Math.min(devicePixelRatio || 1, this.q.dpr) * (this.scaleK || 1); this.r.setPixelRatio(d); this.r.setSize(w, h, false); if (this.comp) { this.comp.setPixelRatio(d); this.comp.setSize(w, h); this.bloom.setSize(w * d * 0.5, h * d * 0.5); }
    const a = w / h; this.cam.c.aspect = a; this.cam.fit = a < 1.6 ? 1 + (1.6 / a - 1) * 0.85 : 1; this.cam.c.updateProjectionMatrix();
  }

  rig(c, alt) { const k = c + ':' + (alt ? 1 : 0); if (!this.rigs.has(k)) this.rigs.set(k, new Rig(LOOKS[ROSTER[c].id](!!alt))); return this.rigs.get(k); }
  setStage(id) { if (this.stage?.id === id) return; this.stage?.dispose(); this.stage = new Stage(id, this.scene, this.r, { shadow: this.q.shadow }); this.stage.onThunder = () => this.audio?.thunder(); this.r.toneMappingExposure = this.stage.exp; for (const f of this.f) if (f) f.rig.uni.uRim.value.setRGB(...this.stage.rim); }
  setFighter(i, c, alt) {
    const old = this.f[i]; if (old && old.c === c && old.alt === !!alt) return; old?.dispose(this.scene); this.f[i] = null; const ot = this.f[1 - i]; if (ot && old && ot.rig === old.rig) ot.rig.addTo(this.scene); if (c === null) return;
    const g = this.rig(c, alt); g.reset(); g.addTo(this.scene); const v = (this.f[i] = new FighterView(g, c, this.scene)); v.alt = !!alt; if (this.stage) g.uni.uRim.value.setRGB(...this.stage.rim);
  }
  load(s, stage) { this.cinema.reset(); this.setStage(stage); this.setFighter(0, s.p[0].c, false); this.setFighter(1, s.p[1].c, s.p[0].c === s.p[1].c); this.restart(); this.seenPh = ''; }
  restart() { this.cinema.reset(); this.fx.reset(); this.fx.sid = Math.random(); for (const f of this.f) { f.rig.reset(); f.cur.set(IDLE); f.px = null; f.trail.clear(); f.flash.setRGB(0, 0, 0); } this.cam.cut([0, 1.35, 5.4], [0, 1.05, 0]); this.grade.desat = this.grade.red = 0; }

  event(e, s) {
    const fx = this.fx, au = this.audio, f = e.p !== undefined ? s.p[e.p] : null, pan = clamp((e.x ?? f?.x ?? 0) / 8, -1, 1);
    switch (e.k) {
      case 'hit': { const at = s.p[1 - e.p]; fx.hit(e, ROSTER[at.c].accent, at.face); this.f[e.p].flash.setRGB(0.26, 0.17, 0.12); au?.hit(e.pw, pan); this.grade.ca = Math.max(this.grade.ca, e.pw * 0.3); this.rumble?.(e.p, e.pw); if (e.pw === 3) this.rumble?.(1 - e.p, 1); break; }
      case 'block': fx.block(e); au?.block(e.pw, pan); this.rumble?.(e.p, 1); break;
      case 'armor': fx.sparks(e.x, e.y, 0.2, 0xff8a3a, 16, 0.1); this.f[e.p].flash.setRGB(0.9, 0.35, 0.08); au?.block(2, pan); break;
      case 'bone': this.rumble?.(e.p, 3); this.grade.ca = 1; break;
      case 'move': { const m = ROSTER[f.c].moves[e.mv]; if (m?.special) { au?.special(ROSTER[f.c].id, e.mv, pan); if (m.type === 'tele') fx.puddle(f.x, 0, 0.8, 34, 8); } else au?.whoosh(m?.pw || 1, pan); break; }
      case 'super': { const r = this.f[e.p].rig, p = r.world('chest'); fx.ring(p.x, p.y, 0.1, ROSTER[f.c].accent, 2.4, 0.2, 22); fx.ring(f.x, 0.03, 0, ROSTER[f.c].accent, 0.2, 2.4, 26, true); fx.light(p.x, p.y, 1, ROSTER[f.c].accent, 30, 0.93); fx.sparks(p.x, p.y, 0.1, ROSTER[f.c].accent, 30, 0.1); this.f[e.p].flash.set(ROSTER[f.c].accent).multiplyScalar(0.8); this.superT = 26; this.superP = e.p; au?.superStart(); break; }
      case 'thud': fx.dust(e.x, 0.04, 0.1, 9); fx.shake = Math.max(fx.shake, 0.022); au?.thud(pan); if (s.p[e.p].hp <= 0) for (let i = 0; i < 3; i++) fx.splat(e.x + rr(-0.3, 0.3), rr(-0.2, 0.2), rr(0.3, 0.6)); break;
      case 'land': fx.dust(e.x, 0.03, 0.1, 3, 0x8a8178, 0.7); au?.step(pan); break;
      case 'jump': case 'dash': fx.dust(f.x, 0.03, 0.1, 3, 0x8a8178, 0.7); au?.whoosh(0.6, pan); break;
      case 'grab': au?.grab(pan); break;
      case 'tech': fx.ring(e.x, e.y, 0.2, 0xffffff, 0.1, 0.8, 14); au?.block(3, pan); break;
      case 'clash': fx.ring(e.x, e.y, 0.2, 0xffffff, 0.1, 1.1, 16); fx.sparks(e.x, e.y, 0.2, 0xffffff, 26, 0.12); au?.block(3, pan); break;
      case 'splash': fx.dust(e.x, 0.05, 0.1, 6, 0x6a5040); fx.sparks(e.x, 0.1, 0.1, 0xff7a2a, 22, 0.09); for (let i = 0; i < 9; i++) fx.flame(e.x + rr(-0.3, 0.3), 0.04, rr(-0.1, 0.2), 0xff6a1a, 1.5, 1); au?.fire(pan); break;
      case 'ko': fx.shake = 0.06; au?.ko(); this.grade.red = 0.35; break;
      case 'finish': au?.ko(); break;
    }
  }

  // Effects that belong to a move rather than to a projectile.
  moveFx(s, i) {
    const f = s.p[i], v = this.f[i], fx = this.fx; if (f.st !== 'atk' || !f.mv) { if (f.st === 'walkf' || f.st === 'walkb') { if (++v.stepN % 17 === 0) this.audio?.step(f.x / 8); } return; }
    const id = ROSTER[f.c].id, m = dataOf(f), t = f.t, live = m && t >= m.s && t < m.s + m.a, q = id + f.mv; if (!m || s.stop > 0) return;
    const hand = () => v.rig.world('handR', 0, -0.1, 0);
    switch (q) {
      case 'sables2': if (t === 16) { fx.puddle(f.x, 0, 0.9, 40, 8); } if (t === 22) fx.inkBurst(f.x, 0.25, 30, 0.1); if (live) { const h = hand(); fx.inkBurst(h.x, h.y, 2, 0.03); } break;
      case 'khepras3': if (t === m.s) { this.pillar(f.x + f.face * 0.55); fx.light(f.x + f.face * 0.55, 1.4, 1, 0xffd36a, 40, 0.9); fx.shake = 0.025; } if (live) fx.sparks(f.x + f.face * 0.55 + rr(-0.2, 0.2), rr(0, 2.4), 0.1, 0xffd36a, 2, 0.05); break;
      case 'khepras2': if (t > 12) fx.sparks(f.x - f.face * 0.2, f.y + 0.9, 0, 0x22d3b8, 1, 0.03); break;
      case 'rusks2': if (t > 3 && t < m.s + m.a) { const p = v.rig.world('chest', -0.18, 0.42, 0.1); fx.p.add({ x: p.x, y: p.y, z: p.z, vx: -f.face * 0.02, vy: 0.03, r: 0.14, g: 0.12, b: 0.11, a: 0.5, solid: 0.9, kind: 2, s0: 0.07, s1: 0.34, life: 26, rot: t, in: 2 }); const h = hand(); fx.flame(h.x - f.face * 0.1, h.y, h.z, 0xff6a24, 1.2, 1); } break;
      case 'orrins2': if (live) { const h = hand(); fx.glow(h.x, h.y, h.z, 0xffb347, 0.3, 5, 0.5); if (t % 4 === 0) fx.ring(h.x, h.y, h.z, 0xffb347, 0.1, 0.6, 12, false, 1); } break;
      case 'ilses2': if (t > 4 && t < m.s + m.a) { const p = v.rig.world('chest'); fx.glass(p.x + rr(-0.2, 0.2), p.y + rr(-0.6, 0.4), p.z, 3, 0.015); v.flash.setRGB(0.5, 0.2, 0.32); } break;
      case 'mareks2': if (t > m.s - 5 && t < m.s + m.a + 3) { const h = v.rig.world('handR', 0, -0.1, 0), u = clamp((t - m.s + 5) / 10, 0, 1), a = -0.5 + u * 1.6; for (let k = 0; k < 4; k++) { const d = 0.6 + k * 0.36, x = f.x + f.face * d * Math.cos(a - 0.6), y = 1.5 - u * 0.5 + Math.sin(a * 2) * 0.1; fx.flame(lerp(h.x, x, 0.8), y, 0.25 + (0.5 - u) * d * 0.5, 0x9dff3a, 1.35 + k * 0.1, 1); } if (t === m.s) fx.light(f.x + f.face * 1.3, 1.3, 1, 0x9dff3a, 22); } break;
      case 'khepras1': case 'sables1': case 'ilses1': case 'orrins1': if (t > 2 && t < m.s) { const h = hand(); fx.glow(h.x, h.y, h.z, ROSTER[f.c].accent, 0.18, 4, 0.5); } break;
    }
    if (f.mv === 'super' && t < m.s + m.a) { const h = hand(); fx.glow(h.x, h.y, h.z, ROSTER[f.c].accent, 0.34, 6, 0.8); fx.sparks(h.x, h.y, h.z, ROSTER[f.c].accent, 1, 0.04); }
  }
  pillar(x) { const g = new T.CylinderGeometry(0.34, 0.46, 6, 24, 1, true), m = new T.Mesh(g, (this.pilM ??= new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 v; varying vec3 n; varying vec3 e; void main(){ v=uv; n=normalMatrix*normal; vec4 p=modelViewMatrix*vec4(position,1.); e=-p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec2 v; varying vec3 n; varying vec3 e; uniform float k; void main(){ float f=abs(dot(normalize(n),normalize(e))); float a=pow(f,1.6)*(1.-v.y)*k; gl_FragColor=vec4(vec3(3.2,2.1,.75)*a*1.5,a); }' }))); m.position.set(x, 3, 0); this.scene.add(m); this.pil = { m, t: 0 }; this.fx.ring(x, 0.03, 0, 0xffd36a, 0.2, 1.8, 20, true); }

  tick(s) {
    this.time += 1 / 60; const fx = this.fx, cine = !!s.cine, fin = s.ph === 'finisher';
    // Each round starts with clean bodies; finishers and supers leave them in pieces.
    const key = s.round + (s.ph === 'finisher' || s.ph === 'over' ? 'z' : 'a'); if (this.rk !== undefined && this.rk !== key && key.endsWith('a')) this.restart(); this.rk = key;
    for (const e of s.ev) this.event(e, s);
    if (cine) this.cinema.super(s); else if (fin) this.cinema.finisher(s); else if (this.cinema.key.startsWith('super')) this.cinema.reset();
    if (!cine && !fin && this.cinema.xr) this.cinema.xray(null);
    for (let i = 0; i < 2; i++) { this.f[i].tick(s.p[i], s, i, this, cine || fin); this.f[i].stepN ??= 0; this.moveFx(s, i); }
    if (this.pil) { const q = this.pil; q.t++; this.pilM.uniforms.k.value = (1 - q.t / 20) * 1.2; q.m.scale.x = q.m.scale.z = 1 - q.t / 34; if (q.t >= 20) { this.scene.remove(q.m); q.m.geometry.dispose(); this.pil = null; } }
    const rf = this.f[0].c === 3 || this.f[1].c === 3; if (rf) for (const v of this.f) if (v.rig.fire) v.rig.fire.emissiveIntensity = 4 + Math.sin(this.time * 9) * 0.8;
    if (!cine && !fin) this.frame(s);
    this.stage.tick(fx, this.cam.l.x); fx.tick(s, this.f);
    const g = this.grade; g.ca *= 0.86; g.red *= 0.96; g.desat = lerp(g.desat, s.ph === 'finish' ? 0.45 : 0, 0.05);
  }
  frame(s) {
    const [a, b] = s.p, cam = this.cam, mid = clamp((a.x + b.x) / 2, -5, 5), d = Math.abs(a.x - b.x), up = Math.max(a.y, b.y);
    if (this.superT > 0) { this.superT--; const p = s.p[this.superP]; cam.ease([p.x + p.face * 0.9, 1.35, 2.7], [p.x + p.face * 0.1, 1.25, 0], 38, 0.3); return; }
    if (s.ph === 'select') { cam.ease([0, 1.2, 4.55], [0, 0.72, 0], 38, 0.08); return; }
    if (s.ph === 'intro' && s.round === 1) { const k = s.pt < 66 ? (s.pt < 33 ? 0 : 1) : 2; if (k < 2) { const p = s.p[k], u = (s.pt - k * 33) / 33; if (s.pt % 33 === 1 || this.introK !== k) cam.cut([p.x + p.face * 0.75, 1.05, 3.1], [p.x + p.face * 0.1, 1.2, 0], 38); cam.ease([p.x + p.face * 0.5, 1.4, 2.7], [p.x + p.face * 0.1, 1.32, 0], 38, 0.05); this.introK = k; return; } this.introK = 2; }
    if ((s.ph === 'over' && s.pt > 30) || (s.ph === 'ko' && s.pt > 70)) { if (s.winner >= 0) { const w = s.p[s.winner]; cam.ease([w.x + w.face * 0.5, 1.2, 3.9], [w.x + w.face * (s.ph === 'over' ? 0.0 : 0.15), 1.12, 0], 38, 0.035); return; } }
    const ko = s.ph === 'ko' && s.winner >= 0, fin = s.ph === 'finish';
    const dist = ko ? 3.7 : clamp(2.95 + d * 0.66, 3.95, 7.1) + (fin ? -0.3 : 0), k = ko ? 0.06 : 0.1;
    cam.ease([mid, 1.3 + up * 0.28 + (d > 4 ? (d - 4) * 0.06 : 0), dist + up * 0.35], [mid, 1.03 + up * 0.34, 0], 38, k);
  }

  draw() {
    this.cam.apply(this.fx.shake, this.time); this.fx.p.flush();
    if (this.comp) { const u = this.gp.uniforms; u.t.value = this.time % 10; u.ca.value = this.grade.ca; u.xr.value = this.grade.xray; u.desat.value = this.grade.desat; u.red.value = this.grade.red; this.comp.render(); } else this.r.render(this.scene, this.cam.c);
  }

  // Busts for the select grid, rendered once into small 2D canvases.
  portrait(c, w = 240, h = 300) {
    const r = (this.pr ??= (() => { const q = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); q.toneMapping = T.ACESFilmicToneMapping; q.toneMappingExposure = 1.25; return q; })()); r.setSize(w, h, false);
    if (!this.ps) { const s = (this.ps = new T.Scene()); const e = new T.Scene(); e.background = new T.Color(0x14161e); for (const [x, y, z, cc, k] of [[-5, 3, 2, 0xffc890, 7], [5, 2, -2, 0x7f9cff, 8], [0, 7, 3, 0xffffff, 3]]) { const m = new T.Mesh(new T.PlaneGeometry(3, 5), new T.MeshBasicMaterial({ color: new T.Color(cc).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 1, 0); e.add(m); } s.environment = new T.PMREMGenerator(r).fromScene(e, 0.04).texture; s.environmentIntensity = 0.62; const k = new T.DirectionalLight(0xffe6cc, 1.7); k.position.set(-2, 3, 4); const b = new T.DirectionalLight(0x86a0ff, 2.6); b.position.set(3, 3, -4); s.add(k, b, new T.HemisphereLight(0x667088, 0x201510, 0.7)); }
    const g = this.rig(c, false); g.solve(P.WIN[ROSTER[c].id]); g.place(0, 0, 1, 1, 0, -0.16); g.addTo(this.ps); for (let i = 0; i < 50; i++) g.cloth({ x: 0, z: 0 });
    const cam = new T.PerspectiveCamera(24, w / h, 0.1, 20), big = c === 3; cam.position.set(0.25, 1.62, big ? 2.6 : 2.25); cam.lookAt(0.03, 1.53, 0); r.render(this.ps, cam); const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(r.domElement, 0, 0); g.removeFrom(this.ps); g.reset(); return o;
  }
  endPortraits() { this.pr?.dispose(); this.pr?.forceContextLoss(); this.pr = this.ps = null; }
}
