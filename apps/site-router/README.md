# site-router

`lab.mascari4615.com`, `dash.mascari4615.com` 을 GitHub Pages 원본 (`blog.mascari4615.com`) 에 붙이는 Cloudflare Worker. 주소 셋 나누기의 1단계 (memo `changes/site-split.md`).

- 규칙은 `src/route.mjs` 하나. 뿌리 (`/`) 만 호스트마다 다르고 나머지 경로는 그대로
- dash 뿌리는 셸이 고른다 (`toolbox.ts` `hostDefaultPage`, 호스트가 dash 면 대시보드). 서로 가는 링크는 `src/lib/site-hosts.ts`
- 배포는 `.github/workflows/deploy-site-router.yml` (Secret `CLOUDFLARE_API_TOKEN`). `custom_domain = true` 라 wrangler 가 DNS 까지 만든다 (mydash-relay 와 같은 손)
- 보안 헤더 `src/headers.mjs`: 모든 호스트 http 는 https 로 301 과 HSTS, dash 는 frame 차단과 Permissions-Policy, lab 은 바깥 스크립트 출처 CSP. 본문 CSP 는 각 장 meta 가 정본 (memo `systems/security.md` 보안 헤더 절)
- `mascari4615.com` 첫 화면: `data/services.json` (이름, 한 줄, 주소) 과 `page/` (서비스마다 색과 그림) 를 고치고 `npm run build` 하면 `home/index.html` 이 만들어짐. 새 글자가 있으면 글꼴을 다시 (시험이 알려 줌, 방법은 memo `systems/sites-page.md`)
- 소개 장 한 장짜리 호스트: `yon` (욘, `bot.` 은 봇 서버 API), `extension`, `launcher`, `maid`. 파일은 `home/at/<이름>/`. 앞의 둘은 손으로 쓴 장, 뒤의 둘은 첫 화면의 그 서비스 칸을 `page/one.html` 로 만든 것 (`npm run build`). 옛 `lab…/bot/`, `lab…/extension/` 은 301 (`apps/karmolab/scripts/split-outputs.mjs`)
- `launcher…/download` 는 최신 런처 설치 파일로 넘김
- 서비스는 모두 제 주소의 뿌리에 섬. 시험이 `data/services.json` 을 봄
- 시험 `npm test`. 되돌리기: Worker 사용자 도메인 둘 삭제
