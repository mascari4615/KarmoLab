# @karmo/design

디자인 정본의 값과 부품. 규칙과 제품표는 memo `design/canon/README.md` (Dash 북마크의 디자인 정본 덱).

- 고칠 곳: `tokens.json` (값), `src/parts.css`, `src/parts.uss` (부품). 그다음 `npm run build`, `npm test`
- 웹과 프로그램: `dist/karmo.css`. 뿌리에 `class="k"`, `data-size` (web, program, game), `data-surface` (day, night, scene, 없으면 기기 설정), 하늘은 `--k-sky`, 색은 `--k-fill`, `--k-on-fill`. 부품은 판 하나 (`k-tile`)
- 유니티 UI Toolkit: `dist/karmo.uss` 와 `dist/karmo-cut.png` 를 같은 폴더에. 뿌리에 `k` 클래스. 크기는 세로 1080 기준. 에디터에서 연 적은 아직 없음
- 시험: 생성물이 최신인지, 글자 대비 4.5:1, 가장 작은 글자, 부품이 색과 글자 크기를 직접 적지 않는지
- 쓰는 곳: 아직 없음

> 2026-12-31 지금: `packages/design` 의 값은 거절된 2판. memo `design/canon/README.md` 의 판정이 통과로 바뀌기 전에는 쓰지 말 것.
