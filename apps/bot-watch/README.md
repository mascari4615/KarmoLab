# bot-watch

디스코드 봇 (karmolab-bot, 벼루) 이 멎으면 10분 안에 디스코드로 알리는 Cloudflare Worker. 봇이 도는 노트북이 꺼져도 알릴 수 있게 그 밖에서 돎

- 확인: 1분마다 `https://bot.mascari4615.com/health`. 200 과 `ok: true` 가 아니거나 10초 안에 답이 없으면 실패
- 알림: 최근 15분에 7번 실패하면 한 번. 이어서 멎어 있으면 6~7분 뒤. 그 뒤로는 12시간마다 다시 알리고, 5분 동안 실패가 없으면 회복 알림
- 7번인 까닭: 봇 배포도 봇을 잠깐 멈춤. 2026-10-14~12-24 배포 55번 가운데 가장 긴 정지가 실패 6번. 배포 정지가 더 길어지면 `src/watch.mjs` 의 값을 같이 고침
- 지금 상태: <https://bot-watch.mascari4615.com/>. `problem` 이 null 이 아니면 (HTTP 503) 봇이 아니라 이 감시가 고장
- 보조 감시: `.github/workflows/yawnbot-health.yml` 이 하루 세 번 이 감시, 봇, 봇이 남기는 heartbeat 를 봄. GitHub 예약은 몇 시간씩 늦어 본 감시로는 못 씀
- 배포: main 에 올리면 `.github/workflows/deploy-bot-watch.yml`. 새 판의 첫 확인 기록까지 보고 끝남
- 알림 주소: 저장소 Secret `YAWNBOT_HEALTH_ALERT_WEBHOOK_URL`. 바꾸면 배포 워크플로를 손으로 한 번 실행
- 시험: `npm test`

## 실제로 멈춰 보기

규칙이나 알림 주소를 바꾼 뒤 확인할 때

1. Dash 자동화 방에서 `karmolab-bot-prod` 의 중지. 10분 안에 `벼루 응답 없음` 이 와야 함
2. 같은 줄의 실행. 5분쯤 뒤 `벼루 다시 정상` 이 와야 함

Dash 는 봇을 거치지 않아 봇이 멎어 있어도 실행을 누를 수 있음. 안 열리면 노트북 MOIS2 의 관리자 창에서 `nssm stop karmolab-bot-prod`, `nssm start karmolab-bot-prod`

점검하느라 봇을 오래 멈출 때도 같은 알림이 옴

## 못 잡는 것

- `/health` 는 ok 인데 명령에 답하지 않는 봇
- 디스코드 장애. 알릴 곳이 없음. 되살아나면 1분 안에 보냄
- Cloudflare 전체 장애. 이 감시도 멎으므로 보조 감시가 몇 시간 뒤 알림
