# @karmo/design

디자인 정본의 값과 부품. 규칙과 제품표는 memo `design/canon/README.md` (Dash 북마크의 디자인 정본 덱).

- 고칠 곳: `tokens.json` (값), `src/parts.css`, `src/parts.uss` (부품). 그다음 `npm run build`, `npm test`
- 웹과 프로그램: `dist/karmo.css`. 뿌리에 `class="k"`, `data-size` (web, program, game), `data-surface` (light, dark, scene, 없으면 기기 설정), `data-corner` (round, cut), 채움색은 `--k-fill`, `--k-on-fill`
- 유니티 UI Toolkit: `dist/karmo.uss` 와 `dist/karmo-cut.png` 를 같은 폴더에. 뿌리에 `k` 클래스. 크기는 세로 1080 기준. 에디터에서 연 적은 아직 없음
- 시험: 생성물이 최신인지, 글자 대비 4.5:1, 소개 장과 같은 색인지, 부품이 색과 글자 크기를 직접 적지 않는지
- 쓰는 곳: 아직 없음. 소개 장은 같은 값을 따로 적음 (`apps/site-router/home/canon.css`, 시험이 대조)
