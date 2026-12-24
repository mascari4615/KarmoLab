# 밀지 마 (apps/shove)

링크로 들어와 밥상 위에서 서로 밀어 떨어뜨리는 게임. 최대 8명, 빈자리는 봇, 다섯 판에 약 3분.

- `src/sim.mjs` 규칙. 서버와 혼자 하기가 같은 것을 씀
- `src/app.mjs` 화면, 입력, 소리, 방 연결
- `worker/index.mjs` 방. Durable Object 하나가 방 하나
- 시험: `npm test`. 화면은 `npm run serve` 를 켠 뒤 `node test/screen.mjs http://localhost:8824 <사진 폴더>`
- 배포: main 반영 때 자동 (`.github/workflows/deploy-shove.yml`), 주소 `shove.mascari4615.com`
