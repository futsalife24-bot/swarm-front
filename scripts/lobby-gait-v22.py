"""v20b の M1 から6クリップだけを再生成。Python 3.12 + NumPy。
使い方は docs/lobby-gait-v22.md を参照。入力原本は上書きしない。
"""
import argparse
import json
import struct
import hashlib
from pathlib import Path

import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument('baseline', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
if args.output.exists():
    parser.error('新しい出力先を指定してください')
b = bytearray(args.baseline.read_bytes())
if __debug__ is False or hashlib.sha256(b).hexdigest() != 'a852a3ae0461a43ee00aa4cd0c995fad3e74f0dd7f598eb30346248179ec6775':
    parser.error('v20b 原本と検証有効な Python が必要です')
n = struct.unpack_from('<I', b, 12)[0]
g = json.loads(b[20:20 + n])
nodes = g['nodes']
names = [x.get('name', '') for x in nodes]

def acc(i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    dtype = {5126: '<f4', 5123: '<u2', 5121: 'u1', 5125: '<u4'}[a['componentType']]
    width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    offset = 28 + n + v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(b, dtype, a['count'] * width, offset).reshape(-1, width)


def tracks(a):
    result = {}
    for channel in a['channels']:
        target = channel['target']
        sampler = a['samplers'][channel['sampler']]
        key = (names[target['node']], target['path'])
        result[key] = acc(sampler['input']).ravel(), acc(sampler['output'])
    return result


targets = {'Lobby_Walk', 'Lobby_WalkStart', 'Lobby_WalkStop',
           'Run', 'Lobby_RunStart', 'Lobby_RunStop'}
clips = {a['name']: a for a in g['animations'] if a['name'] in targets}
assert clips.keys() == targets


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)

def rot(q):
    x, y, z, w = unit(q).T
    return np.array([
        [1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * z * w, 2 * x * z + 2 * y * w],
        [2 * x * y + 2 * z * w, 1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * x * w],
        [2 * x * z - 2 * y * w, 2 * y * z + 2 * x * w, 1 - 2 * x * x - 2 * y * y]
    ]).transpose(2, 0, 1)

def mul(m, v):
    return (m @ v[..., None])[..., 0]

def pose(a, t):
    tr = tracks(a)
    P = {}
    R = {}

    def visit(i, p, r):
        k = names[i]

        def get(prop, d):
            if (k, prop) not in tr:
                return np.tile(nodes[i].get(prop, d), (len(t), 1))
            ts, x = tr[k, prop]
            return np.array([np.interp(t, ts, y) for y in x.T]).T
        P[k] = p + mul(r, get('translation', [0] * 3))
        R[k] = r @ rot(get('rotation', [0, 0, 0, 1]))
        for j in nodes[i].get('children', []):
            visit(j, P[k], R[k])
    visit(names.index("Root"), 0, np.eye(3))
    return (P, R)
skin = g['skins'][0]
ib = acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
m = g['meshes'][0]['primitives'][0]['attributes']
xyz = acc(m['POSITION'])
jnt = acc(m['JOINTS_0'])
wt = acc(m['WEIGHTS_0'])

def shoe(s):
    j = skin['joints'].index(names.index('Foot_' + s))
    v = xyz[(jnt[range(len(wt)), wt.argmax(1)] == j) & (xyz[:, 1] < xyz[:, 1].min() + 0.07)]
    return v @ ib[j, :3, :3].T + ib[j, :3, 3]

def soles(P, R, s):
    k = 'Foot_' + s
    return P[k][:, None, :] + shoe(s) @ R[k].transpose(0, 2, 1)

def sample(a, hz=240):
    T = max((max(t) for t, x in tracks(a).values()))
    t = np.linspace(0, T, round(T * hz) + 1)
    return (t, *pose(a, t))


def dot(a, b):
    return (a * b).sum(-1, keepdims=True)

def inv(q):
    return q * [-1, -1, -1, 1]

def product(a, b):
    v, w = (a[:, :3], a[:, 3:])
    u, s = (b[:, :3], b[:, 3:])
    return unit(np.c_[v * s + w * u + np.cross(v, u), w * s - dot(v, u)])

def turn(a, b):
    a, b = (unit(a), unit(b))
    return unit(np.c_[np.cross(a, b), 1 + dot(a, b)])

def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)

def apply(name, a):
    tr = tracks(a)
    t, move = tr['Pelvis', 'translation']
    P, R = pose(a, t)
    run = 'Run' in name
    gain = np.ones(len(t))
    if name.endswith('Start'):
        gain = smooth((t - (0.33 if run else 0.42)) / 0.77)
    if name.endswith('Stop'):
        gain = smooth((1.32 - t) / 0.98)
    # 骨盤補正を静止端で消し、定常端で全量にする。
    offset = np.zeros_like(P['Pelvis'])
    offset[:, 0] = -move[:, 0] * gain * (0.23 if run else 0.26)
    vertical = (move[:, 1] - (0.878 if run else 0.908)) * (0.38 if run else 0.25) - 0.002
    if run:
        # 境界±2 mmの区間で直線から一定値へ二次曲線でつなぎ、傾きを連続にする。
        width = 0.002
        for limit, sign in [(-0.013, 1), (0.006, -1)]:
            distance = sign * (vertical - limit)
            rounded = np.maximum(distance + width, 0) ** 2 / (4 * width)
            vertical = np.where(distance < width, limit + sign * rounded, vertical)
    offset[:, 1] = gain * np.clip(vertical, -0.013, 0.006)
    move[:] += offset
    for s, sign in [('L', -1), ('R', 1)]:
        u, l, f = [k + '_' + s for k in ['UpperLeg', 'LowerLeg', 'Foot']]
        h, k, e = (P[u], P[l], P[f])
        start = h + offset
        end = e.copy()
        # 走行の歩隔は遊脚中だけ変更し、支持中は左右それぞれ一定。
        if run:
            width = 1
            if name.endswith('Start'):
                begin, duration = (1.14, 0.43) if s == 'L' else (0.66, 0.48)
                width = smooth((t - begin) / duration)
            if name.endswith('Stop'):
                finish = 1.09 if s == 'R' else 0.7
                width = smooth((finish - t) / 0.4)
            end[:, 0] += 0.029 * sign * width
        # 0.1 mm の余裕でキー間補間の沈み込みを吸収。静止端ではゼロ。
        end[:, 1] += 0.0001 * smooth(t / 0.1) * smooth((1.6 - t) / 0.1) if name.endswith(('Start', 'Stop')) else 0.0001
        if name.endswith('Start'):
            end[:, 1] += 0.0001 * smooth((t - 1.5) / 0.1)
        if name.endswith('Stop'):
            end[:, 1] += 0.0001 * smooth((0.1 - t) / 0.1)
        lift = soles(P, R, s)[:, :, 1].min(1)
        end[:, 1] += gain * (-0.057 * smooth((lift - 0.03) / 0.22) if run else 0.019 * smooth((lift - 0.004) / 0.042))
        # 元の膝を脚軸に垂直な面へ射影し、二骨長から新しい膝位置を解く。
        v = end - start
        d = np.linalg.norm(v, axis=1, keepdims=True)
        axis = unit(v)
        A = dot(k - h, k - h)
        B = dot(e - k, e - k)
        along = (A - B + d * d) / (2 * d)
        assert np.min(A - along ** 2) > 0, (name, s, np.min(A - along ** 2))
        pole = unit(k - h - axis * dot(k - h, axis))
        mid = start + axis * along + pole * np.sqrt(A - along ** 2)
        parent = np.tile([0.0, 0, 0, 1], (len(t), 1))
        for node, pre, post, world in [(u, k - h, mid - start, 'Pelvis'), (l, e - k, end - mid, u), (f, None, None, l)]:
            q = tr[node, 'rotation'][1]
            basis = R[world].transpose(0, 2, 1)
            delta = turn(mul(basis, pre), mul(basis, post)) if node != f else np.tile([0.0, 0, 0, 1], (len(t), 1))
            q[:] = product(product(inv(parent), delta), q.copy())
            parent = turn(mul(R[node].transpose(0, 2, 1), pre), mul(R[node].transpose(0, 2, 1), post)) if node != f else None
    # 胸郭の逆回旋を左右の肩を結ぶ線に合わせる。
    a0 = P['UpperArm_L'] - P['UpperArm_R']
    yaw = np.arctan2(a0[:, 2], -a0[:, 0]) * gain * (0.13 if run else 0.46)
    axis = R['Pelvis'][:, 1, :]
    spine = tr['Spine', 'rotation'][1]
    spine[:] = product(np.c_[axis * np.sin(yaw[:, None] / 2), np.cos(yaw / 2)], spine.copy())
    # 追加した世界鉛直軸回転だけを、元の胸座標に変換して首で相殺する。
    neck_t, neck = tr['Neck', 'rotation']
    assert np.array_equal(neck_t, t)
    inverse_axis = -R['Chest'][:, 1, :]
    counter = np.c_[inverse_axis * np.sin(yaw[:, None] / 2), np.cos(yaw / 2)]
    neck[:] = product(counter, neck.copy())
# 元のバイナリ配置を保ち、変更した出力の境界値を単精度に戻す。
original = bytes(b)
for key, a in clips.items():
    apply(key, a)
for a in clips.values():
    for c in a['channels']:
        i = a['samplers'][c['sampler']]['output']
        x = acc(i)
        meta = g['accessors'][i]
        if 'min' not in meta:
            continue
        off = x.ctypes.data - np.frombuffer(b, 'B').ctypes.data
        if original[off:off + x.nbytes] == x.tobytes():
            continue
        for key, fn in [('min', np.min), ('max', np.max)]:
            meta[key] = [float(format(v, '.9g')) for v in fn(x, axis=0)]
raw = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode()
assert len(raw) <= n
b[20:20 + n] = raw.ljust(n)
# 変更対象外のバイトと全メタデータを照合する。
old = original
new = bytes(b)
result = json.loads(new[20:20 + n])
g = json.loads(old[20:20 + n])
changed = set()
for i, a in enumerate(g['accessors']):
    x = acc(i)
    offset = x.ctypes.data - np.frombuffer(b, 'B').ctypes.data
    if old[offset:offset + x.nbytes] != x.tobytes():
        changed.add(i)
        if 'min' in a:
            for key, fn in [('min', np.min), ('max', np.max)]:
                a[key] = result['accessors'][i][key]
                assert np.array_equal(np.array(a[key], dtype='f'), fn(x, axis=0))
allowed = set()
for a in g['animations']:
    for c in a['channels']:
        s = a['samplers'][c['sampler']]
        i = s['output']
        assert s['input'] not in changed
        if i in changed:
            k = names[c['target']['node']]
            assert a['name'] in clips and (k, c['target']['path']) in [('Pelvis', 'translation')] + [(v, 'rotation') for v in ['Spine', 'Neck', 'UpperLeg_L', 'LowerLeg_L', 'Foot_L', 'UpperLeg_R', 'LowerLeg_R', 'Foot_R']], (a['name'], k)
            allowed.add(i)
assert allowed == changed and len(changed) == 54
proof = bytearray(old)
for i in changed:
    x = acc(i)
    offset = x.ctypes.data - np.frombuffer(b, 'B').ctypes.data
    proof[offset:offset + x.nbytes] = x.tobytes()
assert proof[20 + n:] == new[20 + n:] and proof[:20] == new[:20] and (result == g)
print('54 output accessors only. Bounds updated. All other BIN bytes and JSON fields identical.', len(new), hashlib.sha256(new).hexdigest())
for k, a in clips.items():
    hz = 480
    b[:] = old
    t, p, r = sample(a, hz)
    b[:] = new
    t, P, R = sample(a, hz)
    # 開始・停止も含め、頭の世界姿勢が元の動きから外れていないことを確認。
    delta = R['Head'] @ r['Head'].transpose(0, 2, 1)
    cosine = (np.trace(delta, axis1=1, axis2=2) - 1) / 2
    error = np.degrees(np.arccos(np.clip(cosine, -1, 1))).max()
    assert error < 0.001, (k, error)
    print(k, 'max head rotation error deg', error)
    for s in 'LR':
        F = soles(P, R, s)
        f = soles(p, r, s)
        y = F[:, :, 1].min(1)
        ground = y < 0.002
        delta = F - f
        speed = np.diff(delta, axis=0)[ground[1:] & ground[:-1]]
        assert y.min() > -1e-05 and abs(speed).max() < 1e-05
        print(k, s, 'min mm %.5f contact differential mm/frame %.5f contact height change mm %.5f' % (y.min() * 1000, abs(speed).max() * 1000, abs(delta[ground, :, 1]).max() * 1000))
        if k in ['Run', 'Lobby_Walk']:
            v = np.diff(F, axis=0)
            v[:, :, 2] -= a['extras']['distanceM'] / (len(t) - 1)
            ii = np.arange(len(v))[ground[1:] & ground[:-1]]
            drift = np.linalg.norm(v[ii, F[ii, :, 1].argmin(1)][:, [0, 2]], axis=1) * 1000
            print('lowest vertex travel mm/interval mean max sum', drift.mean(), drift.max(), drift.sum())
for run in ('Lobby_Walk', 'Run'):
    for name, i, j in [(run, 0, -1), ('Lobby_' + run.split('_')[-1] + 'Start', -1, 0), ('Lobby_' + run.split('_')[-1] + 'Stop', 0, 0)]:
        p, r = pose(clips[name], [0 if i == 0 else 1.6])
        q, u = pose(clips[run], [0 if j == 0 else float(sample(clips[run])[0][-1])])
        assert max((abs(p[k] - q[k]).max() for k in p)) < 1e-05
        print(name, 'join max joint mm', max((abs(p[k] - q[k]).max() for k in p)) * 1000)
with args.output.open('xb') as output:
    output.write(new)
