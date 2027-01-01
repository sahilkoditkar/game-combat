"""Cuts strikes out of motion-captured martial arts and fits them to the game's rig.

Source: the CMU Graphics Lab Motion Capture Database (http://mocap.cs.cmu.edu), in the BVH conversion by B. Hahne.
Usage:  python tools/build_moves.py <folder with the BVH data> ; writes models/moves.json and models/moves.bin

Each move becomes 60 frames a second of pose vectors in the layout of js/render/rig.js. The renderer stretches time so
that the recorded impact falls on the frame where the simulation's hit becomes active.
"""
import json, os, sys
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models')
LAYOUT = dict(o=3, r=3, h=3, hr=3, c=3, n=3, l=3, rh=3, lf=5, rf=5, le=3, re=3, lk=3, rk=3, g=2)
OFF, SIZE = {}, 0
for k, n in LAYOUT.items(): OFF[k] = SIZE; SIZE += n
UPPER, FORE, THIGH, SHIN, FPS = .29, .265, .445, .43, 60

# name: clip, start, impact, end (seconds), striking limb, where that limb must be at impact, how straight the limb is then
# (None = as recorded), airborne. A suffix after the dot is a fighting style; js/render/moves.js picks one per fighter.
MOVES = {
    'lp':      ('14_03', 9.02, 9.40, 9.72, 'l', (.95, 1.47, 0), .97, 0),
    'lp.b':    ('14_03', 44.60, 44.97, 45.35, 'l', (.95, 1.47, 0), .97, 0),
    'lp.c':    ('14_01', 40.85, 41.23, 41.60, 'l', (.95, 1.47, 0), .97, 0),
    'lp2':     ('14_03', 9.33, 9.63, 10.10, 'rh', (.97, 1.43, .03), .97, 0),
    'lp2.b':   ('14_03', 14.30, 14.70, 15.15, 'rh', (.97, 1.43, .03), .97, 0),
    'hp':      ('13_17', 1.55, 2.00, 2.60, 'rh', (1.14, 1.34, .02), .98, 0),
    'hp.b':    ('13_17', 21.40, 21.87, 22.40, 'rh', (1.14, 1.34, .02), .98, 0),
    'hp.c':    ('14_03', 24.95, 25.37, 25.95, 'rh', (1.10, 1.42, .02), None, 0),
    'lk':      ('135_04', 4.30, 4.87, 5.55, 'lf', (1.10, 1.06, -.02), .997, 0),
    'lk.b':    ('144_09', 11.40, 12.00, 12.70, 'lf', (1.10, 1.06, -.02), .997, 0),
    'hk':      ('135_07', .45, 1.00, 1.75, 'rf', (1.14, 1.52, -.06), .997, 0),
    'hk.b':    ('135_11', 4.50, 5.10, 5.85, 'rf', (1.14, 1.46, -.04), .997, 0),
    'hk.c':    ('144_05', 6.10, 6.70, 7.45, 'rf', (1.10, 1.50, 0), .997, 0),
    'upper':   ('14_03', 20.35, 20.77, 21.40, 'rh', (.50, 1.90, .03), None, 0),
    'upper.b': ('14_02', 14.62, 15.07, 15.75, 'rh', (.50, 1.90, .03), None, 0),
    'super':   ('13_17', 8.45, 8.97, 9.55, 'rh', (1.20, 1.26, .03), .98, 0),
    'jk':      ('75_16', 1.60, 2.03, 2.45, 'rf', (.95, .78, .02), .997, 1),
}
# A boxer keeping light on the feet between punches, stored as offsets from the average stance: clips searched for a calm stretch.
BOB = ('14_01', '14_02', '14_03', '13_17', '13_18')


def rot(ax, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a); o = np.zeros_like(a); i = np.ones_like(a)
    m = {'X': [[i, o, o], [o, c, -s], [o, s, c]], 'Y': [[c, o, s], [o, i, o], [-s, o, c]], 'Z': [[c, -s, o], [s, c, o], [o, o, i]]}[ax]
    return np.moveaxis(np.array(m), (0, 1), (-2, -1))


def load(path):
    """Reads a BVH file: joint names, global rotations and positions, frame time. Frame 0 is a T-pose facing +Z."""
    J, par, off, ch, st, L, k = [], [], [], [], [], open(path).read().split('\n'), 0
    while 'MOTION' not in L[k]:
        w = L[k].split(); k += 1
        if not w: continue
        if w[0] in ('ROOT', 'JOINT', 'End'):
            J.append(w[1] if w[0] != 'End' else J[st[-1]] + '_end'); par.append(st[-1] if st else -1); st.append(len(J) - 1); off.append(None); ch.append([])
        elif w[0] == 'OFFSET': off[st[-1]] = [float(x) for x in w[1:4]]
        elif w[0] == 'CHANNELS': ch[st[-1]] = w[2:]
        elif w[0] == '}': st.pop()
    dt = float(L[k + 2].split()[2]); D = np.array([np.array(l.split(), float) for l in L[k + 3:] if l.strip()])
    N = len(D); G = np.zeros((N, len(J), 3, 3)); P = np.zeros((N, len(J), 3)); c = 0
    for j in range(len(J)):
        R = np.tile(np.eye(3), (N, 1, 1)); T = np.tile(np.array(off[j], float), (N, 1))
        for name in ch[j]:
            v = D[:, c]; c += 1
            if name.endswith('position'): T[:, 'XYZ'.index(name[0])] = v
            else: R = R @ rot(name[0], v)
        if par[j] < 0: G[:, j] = R; P[:, j] = T
        else: p = par[j]; G[:, j] = G[:, p] @ R; P[:, j] = P[:, p] + np.einsum('nij,nj->ni', G[:, p], T)
    return J, G, P, dt


def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def ramp(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def smooth(A, s):
    k = np.exp(-np.arange(-6, 7) ** 2 / (2 * s * s)); k /= k.sum(); Q = np.pad(A, ((6, 6),) + ((0, 0),) * (A.ndim - 1), 'edge')
    return sum(k[i] * Q[i:len(A) + i] for i in range(13))


def angles(R):
    """Inverse of euler() in rig.js: R = Rz(-lean) Rx(roll) Ry(-yaw), in degrees."""
    b = np.arcsin(np.clip(R[:, 2, 1], -1, 1)); a = np.arctan2(-R[:, 0, 1], R[:, 1, 1]); c = np.arctan2(-R[:, 2, 0], R[:, 2, 2])
    return np.degrees(np.stack([-np.unwrap(c), -np.unwrap(a), b], 1))


def slerp_half(A, B):
    U, _, Vt = np.linalg.svd(A + B); return U @ Vt


def prepare(root, clip):
    s, _ = clip.split('_')
    J, G, P, dt = load(f'{root}/{int(s):03d}/{clip}.bvh'); ix = {n: i for i, n in enumerate(J)}
    C = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], float); G = C @ G @ C.T; P = P @ C.T
    G = G @ np.swapaxes(G[:1], -1, -2)  # relative to standing upright
    leg = np.linalg.norm(P[0, ix['LeftUpLeg']] - P[0, ix['LeftLeg']]) + np.linalg.norm(P[0, ix['LeftLeg']] - P[0, ix['LeftFoot']]); P = P * (.875 / leg)
    toe = {s: unit(P[0, ix[s + 'ToeBase']] - P[0, ix[s + 'Foot']]) for s in ('Left', 'Right')}
    return ix, G, P, dt, toe


CLIPS = {}
def convert(root, name, take=None):
    clip, t0, ti, t1, limb, target, straight, air = take or MOVES[name]
    if clip not in CLIPS: CLIPS[clip] = prepare(root, clip)
    ix, G, P, dt, toe = CLIPS[clip]; pick = np.round(np.arange(t0, t1, 1 / FPS) / dt).astype(int); pick = pick[pick < len(P)]; n = len(pick); I = int(round((ti - t0) * FPS))
    sm = max(1, 1 / FPS / dt); G = smooth(G, sm)[pick]; P = smooth(P, sm)[pick]
    U, _, Vt = np.linalg.svd(G); G = U @ Vt
    end = {'l': 'LeftHand', 'rh': 'RightHand', 'lf': 'LeftFoot', 'rf': 'RightFoot'}[limb]
    d = P[I, ix[end]] - P[I, ix['Hips']]; h = np.arctan2(-d[2], d[0]); H = rot('Y', -np.degrees(h)); G = H @ G; P = P @ H.T  # strike along +x
    hip = P[:, ix['Hips']].copy(); base = hip[0].copy(); base[1] = 0; P = P - base + np.array([-.02, 0, 0])
    V = np.zeros((n, SIZE)); put = lambda k, a: V.__setitem__((slice(None), slice(OFF[k], OFF[k] + a.shape[1])), a)
    hq, cq, nq = G[:, ix['Hips']], G[:, ix['Spine1']], G[:, ix['Head']]; sq = slerp_half(hq, cq); pel = P[:, ix['Hips']]; app = lambda R, v: np.einsum('nij,j->ni', R, np.array(v, float))
    if air: P = P - (pel - pel[:1] * 0 - np.array([-.02, .93, 0]))[:, None]  # the simulation does the flying
    hx = (P[:, ix['LeftUpLeg']] + P[:, ix['RightUpLeg']]) / 2 + app(hq, (0, .02, 0))
    feet = {}
    for s, sg in (('Left', -1), ('Right', 1)):
        a, b, c = (P[:, ix[s + k]] for k in ('UpLeg', 'Leg', 'Foot')); H0 = hx + app(hq, (0, -.02, sg * .092))
        k = H0 + THIGH * unit(b - a); feet[s] = [H0, k, k + SHIN * unit(c - b), unit(P[:, ix[s + 'ToeBase']] - c), G[:, ix[s + 'Foot'], :, 2]]
    low = np.minimum(feet['Left'][2][:, 1], feet['Right'][2][:, 1]); dy = .085 - np.percentile(low, 15) if not air else 0; hx[:, 1] += dy
    for s in feet:
        for q in range(3): feet[s][q] = feet[s][q] + np.array([0, dy, 0])
    chest = hx + app(hq, (0, .13, 0)) + app(sq, (0, .16, 0)); hands = {}
    for s, sg in (('Left', -1), ('Right', 1)):
        a, b, c = (P[:, ix[s + k]] for k in ('Arm', 'ForeArm', 'Hand')); S = chest + app(cq, (0, .19, sg * .2)); e = S + UPPER * unit(b - a); hands[s] = [S, e, e + FORE * unit(c - b)]
    # Carry the body so the strike lands where the game expects it, and nudge the limb the rest of the way.
    eff = {'l': hands['Left'][2], 'rh': hands['Right'][2], 'lf': feet['Left'][2], 'rf': feet['Right'][2]}[limb]; miss = np.array(target) - eff[I]; t = np.arange(n); root_ = {'l': hands['Left'][0], 'rh': hands['Right'][0], 'lf': feet['Left'][0], 'rf': feet['Right'][0]}[limb][I]
    if straight: L = (UPPER + FORE if limb in ('l', 'rh') else THIGH + SHIN) * straight; dy_, dz_ = target[1] - root_[1], target[2] - root_[2] - miss[2] * .6; miss[0] = target[0] - np.sqrt(max(.01, L * L - dy_ ** 2 - dz_ ** 2)) - root_[0]
    push = target[0] - eff[I][0] - miss[0]
    bell = ramp(max(0, I - 16), I, t) * (1 - ramp(I + 5, min(n - 1, I + 26), t))
    carry = np.outer(bell, [miss[0], 0, miss[2] * .6]); rest = np.outer(bell, [push, miss[1], miss[2] * .4])
    print(f'{name:6} {clip} frames {n} impact {I} reach gap {np.round(miss, 2)} hips y {hx[:, 1].min():.2f}-{hx[:, 1].max():.2f}')
    hx += carry; put('h', hx); put('hr', angles(hq)); put('c', angles(cq)); put('n', np.clip(angles(nq), [-38, -24, -16], [38, 30, 16]))  # eyes stay on the opponent
    for s, k, pole in (('Left', 'l', 'le'), ('Right', 'rh', 're')):
        S, e, w = (q + carry for q in hands[s]); w = w + (rest if k == limb else 0); sg = -1 if s == 'Left' else 1
        q = e - (S + w) / 2; u = unit(w - S); q = q - u * (q * u).sum(1, keepdims=True); L = np.linalg.norm(q, axis=1, keepdims=True); usual = np.array([-.2, -.8, .6 * sg]); put(k, w); put(pole, smooth(unit(unit(q) * np.minimum(L / .05, 1) + usual * np.maximum(1 - L / .05, 0)), 1.5))
    for s, k, pole in (('Left', 'lf', 'lk'), ('Right', 'rf', 'rk')):
        S, e, w, dr, side = feet[s]; fw = unit(np.stack([side[:, 2], 0 * side[:, 0], -side[:, 0]], 1)); S, e, w = S + carry, e + carry, w + carry + (rest if k == limb else 0); w[:, 1] = np.maximum(w[:, 1], .085 if not air else -9)
        q = e - (S + w) / 2; u = unit(w - S); q = q - u * (q * u).sum(1, keepdims=True); L = np.linalg.norm(q, axis=1, keepdims=True); usual = np.array([1, .1, .1 if s == 'Right' else -.1])
        yaw = np.degrees(np.unwrap(np.arctan2(fw[:, 2], fw[:, 0]))) + np.degrees(np.arctan2(toe[s][2], toe[s][0])); pit = np.degrees(np.arctan2(dr[:, 1], (dr * fw).sum(1))) - np.degrees(np.arcsin(toe[s][1]))  # heading from the ankle's side axis: stays steady on tiptoe
        put(k, np.concatenate([w, yaw[:, None], np.clip(pit, -60 if k == limb or air else -42, 40)[:, None]], 1)); put(pole, smooth(unit(unit(q) * np.minimum(L / .05, 1) + usual * np.maximum(1 - L / .05, 0)), 1.5))
    return V, I


def bob(root):
    """The calmest two and a half seconds of boxing stance, closed into a loop, as offsets from its own average."""
    best = None
    for clip in BOB:
        if clip not in CLIPS: CLIPS[clip] = prepare(root, clip)
        ix, G, P, dt, _ = CLIPS[clip]; q = P[::max(1, int(round(1 / 30 / dt)))]; w = 75
        for i in range(10, len(q) - w - 20, 6):
            a = q[i:i + w + 15]; hip = a[:, ix['Hips']]; l, r = a[:, ix['LeftFoot']] - hip, a[:, ix['RightFoot']] - hip; hl, hr = a[:, ix['LeftHand']] - hip, a[:, ix['RightHand']] - hip
            reach = max(np.hypot(h[:, 0], h[:, 2]).max() for h in (hl, hr)); st = np.hypot(*(l - r)[:, [0, 2]].T)
            if reach > .6 or st.min() < .2 or min(hl[:, 1].min(), hr[:, 1].min()) < -.1: continue
            # Same left-foot-forward side as the game's stance
            f = unit((hl + hr).mean(0) * [1, 0, 1]); fwd = ((l - r) @ f).mean(); still = (l - r).std(0).sum() + np.linalg.norm(hip[w] - hip[0]); alive = hip[:, 1].std()
            score = still + reach + 8 * abs(alive - .018) + 2 * (hl.std(0).sum() + hr.std(0).sum()) + (.3 if fwd < .25 else 0) + np.linalg.norm(a[w] - a[0], axis=-1).mean()
            if best is None or score < best[0]: best = (score, clip, i * max(1, int(round(1 / 30 / dt))) * dt, alive, fwd)
    print('bob', best); _, clip, t, _, _ = best; n = int(2.5 * FPS); V, _ = convert(root, 'bob', (clip, t, t + .1, t + 3.0, 'l', (.38, 1.45, -.06), None, 0))
    c = ramp(0, 30, np.arange(n))[:, None]; L = V[:n].copy(); L = np.where(np.arange(n)[:, None] < 30, V[:n] * c + np.pad(V[n:n + 30], ((0, n - 30), (0, 0))) * (1 - c), L)
    return L - L.mean(0)


if __name__ == '__main__':
    info, raw, at = {}, [], 0
    for m in MOVES:
        V, I = convert(sys.argv[1], m); info[m] = [at, len(V), I]; raw.append(V); at += len(V)
    V = bob(sys.argv[1]); info['bob'] = [at, len(V), 0]; raw.append(V); print('bob spread', {k: np.round(V[:, OFF[k]:OFF[k] + 3].std(0), 3).tolist() for k in ('h', 'c', 'l', 'rh', 'lf')})
    A = np.concatenate(raw); lo, hi = A.min(0), A.max(0); hi = np.where(hi - lo < 1e-4, lo + 1e-4, hi)
    np.round((A - lo) / (hi - lo) * 65535).astype('<u2').tofile(f'{OUT}/moves.bin')
    json.dump(dict(size=SIZE, lo=[round(float(x), 5) for x in lo], hi=[round(float(x), 5) for x in hi], moves=info), open(f'{OUT}/moves.json', 'w'), separators=(',', ':')); print(A.shape, os.path.getsize(f'{OUT}/moves.bin'))
