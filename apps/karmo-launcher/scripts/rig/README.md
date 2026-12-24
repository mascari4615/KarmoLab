# 움직임 자료

그림 한 장을 살아 있는 캐릭터로 움직이는 데 쓰는 자료와 도구.

- 새 그림을 그리지 않고, 있는 그림 (`ui/img/mascot-*.webp`) 의 화소만 옮김
- 움직이는 곳: 눈 깜박임, 시선, 벌린 입, 고개, 숨, 머리카락, 떠 있는 물건, 빛
- 손으로 적는 것은 `spec/<그림 이름>.json` 하나. 실행에 쓰는 것은 거기서 만든 `ui/rig/<그림 이름>.png` 하나 (10 KB 안팎)
- 엔진은 `ui/scene/rig.js` (계산), `ui/scene/figure.js` (그리기)

## 만드는 순서

```bash
python crop.py <그림.webp> <나올.png> 6 435,300,540,385
```

```bash
python build.py <그림.webp> spec/<이름>.json ../../ui/rig/<이름>.png <확인.png>
```

```bash
node proof.mjs <그림.webp> ../../ui/rig/<이름>.png <나올 이름>
```

```bash
python sky.py
```

1. `crop.py` 로 눈, 입, 머리 둘레를 확대해 좌표를 읽음. 눈금은 원본 픽셀
2. `spec/<이름>.json` 을 적음
3. `build.py` 의 확인 그림에서 몸 (빨강), 머리카락 줄 (노랑), 머리 (초록) 자리를 봄
4. `proof.mjs` 의 `-face.png`, `-body.png` 에서 실제로 움직인 모습을 봄. 어색하면 2 로

`sky.py` 는 하늘 그림 세 장을 바꿨을 때만. 구름만 흐르게 하는 지도 (`ui/img/sky-flow.png`) 를 다시 만듦

준비물: Python 에 `onnxruntime opencv-python-headless numpy`. Playwright 는 `apps/karmolab` 에 깔린 것을 씀 (거기서 `npm install`). 모델은 `RIG_MODELS` 폴더에 둠

- `depth-anything-v2-small.onnx`: Depth Anything V2 Small (Apache-2.0). [onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small/tree/main/onnx) 의 `model.onnx`
- `sam/vision_encoder.onnx`, `sam/prompt_encoder_mask_decoder.onnx`: SAM 2.1 small (Apache-2.0). [onnx-community/sam2.1-hiera-small-ONNX](https://huggingface.co/onnx-community/sam2.1-hiera-small-ONNX/tree/main/onnx) 의 같은 이름 파일. `.onnx_data` 가 있으면 함께

## spec 형식

단위는 원본 그림 픽셀, 각도는 라디안. 화면에는 원본의 3분의 1 크기로 나옴

| 칸 | 뜻 |
| --- | --- |
| `head.c`, `head.r`, `head.tilt` | 머리를 감싼 타원의 가운데, [가로, 세로] 반지름, 기운 각. 모자와 묶은 머리까지 넣고 길게 내려온 머리는 뺌. 정수리가 화면 오른쪽으로 기울면 `tilt` 는 양수 |
| `head.neck` | 고개를 갸웃할 때 도는 축. 턱과 어깨 사이 목 가운데 |
| `head.hold` | 목 축에서 머리 쪽으로 이 구간을 지나며 고개를 따라가는 정도가 0 에서 1 이 됨. 기본 `[-40, 100]` |
| `body.hip`, `body.shoulder` | 허리 축 `[x, y]` 와 어깨선 y. 숨과 기울기는 허리에서 0, 어깨선 위로는 통째로 |
| `size` | 적지 않음. `build.py` 가 그림 크기를 넣음 |
| `smile` | 웃을 때 감은 눈이 위로 휘는 정도. 기본 1. 찢어지거나 이미 웃는 눈이면 줄임 |
| `gaze` | 시선이 움직이는 배율. 기본 1. 흰자가 좁아 눈동자가 뭉개지면 줄임 |
| `eyes[]` | 화면 왼쪽 눈부터. 감았거나 머리카락에 가린 눈은 넣지 않음 |
| `eyes[].up` | 눈이 열린 곳의 위 경계 (위 속눈썹 띠의 아래 가장자리). 왼쪽 끝에서 오른쪽 끝까지 8~12점 |
| `eyes[].low` | 아래 경계. 양 끝 점은 `up` 과 같음. 끝 점은 흰자가 끝나는 곳보다 1~2픽셀 바깥 |
| `eyes[].iris` | 눈동자 `[x, y, 반지름]` |
| `eyes[].lash`, `top`, `bottom`, `meet` | 위 속눈썹 띠 두께 (10), 띠를 포함해 함께 끌려 내려올 위쪽 범위 (34), 아래쪽 범위 (18), 감길 때 만나는 자리 0 위 1 아래 (0.7). 눈썹이 끌려오면 `top` 을 줄임 |
| `mouth` | 벌린 입만. `up`, `low` 를 눈과 같은 방식으로. 입꼬리의 어두운 곳을 다 감싸게 끝 점을 2~3픽셀 바깥에. `max` 는 다물 수 있는 한계 (0.7) |
| `locks[]` | 머리카락이나 끈 한 가닥. `p` 는 뿌리부터 끝까지 3~6점, `r` 은 폭의 절반, `soft` 는 바람을 받는 정도 (긴 뒷머리 1, 묶은 머리 0.5, 앞머리 0.3). `stiff` 는 뻣뻣함, `damp` 는 빨리 멎는 정도 (둘 다 기본 1) |
| `float[]` | 떠 있는 물건. `at`, `r`, `move` [가로, 세로] 픽셀, `turn` 흔들리는 각, `beat` 초당 횟수. 둘레가 비어 있어야 함 |
| `glow[]` | 빛나는 곳. `at`, `r`, `color` [빨, 초, 파] 0~1, `power` 0.2~0.6, `beat` 초당 횟수. 여섯 개까지 |
| `thread` | 손에 쥔 붉은 실. `line` 은 손에서 그림 가장자리까지의 점. 그림에 그려진 실은 지우고 그 자리에 흔들리는 실을 그림. `cut` 이 참이면 끊어진 실 |
| `glitch` | 몸이 가로로 끊기며 어긋나는 정도 0~1. 화면 속에 사는 인물만 |
| `hold[]` | 만들 때만 씀. 흔들리지 않을 몸. `pts` 로 점을 찍으면 (`[x, y, 1]` 넣을 곳, `[x, y, 0]` 뺄 곳) 물건 윤곽을 찾아 줌. `poly` 로 직접 그려도 됨. `reach` 는 몸에서 이만큼 떨어져야 머리카락이 다 자유로워지는 거리 (78, 얼굴은 36). `cut` 이 참이면 그 자리를 몸에서 뺌 |
| `skip[]` | 만들 때만 씀. 머리 옆에 있어도 고개를 따라가면 안 되는 곳 (든 팔) 의 다각형 |

## 잘된 자료의 기준

- 눈: 감은 선이 끊기지 않고 흰 점이 남지 않음. 시선을 옮겨도 눈동자가 둥글고 눈꺼풀을 뚫고 나오지 않음
- 머리: 고개를 돌리면 코와 앞머리가 먼저 움직이고 얼굴 윤곽이 깨지지 않음. 턱이 옷깃을 끌고 가지 않음
- 머리카락: 뿌리는 붙어 있고 끝으로 갈수록 크게 흔들림. 이웃한 가닥 사이가 찢어지지 않음. 옷, 손, 물건은 그대로
- `proof.mjs` 가 세는 접힘: 고개, 숨, 갸웃, 기움은 0칸, 바람은 20칸 이하, 센 바람은 40칸 이하. 실제 버릇으로 40초 움직여도 평균 6칸이 안 되는지는 `scripts/scene.test.mjs` 가 봄

막힐 때

- 옷 가장자리가 물결치면 그 옷을 `hold` 에 넣거나 머리카락 `r` 을 줄임
- 머리카락이 통째로 굳어 있으면 `hold` 가 덮은 것. `cut` 으로 빼거나 `reach` 를 줄임
- 가닥 사이가 찢어지면 이웃한 두 가닥의 방향과 뿌리 높이를 맞추고 `r` 이 서로 겹치게 함
- 옷 위에 얹힌 가는 머리카락은 움직이지 않게 두는 편이 깨끗함
- 뿌리에서 꺾이면 뿌리 점을 머리 타원 가장자리 가까이로 옮김
- 가닥에서 떨어진 잔머리가 끊기면 `r` 을 36~42 로 키워 함께 감쌈
- 둥글고 가파른 눈은 끝 점을 5~9픽셀 바깥까지 잡아야 감은 선이 이어짐
- 점을 찍어도 같은 색 옷까지 잡히면 `hold` 를 `poly` 로 직접 그림
