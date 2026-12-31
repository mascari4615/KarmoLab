# site-router

`lab.mascari4615.com`, `dash.mascari4615.com` 을 GitHub Pages 원본 (`blog.mascari4615.com`) 에 붙이는 Cloudflare Worker. 주소 셋 나누기의 1단계 (memo `changes/site-split.md`).

- 규칙은 `src/route.mjs` 하나. 뿌리 (`/`) 만 호스트마다 다르고 나머지 경로는 그대로
- dash 뿌리는 셸이 고른다 (`toolbox.ts` `hostDefaultPage`, 호스트가 dash 면 대시보드). 서로 가는 링크는 `src/lib/site-hosts.ts`
- 배포는 `.github/workflows/deploy-site-router.yml` (Secret `CLOUDFLARE_API_TOKEN`). `custom_domain = true` 라 wrangler 가 DNS 까지 만든다 (mydash-relay 와 같은 손)
- 보안 헤더 `src/headers.mjs`: 모든 호스트 http 는 https 로 301 과 HSTS, dash 는 frame 차단과 Permissions-Policy, lab 은 바깥 스크립트 출처 CSP. 본문 CSP 는 각 장 meta 가 정본 (memo `systems/security.md` 보안 헤더 절)
- 색, 글자 크기, 단추는 `home/karmo.css` (디자인 정본, `packages/design` 의 사본), 소개 장의 짜임은 `home/canon.css`. 첫 화면과 소개 장 셋이 같이 씀. 기본은 어두운 쪽이고 밝은 쪽을 고른 기기에는 `canon.css` 의 "밝은 화면" 줄이 같은 24색을 뒤집음. 고객센터와 포트폴리오가 똑같은 줄을 쓰고 시험이 봄
- `mascari4615.com` 첫 화면: `data/services.json` (이름, 주소, 올리면 나오는 한 줄) 과 `page/home.html`, 그림 `home/img/s-<id>.webp` (800x500). 고친 뒤 `npm run build`
- 소개 장 한 장짜리 호스트: `byeoru` (디스코드 봇 벼루, `bot.` 은 봇 서버 API), `launcher`, `maid`. 파일은 `home/at/<이름>/`, 손으로 씀. 화면 그림은 실제 앱을 찍은 것
- `maid` 장의 마법은 `packages/karmo-maid/assets` 를 `npm run build` 가 옮긴 사본. 원본을 고치면 다시 build (시험이 봄)
- 옛 주소: `lab…/bot/`, `lab…/extension/` (고객센터의 확장 부록으로. 스토어에 등록된 개인정보처리방침 주소) 은 `apps/karmolab/scripts/split-outputs.mjs` 가 301. 이름을 바꾼 호스트는 넘기지 않고 없앰 (`yon.`, `portfolio.`)
- `launcher…/download` 는 최신 런처 설치 파일로 넘김
- 서비스는 모두 제 주소의 뿌리에 섬. 시험이 `data/services.json` 을 봄
- 시험 `npm test`. 되돌리기: Worker 사용자 도메인 둘 삭제
