// The three arenas: geometry, lighting, atmosphere and ambient motion.
import * as T from '../../vendor/three.bundle.js';
import { canvasTex, rng, place, shell, lathe, ring, cyl, rbox, merge, horn, lerp } from './rig.js';

const V = (x, y, z) => new T.Vector3(x, y, z), R = Math.random, rr = (a, b) => a + R() * (b - a);
const std = (o) => new T.MeshStandardMaterial({ roughness: 0.85, ...o });
const floorM = (o) => new T.MeshPhysicalMaterial({ specularIntensity: 0.28, ...o });
const glowM = (c, k) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) });

function stoneTex(base, { seed = 1, slabs = 4, line = '#0008', w = 1024, h = 1024, crack = 26, tint = 0.16, bump = false } = {}) {
  return canvasTex(w, h, (g) => {
    const r = rng(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 0; y < slabs; y++) for (let x = 0; x < slabs; x++) { const sx = w / slabs, off = (y % 2) * sx * 0.5; g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * tint})`; g.fillRect((x * sx + off) % w, y * sx, sx, sx); }
    for (let i = 0; i < 5200; i++) { g.globalAlpha = r() * 0.14; g.fillStyle = r() > 0.5 ? '#fff' : '#000'; const s = r() * r() * 12 + 1; g.fillRect(r() * w, r() * h, s, s * (0.4 + r())); }
    for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, s = 40 + r() * 130, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, r() > 0.4 ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.5; g.fillStyle = q; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
    g.globalAlpha = 1; g.strokeStyle = line; g.lineWidth = bump ? 9 : 6; const sx = w / slabs;
    for (let y = 0; y <= slabs; y++) { g.beginPath(); g.moveTo(0, y * sx); g.lineTo(w, y * sx); g.stroke(); for (let x = 0; x <= slabs; x++) { const X = (x * sx + (y % 2) * sx * 0.5) % w; g.beginPath(); g.moveTo(X, y * sx); g.lineTo(X, (y + 1) * sx); g.stroke(); } }
    g.lineWidth = 1.6; for (let i = 0; i < crack; i++) { let x = r() * w, y = r() * h, a = r() * 6.28; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 24; y += Math.sin(a) * 24; g.lineTo(x, y); } g.stroke(); }
  }, { srgb: !bump });
}
const rep = (t, x, y) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(x, y); t.anisotropy = 8; return t; };

function sky(top, mid, low, { stars = 0, glow, glowAt = [0, 0.1, -1], gk = 1, clouds = 0.5 } = {}) {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new T.Color(top) }, b: { value: new T.Color(mid) }, c: { value: new T.Color(low) }, g: { value: new T.Color(glow || 0) }, gd: { value: V(...glowAt).normalize() }, gk: { value: gk }, st: { value: stars }, t: { value: 0 }, fl: { value: 0 }, cl: { value: clouds } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 a,b,c,g,gd; uniform float gk,st,t,fl,cl;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ float v=0.,s=.5; for(int i=0;i<5;i++){ v+=s*n(p); p=p*2.03+7.1; s*=.5; } return v; }
      void main(){ vec3 q=normalize(d); float y=q.y; vec3 col=mix(c,b,smoothstep(-.02,.22,y)); col=mix(col,a,smoothstep(.15,.75,y));
        float k=max(0.,dot(q,gd)); col+=g*(pow(k,6.)*.35+pow(k,40.)*.5)*gk;
        vec2 uv=q.xz/(abs(y)+.18); float cf=smoothstep(.42,.85,fb(uv*1.1+vec2(t*.012,0.))); col=mix(col,mix(a*.5,g*gk*.35+c*.8,pow(k,2.)),cf*cl*smoothstep(-.02,.2,y)); col+=fl*vec3(.55,.68,.9)*(.25+cf);
        if(st>0.){ vec2 s=floor(q.xy*260.+q.z*90.); float r=h(s); col+=st*step(.9975,r)*(1.-cf)*(.5+.5*sin(t*2.+r*80.))*smoothstep(.05,.3,y); }
        gl_FragColor=vec4(col,1.); }`,
  });
  const s = new T.Mesh(new T.SphereGeometry(70, 32, 24), m); s.renderOrder = -10; return s;
}
function envFrom(renderer, bg, panels) {
  const s = new T.Scene(); s.background = new T.Color(bg);
  for (const [x, y, z, w, h, c, k] of panels) { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 1, 0); s.add(m); }
  const p = new T.PMREMGenerator(renderer), t = p.fromScene(s, 0.035).texture; p.dispose(); return t;
}
function dir(c, k, x, y, z) { const l = new T.DirectionalLight(c, k); l.position.set(x, y, z); return l; }
const inst = (geo, mat, list) => { const m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D(); list.forEach(([x, y, z, ry = 0, s = 1, rx = 0, rz = 0], i) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = false; m.frustumCulled = false; return m; };

// A hanging banner that ripples.
function banner(w, h, mat) {
  const g = new T.PlaneGeometry(w, h, 6, 14); g.translate(0, -h / 2, 0); const m = new T.Mesh(g, mat), p = g.attributes.position, b = p.array.slice(), ph = R() * 6;
  return { m, up(t) { for (let i = 0; i < p.count; i++) { const y = -b[i * 3 + 1] / h; p.setZ(i, Math.sin(t * 1.5 + y * 5 + ph + b[i * 3] * 1.5) * 0.16 * y); p.setX(i, b[i * 3] + Math.sin(t * 0.9 + y * 3 + ph) * 0.06 * y); } p.needsUpdate = true; g.computeVertexNormals(); } };
}
function brazier(st, x, z, color, s = 1) {
  const m = std({ color: 0x1b1715, metalness: 0.8, roughness: 0.5 }); const g = new T.Mesh(merge([place(lathe([[0, 0.9], [0.18, 0.9], [0.34, 1.02], [0.42, 1.2], [0.4, 1.2], [0.3, 1.05], [0, 1.0]], 18), [0, 0, 0]), ...[0, 1, 2].map((i) => place(horn([[0.14, 0.95, 0], [0.1, 0.5, 0], [0.34, 0, 0]], 0.035, 0.025), [0, 0, 0], [0, i * 120, 0]))]), m); g.scale.setScalar(s); g.position.set(x, 0, z); g.castShadow = true; st.g.add(g);
  const coal = new T.Mesh(new T.SphereGeometry(0.32 * s, 14, 8), glowM(color, 1.6)); coal.scale.y = 0.25; coal.position.set(x, 1.08 * s, z); st.g.add(coal);
  const l = new T.PointLight(color, 9 * s, 8, 1.8); l.position.set(x, 1.75 * s, z + 0.3); st.g.add(l); const ph = R() * 9;
  st.ups.push((t, fx) => { l.intensity = 9 * s * (0.8 + 0.2 * Math.sin(t * 11 + ph) * Math.sin(t * 7.3 + ph) + 0.1 * Math.sin(t * 23)); fx.flame(x, 1.15 * s, z, color, 2.3 * s, 1); if (R() < 0.3) fx.flame(x, 1.3 * s, z, color, 1.6 * s, 1); if (R() < 0.08) fx.p.add({ x: x + rr(-0.2, 0.2), y: 1.3 * s, z, vx: rr(-0.006, 0.006), vy: rr(0.012, 0.03), r: 4, g: 1.6, b: 0.4, s0: 0.014, s1: 0.002, life: 90, drag: 0.995, fade: 0.6 }); });
}

// ================================================================ THE JUDGEMENT COURT
function court(st) {
  const g = st.g, U = st.ups;
  st.sky = sky(0x020308, 0x080c1a, 0x1c1620, { stars: 1.2, glow: 0x6f86c0, glowAt: [0.1, 0.3, -1], gk: 0.5 }); g.add(st.sky);
  st.fog = new T.Fog(0x0e0f1a, 8, 36); st.env = [0x0a0c14, [[0, 9, 3, 9, 5, 0xbfd0ff, 3], [-9, 3, -4, 3, 7, 0xff9a4a, 7], [9, 3, -4, 3, 7, 0xff9a4a, 7], [0, 5, -9, 9, 6, 0x8fa8ee, 4], [0, 2, 9, 10, 2, 0xffe0c0, 0.7]]]; st.envK = 0.5;
  const moon = new T.Mesh(new T.CircleGeometry(6.4, 64), new T.MeshBasicMaterial({ fog: false, color: new T.Color(0xc4d2ff).multiplyScalar(0.72), map: canvasTex(512, 512, (c, w, h) => { const r = rng(2); c.fillStyle = '#eef'; c.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * h, s = 10 + r() * 80, q = c.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(70,80,110,.4)'); q.addColorStop(1, 'rgba(70,80,110,0)'); c.fillStyle = q; c.fillRect(x - s, y - s, s * 2, s * 2); } }) })); moon.position.set(5.5, 15.5, -52); g.add(moon);
  const fl = new T.Mesh(new T.PlaneGeometry(60, 40), floorM({ map: rep(stoneTex('#34323a', { seed: 3, slabs: 4, tint: 0.1 }), 8, 5.3), bumpMap: rep(stoneTex('#999', { seed: 3, slabs: 4, line: '#000', bump: true }), 8, 5.3), bumpScale: 1.6, roughnessMap: rep(canvasTex(512, 512, (c, w, h) => { const r = rng(8); c.fillStyle = '#ccc'; c.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, s = 20 + r() * 110, q = c.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(30,30,30,.8)'); q.addColorStop(1, 'rgba(30,30,30,0)'); c.fillStyle = q; c.fillRect(x - s, y - s, 2 * s, 2 * s); } }, { srgb: false }), 3, 2), roughness: 1 })); fl.rotation.x = -Math.PI / 2; fl.position.z = -12; fl.receiveShadow = true; g.add(fl);
  // Seal carved into the floor: scales inside two rings
  const seal = new T.Mesh(new T.PlaneGeometry(7.4, 7.4), std({ transparent: true, metalness: 0.6, roughness: 0.55, color: 0x6e5126, polygonOffset: true, polygonOffsetFactor: -1, alphaMap: canvasTex(1024, 1024, (c, w) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, w); c.strokeStyle = '#fff'; c.lineWidth = 16; for (const r of [490, 452, 330]) { c.beginPath(); c.arc(512, 512, r, 0, 7); c.stroke(); c.lineWidth = 7; } c.font = '700 60px "Grenze Gotisch", serif'; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; const s = 'NO PLEA · NO PARDON · NO APPEAL · '; for (let i = 0; i < s.length; i++) { c.save(); c.translate(512, 512); c.rotate(i / s.length * 6.283); c.fillText(s[i], 0, -391); c.restore(); } c.lineWidth = 13; c.beginPath(); c.moveTo(512, 260); c.lineTo(512, 740); c.moveTo(300, 360); c.lineTo(724, 360); c.moveTo(430, 748); c.lineTo(594, 748); c.stroke(); for (const x of [300, 724]) { c.lineWidth = 6; c.beginPath(); c.moveTo(x, 360); c.lineTo(x - 74, 520); c.moveTo(x, 360); c.lineTo(x + 74, 520); c.stroke(); c.beginPath(); c.arc(x, 520, 74, 0, Math.PI); c.fill(); } }, { srgb: false }) })); seal.rotation.x = -Math.PI / 2; seal.position.set(0, 0.004, -0.5); seal.receiveShadow = true; g.add(seal);
  // Steps and the three judges
  const stone = std({ color: 0x2c2b34, map: rep(stoneTex('#8a8792', { seed: 5, slabs: 3 }), 2, 1) });
  for (let i = 0; i < 4; i++) { const b = new T.Mesh(new T.BoxGeometry(26 - i * 2.4, 0.4, 3.2), stone); b.position.set(0, 0.2 + i * 0.4, -8.2 - i * 1.1); b.receiveShadow = true; g.add(b); }
  const robe = std({ color: 0x24232d, map: rep(stoneTex('#8d8b96', { seed: 6, slabs: 1, crack: 50, line: '#0006' }), 1, 1) }), ey = glowM(0xff3a1c, 5);
  const judge = (x, z, s, big) => {
    const k = [lathe([[2.3, 0], [2.1, 1.2], [1.7, 2.4], [1.55, 3.4], [1.5, 4.4], [1.1, 5.2], [0.55, 5.6], [0, 5.7]], 26), place(shell(0.95, 1.25, 0.95, { p0: 125, p1: 415, t0: 0, t1: 150 }), [0, 6.1, 0], [0, 180, 0]), place(rbox(3.4, 0.5, 1.9, 0.12), [0, 2.35, 1.1])];
    for (const q of [-1, 1]) { k.push(place(cyl(0.42, 0.55, 2.6, 12), [q * 1.65, 3.7, 0.5], [28, 0, q * 10])); k.push(place(cyl(0.4, 0.34, 1.9, 12), [q * 1.5, 2.75, 1.5], [78, 0, q * -8])); k.push(place(rbox(0.55, 0.3, 0.75, 0.1), [q * 1.35, 2.72, 2.45])); }
    for (let i = 0; i < 9; i++) k.push(place(rbox(0.18, 2.3, 0.2, 0.05), [(i - 4) * 0.42, 1.15, 1.78], [4, 0, 0]));
    k.push(place(rbox(4.3, 7.4, 0.7, 0.15), [0, 3.7, -1.3])); k.push(place(new T.ConeGeometry(1.5, 2.2, 4), [0, 8.4, -1.3], [0, 45, 0], [1.4, 1, 0.34]));
    const m = new T.Mesh(merge(k), robe); m.scale.setScalar(s); m.position.set(x, 1.4, z); m.receiveShadow = true; g.add(m);
    const e = new T.Mesh(merge([-1, 1].map((q) => place(new T.SphereGeometry(0.085, 10, 8), [q * 0.27, 6.05, 0.62]))), ey); e.scale.setScalar(s); e.position.copy(m.position); g.add(e); const inner = new T.Mesh(new T.SphereGeometry(0.72, 16, 12), new T.MeshBasicMaterial({ color: 0x030205 })); inner.scale.set(s, s * 1.15, s * 0.7); inner.position.set(x, 1.4 + 6.05 * s, z + 0.05); g.add(inner);
    if (big) { const br = std({ color: 0x9a7436, metalness: 0.9, roughness: 0.4 }); const sc = new T.Group(); sc.position.set(x, 1.4 + 4.6 * s, z + 3.1); g.add(sc); sc.add(new T.Mesh(merge([place(cyl(0.06, 0.06, 3.1, 8), [0, 0, 0], [0, 0, 90]), place(cyl(0.05, 0.05, 1.9, 8), [0, -0.9, 0])]), br)); const pans = [-1, 1].map((q) => { const p = new T.Group(); p.position.x = q * 1.5; p.add(new T.Mesh(merge([place(lathe([[0, -1.5], [0.5, -1.4], [0.62, -1.24], [0.58, -1.24], [0, -1.42]], 18)), ...[0, 1, 2].map((i) => place(cyl(0.012, 0.012, 1.35, 5), [Math.cos(i * 2.09) * 0.3, -0.64, Math.sin(i * 2.09) * 0.3], [Math.sin(i * 2.09) * 24, 0, Math.cos(i * 2.09) * 24]))]), br)); sc.add(p); return p; }); U.push((t) => { const a = Math.sin(t * 0.5) * 0.09; sc.rotation.z = a; for (const p of pans) p.rotation.z = -a; }); }
  };
  judge(0, -14, 1.15, true); judge(-8.2, -13, 0.95); judge(8.2, -13, 0.95);
  for (const x of [-4.2, 4.2]) { const l = new T.PointLight(0xff6a2a, 26, 13, 1.7); l.position.set(x, 2.6, -9); g.add(l); }
  // Jury of hooded figures with candles
  const fig = merge([lathe([[0.34, 0], [0.3, 0.5], [0.24, 1.0], [0.28, 1.28], [0.14, 1.45], [0, 1.48]], 10), place(shell(0.17, 0.22, 0.17), [0, 1.56, 0.03])]), rows = []; const r = rng(12); for (let k = 0; k < 2; k++) for (let i = 0; i < 17; i++) { const x = -11 + i * 1.38 + k * 0.6 + (r() - 0.5) * 0.3; if (Math.abs(x) > 1.6) rows.push([x, 0.02 + k * 0.4, -5.7 - k * 1.25, 0, 0.95 + r() * 0.22]); }
  const jury = inst(fig, std({ color: 0x100e15 }), rows); g.add(jury); const cand = inst(new T.SphereGeometry(0.035, 6, 5), glowM(0xffb45a, 4), rows.map(([x, y, z, , s]) => [x + 0.16, y + 1.12 * s, z + 0.34])); g.add(cand);
  const jo = new T.Object3D(); U.push((t) => { if (((t * 60) | 0) % 2) return; rows.forEach(([x, y, z, , s], i) => { jo.position.set(x, y, z); jo.scale.setScalar(s); jo.rotation.set(0, 0, Math.sin(t * 0.8 + i * 0.9) * 0.035); jo.updateMatrix(); jury.setMatrixAt(i, jo.matrix); }); jury.instanceMatrix.needsUpdate = true; });
  // Pillars, banners
  const pil = merge([cyl(0.42, 0.5, 9, 18), place(rbox(1.3, 0.5, 1.3, 0.08), [0, -4.3, 0]), place(rbox(1.2, 0.4, 1.2, 0.08), [0, 4.4, 0]), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => place(cyl(0.05, 0.05, 8.3, 6), [Math.cos(i * 0.785) * 0.45, 0, Math.sin(i * 0.785) * 0.45]))]);
  const pp = [[-10.5, 4.5, -4.6], [-5.6, 4.5, -7.2], [5.6, 4.5, -7.2], [10.5, 4.5, -4.6]]; const pm = inst(pil, stone, pp); pm.castShadow = true; g.add(pm);
  const bt = canvasTex(256, 768, (c, w, h) => { c.fillStyle = '#6d0f14'; c.fillRect(0, 0, w, h); const q = rng(3); for (let i = 0; i < 40; i++) { c.globalAlpha = 0.25; c.strokeStyle = q() > 0.5 ? '#000' : '#a33'; c.lineWidth = 2 + q() * 9; const x = q() * w; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 8, h); c.stroke(); } c.globalAlpha = 1; c.strokeStyle = '#c79b4e'; c.lineWidth = 9; c.strokeRect(14, -20, w - 28, h - 50); c.beginPath(); c.moveTo(128, 210); c.lineTo(128, 470); c.moveTo(66, 262); c.lineTo(190, 262); c.stroke(); for (const x of [66, 190]) { c.beginPath(); c.arc(x, 340, 32, 0, Math.PI); c.stroke(); } c.globalCompositeOperation = 'destination-out'; for (let x = 0; x < w; x += 8) c.fillRect(x, h - q() * 130, 9, 200); });
  for (const [x, , z] of pp) { const b = banner(1.5, 4.6, new T.MeshStandardMaterial({ map: bt, side: T.DoubleSide, alphaTest: 0.5, roughness: 0.9 })); b.m.position.set(x, 7.6, z + 0.62); g.add(b.m); U.push(b.up); }
  brazier(st, -7.1, -3.0, 0xff7a2a); brazier(st, 7.1, -3.0, 0xff7a2a);
  U.push((t, fx) => { if (R() < 0.22) fx.p.add({ x: rr(-9, 9), y: rr(3, 6), z: rr(-5, 2.5), vx: rr(-0.006, 0.002), vy: -rr(0.004, 0.01), r: 0.5, g: 0.45, b: 0.42, a: 0.5, solid: 0.8, kind: 5, s0: rr(0.01, 0.028), s1: 0.01, life: 500, rot: R() * 6, vr: rr(-0.06, 0.06), floor: 1, in: 30 }); });
  st.lights([0x3a4568, 0x1c100c, 0.5], [0xffe9d2, 2.5, 3.0, 5.6, 5.0], [[0x7f9dff, 3.0, -5, 4, -6], [0xff7a34, 2.6, 6, 3, -5], [0xffeede, 0.7, 1.5, 1.4, 7]]); st.rim = [0.22, 0.28, 0.46]; st.exp = 1.0;
}

// ================================================================ THE FOUNDRY
function foundry(st) {
  const g = st.g, U = st.ups;
  st.sky = sky(0x070403, 0x1a0a06, 0x4a1607, { glow: 0xff5a18, glowAt: [0, 0.05, -1], gk: 0.9, clouds: 0.9 }); g.add(st.sky); st.fog = new T.Fog(0x1c0904, 7, 34);
  st.env = [0x0c0604, [[0, 8, 4, 8, 4, 0xffd9b0, 2.4], [0, 1, -9, 18, 3, 0xff6a20, 5], [-9, 4, 0, 3, 7, 0xff7a30, 3], [9, 4, 0, 3, 7, 0x6a86c8, 4]]]; st.envK = 0.5;
  const plate = (bump) => canvasTex(1024, 1024, (c, w) => { const r = rng(21); c.fillStyle = bump ? '#888' : '#2a2725'; c.fillRect(0, 0, w, w); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { if (!bump) { c.fillStyle = `rgba(${r() > 0.5 ? '120,70,40' : '10,12,16'},${0.1 + r() * 0.3})`; c.fillRect(x * 256, y * 256, 256, 256); } c.strokeStyle = bump ? '#000' : '#0c0a09'; c.lineWidth = 10; c.strokeRect(x * 256, y * 256, 256, 256); if ((x + y) % 2) { c.strokeStyle = bump ? '#bbb' : 'rgba(255,255,255,.09)'; c.lineWidth = 5; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const X = x * 256 + 28 + i * 28, Y = y * 256 + 28 + j * 28, d = (i + j) % 2 ? 8 : -8; c.beginPath(); c.moveTo(X - 8, Y - d); c.lineTo(X + 8, Y + d); c.stroke(); } } for (const [a, b] of [[18, 18], [238, 18], [18, 238], [238, 238], [128, 18], [128, 238]]) { c.fillStyle = bump ? '#fff' : '#777069'; c.beginPath(); c.arc(x * 256 + a, y * 256 + b, 7, 0, 7); c.fill(); } } for (let i = 0; i < 2600; i++) { c.globalAlpha = r() * 0.16; c.fillStyle = r() > 0.6 ? '#b0683a' : '#000'; c.fillRect(r() * w, r() * w, r() * 14, r() * 5); } }, { srgb: !bump });
  const fl = new T.Mesh(new T.PlaneGeometry(40, 9.6), floorM({ map: rep(plate(), 8, 2), bumpMap: rep(plate(true), 8, 2), bumpScale: 2, metalness: 0.5, roughness: 0.6 })); fl.rotation.x = -Math.PI / 2; fl.position.z = 1.7; fl.receiveShadow = true; g.add(fl);
  const fe = std({ color: 0x35302d, metalness: 0.75, roughness: 0.55 }), rust = std({ color: 0x3a2014, metalness: 0.5, roughness: 0.75 });
  // Molten channel
  const lava = new T.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = (modelMatrix * vec4(position,1.)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: `varying vec2 v; uniform float t; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ float a=0.,s=.5; for(int i=0;i<5;i++){ a+=s*n(p); p=p*2.1+3.; s*=.5; } return a; } void main(){ vec2 p=v*.9+vec2(t*.16,0.); float f=fb(p+fb(p*1.6+t*.06)*1.5); float k=smoothstep(.36,.64,f); vec3 c=mix(vec3(1.5,.3,.03),vec3(.05,.006,.002),k); c+=vec3(3.,1.3,.25)*pow(max(0.,.42-f),1.2)*3.; gl_FragColor=vec4(c,1.); }` });
  const lv = new T.Mesh(new T.PlaneGeometry(50, 8), lava); lv.rotation.x = -Math.PI / 2; lv.position.set(0, -0.8, -7); g.add(lv); U.push((t) => { lava.uniforms.t.value = t; });
  g.add(new T.Mesh(merge([place(rbox(40, 0.9, 0.3, 0.05), [0, -0.44, -3.1]), place(rbox(40, 0.14, 0.36, 0.04), [0, 0.05, -3.1])]), fe));
  for (let i = -3; i <= 3; i++) { const l = new T.PointLight(0xff5a1c, i % 2 ? 0 : 9, 8, 1.7); if (i % 2) continue; l.position.set(i * 3.4, 0.5, -5.2); g.add(l); U.push((t) => { l.intensity = 9 + Math.sin(t * 2.3 + i) * 2; }); }
  // Rail
  const rail = []; for (let i = -9; i <= 9; i++) rail.push(place(cyl(0.035, 0.035, 0.95, 8), [i * 1.5, 0.55, -3.1])); rail.push(place(cyl(0.04, 0.04, 30, 8), [0, 1.02, -3.1], [0, 0, 90]), place(cyl(0.025, 0.025, 30, 8), [0, 0.6, -3.1], [0, 0, 90])); const rm = new T.Mesh(merge(rail), fe); g.add(rm);
  // Furnace wall with mouths
  const wall = new T.Mesh(new T.PlaneGeometry(50, 20), std({ map: rep(stoneTex('#2e211d', { seed: 9, slabs: 8, crack: 60 }), 4, 1.6), roughness: 0.95 })); wall.position.set(0, 8, -12.5); g.add(wall);
  const fire = new T.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 v; varying vec2 w; void main(){ v = position.xy; w = (modelMatrix * vec4(position,1.)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: `varying vec2 v; varying vec2 w; uniform float t; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ float a=0.,s=.5; for(int i=0;i<4;i++){ a+=s*n(p); p=p*2.1+3.; s*=.5; } return a; } void main(){ float y=(v.y+1.)/5.; float edge=smoothstep(1.8,.9,abs(v.x))*smoothstep(4.1,2.4,length(vec2(v.x*1.1,max(v.y-.6,0.)))+.6); float f=fb(vec2(w.x*1.3,w.y*.75-t*1.5)+fb(w*1.7-vec2(0.,t))*.8); float heat=clamp((f*1.35-.1)*(1.25-y*1.15),0.,1.)*edge; vec3 c=vec3(.035,.006,.002)+mix(vec3(.5,.05,.005),vec3(1.7,.42,.06),smoothstep(.12,.5,heat))*smoothstep(.04,.4,heat); c+=vec3(1.5,1.,.35)*smoothstep(.5,.95,heat); gl_FragColor=vec4(c,1.); }` }); U.push((t) => { fire.uniforms.t.value = t; });
  const mouth = (x, s) => { const q = new T.Group(); q.position.set(x, 0, -12.3); q.scale.setScalar(s); const sh = new T.Shape(); sh.moveTo(-1.8, -1); sh.lineTo(-1.8, 2.2); sh.absarc(0, 2.2, 1.8, Math.PI, 0, true); sh.lineTo(1.8, -1); q.add(new T.Mesh(new T.ShapeGeometry(sh, 24), fire)); const arch = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; arch.push(place(rbox(0.62, 0.48, 0.9, 0.06), [Math.cos(a) * 2.05, 2.2 + Math.sin(a) * 2.05, 0.2], [0, 0, a * 57.3])); } for (const k of [-1, 1]) for (let i = 0; i < 6; i++) arch.push(place(rbox(0.6, 0.5, 0.9, 0.06), [k * 2.05, -1 + i * 0.52, 0.2])); q.add(new T.Mesh(merge(arch), rust)); for (let i = -3; i <= 3; i++) q.add(new T.Mesh(place(cyl(0.07, 0.07, 4.6, 8), [i * 0.52, 1.3, 0.35]), fe)); g.add(q); const l = new T.PointLight(0xff5a18, 24 * s, 14, 1.7); l.position.set(x, 2.5, -10.4); g.add(l); U.push((t) => { l.intensity = 24 * s * (0.9 + 0.1 * Math.sin(t * 6 + x)); }); };
  mouth(0, 1.5); mouth(-9.5, 1.05); mouth(9.5, 1.05);
  // Gears
  const gear = (rad, n) => { const k = [place(ring(rad * 0.82, rad * 0.12, 360, 40), [0, 0, 0], [0, 0, 0], [1, 1, 1.4]), place(cyl(rad * 0.2, rad * 0.2, 0.4, 18), [0, 0, 0], [90, 0, 0])]; for (let i = 0; i < n; i++) { const a = i / n * 6.283; k.push(place(rbox(rad * 0.2, rad * 0.17, 0.34, 0.03), [Math.cos(a) * rad, Math.sin(a) * rad, 0], [0, 0, a * 57.3])); } for (let i = 0; i < 6; i++) k.push(place(rbox(rad * 0.8, rad * 0.11, 0.2, 0.03), [Math.cos(i * 1.047) * rad * 0.45, Math.sin(i * 1.047) * rad * 0.45, 0], [0, 0, i * 60])); return merge(k); };
  for (const [x, y, z, rad, n, sp] of [[-5.6, 6.4, -11.2, 2.5, 20, 0.25], [-9.3, 7.5, -11.4, 1.5, 12, -0.42], [5.8, 6.8, -11.2, 2.8, 22, -0.22], [10, 5.6, -11.4, 1.6, 12, 0.39]]) { const m = new T.Mesh(gear(rad, n), rust); m.position.set(x, y, z); g.add(m); U.push((t) => { m.rotation.z = t * sp; }); }
  // Chains, hooks, crucible
  const link = new T.TorusGeometry(0.09, 0.028, 6, 12); link.scale(0.75, 1.25, 1); const chain = (x, z, len, hook) => { const q = new T.Group(); q.position.set(x, 9, z); const l = []; const n = Math.floor(len / 0.18); for (let i = 0; i < n; i++) l.push([0, -i * 0.18, 0, i % 2 ? Math.PI / 2 : 0]); q.add(inst(link, fe, l)); if (hook) { const h = new T.Mesh(horn([[0, 0.1, 0], [0, -0.2, 0], [0.16, -0.42, 0], [0.32, -0.26, 0], [0.27, -0.1, 0]], 0.05, 0.012), fe); h.position.y = -len; q.add(h); } g.add(q); const ph = R() * 6; U.push((t) => { q.rotation.z = Math.sin(t * 0.8 + ph) * 0.045; q.rotation.x = Math.sin(t * 0.6 + ph) * 0.03; }); return q; };
  chain(-3.6, -4.2, 4.9, true); chain(3.1, -4.6, 5.6, true); chain(-8.2, -3.8, 6.2, true); chain(8.4, -4, 4.6, true); chain(0.9, -6.5, 3.8);
  const cr = new T.Mesh(lathe([[0, 0], [0.7, 0.05], [0.95, 0.5], [1.05, 1.3], [0.98, 1.3], [0.85, 0.5], [0, 0.18]], 26), fe); cr.position.set(6.6, 4.6, -7.4); g.add(cr); const melt = new T.Mesh(new T.CircleGeometry(0.96, 26), glowM(0xff9a3a, 1.6)); melt.rotation.x = -Math.PI / 2; melt.position.set(6.6, 5.78, -7.4); g.add(melt); const pour = new T.Mesh(cyl(0.07, 0.12, 5.5, 12), glowM(0xff5a12, 1.25)); pour.position.set(5.5, 2.1, -7.4); g.add(pour); const lip = new T.Mesh(place(rbox(0.5, 0.1, 0.3, 0.03), [5.65, 5.0, -7.4], [0, 0, 20]), fe); g.add(lip); U.push((t, fx) => { pour.scale.x = pour.scale.z = 1 + Math.sin(t * 17) * 0.08; fx.sparks(5.5, -0.5, -7.3, 0xff9a3a, 1, 0.08, 0, { life: 30, s0: 0.03 }); });
  // Pipes
  const pi = []; for (const [y, z] of [[10.2, -10], [9.3, -10.3]]) pi.push(place(cyl(0.3, 0.3, 44, 12), [0, y, z], [0, 0, 90])); for (const x of [-12, -3, 3.4, 12]) pi.push(place(cyl(0.34, 0.34, 20, 12), [x, 5, -12])); g.add(new T.Mesh(merge(pi), rust));
  U.push((t, fx) => { if (R() < 0.75) fx.p.add({ x: rr(-10, 10), y: rr(-0.6, 0.4), z: rr(-7, -3), vx: rr(-0.008, 0.008), vy: rr(0.012, 0.034), r: 5, g: 1.6, b: 0.3, s0: rr(0.01, 0.024), s1: 0.003, life: rr(120, 260), drag: 0.998, fade: 0.5 }); if (R() < 0.1) fx.p.add({ x: rr(-8, 8), y: -0.4, z: rr(-7, -4), vx: rr(-0.004, 0.004), vy: 0.014, r: 0.16, g: 0.06, b: 0.03, a: 0.28, solid: 0.7, kind: 2, s0: 0.5, s1: 1.9, life: 160, rot: R() * 6, vr: 0.004, in: 20 }); });
  st.lights([0x46352e, 0x5a1a06, 0.55], [0xffe2c4, 2.4, -3.0, 5.6, 5.0], [[0xff5a1c, 3.4, -5, 2.2, -6], [0x7fa6ff, 2.6, 5, 4, -5], [0xffe9d8, 1.3, -1.5, 1.4, 7]]); st.rim = [0.42, 0.18, 0.08]; st.exp = 1.0;
}

// ================================================================ HOLLOW BRIDGE
function bridge(st) {
  const g = st.g, U = st.ups;
  st.sky = sky(0x02060a, 0x081418, 0x16292d, { glow: 0x5aa69e, glowAt: [-0.5, 0.16, -1], gk: 0.4, clouds: 1 }); g.add(st.sky); st.fog = new T.Fog(0x0c1a1f, 7, 36);
  st.env = [0x0a1518, [[0, 9, 2, 12, 6, 0xa8d0d8, 3], [-9, 3, -3, 3, 8, 0x58e0c0, 4], [9, 3, -3, 3, 8, 0x86b0ff, 5], [0, 3, -9, 14, 4, 0x6aa0a8, 2.4]]]; st.envK = 0.6;
  const fl = new T.Mesh(new T.PlaneGeometry(44, 6.6), floorM({ map: rep(stoneTex('#262f35', { seed: 41, slabs: 4, crack: 40 }), 9, 1.35), bumpMap: rep(stoneTex('#999', { seed: 41, slabs: 4, line: '#000', crack: 40, bump: true }), 9, 1.35), bumpScale: 1.8, roughness: 0.34, metalness: 0.12 })); fl.rotation.x = -Math.PI / 2; fl.position.z = 0.7; fl.receiveShadow = true; g.add(fl);
  const stn = std({ color: 0x55626a, map: rep(stoneTex('#98a4aa', { seed: 42, slabs: 2 }), 1, 1), roughness: 0.55 }), r = rng(77);
  // Broken parapet
  const par = []; for (let i = -15; i <= 15; i++) { const h = 0.55 + r() * 0.5; if (r() < 0.16) continue; par.push(place(rbox(0.94, h, 0.42, 0.05), [i * 1.0, h / 2, -2.5 + (r() - 0.5) * 0.06], [(r() - 0.5) * 3, (r() - 0.5) * 5, (r() - 0.5) * 3])); } for (let i = 0; i < 22; i++) par.push(place(rbox(0.16 + r() * 0.2, 0.14, 0.2, 0.03), [(r() - 0.5) * 24, 0.07, -2.1 + r() * 0.3], [0, r() * 90, r() * 20])); const pm = new T.Mesh(merge(par), stn); pm.castShadow = pm.receiveShadow = true; g.add(pm);
  // Hooded mourners holding lanterns
  for (const x of [-7.6, -2.9, 2.9, 7.6]) {
    const k = merge([place(rbox(1.0, 1.3, 0.8, 0.07), [0, 0.65, 0]), place(lathe([[0.42, 1.3], [0.36, 2.0], [0.28, 2.6], [0.32, 2.95], [0.15, 3.15], [0, 3.2]], 14)), place(shell(0.22, 0.28, 0.22, { p0: 125, p1: 415, t1: 150 }), [0, 3.28, 0.02], [10, 180, 0]), place(cyl(0.08, 0.1, 0.72, 8), [0.2, 2.62, 0.34], [66, 0, -10])]); const m = new T.Mesh(k, stn); m.position.set(x, 0, -2.95); m.castShadow = true; g.add(m);
    const lan = new T.Group(); lan.position.set(x + 0.24, 2.44, -2.28); lan.add(new T.Mesh(place(cyl(0.085, 0.085, 0.2, 10), [0, -0.28, 0]), glowM(0x8fffd0, 4))); lan.add(new T.Mesh(merge([place(new T.ConeGeometry(0.15, 0.12, 8), [0, -0.12, 0]), place(cyl(0.13, 0.13, 0.03, 8), [0, -0.4, 0]), place(cyl(0.01, 0.01, 0.1, 5), [0, -0.03, 0])]), std({ color: 0x20282a, metalness: 0.8, roughness: 0.4 }))); g.add(lan); const l = new T.PointLight(0x6cffc4, 11, 8, 1.7); l.position.set(x + 0.24, 2.05, -1.9); g.add(l); U.push((t, fx) => { lan.rotation.z = Math.sin(t * 1.4 + x) * 0.12; l.intensity = 11 + Math.sin(t * 5 + x) * 1.6; if (R() < 0.1) fx.p.add({ x: x + 0.24 + rr(-0.15, 0.15), y: 2.1, z: -2.2, vy: 0.006, vx: rr(-0.003, 0.003), r: 0.6, g: 2.6, b: 1.8, s0: 0.022, s1: 0, life: 70 }); });
  }
  // Far spires and arches in the gorge
  const sp = (x, z, h, w) => merge([place(cyl(w * 0.75, w, h, 8), [x, h / 2 - 9, z]), place(new T.ConeGeometry(w * 1.0, h * 0.42, 8), [x, h * 1.2 - 9, z]), ...[0, 1, 2, 3].map((i) => place(new T.ConeGeometry(w * 0.24, h * 0.24, 6), [x + Math.cos(i * 1.57 + 0.78) * w * 0.9, h * 1.06 - 9, z + Math.sin(i * 1.57 + 0.78) * w * 0.9]))]);
  const far = []; const q = rng(9); for (let i = 0; i < 15; i++) far.push(sp(-24 + i * 3.5 + q() * 2, -15 - q() * 16, 13 + q() * 12, 0.9 + q() * 1.1)); const fm = new T.Mesh(merge(far), std({ color: 0x1b2a30 })); g.add(fm);
  const win = []; for (let i = 0; i < 70; i++) win.push([-24 + q() * 50, -3 + q() * 12, -14 + q() * -2, 0, 0.04 + q() * 0.05]); g.add(inst(new T.SphereGeometry(1, 5, 4), glowM(0xbfffe0, 1.5), win.filter((_, i) => i % 3 === 0)));
  const arch = []; for (let k = -2; k <= 2; k++) for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; arch.push(place(rbox(0.9, 0.7, 2, 0.05), [k * 8 + Math.cos(a) * 3.4, -5.4 + Math.sin(a) * 3.4, -8.6], [0, 0, a * 57.3])); } arch.push(place(rbox(44, 0.7, 2.2, 0.05), [0, -1.5, -8.6])); const am = new T.Mesh(merge(arch), std({ color: 0x25363c })); g.add(am);
  // Rain
  const N = 900, rp = new Float32Array(N * 6), rs = []; for (let i = 0; i < N; i++) rs.push([rr(-12, 12), rr(0, 9), rr(-8, 4.5), rr(0.2, 0.32)]); const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.BufferAttribute(rp, 3).setUsage(T.DynamicDrawUsage)); const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0x9fc6cc, transparent: true, opacity: 0.3, depthWrite: false })); rain.frustumCulled = false; g.add(rain);
  U.push((t, fx) => { rs.forEach((d, i) => { d[1] -= d[3]; d[0] -= 0.035; if (d[1] < 0) { if (d[2] > -2.3 && R() < 0.2) fx.p.add({ x: d[0], y: 0.02, z: d[2], vy: 0.022, vx: rr(-0.012, 0.012), r: 0.5, g: 0.7, b: 0.75, a: 0.5, s0: 0.014, s1: 0.004, life: 9, grav: 0.003 }); d[1] = 9; d[0] = rr(-11, 13); } const L = d[3] * 1.5; rp.set([d[0], d[1], d[2], d[0] + 0.05, d[1] + L, d[2]], i * 6); }); rg.attributes.position.needsUpdate = true; });
  // Lightning
  let fl2 = 0, next = 4; U.push((t) => { if (t > next) { fl2 = 1; next = t + rr(5, 13); st.onThunder?.(); } fl2 *= 0.9; const k = fl2 * (0.6 + 0.4 * Math.sin(t * 70)); st.sky.material.uniforms.fl.value = k * 1.2; st.rims[1].intensity = 3.1 + k * 9; });
  const mist = canvasTex(256, 64, (c, w, h) => { const z = rng(2); for (let i = 0; i < 50; i++) { const x = 30 + z() * (w - 60), y = 20 + z() * 24, s = 8 + z() * 22, k = c.createRadialGradient(x, y, 0, x, y, s); k.addColorStop(0, 'rgba(255,255,255,.14)'); k.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = k; c.fillRect(0, 0, w, h); } });
  for (let i = 0; i < 6; i++) { const m = new T.Mesh(new T.PlaneGeometry(22, 4), new T.MeshBasicMaterial({ map: mist, transparent: true, opacity: 0.35, color: 0x6fa3a6, depthWrite: false, fog: false })); m.position.set(0, -1.5 + i * 0.4, -4.5 - i * 1.6); g.add(m); U.push((t) => { m.position.x = Math.sin(t * 0.07 + i * 2) * 7; }); }
  st.lights([0x50737c, 0x0c161a, 0.6], [0xeaf4ff, 2.4, 2.8, 5.6, 5.0], [[0x4affc0, 2.6, -6, 3.2, -5], [0x8db4ff, 3.1, 5, 4.4, -6], [0xf2f6ff, 0.7, 1.5, 1.4, 7]]); st.rim = [0.14, 0.34, 0.33]; st.exp = 1.02;
}

const BUILD = { court, foundry, bridge };
export class Stage {
  constructor(id, scene, renderer, { shadow = 2048 } = {}) {
    this.id = id; this.scene = scene; this.g = new T.Group(); this.ups = []; this.time = 0; this.rims = []; this.shadow = shadow;
    BUILD[id](this); scene.add(this.g); this.envTex = envFrom(renderer, ...this.env); this.apply();
  }
  apply() { this.scene.environment = this.envTex; this.scene.environmentIntensity = this.envK; this.scene.fog = this.fog; }
  lights([sk, gr, hk], [kc, kk, x, y, z], rims) {
    this.g.add(new T.HemisphereLight(sk, gr, hk)); const k = (this.key = dir(kc, kk, x, y, z)); this.keyOff = V(x, y, z); k.castShadow = this.shadow > 0; k.shadow.mapSize.set(this.shadow || 1, this.shadow || 1); Object.assign(k.shadow.camera, { left: -5, right: 5, top: 4.2, bottom: -2.6, near: 0.5, far: 18 }); k.shadow.normalBias = 0.02; k.shadow.bias = -0.0004; k.shadow.radius = 3; this.g.add(k, k.target);
    for (const [c, i, a, b, d] of rims) { const l = dir(c, i, a, b, d); this.rims.push(l); this.g.add(l, l.target); }
  }
  tick(fx, cx) { this.time += 1 / 60; for (const u of this.ups) u(this.time, fx); if (this.sky.material.uniforms) this.sky.material.uniforms.t.value = this.time; this.key.target.position.set(cx, 0.8, 0); this.key.position.copy(this.keyOff).x += cx; }
  dispose() { this.scene.remove(this.g); this.g.traverse((o) => { o.geometry?.dispose(); if (o.material) for (const m of [o.material].flat()) { m.map?.dispose(); m.bumpMap?.dispose(); m.alphaMap?.dispose(); m.roughnessMap?.dispose(); m.dispose(); } if (o.shadow?.map) o.shadow.map.dispose(); }); this.envTex.dispose(); }
}
