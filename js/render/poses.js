// Pose library and the mapping from simulation state to a body pose.
import { pose, mix, at, clamp, smooth, POSE_SIZE } from './rig.js';
import { ROSTER } from '../roster.js';
import { superMove } from '../sim.js';
import { playMove, moveFor, sway } from './moves.js';

const sin = Math.sin, cos = Math.cos, PI = Math.PI;
export const IDLE = pose();
const from = (b, o) => pose(o, b);

const CROUCH = from(IDLE, { h: [-0.08, 0.5, 0], hr: [34, 16, 0], c: [46, 30, 0], n: [10, 4, 0], l: [0.38, 0.98, -0.1], rh: [0.22, 0.92, 0.2], lf: [0.27, 0.085, -0.16, 14, 0], rf: [-0.3, 0.12, 0.17, 50, -28], rk: [0.9, 0.1, 0.5] });
const AIR = from(IDLE, { h: [0, 0.95, 0], hr: [30, 6, 0], c: [40, 14, 0], l: [0.38, 1.28, -0.16], rh: [0.15, 1.22, 0.26], lf: [0.22, 0.48, -0.12], rf: [-0.14, 0.38, 0.14] });
const TUCK = from(IDLE, { h: [-0.05, 0.9, 0], hr: [10, 30, 0], c: [14, 62, 0], n: [0, 60, 0], l: [0.38, 0.88, -0.16], rh: [0.36, 0.86, 0.18], lf: [0.14, 0.58, -0.1], rf: [0.1, 0.56, 0.12], lk: [1, 0.5, -0.1], rk: [1, 0.5, 0.1] });
const GUARD = from(IDLE, { h: [-0.06, 0.85, 0], c: [26, 6, 0], n: [6, 18, 0], l: [0.34, 1.57, -0.03], rh: [0.3, 1.5, 0.11], le: [0.25, -1, -0.15], re: [0.25, -1, 0.15], lf: [0.25, 0.085, -0.12, 14], rf: [-0.34, 0.085, 0.14, 52] });
const GUARDC = from(CROUCH, { c: [26, 24, 0], n: [6, 20, 0], l: [0.34, 1.16, -0.03], rh: [0.3, 1.08, 0.11], le: [0.25, -1, -0.15], re: [0.25, -1, 0.15] });
const HIT_A = from(IDLE, { h: [-0.14, 0.86, 0], hr: [44, -6, 0], c: [66, -22, -6], n: [52, -34, 0], l: [0.3, 1.12, -0.26], rh: [-0.16, 1.08, 0.42], lf: [0.3, 0.085, -0.12, 12], rf: [-0.46, 0.085, 0.14, 52] });
const HIT_B = from(IDLE, { h: [-0.14, 0.86, 0], hr: [20, -6, 0], c: [4, -18, 14], n: [-46, -14, 20], l: [0.2, 1.05, -0.36], rh: [0.08, 1.02, 0.36], lf: [0.3, 0.085, -0.12, 12], rf: [-0.46, 0.085, 0.14, 52] });
const HIT_L = from(IDLE, { h: [-0.24, 0.8, 0], hr: [30, 26, 0], c: [36, 54, 0], n: [14, 46, 0], l: [0.24, 0.98, -0.02], rh: [0.16, 1.0, 0.14], lf: [0.24, 0.085, -0.13, 12], rf: [-0.42, 0.085, 0.14, 52] });
const FALL = from(IDLE, { hr: [14, 0, 0], c: [16, -14, 0], n: [8, -20, 0], h: [0, 0.95, 0], l: [0.42, 1.52, -0.3], rh: [0.3, 1.6, 0.34], lf: [0.42, 0.3, -0.14], rf: [0.2, 0.16, 0.16], le: [0, -1, -0.6], re: [0, -1, 0.6] });
const DOWN = from(IDLE, { o: [0, -0.82, 0], r: [0, -90, 0], h: [-0.02, 0.95, 0], hr: [6, 0, 0], c: [12, 0, 0], n: [26, 6, 0], l: [-0.07, 1.22, -0.5], rh: [-0.08, 0.98, 0.44], lf: [-0.04, 0.08, -0.16], rf: [-0.02, 0.24, 0.16], rk: [1, 0.1, 0.4], le: [-0.2, -0.3, -1], re: [-0.2, -0.3, 1], g: [1, 1] });
const DIZZY = from(IDLE, { h: [0, 0.86, 0], hr: [24, 4, 0], c: [30, 18, 0], n: [16, 38, 0], l: [0.2, 0.86, -0.24], rh: [0.06, 0.84, 0.28], lf: [0.14, 0.085, -0.15, 8], rf: [-0.16, 0.085, 0.15, 46], g: [1, 1] });
const DASHF = from(IDLE, { r: [0, 16, 0], h: [0.06, 0.82, 0], l: [0.36, 1.26, -0.12], rh: [0.1, 1.16, 0.26], lf: [0.42, 0.16, -0.1], rf: [-0.42, 0.14, 0.12, 40, -40] });
const DASHB = from(IDLE, { r: [0, -13, 0], h: [-0.08, 0.84, 0], lf: [0.34, 0.14, -0.1], rf: [-0.38, 0.12, 0.14, 50] });
const GETUP = from(CROUCH, { c: [30, 50, 0], n: [6, 30, 0], l: [0.3, 0.4, -0.2], rh: [0.1, 0.1, 0.34], h: [-0.14, 0.4, 0] });
const ROOT = from(IDLE, { h: [0, 0.8, 0], c: [36, 30, 0], n: [10, 40, 0], l: [0.34, 0.9, -0.24], rh: [0.1, 0.84, 0.3], g: [1, 1] });
const HELD = from(IDLE, { h: [0, 0.96, 0], c: [20, -12, 0], n: [10, -24, 0], l: [0.34, 1.56, -0.14], rh: [0.32, 1.58, 0.14], lf: [0.12, 0.16, -0.12], rf: [-0.1, 0.14, 0.14], le: [0.2, -0.8, -0.8], re: [0.2, -0.8, 0.8], g: [1, 1] });

// Each strike: w = wind-up, h = impact, f = follow-through (optional), b = pose it grows from.
const A = {
  lp: { w: from(IDLE, { l: [0.26, 1.34, -0.06], c: [34, 6, 0] }), h: from(IDLE, { h: [0.08, 0.86, 0], hr: [44, 4, 0], c: [68, 14, 0], l: [0.95, 1.47, 0.0], rh: [0.22, 1.38, 0.2], lf: [0.36, 0.085, -0.11, 8], le: [-0.2, -0.7, -0.8] }) },
  lp2: { w: from(IDLE, { rh: [0.06, 1.32, 0.3], c: [58, 4, 0], h: [-0.02, 0.87, 0] }), h: from(IDLE, { h: [0.12, 0.84, 0], hr: [-4, 6, 0], c: [-34, 16, 0], n: [4, 8, 0], rh: [0.96, 1.42, 0.04], l: [0.22, 1.36, -0.2], lf: [0.38, 0.085, -0.11, 8], rf: [-0.24, 0.12, 0.13, 18, -34], re: [-0.1, -0.7, 0.8] }) },
  hp: { w: from(IDLE, { h: [-0.12, 0.82, 0], hr: [60, 0, 0], c: [88, -4, 0], rh: [-0.34, 1.26, 0.32], l: [0.36, 1.3, -0.1], re: [-1, 0.2, 0.4] }), h: from(IDLE, { h: [0.24, 0.76, 0], hr: [-16, 10, 0], c: [-46, 24, 0], n: [4, 12, 0], rh: [1.16, 1.28, 0.03], l: [0.1, 1.2, -0.3], lf: [0.58, 0.085, -0.11, 4], rf: [-0.3, 0.13, 0.14, 12, -40], re: [-0.1, -0.5, 0.9] }) },
  lk: { w: from(IDLE, { h: [0, 0.9, 0], c: [44, -6, 0], lf: [0.3, 0.62, -0.06], lk: [0.8, 1, 0], rf: [-0.18, 0.085, 0.1, 50] }), h: from(IDLE, { h: [0.1, 0.9, 0], hr: [42, -12, 0], c: [46, -20, 0], n: [10, 2, 0], lf: [1.1, 1.06, -0.02], lk: [0.6, 1, 0], rf: [-0.16, 0.085, 0.1, 60], l: [0.28, 1.18, -0.24], rh: [0.02, 1.28, 0.3] }) },
  hk: { w: from(IDLE, { h: [0.02, 0.9, 0], hr: [10, 0, -8], c: [30, -4, -6], rf: [0.06, 0.72, 0.42], rk: [0.6, 0.7, 0.9], lf: [0.14, 0.085, -0.06, -30], l: [0.3, 1.3, -0.24] }), h: from(IDLE, { h: [0.16, 0.95, -0.02], hr: [-62, -6, -14], c: [-24, -26, -14], n: [0, 0, -6], rf: [1.14, 1.52, -0.08], rk: [0.2, 0.9, 0.9], lf: [0.14, 0.085, -0.06, -70], l: [0.14, 1.32, -0.36], rh: [-0.24, 1.0, 0.28] }), f: from(IDLE, { h: [0.14, 0.92, -0.02], hr: [-96, 0, -8], c: [-66, -6, -6], n: [0, 0, 0], rf: [0.62, 0.9, -0.62], lf: [0.14, 0.085, -0.06, -90], l: [0.1, 1.3, -0.3], rh: [0.28, 1.3, 0.1] }) },
  ohp: { w: from(IDLE, { h: [-0.04, 0.94, 0], c: [16, -24, 0], n: [6, -12, 0], l: [-0.12, 1.94, -0.07], rh: [-0.14, 1.94, 0.08], le: [0.6, 0.2, -1], re: [0.6, 0.2, 1] }), h: from(IDLE, { h: [0.16, 0.74, 0], hr: [14, 20, 0], c: [10, 48, 0], n: [6, 26, 0], l: [0.84, 0.82, -0.05], rh: [0.84, 0.82, 0.07], lf: [0.48, 0.085, -0.13, 8], rf: [-0.3, 0.12, 0.14, 30, -34], le: [-0.2, -0.3, -1], re: [-0.2, -0.3, 1] }) },
  knee: { w: from(IDLE, { h: [0.02, 0.84, 0], c: [40, 10, 0], l: [0.6, 1.42, -0.12], rh: [0.56, 1.44, 0.14] }), h: from(IDLE, { o: [0, 0.04, 0], h: [0.18, 0.96, 0], hr: [-26, -16, 0], c: [0, -8, 0], rf: [0.24, 0.72, 0.03], rk: [0.9, 1, 0], lf: [0.1, 0.1, -0.1, 0, -26], l: [0.46, 1.16, -0.16], rh: [0.42, 1.14, 0.2] }) },
  dlp: { b: CROUCH, w: from(CROUCH, { l: [0.26, 1.0, -0.08] }), h: from(CROUCH, { h: [0.0, 0.52, 0], c: [68, 30, 0], l: [0.9, 1.02, 0.0], le: [-0.2, -0.7, -0.8] }) },
  dlk: { b: CROUCH, w: from(CROUCH, { lf: [0.24, 0.3, -0.1], lk: [0.8, 1, 0] }), h: from(CROUCH, { h: [-0.06, 0.5, 0], hr: [30, -6, 0], c: [40, 6, 0], lf: [1.06, 0.18, -0.02], rh: [-0.24, 0.5, 0.34], l: [0.24, 0.94, -0.2] }) },
  upper: { b: CROUCH, w: from(CROUCH, { h: [-0.04, 0.46, 0], hr: [50, 20, 0], c: [84, 36, 0], rh: [-0.14, 0.5, 0.34], l: [0.38, 1.0, -0.1] }), h: from(IDLE, { o: [0, 0.07, 0], h: [0.16, 1.0, 0], hr: [-20, -10, 0], c: [-44, -18, 0], n: [0, -26, 0], rh: [0.5, 2.05, 0.02], re: [0.9, -0.6, 0.3], l: [0.02, 1.06, -0.32], lf: [0.3, 0.085, -0.12, 0], rf: [-0.2, 0.15, 0.12, 10, -50] }), f: from(IDLE, { h: [0.14, 0.96, 0], hr: [-26, -8, 0], c: [-54, -14, 0], n: [0, -18, 0], rh: [0.26, 2.0, -0.06], re: [0.9, -0.6, 0.3], l: [0.0, 1.08, -0.32], lf: [0.3, 0.085, -0.12, 0], rf: [-0.2, 0.13, 0.12, 10, -40] }) },
  sweep: { b: CROUCH, w: from(CROUCH, { hr: [70, 20, 0], c: [80, 40, 0], rf: [-0.5, 0.12, 0.24, 80], h: [-0.02, 0.44, 0] }), h: from(CROUCH, { h: [-0.06, 0.4, 0], hr: [-50, 6, 0], c: [-10, 42, 0], n: [10, 10, 0], rf: [1.14, 0.13, 0.02, -40], rk: [0.4, 0.5, 1], lf: [0.02, 0.1, -0.2, -40, -20], rh: [-0.24, 0.16, 0.36], l: [0.14, 0.8, -0.34] }), f: from(CROUCH, { h: [-0.06, 0.42, 0], hr: [-110, 6, 0], c: [-70, 36, 0], rf: [0.5, 0.13, -0.66, -80], lf: [0.02, 0.1, -0.16, -70, -20], rh: [-0.1, 0.3, 0.3], l: [0.0, 0.8, -0.34] }) },
  jp: { b: AIR, w: from(AIR, { c: [66, 0, 0], rh: [-0.2, 1.42, 0.3] }), h: from(AIR, { hr: [0, 18, 0], c: [-34, 42, 0], n: [6, 30, 0], rh: [0.74, 0.86, 0.06], l: [0.04, 1.3, -0.3], lf: [0.02, 0.44, -0.12], rf: [-0.34, 0.5, 0.12] }) },
  jk: { b: AIR, w: from(AIR, { lf: [0.3, 0.72, -0.04], lk: [0.8, 1, 0] }), h: from(AIR, { r: [0, -12, 0], hr: [40, -14, 0], c: [50, -4, 0], lf: [0.92, 0.52, 0.0], rf: [-0.06, 0.58, 0.14], rk: [1, 0.3, 0.3], l: [0.22, 1.16, -0.28], rh: [-0.1, 1.2, 0.34] }) },
  throw: { w: from(IDLE, { h: [0.06, 0.86, 0], l: [0.4, 1.4, -0.26], rh: [0.34, 1.4, 0.3], g: [1, 1] }), h: from(IDLE, { h: [0.16, 0.84, 0], c: [6, 20, 0], l: [0.84, 1.42, -0.1], rh: [0.82, 1.4, 0.12], lf: [0.42, 0.085, -0.12, 6], g: [1, 1] }) },
  super: { w: from(IDLE, { h: [-0.14, 0.74, 0], hr: [50, 6, 0], c: [80, 18, 0], rh: [-0.34, 1.08, 0.34], l: [0.42, 1.24, -0.02], re: [-1, 0, 0.5], rf: [-0.5, 0.085, 0.16, 56] }), h: from(IDLE, { h: [0.28, 0.74, 0], hr: [-16, 14, 0], c: [-46, 30, 0], n: [4, 16, 0], rh: [1.2, 1.24, 0.03], l: [0.06, 1.16, -0.32], lf: [0.64, 0.085, -0.11, 4], rf: [-0.34, 0.14, 0.14, 10, -44] }) },
};

const SLAM = { w: A.ohp.w, h: from(CROUCH, { h: [0.06, 0.46, 0], hr: [10, 30, 0], c: [8, 62, 0], n: [6, 24, 0], l: [0.56, 0.22, -0.1], rh: [0.56, 0.22, 0.12], lf: [0.4, 0.085, -0.2, 14], le: [0, 0.1, -1], re: [0, 0.1, 1], g: [0, 0] }) };
const TOUCH = { w: from(IDLE, { rh: [0.1, 1.84, 0.24], h: [-0.02, 0.9, 0], c: [40, -10, 0], g: [0, 1] }), h: from(CROUCH, { h: [-0.02, 0.42, 0], c: [-10, 48, 0], n: [8, 8, 0], rh: [0.46, 0.1, 0.1], l: [0.06, 0.9, -0.36], rf: [-0.38, 0.14, 0.17, 40, -40], g: [1, 1] }) };

const SPECIAL = {
  orrin: {
    s1: { w: from(IDLE, { h: [-0.04, 0.88, 0], c: [14, -12, 0], l: [0.26, 1.42, -0.56], rh: [0.2, 1.42, 0.6], le: [-0.4, -0.4, -1], re: [-0.4, -0.4, 1] }), h: from(IDLE, { h: [0.08, 0.82, 0], c: [6, 16, 0], l: [0.56, 1.34, -0.1], rh: [0.56, 1.34, 0.1], lf: [0.4, 0.085, -0.13, 8], le: [-0.2, -0.4, -1], re: [-0.2, -0.4, 1] }) },
    s2: { w: from(IDLE, { h: [-0.14, 0.78, 0], c: [86, 10, 0], rh: [-0.3, 1.1, 0.34], l: [0.3, 1.2, -0.1] }), h: from(IDLE, { r: [0, 14, 0], h: [0.1, 0.78, 0], hr: [-20, 16, 0], c: [-50, 30, 0], n: [4, 10, 0], rh: [0.9, 1.22, 0.02], l: [0.72, 1.06, -0.12], lf: [0.46, 0.16, -0.1], rf: [-0.5, 0.2, 0.14, 20, -40] }) },
    s3: SLAM,
  },
  sable: {
    s1: { w: from(IDLE, { c: [80, -6, 0], rh: [-0.32, 1.52, 0.34], l: [0.42, 1.32, -0.06], g: [1, 1] }), h: from(IDLE, { h: [0.08, 0.82, 0], hr: [0, 6, 0], c: [-36, 16, 0], rh: [0.82, 1.4, 0.0], l: [0.0, 1.14, -0.36], lf: [0.42, 0.085, -0.12, 6], rf: [-0.3, 0.12, 0.14, 20, -30], g: [1, 1] }) },
    s2: { w: from(CROUCH, { h: [-0.04, 0.5, 0], c: [20, 40, 0], l: [0.26, 0.8, -0.2], rh: [0.2, 0.8, 0.22] }), h: A.upper.h, f: A.upper.f }, s3: TOUCH,
  },
  khepra: {
    s1: { w: from(IDLE, { c: [20, -14, 0], n: [4, -10, 0], l: [-0.06, 1.72, -0.52], rh: [-0.1, 1.72, 0.56], le: [-0.4, -0.5, -1], re: [-0.4, -0.5, 1], g: [1, 1] }), h: from(IDLE, { h: [0.06, 0.84, 0], c: [4, 14, 0], l: [0.72, 1.3, -0.16], rh: [0.72, 1.3, 0.18], lf: [0.38, 0.085, -0.13, 8], g: [1, 1] }) },
    s2: { b: AIR, w: from(AIR, { c: [10, -14, 0], n: [0, 20, 0], l: [0.0, 1.52, -0.56], rh: [-0.04, 1.52, 0.58], lf: [0.14, 0.4, -0.1], g: [1, 1] }), h: from(AIR, { r: [0, -34, 0], hr: [20, -6, 0], c: [24, 4, 0], n: [4, 34, 0], lf: [0.66, 0.28, -0.02], rf: [0.06, 0.5, 0.14], l: [-0.1, 1.44, -0.48], rh: [-0.16, 1.44, 0.5], g: [1, 1] }) },
    s3: { w: from(CROUCH, { c: [60, 30, 0], rh: [0.0, 0.62, 0.3], l: [0.1, 0.66, -0.26] }), h: from(IDLE, { o: [0, 0.03, 0], h: [0.08, 0.98, 0], c: [4, -16, 0], n: [4, -30, 0], l: [0.3, 1.98, -0.14], rh: [0.3, 1.98, 0.16], le: [0.5, -0.5, -0.8], re: [0.5, -0.5, 0.8], rf: [-0.2, 0.13, 0.12, 30, -40], g: [1, 1] }) },
  },
  rusk: {
    s1: { w: from(IDLE, { h: [-0.1, 0.86, 0], c: [84, -14, 0], rh: [-0.44, 1.76, 0.3], re: [-0.6, -0.2, 0.8] }), h: from(IDLE, { h: [0.16, 0.8, 0], hr: [0, 8, 0], c: [-36, 26, 0], rh: [0.84, 1.44, 0.0], l: [0.1, 1.1, -0.34], lf: [0.46, 0.085, -0.12, 6], rf: [-0.3, 0.13, 0.14, 20, -36] }) },
    s2: { w: from(IDLE, { h: [-0.2, 0.74, 0], hr: [60, 8, 0], c: [94, 12, 0], rh: [-0.46, 1.16, 0.34], re: [-1, 0.1, 0.5], l: [0.3, 1.24, -0.06], rf: [-0.52, 0.085, 0.16, 60] }), h: from(IDLE, { r: [0, 12, 0], h: [0.2, 0.74, 0], hr: [-18, 14, 0], c: [-52, 28, 0], n: [4, 10, 0], rh: [1.1, 1.28, 0.02], l: [-0.06, 1.1, -0.36], lf: [0.56, 0.14, -0.11], rf: [-0.46, 0.18, 0.14, 12, -44] }) },
    s3: A.throw,
  },
  ilse: {
    s1: { w: from(IDLE, { c: [-30, 4, 0], rh: [0.28, 1.3, -0.34], l: [0.3, 1.2, -0.3], re: [0.6, -0.2, 0.6], g: [1, 1] }), h: from(IDLE, { h: [0.06, 0.84, 0], c: [26, 12, 0], rh: [0.7, 1.28, 0.42], l: [0.02, 1.16, -0.38], lf: [0.4, 0.085, -0.12, 8], g: [1, 1] }) },
    s2: { w: from(CROUCH, { c: [84, 40, 0], rh: [-0.34, 0.82, 0.3], h: [-0.14, 0.56, 0] }), h: from(IDLE, { r: [0, 20, 0], h: [0.1, 0.66, 0], hr: [-10, 20, 0], c: [-52, 30, 0], n: [4, 4, 0], rh: [0.84, 1.14, 0.1], l: [-0.34, 1.1, -0.36], lf: [0.56, 0.14, -0.1], rf: [-0.6, 0.2, 0.14, 20, -40], g: [1, 1] }) }, s3: TOUCH,
  },
  marek: {
    s1: { w: from(IDLE, { h: [-0.1, 0.86, 0], c: [84, -10, 0], rh: [-0.42, 1.68, 0.3], re: [-0.6, -0.2, 0.8] }), h: from(IDLE, { h: [0.14, 0.8, 0], hr: [0, 8, 0], c: [-40, 20, 0], rh: [0.92, 1.34, 0.0], l: [0.1, 1.14, -0.34], lf: [0.46, 0.085, -0.12, 6], rf: [-0.3, 0.13, 0.14, 20, -36] }), f: from(IDLE, { h: [-0.1, 0.8, 0], c: [60, -8, 0], rh: [0.3, 1.24, 0.24], l: [0.62, 1.28, 0.02] }) },
    s2: { w: from(IDLE, { h: [-0.08, 0.84, 0], c: [90, -4, 0], rh: [-0.5, 1.3, 0.44], re: [-0.8, -0.3, 0.8] }), h: from(IDLE, { h: [0.16, 0.8, 0], hr: [-14, 8, 0], c: [-34, 18, 0], rh: [0.9, 1.24, 0.16], l: [-0.06, 1.14, -0.36], lf: [0.48, 0.085, -0.12, 4], rf: [-0.3, 0.13, 0.14, 14, -36] }), f: from(IDLE, { h: [0.14, 0.82, 0], hr: [-30, 6, 0], c: [-74, 14, 0], rh: [0.6, 1.2, -0.48], l: [-0.1, 1.16, -0.3], lf: [0.48, 0.085, -0.12, 4] }) },
    s3: TOUCH,
  },
};

const WIN = {
  orrin: from(IDLE, { h: [0, 0.92, 0], hr: [50, 0, 0], c: [56, -6, 0], n: [50, 0, 0], l: [0.34, 1.2, 0.1], rh: [0.3, 1.2, 0.34], le: [-0.2, -0.5, -1], re: [-0.2, -0.5, 1], lf: [0.14, 0.085, -0.12, 40], rf: [-0.14, 0.085, 0.13, 64] }),
  sable: from(IDLE, { h: [0, 0.92, 0.02], hr: [54, 0, 6], c: [58, -4, -6], n: [60, 4, 6], l: [0.12, 0.92, -0.2], rh: [0.26, 1.56, 0.28], re: [-0.2, -1, 0.5], lf: [0.1, 0.085, -0.1, 50], rf: [-0.12, 0.085, 0.14, 70], g: [1, 1] }),
  khepra: from(IDLE, { h: [0, 0.94, 0], hr: [56, 0, 0], c: [60, -10, 0], n: [60, -8, 0], l: [0.44, 1.64, -0.26], rh: [-0.34, 1.64, 0.5], le: [0, -1, -0.5], re: [0, -1, 0.5], lf: [0.1, 0.085, -0.1, 50], rf: [-0.12, 0.085, 0.14, 70], g: [1, 1] }),
  rusk: from(IDLE, { h: [0, 0.88, 0], hr: [50, 0, 0], c: [56, -14, 0], n: [50, -20, 0], l: [0.42, 1.72, -0.34], rh: [-0.36, 1.72, 0.46], le: [0.4, -0.4, -1], re: [-0.5, -0.4, 1], lf: [0.26, 0.085, -0.16, 40], rf: [-0.26, 0.085, 0.18, 70] }),
  ilse: from(IDLE, { h: [0, 0.92, 0], hr: [40, 0, 8], c: [50, -4, -8], n: [66, 0, -6], l: [0.22, 1.02, -0.06], rh: [0.34, 1.34, 0.3], lf: [0.12, 0.085, -0.1, 40], rf: [-0.08, 0.085, 0.14, 80], g: [1, 1] }),
  marek: from(IDLE, { h: [0, 0.92, 0], hr: [54, 0, 0], c: [58, 4, 0], n: [60, 16, 0], l: [0.24, 1.66, -0.02], le: [0, -1, -0.5], rh: [0.04, 0.92, 0.28], lf: [0.12, 0.085, -0.12, 50], rf: [-0.14, 0.085, 0.14, 70] }),
};
export const P = { IDLE, CROUCH, AIR, TUCK, GUARD, HIT_A, HIT_B, HIT_L, FALL, DOWN, DIZZY, HELD, ROOT, GETUP, A, SLAM, TOUCH, WIN, SPECIAL };
export { from };

const eOut = (t) => 1 - (1 - t) * (1 - t), eIn = (t) => t * t * t, eIO = (t) => t * t * (3 - 2 * t);
export function strikePose(out, a, m, t) {
  const b = a.b || IDLE, w = m.s * 0.6, hold = m.a + Math.min(3, m.r * 0.15), e = m.s + hold, f = a.f || a.h, end = m.s + m.a + m.r;
  if (t <= w) return mix(out, b, a.w, eOut(t / w));
  if (t <= m.s) return mix(out, a.w, a.h, eIn((t - w) / (m.s - w)));
  if (t <= e) return mix(out, a.h, f, a.f ? eOut((t - m.s) / hold) : 0);
  return mix(out, f, b, eIO(clamp((t - e) / (end - e), 0, 1)));
}
export const animOf = (f) => (f.mv === 'super' ? A.super : f.mv[0] === 's' && f.mv.length === 2 ? SPECIAL[ROSTER[f.c].id][f.mv] : A[f.mv]);
export const dataOf = (f) => (f.mv === 'super' ? superMove : f.mv === 'throw' ? { s: 4, a: 3, r: 24 } : ROSTER[f.c].moves[f.mv]);

const tmp = new Float32Array(POSE_SIZE);
// Writes the pose for a simulated fighter. st carries view-only state (walk phase, time). Returns the blend rate.
export function poseFor(out, f, s, st, time) {
  const t = f.t;
  switch (f.st) {
    case 'atk': {
      const a = animOf(f), m = dataOf(f); if (!a || !m) break;
      if (m.type === 'dive') { if (t < 6) mix(out, CROUCH, a.w, t / 6); else if (t < m.s + 4) mix(out, a.w, a.h, smooth(m.s - 2, m.s + 4, t)); else out.set(a.h); return 0.6; }
      if (m.type === 'tele') { // sink, then burst upward
        if (t < 16) { mix(out, IDLE, a.w, clamp(t / 6, 0, 1)); out[at('o', 1)] = -2.1 * eIn(clamp((t - 3) / 12, 0, 1)) * 1.0; } else { const q = clamp((t - 16) / 11, 0, 1); mix(out, a.w, a.h, eOut(q)); out[at('o', 1)] += -2.0 * (1 - eOut(q)); if (t > m.s + 5) strikePose(out, { ...a, w: a.h }, m, t); }
        return 1;
      }
      const rec = moveFor(ROSTER[f.c].id, f.mv);
      if (m.air && rec) { playMove(out, rec, m, t, AIR, AIR); return 0.8; }
      if (m.air) { if (t <= m.s) strikePose(out, a, m, t); else out.set(a.h); return 0.7; }
      if (rec) { playMove(out, rec, m, t, a.b || IDLE, IDLE); return t < 4 ? 0.7 : 1; }
      strikePose(out, a, m, t);
      if (m.type === 'rush' && t > m.s && t < m.s + m.a) { const q = sin(t * 1.1) * 0.05; out[at('lf', 1)] += Math.max(0, q); out[at('rf', 1)] += Math.max(0, -q); }
      return t < 4 ? 0.55 : 1;
    }
    case 'walkf': case 'walkb': {
      out.set(IDLE); const ph = st.walk * 6.4, d = 0.19;
      out[at('lf', 0)] = 0.2 + sin(ph) * d; out[at('lf', 1)] += Math.max(0, cos(ph)) * 0.09; out[at('rf', 0)] = -0.2 - sin(ph) * d; out[at('rf', 1)] += Math.max(0, -cos(ph)) * 0.09;
      out[at('h', 1)] += Math.abs(sin(ph)) * 0.02 - 0.02; out[at('c', 0)] += sin(ph) * 5; out[at('r', 1)] = f.st === 'walkf' ? 4 : -4; out[at('l', 1)] += sin(ph * 2) * 0.012; out[at('rh', 1)] -= sin(ph * 2) * 0.012; return 0.35;
    }
    case 'crouch': out.set(CROUCH); breathe(out, time, 0.6); return 0.4;
    case 'guard': out.set(GUARD); return 0.5;
    case 'guardc': out.set(GUARDC); return 0.5;
    case 'blk': { out.set(f.still ? GUARDC : GUARD); const k = Math.max(0, 1 - t / 9); out[at('r', 1)] = -9 * k; out[at('l', 0)] -= 0.07 * k; out[at('rh', 0)] -= 0.07 * k; return 0.75; }
    case 'dash': out.set(f.still ? DASHF : DASHB); return 0.5;
    case 'pre': case 'land': out.set(CROUCH); mix(out, IDLE, CROUCH, 0.55); return 0.6;
    case 'air': {
      const k = smooth(0, 7, t);
      if (Math.abs(f.vx) > 0.01) { const dir = f.vx * f.face > 0 ? 1 : -1, q = clamp((t - 5) / 27, 0, 1); mix(out, AIR, TUCK, sin(PI * clamp(q * 1.05, 0, 1))); out[at('r', 1)] = dir * 360 * eIO(q); out[at('o', 1)] = 0.12 * sin(PI * q); return q > 0 && q < 1 ? 1 : 0.5; }
      mix(out, IDLE, AIR, k); return 0.5;
    }
    case 'hit': mix(out, IDLE, f.still ? HIT_A : HIT_B, t < 4 ? 1 : 1 - eIO(clamp((t - 6) / Math.max(f.stun - 6, 1), 0, 1))); return 0.75;
    case 'hitl': mix(out, IDLE, HIT_L, t < 4 ? 1 : 1 - eIO(clamp((t - 7) / Math.max(f.stun - 7, 1), 0, 1))); return 0.75;
    case 'stag': out.set(DIZZY); out[at('c', 2)] += sin(time * 5) * 8; return 0.35;
    case 'root': out.set(ROOT); out[at('c', 2)] += sin(time * 22) * 4; out[at('h', 0)] += sin(time * 19) * 0.015; return 0.4;
    case 'hook': out.set(HIT_L); out[at('r', 1)] = 24; out[at('o', 1)] = 0.05; out[at('lf', 0)] -= 0.3; out[at('rf', 0)] -= 0.2; return 0.6;
    case 'fall': { out.set(FALL); const k = clamp(t / 14, 0, 1); out[at('r', 1)] = -92 * eOut(k) - (f.vy < 0 ? 6 : 0); out[at('o', 1)] = -0.5 * eOut(k); out[at('l', 0)] += sin(t * 0.5) * 0.06; out[at('rh', 1)] += cos(t * 0.5) * 0.06; return 0.55; }
    case 'down': case 'ko': { out.set(DOWN); const b = f.st === 'down' ? Math.max(0, sin(clamp(t / 12, 0, 1) * PI)) * 0.14 : 0; out[at('o', 1)] += b; return f.st === 'down' && t < 5 ? 0.6 : 0.4; }
    case 'getup': { const k = t / 20; if (k < 0.55) mix(out, DOWN, GETUP, eIO(k / 0.55)); else mix(out, GETUP, IDLE, eIO((k - 0.55) / 0.45)); return 0.8; }
    case 'grab': {
      const g = A.throw; if (t < 6) mix(out, IDLE, g.h, t / 6); else if (t < 18) mix(out, g.h, A.ohp.w, eIO((t - 6) / 12)); else if (t < 26) mix(out, A.ohp.w, SLAM.h, eIn((t - 18) / 8)); else mix(out, SLAM.h, IDLE, eIO(clamp((t - 32) / 14, 0, 1))); out[at('g', 0)] = out[at('g', 1)] = 1; return 1;
    }
    case 'held': {
      if (t < 6) { mix(out, IDLE, HELD, t / 6); return 0.7; }
      out.set(HELD); const u = clamp((t - 6) / 12, 0, 1), d = clamp((t - 18) / 8, 0, 1);
      out[at('r', 1)] = -84 * eIO(u); out[at('o', 1)] = 1.0 * eIO(u) - 1.75 * eIn(d); out[at('o', 0)] = -0.55 * eIO(u) + 0.35 * eIn(d); out[at('lf', 0)] += sin(t * 0.9) * 0.1; return 1;
    }
    case 'dizzy': out.set(DIZZY); out[at('r', 2)] = sin(time * 1.9) * 5; out[at('r', 1)] = sin(time * 1.3 + 1) * 5; out[at('c', 0)] += sin(time * 1.6) * 14; out[at('n', 2)] = sin(time * 1.9 + 0.6) * 16; out[at('h', 1)] += sin(time * 2.6) * 0.02; return 0.2;
    case 'win': { const w = WIN[ROSTER[f.c].id]; out.set(w); breathe(out, time, 1); return 0.09; }
    case 'intro': {
      const w = WIN[ROSTER[f.c].id], k = eIO(clamp((s.pt - 62) / 34, 0, 1)); mix(out, w, IDLE, k); breathe(out, time, 1); return 0.3;
    }
  }
  if (f.st !== 'idle' && f.st !== 'atk') { out.set(IDLE); return 0.3; }
  out.set(IDLE); if (!sway(out, time + st.seed, 1)) breathe(out, time + st.seed, 1); return 0.3;
}
export function breathe(out, time, k) {
  const a = sin(time * 4.2), b = sin(time * 2.1 + 0.7);
  out[at('h', 1)] += a * 0.011 * k; out[at('h', 0)] += b * 0.012 * k; out[at('l', 1)] += a * 0.017 * k + b * 0.01; out[at('rh', 1)] += a * 0.014 * k - b * 0.008; out[at('c', 1)] += a * 1.1 * k; out[at('l', 0)] += b * 0.014 * k;
}
