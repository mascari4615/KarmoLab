"""그림 일부를 확대하고 원본 픽셀 눈금을 얹음. 점을 찍을 자리를 읽는 데 씀.
사용: python crop.py <그림.webp> <나올.png> <배율> x0,y0,x1,y1 [x0,y0,x1,y1 ...]   여러 곳이면 세로로 붙임"""
import sys
import cv2
import numpy as np


def crop(im, box, k, grid):
    x0, y0, x1, y1 = box
    c = im[max(0, y0):y1, max(0, x0):x1].astype(np.float32)
    x0, y0 = max(0, x0), max(0, y0)
    a = c[..., 3:4] / 255
    v = c[..., :3] * a + np.array([200, 170, 150], np.float32) * (1 - a)
    v = np.ascontiguousarray(cv2.resize(v, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC).clip(0, 255).astype(np.uint8))
    for axis, (lo, hi) in enumerate([(x0, x0 + c.shape[1]), (y0, y0 + c.shape[0])]):
        for q in range((lo // grid + 1) * grid, hi, grid):
            at = int((q - lo) * k)
            major = q % (grid * 5) == 0
            p, r = ((at, 0), (at, v.shape[0])) if axis == 0 else ((0, at), (v.shape[1], at))
            cv2.line(v, p, r, (0, 255, 255) if major else (90, 200, 90), 1)
            if major or grid * k >= 55:
                cv2.putText(v, str(q), (at + 2, 12) if axis == 0 else (2, at - 3), 0, 0.42, (0, 0, 255), 1, cv2.LINE_AA)
    return v


if __name__ == '__main__':
    path, out, k = sys.argv[1], sys.argv[2], float(sys.argv[3])
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    grid = 100 if k < 1.5 else 50 if k < 3 else 20 if k < 8 else 10
    rows = [crop(im, list(map(int, b.split(','))), k, grid) for b in sys.argv[4:]]
    w = max(r.shape[1] for r in rows)
    cv2.imwrite(out, np.vstack([cv2.copyMakeBorder(r, 0, 6, 0, w - r.shape[1], cv2.BORDER_CONSTANT) for r in rows]))
