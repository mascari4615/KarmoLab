# WM 세계

운도, 가마, 한울의 세계 지도와 행성 편집기. 같은 높이, 생물군계 데이터를 평면 지도와 구면에 투영한다. 완성된 지도 이미지를 행성에 붙이지 않는다.

## 실행

이 폴더에서 실행:

```sh
npm ci
npm run dev
```

로컬 주소는 `http://127.0.0.1:8874/atlas/`.

검사와 정적 빌드:

```sh
npm test
npm run build
```

## 공식 게임 사이트

`official/data/home.json`은 홈의 장면과 화면 문구, `site.json`은 인물과 세계 페이지, `news.json`은 공지, `wiki-editorial.json`은 위키 편집과 표현 규칙을 관리한다. 화면 템플릿은 이 자료를 읽는다. 생성된 HTML과 `*.generated.json`은 편집 대상이 아니다. 정본 인물 문서에 공개 소개와 대표 대사를 지정하면 위키와 검색에 자동으로 등장한다. 홈과 인물 페이지는 같은 기록을 읽으며, `site.json`의 `people`에 삽화와 소개를 준비한 인물만 배치한다. 검색 색인은 별도 JSON 파일로 제공한다.

다운로드의 정본은 WM GitHub Releases다. 새 개발판은 공개된 prerelease, ZIP, 빌드 manifest, 태그 커밋과 해시가 일치해야 선택된다. 과거 파일의 빌드 종류는 원래대로 보존한다. 위키는 현재 다운로드의 정확한 태그와 커밋에서 Unity 자료를 읽는다.

홈은 게임의 타이틀 화면이다. 글과 버튼은 `home.mjs`가 만든 HTML에 들어 있고, 뒤의 그림은 `official/stage/`가 맡는다. 장면마다 정지 그림이 먼저 뜨고 준비되면 같은 구도의 3D가 이어받는다. WebGL이 없거나 기기가 느리거나 모션 줄이기를 켰으면 정지 그림으로 끝까지 볼 수 있다. 스크립트가 없으면 장면이 차례로 놓인 문서가 된다.

- `steps.js`: 장면마다 장소, 카메라, 서 있는 인물. `picture.js`: 정지 그림, 3D, 영상 사이의 전환. `page.js`: 화면, 커서, 키보드, 대사.
- 장면, 인물, 구도를 바꾼 뒤에는 `node official/stage/stills.mjs`로 정지 그림과 이름표 위치(`marks.json`)를 다시 찍는다. 장면 이름을 뒤에 적으면 그것만 찍는다. `TRY=폴더`를 주면 저장소 그림을 건드리지 않고 시험한다.
- 인물과 장소는 게임 저장소의 모델과 재질을 옮긴 것이다. 그림 출처는 memo의 `wm/reference/official-portal-20261225/README.md`에 있다.

웹 게임은 열려 있을 때만 홈에 보인다. 홈이 `/official/play-status.json`을 읽어 열려 있으면 입장 버튼을 더하고, 닫혀 있으면 아무 말도 하지 않는다. 닫혀 있을 때 `/play/`로 온 사람은 홈으로 보낸다. 다른 게임 경로와 WebSocket은 그대로 통과한다.

메인 브랜치의 사이트 변경과 서명된 WM 릴리스 또는 memo 편집 이벤트로 `Deploy WM official site`를 실행한다. 15분 일정이 누락된 신호를 다시 확인한다. 소스가 동일하면 배포를 생략하고 추출이나 검증 실패 시 직전 성공본이 계속 제공된다. 운영 자료가 가리키는 빌드는 `/official/source-state.json`에서 확인한다.

로컬에서 `npm run build:official`을 실행하면 정본을 갱신하고 게임 자료를 다시 추출해 빌드한다. 작업공간 밖에서는 `KARMODDRINE_MEMO_PATH`에 memo, `PORTAL_GAME_CHECKOUT`에 게임 저장소 절대 경로를 지정한다. 그 뒤 `npm run test:official`로 검사한다. 네트워크 없이 마지막으로 받은 자료를 재현하는 명령은 `npm run build:official:cached`다.

## 지도 편집과 저장

- `세계 편집`에서 행성 생성, 복제, 높이와 생물군계 칠하기, 장소 기록, 실행 취소, 다시 실행.
- 행성에서 회전은 카메라 이동이다. 가마를 향한 방향과 낮, 밤은 행성에 고정된다.
- 편집 도구를 접어도 선택한 붓은 유지된다. 지도와 행성에서 붓의 범위 확인 가능.
- IndexedDB에 행성별 자동 저장. 예전 localStorage 저장본도 읽는다. JSON 내보내기, 불러오기는 별도 사본으로 보관.
- 브라우저 저장은 기기 사이에 동기화되지 않는다. 옮기거나 보관할 때 JSON 내보내기를 사용한다.

## 구성

- `source-coasts.mjs`: 손그림에서 옮긴 해안 좌표.
- `landform.mjs`: 높이 생성과 침식. 생성 worker에서 실행.
- `fields.mjs`, `atlas.mjs`, `planet.mjs`: 숫자 배열을 GPU로 전달하고 지도, 행성 렌더.
- `hydrology.mjs`, `weather-field.mjs`: 파생 배수선과 구름 수치장. 별도 worker에서 계산.
- `terrain.mjs`, `editor.mjs`, `storage.mjs`: 편집, 구면 보간, 저장, 복구와 파일 검증.

신규 지형은 768×432, 기존 256×144 JSON도 지원한다. 지도 사진의 범위가 행성 전체인지, 실제 위경도, 거리와 미확정 지명은 세계관 확정 사항이 아니다. 생성한 산줄기, 배수선, 구름은 편집 가능한 잠정 표현이다.

2026-11-18 검증: 관련 테스트17개와 build 통과. FHD, QHD, 390×844에서 표시 검토, 새 행성, JSON 왕복, 복원 조작 확인. 성능 계측은 `#stage`의 data 속성에서 조작 구간의 프레임 분포와 긴 작업을 확인한다. 수치는 검증한 PC의 짧은 조작 구간이며 모든 기기의 성능을 보장하지 않는다.

## 배포

`https://wm.mascari4615.com/atlas/` 전용 정적 앱. 공식 홈은 `/`, 실시간 게임은 `/play/`에서 열린다. 게임 서버와 WebSocket은 같은 도메인을 사용한다. `wrangler.toml`의 경로와 Vite의 base를 함께 유지해야 한다.

`Deploy WM atlas` workflow는 이 앱 변경 시 테스트와 빌드 후 정적 파일을 배포한다. 인증은 저장소의 `CLOUDFLARE_API_TOKEN`을 사용하며 브라우저 앱에는 포함하지 않는다.

Noto Sans KR, Noto Serif KR의 라이선스는 `public/fonts/*-OFL.txt`에 포함한다. 원본 지도는 직접 그린 그림이다.
