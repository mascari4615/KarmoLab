# help (help.mascari4615.com 고객센터)

모든 서비스가 같이 쓰는 이용약관, 개인정보처리방침, 서비스별 부록, 문의 안내. 정본 설명은 memo `systems/help-center.md`.

- 본문: `src/pages/*.html` 조각. 첫 줄 `<!-- doc: id -->` (정책 문서, 판과 시행일 줄) 또는 `<!-- page: 제목 -->`
- 판, 제목, 빈칸 값: `src/site.json`. 빈칸은 `{{blank:key}}`, 값은 `values` 에 채움
- 모양: `src/karmo.css` (디자인 정본, `packages/design` 의 사본) 과 `src/help.css`. 긴 글은 글 전체를 판 하나 위에, 고르는 장은 칸만
- 굽기 `npm run build` (dist/), 시험 `npm test` (링크, 판과 시행일, 플랫폼 고지문)
- 배포는 손으로만: `gh workflow run deploy-help.yml --ref main`. 빈칸이 남으면 `build:release` 가 멈춤
- 이름 연결: site-router `src/route.mjs` 의 help 원본과 `wrangler.toml` routes 의 help 줄
- 서비스를 더할 때: `src/pages/services/<id>.html` + `site.json docs` + `services.html` 카드 + `history.html` 줄, 그 서비스 화면에서 부록 주소로 링크
- 문서를 바꿀 때: `site.json` 의 판을 올리고 `history.html` 에 시행일과 바뀐 점. 이전 판은 `src/pages/history/<id>-<판>.html` 로 남김
