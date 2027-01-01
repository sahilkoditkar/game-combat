# Converts Microsoft Rocketbox avatars (MIT) into the compact files in models/.
# Usage: python tools/build_models.py <rocketbox checkout> <body or head name> ...   (needs: pip install bpy pillow numpy)
#
# The game's rig stands with its arms straight down, facing +x, y up, right side at +z. Every vertex keeps its original
# A-pose position; the JSON carries one matrix per game bone that takes the A-pose to the rig's rest pose, so the
# deformation stays as clean as the original skinning.
import bpy, json, os, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'models')
BODIES = {'man': 'Professions/Sports_Male_01', 'woman': 'Professions/Sports_Female_01'}
HEADS = {
    'orrin': 'Professions/Business_Male_04', 'sable': 'Adults/Female_Adult_11', 'khepra': 'Professions/Business_Female_01',
    'rusk': 'Professions/Delivery_Male_01', 'ilse': 'Adults/Female_Adult_17', 'marek': 'Professions/Gardener_Male_01',
}
FACE = ('REye', 'LEye', 'MMiddleEyebrow', 'ROuterEyebrow', 'LOuterEyebrow', 'MNose', 'RInnerEyebrow', 'LInnerEyebrow', 'REyeBlinkTop', 'LEyeBlinkTop', 'REyeBlinkBottom', 'LEyeBlinkBottom', 'RCheek', 'LCheek', 'MUpperLip', 'RUpperlip', 'LUpperlip', 'RCaninus', 'LCaninus', 'RMasseter', 'LMasseter', 'RMouthCorner', 'LMouthCorner')
JAW = ('MJaw', 'MBottomLip', 'MTongue', 'LMouthBottom', 'RMouthBottom')

# Game bone order, shared with js/render/rig.js.
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'x0', 'x1',
         'clavL', 'clavR', 'upL', 'upR', 'twL', 'twR', 'jaw', 'lid'] + [f'f{s}{i}{j}' for s in 'LR' for i in range(5) for j in range(3)]
BI = {b: i for i, b in enumerate(BONES)}


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def game(v):  # Blender (faces -y, z up) to game space
    v = np.asarray(v, float)
    return np.stack([-v[..., 1], v[..., 2], -v[..., 0]], -1)


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    ob = next(o for o in bpy.data.objects if o.type == 'MESH')
    ar = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    me = ob.data
    me.calc_loop_triangles()
    M = np.array(ob.matrix_world)
    V = game(np.array([v.co for v in me.vertices]) @ M[:3, :3].T + M[:3, 3])
    N = np.array([c.vector for c in me.corner_normals]) @ np.linalg.inv(M[:3, :3])
    L = np.linalg.norm(N, axis=1, keepdims=True)
    N = game(np.where(L > 1e-6, N / np.maximum(L, 1e-6), [0, 0, 1]))
    UV = np.array([d.uv for d in me.uv_layers[0].data])
    T = np.array([t.loops for t in me.loop_triangles])
    TM = np.array([t.material_index for t in me.loop_triangles])
    LV = np.array([l.vertex_index for l in me.loops])
    names = {g.index: g.name.replace('Bip01 ', '') for g in ob.vertex_groups}
    W = [{names[g.group]: g.weight for g in v.groups if g.weight > 0.002} for v in me.vertices]
    J = {b.name.replace('Bip01 ', ''): game(np.array(ar.matrix_world @ b.head_local)) for b in ar.data.bones}
    return dict(V=V, N=N, UV=UV, T=T, TM=TM, LV=LV, W=W, J=J, mats=[m.name.split('.')[0] for m in me.materials])


def remap(d, vi):
    """Rocketbox weights of one vertex to game bones, splitting the limbs into twist segments."""
    out, J, p = {}, d['J'], d['V'][vi]
    def put(b, w):
        if w > 0: out[b] = out.get(b, 0) + w
    for name, w in d['W'][vi].items():
        if name == 'Pelvis': put('hips', w)
        elif name == 'Spine': put('spine', w)
        elif name == 'Spine1': put('spine', w * 0.5); put('chest', w * 0.5)
        elif name == 'Spine2': put('chest', w)
        elif name == 'Neck': put('neck', w)
        elif name in ('REyeBlinkTop', 'LEyeBlinkTop'): put('lid', w)
        elif name in JAW: put('jaw', w)
        elif name == 'Head' or name in FACE: put('head', w)
        elif name[0] in 'LR' and name[1] == ' ':
            s, part = name[0], name[2:]
            if part == 'Clavicle': put('clav' + s, w)
            elif part in ('UpperArm', 'Forearm'):
                a, b = J[name], J[f'{s} ' + ('Forearm' if part == 'UpperArm' else 'Hand')]
                u = float(np.dot(p - a, b - a) / np.dot(b - a, b - a))
                if part == 'UpperArm': k = float(smooth(0.05, 0.75, u)); put('up' + s, w * (1 - k)); put('arm' + s, w * k)
                else: k = float(smooth(0.15, 0.95, u)); put('fore' + s, w * (1 - k)); put('tw' + s, w * k)
            elif part == 'Hand': put('hand' + s, w)
            elif part.startswith('Finger'):
                q = part[6:]; put(f'f{s}{q[0]}{q[1] if len(q) > 1 else 0}', w)
            elif part == 'Thigh': put('thigh' + s, w)
            elif part == 'Calf': put('shin' + s, w)
            elif part in ('Foot', 'Toe0'): put('foot' + s, w)
    top = sorted(out.items(), key=lambda q: -q[1])[:4]
    t = sum(w for _, w in top)
    return [(BI[b], w / t) for b, w in top]


PART = {**{b: 'torso' for b in ('hips', 'spine', 'chest', 'neck', 'clavL', 'clavR')}, **{b: 'head' for b in ('head', 'jaw', 'lid')}}
for s in 'LR':
    PART.update({b + s: 'arm' + s for b in ('up', 'arm', 'fore', 'tw', 'hand')}); PART.update({b + s: 'leg' + s for b in ('thigh', 'shin', 'foot')})
    PART.update({f'f{s}{i}{j}': 'hand' + s for i in range(5) for j in range(3)}); PART['hand' + s] = 'hand' + s


def indexed(d, tris, part_of):
    """Welds loops that agree on position, normal and uv, and groups triangles by body part."""
    key, P, N, U, I, Wt, groups = {}, [], [], [], [], [], {}
    cache = {}
    for t in tris:
        vs = d['LV'][t]
        for v in vs:
            if v not in cache: cache[v] = remap(d, v)
        name = part_of(vs, cache)
        if name is None: continue
        g = groups.setdefault(name, [])
        for l in t:
            v = d['LV'][l]
            k = (v, *np.round(d['N'][l] * 90).astype(int), *np.round(d['UV'][l] * 4096).astype(int))
            if k not in key:
                key[k] = len(P); P.append(d['V'][v]); N.append(d['N'][l]); U.append(d['UV'][l]); I.append(cache[v])
            g.append(key[k])
    return np.array(P), np.array(N), np.array(U), I, groups


def write(name, d, P, N, U, I, groups, extra):
    lo, hi = P.min(0), P.max(0)
    ulo, uhi = U.min(0), U.max(0)
    q = np.round((P - lo) / (hi - lo) * 65535).astype('<u2')
    u = np.round((U - ulo) / (uhi - ulo) * 65535).astype('<u2')
    n = np.round(N * 127).astype('i1')
    si = np.zeros((len(P), 4), 'u1'); sw = np.zeros((len(P), 4), int)
    for i, w in enumerate(I):
        for k, (b, x) in enumerate(w): si[i, k] = b; sw[i, k] = round(x * 255)
        sw[i, 0] += 255 - sw[i].sum()
    sw = sw.astype('u1')
    idx = np.concatenate([np.array(g, '<u2') for g in groups.values()])
    raw = q.tobytes() + u.tobytes() + n.tobytes() + si.tobytes() + sw.tobytes()
    raw += b'\0' * (-len(raw) % 2) + idx.tobytes()
    open(f'{OUT}/{name}.bin', 'wb').write(raw)
    off, parts = 0, {}
    for k, g in groups.items(): parts[k] = [off, len(g)]; off += len(g)
    f = lambda a: [round(float(x), 5) for x in np.asarray(a).ravel()]
    info = dict(n=len(P), idx=int(len(idx)), lo=f(lo), hi=f(hi), ulo=f(ulo), uhi=f(uhi), parts=parts, joints={k: f(v) for k, v in d['J'].items() if 'Finger' in k or k in ('Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'REye', 'LEye', 'MJaw', 'L Clavicle', 'R Clavicle', 'L UpperArm', 'R UpperArm', 'L Forearm', 'R Forearm', 'L Hand', 'R Hand', 'L Thigh', 'R Thigh', 'L Calf', 'R Calf', 'L Foot', 'R Foot', 'L Toe0', 'R Toe0')}, **extra)
    json.dump(info, open(f'{OUT}/{name}.json', 'w'), separators=(',', ':'))
    print(name, 'verts', len(P), 'tris', len(idx) // 3, parts)


def tone(name, P, N, U, groups):
    """Stores the average skin colour (linear), so bodies and heads from different scans can be matched."""
    im = np.asarray(Image.open(f'{OUT}/{name}-c.webp').convert('RGB'), float) / 255; s = len(im)
    if 'head' in groups:
        v = np.unique(groups['head']); y = P[v, 1]; top = y.max()
        v = v[(N[v, 0] > .45) & (y > top - .17) & (y < top - .1) & (np.abs(P[v, 2]) < .06)]
    else: v = np.unique(np.concatenate([groups['armL'], groups['armR']]))
    c = im[np.clip(((1 - U[v, 1]) * s).astype(int), 0, s - 1), np.clip((U[v, 0] * s).astype(int), 0, s - 1)]
    c = np.median(c, 0); info = json.load(open(f'{OUT}/{name}.json')); info['tone'] = [round(float(x), 4) for x in np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)]
    json.dump(info, open(f'{OUT}/{name}.json', 'w'), separators=(',', ':')); print(name, 'tone', np.round(c * 255))


def texture(src, out, size, q, alpha=None, rough=None, plain=None):
    im = Image.open(src).convert('RGB').resize((size, size), Image.LANCZOS)
    if plain: im.paste(plain[1], tuple(round(x * size) for x in plain[0]))  # paints over swimwear that costumes do not cover
    if rough:  # roughness rides in the normal map's blue channel; z is rebuilt in the shader
        s = np.asarray(Image.open(rough).convert('L').resize((size, size), Image.LANCZOS), float)
        a = np.asarray(im).copy(); a[..., 2] = np.clip(215 - s * 0.9, 70, 235).astype('u1'); im = Image.fromarray(a)
    if alpha: im.putalpha(Image.open(alpha).convert('RGBA').split()[3].resize((size, size), Image.LANCZOS))
    im.save(f'{OUT}/{out}.webp', quality=q, method=6, alpha_quality=70)


def angry(d):
    """Sets a scowl into the neutral face by moving the brow bones' share of each vertex."""
    mv = {'RInnerEyebrow': (0.001, -0.0055, 0.002), 'LInnerEyebrow': (0.001, -0.0055, -0.002), 'MMiddleEyebrow': (0.002, -0.0055, 0), 'ROuterEyebrow': (0, 0.0015, 0), 'LOuterEyebrow': (0, 0.0015, 0), 'RMouthCorner': (0, -0.003, 0), 'LMouthCorner': (0, -0.003, 0), 'RCaninus': (0, 0.0015, 0), 'LCaninus': (0, 0.0015, 0)}
    for i, w in enumerate(d['W']):
        for b, m in mv.items():
            if b in w: d['V'][i] += np.array(m) * w[b]


def main(root, names):
    os.makedirs(OUT, exist_ok=True)
    A = f'{root}/Assets/Avatars/'
    for name in names:
        src = BODIES.get(name) or HEADS[name]
        base = src.split('/')[1]
        d = load(f'{A}{src}/Export/{base}.fbx'); tx = f'{A}{src}/Textures/'
        if name in BODIES:
            k = next(i for i, m in enumerate(d['mats']) if m.endswith('_body'))
            def part(vs, c):
                t = {}
                for v in vs:
                    for b, w in c[v]: p = PART[BONES[b]]; t[p] = t.get(p, 0) + w
                return max(t, key=t.get)
            r = indexed(d, d['T'][d['TM'] == k], part); write(name, d, *r, {})
            m = d['mats'][k]
            top = (.281, .762, .719, 1) if name == 'woman' else None
            texture(f'{tx}{m}_color.tga', f'{name}-c', 2048, 84, plain=top and (top, (208, 160, 120))); texture(f'{tx}{m}_normal.tga', f'{name}-n', 2048, 86, rough=f'{tx}{m}_specular.tga', plain=top and (top, (128, 128, 150)))
            tone(name, r[0], r[1], r[2], r[4])
        else:
            angry(d)
            k = next(i for i, m in enumerate(d['mats']) if m.endswith('_head')); o = next((i for i, m in enumerate(d['mats']) if 'opacity' in m), None)
            tr = np.concatenate([d['T'][d['TM'] == k]] + ([d['T'][d['TM'] == o]] if o is not None else []))
            op = set(map(tuple, d['T'][d['TM'] == o])) if o is not None else set()
            # Hair cards live in their own group because they need the alpha texture.
            def write_head():
                sets = [('head', d['T'][d['TM'] == k])] + ([('hair', d['T'][d['TM'] == o])] if o is not None else [])
                P = N = U = None; I = []; G = {}; off = 0
                for nm, t in sets:
                    p, n, u, i, g = indexed(d, t, lambda vs, c, nm=nm: nm)
                    P = p if P is None else np.concatenate([P, p]); N = n if N is None else np.concatenate([N, n]); U = u if U is None else np.concatenate([U, u])
                    I += i; G[nm] = [x + off for x in g[nm]]; off += len(p)
                write(name, d, P, N, U, I, G, {}); return P, N, U, G
            r = write_head(); m = d['mats'][k]
            texture(f'{tx}{m}_color.tga', f'{name}-c', 1024, 88); texture(f'{tx}{m}_normal.tga', f'{name}-n', 1024, 88, rough=f'{tx}{m}_specular.tga')
            tone(name, *r)
            if o is not None: q = d['mats'][o]; texture(f'{tx}{q}_color.tga', f'{name}-h', 512, 84, alpha=f'{tx}{q}_color.tga')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:] or [*BODIES, *HEADS])
