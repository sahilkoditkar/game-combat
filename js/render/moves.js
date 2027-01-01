// Recorded strikes: motion capture cut and fitted by tools/build_moves.py, replayed against the simulation's frame data.
import { POSE_SIZE, at, clamp, smooth, mix } from './rig.js';

const M = {}; let D = null, lo, span;
export async function loadMoves() {
  const [info, buf] = await Promise.all(['json', 'bin'].map(async (x) => { const r = await fetch(`models/moves.${x}`); if (!r.ok) throw new Error(`moves.${x}: ${r.status}`); return x === 'json' ? r.json() : r.arrayBuffer(); }));
  if (info.size !== POSE_SIZE) throw new Error('moves.bin does not match the rig'); D = new Uint16Array(buf); lo = info.lo; span = info.hi.map((h, i) => (h - lo[i]) / 65535); Object.assign(M, info.moves);
}
// Which recording each fighter uses, so that two fighters do not throw the same punch.
const STYLE = { orrin: '', sable: '.b', khepra: '.b', rusk: '.c', ilse: '', marek: '.c' }, MIXED = { sable: { hk: '' }, khepra: { lp: '.c', upper: '' }, ilse: { hk: '.b', hp: '.b', upper: '.b' }, marek: { lp: '', lk: '', hk: '' } };
export function moveFor(id, mv) { if (!D) return null; const k = mv + (MIXED[id]?.[mv] ?? STYLE[id] ?? ''); return M[k] ? k : M[mv] ? mv : null; }
function sample(out, [start, n], f) { f = clamp(f, 0, n - 1); const i = Math.min(Math.floor(f), n - 2), u = f - i, a = (start + i) * POSE_SIZE; for (let k = 0; k < POSE_SIZE; k++) out[k] = lo[k] + span[k] * (D[a + k] * (1 - u) + D[a + k + POSE_SIZE] * u); return out; }
// In a flying kick the other leg folds up under the body.
const FOLD = [-0.1, 0.56, -0.1, 10, -35];
function tuck(out, k) { const o = at('lf', 0); for (let i = 0; i < 5; i++) out[o + i] += (FOLD[i] - out[o + i]) * k; return out; }
// t counts simulation frames. The recorded impact lands on the first active frame; before it the clip runs up to three times
// real speed, through the hit it almost stops, and then it settles into the pose the fighter returns to.
export function playMove(out, name, m, t, from, to) {
  const c = M[name], I = c[2], n = c[1], lead = Math.min(I, Math.max(12, m.s * 2.4)), hold = m.a + Math.min(3, m.r * 0.15), e = m.s + hold, end = m.s + m.a + m.r, tail = Math.min(n - 1 - I - hold * 0.3, (end - e) * 2.2);
  if (t <= m.s) { const u = t / m.s; sample(out, c, I - lead + lead * Math.pow(u, 1.12)); const w = 1 - smooth(0, 0.5, u); if (m.air) tuck(out, u); return w > 0 ? mix(out, out, from, w) : out; }
  if (m.air) return tuck(sample(out, c, I + (t - m.s) * 0.1), 1);
  if (t <= e) return sample(out, c, I + (t - m.s) * 0.3);
  const v = clamp((t - e) / (end - e), 0, 1); sample(out, c, I + hold * 0.3 + tail * v); return mix(out, out, to, smooth(0.25, 1, v));
}
// The small weight shifts of a boxer between punches, added to a fighter's own stance. Feet stay planted.
const tmp = new Float32Array(POSE_SIZE), SWAY = [['o', 0], ['h', 0.55], ['hr', 0.45], ['c', 0.5], ['n', 0.4], ['l', 0.5], ['rh', 0.5]];
export function sway(out, time, k) {
  const c = D && M.bob; if (!c) return false; sample(tmp, c, (time * 60) % (c[1] - 1)); for (const [key, g] of SWAY) for (let i = 0; i < 3; i++) out[at(key, i)] += clamp(tmp[at(key, i)] * g, key === 'h' ? -0.05 : key === 'l' || key === 'rh' ? -0.07 : -9, key === 'h' ? 0.03 : key === 'l' || key === 'rh' ? 0.07 : 9) * k; return true;
}
