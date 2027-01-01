# portfolio

`about.mascari4615.com`. 소개와 포트폴리오를 겸하는 하나뿐인 장. blog, lab, dash 의 `/about/` 은 여기로 301 (`apps/karmolab/scripts/split-outputs.mjs`)

- 자료 정본은 비공개 저장소 memo 의 `data/career/portfolio.json`. 이 저장소에 사본을 두지 않음 (회사의 미공개 업무 줄이 섞여 있음). 칸 설명은 같은 폴더 README
- 굽기: `npm run build` -> `dist/`. 자료 자리는 `--data`, `KARMODDRINE_MEMO_PATH`, 옆 폴더 `memo` 순서. `private: true` 줄은 빼고, 결과에 남으면 실패
- 화면: `src/karmo.css` (디자인 정본, `packages/design` 의 사본), `src/site.css`, `src/site.js` (작업 상세 창, 주소 `#w/<id>`. 창의 바탕은 그 작업의 그림을 흐리게. 로고뿐인 작업은 깔지 않음)
- 아이콘: `src/icons.json`. Lucide 0.460.0 (ISC) 그대로. 직접 그린 것 없음
- 시험: `npm test` (지어낸 자료 사용)
- 배포: `.github/workflows/deploy-portfolio.yml`. main 에 이 폴더가 바뀌면 자동. 자료만 바뀌었으면 `gh workflow run deploy-portfolio.yml --ref main`
- 이름은 `apps/site-router` 가 받음 (`src/route.mjs`, `wrangler.toml`)
- 자료만 바뀐 판의 마지막 배포: 2027-01-01 (상세 6개의 빈 설명, 두 번째 손질)
