// Particles, decals, debris, impact flashes, limb trails and projectile models.
import * as T from '../../vendor/three.bundle.js';
import { canvasTex, rng, clamp, lerp, smooth, place, ring, cyl, merge, openHand, horn, rbox } from './rig.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const R = Math.random, rr = (a, b) => a + R() * (b - a);
const C = (h, k = 1) => { const c = new T.Color(h); return [c.r * k, c.g * k, c.b * k]; };
export const KIND = { glow: 0, streak: 1, smoke: 2, drop: 3, ring: 4, shard: 5, flame: 6 };
const MAX = 1500;

class Particles {
  constructor(scene) {
    const q = new T.InstancedBufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, s) => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * s), s).setUsage(T.DynamicDrawUsage); q.setAttribute(n, a); return a; };
    this.aP = at('iPos', 4); this.aV = at('iVel', 4); this.aC = at('iCol', 4); this.aK = at('iKind', 2);
    q.instanceCount = 0; this.g = q; this.list = [];
    const smoke = canvasTex(128, 128, (g, w, h) => { const r = rng(5); for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = r() * 36, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, s = 10 + r() * 22, k = g.createRadialGradient(x, y, 0, x, y, s); k.addColorStop(0, 'rgba(255,255,255,.16)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, w, h); } });
    const m = new T.ShaderMaterial({
      side: T.DoubleSide, uniforms: { uSmoke: { value: smoke } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation,
      vertexShader: `attribute vec4 iPos, iVel, iCol; attribute vec2 iKind; varying vec2 vU; varying vec4 vC; varying vec2 vK;
        void main(){ vU = position.xy; vC = iCol; vK = iKind; vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); vec2 o = position.xy * iPos.w;
          vec3 vv = (viewMatrix * vec4(iVel.xyz, 0.0)).xyz; float sp = length(vv.xy);
          if (iVel.w > 9.0 && sp > 1e-5) { vec2 d = vv.xy / sp; float L = iPos.w * (1.0 + min(sp * (iVel.w - 9.0), 14.0)); o = d * position.y * L + vec2(-d.y, d.x) * position.x * iPos.w; }
          else { float c = cos(iVel.w), s = sin(iVel.w); o = vec2(o.x * c - o.y * s, o.x * s + o.y * c); }
          mv.xy += o; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uSmoke; varying vec2 vU; varying vec4 vC; varying vec2 vK;
        void main(){ float d = length(vU), a = 0.0; vec3 c = vC.rgb; float k = vK.x;
          if (k < 0.5) { a = pow(max(0.0, 1.0 - d), 2.2); }
          else if (k < 1.5) { a = max(0.0, 1.0 - abs(vU.x)) * smoothstep(1.0, 0.1, abs(vU.y)); a *= a; }
          else if (k < 2.5) { a = texture2D(uSmoke, vU * 0.5 + 0.5).a; }
          else if (k < 3.5) { a = smoothstep(1.0, 0.72, d); c *= 0.6 + 1.1 * max(0.0, 0.4 - length(vU - vec2(-0.3, 0.4))); }
          else if (k < 4.5) { a = smoothstep(0.16, 0.0, abs(d - 0.82)); }
          else if (k < 5.5) { a = step(abs(vU.x) * 1.6 + abs(vU.y), 0.92); c *= 0.55 + 0.9 * step(0.0, vU.x); }
          else { float w = vU.x * (1.25 + vU.y * 0.55); a = smoothstep(1.0, 0.0, length(vec2(w, vU.y * 0.9 + 0.1))); a = a * a * 1.3; }
          a *= vC.a; if (a < 0.003) discard; gl_FragColor = vec4(c * a, a * vK.y); }`,
    });
    this.mesh = new T.Mesh(q, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; scene.add(this.mesh);
  }
  add(o) { if (this.list.length >= MAX) this.list.shift(); this.list.push(Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 30, s0: 0.05, s1: 0, r: 1, g: 1, b: 1, a: 1, grav: 0, drag: 1, kind: 0, solid: 0, rot: 0, vr: 0, st: 0, floor: 0, fade: 0.5 }, o)); }
  tick(fx) {
    const L = this.list; let w = 0;
    for (const p of L) {
      if (++p.t >= p.life) continue;
      p.vy -= p.grav; p.vx *= p.drag; p.vy *= p.drag; p.vz *= p.drag; p.x += p.vx; p.y += p.vy; p.z += p.vz; p.rot += p.vr;
      if (p.seek) { const k = p.seek(p); if (k === false) continue; }
      if (p.floor && p.y < 0.015) { if (p.floor === 2) { fx.splat(p.x, p.z, p.s0 * rr(2.5, 6)); continue; } if (p.floor === 1) continue; p.y = 0.015; p.vy *= -0.4; p.vx *= 0.6; p.vz *= 0.6; }
      L[w++] = p;
    }
    L.length = w;
  }
  flush() {
    const { aP, aV, aC, aK } = this, n = this.list.length;
    for (let i = 0; i < n; i++) { const p = this.list[i], u = p.t / p.life, s = lerp(p.s0, p.s1, u), a = p.a * (u > p.fade ? 1 - (u - p.fade) / (1 - p.fade) : Math.min(1, p.t / (p.in || 0.01))); aP.array.set([p.x, p.y, p.z, s], i * 4); aV.array.set([p.vx, p.vy, p.vz, p.st ? 9 + p.st : p.rot % 6.2832 > 0 ? p.rot % 6.2832 : 6.2832 + (p.rot % 6.2832)], i * 4); aC.array.set([p.r, p.g, p.b, a], i * 4); aK.array[i * 2] = p.kind; aK.array[i * 2 + 1] = p.solid; }
    this.g.instanceCount = n; for (const a of [aP, aV, aC, aK]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}

class Trail {
  constructor(scene, color) {
    this.n = 12; const g = (this.g = new T.BufferGeometry()); this.pos = new Float32Array(this.n * 6); this.col = new Float32Array(this.n * 8); const ix = []; for (let i = 0; i < this.n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('color', new T.BufferAttribute(this.col, 4)); g.setIndex(ix);
    this.m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); this.m.frustumCulled = false; this.m.renderOrder = 15; scene.add(this.m);
    this.c = C(color, 1.6); this.pts = []; this.power = 0; this.scene = scene;
  }
  tick(on, a, b) {
    this.power = on ? 1 : this.power * 0.72; if (on) this.pts.unshift([a.clone(), b.clone()]); else if (this.pts.length) this.pts.pop();
    if (this.pts.length > this.n) this.pts.length = this.n; const k = this.pts.length; this.m.visible = k > 1; if (k < 2) return;
    for (let i = 0; i < this.n; i++) { const p = this.pts[Math.min(i, k - 1)], u = 1 - i / (k - 1); this.pos.set([p[0].x, p[0].y, p[0].z, p[1].x, p[1].y, p[1].z], i * 6); const al = Math.max(0, u) * this.power * 0.55; this.col.set([...this.c, al, ...this.c, al * 0.08], i * 8); }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.color.needsUpdate = true;
  }
  clear() { this.pts.length = 0; this.m.visible = false; }
  dispose() { this.scene.remove(this.m); this.g.dispose(); }
}

export class FX {
  constructor(scene) {
    this.scene = scene; this.p = new Particles(scene); this.blood = true; this.gibs = []; this.emit = []; this.shots = new Map(); this.time = 0; this.shake = 0; this.flashT = 0;
    const splat = canvasTex(128, 128, (g) => { const r = rng(11); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, d = 26 + r() * 12; g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); } g.fill(); for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = 30 + r() * 28; g.beginPath(); g.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5 + r() * 6, 1 + r() * 3, a, 0, 7); g.fill(); } }, { srgb: false });
    this.decalMat = new T.MeshStandardMaterial({ color: 0x6e0406, emissive: 0x160001, alphaMap: splat, transparent: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const pg = new T.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); this.decals = new T.InstancedMesh(pg, this.decalMat, 170); this.decals.frustumCulled = false; this.decals.receiveShadow = true; this.dn = 0; this.dc = 0; this.decals.count = 0; scene.add(this.decals);
    this.lights = [0, 1, 2].map(() => { const l = new T.PointLight(0xffffff, 0, 9, 1.8); l.position.set(0, -5, 0); scene.add(l); return { l, k: 0, d: 0.85 }; });
    this.flesh = new T.MeshStandardMaterial({ color: 0x6a0a0c, roughness: 0.28 }); this.bone = new T.MeshStandardMaterial({ color: 0xe2d6b8, roughness: 0.5 });
    this.chunk = new T.IcosahedronGeometry(1, 1); const p = this.chunk.attributes.position, r = rng(3), mp = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join(); if (!mp.has(k)) mp.set(k, 0.65 + r() * 0.6); const s = mp.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); } this.chunk.computeVertexNormals();
    this.boneBit = merge([cyl(0.35, 0.35, 2, 7), place(new T.SphereGeometry(0.55, 8, 6), [0, 1, 0.2]), place(new T.SphereGeometry(0.55, 8, 6), [0, -1, -0.2])]);
    this.shardG = new T.TetrahedronGeometry(1, 0); this.shardG.scale(1, 1.8, 0.35);
    this.ringG = new T.PlaneGeometry(2.3, 2.3); this.ringT = canvasTex(256, 256, (g, w) => { const q = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); for (const [s, a] of [[0, 0], [0.55, 0.02], [0.74, 0.12], [0.835, 0.5], [0.868, 1], [0.885, 0.75], [0.91, 0.16], [0.96, 0.03], [1, 0]]) q.addColorStop(s, `rgba(255,255,255,${a})`); g.fillStyle = q; g.fillRect(0, 0, w, w); }); this.rings = [];
    this.puddles = [];
  }
  reset() {
    this.p.list.length = 0; for (const g of this.gibs) this.scene.remove(g.m); this.gibs.length = 0; this.emit.length = 0; this.dn = this.dc = 0; this.decals.count = 0; for (const l of this.lights) { l.k = 0; l.l.intensity = 0; }
    for (const s of this.shots.values()) this.scene.remove(s.g); this.shots.clear(); for (const r of this.rings) this.scene.remove(r.m); this.rings.length = 0; for (const q of this.puddles) this.scene.remove(q.m); this.puddles.length = 0; this.shake = 0;
  }
  light(x, y, z, color, k, d = 0.85) { const q = this.lights.reduce((a, b) => (b.k < a.k ? b : a)); q.l.color.set(color); q.l.position.set(x, y, z); q.k = k; q.d = d; }
  splat(x, z, s) { if (!this.blood) return; const m = new T.Matrix4().makeRotationY(R() * 6.28); m.scale(V(s, 1, s * rr(0.5, 1))); m.setPosition(x, 0.006 + (this.dn % 50) * 0.00008, z); this.decals.setMatrixAt(this.dn, m); this.dn = (this.dn + 1) % 170; this.dc = Math.min(170, this.dc + 1); this.decals.count = this.dc; this.decals.instanceMatrix.needsUpdate = true; }

  sparks(x, y, z, color, n, sp = 0.12, dir = 0, o = {}) { const c = C(color, 3.2); for (let i = 0; i < n; i++) { const a = R() * 6.28, e = (R() - 0.35) * 2, v = sp * rr(0.3, 1); this.p.add({ x, y, z, vx: Math.cos(a) * v + dir * sp * 0.5, vy: e * v, vz: Math.sin(a) * v * 0.8, r: c[0], g: c[1], b: c[2], life: rr(10, 26), s0: rr(0.007, 0.016), s1: 0.002, grav: 0.004, drag: 0.95, kind: 1, st: 90, floor: 3, ...o }); } }
  bloodBurst(x, y, z, dir, n, sp = 0.09, up = 0.03) {
    if (!this.blood) { this.dust(x, y, z, 5, 0xbab2a4); return; }
    for (let i = 0; i < n; i++) { const s = rr(0.009, 0.03) * (R() < 0.12 ? 1.6 : 1), k = rr(0.35, 0.8); this.p.add({ x, y, z: z + rr(-0.05, 0.05), vx: dir * sp * rr(0.1, 1.15) + rr(-0.02, 0.02), vy: up + rr(-0.03, 0.06), vz: rr(-0.035, 0.05), r: 0.42 * k, g: 0.008, b: 0.012, solid: 1, kind: 3, s0: s, s1: s * 0.6, life: 90, grav: 0.0052, drag: 0.985, st: 26, floor: 2, fade: 0.98 }); }
    for (let i = 0; i < n * 0.16; i++) this.p.add({ x, y, z, vx: dir * sp * rr(0.05, 0.5), vy: rr(-0.005, 0.02), vz: rr(-0.01, 0.01), r: 0.3, g: 0.01, b: 0.015, a: 0.5, solid: 0.9, kind: 2, s0: 0.07, s1: rr(0.2, 0.34), life: rr(14, 26), rot: R() * 6, drag: 0.93 });
  }
  dust(x, y, z, n, color = 0x8a8178, s = 1, k = 1) { const c = C(color, 0.5 * k); for (let i = 0; i < n; i++) this.p.add({ x: x + rr(-0.15, 0.15), y: y + rr(0, 0.08), z: z + rr(-0.1, 0.2), vx: rr(-0.03, 0.03) * s, vy: rr(0.002, 0.016) * s, vz: rr(-0.014, 0.014), r: c[0], g: c[1], b: c[2], a: 0.3, solid: 0.9, kind: 2, s0: 0.1 * s, s1: rr(0.3, 0.55) * s, life: rr(24, 48), rot: R() * 6, vr: rr(-0.02, 0.02), drag: 0.94, in: 3, fade: 0.2 }); }
  flame(x, y, z, color, s = 1, n = 1, o = {}) { const c = C(color, 2.2); for (let i = 0; i < n; i++) this.p.add({ x: x + rr(-0.06, 0.06) * s, y, z: z + rr(-0.06, 0.06) * s, vx: rr(-0.004, 0.004), vy: rr(0.012, 0.028) * s, r: c[0], g: c[1], b: c[2], a: 0.7, kind: 6, s0: rr(0.09, 0.17) * s, s1: 0.02, life: rr(14, 28), fade: 0.25, in: 3, ...o }); }
  glow(x, y, z, color, s, life = 8, a = 1) { const c = C(color, 2.5); this.p.add({ x, y, z, r: c[0], g: c[1], b: c[2], a, s0: s, s1: s * 0.3, life, fade: 0.1 }); }
  ring(x, y, z, color, s0, s1, life = 16, flat = false, k = 2) { const m = new T.Mesh(this.ringG, new T.MeshBasicMaterial({ map: this.ringT, color: new T.Color(color).multiplyScalar(k * 0.8), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.position.set(x, y, z); if (flat) m.rotation.x = -Math.PI / 2; m.renderOrder = 16; this.scene.add(m); this.rings.push({ m, s0, s1, t: 0, life }); }
  gib(x, y, z, o = {}) {
    const { mat = this.flesh, geo = this.chunk, s = rr(0.03, 0.07), v = 0.07, up = 0.08, dir = 0, trail = true, mesh, life = 9999, spin = 0.3 } = o;
    const m = mesh || new T.Mesh(geo, mat); if (!mesh) { m.scale.setScalar(s); m.castShadow = true; } m.position.set(x, y, z); m.rotation.set(R() * 6, R() * 6, R() * 6); this.scene.add(m);
    this.gibs.push({ m, vx: rr(-v, v) + dir * v, vy: up * rr(0.5, 1.3), vz: rr(-v, v) * 0.6, w: V(rr(-spin, spin), rr(-spin, spin), rr(-spin, spin)), r: o.r ?? s * 0.7, trail: trail && this.blood, t: 0, life, rest: false }); return m;
  }
  fountain(fn, dur, k = 1) { this.emit.push({ fn, t: 0, dur, k }); }

  hit(e, color, face) {
    const { x, y, pw } = e, z = 0.16; this.sparks(x, y, z, 0xffd9a0, 5 + pw * 6, 0.08 + pw * 0.03, face * 0.6);
    this.glow(x, y, z, 0xffd2a0, 0.12 + pw * 0.09, 6, 0.55); this.light(x, y, 0.9, 0xffb878, 1 + pw * 1.6); this.shake = Math.max(this.shake, [0, 0.012, 0.03, 0.065][pw]);
    this.bloodBurst(x, y, z, face, [0, 7, 20, 46][pw], 0.05 + pw * 0.022, 0.012 + pw * 0.012);
    if (pw > 1) this.ring(x, y, z, color, 0.06, pw === 3 ? 0.95 : 0.55, 14);
    for (let i = 0; i < 4 + pw * 2; i++) { const a = R() * 6.28, v = 0.05 + pw * 0.02; this.p.add({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2.2, g: 1.5, b: 0.8, life: 7 + pw, s0: 0.014 * pw + 0.008, s1: 0.003, kind: 1, st: 120, drag: 0.86 }); }
  }
  block(e, color) { const { x, y, pw } = e; this.sparks(x, y, 0.2, 0xbfd8ff, 6 + pw * 3, 0.09); this.ring(x, y, 0.2, 0x9fc4ff, 0.05, 0.3 + pw * 0.08, 10, false, 1.4); this.light(x, y, 0.9, 0x9fc4ff, 5); this.shake = Math.max(this.shake, 0.006 * pw); }

  tick(s, views) {
    this.time++; this.p.tick(this); this.shake *= 0.87;
    for (const q of this.lights) { q.k *= q.d; q.l.intensity = q.k < 0.05 ? 0 : q.k; }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i], u = ++r.t / r.life; if (u >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); continue; } r.m.scale.setScalar(lerp(r.s0, r.s1, 1 - (1 - u) * (1 - u))); r.m.material.opacity = (1 - u) * (1 - u); }
    for (let i = this.emit.length - 1; i >= 0; i--) { const e = this.emit[i]; if (++e.t > e.dur) { this.emit.splice(i, 1); continue; } const o = e.fn(); if (!o) continue; const pulse = 0.6 + 0.4 * Math.sin(e.t * 0.35), k = e.k * (1 - e.t / e.dur) * pulse; if (this.blood) for (let j = 0; j < 4 * e.k; j++) { const s0 = rr(0.01, 0.026); this.p.add({ x: o.x + rr(-0.02, 0.02), y: o.y, z: o.z + rr(-0.02, 0.02), vx: rr(-0.016, 0.016) + (o.dx || 0) * 0.05, vy: 0.11 * k * rr(0.6, 1.1) + 0.02 + (o.dy || 0) * 0.05, vz: rr(-0.014, 0.018), r: rr(0.16, 0.34), g: 0.006, b: 0.01, solid: 1, kind: 3, s0, s1: s0 * 0.7, life: 100, grav: 0.0052, drag: 0.99, st: 26, floor: 2, fade: 0.98 }); } }
    for (let i = this.gibs.length - 1; i >= 0; i--) {
      const g = this.gibs[i]; if (++g.t > g.life) { this.scene.remove(g.m); this.gibs.splice(i, 1); continue; } if (g.rest) continue; g.vy -= 0.0058; const p = g.m.position; p.x += g.vx; p.y += g.vy; p.z += g.vz; g.m.rotation.x += g.w.x; g.m.rotation.y += g.w.y; g.m.rotation.z += g.w.z;
      if (g.trail && g.t % 2 === 0 && Math.abs(g.vy) > 0.01) this.p.add({ x: p.x, y: p.y, z: p.z, vx: g.vx * 0.3, vy: g.vy * 0.2, r: 0.26, g: 0.006, b: 0.01, solid: 1, kind: 3, s0: 0.014, s1: 0.008, life: 60, grav: 0.005, st: 20, floor: 2, fade: 0.9 });
      if (p.y < g.r) { p.y = g.r; if (Math.abs(g.vy) < 0.014) { g.vy = 0; g.vx *= 0.7; g.vz *= 0.7; g.w.multiplyScalar(0.6); if (Math.abs(g.vx) < 0.001) g.rest = true; } else { if (g.trail) this.splat(p.x, p.z, rr(0.12, 0.28)); g.vy *= -0.36; g.vx *= 0.66; g.vz *= 0.66; g.w.multiplyScalar(0.7); } }
    }
    for (let i = this.puddles.length - 1; i >= 0; i--) { const q = this.puddles[i]; q.t++; const k = smooth(0, q.in, q.t) * (1 - smooth(q.life - 20, q.life, q.t)); q.m.scale.setScalar(Math.max(0.001, k * q.s)); q.m.rotation.z += 0.012; if (q.t > q.life) { this.scene.remove(q.m); this.puddles.splice(i, 1); } }
    this.syncShots(s, views);
  }
  puddle(x, z, s, life, tin = 14, color = 0x07040f, edge = 0x6a4cff) {
    this.pudG ??= (() => { const sh = new T.Shape(); const r = rng(8); for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.283, d = 0.9 + Math.sin(a * 5) * 0.06 + Math.sin(a * 9 + 1) * 0.05; i ? sh.lineTo(Math.cos(a) * d, Math.sin(a) * d) : sh.moveTo(d, 0); } return new T.ShapeGeometry(sh); })();
    const m = new T.Group(), a = new T.Mesh(this.pudG, new T.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: -3 })), b = new T.Mesh(this.pudG, new T.MeshBasicMaterial({ color: new T.Color(edge).multiplyScalar(1.4), polygonOffset: true, polygonOffsetFactor: -2.5 })); b.scale.setScalar(1.035); a.position.z = 0.002; m.add(b, a); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); this.scene.add(m); this.puddles.push({ m, t: 0, life, s, in: tin }); return m;
  }

  // Projectile models are derived from simulation state every tick, so rollback corrections need no special care.
  syncShots(s, views) {
    const seen = new Set();
    for (const q of s.pr) { seen.add(q.id); let v = this.shots.get(q.id); if (!v) { v = MODELS[q.k](this, q, views[q.o]); v.g.traverse((o) => { if (o.isMesh) o.castShadow = v.shadow !== false && !o.material.transparent; }); this.scene.add(v.g); this.shots.set(q.id, v); } v.up(q, views[q.o], views[1 - q.o]); }
    for (const [id, v] of this.shots) if (!seen.has(id)) { v.end?.(v); this.scene.remove(v.g); this.shots.delete(id); }
  }
}

const basic = (c, k = 2, o = {}) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), ...o });
const spikes = (fx, { color, emissive = 0, n = 9, h = 0.95, w = 0.07, rough = 0.15, glass, spread = 0.36, seed = 3 }) => {
  const g = new T.Group(), r = rng(seed), m = new T.MeshPhysicalMaterial({ color, emissive, roughness: rough, metalness: glass ? 0.1 : 0.3, clearcoat: 1, flatShading: true, transparent: !!glass, opacity: glass ? 0.72 : 1, side: T.DoubleSide });
  for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r(), d = i ? spread * (0.35 + r() * 0.65) : 0, c = new T.ConeGeometry(w * (0.7 + r() * 0.6), h * (i ? 0.5 + r() * 0.45 : 1.1), glass ? 5 : 6); c.translate(0, h * 0.28, 0); const k = new T.Mesh(c, m); k.position.set(Math.cos(a) * d, 0, Math.sin(a) * d * 0.7); k.rotation.set(Math.sin(a) * d * 1.3, r() * 3, -Math.cos(a) * d * 1.3); g.add(k); }
  return g;
};
const MODELS = {
  toll(fx) {
    const g = new T.Group(), m = basic(0xffb347, 2.4, { transparent: true, blending: T.AdditiveBlending, depthWrite: false }); const rs = [0, 1, 2].map((i) => { const k = new T.Mesh(new T.TorusGeometry(0.34 - i * 0.07, 0.022 - i * 0.004, 8, 40), m); k.rotation.y = Math.PI / 2; g.add(k); return k; });
    return { g, shadow: false, up(q) { g.position.set(q.x, q.y, 0.05); rs.forEach((k, i) => { k.scale.setScalar(1 + 0.16 * Math.sin(q.t * 0.5 - i)); k.position.x = -q.face * i * 0.16; k.rotation.z += 0.1; }); fx.glow(q.x, q.y, 0.05, 0xff9a2a, 0.5, 4, 0.35); if (q.t % 3 === 0) fx.ring(q.x, q.y, 0.05, 0xffb347, 0.2, 0.5, 14, false, 0.6); }, end() { fx.ring(g.position.x, g.position.y, 0.1, 0xffb347, 0.2, 1, 16); } };
  },
  wave(fx) {
    const g = new T.Group(); return { g, up(q) { for (let i = 0; i < 2; i++) { fx.p.add({ x: q.x + rr(-0.15, 0.15), y: 0.05, z: rr(-0.3, 0.35), vx: q.vx * 0.3, vy: rr(0.04, 0.1), r: 0.3, g: 0.24, b: 0.18, solid: 1, kind: 5, s0: rr(0.02, 0.06), s1: 0.02, life: 26, grav: 0.007, rot: R() * 6, vr: 0.3, floor: 1 }); } fx.dust(q.x, 0.03, 0.1, 2, 0xa58c64, 1); fx.flame(q.x, 0.05, 0.1, 0xffa23a, 1.5, 2); if (q.t % 4 === 1) fx.ring(q.x, 0.03, 0, 0xffb347, 0.15, 0.75, 16, true); fx.shake = Math.max(fx.shake, 0.012); } };
  },
  ink(fx) {
    const m = new T.MeshPhysicalMaterial({ color: 0x0a0618, roughness: 0.05, clearcoat: 1, emissive: 0x1d0f4a }), b = new T.Mesh(new T.SphereGeometry(0.12, 18, 14), m), g = new T.Group(); g.add(b);
    return { g, up(q) { g.position.set(q.x, q.y, 0.05); b.scale.set(1.9 + Math.sin(q.t) * 0.2, 0.8, 0.8); fx.p.add({ x: q.x - q.vx * 2, y: q.y + rr(-0.05, 0.05), z: 0.05, vx: q.vx * 0.3, vy: rr(-0.01, 0.01), r: 0.03, g: 0.015, b: 0.09, a: 0.9, solid: 1, kind: 3, s0: rr(0.03, 0.08), s1: 0, life: 18, grav: 0.002, st: 12 }); fx.p.add({ x: q.x, y: q.y, z: 0.04, r: 0.5, g: 0.28, b: 1.6, a: 0.5, kind: 0, s0: 0.32, s1: 0.1, life: 7 }); }, end() { fx.inkBurst(g.position.x, g.position.y, 14); } };
  },
  swarm(fx) {
    const g = new T.Group(); const bug = merge([place(new T.SphereGeometry(0.032, 8, 6), [0, 0, 0], [0, 0, 0], [1.3, 0.6, 0.9]), place(new T.SphereGeometry(0.014, 6, 5), [0.04, 0, 0])]), n = 46, im = new T.InstancedMesh(bug, new T.MeshPhysicalMaterial({ color: 0x0f8f80, metalness: 0.7, roughness: 0.25, emissive: 0x0a5a50, emissiveIntensity: 1.4 }), n); im.frustumCulled = false; g.add(im); const o = new T.Object3D();
    return { g, up(q) { g.position.set(q.x, q.y, 0.05); const t = q.t * 0.16; for (let i = 0; i < n; i++) { const a = i * 2.4 + t * (1 + (i % 5) * 0.2), b = i * 1.7 + t * 0.7, d = 0.16 + 0.24 * Math.abs(Math.sin(i * 12.9)); o.position.set(Math.cos(a) * d * 1.2, Math.sin(b) * d, Math.sin(a) * d * 0.8); o.rotation.set(0, -a, Math.sin(t * 3 + i)); o.scale.setScalar(0.7 + (i % 3) * 0.3); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.instanceMatrix.needsUpdate = true; fx.glow(q.x, q.y, 0.05, 0x1fd8b8, 0.55, 4, 0.2); }, end() { fx.sparks(g.position.x, g.position.y, 0.1, 0x22d3b8, 14, 0.08); } };
  },
  slag(fx) {
    const g = new T.Group(), m = new T.Mesh(fx.chunk, new T.MeshStandardMaterial({ color: 0x2a0d05, roughness: 0.85, emissive: 0xff4a0c, emissiveIntensity: 1.5, flatShading: true })); m.scale.setScalar(0.17); g.add(m); return { g, up(q) { g.position.set(q.x, q.y, 0.05); m.rotation.x += 0.2; m.rotation.z += 0.16; fx.flame(q.x - q.vx * 1.5, q.y - q.vy, 0.0, 0xff5a14, 1.1, 1); fx.light(q.x, q.y, 0.6, 0xff6a1a, 5, 0.6); if (q.t % 2) fx.sparks(q.x, q.y, 0.05, 0xff8a3a, 1, 0.04); } };
  },
  shard(fx) {
    const g = new T.Group(), c = new T.ConeGeometry(0.05, 0.42, 4); c.rotateZ(-Math.PI / 2); const m = new T.Mesh(c, new T.MeshPhysicalMaterial({ color: 0xffa6c6, roughness: 0.03, emissive: 0xff5f98, emissiveIntensity: 0.9, flatShading: true, clearcoat: 1, transparent: true, opacity: 0.85 })); g.add(m);
    return { g, up(q) { g.position.set(q.x, q.y, 0.05); g.rotation.z = q.vx > 0 ? Math.atan2(q.vy, q.vx) : Math.PI + Math.atan2(q.vy, q.vx); m.rotation.x = q.t * 0.5; fx.p.add({ x: q.x, y: q.y, z: 0.05, vx: -q.vx * 0.1, vy: rr(-0.008, 0.008), r: 2, g: 1, b: 1.4, kind: 5, s0: 0.022, s1: 0, life: 14, rot: R() * 6, vr: 0.2 }); }, end() { fx.glass(g.position.x, g.position.y, 0.1, 8, 0.05); } };
  },
  hook(fx, q0, own) {
    const g = new T.Group(), fe = new T.MeshStandardMaterial({ color: 0x8a9088, metalness: 0.95, roughness: 0.35 }), hk = new T.Mesh(horn([[-0.1, 0, 0], [0.06, 0.0, 0], [0.17, 0.05, 0], [0.16, 0.15, 0], [0.06, 0.16, 0]], 0.022, 0.004, 8, 20), fe); g.add(hk);
    const lk = new T.TorusGeometry(0.03, 0.009, 6, 10); lk.scale(1.4, 0.9, 1); const n = 80, im = new T.InstancedMesh(lk, fe, n); im.frustumCulled = false; im.castShadow = true; g.add(im); const o = new T.Object3D(), a = V(), b = V();
    return { g, up(q, me) { hk.position.set(q.x, q.y, 0.06); hk.scale.x = q.face; own.rig.world('handR', 0, -0.05, 0, a); b.set(q.x - q.face * 0.1, q.y, 0.06); const L = a.distanceTo(b), k = Math.min(n, Math.floor(L / 0.062)); o.rotation.set(0, 0, Math.atan2(b.y - a.y, b.x - a.x)); for (let i = 0; i < k; i++) { o.position.lerpVectors(a, b, i / k); o.position.y -= Math.sin(i / k * Math.PI) * 0.06; o.rotation.x = i % 2 ? 1.57 : 0; o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.count = k; im.instanceMatrix.needsUpdate = true; fx.flame(q.x, q.y, 0.06, 0x9dff3a, 0.8, 1); } };
  },
  thorns(fx, q0) {
    const g = spikes(fx, { color: 0x0b0716, emissive: 0x1a0c46, n: 11, h: 1.05 }); fx.puddle(q0.x, 0, 0.55, q0.life + 14, 10);
    return { g, up(q) { const k = q.t < q.arm - 2 ? 0.05 : smooth(q.arm - 3, q.arm + 3, q.t) * (1 - smooth(q.life - 9, q.life, q.t)); g.position.set(q.x, -0.06, 0); g.scale.set(0.8 + k * 0.2, Math.max(0.01, k), 0.8 + k * 0.2); if (q.t === q.arm) { fx.inkBurst(q.x, 0.2, 18); fx.shake = Math.max(fx.shake, 0.02); } } };
  },
  bloom(fx, q0) {
    const g = spikes(fx, { color: 0xffa6c6, emissive: 0x7a1f45, n: 12, h: 0.95, w: 0.1, glass: true, seed: 9, rough: 0.03 });
    return { g, up(q) { const hitT = q.arm > 9000, k = hitT ? 1.25 * (1 - smooth(q.life - 18, q.life, q.t)) : q.t < q.arm ? 0.15 + 0.15 * q.t / q.arm : 0.42 + 0.04 * Math.sin(q.t * 0.15); const s = 1 - smooth(q.life - 12, q.life, q.t); g.position.set(q.x, -0.04, 0); g.scale.set(1, Math.max(0.01, (g.userData.k = lerp(g.userData.k ?? 0, k, 0.4)) * (hitT ? 1 : s)), 1); if (q.t === 1) fx.glass(q.x, 0.1, 0, 8, 0.03); if (q.t % 9 === 0) fx.p.add({ x: q.x + rr(-0.3, 0.3), y: rr(0.05, 0.4), z: rr(-0.2, 0.3), vy: 0.004, r: 2.4, g: 1.1, b: 1.6, kind: 0, s0: 0.03, s1: 0, life: 30 }); }, end() { fx.glass(g.position.x, 0.2, 0.1, 16, 0.06); } };
  },
  hands(fx, q0) {
    const g = new T.Group(), m = new T.MeshStandardMaterial({ color: 0xb8c49a, roughness: 0.6, emissive: 0x3d7a10, emissiveIntensity: 0.9 }), r = rng(q0.id + 4), hs = []; fx.puddle(q0.x, 0, 0.72, q0.life + 10, 12, 0x0c0d06, 0x86d020);
    for (let i = 0; i < 7; i++) { const a = new T.Mesh(merge([place(openHand(1.15, 1.3), [0, 0.42, 0], [180, 0, 0]), place(cyl(0.018, 0.024, 0.5, 8), [0, 0.17, 0]), place(cyl(0.012, 0.016, 0.5, 8), [0.02, 0.17, 0.02])]), m); const t = i / 7 * 6.28; a.position.set(Math.cos(t) * 0.34, 0, Math.sin(t) * 0.24); a.rotation.set(-Math.sin(t) * 0.35, t, Math.cos(t) * 0.4); a.userData.p = r() * 6; hs.push(a); g.add(a); }
    return { g, up(q) { const on = q.arm > 9000 || q.t >= q.arm - 3, k = on ? smooth(q.arm > 9000 ? -99 : q.arm - 4, q.arm > 9000 ? -90 : q.arm + 3, q.t) : 0.12; const e = 1 - smooth(q.life - 10, q.life, q.t); g.position.set(q.x, 0, 0); hs.forEach((h, i) => { const u = (h.userData.k = lerp(h.userData.k ?? 0, k * e, 0.35)); h.position.y = -0.62 + u * 0.7 + Math.sin(q.t * 0.3 + h.userData.p) * 0.03 * u; h.rotation.z += Math.sin(q.t * 0.25 + h.userData.p) * 0.012; }); if (q.t % 2 === 0) fx.flame(q.x + rr(-0.4, 0.4), 0.03, rr(-0.2, 0.3), 0x8fe02c, 1.1, 1); } };
  },
};
FX.prototype.inkBurst = function (x, y, n, sp = 0.07) { for (let i = 0; i < n; i++) { const a = R() * 6.28, v = sp * rr(0.2, 1), s = rr(0.015, 0.05); this.p.add({ x, y, z: 0.08, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.03, vz: rr(-0.03, 0.03), r: 0.035, g: 0.02, b: 0.11, solid: 1, kind: 3, s0: s, s1: s * 0.3, life: rr(20, 45), grav: 0.005, st: 18, floor: 1 }); } this.p.add({ x, y, z: 0.1, r: 0.6, g: 0.35, b: 1.8, a: 0.7, kind: 0, s0: 0.5, s1: 0.1, life: 9 }); };
FX.prototype.glass = function (x, y, z, n, sp = 0.06, tint = 0xffa6c6) { const c = C(tint, 1.7); for (let i = 0; i < n; i++) { const a = R() * 6.28, v = sp * rr(0.2, 1); this.p.add({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.02, vz: rr(-0.03, 0.03), r: c[0], g: c[1], b: c[2], kind: 5, solid: 0.5, s0: rr(0.012, 0.04), s1: 0.008, life: rr(20, 50), grav: 0.004, rot: R() * 6, vr: rr(-0.4, 0.4), floor: 3 }); } };
export { Trail, V, rr, C };
