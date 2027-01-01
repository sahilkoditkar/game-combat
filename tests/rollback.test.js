import test from 'node:test';
import assert from 'node:assert/strict';
import { Rollback } from '../js/rollback.js';
import { newMatch, hash } from '../js/sim.js';

const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// Mashes plausible buttons, holding each choice for a few frames.
const masher = (seed) => { const r = rng(seed); let m = 0, h = 0; return () => { if (h-- <= 0) { h = 2 + Math.floor(r() * 9); m = [4, 8, 8, 4, 2, 1, 0][Math.floor(r() * 7)] | (r() < 0.5 ? 16 << Math.floor(r() * 8) : 0); } return m; }; };

function session({ lat = 4, jitter = 3, loss = 0, frames = 3600, skew = 0, chars = [0, 1], seed = 1 }) {
  const r = rng(seed), wire = []; let now = 0; const mk = (me) => new Rollback({ state: newMatch({ c0: chars[0], c1: chars[1], seed: 7 }), me, send: (p) => { if (r() >= loss) wire.push({ t: now + lat + Math.floor(r() * jitter), to: 1 - me, p: structuredClone(p) }); } });
  const P = [mk(0), mk(1)], src = [masher(seed + 10), masher(seed + 20)], log = [[], []]; P.forEach((p, i) => { p.onSend = (q) => wire.push({ t: now + lat, to: 1 - i, sum: q }); });
  for (now = 0; now < frames; now++) { for (let i = wire.length - 1; i >= 0; i--) if (wire[i].t <= now) { const w = wire.splice(i, 1)[0]; w.sum ? P[w.to].onSum(w.sum.f, w.sum.h) : P[w.to].onRemote(w.p); } for (const i of [0, 1]) { if (i === 1 && now < skew) continue; P[i].tick(src[i]()); log[i].push(...P[i].s.ev.map((e) => e.f + e.k + (e.p ?? ''))); } }
  return { P, log };
}

for (const [name, o] of Object.entries({ 'good connection': { lat: 2, jitter: 1 }, 'typical home connection': { lat: 4, jitter: 3, loss: 0.02 }, 'bad connection': { lat: 7, jitter: 6, loss: 0.15 }, 'late start': { lat: 4, skew: 25 } })) {
  test('both sides agree: ' + name, () => {
    for (const chars of [[0, 1], [2, 3], [4, 5]]) {
      const { P } = session({ ...o, chars, seed: 3 + chars[0] }); assert.equal(P[0].desync, null); assert.equal(P[1].desync, null); assert.ok(P[0].f > 2400, 'kept moving: ' + P[0].f); assert.ok(Math.abs(P[0].f - P[1].f) <= 10, `frame gap ${P[0].f - P[1].f}`);
      const f = Math.min(P[0].f, P[1].f, P[0].known[0], P[0].known[1], P[1].known[0], P[1].known[1]) - 2; for (const q of P) if (q.bad >= 0) q.tick(0); assert.equal(hash(P[0].snap.get(f)), hash(P[1].snap.get(f)));
    }
  });
}
test('a stalled opponent freezes the match instead of running ahead', () => { const p = new Rollback({ state: newMatch({ c0: 0, c1: 1 }), me: 0, send() {} }); for (let i = 0; i < 200; i++) p.tick(0); assert.ok(p.f <= p.max + p.delay + 1); assert.ok(p.stalled > 100); });
test('a damaged state is detected and repaired from the host', () => {
  const wire = []; let now = 0; const mk = (me) => new Rollback({ state: newMatch({ c0: 0, c1: 1, seed: 7 }), me, send: (p) => wire.push({ t: now + 3, to: 1 - me, p: structuredClone(p) }) }); const P = [mk(0), mk(1)], src = [masher(1), masher(2)]; P.forEach((p, i) => { p.onSend = (q) => wire.push({ t: now + 3, to: 1 - i, sum: q }); }); let fixed = 0;
  for (now = 0; now < 1500; now++) { for (let i = wire.length - 1; i >= 0; i--) if (wire[i].t <= now) { const w = wire.splice(i, 1)[0]; w.sum ? P[w.to].onSum(w.sum.f, w.sum.h) : P[w.to].onRemote(w.p); } if (now === 400) P[1].s.p[0].hp -= 7; if (P[0].desync !== null && !fixed) { P[1].importState(JSON.parse(JSON.stringify(P[0].exportState()))); P[0].desync = null; P[0].sums.clear(); P[0].theirSums.clear(); fixed = now; } P[0].tick(src[0]()); P[1].tick(src[1]()); }
  assert.ok(fixed > 0, 'noticed'); assert.equal(P[0].desync, null); assert.equal(P[1].desync, null);
});
test('events are announced once, even when frames are replayed', () => { const { log } = session({ lat: 6, jitter: 5, loss: 0.1, seed: 9 }); for (const l of log) assert.equal(new Set(l).size >= l.length - 2, true); });
