"""하늘 세 장에서 구름만 흔들리게 할 지도 (ui/img/sky-flow.png). 빨강 낮, 초록 노을, 파랑 밤. 밝을수록 많이 움직임.
사용: python sky.py"""
import os
import cv2
import numpy as np

IMG = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../ui/img/')
MOON = {'twilight': (1530, 165), 'dusk': (1522, 146)}


def clouds(name):
    im = cv2.cvtColor(cv2.imread(IMG + f'sky-{name}.webp'), cv2.COLOR_BGR2LAB).astype(np.float32)
    h, w = im.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # 결이 있는 곳이 구름. 매끈한 하늘과 그라데이션은 0
    t = sum(k * np.abs(im[..., c] - cv2.GaussianBlur(im[..., c], (0, 0), 10)) for c, k in ((0, 1.0), (1, 1.4), (2, 1.4)))
    t = cv2.GaussianBlur(t, (0, 0), 14)
    lo, hi = np.percentile(t, [25, 92])
    t = np.clip((t - lo) / (hi - lo), 0, 1)
    # 구름 속까지 한 덩어리로 움직이게 메움
    small = cv2.resize(t, (w // 8, h // 8), interpolation=cv2.INTER_AREA)
    small = cv2.morphologyEx(small, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21)))
    t = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
    if name == 'village':  # 땅은 그대로
        t *= 1 - np.clip((yy / h - 0.78) / 0.06, 0, 1)
    if name == 'dusk':  # 먼 구름 바다는 조금만
        t *= 1 - 0.75 * np.clip((yy / h - 0.86) / 0.05, 0, 1)
    if name in MOON:
        mx, my = MOON[name]
        t *= np.clip((np.hypot(xx - mx, yy - my) - 70) / 110, 0, 1)
    return np.clip(cv2.GaussianBlur(t, (0, 0), 26) * 1.15, 0, 1)


m = np.dstack([clouds(n) for n in ('dusk', 'twilight', 'village')])
out = cv2.resize((m * 255).astype(np.uint8), (96, 64), interpolation=cv2.INTER_AREA)
cv2.imwrite(IMG + 'sky-flow.png', out, [cv2.IMWRITE_PNG_COMPRESSION, 9])
