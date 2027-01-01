// Rollback netcode. Both machines run the same deterministic simulation. Each one applies its own input at once,
// guesses the other player's (last known buttons), and when the real input arrives and differs, rewinds and replays.
import { step, clone, hash } from './sim.js';

const N = 64;
export class Rollback {
  constructor({ state, me, send, delay = 2, max = 9 }) {
    this.s = state; this.me = me; this.send = send; this.delay = delay; this.max = max; this.f = 0;
    this.inp = [new Map(), new Map()]; this.known = [delay - 1, delay - 1]; for (const m of this.inp) for (let i = 0; i < delay; i++) m.set(i, 0);
    this.used = new Map(); this.snap = new Map(); this.bad = -1; this.acked = -1; this.theirF = 0; this.adv = 0; this.theirAdv = 0; this.seen = new Map(); this.stalled = 0; this.skipT = 0; this.rolls = 0; this.maxRoll = 0; this.sums = new Map(); this.theirSums = new Map(); this.desync = null; this.sentSum = 0;
  }
  // arr: inputs starting at frame f0. fr: the sender's current frame. ack: highest frame of ours they hold.
  onRemote({ f0, a, fr, ack, adv }) {
    const r = 1 - this.me; if (fr > this.theirF) { this.theirF = fr; this.adv = this.f - fr; this.theirAdv = adv; } if (ack > this.acked) this.acked = ack;
    for (let i = 0; i < a.length; i++) { const f = f0 + i; if (f !== this.known[r] + 1) continue; this.known[r] = f; this.inp[r].set(f, a[i]); if (f < this.f && this.used.get(f) !== a[i] && (this.bad < 0 || f < this.bad)) this.bad = f; }
  }
  onSum(f, h) { this.theirSums.set(f, h); this.compare(f); }
  compare(f) { const a = this.sums.get(f), b = this.theirSums.get(f); if (a === undefined || b === undefined) return; this.sums.delete(f); this.theirSums.delete(f); if (a !== b && this.desync === null) this.desync = f; }
  packet() { const m = this.inp[this.me], f0 = Math.max(0, this.acked + 1), a = []; for (let f = f0; f <= this.known[this.me] && a.length < 48; f++) a.push(m.get(f)); return { f0, a, fr: this.f, ack: this.known[1 - this.me], adv: this.adv }; }

  one(events) {
    const f = this.f, r = 1 - this.me, v = this.inp[r].get(f) ?? this.inp[r].get(this.known[r]) ?? 0, mine = this.inp[this.me].get(f) ?? 0; this.used.set(f, v); this.snap.set(f, clone(this.s)); this.snap.delete(f - N);
    step(this.s, this.me ? v : mine, this.me ? mine : v);
    // An event seen once is never replayed, even if the frame is simulated again.
    for (const e of this.s.ev) { const k = e.f + '|' + e.k + '|' + (e.p ?? '') + '|' + (e.mv ?? ''); if (this.seen.has(k)) continue; this.seen.set(k, f); events.push(e); } this.f++;
  }
  // Runs at 60 Hz. Returns true if the picture moved on.
  tick(local) {
    const r = 1 - this.me, ev = [];
    if (this.bad >= 0) { const to = this.f, from = this.bad; this.bad = -1; this.rolls++; this.maxRoll = Math.max(this.maxRoll, to - from); this.s = clone(this.snap.get(from)); this.f = from; while (this.f < to) this.one(ev); }
    // Too far ahead of confirmed input: wait rather than guess further.
    if (this.f - this.known[r] > this.max) { this.stalled++; this.send(this.packet()); this.s.ev = ev; return ev.length > 0; }
    this.stalled = 0;
    // The side that is running ahead gives up a frame now and then until both agree.
    const lead = (this.adv - this.theirAdv) / 2; if (this.skipT > 0) this.skipT--; if (lead >= 1 && this.skipT === 0 && this.f > 30) { this.skipT = lead > 3 ? 3 : 12; this.send(this.packet()); this.s.ev = ev; return ev.length > 0; }
    const lf = this.f + this.delay; if (this.known[this.me] < lf) { for (let q = this.known[this.me] + 1; q <= lf; q++) this.inp[this.me].set(q, local); this.known[this.me] = lf; }
    this.one(ev); this.send(this.packet()); this.s.ev = ev; this.sum(); this.prune(); return true;
  }
  sum() { const conf = Math.min(this.known[0], this.known[1], this.f - 1); const f = Math.floor(conf / 60) * 60; if (f > this.sentSum && this.snap.has(f) && this.bad < 0) { this.sentSum = f; const h = hash(this.snap.get(f)); this.sums.set(f, h); this.onSend?.({ f, h }); this.compare(f); } }
  // Full-state repair, sent by the host if checksums ever disagree.
  exportState() { const f = Math.max(0, Math.min(this.known[0], this.known[1], this.f - 1)); return { f, s: clone(this.snap.get(f) || this.s) }; }
  importState({ f, s }) { const to = Math.max(this.f, f), known = this.known[1 - this.me]; if (f > known + 1) return; this.s = clone(s); this.f = f; this.bad = -1; const ev = []; while (this.f < to) this.one(ev); this.s.ev = []; this.sums.clear(); this.theirSums.clear(); this.desync = null; }
  prune() { const k = this.f - N * 2; if (k < 0) return; for (const m of this.inp) m.delete(k); this.used.delete(k); if (this.f % 120 === 0) for (const [q, f] of this.seen) if (f < k) this.seen.delete(q); }
}
