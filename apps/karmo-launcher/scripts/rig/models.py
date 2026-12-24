"""깊이와 부분 고르기 모델. 저장소에 넣지 않고 RIG_MODELS 폴더에서 읽음 (받는 곳은 README)"""
import os
import cv2
import numpy as np
import onnxruntime as ort

ROOT = os.environ.get('RIG_MODELS', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models'))
_open = {}


def session(name):
    if name not in _open:
        _open[name] = ort.InferenceSession(os.path.join(ROOT, name), providers=['CPUExecutionProvider'])
    return _open[name]


def read(path):
    """투명 그림을 옅은 하늘색 위에 올린 RGB 0~255 와 투명도 0~1"""
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    a = im[..., 3:4].astype(np.float32) / 255
    rgb = (im[..., :3].astype(np.float32) * a + np.array([200, 170, 150], np.float32) * (1 - a))[..., ::-1]
    return rgb, a[..., 0]


MEAN, STD = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)


def depth(path, side=(770, 1148)):
    """가까울수록 큰 값. 그림 크기 그대로"""
    rgb, a = read(path)
    x = ((cv2.resize(rgb, side, interpolation=cv2.INTER_CUBIC) / 255 - MEAN) / STD).transpose(2, 0, 1)[None].astype(np.float32)
    s = session('depth-anything-v2-small.onnx')
    out = s.run(None, {s.get_inputs()[0].name: x})[0].squeeze()
    return cv2.resize(out, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_CUBIC)


class Parts:
    """점을 찍으면 그 물건의 윤곽을 돌려줌"""

    def __init__(self, path):
        rgb, a = read(path)
        self.h, self.w = a.shape
        enc = session('sam/vision_encoder.onnx')
        x = ((cv2.resize(rgb, (1024, 1024), interpolation=cv2.INTER_AREA) / 255 - MEAN) / STD).transpose(2, 0, 1)[None].astype(np.float32)
        self.names = [o.name for o in enc.get_outputs()]
        self.emb = enc.run(None, {enc.get_inputs()[0].name: x})

    def mask(self, pts, box=None, pick=None):
        """pts: [[x, y, 1|0], ...] 그림 픽셀. 1 은 넣을 곳, 0 은 뺄 곳. 돌려주는 값은 (윤곽, 모델이 매긴 확신)"""
        dec = session('sam/prompt_encoder_mask_decoder.onnx')
        kx, ky = 1024 / self.w, 1024 / self.h
        feed = {}
        for i in dec.get_inputs():
            if 'point' in i.name:
                feed[i.name] = np.array([[[[x * kx, y * ky] for x, y, _ in pts]]], np.float32)
            elif 'label' in i.name:
                feed[i.name] = np.array([[[int(k) for *_, k in pts]]], np.int64)
            elif 'box' in i.name:
                feed[i.name] = np.zeros((1, 0, 4), np.float32) if box is None else np.array([[[box[0] * kx, box[1] * ky, box[2] * kx, box[3] * ky]]], np.float32)
            else:
                feed[i.name] = self.emb[self.names.index(i.name)]
        got = dict(zip([o.name for o in dec.get_outputs()], dec.run(None, feed)))
        sure = got['iou_scores'].reshape(-1)
        m = got['pred_masks']
        m = m.reshape(-1, *m.shape[-2:])
        k = int(np.argmax(sure)) if pick is None else pick
        return cv2.resize(m[k], (self.w, self.h), interpolation=cv2.INTER_CUBIC) > 0, float(sure[k])
