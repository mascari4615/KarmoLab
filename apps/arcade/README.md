# 오락실 (apps/arcade)

링크로 모여 버튼 셋으로 짧은 게임을 이어 하는 파티게임 사이트. 최대 8명, 빈자리는 봇, 최대 열 판에 3분 남짓.

- `src/games.mjs` 게임 열 개의 규칙과 봇. 같은 씨앗과 같은 누름이면 어디서나 같은 결과
- `src/party.mjs` 방의 진행 (제목, 요령, 하기, 결과, 시상대), 하트와 부활
- `src/draw.mjs` 그림, `src/sound.mjs` 소리, `src/app.mjs` 화면과 입력과 연결
- `worker/index.mjs` 방 서버. Durable Object 하나가 방 하나. 누름만 주고받고 점수는 서버가 매김

게임을 더할 때: `games.mjs` 에 규칙, `draw.mjs` 의 `S` 에 같은 이름의 그림. 시험이 나머지를 봄. 새 글자는 `app.mjs` 의 `LETTERS` 에.

시험

- `npm test` 규칙, 봇 솜씨 차이, 진행, 글자
- `npm run serve` 를 켠 뒤 `node test/screen.mjs http://localhost:8824/ <사진 폴더>` 브라우저 셋이 한 방에서. 끝에 `full` 을 붙이면 시상대까지
- `node test/gallery.mjs http://localhost:8824/ <사진 폴더>` 게임마다 그림

배포: main 반영 때 자동 (`.github/workflows/deploy-arcade.yml`), 주소 `arcade.mascari4615.com`.
