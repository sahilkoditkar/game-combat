// All sound is synthesised at runtime: no samples are downloaded.
const rand = (a, b) => a + Math.random() * (b - a);
const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, '-');
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Each track: tempo, root note, scale steps, and 16-step patterns for drums, bass and a second voice.
const TRACKS = {
  menu: { bpm: 72, root: 38, kick: 'x.......x.......', tom: '......x.......x.', hat: '................', bass: [0, , , , , , , , 0, , , , , , 3, ,], lead: [12, , , , , , 15, , , , 19, , , , , ,], chords: [[0, 7, 15], [-4, 3, 12], [-2, 5, 14], [-5, 2, 10]], pad: 0.055, lg: 0.05, bg: 0.1 },
  court: { bpm: 126, root: 38, kick: 'x..x..x.x..x....', tom: '....x.....x.x.xx', hat: 'x.xxx.xxx.xxx.xx', bass: [0, , 0, 0, , 0, , 3, 0, , 0, 0, , 5, 3, ,], lead: [, , 12, , , , 15, , , , 19, , 18, , 15, ,], chords: [[0, 7, 15], [0, 8, 15], [-2, 5, 14], [-5, 2, 11]], pad: 0.035, lg: 0.05, bg: 0.17 },
  foundry: { bpm: 138, root: 36, kick: 'x...x...x...x...', tom: '..x...x...x..xx.', hat: '..x...x...x...x.', bass: [0, 0, , 0, 0, , 1, , 0, 0, , 0, 6, , 5, ,], lead: [, , , , 12, , , 13, , , , , 18, , , ,], chords: [[0, 7, 13], [0, 6, 12], [1, 8, 13], [-2, 5, 12]], pad: 0.03, lg: 0.04, bg: 0.2, clang: 'x.....x...x.....' },
  bridge: { bpm: 112, root: 40, kick: 'x.....x...x.....', tom: '...x....x..x..x.', hat: 'x...x.x.x...x.xx', bass: [0, , , 0, , , 0, , 0, , , 7, , , 5, ,], lead: [19, , , 15, , , 14, , 12, , , , 10, , 7, ,], chords: [[0, 7, 15], [-4, 3, 12], [-7, 0, 8], [-2, 5, 14]], pad: 0.05, lg: 0.055, bg: 0.15 },
};

export class Audio {
  constructor(opts = {}) { this.o = { sfx: 0.8, music: 0.55, voice: true, ...opts }; this.ctx = null; this.track = null; this.heat = 0; }
  // Browsers only allow sound after a click or key press.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = (this.ctx = new C());
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18; comp.connect(c.destination);
    this.sfx = c.createGain(); this.mus = c.createGain(); this.sfx.connect(comp); this.mus.connect(comp);
    const n = c.sampleRate * 2, b = (this.noiseB = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const L = c.sampleRate * 2.2, ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < L; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.34; this.rev.connect(rg); rg.connect(comp);
    const ws = (this.shape = c.createWaveShaper()), cv = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; cv[i] = Math.tanh(x * 3.2); } ws.curve = cv; ws.connect(this.sfx);
    this.set(this.o); this.decode(); if (this.want) { const w = this.want; this.want = null; this.play(w); }
  }
  set(o) { Object.assign(this.o, o); if (!this.ctx) return; const t = this.ctx.currentTime; this.sfx.gain.setTargetAtTime(this.o.sfx, t, 0.02); this.mus.gain.setTargetAtTime(this.o.music * 0.8, t, 0.05); }

  out(pan = 0, wet = 0, drive = false, bus = this.sfx) { const c = this.ctx, g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = Math.max(-1, Math.min(1, pan * 0.7)); g.connect(p); p.connect(drive ? this.shape : bus); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w); w.connect(this.rev); } return g; }
  env(g, t, a, d, v) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(o) { if (!this.ctx) return; const { f = 200, to = f, type = 'sine', a = 0.002, d = 0.2, v = 0.3, pan = 0, wet = 0, at = 0, drive, bus, lp } = o, c = this.ctx, t = (o.t ?? c.currentTime) + at, q = c.createOscillator(), g = this.out(pan, wet, drive, bus), e = c.createGain(); q.type = type; q.frequency.setValueAtTime(f, t); if (to !== f) q.frequency.exponentialRampToValueAtTime(Math.max(8, to), t + a + d); let n = q; if (lp) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(lp[0], t); l.frequency.exponentialRampToValueAtTime(lp[1] || lp[0], t + a + d); l.Q.value = lp[2] || 1; q.connect(l); n = l; } n.connect(e); e.connect(g); this.env(e, t, a, d, v); q.start(t); q.stop(t + a + d + 0.05); }
  noise(o) { if (!this.ctx) return; const { type = 'bandpass', f = 1000, to = f, q = 1, a = 0.001, d = 0.15, v = 0.4, pan = 0, wet = 0, at = 0, drive, bus } = o, c = this.ctx, t = (o.t ?? c.currentTime) + at, s = c.createBufferSource(), l = c.createBiquadFilter(), g = this.out(pan, wet, drive, bus), e = c.createGain(); s.buffer = this.noiseB; s.loop = true; l.type = type; l.Q.value = q; l.frequency.setValueAtTime(f, t); if (to !== f) l.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + a + d); s.connect(l); l.connect(e); e.connect(g); this.env(e, t, a, d, v); s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05); }
  // Inharmonic partials: bells, blades, chains.
  metal(f, d, v, pan = 0, wet = 0.5, parts = [1, 2.01, 2.76, 3.9, 5.4, 6.8]) { parts.forEach((p, i) => this.tone({ f: f * p * rand(0.995, 1.005), type: 'sine', d: d / (1 + i * 0.45), v: v / (1 + i * 0.7), pan, wet })); }

  // ---------------------------------------------------------------- combat
  whoosh(pw = 1, pan = 0) { this.noise({ f: 500 + pw * 120, to: 1900 - pw * 260, q: 1.6, a: 0.035, d: 0.1 + pw * 0.035, v: 0.1 + pw * 0.05, pan }); }
  hit(pw = 1, pan = 0) {
    this.noise({ f: 2600 - pw * 500, to: 320, q: 0.8, d: 0.05 + pw * 0.03, v: 0.45 + pw * 0.16, pan, drive: pw > 1 }); this.tone({ f: 190 - pw * 22, to: 42, d: 0.1 + pw * 0.07, v: 0.5 + pw * 0.16, pan, drive: pw > 2 });
    if (pw > 1) { this.noise({ type: 'lowpass', f: 900, to: 120, d: 0.2, v: 0.5, pan, wet: 0.15 }); this.noise({ f: 1400, to: 500, q: 5, a: 0.01, d: 0.12, v: 0.22, pan, at: 0.03 }); } if (pw > 2) { this.tone({ f: 74, to: 28, d: 0.5, v: 0.8, pan, wet: 0.2 }); this.noise({ f: 3800, to: 900, q: 1, d: 0.09, v: 0.35, pan, at: 0.012 }); }
  }
  block(pw = 1, pan = 0) { this.noise({ f: 1200, to: 500, q: 1.4, d: 0.07, v: 0.35, pan }); this.metal(330 + rand(-20, 20), 0.14 + pw * 0.05, 0.1 + pw * 0.03, pan, 0.2); this.tone({ f: 140, to: 70, d: 0.09, v: 0.32, pan }); }
  step(pan = 0) { this.noise({ type: 'lowpass', f: 420, to: 130, d: 0.05, v: 0.16, pan }); }
  thud(pan = 0) { this.tone({ f: 96, to: 30, d: 0.28, v: 0.7, pan, wet: 0.15 }); this.noise({ type: 'lowpass', f: 620, to: 80, d: 0.22, v: 0.55, pan, wet: 0.12 }); }
  grab(pan = 0) { this.noise({ f: 900, to: 300, q: 2, d: 0.09, v: 0.4, pan }); this.tone({ f: 130, to: 60, d: 0.14, v: 0.4, pan }); }
  fire(pan = 0) { this.noise({ type: 'lowpass', f: 300, to: 1800, a: 0.08, d: 0.45, v: 0.4, pan, wet: 0.2 }); this.noise({ f: 2400, to: 700, q: 0.7, d: 0.4, v: 0.16, pan }); }
  ko() { this.tone({ f: 70, to: 22, d: 1.5, v: 0.95, wet: 0.6, drive: true }); this.noise({ type: 'lowpass', f: 1600, to: 60, d: 1.1, v: 0.5, wet: 0.6 }); this.gong(0.7); }
  thunder() { this.noise({ type: 'lowpass', f: 800, to: 50, a: 0.02, d: 2.6, v: 0.4, wet: 0.6 }); this.noise({ type: 'lowpass', f: 160, to: 40, a: 0.3, d: 2.4, v: 0.5, at: 0.2 }); }
  superStart() { this.tone({ f: 60, to: 420, type: 'sawtooth', a: 0.3, d: 0.25, v: 0.3, wet: 0.4, lp: [300, 3800, 3] }); this.noise({ f: 300, to: 5200, q: 1.4, a: 0.35, d: 0.14, v: 0.32, wet: 0.4 }); this.tone({ f: 46, to: 30, d: 0.9, v: 0.8 }); this.metal(196, 1.4, 0.14); }
  bone(i = 0) { for (let k = 0; k < 5; k++) this.noise({ f: rand(1800, 4200), to: 700, q: 4, d: 0.03 + Math.random() * 0.035, v: 0.6, at: k * 0.014 + Math.random() * 0.012, wet: 0.16, drive: true }); this.tone({ f: 110 - i * 12, to: 30, d: 0.7, v: 0.95, wet: 0.35, drive: true }); this.noise({ type: 'lowpass', f: 700, to: 90, d: 0.35, v: 0.6, at: 0.02, wet: 0.2 }); }
  special(id, mv, pan = 0) {
    const n = { s1: 1, s2: 2, s3: 3 }[mv] || 1;
    if (id === 'orrin') { this.metal([294, 220, 147][n - 1], 1.1, 0.2, pan, 0.6); this.tone({ f: 110, to: 70, d: 0.4, v: 0.3, pan }); }
    else if (id === 'sable') { this.noise({ f: 300, to: 1500, q: 4, a: 0.03, d: 0.28, v: 0.4, pan, wet: 0.4 }); this.tone({ f: 420, to: 90, d: 0.35, v: 0.22, type: 'triangle', pan, wet: 0.5 }); }
    else if (id === 'khepra') { this.swarm(0.7, pan); if (n > 1) this.tone({ f: 440, to: 880, type: 'triangle', a: 0.05, d: 0.4, v: 0.16, pan, wet: 0.5 }); }
    else if (id === 'rusk') { this.noise({ type: 'highpass', f: 2600, to: 1100, a: 0.01, d: 0.3, v: 0.25, pan }); this.metal(98, 0.35, 0.24, pan, 0.2, [1, 1.5, 2.3, 3.1]); if (n === 1) this.fire(pan); }
    else if (id === 'ilse') { for (let k = 0; k < 4; k++) this.tone({ f: rand(1500, 3600), d: 0.4, v: 0.09, pan, wet: 0.7, at: k * 0.035 }); this.noise({ type: 'highpass', f: 5200, d: 0.16, v: 0.16, pan, wet: 0.3 }); }
    else if (id === 'marek') { n === 1 ? this.chain(pan) : this.fire(pan); this.soul(0.4, pan); }
  }
  // ---------------------------------------------------------------- cinematics
  gong(k = 1) { this.metal(98 * (0.9 + k * 0.1), 2.6, 0.26 * k, 0, 0.9); this.noise({ f: 900, to: 300, d: 0.12, v: 0.3 * k }); }
  splat(k = 1) { this.noise({ type: 'lowpass', f: 1500, to: 130, d: 0.28, v: 0.75 * k, wet: 0.15 }); for (let i = 0; i < 6; i++) this.noise({ f: rand(400, 1600), to: 220, q: 6, d: 0.05, v: 0.3 * k, at: 0.05 + Math.random() * 0.25 }); this.tone({ f: 80, to: 32, d: 0.3, v: 0.6 * k }); }
  splash(k = 1) { this.noise({ f: 700, to: 250, q: 0.9, a: 0.02, d: 0.32, v: 0.34 * k, wet: 0.35 }); for (let i = 0; i < 4; i++) this.tone({ f: rand(300, 900), to: rand(900, 1500), d: 0.06, v: 0.08 * k, at: Math.random() * 0.2 }); }
  swarm(k = 1, pan = 0) { for (let i = 0; i < 4; i++) this.tone({ f: rand(150, 240), to: rand(180, 300), type: 'sawtooth', a: 0.06, d: 0.5, v: 0.055 * k, pan: pan + rand(-0.4, 0.4), lp: [1500, 700, 4] }); this.noise({ f: 3400, to: 2200, q: 7, a: 0.05, d: 0.45, v: 0.14 * k, pan }); }
  chime(k = 1) { this.metal(880 * (0.8 + k * 0.25), 0.9, 0.1, 0, 0.8, [1, 2.4, 4.1]); }
  shatter() { for (let i = 0; i < 22; i++) this.tone({ f: rand(1800, 6400), d: rand(0.1, 0.6), v: 0.07, at: Math.random() * 0.4, pan: rand(-1, 1), wet: 0.5 }); this.noise({ type: 'highpass', f: 3000, d: 0.5, v: 0.5, wet: 0.4 }); this.tone({ f: 90, to: 30, d: 0.5, v: 0.8 }); }
  chain(pan = 0) { for (let i = 0; i < 8; i++) this.metal(rand(900, 1700), 0.06, 0.07, pan, 0.2, [1, 1.7]); for (let i = 0; i < 9; i++) this.noise({ f: rand(2200, 4200), q: 5, d: 0.025, v: 0.16, at: i * 0.026, pan }); }
  soul(k = 1, pan = 0) { [220, 277, 330].forEach((f, i) => this.tone({ f, to: f * 1.5, type: 'triangle', a: 0.3, d: 1.1, v: 0.09 * k, pan: pan + (i - 1) * 0.4, wet: 0.9 })); this.noise({ f: 800, to: 2200, q: 8, a: 0.4, d: 0.9, v: 0.12 * k, pan, wet: 0.8 }); }
  // ---------------------------------------------------------------- interface
  ui(k = 'move') { if (k === 'move') this.noise({ f: 1900, q: 5, d: 0.03, v: 0.12 }); else if (k === 'ok') { this.metal(262, 0.5, 0.1, 0, 0.5); this.tone({ f: 120, to: 60, d: 0.12, v: 0.35 }); } else if (k === 'back') this.tone({ f: 200, to: 90, d: 0.1, v: 0.2, type: 'triangle' }); else if (k === 'lock') { this.gong(0.5); this.hit(2); } }

  // ---------------------------------------------------------------- announcer
  // Recorded lines in audio/announcer. A line that has not finished loading is spoken as soon as it arrives, unless it is stale.
  preload(lines) { this.clips ??= new Map(); for (const t of lines) { const k = slug(t); if (!this.clips.has(k)) this.clips.set(k, { raw: fetch(`audio/announcer/${k}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null), buf: null }); } if (this.ctx) this.decode(); }
  decode() { for (const q of this.clips?.values() || []) if (!q.job) q.job = q.raw.then((a) => a && this.ctx.decodeAudioData(a)).then((b) => { q.buf = b; if (b && q.due && performance.now() - q.due < 1200) this.speak(b); q.due = 0; }).catch(() => {}); }
  say(text) { if (!this.o.voice || !this.ctx || !this.o.sfx) return; const q = this.clips?.get(slug(text)); if (!q) return; if (q.buf) this.speak(q.buf); else q.due = performance.now(); }
  speak(buf) {
    const c = this.ctx, t = c.currentTime; if (this.voice) { const v = this.voice; v.g.gain.setTargetAtTime(0, t, 0.02); v.s.stop(t + 0.1); }
    const s = c.createBufferSource(), g = this.out(0, 0.22); s.buffer = buf; g.gain.value = 1.5; s.connect(g); s.start(t); this.voice = { s, g }; s.onended = () => { if (this.voice?.s === s) this.voice = null; };
    // The music steps back while he speaks.
    const m = this.mus.gain, full = this.o.music * 0.8; m.cancelScheduledValues(t); m.setTargetAtTime(full * 0.35, t, 0.04); m.setTargetAtTime(full, t + Math.max(0.3, buf.duration - 0.35), 0.25);
  }

  // ---------------------------------------------------------------- music
  play(name) { if (!this.ctx) { this.want = name; return; } if (this.track === name) return; this.track = name; this.stepN = 0; this.nextT = this.ctx.currentTime + 0.08; clearInterval(this.iv); if (TRACKS[name]) this.iv = setInterval(() => this.schedule(), 40); }
  schedule() {
    const c = this.ctx, k = TRACKS[this.track]; if (!k || c.state !== 'running' || !this.o.music) { if (c) this.nextT = c.currentTime + 0.08; return; } const sp = 60 / k.bpm / 4; if (this.nextT < c.currentTime - 0.3) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.16) { this.beat(k, this.stepN, this.nextT, sp); this.nextT += sp; this.stepN++; }
  }
  beat(k, n, t, sp) {
    const i = n % 16, bar = Math.floor(n / 16), bus = this.mus, ch = k.chords[bar % 4], hot = this.heat, full = bar % 8 >= 2 || this.track === 'menu';
    if (k.kick[i] === 'x') { this.tone({ t, f: 128, to: 38, d: 0.24, v: 0.62, bus }); this.noise({ t, type: 'lowpass', f: 1400, to: 200, d: 0.04, v: 0.22, bus }); }
    if (k.tom[i] === 'x') { const f = 92 + ((i * 7) % 5) * 13; this.tone({ t, f: f * 1.5, to: f * 0.72, d: 0.28, v: 0.32, bus, wet: 0.14 }); this.noise({ t, f: 500, to: 220, q: 1, d: 0.06, v: 0.14, bus }); }
    if (k.hat[i] === 'x' && full) this.noise({ t, type: 'highpass', f: 7200, d: i % 4 === 2 ? 0.07 : 0.025, v: 0.055 + hot * 0.03, bus });
    if (k.clang?.[i] === 'x' && bar % 2) for (const p of [1, 1.47, 2.09]) this.tone({ t, f: 520 * p, d: 0.16, v: 0.035, bus, wet: 0.3 });
    const b = k.bass[i]; if (b !== undefined) { const f = NOTE(k.root + b + (ch[0] < 0 ? ch[0] : 0)); this.tone({ t, f, type: 'sawtooth', d: sp * 1.7, v: k.bg, bus, lp: [500 + hot * 900, 120, 6] }); this.tone({ t, f: f / 2 < 30 ? f : f / 2, d: sp * 1.8, v: k.bg * 1.1, bus }); }
    const l = k.lead[i]; if (l !== undefined && (this.track === 'menu' || bar % 4 > 1)) this.tone({ t, f: NOTE(k.root + 24 + l + (ch[0] < 0 ? 0 : 0)), type: 'triangle', d: 0.7, v: k.lg, bus, wet: 0.5 });
    if (i === 0) for (const q of ch) for (const dt of [-0.06, 0.07]) this.tone({ t, f: NOTE(k.root + 12 + q + dt), type: 'sawtooth', a: 0.5, d: sp * 17, v: k.pad * 0.55, bus, wet: 0.35, lp: [380, 900 + hot * 800, 1] });
    if (hot > 0.5 && i % 4 === 0) this.tone({ t, f: NOTE(k.root + 36 + [0, 1][(n / 4) % 2]), type: 'square', d: 0.08, v: 0.022, bus, wet: 0.3 });
  }
}
