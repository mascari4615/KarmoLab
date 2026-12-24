"""움직임 자료 만들기. 손으로 찍은 자리 (spec/*.json) 와 그림에서 ui/rig/*.png 한 장을 만듦.
화소 하나가 그림 위 점 하나 (81x121): 빨강 깊이, 초록 몸 (흔들리지 않는 정도), 파랑 머리 (고개를 따라가는 정도).
찍은 자리는 같은 파일의 rig 글 조각에 JSON 으로 들어감. 형식은 README.
사용: python build.py <그림.webp> <spec.json> <나올.png> [확인.png]"""
import hashlib
import json
import os
import struct
import sys
import tempfile
import zlib
import cv2
import numpy as np

COLS, ROWS = 80, 120
CACHE = os.path.join(tempfile.gettempdir(), 'karmo-rig')
KEEP = ['size', 'head', 'body', 'gaze', 'smile', 'drowse', 'eyes', 'mouth', 'locks', 'float', 'glow', 'thread', 'glitch']


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def spread(v, m):
    """m 이 거짓인 자리를 가까운 값으로 번지게"""
    w = m.astype(np.float32)
    v = v * w
    out, done, k = v.copy(), w.copy(), 3
    while (done < 0.02).any() and k < 1600:
        b, bw = cv2.blur(v, (k, k)), cv2.blur(w, (k, k))
        need = (done < 0.02) & (bw > 0.02)
        out[need] = b[need] / bw[need]
        done[need] = 1
        k = k * 2 + 1
    return np.where(m, v, out)


def poly(shape, pts):
    k = np.zeros(shape, np.uint8)
    cv2.fillPoly(k, [np.array(pts, np.int32)], 1)
    return k.astype(bool)


def cached(path, name, make):
    f = os.path.join(CACHE, hashlib.md5(open(path, 'rb').read()).hexdigest() + '-' + name + '.npy')
    if os.path.exists(f):
        return np.load(f)
    os.makedirs(CACHE, exist_ok=True)
    v = make()
    np.save(f, v)
    return v


def slim(v):
    """실행에 쓰는 값만. 소수는 셋째 자리까지"""
    if isinstance(v, dict):
        return {k: slim(x) for k, x in v.items() if k != 'name'}
    if isinstance(v, list):
        return [slim(x) for x in v]
    return round(v, 3) if isinstance(v, float) else v


def save(path, img, rig):
    ok, png = cv2.imencode('.png', img, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    raw = png.tobytes()
    text = b'rig\0' + json.dumps(slim({k: rig[k] for k in KEEP if k in rig}), separators=(',', ':')).encode('ascii')
    part = struct.pack('>I', len(text)) + b'tEXt' + text + struct.pack('>I', zlib.crc32(b'tEXt' + text))
    at = 8 + 25  # 서명 8, IHDR 25 바로 뒤
    open(path, 'wb').write(raw[:at] + part + raw[at:])


def main(path, spec, out, check=None):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    a = im[..., 3].astype(np.float32) / 255
    H, W = a.shape
    spec['size'] = [W, H]

    def far():
        from models import depth
        return depth(path)
    d = cached(path, 'depth', far)
    m = a > 0.35
    lo, hi = np.percentile(d[a > 0.8], [1, 99.5])
    z = cv2.GaussianBlur(spread(np.clip((d - lo) / (hi - lo), 0, 1).astype(np.float32), m), (0, 0), 14)

    still, cuts, parts = np.zeros(a.shape, np.float32), np.zeros(a.shape, bool), None
    for h in spec.get('hold', []):
        if 'poly' in h:
            k = poly(a.shape, h['poly'])
        else:
            def find(h=h):
                nonlocal parts
                from models import Parts
                parts = parts or Parts(path)
                got, sure = parts.mask(h['pts'], h.get('box'), h.get('pick'))
                got = cv2.morphologyEx((got & m).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
                got = cv2.morphologyEx(got, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
                print(f"  {h.get('name', '')}: 확신 {sure:.2f}, 넓이 {got.mean() * 100:.1f}%")
                return got
            key = 'part-' + hashlib.md5(json.dumps([h['pts'], h.get('box'), h.get('pick')]).encode()).hexdigest()[:12]
            k = cached(path, key, find).astype(bool)
        if h.get('cut'):
            cuts |= k
            continue
        gap = cv2.distanceTransform((~k).astype(np.uint8), cv2.DIST_L2, 5) - 5
        still = np.maximum(still, 1 - smooth(0, h.get('reach', 78), gap))
    if cuts.any():
        still = still * (1 - cv2.GaussianBlur(cuts.astype(np.float32), (0, 0), 9))
    still = cv2.GaussianBlur(still, (0, 0), 6)

    # 머리는 목을 지나며 서서히 따라오고, 옆으로 멀어지면 빠짐
    hd = spec['head']
    c, n = np.array(hd['c'], float), np.array(hd['neck'], float)
    ax = (c - n) / np.linalg.norm(c - n)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    along = (xx - n[0]) * ax[0] + (yy - n[1]) * ax[1]
    off = np.abs(-(xx - n[0]) * ax[1] + (yy - n[1]) * ax[0])
    s0, s1 = hd.get('hold', [-40, 100])
    lim = hd['r'][0] * (1.0 + 0.6 * smooth(s1 - 20, s1 + 130, along))
    head = smooth(s0, s1, along) * (1 - smooth(lim, lim * 1.35, off))
    for q in spec.get('skip', []):
        head = head * (1 - cv2.GaussianBlur(cv2.dilate(poly(a.shape, q).astype(np.uint8), np.ones((25, 25), np.uint8)).astype(np.float32), (0, 0), 16))

    xs = np.clip(np.linspace(0, W, COLS + 1), 0, W - 1).astype(np.float32)
    ys = np.clip(np.linspace(0, H, ROWS + 1), 0, H - 1).astype(np.float32)
    gx, gy = np.meshgrid(xs, ys)
    pick = lambda v: np.clip(np.round(cv2.remap(v.astype(np.float32), gx, gy, cv2.INTER_LINEAR) * 255), 0, 255).astype(np.uint8)
    save(out, np.dstack([pick(head), pick(still), pick(z)]), spec)
    if check:
        cv2.imwrite(check, sheet(im, a, spec, still, head, z))


def sheet(im, a, spec, still, head, z):
    """왼쪽: 빨강이 몸, 노란 선이 머리카락 (초록 점이 뿌리). 가운데: 초록이 머리. 오른쪽: 밝을수록 앞"""
    base = im[..., :3] * a[..., None] + np.array([200, 170, 150]) * (1 - a[..., None])
    over = lambda v, col: np.ascontiguousarray((base * (1 - v[..., None] * .5) + np.array(col) * v[..., None] * .5).clip(0, 255).astype(np.uint8))
    v1, v2 = over(still, [60, 60, 255]), over(head, [80, 220, 80])
    dot = lambda v, q, r, col: cv2.circle(v, (int(q[0]), int(q[1])), int(r), col, -1, cv2.LINE_AA)
    for i, l in enumerate(spec.get('locks', [])):
        cv2.polylines(v1, [np.array(l['p'], np.int32)], False, (0, 255, 255), 5, cv2.LINE_AA)
        for j, q in enumerate(l['p']):
            dot(v1, q, 7 if j else 12, (0, 255, 255) if j else (0, 160, 0))
        cv2.putText(v1, str(i), (int(l['p'][-1][0]) + 10, int(l['p'][-1][1])), 0, 1.1, (0, 0, 0), 3, cv2.LINE_AA)
    for f in spec.get('float', []):
        cv2.circle(v1, (int(f['at'][0]), int(f['at'][1])), int(f['r']), (255, 160, 0), 4, cv2.LINE_AA)
    hd, W = spec['head'], a.shape[1]
    cv2.ellipse(v2, tuple(map(int, hd['c'])), tuple(map(int, hd['r'])), np.degrees(hd.get('tilt', 0)), 0, 360, (0, 255, 255), 5, cv2.LINE_AA)
    dot(v2, hd['neck'], 14, (0, 160, 0))
    cv2.line(v2, (0, int(spec['body']['shoulder'])), (W, int(spec['body']['shoulder'])), (255, 200, 0), 3)
    dot(v2, spec['body']['hip'], 14, (255, 0, 0))
    for g in spec.get('glow', []):
        cv2.circle(v2, tuple(map(int, g['at'])), int(g['r']), tuple(int(255 * x) for x in g['color'][::-1]), 4, cv2.LINE_AA)
    return cv2.resize(np.hstack([v1, v2, np.repeat(z[..., None] * 255, 3, 2).astype(np.uint8)]), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)


if __name__ == '__main__':
    main(sys.argv[1], json.load(open(sys.argv[2], encoding='utf-8')), *sys.argv[3:])
