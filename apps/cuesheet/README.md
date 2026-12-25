# 큐시트 (apps/cuesheet)

방송하면서 바로 쓰는 도구 모음. 투표, 추첨, 팀 나누기, 대진표, 퀴즈, 타이머까지 한 방에서 같은 명단과 같은 채팅으로 돌아감.
제품 설계와 조사는 memo `projects/streamer-tools/`. 여기는 코드 구조와 도구 하나를 더하는 규칙.

## 구조

빌드 없는 ESM. 정적 파일 그대로 나감.

| 자리 | 하는 일 |
| --- | --- |
| `src/app.mjs` | 틀: 위 줄 (오늘 순서), 무대, 조작 줄, 옆 판, 방송 화면, 첫 화면 |
| `src/kit/ui.mjs` | 도구가 가져다 쓰는 부품과 훅 |
| `src/kit/stage-css.mjs` | 무대 모양. 숫자 뒤 `u` 는 1920x1080 기준 1칸 |
| `src/lib/` | 화면과 무관한 계산: 방 상태, 채팅, 집계, 난수, 글 읽기, 그림 보관 |
| `src/tools/index.mjs` | 도구 목록의 정본 |
| `src/tools/<id>.mjs` | 도구 하나 |
| `src/data/<id>.mjs` | 그 도구의 문제나 낱말 묶음 |
| `test/<id>.test.mjs` | 도구의 규칙 시험 (화면 없이). `every.test.mjs` 는 모든 도구를 한 번씩 열고 채팅과 버튼을 넣어 봄 |

- 진행 화면 `/<id>` 가 상태를 가지고, 방송 화면 `/live` 는 `view()` 가 준 공개분만 받아 그림
- 주소는 `lib/route.mjs`. `<html data-route="hash">` 면 `#vote` 꼴로 바뀌어 하위 폴더나 파일 하나짜리 시안에서도 돌아감
- 위 줄에 있는 도구는 모두 같이 돌아감. 다른 도구를 보는 동안에도 `chat` 과 `tick` 이 불림. 위 줄에서 빼면 멈춤
- 진행하는 창은 하나 (`lib/host.mjs`). 두 번째로 연 창은 "여기서 진행" 을 눌러야 이어받고, 먼저 연 창은 저장과 전달을 멈춤
- `/live?mini` 작은 판 (960x540 기준), `&band` 한 줄 (높이 96), `&clear` 배경 없음, `&on=timer` 그 도구만. 연습 채팅이 켜져 있으면 방송 화면 맨 위에 "연습" 이 남음 (꾸민 후원으로 오해받지 않게)
- 저장소가 갈라진 OBS 나 다른 컴퓨터는 `/live?r=방 번호`. 진행 화면이 0.25초마다 공개분만 서버로 보내고 (`lib/air.mjs`) 서버는 그대로 넘김 (`worker/air.mjs`). 보는 화면이 없으면 보내지 않음. 방 번호는 진행 열쇠를 갈아 만든 것 (`lib/room-id.mjs`) 이라 주소가 새도 볼 수만 있고, 방송 화면 판에서 새 주소로 바꿈
- 상태 속 시각은 밀리초 절대값이어야 함. 두 컴퓨터의 시계 차이를 받는 쪽이 그 값에서 고침
- 치지직은 로그인만 서버 (`worker/chzzk.mjs`), 채팅은 브라우저가 직접 받음 (`lib/chzzk.mjs`). 토큰은 잠근 쿠키에만 있고 서버에 남기지 않음. 앱 키는 Dash 의 AI 사용 방, 구독 화면, 큐시트 칸에서 넣고 (`worker/keys.mjs`) 배포 없이 바로 켜짐. 이어지면 연습 채팅은 꺼짐
- 상태는 이 브라우저에 저장. `lib/backup.mjs` 가 그림까지 파일 하나로 내려받고 불러옴

## 도구 하나의 모양

```js
export default {
  id,
  init: room => 상태,                    // 처음 여는 상태. 무대에서 바로 고칠 수 있는 빈 칸
  demo: () => 상태,                      // 첫 화면 미리보기. 한창 진행 중인 그럴듯한 상태
  save: ['title', 'items'],              // 보관함에 이름 붙여 남길 칸. 준비한 것만 (표, 결과는 빼고)
  demoPress: [3000], demoMs: 7000, demoPeople: () => [],   // 미리보기에서 주 버튼을 누를 때, 길이, 명단
  view: (s, room) => 공개분,             // 방송 화면에 갈 것만. 정답, 받은 글, 큰 목록은 뺌
  open: s => bool,                       // 지금 채팅을 받는지
  chat: (s, m, room, live) => 상태,      // m = { id, name, text, role, pay, sub, at }. 바뀐 것이 없으면 s 그대로
  say: (s, rnd, uid) => 글 | null, rate, // 연습 채팅이 칠 말, 초당 몇 줄
  tick: (s, now, room, act) => 상태,     // 0.1초마다. 시각은 늘 절대값으로 저장해 두고 비교
  acts: ({ get, set, room, go, sfx }) => ({ start() {} }),   // set 은 되돌리기에 남음, set(p, false) 는 안 남음. 화면에는 act.set, act.go, act.sfx 도 붙음
  bar: (s, act, room) => ({ main, left, right, opts }),      // main { label, on, off } 하나 (둘 이상이면 배열), left/right [{ icon, tip, on, word, hot, off }] (하나만 고르는 단추들은 { set: [...] } 로 묶어 좁은 화면에서 안 갈라지게), opts 설정 줄
  key: (e, act, s) => bool,              // true 를 돌려주면 Space 주 버튼, F 화면만, B 가리기, PageUp/Down 이 그 글쇠에서 쉼. Ctrl+Z 는 늘 틀이 씀
  Stage: ({ v, act, s, room }) => html,  // 방송 화면에서는 v 만 옴. act 가 있으면 고칠 수 있는 진행 화면
  side: { icon, tip }, Side: ({ v, s, act, room, close }) => html,   // 방송에 안 나가는 준비물 옆 판. 처음부터 펼쳐짐. 가끔 보는 것이면 side 에 auto: false, 적을 것이 없는 때가 있으면 off: s => bool
  css: px(`.t-<id> { }`),
}
```

본보기: 목록과 결과 `vote`, 채팅 모집 `draw`, 두 칸 `queue`, 둘 중 하나 `balance`, 큰 수 `timer`, 그림 `wheel`, 선 `ladder`, 표 `team`.

- 상태는 JSON 으로 저장되는 값만. 사람 2,000명까지 버티고, 기록은 잘라서 보관
- 결과를 정하는 난수는 `lib/rand.mjs` (`randInt`, `sample`, `pickWeighted`). 연출은 `seeded(newSeed())` 로 씨앗을 상태에 넣어 두 화면이 같은 움직임. `Math.random` 금지
- 시간은 `tick` 과 `useNow`, `useFrame` 으로만. 도구 안에서 `setInterval`, `localStorage`, `fetch` 금지
- 명단은 `room.people` (`{ id, t }`) 하나를 같이 씀. 추첨으로 넘길 때는 `toDraw`, 팀 나누기로는 `toTeam` (`lib/hand.mjs`). 앞 판의 결과가 남지 않게 비우고 넘김
- 백분율은 `percents` (`lib/tally.mjs`). 표가 같으면 수도 같게 보임
- 비워 둔 칸의 예시는 `blanks`, `fill` (`lib/eg.mjs`), 넘치는 목록 자르기는 `crop` (`lib/crop.mjs`). `Rows` 와 `Wall` 은 이미 스스로 자름
- 채팅 명령은 `cmd(text, '!신청')`, 같은 말 비교는 `plain()`, 번호 고르기는 `readChoice()`, 초성은 `choseong()`, 조사는 `josa()`
- 채팅이 답하는 시간 제한은 `endsAt + LATE` (`lib/late.mjs`) 까지 받음. 시청자는 방송을 몇 초 늦게 봄. 받는 중에 시간을 고치면 그 자리에서 다시 재게 `retime(받는 중인지, 초)` 로 넣음
- 사람별 점수는 `addScore`, `ranking` (`lib/score.mjs`)
- 그림은 `choosePics`, `picFiles`, `putPic` 으로 번호를 받아 상태에 넣고 `<Pic id>` 로 그림

## 부품

| 부품 | 쓰는 곳 |
| --- | --- |
| `Frame title say side left right area flip` | 모든 화면의 바탕. `say` 는 시청자가 칠 말로, 채팅을 받는 동안에만 오른쪽 위 주황 네모 옆에 나옴. `area` 를 주면 몸이 `S.bw` x `S.ah` 칸, `flip` 이면 화면이 통째로 뒤집힘. 긴 제목은 오른쪽 글을 뺀 자리에 맞춰 저절로 줄어듦 |
| `Call v act k def` | 칠 말을 화면 가득. 아직 아무도 안 왔을 때 |
| `Only t pre` | 채운 것이 없는데 방송에 띄운 화면. 제목을 크게 |
| `Win t sub title left right` | 결과. 띠가 들어와 화면이 뒤집히고 이름이 폭 가득 |
| `Rows rows w h cols at most total unit short` | 줄 목록. 넘치면 진행 화면은 굴려 보고, 방송 화면은 온 줄까지만 보이고 끝에 "외 3개". `at` 지금 줄이 늘 보임. 한 목록은 같은 글자 크기. `short` 면 가장 긴 띠도 오른쪽 값 앞에서 멈춤 (득표처럼 길이를 견줄 때). `p` (0~1) 를 주면 줄이 곧 막대, `on` 이면 그 줄이 뒤집힘. 글자 크기는 높이에 맞춰 정해짐 |
| `Fill p on by` | 찬 만큼 뒤집히는 칸. 줄, 반쪽 화면, 한 줄 화면이 이것으로 되어 있음. 안을 두 번 그리므로 `ref` 를 넣지 않음 |
| `Versus sides h click` | 둘 중 하나. 칸 `{ t, r, on, el, hint, edit }`. 앞선 쪽 (`on`) 이 통째로 뒤집히고 비율은 아래 큰 수 `r` |
| `Blocks list cols` | 나란한 큰 수. 점수판처럼 화면을 칸으로 갈라 끝까지 |
| `Split a b at flip` | 두 칸. 왼쪽이 주인공. `flip` 이면 왼쪽 칸이 화면 끝까지 뒤집힘 |
| 클래스 `hit` | 글 한 마디만 뒤집기 |
| `Text value on w h` | 여러 줄 글을 칸에 꽉 차게 |
| `Big`, `fit()`, `fitPara()` | 한 줄, 여러 줄 글자 크기 계산 |
| `Wall names total` | 이름 벽. 넘치면 온 줄까지만 보이고 끝에 "외 12명" |
| `Field v act k`, `Edit`, `TimeEdit`, `NumEdit` | 무대 위에서 바로 고치는 글자. 치는 중인 글자는 부품이 들고 있어 (`useOwn`) 화면이 다시 그려져도 사라지지 않음. `def` 는 비워 두면 방송에도 나가는 기본 글, `hint` 는 진행 화면에만 흐리게 보이는 예시 |
| `Huge t foot secs on` | 화면을 채우는 시각이나 수. 화면 바닥을 따라 띠 |
| `BigTime` (`kit/big-time.mjs`) | `Huge` 의 시각판. 폰 세로에서는 시, 분, 초를 줄로 쌓음 |
| `Tall t unit list side`, `Bars` | 큰 수와 지나온 막대 |
| `Segs n at p` | 토막 난 띠. 몇 번째인지, 몇 칸 찼는지 |
| `Num`, `Remain`, `clock()` | 따라가는 숫자, 남은 시간, 시간 표기 |
| `Secret` | 정답처럼 가려 두는 칸 |
| `savePic(Stage, view, { w, h, name, copy })` | 무대를 정해진 크기의 PNG 로 저장, 복사. 방송 화면 판에 모든 도구의 저장 단추가 이미 있음 |
| `Panel`, `Listing` | 옆 판과 고치는 목록 |
| `useDrop(use)` (`kit/drop.mjs`) | 창 어디에나 끌어 놓거나 붙여 넣은 그림 받기 |
| `useStage()` | `{ w, h, bw, bh, ah, pad, mini, tall, live, edit, still, open }` |
| `useList`, `useFlip`, `useFrame`, `useNow` | 목록 고치기 (`fixed` 면 글자만 고치고 줄 수는 그대로. 답을 칸 번호로 저장하는 동안 켬), 자리 이동, 매 프레임, 시계 |

도구가 더 내놓는 것

- `line(v, room)` 게임 위 한 줄 (`/live?band`, 높이 96). 칸 `[{ t 이름, v 값, p 찬 만큼, on }]` 다섯 이하. 뜻이 통하는 도구는 모두 있어야 함
- `sig: false` 채팅을 늘 받는 도구. 받는 중 표시를 끔
- `digits: true` 번호로 답하는 도구. 둘이 열려 있으면 지금 보는 것만 번호를 셈
- `needs: s => bool` 명단이 있어야 하는 단계. 명단이 비었으면 주 버튼이 "명단 쓰기" 가 됨
- `acts` 는 `of(id)` 로 열어 둔 다른 도구의 동작을 부르고, `owe([{ who, t, n }])` 로 장부에 적음
- 후원 금액마다 한 번씩 하는 도구는 `lib/paid.mjs` (`paid`, `addPaid`, `takePaid`, `priceOpt`). 결과로 다른 도구의 수를 바꾸는 것은 `lib/effect.mjs`
- 캠 자리를 비우면 `S.bw`, `S.w` 가 줄어듦. 화면 폭은 늘 이 값으로

## 되돌리기

채팅은 계속 들어오므로 상태를 통째로 옛것으로 바꾸면 그 사이 표와 후원이 사라짐.

- 화면의 `act.set({ 칸 })` 은 그 칸만 되돌림
- `acts` 안의 `set` 은 누르기 전 상태로 되돌리되, 그 뒤 채팅이 바꾼 칸은 남김
- `stay: ['q']` 줄 선 후원처럼 되돌리기와 보관함이 건드리지 않는 칸
- `undo(되돌아갈 상태, 지금)` 을 두면 도구가 마저 고침. 후원으로 늘어난 시간처럼 둘을 더해야 할 때
- 명단을 바꾸는 동작도 같이 되돌아감 (`room.within`)

## 그리는 규칙

바탕과 글자, 그리고 뒤집힌 판. 색은 없음.

1. **지금 볼 것 하나만 뒤집힘.** 어두운 판에서는 밝은 띠에 어두운 글자. 앞선 줄, 뽑힌 이름, 지금 차례, 걸린 칸. 한 화면에 뒤집힌 곳은 하나. 동점이면 동점인 줄 모두
2. 결과는 화면 전체가 뒤집힘 (`Win`, `Frame flip`). 색종이, 깜빡임, 흔들림 금지
3. 색은 채팅을 받는 중이라는 주황 네모 하나. 제목 줄에 틀이 그리므로 도구는 색을 쓰지 않음. 팀을 가를 때도 색 대신 자리와 밝기
4. 한 화면에 주인공 하나. 제일 큰 글자가 곧 답이고 다음 크기와 두 배 이상 차이
5. 방송 글자는 48u 이상, 작은 판에서는 34u 이상. 폰으로 보는 시청자가 읽는 하한
6. 굵기는 600 하나 (안 중요한 것은 굵기 대신 `d2`). 크기는 네 단계 이하
7. 양은 띠의 길이. 줄 전체가 막대이고 화면 왼쪽 끝에서 시작. 가는 선 위에 따로 막대를 그리지 않음
8. 상자, 카드, 둥근 모서리, 그림자, 테두리, 그라데이션 금지. 나눌 때는 빈칸이나 밝기 한 단 (`--fill`, `--w1`)
9. 왼쪽 정렬. 가운데는 격자나 원처럼 모양이 그럴 때만
10. 설명 글 금지. 제목은 무엇을 하는지, 칠 말은 `say` 한 자리. 바닥 줄에는 사람 수처럼 없으면 안 되는 수 하나만
11. 무대에 아이콘 금지. 아이콘은 조작 줄과 옆 판에만
12. 진행 화면과 방송 화면은 같은 그림. 진행 화면에만 있는 단추는 마우스를 올렸을 때만
13. 비밀은 `view` 에서 빼고 `Secret` 이나 옆 판에만. 방송 화면으로 창을 잡는 사람도 있음
14. 작은 판에서는 제목과 주인공만으로 뜻이 통해야 함. 목록은 다섯 줄 안쪽
15. 크기는 `S.bw`, `S.ah`, `S.h` 의 비율로. 고정 숫자만 쓰면 작은 판과 세로 화면에서 어긋남
16. 처음 열고 채울 칸 0개, 버튼 한 번이면 돌아감. 빈 칸은 흐린 예시 글이 그대로 들어감
17. 결과가 들어올 자리는 처음부터 비워 둠. 결과가 나와도 다른 것이 밀리지 않음
18. 그림을 쓰는 도구는 그림이 화면의 80% 이상
19. 움직임은 0.3에서 0.6초, 뽑는 연출은 2에서 5초

색을 쓰는 법: `--key` 는 뒤집힌 판의 바탕, `--on` 은 그 위 글자. 띠를 직접 그릴 때는 `background: var(--key); color: var(--on)` 이나 클래스 `inv`. 스트리머가 모양 판에서 강조 색을 고르면 이 둘이 바뀜. 고른 색은 띠에만 쓰고 글자색으로는 쓰지 않음 (밝은 판의 노란 글자는 안 읽힘).

글: 짧은 낱말. `시작`, `마감`, `뽑기`, `다음 문제`. 문장, 느낌표, 이모지, 영어 부제, 꾸밈말 금지. 같은 말을 두 번 적지 않음. 채팅 받기를 끝내는 버튼은 `마감`, 놀이를 도중에 끝내는 버튼은 `그만`, 처음 상태로는 `처음으로`, 목록 비우기는 `모두 지우기`, 시간 설정은 `제한 시간` 으로 통일.
주석: 한국어 개조식, 단어 종결. 이유와 제약만.

## 배포

main 의 `apps/cuesheet` 가 바뀌면 `.github/workflows/deploy-cuesheet.yml` 이 시험 뒤 https://cuesheet.mascari4615.com/ 로 내보냄. Worker `karmo-cuesheet` (`wrangler.toml`). 없는 주소는 모두 `index.html` 이 받음. 방송 중인 창이 새 판과 섞이지 않게 도구는 연 지 4초 뒤부터 모두 미리 받음.

- 로컬에서 같은 모양으로: `npx wrangler@4 dev`

## 확인

- `npm test`: 규칙 시험
- 화면은 진행 화면, 방송 화면, 작은 판, 배경 없음, 밝은 판, 폰 세로에서 넘침과 잘림을 봄
