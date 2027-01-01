// Deterministic fight simulation.
// step(state, input0, input1) advances exactly one 60 Hz frame. Only + - * / and comparisons are used on
// numbers (no trig, no Math.random, no clocks), so two machines fed the same inputs stay bit-identical.
// That property is what makes online rollback work.
import { ROSTER } from './roster.js';

// Input bits. P/H/K/W are Front Punch, Back Punch, Front Kick, Back Kick. B is Block, S is the one-button
// special shortcut, T is Throw, X is the super (both triggers together on a controller).
export const U = 1, D = 2, L = 4, R = 8, P = 16, H = 32, K = 64, W = 128, B = 256, S = 512, T = 1024, X = 2048;
export const ATTACKS = P | H | K | W | S | T | X;
export const WALL = 7.2, MAX_GAP = 6.2, GRAV = 0.0068, TICK = 48;

const mkFighter = (c, x, face) => ({
  c, x, y: 0, vx: 0, vy: 0, face, hp: ROSTER[c].hp, mt: 0,
  st: 'intro', t: 0, mv: '', con: 0, stun: 0, armor: 0, inv: 0,
  pi: 0, buf: 0, bufT: 0, tapD: 0, tapT: 0, dd: 0, ddT: 0,
  bufS: '', hist: 0, hT: 0, combo: 0, comboD: 0, jug: 0, still: 0, wins: 0,
});

export function newMatch({ c0, c1, seed = 1, rounds = 2, demo = false, hpMul1 = 1 }) {
  const s = {
    frame: 0, ph: 'intro', pt: 0, round: 1, clock: 99, ct: 0, stop: 0, slow: 0, rng: seed >>> 0, need: rounds, demo,
    winner: -1, loser: -1, result: '', cine: null, pid: 1, hpMul1,
    p: [mkFighter(c0, -1.7, 1), mkFighter(c1, 1.7, -1)], pr: [], ev: [],
  };
  s.p[1].hp *= hpMul1;
  return s;
}

export function clone(s) {
  return { ...s, p: [{ ...s.p[0] }, { ...s.p[1] }], pr: s.pr.map((o) => ({ ...o })), cine: s.cine && { ...s.cine }, ev: [] };
}

export function hash(s) {
  let h = 2166136261;
  const n = (v) => { h = Math.imul(h ^ (Math.round(v * 4096) | 0), 16777619); };
  n(s.frame); n(s.pt); n(s.clock); n(s.pr.length); n(s.stop);
  for (const f of s.p) { n(f.x); n(f.y); n(f.vx); n(f.vy); n(f.hp); n(f.mt); n(f.t); n(f.stun); n(f.st.length); n(f.wins); }
  return h >>> 0;
}

const abs = Math.abs, min = Math.min, max = Math.max;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const maxHp = (s, i) => ROSTER[s.p[i].c].hp * (i ? s.hpMul1 : 1);

const NEUTRAL = { idle: 1, walkf: 1, walkb: 1, crouch: 1, guard: 1, guardc: 1 };
const REEL = { hit: 1, hitl: 1, fall: 1, hook: 1, stag: 1, root: 1 };
const DOWNED = { down: 1, getup: 1, ko: 1 };

function set(f, st) { f.st = st; f.t = 0; }
function ev(s, k, o) { s.ev.push({ k, f: s.frame, ...o }); }
export const moveOf = (f) => ROSTER[f.c].moves[f.mv];

function clearBuf(f) { f.buf = 0; f.bufT = 0; f.bufS = ''; }

function startMove(s, i, mv) {
  const f = s.p[i], m = ROSTER[f.c].moves[mv];
  f.mv = mv; f.con = 0; clearBuf(f);
  set(f, 'atk');
  f.armor = m.armor || 0;
  f.inv = m.inv || 0;
  if (!m.air) f.vx = 0;
  ev(s, 'move', { p: i, mv });
}

// Picks the move a button press means, given the directions held when it was pressed.
function wanted(f) {
  const fwd = f.face > 0 ? R : L, bwd = f.face > 0 ? L : R;
  const press = f.buf;
  const dn = press & D, fw = press & fwd;
  if (f.bufS && f.y <= 0) return f.bufS;
  if (press & S) return dn ? 's3' : fw ? 's2' : 's1';
  if (f.y > 0) return press & (K | W) ? 'jk' : 'jp';
  if (press & H) return dn ? 'upper' : fw ? 'ohp' : 'hp';
  if (press & W) return dn || press & bwd ? 'sweep' : fw ? 'knee' : 'hk';
  if (press & K) return dn ? 'dlk' : 'lk';
  if (press & P) return dn ? 'dlp' : 'lp';
  return '';
}

function tryAct(s, i, inp) {
  const f = s.p[i];
  if (!f.bufT) return false;
  if (f.buf & X) {
    if (f.mt < 100 || f.y > 0) return false;
    f.mt = 0; f.mv = 'super'; f.con = 0; clearBuf(f); f.armor = 1; f.inv = 8; f.vx = 0;
    set(f, 'atk');
    ev(s, 'super', { p: i });
    s.stop = 24;
    return true;
  }
  if (f.buf & T) {
    if (f.y > 0 || f.st === 'atk') return false;
    f.mv = 'throw'; f.con = 0; clearBuf(f); f.vx = 0; set(f, 'atk');
    return true;
  }
  const mv = wanted(f);
  if (!mv) return false;
  if (f.y > 0 && ROSTER[f.c].moves[mv].special) return false;
  startMove(s, i, mv);
  return true;
}

const SUPER = { s: 12, a: 9, r: 30, d: 0, adv: 0.12, box: [0, 1.25, 0.3, 1.8], lv: 'm', bs: 22, hs: 20, kb: 0.08, pw: 3, special: true, chain: {} };
export const superMove = SUPER;

function spawn(s, i, m, o) {
  const f = s.p[i];
  const pr = {
    id: s.pid++, o: i, k: m.shot, mv: f.mv, x: f.x + f.face * 0.55, y: m.y || 0, vx: (m.vx || 0) * f.face, vy: m.vy || 0,
    face: f.face, t: 0, life: m.life, hits: m.hits || 1, cd: 0, arm: m.arm || 0, dead: 0, ...o,
  };
  s.pr.push(pr);
  ev(s, 'spawn', { p: i, kind: m.shot, x: pr.x, y: pr.y });
}

function launchVictim(v, face, lx, ly) {
  v.vx = face * lx; v.vy = ly; v.y = max(v.y, 0.02); v.jug++;
  set(v, 'fall');
}

// Resolves one contact. Returns 0 = whiff, 1 = hit, 2 = blocked, 3 = armoured.
function contact(s, ai, m, hx, hy, face, isShot) {
  const a = s.p[ai], vi = 1 - ai, v = s.p[vi];
  if (v.inv > 0 || DOWNED[v.st] || v.st === 'held' || v.st === 'grab') return 0;
  if (v.st === 'fall' && v.jug >= 5) return 0;
  if ((s.ph === 'ko' || s.ph === 'over') && vi === s.winner) return 0;

  if (s.ph === 'finish') {
    if (vi !== s.loser) return 0;
    v.stun = 0; launchVictim(v, face, 0.06, 0.1);
    ev(s, 'hit', { p: vi, x: hx, y: hy, pw: 3, d: 0 });
    s.stop = 12; s.result = 'ko'; s.ph = 'over'; s.pt = 0;
    return 1;
  }

  const guard = v.y <= 0 && ((v.st === 'guard' || (v.st === 'blk' && v.still === 0)) ? 1 : (v.st === 'guardc' || (v.st === 'blk' && v.still === 1)) ? 2 : 0);
  if (guard && !(guard === 1 && m.lv === 'l') && !(guard === 2 && m.lv === 'o')) {
    v.still = guard === 2 ? 1 : 0;
    set(v, 'blk'); v.stun = m.bs;
    v.vx = face * m.kb * 0.8;
    if (m.special) v.hp = max(1, v.hp - m.d * 0.18);
    v.mt = min(100, v.mt + 2.5); a.mt = min(100, a.mt + 1.5);
    if (!isShot && abs(v.x) > WALL - 0.3) a.vx = -face * m.kb * 0.9;
    s.stop = m.pw > 1 ? 5 : 3;
    ev(s, 'block', { p: vi, x: hx, y: hy, pw: m.pw });
    return 2;
  }

  const reeling = REEL[v.st];
  a.combo = reeling ? a.combo + 1 : 1;
  if (!reeling) { a.comboD = 0; v.jug = 0; }
  const scale = max(0.35, 1 - (a.combo - 1) * 0.11);
  const counter = v.st === 'atk' && v.con === 0;
  let d = m.d * ROSTER[a.c].dmg * scale * (counter ? 1.15 : 1);

  if (v.armor > 0 && v.st === 'atk') {
    v.armor--; v.hp = max(1, v.hp - d * 0.5);
    ev(s, 'armor', { p: vi, x: hx, y: hy, pw: m.pw });
    s.stop = 6;
    return 3;
  }
  v.hp -= d; a.comboD += d;
  a.mt = min(100, a.mt + d * 1.15 + 1.5); v.mt = min(100, v.mt + d * 0.95);
  v.armor = 0; v.mv = '';
  const air = v.y > 0;
  if (m.pull) {
    set(v, 'hook'); v.stun = 60; v.vy = 0; v.face = -face;
  } else if (m.hold) {
    if (air) launchVictim(v, face, 0.02, 0.07);
    else { set(v, 'root'); v.stun = m.hold; v.vx = 0; }
  } else if (m.launch) {
    const jf = air ? max(0.55, 0.9 - v.jug * 0.1) : 1;
    launchVictim(v, face, m.launch[0], m.launch[1] * jf);
  } else if (air) {
    launchVictim(v, face, 0.03, 0.078);
  } else {
    const low = m.lv === 'l' || (hy < 1.05 && m.lv === 'm');
    set(v, low ? 'hitl' : 'hit'); v.stun = m.hs + (counter ? 4 : 0);
    v.vx = face * m.kb;
    v.still = (v.still + 1) & 1;
  }
  if (!isShot && abs(v.x) > WALL - 0.3) a.vx = -face * m.kb * 0.8;
  s.stop = m.pw === 1 ? 5 : m.pw === 2 ? 8 : 12;
  ev(s, 'hit', { p: vi, x: hx, y: hy, pw: m.pw, d, lv: m.lv, mv: a.mv, counter, shot: isShot ? 1 : 0 });
  if (v.hp <= 0) ko(s, ai, vi);
  return 1;
}

function ko(s, ai, vi) {
  const v = s.p[vi], a = s.p[ai];
  v.hp = 0;
  if (s.ph !== 'fight') return;
  s.winner = ai; s.loser = vi; s.pt = 0;
  a.wins++;
  s.stop = max(s.stop, 16);
  if (a.wins >= s.need) { s.ph = 'finish'; ev(s, 'finish', { p: vi }); }
  else {
    s.ph = 'ko'; s.result = 'ko'; s.slow = 80;
    if (v.y <= 0) launchVictim(v, a.face, 0.05, 0.09);
    ev(s, 'ko', { p: vi, x: v.x });
  }
}

function hurt(v) {
  const low = v.st === 'crouch' || v.st === 'guardc' || (v.st === 'blk' && v.still === 1) || (v.st === 'atk' && v.mv && moveOfSafe(v).low);
  if (v.y > 0) return [v.y + 0.05, v.y + 1.55];
  return [0, low ? 1.18 : 1.82];
}
const NOMOVE = { s: 0, a: 0, r: 0, chain: {} };
function moveOfSafe(f) { return f.mv === 'super' ? SUPER : moveOf(f) || NOMOVE; }

function strike(s, i, m) {
  const a = s.p[i], v = s.p[1 - i], sc = ROSTER[a.c].scale;
  const x0 = a.x + a.face * m.box[0], x1 = a.x + a.face * m.box[1] * sc;
  const lo = min(x0, x1), hi = max(x0, x1);
  const [y0, y1] = hurt(v);
  const vb = 0.28;
  if (v.x + vb < lo || v.x - vb > hi) return 0;
  const b0 = a.y + m.box[2], b1 = a.y + m.box[3] * sc;
  if (b1 < y0 || b0 > y1) return 0;
  const hx = clamp(v.x - a.face * 0.16, lo, hi);
  const hy = clamp((max(b0, y0) + min(b1, y1)) / 2, 0.15, 3);
  return contact(s, i, m, hx, hy, a.face, false);
}

function startThrow(s, i, kind) {
  const a = s.p[i], v = s.p[1 - i];
  set(a, 'grab'); a.mv = kind; a.vx = 0;
  set(v, 'held'); v.mv = kind; v.vx = 0; v.vy = 0; v.y = 0; v.armor = 0;
  v.face = -a.face;
  const gap = 0.78;
  const nx = clamp(a.x + a.face * gap, -WALL, WALL);
  v.x = nx; a.x = nx - a.face * gap;
  ev(s, 'grab', { p: i });
}

function stepAttack(s, i, inp) {
  const f = s.p[i], o = s.p[1 - i], m = moveOfSafe(f), t = f.t;
  const end = m.s + m.a + m.r;
  const live = t >= m.s && t < m.s + m.a;

  // Kara throw: light punch and light kick pressed together.
  if ((f.mv === 'lp' || f.mv === 'lk') && t <= 4 && (inp & P) && (inp & K)) { set(f, 'atk'); f.mv = 'throw'; clearBuf(f); f.con = 0; return; }
  if (f.mv === 'throw') {
    if (t >= 4 && t <= 6 && grabbable(f, o, 1.05)) startThrow(s, i, 'throw');
    else if (t > 30) set(f, 'idle');
    return;
  }

  if (m.adv && t < m.s + m.a && f.y <= 0) f.x += f.face * m.adv * (t > m.s * 0.4 ? 1 : 0.3);

  if (f.mv === 'super') {
    if (live && !f.con) {
      const r = strikeSuper(s, i);
      if (r) f.con = r;
    }
  } else if (m.type === 'shot' || m.type === 'trap' || m.type === 'at') {
    if (t === m.s) {
      if (m.type === 'shot') {
        if (m.fan) { spawn(s, i, m, { y: 1.35, vy: 0.014 }); spawn(s, i, m, { y: 1.1 }); spawn(s, i, m, { y: 0.85, vy: -0.011 }); }
        else spawn(s, i, m, {});
      } else {
        for (const q of s.pr) if (q.o === i && q.k === m.shot) q.dead = 1;
        const x = m.type === 'at' ? o.x : f.x + f.face * m.at;
        spawn(s, i, m, { x: clamp(x, -WALL - 0.2, WALL + 0.2), y: 0, vx: 0, vy: 0 });
      }
    }
  } else if (m.type === 'tele') {
    f.inv = t < 22 ? 2 : f.inv;
    if (t === 16) {
      const side = o.x - f.face * 0.0 + f.face * 0.85;
      f.x = clamp(side, -WALL, WALL);
      f.face = o.x >= f.x ? 1 : -1;
      if (abs(f.x - o.x) < 0.5) f.x = o.x - f.face * 0.85;
    }
    if (live && !f.con) f.con = strike(s, i, m);
  } else if (m.type === 'rush') {
    if (live) {
      if (f.con !== 1 && f.con !== 2) f.vx = f.face * m.vx;
      else if (!m.pass) f.vx *= 0.7;
      if (!f.con) f.con = strike(s, i, m);
    } else f.vx *= 0.8;
    if (m.ghost && t > 4 && t < m.s + m.a) f.inv = max(f.inv, t < m.s ? 1 : 0);
    if (m.pass && t === m.s + m.a) f.face = o.x >= f.x ? 1 : -1;
  } else if (m.type === 'dive') {
    if (t === 4) { f.vy = m.rise; f.y = 0.01; f.vx = f.face * 0.02; }
    if (t === m.s + 4) { f.vx = f.face * m.vx; f.vy = m.vy; }
    if (t > m.s + 3 && f.y > 0 && !f.con) f.con = strike(s, i, m);
    if (t > m.s + 4 && f.y <= 0) { f.vx = 0; f.vy = 0; f.mv = ''; f.stun = m.r; set(f, 'land'); return; }
    return;
  } else if (m.type === 'cgrab') {
    if (live && grabbable(f, o, m.range)) { startThrow(s, i, f.mv); return; }
  } else if (live && !f.con) {
    f.con = strike(s, i, m);
  }

  if (f.st !== 'atk') return;
  if (m.air) { if (t >= end && f.y > 0) { /* hold until landing */ } return; }

  // Chains and special cancels once the strike has connected.
  if (f.con && f.con !== 3 && f.bufT && t >= m.s + 1 && t <= m.s + m.a + 12) {
    const b = f.buf;
    if (((b & (S | X)) || f.bufS) && m.sp) { if (tryAct(s, i, inp)) return; }
    const c = m.chain;
    const fwd = f.face > 0 ? R : L;
    let n = '';
    if (b & H) n = c.H; else if (b & W) n = (b & D) && c.W ? (m.low ? c.W : 'sweep') : (b & fwd) && c.W && !m.low ? 'knee' : c.W; else if (b & K) n = c.K; else if (b & P) n = c.P;
    if (n && (b & H) && (b & D)) n = 'upper';
    if (n) { startMove(s, i, n); return; }
  }
  if (t >= end) { f.mv = ''; set(f, m.low && inp & D ? 'crouch' : 'idle'); }
}

function grabbable(f, o, range) {
  return f.y <= 0 && o.y <= 0 && abs(o.x - f.x) <= range && (o.x - f.x) * f.face > -0.1 && !o.inv && (NEUTRAL[o.st] || o.st === 'atk' || o.st === 'blk' || o.st === 'land' || o.st === 'dash' || o.st === 'stag' || o.st === 'root');
}

function strikeSuper(s, i) {
  const r = strike(s, i, { ...SUPER, d: 4 });
  const v = s.p[1 - i];
  if (r === 1 && s.ph === 'fight') {
    s.cine = { t: 0, a: i };
    s.p[i].vx = 0; v.vx = 0; v.vy = 0; v.y = 0; set(v, 'held'); v.mv = 'super'; v.face = -s.p[i].face;
    const a = s.p[i];
    v.x = clamp(a.x + a.face * 1.0, -WALL, WALL); a.x = v.x - a.face * 1.0;
    set(a, 'grab'); a.mv = 'super';
    s.pr = [];
    ev(s, 'cine', { p: i });
  }
  return r;
}

export const SUPER_BEATS = [44, 92, 142], SUPER_END = 186;
function stepCine(s) {
  const c = s.cine, a = s.p[c.a], v = s.p[1 - c.a];
  c.t++; a.t++; v.t++;
  for (let n = 0; n < 3; n++) {
    if (c.t === SUPER_BEATS[n]) {
      const d = (n === 2 ? 12 : 8) * ROSTER[a.c].dmg;
      v.hp = max(0, v.hp - d); a.combo++; a.comboD += d;
      ev(s, 'bone', { p: 1 - c.a, n, bone: ROSTER[a.c].super.beats[n], x: v.x - a.face * 0.15, y: 1.3, pw: 3, d });
    }
  }
  if (c.t >= SUPER_END) {
    s.cine = null;
    a.mv = ''; set(a, 'idle'); v.mv = '';
    launchVictim(v, a.face, 0.075, 0.07); v.jug = 5;
    if (v.hp <= 0) ko(s, c.a, 1 - c.a);
  }
}

function finisherInput(w, press, held) {
  const q = ROSTER[w.c].finisher.in;
  return ((press & S) && (held & D)) || ((press & q.btn) && w.hist % q.mod === q.code);
}

const THROW_LEN = 46, THROW_HIT = 26;
function stepGrab(s, i, oi, inp, oinp) {
  const a = s.p[i], v = s.p[1 - i], t = a.t;
  if (a.mv === 'throw' && t < 10 && ((oinp & T) || ((oinp & P) && (oinp & K)))) {
    clearBuf(a); clearBuf(v);
    set(a, 'idle'); set(v, 'idle'); a.mv = v.mv = ''; a.vx = -a.face * 0.09; v.vx = a.face * 0.09;
    ev(s, 'tech', { x: (a.x + v.x) / 2, y: 1.3, p: i });
    return;
  }
  const sp = a.mv !== 'throw';
  if (t === THROW_HIT) {
    const d = (sp ? moveOf(a).d : 11) * ROSTER[a.c].dmg;
    v.hp -= d; a.combo = 1; a.comboD = d; a.mt = min(100, a.mt + 9); v.mt = min(100, v.mt + 7);
    v.mv = ''; v.jug = 5;
    launchVictim(v, a.face, sp ? 0.03 : 0.085, sp ? 0.1 : 0.075); v.jug = 5;
    s.stop = 9;
    ev(s, 'hit', { p: 1 - i, x: v.x, y: 1.1, pw: 3, d, mv: a.mv });
    if (v.hp <= 0) ko(s, i, 1 - i);
  }
  if (t >= THROW_LEN) { a.mv = ''; set(a, 'idle'); }
}

function stepShots(s) {
  for (const q of s.pr) {
    const m = ROSTER[s.p[q.o].c].moves[q.mv];
    q.t++; if (q.cd > 0) q.cd--;
    q.x += q.vx; q.y += q.vy;
    if (m.grav) { q.vy -= m.grav; if (q.y < 0.12) { q.dead = 1; ev(s, 'splash', { kind: q.k, x: q.x, y: 0.05 }); } }
    if (q.t > q.life || abs(q.x) > WALL + 1.6) q.dead = 1;
    if (q.dead || q.t < q.arm || q.cd) continue;
    const vi = 1 - q.o, v = s.p[vi];
    if (v.st === 'atk' && v.mv && moveOfSafe(v).ghost && v.t > 4 && v.t < 26) continue;
    const [y0, y1] = hurt(v);
    const ground = m.type === 'at' || m.type === 'trap';
    const b0 = ground ? 0 : q.y - m.h, b1 = ground ? m.h : q.y + m.h;
    if (abs(v.x - q.x) > m.w + 0.26 || b1 < y0 || b0 > y1) continue;
    const face = ground ? (s.p[q.o].x <= v.x ? 1 : -1) : q.face;
    const r = contact(s, q.o, { ...m, special: true }, v.x - face * 0.15, clamp(ground ? 0.5 : q.y, y0 + 0.1, y1 - 0.1), face, true);
    if (r) {
      q.hits--; q.cd = 9;
      if (q.hits <= 0) q.dead = ground ? 0 : 1;
      if (ground && q.hits <= 0) { q.hits = 0; q.arm = 99999; q.life = min(q.life, q.t + (m.hold || 22)); }
      if (r !== 1 && m.pull) q.dead = 1;
    }
  }
  for (let i = 0; i < s.pr.length; i++) for (let j = i + 1; j < s.pr.length; j++) {
    const a = s.pr[i], b = s.pr[j];
    if (a.o === b.o || a.dead || b.dead || !a.vx || !b.vx) continue;
    if (abs(a.x - b.x) < 0.4 && abs(a.y - b.y) < 0.6) { a.dead = b.dead = 1; ev(s, 'clash', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); }
  }
  if (s.pr.some((q) => q.dead)) s.pr = s.pr.filter((q) => !q.dead);
}

function control(s, i, inp, press) {
  const f = s.p[i], o = s.p[1 - i], c = ROSTER[f.c];
  f.t++;
  if (f.inv > 0) f.inv--;
  const fwd = f.face > 0 ? R : L, bwd = f.face > 0 ? L : R;
  const locked = (s.ph !== 'fight' && s.ph !== 'finish') || (s.ph === 'finish' && i === s.loser);
  const grounded = f.y <= 0;

  if (locked) { inp = 0; clearBuf(f); }

  if (NEUTRAL[f.st]) {
    f.face = o.x === f.x ? f.face : o.x > f.x ? 1 : -1;
    if (s.ph === 'finish' && i === s.loser) { set(f, 'dizzy'); f.vx = 0; return; }
    if (!locked && tryAct(s, i, inp)) { f.ddT = 0; return; }
    if (!locked && f.ddT > 0) { const fw = f.dd === fwd; f.ddT = 0; f.still = fw ? 1 : 0; f.vx = f.face * (fw ? 0.115 : -0.125); set(f, 'dash'); ev(s, 'dash', { p: i }); return; }
    let st = 'idle'; f.vx *= 0.6;
    if (inp & B) { st = inp & D ? 'guardc' : 'guard'; f.still = 0; }
    else if (inp & U) { set(f, 'pre'); f.tapD = inp & fwd ? 1 : inp & bwd ? -1 : 0; return; }
    else if (inp & D) st = 'crouch';
    else if (inp & fwd && !(inp & bwd)) { st = 'walkf'; f.vx = f.face * c.walk; }
    else if (inp & bwd && !(inp & fwd)) { st = 'walkb'; f.vx = -f.face * c.back; }
    if (st !== f.st) set(f, st);
    return;
  }

  switch (f.st) {
    case 'intro': case 'win': case 'ko': f.vx *= 0.8; break;
    case 'dizzy': f.vx = 0; break;
    case 'dash':
      f.vx *= 0.9;
      if (f.t > 5 && f.still && !locked && tryAct(s, i, inp)) return;
      if (f.t > (f.still ? 14 : 18)) set(f, 'idle');
      break;
    case 'pre':
      if (f.t >= 3) { f.vy = 0.137; f.y = 0.01; f.vx = f.tapD * f.face * c.jump; set(f, 'air'); ev(s, 'jump', { p: i }); }
      break;
    case 'air':
      if (!locked && f.bufT && !(f.buf & (S | T | X)) && f.y > 0.15) tryAct(s, i, inp);
      break;
    case 'land':
      f.vx *= 0.5;
      if (f.t >= f.stun) set(f, 'idle');
      break;
    case 'atk': stepAttack(s, i, inp); break;
    case 'blk':
      f.vx *= 0.84;
      if (f.t >= f.stun) { set(f, inp & B ? (inp & D ? 'guardc' : 'guard') : 'idle'); }
      else if (inp & B) f.still = inp & D ? 1 : 0;
      break;
    case 'hit': case 'hitl': case 'stag':
      f.vx *= 0.86;
      if (f.t >= f.stun) { set(f, s.ph === 'finish' && i === s.loser ? 'dizzy' : 'idle'); }
      break;
    case 'root':
      f.vx = 0;
      if (f.t >= f.stun) set(f, 'idle');
      break;
    case 'hook': {
      const dx = o.x + o.face * 0.95 - f.x;
      f.y = 0;
      if (abs(dx) < 0.22 || f.t > 50) { f.stun = 30; set(f, 'stag'); f.vx = 0; if (o.st === 'atk') { o.mv = ''; set(o, 'idle'); } }
      else f.x += clamp(dx, -0.19, 0.19);
      break;
    }
    case 'fall':
      break;
    case 'down':
      f.vx *= 0.82;
      if (f.t > 24) {
        if (f.hp <= 0 && !(s.ph === 'finish')) { set(f, 'ko'); }
        else if (s.ph !== 'over' && s.ph !== 'ko') { set(f, 'getup'); f.inv = 30; }
      }
      break;
    case 'getup':
      f.inv = 2;
      if (f.t > 20) { set(f, s.ph === 'finish' && i === s.loser ? 'dizzy' : 'idle'); f.inv = 5; f.jug = 0; }
      break;
  }
}

function physics(s, i) {
  const f = s.p[i];
  if (f.st === 'held' || f.st === 'hook') return;
  f.x += f.vx;
  if (f.y > 0) {
    f.y += f.vy;
    f.vy -= f.st === 'fall' ? GRAV * (1 + f.jug * 0.07) : GRAV;
    if (f.y <= 0) {
      f.y = 0; f.vy = 0;
      if (f.st === 'fall') { set(f, 'down'); f.vx *= 0.7; ev(s, 'thud', { p: i, x: f.x }); }
      else if (f.st === 'air' || (f.st === 'atk' && moveOfSafe(f).air)) { f.mv = ''; f.vx = 0; f.stun = 4; set(f, 'land'); ev(s, 'land', { p: i, x: f.x }); }
    }
  }
}

function bounds(s) {
  const [a, b] = s.p;
  const passing = (f) => f.st === 'atk' && f.mv && moveOfSafe(f).pass && f.t < 26;
  const solid = a.y < 0.95 && b.y < 0.95 && !DOWNED[a.st] && !DOWNED[b.st] && !passing(a) && !passing(b) && !(a.st === 'atk' && moveOfSafe(a).type === 'tele' && a.t < 17) && !(b.st === 'atk' && moveOfSafe(b).type === 'tele' && b.t < 17);
  const body = 0.62;
  const dx = b.x - a.x;
  if (solid && abs(dx) < body) {
    const dir = dx > 0 || (dx === 0 && a.face > 0) ? 1 : -1;
    const push = (body - abs(dx)) / 2;
    a.x -= dir * push; b.x += dir * push;
  }
  a.x = clamp(a.x, -WALL, WALL); b.x = clamp(b.x, -WALL, WALL);
  if (solid && abs(b.x - a.x) < body - 0.001) {
    const dir = b.x >= a.x ? 1 : -1;
    if (abs(a.x) >= WALL) b.x = a.x + dir * body; else if (abs(b.x) >= WALL) a.x = b.x - dir * body;
  }
  if (abs(b.x - a.x) > MAX_GAP) {
    const over = abs(b.x - a.x) - MAX_GAP, dir = b.x > a.x ? 1 : -1;
    const am = a.vx * dir < 0, bm = b.vx * dir > 0;
    if (am && !bm) a.x += dir * over; else if (bm && !am) b.x -= dir * over; else { a.x += dir * over / 2; b.x -= dir * over / 2; }
  }
}

function newRound(s) {
  s.round++; s.ph = 'intro'; s.pt = 0; s.clock = 99; s.ct = 0; s.pr = []; s.winner = s.loser = -1; s.result = '';
  for (let i = 0; i < 2; i++) {
    const o = s.p[i], n = mkFighter(o.c, i ? 1.7 : -1.7, i ? -1 : 1);
    n.wins = o.wins; n.mt = o.mt; n.pi = o.pi; n.st = 'idle'; n.hp = maxHp(s, i);
    s.p[i] = n;
  }
  ev(s, 'round', {});
}

export const INTRO_LEN = (round) => (round === 1 ? 150 : 100);

function endByClock(s) {
  const [a, b] = s.p, ra = a.hp / maxHp(s, 0), rb = b.hp / maxHp(s, 1);
  s.pt = 0; s.result = 'time';
  if (abs(ra - rb) < 0.0005) { s.ph = 'ko'; s.winner = s.loser = -1; s.result = 'draw'; ev(s, 'time', {}); return; }
  s.winner = ra > rb ? 0 : 1; s.loser = 1 - s.winner;
  s.p[s.winner].wins++;
  s.ph = s.p[s.winner].wins >= s.need ? 'over' : 'ko';
  ev(s, 'time', {});
}

function tap(f, i, press, inp) {
  for (const d of [L, R]) if (press & d) {
    if (f.tapT > 0 && f.dd === d) { f.ddT = 4; f.tapT = 0; } else { f.dd = d; f.tapT = 13; }
  }
  if (f.tapT > 0) f.tapT--;
  if (f.ddT > 0) f.ddT--;
  // Motion history: each new direction tap is appended as a base-8 digit, relative to facing.
  if (f.hT > 0 && --f.hT === 0) f.hist = 0;
  for (const d of [U, D, L, R]) if (press & d) {
    const code = d === U ? 4 : d === D ? 3 : (d === R) === (f.face > 0) ? 1 : 2;
    f.hist = (f.hist * 8 + code) % 4096; f.hT = 24;
  }
}

const SP = ['s1', 's2', 's3'];
function motion(f, press) {
  const sp = ROSTER[f.c].sp;
  for (const k of SP) { const q = sp[k].in; if ((press & q.btn) && f.hist % q.mod === q.code) return k; }
  return '';
}

export function step(s, i0, i1) {
  s.frame++; s.ev = [];
  const inp = [i0, i1], press = [0, 0];
  for (let i = 0; i < 2; i++) {
    const f = s.p[i];
    press[i] = inp[i] & ~f.pi; f.pi = inp[i];
    tap(f, i, press[i], inp[i]);
    const at = press[i] & ATTACKS;
    if (at) { f.buf = at | (inp[i] & (U | D | L | R)); f.bufT = 9; f.bufS = motion(f, at); }
    else if (f.bufT > 0 && s.stop === 0) { f.bufT--; if (!f.bufT) clearBuf(f); }
  }
  if (s.stop > 0) { s.stop--; return s; }
  if (s.slow > 0) { s.slow--; if (s.frame % 2) return s; }
  if (s.cine) { stepCine(s); return s; }
  s.pt++;

  if (s.ph === 'intro') {
    const n = INTRO_LEN(s.round);
    if (s.pt === n) { s.ph = 'fight'; s.pt = 0; for (const f of s.p) if (f.st === 'intro') set(f, 'idle'); ev(s, 'fight', {}); }
  } else if (s.ph === 'fight') {
    if (++s.ct >= TICK) { s.ct = 0; s.clock--; if (s.clock <= 0) endByClock(s); }
  } else if (s.ph === 'ko') {
    if (s.pt === 60 && s.winner >= 0) { const w = s.p[s.winner]; if (w.y <= 0) { set(w, 'win'); w.mv = ''; w.vx = 0; } }
    if (s.pt > 190) { newRound(s); return s; }
  } else if (s.ph === 'finish') {
    const v = s.p[s.loser], w = s.p[s.winner];
    if (v.st !== 'dizzy' && s.pt > 1) s.pt = 1;
    if (v.st === 'dizzy' && w.y <= 0 && finisherInput(w, press[s.winner], inp[s.winner]) && (NEUTRAL[w.st] || w.st === 'dash' || w.st === 'land')) {
      s.ph = 'finisher'; s.pt = 0; s.result = 'finisher'; s.pr = [];
      w.face = v.x >= w.x ? 1 : -1; v.face = -w.face;
      set(w, 'fin'); w.mv = ''; w.vx = 0; set(v, 'finv'); v.vx = 0;
      ev(s, 'finisher', { p: s.winner });
    } else if (s.pt > 330) { s.ph = 'over'; s.pt = 0; s.result = 'ko'; v.y = 0.02; v.vy = 0; v.vx = 0; set(v, 'fall'); ev(s, 'collapse', { p: s.loser }); }
  } else if (s.ph === 'finisher') {
    const w = s.p[s.winner], v = s.p[s.loser], fin = ROSTER[w.c].finisher;
    // Slide both into their marks, keeping the scene away from the walls.
    const mid = clamp((w.x + v.x) / 2, -4.5, 4.5);
    const tw = mid - w.face * fin.dist / 2, tv = mid + w.face * fin.dist / 2;
    w.x += clamp(tw - w.x, -0.12, 0.12); v.x += clamp(tv - v.x, -0.12, 0.12);
    w.t++; v.t++;
    if (s.pt >= fin.len) { s.ph = 'over'; s.pt = 0; }
    return s;
  } else if (s.ph === 'over') {
    if (s.winner >= 0) { const w = s.p[s.winner]; if (s.pt > 40 && w.y <= 0 && w.st !== 'win' && w.st !== 'fin') { set(w, 'win'); w.mv = ''; w.vx = 0; } }
    if (s.pt === 210) ev(s, 'matchend', { p: s.winner });
  }

  for (let i = 0; i < 2; i++) {
    const f = s.p[i];
    if (f.st === 'held') { f.t++; continue; }
    if (f.st === 'grab') { f.t++; stepGrab(s, i, 1 - i, inp[i], inp[1 - i]); continue; }
    if (f.st === 'fin' || f.st === 'finv') { f.t++; continue; }
    control(s, i, inp[i], press[i]);
  }
  physics(s, 0); physics(s, 1);
  stepShots(s);
  bounds(s);
  for (let i = 0; i < 2; i++) if (!REEL[s.p[1 - i].st] && s.p[1 - i].st !== 'held') { s.p[i].combo = 0; }
  return s;
}
