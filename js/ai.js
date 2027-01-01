// CPU opponent. Reads the same state a human sees (with a reaction delay) and answers with button presses.
import { ROSTER } from './roster.js';
import { U, D, L, R, P, H, K, W, B, S, T, X } from './sim.js';

// react: frames before it notices something. guard/punish/combo/special: how often it takes the right option.
export const LEVELS = [
  { name: 'Novice', react: 24, guard: 0.22, punish: 0.2, combo: 0.15, press: 0.35, idle: 26, aa: 0.1, sup: 0.2, fin: 0.3, tech: 0.05 },
  { name: 'Warrior', react: 17, guard: 0.48, punish: 0.45, combo: 0.45, press: 0.55, idle: 15, aa: 0.35, sup: 0.5, fin: 0.6, tech: 0.2 },
  { name: 'Champion', react: 12, guard: 0.7, punish: 0.7, combo: 0.75, press: 0.7, idle: 8, aa: 0.6, sup: 0.8, fin: 0.85, tech: 0.45 },
  { name: 'Executioner', react: 8, guard: 0.86, punish: 0.9, combo: 0.95, press: 0.82, idle: 3, aa: 0.82, sup: 1, fin: 1, tech: 0.7 },
];

const F = 1 << 20, BK = 1 << 21; // relative directions, resolved against facing at the last moment
const abs = Math.abs;

export class CPU {
  constructor(i, level) { this.i = i; this.lv = LEVELS[level]; this.q = []; this.seen = -1; this.wait = 0; }

  // Queue entries are [mask, frames].
  do(...steps) { this.q = steps.map((s) => [...s]); }

  think(s) {
    const me = s.p[this.i], op = s.p[1 - this.i];
    if (!this.q.length) this.decide(s, me, op);
    else this.interrupt(s, me, op);
    let m = 0;
    if (this.q.length) {
      m = this.q[0][0];
      if (--this.q[0][1] <= 0) this.q.shift();
    }
    const fwd = me.face > 0 ? R : L, bwd = me.face > 0 ? L : R;
    return (m & 0xfffff) | (m & F ? fwd : 0) | (m & BK ? bwd : 0);
  }

  chance(p) { return Math.random() < p; }

  threat(s, me, op) {
    const dist = abs(op.x - me.x);
    if (op.st === 'atk' && op.mv) {
      const m = op.mv === 'super' ? { s: 12, a: 9, box: [0, 2.6] } : ROSTER[op.c].moves[op.mv];
      if (m && op.t >= Math.min(this.lv.react, m.s - 1) && op.t <= m.s + m.a) {
        const reach = m.type === 'rush' || m.type === 'dive' ? 3.4 : m.box ? m.box[1] + 0.55 : m.type === 'cgrab' ? 1.3 : 0;
        if (dist < reach) return { lv: m.lv || 'm', id: `${op.mv}:${s.frame - op.t}`, grab: m.type === 'cgrab' || op.mv === 'throw' };
      }
    }
    for (const q of s.pr) {
      if (q.o === this.i) continue;
      const m = ROSTER[op.c].moves[q.mv];
      const d = abs(q.x - me.x);
      const ground = m.type === 'at' || m.type === 'trap';
      if (ground ? d < 0.8 && q.t > this.lv.react - 4 && q.hits > 0 : d < abs(q.vx) * 14 + 0.5 && (me.x - q.x) * q.vx > 0) return { lv: m.lv, id: 'pr' + q.id, shot: true, ground };
    }
    return null;
  }

  interrupt(s, me, op) {
    const th = this.threat(s, me, op);
    if (!th || th.id === this.seen) return;
    this.seen = th.id;
    if (this.chance(this.lv.guard)) this.defend(th);
  }

  defend(th) {
    if (th.grab) return this.do([U | BK, 4], [0, 12]);
    if (th.shot && this.chance(0.3)) return this.do(th.ground ? [BK, 16] : [U | F, 4], [0, 10]);
    const low = th.lv === 'l';
    this.do([B | (low ? D : 0), th.shot ? 22 : 16]);
  }

  decide(s, me, op) {
    const lv = this.lv, dist = abs(op.x - me.x), c = ROSTER[me.c];
    if (s.ph === 'finish' && s.winner === this.i) {
      if (op.st !== 'dizzy') return this.do([0, 10]);
      if (this.fin === undefined) this.fin = this.chance(lv.fin);
      if (this.fin) return this.do([0, 30], [D, 3], [D | S, 3], [0, 20]);
      return dist > 1.1 ? this.do([F, 8]) : this.do([0, 20], [D, 2], [D | H, 3], [0, 40]);
    }
    if (s.ph !== 'fight') return;
    if (me.st === 'held' && this.chance(lv.tech * 0.25)) return this.do([T, 2], [0, 6]);

    const th = this.threat(s, me, op);
    if (th && th.id !== this.seen) { this.seen = th.id; if (this.chance(lv.guard)) return this.defend(th); }
    if (me.st === 'blk') return this.do([B | (this.chance(0.5) ? D : 0), 8]);
    if (me.y > 0) { if (op.y < 1 && dist < 1.5 && me.vy < 0.02) return this.do([K, 2], [0, 6]); return; }

    const down = op.st === 'down' || op.st === 'getup' || op.st === 'ko';
    if (down) {
      if (dist < 1.3) return this.do([BK, 8]);
      if (this.chance(0.25) && c.sp.s3.type === 'trap') return this.do([D, 2], [D | S, 3], [0, 20]);
      return this.do([this.chance(0.5) ? 0 : F, 12]);
    }

    // Anti-air.
    if (op.y > 0.3 && op.st !== 'fall' && dist < 1.5 && op.vy < 0.03) {
      if (this.chance(lv.aa)) return this.do([D, 1], [D | H, 3], [0, 10]);
      if (this.chance(lv.guard)) return this.do([B, 16]);
    }
    // Juggles.
    if (op.st === 'fall' && op.jug < 4 && dist < 1.4 && op.y > 0.25 && op.y < 1.3 && this.chance(lv.combo * 0.6)) {
      return this.do([P, 2], [0, 5], [P, 2], [0, 6], [F | S, 3], [0, 12]);
    }
    if ((op.st === 'stag' || op.st === 'root') && dist < 2.4) {
      if (dist > 0.95) return this.do([F, 3]);
      return this.chance(lv.combo) ? this.do([D, 1], [D | H, 3], [0, 30]) : this.combo(lv);
    }
    // Punish recovery.
    const om = op.st === 'atk' && op.mv && op.mv !== 'super' && op.mv !== 'throw' ? ROSTER[op.c].moves[op.mv] : null;
    if (om && op.t > om.s + om.a + 2 && dist < 2.2 && this.chance(lv.punish)) {
      if (me.mt >= 100 && dist < 2 && this.chance(lv.sup)) return this.do([X, 3], [0, 30]);
      if (dist > 1.15) return this.do([F, 2], [0, 2], [F, 2], [0, 4], [P, 2], [0, 6], [P, 2], [0, 6], [H, 2], [0, 14]);
      return this.combo(lv);
    }

    if (!this.chance(lv.press)) return this.do([this.chance(0.5) ? (this.chance(0.6) ? F : BK) : B, 6 + Math.random() * lv.idle], [0, 2 + Math.random() * lv.idle]);

    if (dist < 1.2) {
      const r = Math.random();
      if (me.mt >= 100 && r < 0.3 * lv.sup) return this.do([X, 3], [0, 30]);
      if (r < 0.16 && dist < 1.05) return this.do([T, 3], [0, 30]);
      if (r < 0.24 && c.sp.s3.type === 'cgrab') return this.do([D, 2], [D | S, 3], [0, 30]);
      if (r < 0.62) return this.combo(lv);
      if (r < 0.72) return this.do([D, 2], [D | K, 3], [0, 8], [D | W, 3], [0, 20]);
      if (r < 0.8) return this.do([F, 2], [F | H, 3], [0, 26]);
      if (r < 0.87) return this.do([D, 2], [D | W, 3], [0, 24]);
      return this.do([BK, 10]);
    }
    if (dist < 2.4) {
      const r = Math.random();
      if (r < 0.3) return this.do([F, 10]);
      if (r < 0.42) return this.do([F, 2], [0, 2], [F, 2], [0, 8], [K, 2], [0, 8], [W, 2], [0, 20]);
      if (r < 0.56) return this.do([U | F, 4], [0, 16], [W, 3], [0, 12], [P, 2], [0, 6], [P, 2], [0, 6], [H, 2], [0, 10]);
      if (r < 0.7) return this.do([F, 2], [F | S, 3], [0, 30]);
      if (r < 0.8 && c.sp.s3.type !== 'cgrab') return this.do([D, 2], [D | S, 3], [0, 30]);
      if (r < 0.9) return this.do([F, 4], [W, 3], [0, 24]);
      return this.do([BK, 12]);
    }
    const r = Math.random();
    if (r < 0.4) return this.do([S, 3], [0, 30]);
    if (r < 0.5 && (c.sp.s3.type === 'at' || c.sp.s2.type === 'tele')) return this.do(c.sp.s2.type === 'tele' && this.chance(0.5) ? [F | S, 3] : [D | S, 3], [0, 34]);
    if (r < 0.75) return this.do([F, 2], [0, 2], [F, 2], [0, 14]);
    if (r < 0.85) return this.do([U | F, 4], [0, 26]);
    return this.do([F, 20]);
  }

  combo(lv) {
    if (!this.chance(lv.combo)) return this.chance(0.5) ? this.do([P, 2], [0, 7], [P, 2], [0, 18]) : this.do([K, 2], [0, 24]);
    const r = Math.random();
    if (r < 0.35) return this.do([P, 2], [0, 7], [P, 2], [0, 8], [H, 2], [0, 12], [F, 1], [F | S, 3], [0, 30]);
    if (r < 0.6) return this.do([P, 2], [0, 7], [K, 2], [0, 11], [W, 2], [0, 26]);
    if (r < 0.8) return this.do([P, 2], [0, 7], [P, 2], [0, 8], [F, 1], [F | W, 2], [0, 18], [P, 2], [0, 8], [F | S, 3], [0, 24]);
    return this.do([D, 2], [D | K, 2], [0, 9], [D, 1], [D | H, 2], [0, 30]);
  }
}
