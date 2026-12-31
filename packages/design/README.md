# @karmo/design

디자인 정본의 값과 부품. 웹, 프로그램, 게임이 같이 씀. 규칙과 판정은 memo `design/canon/README.md` (Dash 북마크의 디자인 정본 덱).

바탕은 그 화면이 다루는 그림, 그 위는 검정 반투명, 고른 것은 진한 빨강, 지금 자리는 크림 선.

- 고칠 곳: `tokens.json` (24색과 거기서 나오는 값), `src/parts.css`, `src/parts.uss` (부품). 그다음 `npm run build`, `npm test`
- 웹과 프로그램: `dist/karmo.css`. 새 화면은 뿌리에 `class="k k-page"`, 있던 앱에 얹을 때는 `class="k"` 만 (값과 부품만 옴). 크기는 `data-size` (web, program, game)
- 유니티 UI Toolkit: `dist/karmo.uss` 와 `dist/karmo-cut.png` 를 같은 폴더에. 뿌리에 `k` 클래스. 크기는 1920x1080 기준. 흐림은 유니티에 없어 반투명까지만. 에디터에서 연 적은 아직 없음
- 눌러 보는 견본: `demo.html`

| 부품 | 쓰는 곳 |
| --- | --- |
| `k-top`, `k-plate` | 위 띠, 그림 위의 판. 뒤에 그림이 없으면 `k-solid` |
| `k-tab` (`k-side`, `k-in`) | 그림이나 아이콘으로 고르는 것. `on` 이나 `aria-pressed` |
| `k-sub` | 글로 된 차림표 |
| `k-pill` (`k-quiet`), `k-dot` (`k-ghost`) | 단추. 크림 알약은 한 자리에 하나 |
| `k-row` | 목록의 줄. `--pic` 오른쪽 끝의 그림, `--c` 그 줄의 색 |
| `k-slot` (`k-empty`) | 끼우는 칸. 장비처럼 끼우는 것에만 |
| `k-meter`, `k-range`, `k-field`, `k-switch`, `k-badge` | 양, 막대, 입력, 켜고 끄기, 덧붙는 표시 |

쓰는 제품은 `build.mjs` 의 `COPIES`. 앱 폴더의 `karmo.css` 는 여기서 만든 사본이라 고치지 않음.
