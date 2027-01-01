import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, step, clone, hash, maxHp, WALL, U, D, L, R, P, H, K, W, B, S, T, X } from '../js/sim.js';
import { ROSTER } from '../js/roster.js';
import { CPU } from '../js/ai.js';

const run = (s, seq) => { const evs = []; for (const [a, b, n] of seq) for (let i = 0; i < n; i++) { step(s, a, b); evs.push(...s.ev); } return evs; };
const fight = (c0 = 0, c1 = 1, gap = 0.9) => { const s = newMatch({ c0, c1 }); run(s, [[0, 0, 160]]); s.p[0].x = -gap / 2; s.p[1].x = gap / 2; return s; };

test('every pairing plays to a finished match and stays sane', () => {
  const seen = { moves: new Set(), results: {} };
  let frames = 0, n = 0;
  for (let a = 0; a < ROSTER.length; a++) for (let b = 0; b < ROSTER.length; b++) for (const lv of [1, 3]) {
    const s = newMatch({ c0: a, c1: b }), A = new CPU(0, lv), C = new CPU(1, lv);
    let done = false;
    for (let f = 0; f < 60 * 400 && !done; f++) {
      step(s, A.think(s), C.think(s));
      for (const e of s.ev) { if (e.k === 'matchend') done = true; if (e.k === 'move') seen.moves.add(ROSTER[s.p[e.p].c].id + ':' + e.mv); }
      for (const p of s.p) {
        assert.ok(Number.isFinite(p.x + p.y + p.hp + p.vx + p.vy), 'finite');
        assert.ok(Math.abs(p.x) <= WALL + 0.01 && p.y >= 0 && p.y < 4, `in bounds ${p.x} ${p.y} ${p.st}`);
        assert.ok(p.hp >= 0);
      }
      frames++;
    }
    assert.ok(done, `match ${a} v ${b} never ended: ${s.ph} ${s.pt} ${s.p[0].st}/${s.p[1].st}`);
    seen.results[s.result] = (seen.results[s.result] || 0) + 1; n++;
  }
  console.log(`  avg match ${(frames / n / 60).toFixed(0)}s`, seen.results);
  for (const c of ROSTER) for (const m of ['s1', 's2', 's3', 'upper', 'lp', 'hk']) assert.ok(seen.moves.has(`${c.id}:${m}`), `${c.id} never used ${m}`);
});

test('clone + replay is bit identical', () => {
  const s = newMatch({ c0: 2, c1: 5 }), A = new CPU(0, 3), C = new CPU(1, 2), log = [];
  let snap, h = [];
  for (let f = 0; f < 4000; f++) {
    if (f === 700) snap = clone(s);
    const i = [A.think(s), C.think(s)]; log.push(i); step(s, ...i);
    if (f >= 700) h.push(hash(s));
  }
  for (let f = 700; f < 4000; f++) { step(snap, ...log[f]); assert.equal(hash(snap), h[f - 700], `frame ${f}`); }
});

test('jab chain combos and blocks work', () => {
  const s = fight();
  const ev = run(s, [[P, 0, 2], [0, 0, 8], [P, 0, 2], [0, 0, 9], [H, 0, 2], [0, 0, 20]]);
  assert.equal(ev.filter((e) => e.k === 'hit').length, 3);
  const s2 = fight();
  const e2 = run(s2, [[0, B, 3], [P, B, 2], [0, B, 20]]);
  assert.equal(e2.filter((e) => e.k === 'block').length, 1); assert.equal(s2.p[1].hp, maxHp(s2, 1));
});

test('low beats standing block, overhead beats crouching block', () => {
  let s = fight(); assert.ok(run(s, [[0, B, 3], [D, B, 2], [D | W, B, 3], [0, B, 30]]).some((e) => e.k === 'hit'));
  s = fight(); assert.ok(run(s, [[0, B | D, 3], [D, B | D, 2], [D | W, B | D, 3], [0, B | D, 30]]).every((e) => e.k !== 'hit'));
  s = fight(); assert.ok(run(s, [[0, B | D, 3], [R | H, B | D, 3], [0, B | D, 30]]).some((e) => e.k === 'hit'));
});

test('throws beat block and can be teched', () => {
  let s = fight(); let e = run(s, [[0, B, 3], [T, B, 2], [0, B, 60]]);
  assert.ok(e.some((x) => x.k === 'grab') && e.some((x) => x.k === 'hit'));
  s = fight(); e = run(s, [[T, 0, 2], [0, 0, 5], [0, T, 2], [0, 0, 60]]);
  assert.ok(e.some((x) => x.k === 'tech') && !e.some((x) => x.k === 'hit'));
  s = fight(); assert.ok(run(s, [[P | K, 0, 3], [0, 0, 20]]).some((x) => x.k === 'grab'), 'front punch + front kick throws');
});

const DIRS = { F: R, B: L, D, U }, BTN = { 1: P, 2: H, 3: K, 4: W };
const motionSeq = (cmd, flip) => {
  const m = (d) => (flip ? { F: L, B: R, D, U }[d] : DIRS[d]);
  const out = []; for (const d of cmd.slice(0, -1)) out.push([m(d), 3], [0, 2]);
  out.push([BTN[cmd.at(-1)], 3]); return out;
};
test('every special comes out from its command motion, facing either way', () => {
  ROSTER.forEach((c, i) => {
    for (const k of ['s1', 's2', 's3']) for (const flip of [false, true]) {
      const s = fight(i, 0, 3); if (flip) { s.p[0].x = 1.5; s.p[1].x = -1.5; run(s, [[0, 0, 3]]); }
      const e = run(s, [...motionSeq(c.sp[k].cmd, flip).map(([m, n]) => [m, 0, n]), [0, 0, 5]]);
      assert.ok(e.some((x) => x.k === 'move' && x.p === 0 && x.mv === k), `${c.id} ${k} flip=${flip}: ${e.map((x) => x.mv || x.k)}`);
    }
  });
});

test('super needs full meter, plays its cinematic and deals damage', () => {
  const s = fight(); let e = run(s, [[X, 0, 3], [0, 0, 20]]); assert.ok(!e.some((x) => x.k === 'super'));
  s.p[0].mt = 100; e = run(s, [[X, 0, 3], [0, 0, 300]]);
  assert.equal(e.filter((x) => x.k === 'bone').length, 3); assert.ok(s.p[1].hp < 75, String(s.p[1].hp)); assert.equal(s.cine, null);
});

test('finisher input works for every fighter, motion and shortcut', () => {
  ROSTER.forEach((c, i) => {
    for (const easy of [false, true]) {
      const s = fight(i, 0); s.p[0].wins = 1; s.p[1].hp = 1;
      run(s, [[P, 0, 2], [0, 0, 80]]);
      assert.equal(s.ph, 'finish'); assert.equal(s.p[1].st, 'dizzy');
      run(s, easy ? [[D, 0, 2], [D | S, 0, 2], [0, 0, 5]] : motionSeq(c.finisher.cmd).map(([m, n]) => [m, 0, n]));
      assert.equal(s.ph, 'finisher', `${c.id} easy=${easy}`);
      const e = run(s, [[0, 0, 700]]); assert.ok(e.some((x) => x.k === 'matchend')); assert.equal(s.result, 'finisher');
    }
  });
});
