// Fighter and move data. Pure data: shared by the simulation, the CPU, the HUD and the renderer.
// Units are metres and 60 Hz frames. box = [near, far, bottom, top] in front of the fighter.
// lv: h = high (whiffs on crouchers), m = mid, l = low (must crouch-block), o = overhead (must stand-block)

const N = (o) => ({ bs: 12, hs: 16, kb: 0.05, pw: 1, chain: {}, sp: true, ...o });

export const NORMALS = {
  lp:  N({ s: 6,  a: 3, r: 9,  d: 3.5, box: [0.1, 1.08, 1.25, 1.7], lv: 'h', hs: 17, kb: 0.03, chain: { P: 'lp2', K: 'lk', H: 'hp', W: 'hk' } }),
  lp2: N({ s: 6,  a: 3, r: 12, d: 3.5, box: [0.1, 1.12, 1.15, 1.7], lv: 'h', hs: 18, kb: 0.035, adv: 0.02, chain: { H: 'hp', K: 'lk', W: 'hk' } }),
  hp:  N({ s: 11, a: 3, r: 18, d: 8,   box: [0.1, 1.28, 1.0, 1.65], lv: 'm', hs: 24, bs: 16, kb: 0.085, pw: 2, adv: 0.03 }),
  lk:  N({ s: 9,  a: 3, r: 13, d: 5,   box: [0.1, 1.28, 0.7, 1.3], lv: 'm', hs: 19, kb: 0.05, adv: 0.015, chain: { W: 'hk', H: 'hp' } }),
  hk:  N({ s: 13, a: 4, r: 20, d: 10,  box: [0.1, 1.42, 1.1, 1.8], lv: 'h', hs: 28, bs: 18, kb: 0.1, pw: 2, launch: [0.07, 0.085], adv: 0.025, sp: false }),
  ohp: N({ s: 18, a: 3, r: 20, d: 9,   box: [0.1, 1.25, 0.4, 1.9], lv: 'o', hs: 26, bs: 16, kb: 0.06, pw: 2, adv: 0.035 }),
  knee:N({ s: 10, a: 4, r: 17, d: 7,   box: [0.0, 0.95, 0.7, 1.4], lv: 'm', hs: 24, kb: 0.03, pw: 2, launch: [0.022, 0.125], adv: 0.03 }),
  dlp: N({ s: 6,  a: 3, r: 9,  d: 3,   box: [0.1, 1.05, 0.7, 1.15], lv: 'm', hs: 16, kb: 0.03, low: true, chain: { P: 'dlp', K: 'dlk', H: 'upper' } }),
  dlk: N({ s: 7,  a: 3, r: 12, d: 4,   box: [0.1, 1.22, 0.0, 0.5], lv: 'l', hs: 17, kb: 0.04, low: true, chain: { W: 'sweep', H: 'upper' } }),
  upper:N({ s: 8, a: 5, r: 24, d: 13,  box: [-0.1, 0.98, 0.7, 2.3], lv: 'm', hs: 30, bs: 20, kb: 0.05, pw: 3, launch: [0.035, 0.16], adv: 0.02, sp: false }),
  sweep:N({ s: 12, a: 4, r: 21, d: 7,  box: [0.1, 1.42, 0.0, 0.45], lv: 'l', hs: 24, bs: 14, kb: 0.06, pw: 2, launch: [0.04, 0.06], low: true, sp: false }),
  jp:  N({ s: 7,  a: 9, r: 6,  d: 7,   box: [-0.05, 0.98, -0.2, 1.1], lv: 'o', hs: 22, bs: 14, kb: 0.05, pw: 2, air: true, sp: false }),
  jk:  N({ s: 7,  a: 11, r: 6, d: 8,   box: [-0.05, 1.15, -0.3, 0.95], lv: 'o', hs: 22, bs: 14, kb: 0.07, pw: 2, air: true, sp: false }),
};

// type: shot (projectile), rush (dash strike), tele, dive, hit (stationary strike), at (erupts at the opponent), trap, cgrab
export const ROSTER = [
  {
    id: 'orrin', name: 'Orrin', title: 'the Bell-Warden', accent: '#e0a23c', dark: '#3a2710',
    bio: 'Rang the hour of every execution for thirty years. Then they rang it for him.',
    hp: 104, walk: 0.034, back: 0.027, jump: 0.056, dmg: 1.04, scale: 1.02, stats: [4, 3, 4],
    sp: {
      s1: { name: 'Toll', cmd: 'DF1', type: 'shot', s: 15, a: 1, r: 24, d: 8, shot: 'toll', vx: 0.1, y: 1.2, w: 0.24, h: 0.42, life: 90, lv: 'm', hs: 24, bs: 15, kb: 0.07, pw: 2 },
      s2: { name: 'Battering Knell', cmd: 'BF2', type: 'rush', s: 12, a: 14, r: 21, d: 11, vx: 0.15, box: [0, 0.95, 0.6, 1.6], lv: 'm', hs: 28, bs: 18, kb: 0.11, pw: 3, launch: [0.09, 0.07] },
      s3: { name: 'Groundswell', cmd: 'DB3', type: 'shot', s: 17, a: 1, r: 22, d: 8, shot: 'wave', vx: 0.13, y: 0.15, w: 0.34, h: 0.3, life: 26, lv: 'l', hs: 26, bs: 15, kb: 0.02, pw: 2, launch: [0.018, 0.13] },
    },
    super: { name: 'Nine Bells', beats: ['ribs', 'jaw', 'skull'] },
    finisher: { name: 'Last Bell', cmd: 'BFD2', dist: 1.0, len: 330 },
  },
  {
    id: 'sable', name: 'Sable', title: 'the Ink Widow', accent: '#9a7bff', dark: '#1d1535',
    bio: 'Signed four hundred death warrants. The ink never dried, and it followed her home.',
    hp: 99, walk: 0.041, back: 0.033, jump: 0.064, dmg: 1.12, scale: 0.97, stats: [2, 5, 4],
    sp: {
      s1: { name: 'Inkspit', cmd: 'DF1', type: 'shot', s: 11, a: 1, r: 21, d: 6.5, shot: 'ink', vx: 0.15, y: 1.3, w: 0.2, h: 0.18, life: 70, lv: 'm', hs: 21, bs: 13, kb: 0.05, pw: 1 },
      s2: { name: 'Undertow', cmd: 'DB2', type: 'tele', s: 27, a: 5, r: 23, d: 10, box: [-0.2, 1.0, 0.5, 2.1], lv: 'm', hs: 30, bs: 16, kb: 0.03, pw: 2, launch: [0.028, 0.145] },
      s3: { name: 'Black Thorns', cmd: 'DF3', type: 'at', s: 14, a: 1, r: 25, d: 8, shot: 'thorns', arm: 15, w: 0.34, h: 0.9, life: 30, lv: 'l', hs: 26, bs: 15, kb: 0.01, pw: 2, launch: [0.008, 0.125] },
    },
    super: { name: 'Blot Out', beats: ['knee', 'spine', 'jaw'] },
    finisher: { name: 'Drown', cmd: 'DDB3', dist: 2.2, len: 350 },
  },
  {
    id: 'khepra', name: 'Khepra', title: 'the Hive Crown', accent: '#22d3b8', dark: '#0c3a36',
    bio: 'A queen buried with her court still breathing. Something in the tomb learned to obey.',
    hp: 98, walk: 0.037, back: 0.032, jump: 0.066, dmg: 1.08, scale: 1.0, stats: [3, 4, 5],
    sp: {
      s1: { name: 'Swarm', cmd: 'BF1', type: 'shot', s: 16, a: 1, r: 20, d: 3.4, shot: 'swarm', vx: 0.058, y: 1.15, w: 0.36, h: 0.4, life: 130, hits: 3, lv: 'm', hs: 20, bs: 12, kb: 0.025, pw: 1 },
      s2: { name: 'Gilded Wings', cmd: 'DB4', type: 'dive', s: 12, a: 40, r: 15, d: 9, vx: 0.13, vy: -0.075, rise: 0.14, box: [-0.2, 0.85, -0.3, 0.9], lv: 'o', hs: 26, bs: 15, kb: 0.07, pw: 2 },
      s3: { name: 'Sunpillar', cmd: 'DF2', type: 'hit', s: 8, a: 10, r: 30, d: 11, inv: 12, box: [0.0, 1.05, 0.0, 2.9], lv: 'm', hs: 30, bs: 17, kb: 0.03, pw: 3, launch: [0.03, 0.15] },
    },
    super: { name: 'Plague Court', beats: ['skull', 'ribs', 'spine'] },
    finisher: { name: 'Feast', cmd: 'FBD1', dist: 2.4, len: 370 },
  },
  {
    id: 'rusk', name: 'Rusk', title: 'the Foundry Ox', accent: '#ff6a24', dark: '#40180a',
    bio: 'The foundry took both his arms. He came back at night and took the foundry.',
    hp: 100, walk: 0.028, back: 0.022, jump: 0.05, dmg: 0.94, scale: 1.12, stats: [5, 2, 2],
    sp: {
      s1: { name: 'Slag', cmd: 'DB1', type: 'shot', s: 18, a: 1, r: 24, d: 9, shot: 'slag', vx: 0.082, vy: 0.09, grav: 0.0052, y: 1.5, w: 0.26, h: 0.26, life: 90, lv: 'm', hs: 25, bs: 16, kb: 0.05, pw: 2 },
      s2: { name: 'Piston Charge', cmd: 'BF2', type: 'rush', s: 18, a: 13, r: 27, d: 11, armor: 1, vx: 0.14, box: [0, 1.15, 0.6, 1.7], lv: 'm', hs: 30, bs: 20, kb: 0.13, pw: 3, launch: [0.1, 0.075] },
      s3: { name: 'Crush', cmd: 'DF2', type: 'cgrab', s: 9, a: 3, r: 28, d: 17, range: 1.25, pw: 3 },
    },
    super: { name: 'Press Cycle', beats: ['ribs', 'spine', 'skull'] },
    finisher: { name: 'Torn Docket', cmd: 'DFB2', dist: 0.95, len: 340 },
  },
  {
    id: 'ilse', name: 'Ilse', title: 'the Glasswright', accent: '#ff86ab', dark: '#3d1526',
    bio: 'She blew mirrors for the Court until one of them showed the judges as they were.',
    hp: 94, walk: 0.039, back: 0.034, jump: 0.062, dmg: 0.98, scale: 0.98, stats: [3, 4, 4],
    sp: {
      s1: { name: 'Shardfan', cmd: 'DF1', type: 'shot', s: 13, a: 1, r: 22, d: 3.5, shot: 'shard', fan: true, vx: 0.14, y: 1.15, w: 0.24, h: 0.14, life: 60, lv: 'm', hs: 20, bs: 12, kb: 0.04, pw: 1 },
      s2: { name: 'Mirror Step', cmd: 'BF4', type: 'rush', s: 11, a: 15, r: 17, d: 9, vx: 0.17, pass: true, ghost: true, box: [-0.3, 0.7, 0.5, 1.6], lv: 'm', hs: 30, bs: 14, kb: 0.0, pw: 2 },
      s3: { name: 'Kiln Bloom', cmd: 'DB3', type: 'trap', s: 15, a: 1, r: 17, d: 8, shot: 'bloom', at: 1.5, arm: 14, w: 0.36, h: 0.8, life: 210, lv: 'l', hs: 28, bs: 15, kb: 0.01, pw: 2, launch: [0.01, 0.13] },
    },
    super: { name: 'Hall of Edges', beats: ['knee', 'ribs', 'skull'] },
    finisher: { name: 'Shatter', cmd: 'BDF4', dist: 1.35, len: 340 },
  },
  {
    id: 'marek', name: 'Marek', title: 'the Gravekeeper', accent: '#a4ec3f', dark: '#213310',
    bio: 'He buried everyone this Court condemned. The lantern keeps count of who owes him.',
    hp: 97, walk: 0.033, back: 0.028, jump: 0.055, dmg: 1, scale: 1.04, stats: [4, 3, 3],
    sp: {
      s1: { name: 'Soul Hook', cmd: 'BF1', type: 'shot', s: 16, a: 1, r: 30, d: 5, shot: 'hook', pull: true, vx: 0.19, y: 1.25, w: 0.2, h: 0.2, life: 24, lv: 'm', hs: 30, bs: 16, kb: 0.0, pw: 2 },
      s2: { name: 'Lantern Arc', cmd: 'DF2', type: 'hit', s: 15, a: 5, r: 22, d: 11, box: [0.2, 1.95, 0.5, 1.7], lv: 'm', hs: 28, bs: 18, kb: 0.09, pw: 3, launch: [0.07, 0.08] },
      s3: { name: 'Open Grave', cmd: 'DB3', type: 'trap', s: 17, a: 1, r: 20, d: 5, shot: 'hands', at: 2.1, arm: 13, w: 0.45, h: 0.5, life: 56, hold: 52, lv: 'l', hs: 20, bs: 15, kb: 0, pw: 1 },
    },
    super: { name: 'Last Rites', beats: ['spine', 'ribs', 'jaw'] },
    finisher: { name: 'The Collector', cmd: 'FDB1', dist: 2.6, len: 350 },
  },
];

// Commands use classic notation: F/B/D/U are directions relative to facing, 1-4 are
// Front Punch, Back Punch, Front Kick, Back Kick. Directions pack into base-8 digits for the sim.
const DIR = { F: 1, B: 2, D: 3, U: 4 };
const pack = (cmd) => ({ code: [...cmd.slice(0, -1)].reduce((n, d) => n * 8 + DIR[d], 0), mod: 8 ** (cmd.length - 1), btn: 16 << (cmd.at(-1) - 1) });

for (const c of ROSTER) {
  for (const k of ['s1', 's2', 's3']) Object.assign(c.sp[k], { special: true, chain: {}, in: pack(c.sp[k].cmd) });
  c.finisher.in = pack(c.finisher.cmd);
  c.moves = { ...NORMALS, ...c.sp };
}

export const STAGES = [
  { id: 'court', name: 'The Judgement Court' },
  { id: 'foundry', name: 'The Foundry' },
  { id: 'bridge', name: 'Hollow Bridge' },
];
