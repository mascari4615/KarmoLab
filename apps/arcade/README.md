# 오락실 (apps/arcade)

`arcade.mascari4615.com`. 첫 화면 하나에서 파티게임과 보드, 카드, 기록 게임을 고름 (memo change.karmotoys). 배포는 하나 (Worker `karmo-arcade`), 코드는 두 자리.

| 자리 | 담는 것 |
|---|---|
| 여기 `src/` | 첫 화면 (`index.html`, `lobby.css`) 과 파티게임. 묶지 않고 그대로 나감 |
| 여기 `worker/` | 파티게임의 방 서버 |
| `apps/karmolab/src/arcade-lobby.ts` | 첫 화면의 고르기 (세운 게임, 최근에 한 게임, 모든 게임, 열린 방) 와 링크 나누기 |
| `apps/karmolab/src/widgets/arcade/` | 보드, 카드, 기록 게임 58개와 그 상세, 방, 등급전, 복기. 묶음의 시작은 `src/arcade-app.ts`. 게임을 고른 다음에 받음 |
| `apps/karmolab/scripts/build-arcade-site.mjs` | 둘을 `dist/` 로. 게임마다의 장 (`/gomoku/`), 사이트맵도 |

첫 화면에 바로 세우는 게임은 `widgets/arcade/catalog.ts` 에서 `hidden` 이 없는 것. 나머지는 모든 게임 안에.

주소

- `/?r=` 여섯 글자는 파티게임의 방, 다섯 글자는 판의 방 (방 서버 없이 브라우저끼리). `widgets/arcade/host.ts` 의 `boardCode`
- `/?g=` 복기, `/?m=` 편지로 두는 판, `/<게임>/` 그 게임의 상세, `#pack=` KarmoToys 의 내 표에서 들고 온 표
- `/en/`, `/ja/` 판이 그 말로. 파티게임은 한국어뿐

고치며 볼 때는 `npm --prefix ../karmolab run build:arcade -- --bundles` 뒤 저장소 뿌리를 내주는 서버 (`apps/karmolab/scripts/serve-static.mjs`) 로 `/apps/arcade/src/index.html`. 방 서버까지면 `npm run serve`.

## 파티게임

링크로 모여 버튼 셋으로 짧은 게임을 이어 함. 최대 8명, 빈자리는 봇, 최대 열 판에 3분 남짓.

- `src/games.mjs` 게임 열 개의 규칙과 봇. 같은 씨앗과 같은 누름이면 어디서나 같은 결과
- `src/party.mjs` 방의 진행 (제목, 요령, 하기, 결과, 시상대), 하트와 부활
- `src/draw.mjs` 어느 게임을 무엇으로 그릴지와 명화 게임 둘, `src/3d/play/` 3D 게임 장면 (게임 하나에 파일 하나), `src/art.mjs` 와 `src/art/` 그림 조각, `src/ui.mjs` 캔버스 글자, `src/sound.mjs` 소리, `src/app.mjs` 화면과 입력과 연결
- `worker/index.mjs` 방 서버. 방은 전부 Durable Object 하나 안에. 누름만 주고받고 점수는 서버가 매김

그림은 `src/3d/` 가 그때그때 그리는 3D. 화면은 원래 해상도로 그리고, 낮은 해상도는 입히는 그림에만 (네 배로 그려 줄이고 점으로 보임). 사람은 `who.mjs` (몸과 얼굴 만드는 법) 와 `cast.mjs` (여덟 명). 넓적한 머리, 얼굴 아래쪽의 큰 눈, 작은 입, 작은 몸이 약속이고, 까맣게 칠해도 누군지 보여야 함. 첫 화면, 기다리는 곳, 시상대, 컵라면이 여기서 벌어짐. 엄마 몰래와 모기는 일부러 딴판으로, 미술관 명화를 오려 붙임 (움직임은 초당 12번). `3d/three.mjs` 는 three.js 0.188 (MIT) 에서 쓰는 것만 esbuild 로 묶은 것

게임을 더할 때: `games.mjs` 에 규칙, `3d/play/` 에 같은 이름의 장면을 만들고 `all.mjs` 에 등록. 새 글자는 `app.mjs` 의 `LETTERS` 에. 장면은 `node test/play.mjs <주소> <폴더> <게임> [스킨] [사람]` 으로 찍어 봄.

캐릭터는 스킨. 자리 여덟 (딸기부터 고양이) 은 그대로 두고 생김새만 통째로 갈아끼움. 지금은 아이들 (`doll.mjs`) 과 탈 (`cast.mjs`) 두 벌이고 한 판이 끝날 때마다 바뀜. 같은 방은 같은 스킨. 새 스킨은 `3d/skin.mjs` 의 `SKINS` 에 한 줄. 장면은 어느 스킨이 와도 되게 사람의 키와 머리 위 자리를 재서 씀.

시험

- 보드, 카드, 기록 게임은 `apps/karmolab` 의 `test:arcade*`, `smoke:arcade*`. 전부는 `npm run gates:arcade` (주 1회 `karmolab-arcade-checks.yml`). 나갈 폴더 그대로는 `test:arcade:lobby`
- `npm test` 규칙, 봇 솜씨 차이, 진행, 글자
- `npm run serve` (짓고 켬) 를 켠 뒤 `node test/room.mjs http://localhost:8824/` 끊김, 자리, 쏟아붓는 연결, 방 마흔 개
- `npm run serve` 를 켠 뒤 `node test/screen.mjs http://localhost:8824/ <사진 폴더>` 브라우저 셋이 한 방에서. 끝에 `full` 을 붙이면 시상대까지
- `node test/gallery.mjs http://localhost:8824/ <사진 폴더>` 게임마다 그림
- `node test/card.mjs` 링크 미리보기 그림 `src/card.jpg` 를 다시 구움. 첫 화면을 고친 뒤

배포: main 반영 때 자동 (`.github/workflows/deploy-arcade.yml`), 주소 `arcade.mascari4615.com`.

배포하면 하던 경기는 끊김 (방이 새 판으로 바로 바뀌고, 열려 있던 화면은 스스로 새로 받음). 사람 없을 때 올릴 것.

## 그림 출처

전부 미술관이 CC0 또는 Public Domain 으로 공개한 것 (2026-12-25 작품 페이지와 API 로 확인). 새로 더할 때도 이 표시가 있는 것만.

| 조각 | 작품 | 소장 |
|---|---|---|
| kitchen, maid, t_ramen1~3, p1, h1 | 페르메이르, 우유 따르는 하녀 | Rijksmuseum SK-A-2344 |
| sleep, armL, armR, t_mos1~3 | 얀 리번스, 삼손과 델릴라 | Rijksmuseum SK-A-1627 |
| g1, t_mos1 의 모기 | 안셀무스 더 보트, 모기 열세 마리 | Rijksmuseum RP-T-BR-2017-1-6-75 |
| p2, h2 | 프란스 할스, 유쾌한 술꾼 | Rijksmuseum SK-A-135 |
| p6, h6 | 얀 아셀레인, 위협받는 백조 | Rijksmuseum SK-A-4 |
| room, board, board_d, b1 | 반 고흐, 침실 | Art Institute of Chicago 1926.417 |
| gogh, gogh_sleep, t_mom2, p0, h0 | 반 고흐, 자화상 (1887) | Art Institute of Chicago 1954.326 |
| roulin, t_mom3, b0, b2, p3, h3 | 반 고흐, 룰랭 부인 | The Met 1996.435 |
| p4, h4 | 프란스 할스, 말레 바베 | The Met 71.76 |
| p5, h5 | 도슈사이 샤라쿠, 오타니 오니지 | The Met JP2822 |
| yell, fist1, fist2, front, p7, h7 | 조제프 뒤크뢰, 하품하는 자화상 | Getty 71.PA.56 |
| table | 필리프 루소, 햄이 있는 정물 | The Met 1982.320 |
| moth | 얀 반 케설, 나비와 벌레와 까치밥 | Getty (object 103R6G) |
| halo | 아치 액자의 금박 | The Met 1975.1.42b |
| f0 | 금테 액자 | Rijksmuseum SK-L-7015 |
| f1~f4 | 액자 | The Met 1975.1.2549, .2351, .2122, .2297 |

`c0~c2`, `c0f~c2f`, `spill`, `stream` (컵라면과 국물과 물줄기), `mark` (손자국), `console` (게임기) 은 직접 만듦.

`src/art/s/` 는 폰에 보내는 작은 그림. `art/` 의 조각을 고치면 같이 다시 줄일 것 (폭 600 넘으면 0.6배, 나머지 0.75배, `b0~b2` 는 제외).
