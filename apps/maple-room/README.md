# maple-room

메이플 친구방. 친구들 캐릭터 닉네임을 한 방에 묶고 레벨+경험치, 일일 성장, 전투력, 유니온을 날짜별 그래프로 비교한다.
KarmoLab 봇과 코드, 프로세스 모두 별개. 화면과 API 를 이 서버 하나가 한 주소에서 서빙한다.

## 실행

```bash
npm ci          # 개발 의존성 (typescript, @types/node) 만. 런타임 의존성 0
npm start       # node src/server.ts (Node 22.18 이상, 타입 제거 실행)
npm test        # node:test, 넥슨은 가짜
npm run typecheck
```

열기: `http://127.0.0.1:4630/`

## 환경변수

| 이름 | 기본 | 뜻 |
| --- | --- | --- |
| `NEXON_API_KEY` | 없음 | 넥슨 오픈 API 키. 없으면 조회만, 추가와 갱신은 503 |
| `MAPLE_ROOM_DATA` | `./data` | 저장 폴더 (git 제외). `maple-room-state.json` 방, `nexon-budget.json` 그날 넥슨 호출 수, `maple-room-votes.json` 친구 투표와 공동 목표 값, `maple-room-social.json` 응원, 예측, 개인 목표, 내기, 희귀도 표본, `archive/` 정리된 방 보관, `img-cache/` 넥슨 그림 대리 캐시 (7일, 64MB) |
| `MAPLE_ROOM_CREATE_SECRET` | 없음 | 설정하면 방 생성에 `X-Create-Secret` 머리글 필요 (화면은 403 뒤 입력 칸을 보임). 없으면 IP 제한만 |
| `MAPLE_ROOM_CREATES_PER_DAY` | `5` | 서비스 전체 하루 방 생성 상한 |
| `MAPLE_ROOM_DAILY_BUDGET` | `900` | 하루 넥슨 호출 예산. 상세 탭 몫 = 예산의 15%, 방별 몫 = (예산 - 상세 몫) / 방 상한 20 (900 이면 상세 135, 방 38). 서비스 단계 키로 바꾸면 이것만 올림 |
| `PORT` | `4630` | 4620 은 런처 컴패니언 서버 몫 |
| `HOST` | `127.0.0.1` | 외부 공개는 터널이나 리버스 프록시 뒤에서. 루프백일 때만 `CF-Connecting-IP` 를 믿음 |

운영

- `GET /healthz` 200 `{"ok":true,"version":"<package.json version>","build":"<화면 빌드 id 12자>"}`. 넥슨 호출 없음, noindex 머리글. build 가 바뀌었으면 새 화면이 배포된 것
- 화면 파일 캐시: 셸 (`/`) 은 `no-store` 이고 js, css 참조를 `/v/<빌드 id>/js/...`, `/v/<빌드 id>/css/...` 로 바꿔 내보냄. 그 경로는 1년 `immutable` (앞단 Cloudflare 가 js, css 를 4시간 붙잡아도 주소가 바뀌어 상관없음). 빌드 id = `public/js`, `public/css` 내용 해시 (`routes/static.ts assetBuild`). 확인: `curl -sI https://maple.mascari4615.com/` 가 no-store, 셸 안 js 하나가 immutable
- SIGTERM, SIGINT 때 새 요청과 새 작업을 끊고 진행 중 작업을 10초까지 기다려 저장한 뒤 종료 (nssm 재시작 대비)

## 배포 (MOIS2, https://maple.mascari4615.com)

- 서비스: nssm `karmo-maple-room` (LocalSystem, 자동 시작) 가 `node src/server.ts` 를 `127.0.0.1:4630` 에. 터널 서비스 `karmo-maple-tunnel` (전용 터널, 설정 `C:\ProgramData\karmo-maple\cloudflared.yml`) 이 하위 도메인을 이 포트로
- 자리: 코드 `C:\ProgramData\karmo-maple\repo` (전용 sparse checkout), 데이터 `C:\ProgramData\karmo-maple\data` (`MAPLE_ROOM_DATA`, 코드 밖이라 배포가 안 지움), 로그 `C:\ProgramData\karmo-maple\logs`
- 처음 한 번: MOIS2 관리자 PowerShell 에서 `deploy/install-mois2.ps1`. 폴더, 서비스 등록, 레지스트리 키와 폴더 잠금까지. 서비스는 켜지 않음
- 배포: `apps/maple-room/**` 이 main 에 오르면 `.github/workflows/deploy-maple-room.yml` 이 시험 (ubuntu) 뒤 MOIS2 러너에서 checkout, `npm ci --omit=dev`, 환경변수 다시 쓰기, 재시작, `/healthz` 확인. 손으로는 `gh workflow run deploy-maple-room.yml -R Mascari4615/KarmoLab`
- 스위치: 저장소 변수 `MAPLE_ROOM_DEPLOY_ENABLED` 가 `true` 일 때만 MOIS2 에 올림. 선택 변수 `MAPLE_ROOM_CREATES_PER_DAY`, `MAPLE_ROOM_DAILY_BUDGET`
- 비밀: 저장소 secret `NEXON_API_KEY` (필수), `MAPLE_ROOM_CREATE_SECRET` (선택). 배포가 서비스 레지스트리 `AppEnvironmentExtra` 에 쓰고 값은 출력하지 않음
- 되돌리기: 새 판이 30초 안에 `/healthz` 200 을 못 내면 직전 커밋으로 자동 되돌림. 손으로는 main 에서 revert 커밋 push. 서비스를 내리려면 MOIS2 에서 `nssm stop karmo-maple-room` 과 변수 `MAPLE_ROOM_DEPLOY_ENABLED` 를 `false` 로

## 방 정책 (사용자 결정 2026-12-18)

- 링크 둘: 보기 `/#<방코드>` (조회만), 편집 `/#<방코드>/<편집키>` (닉네임 추가, 멤버 빼기, 갱신). 편집 키는 방 만들 때 한 번만 받고 서버에는 해시만 저장
- 멤버 빼기 = 숨김. 기록은 남고 편집 링크의 멤버 관리에서 되돌리기. 같은 닉네임을 다시 넣어도 복귀
- 검색 제외: `noindex` 메타와 `X-Robots-Tag`, `robots.txt` 전체 차단, 방 목록 API 없음
- 첫 화면 순위 = 시즌 누적 경험치 순서 (레벨, 경험치% 순. 누적 경험치는 이 순서에 대해 단조 증가)
- 갱신: 방을 열 때 마지막 갱신 (또는 멤버 추가) 뒤 자동 갱신 간격 (6시간, 방 몫이 모자라면 최대 24시간) 이 지났으면 자동 갱신 (보기 링크도). 수동 버튼은 편집 링크, 60초 간격
- 상한: 방 20개, 방당 보이는 멤버 12명 (숨김 포함 저장 24명), 넥슨 호출 하루 900회

남용 방지 (보안 리뷰 2026-12-18)

- 신원: 멤버마다 ocid 전체를 저장 (화면과 API 응답에는 안 나감). 갱신은 ocid 로만, 닉네임은 넥슨 basic 응답을 따라감. ocid 가 없는 옛 저장본은 이름으로 찾되 돌아온 ocid 앞 12자가 멤버 id 와 다르면 갱신을 건너뛰고 「닉네임 확인 필요」 표시
- 방 생성: IP 당 하루 2개 (IPv6 는 /64 접두, IPv4-mapped 는 IPv4 로 정규화한 뒤 날마다 바뀌는 HMAC 가명으로만 저장). 서비스 전체 하루 5개 (`MAPLE_ROOM_CREATES_PER_DAY`). `MAPLE_ROOM_CREATE_SECRET` 이 있으면 그것도 필요
- 정리 (방을 만들 때와 한 시간마다, 기록 있는 방은 지우기 전 `data/archive/<코드>-<날짜>.json`). 방이 20개로 가득 차면 생성은 `rooms_full`, 생성 요청이 남의 방을 회수하는 경로는 없음

  | 규칙 | 기준 | 열람으로 연장 | 편집으로 연장 |
  | --- | --- | --- | --- |
  | 빈 방 | 멤버 0명, 생성 뒤 24시간 | 안 됨 | 안 됨 |
  | 오래 안 열림 | 열람 30일 없음 | 됨 | 안 됨 |
  | 멈춘 방 | 방 활동 14일 없음 AND 열람 14일 없음 | 됨 | 됨 |
  | 기록 정지 | 넥슨 기록 변화 60일 없음 | 안 됨 | 안 됨 |
  | 한 사람 방 수 | 상한 없음 (사용자 2026-12-18 결정, 옛 `creator_limit` 3개 뺌). 서버 20개와 IP 하루 2개, 전체 하루 5개만 | - | - |

  넥슨 기록 변화 (`lastChangedAt`) = 갱신 때 오늘 쪽 새 점의 레벨이나 경험치가 앞 점과 다를 때 (지난 날 채우기와 값이 그대로인 매일 수집은 안 셈, 옛 저장본은 읽을 때 마지막 갱신 시각). 방 활동 = max(넥슨 기록 변화, 편집 `editedAt`, 생성, 마지막 멤버 추가). 편집은 검증을 통과해 상태가 실제로 바뀐 것만 (같은 값 재저장, 404, 속도 제한, 키 틀림은 아님)
- 방 생성 `POST /api/rooms` 는 Content-Type `application/json` 만 (다른 사이트 form POST 차단). 다른 쓰기도 본문이 있으면 JSON 만 (415)
- 멤버 추가는 오늘 기록 (ocid 1 + 실시간 3) 만 즉시, 방 몫과 따로 추가 전용 몫으로 막음: 방마다 하루 48회 (12명분), 서비스 전체 하루 예산의 20%. 없는 닉네임도 1회 차감, 넘으면 429 add_quota. 같은 방 같은 닉네임 「없음」 은 1시간 기억 (넥슨 0회). 전역 추가 수는 저장본에 남아 재시작해도 이어짐. 「없음」 으로 끝난 추가만 따로 세는 상한은 없음 (한계 절). 이미 있는 닉네임은 넥슨 호출 전에 duplicate. 과거 채우기는 방 몫에서 멤버 사이를 돌아가며 하루씩
- 갱신 순서: 오늘 기록을 받은 지 오래된 멤버부터 전원 오늘 기록 먼저, 확정값과 과거 채우기는 남은 몫으로 라운드 로빈, 장비는 그 뒤
- 방마다 하루 넥슨 몫 = (하루 예산 - 상세 몫) / 방 상한 (765 / 20 = 38회). 방 몫 합과 상세 몫의 합이 예산을 안 넘음. 12명 방의 오늘 기록 한 회차 (36회) 가 들어감. 단 매일 새벽 수집이 어제 확정값을 먼저 받으므로 7명 넘는 방은 개발 키 예산에서 낮 실시간이 그만큼 줄어듦 (아래 「하루 예산 분배」). 과거 채우기도 몫에서 차감. 넘으면 남은 날짜는 다음 날 갱신이 이어서 받고 화면에 안내. 몫이 0 이면 수동 갱신은 429 quota
- 하루 호출 수는 KST 날짜별로 파일에 남아 재시작해도 이어짐

## 친구 투표, 공동 목표, 주간 보스, 결산 (WP7b)

- 투표: 이번 주 MVP 맞히기. 주 = 목요일 0시 (KST) 부터 7일, 투표는 목, 금만 (`derive/vote.ts VOTE_RULES.openDays`). 주가 끝나면 그 주 경험치 증가 합 1등이 MVP (동점 모두, 아무도 안 오르면 없음), 맞힌 투표자가 「예언자」. 같은 기기는 창 안에서 표를 바꿀 수 있음
- 판정 확정: 다음 목요일 2시 (KST, 넥슨이 수요일 값을 확정) 가 지나고 기록에 수요일 확정값 (실시간 점 아님) 이나 그 뒤 날이 들어온 첫 계산에서 그 주 MVP 를 `maple-room-votes.json` 의 `results` 에 저장. 이후엔 저장본만 써서 기록이 늘거나 멤버를 숨겨도 소급 변경 없음. 그 전에는 「확정 대기」 (잠정 1등, 예언자 없음). 예언자는 저장된 MVP 와 그 주 표로 셈
- 투표 권한: 보기 링크로도 투표 (가벼운 쓰기). 로그인 대신 기기 토큰 (화면 localStorage, 32자) + 투표자 이름 (12자). 서버는 토큰을 방 코드와 섞은 sha256 앞 24자로만 저장. 숨긴 멤버는 못 고름, 멤버 둘 이상일 때만
- 남용 방지 (`votes.ts VOTE_LIMITS`): 방 한 주 투표자 max(30, 보이는 멤버 x 3) 명 (`voterCapFor`), IP 분당 쓰기 6회, 방 시간당 새 투표자 첫 표 120회, 같은 기기 표 바꾸기는 기기 시간당 6회 (방 상한을 안 씀), IP (/64) 마다 방 한 주 새 투표자 3명, IPv6 /48 묶음마다 6명 (토큰이나 /64 를 바꿔 여러 표 막기). 속도 기록은 메모리
- 공동 목표: `/derived` 의 goal (이번 주 레벨업 합, 기본 멤버 수 x 2). 편집 링크가 목표 값을 바꾸면 (`POST /api/rooms/:code/goal`, 1~300, null 이면 기본) 화면이 그 값으로 게이지를 그림
- 주간 보스: `/derived` 의 weeklyBoss. 체력바, 막타, 기여도 막대 (1등 대비, 체력 대비 %)
- 결산 카드: `GET /api/rooms/:code/recap?kind=week|lastWeek|season` (`derive/recap.ts`). 멤버별 기간 칭호 (MVP, 레벨업왕, 꾸준왕, 한방왕, 메달 수집가, 잠수왕. 동점 모두, 대표는 앞 순서), 메달, 점수 등급, 최고의 하루. 화면은 1080 x 1920 canvas 를 그대로 보여 주고 「이미지로 저장」이 그 PNG 를 내려받게 함 (외부 라이브러리 없음)
- 모의 방: `fixtures/demo-votes.json` (지난 세 주 확정, 이번 주 3표). 시계 = 모의 기록 마지막 날 2026-12-17. 쓰기는 403

## 방 안 쓰기 놀이 (WP8d, 넥슨 호출 0)

- 저장: `maple-room-social.json` (`src/social.ts`). 투표 저장소와 같은 방식 (기기 토큰을 방 코드와 섞은 해시, 임시 파일 뒤 rename, 깨진 파일은 옆에 보존하고 빈 상태로 시작, 한 시간 정리 주기에 없어진 방 지움)
- API (`routes/social.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/social`, `POST .../social/cheer|predict|goal|bet`, `GET /api/demo/social` (fixtures/demo-social.json, 쓰기 403). 판정은 `derive/social.ts` 순수 함수
- 짝 퀘스트 (31): 목요일마다 방 코드 + 주 시작일 시드로 짝 (멤버 순서와 무관, 홀수면 셋 한 조, 그 주 끝까지 기록 있는 멤버만). 성공 = 조원 모두 5일 이상 성장 또는 조 레벨업 합 3 (Lv200 위만). 단짝 연속 (N4) = 조원 모두 성장한 날 연속
- 응원 (34): 보기 링크 가능, 기기당 대상당 하루 1회. 최근 7일 받은 수. 잠수 현상금 (N7) = 3일 넘게 잠수면 잠수 일수 + 그동안 받은 응원, 돌아온 날 「귀환」
- 내일 몇 퍼센트 (37): 보기 링크 가능. 대상 날은 늘 내일, 그날 0시 (KST) 뒤 마감. 같은 기기 같은 대상은 고치기. 최근 7일 평균 오차 순 (판정 2개 이상)
- 개인 목표 (38): 편집 키. 목표 레벨 (지금보다 높고 300 이하), 기한 (내일 ~ 180일). 약속 선 = 남은 경험치 / 남은 날, 최근 7일 평균이 위면 초록
- 내기 장부 (40): 편집 키. 지표는 주간 경험치, 주간 핸디캡 (주 시작 레벨 필요 경험치, 하한 Lv200), 레벨 먼저 도달. 누가 맞혔는지만 (벌칙 문구 칸 없음, 사용자 2026-12-18 결정. 옛 저장본의 벌칙은 읽을 때 무시). 판정 전 내기 20개까지. 돈과 결제는 다루지 않음
- 칭호 희귀도 (2): 방을 열 때마다 그 방 오늘 칭호 보유 수만 (이름 없이) 기록, 최근 3일 방들을 합쳐 비율. 표본 30명 미만이면 집계 중
- 남용 방지 (`social.ts SOCIAL_LIMITS`): IP 분당 쓰기 6회, 방 시간당 새 쓰기 120회 (같은 기기 예측 고치기는 기기 시간당 6회로 따로), IP 마다 방 하루 새 기기 3개, 방 하루 응원과 예측 각 200. 편집 키 쓰기는 방 시간당만. 열린 내기 상한 20 은 숨긴 멤버의 내기 (판정 못 함) 도 셈. 오래된 응원, 예측, 내기 정리는 모든 쓰기와 한 시간 정리 주기. 저장은 2초 디바운스, 실패는 로그만 (`json-file.ts`)
- 화면: 구역 `pairs`, `cheer`, `mygoal`, `bets`, `rarity` 모두 묶음 「주간」 (`data-group`). 자료는 `js/social.js`, 모양은 `css/sections/social.css` (`sc-` 접두)
- 남은 것: 36 의 「고지 도착 예언판」 은 내기 「레벨 먼저」 로 대신함

## 찌르기와 소식 한 줄 댓글 (2차 B1, B25, 넥슨 호출 0)

- 저장: `maple-room-social.json` 의 방마다 `pokes`, `comments` (옛 저장본에는 없음, 읽을 때 빈 목록). 기기 토큰은 방 코드와 섞은 해시로만
- 찌르기 B1 (`derive/poke.ts`, 구역 `poke` 주간 탭): `POST /api/rooms/:code/social/poke { to }`. 보기 링크 + 기기 토큰, 글은 받지 않음 (수만). 오늘 (KST) 기록에 경험치 증가가 아직 없는 멤버만 (오른 멤버는 409 `already_up`). 줄마다 「오늘 N명이 찔렀어요」 (기기 수) 와 7일 횟수. 찔린 날 같은 날 기록에서 오르면 「찔리고 일어남」 (구역 목록, 소식 피드 그날 묶음 맨 위)
- 소식 한 줄 댓글 B25 (`derive/comments.ts`, `js/comments.js`): `POST .../social/comment { name, line, text }` (보기 링크 + 토큰), 지우기 `{ remove: id }` (편집 키만). 줄 열쇠 = `날짜|종류|멤버 공개 id|같은 날 같은 종류 같은 멤버 안 순번` 을 화면이 소식 줄에서 만들고 서버는 모양 (최근 7일, 보이는 멤버나 빈 칸) 만 봄. 글은 벌칙과 같은 규칙 (`social.ts cleanShortText`: NFKC 뒤 링크 모양, 4자리 넘는 숫자 열, 제어와 서식 문자 거절). 서버는 그대로 저장하고 화면은 `esc()`. 소식 구역 (`sections/feed.js`) 은 그린 뒤 `attachComments(el, groups)` 한 줄만 부름
- 모의 방: `fixtures/demo-social.json` 의 `pokes`, `comments` (주말전사 오늘 3명이 찌름, 늦깎이 찔리고 일어남, 댓글 7개). 변형 창 밖 날짜는 뺌. 쓰기는 403
- 쓰기 상한 (`social.ts SOCIAL_LIMITS`, `derive/comments.ts COMMENT_RULES`). 메모리 상한은 모두 남았는지 먼저 보고 다 통과했을 때만 기록 (거절된 요청이 남의 몫을 태우지 않게)

  | 놀이 | 상한 | 셈 | 넘으면 |
  | --- | --- | --- | --- |
  | 찌르기 | 같은 기기 같은 멤버 하루 1번 | 저장본 | 409 `already` |
  | 찌르기 | 기기당 하루 10번 | 저장본 | 429 `device_limit` |
  | 찌르기 | 방 시간당 60번 | 메모리 | 429 `rate_limit` |
  | 찌르기, 댓글 | IP 분당 쓰기 6 (응원, 예측과 공용), IP 마다 방 하루 새 기기 3 | 메모리 | 429 `rate_limit`, `new_device_limit` |
  | 댓글 | 20자 | 글 | 400 `bad_comment` |
  | 댓글 | 줄당 20개, 같은 기기 같은 줄 3개 | 저장본 | 409 `line_full`, `line_mine` |
  | 댓글 | 방 하루 200개 (줄 열쇠를 지어내도 저장이 안 늚) | 저장본 | 409 `full` |
  | 댓글 | 기기 시간당 10개, IP 마다 방 시간당 30개, 방 시간당 120개 | 메모리 | 429 `rate_limit` |
  | 댓글 지우기 | 편집 키, 방 시간당 120 (새 쓰기 상한과 따로) | 메모리 | 403, 429 |
  | 정리 | 댓글은 단 지 7일, 찌르기는 7일 (쓰기와 한 시간 정리 주기) | | |

- 한계: 줄 열쇠는 서버가 소식을 다시 계산해 대조하지 않음 (방 하루 200 이 저장 상한). 한글로 적은 숫자 (공일공) 는 못 막음. 메모리 상한은 재시작하면 비워짐 (저장본 상한은 이어짐)

## 경쟁 놀이 (2차 아이디어 묶음 1, 넥슨 호출 0, 쓰기 없음)

- API (`routes/contests.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/contests`, `GET /api/demo/contests` (`?v=day1|empty`). 보기 링크로 읽기, 숨긴 멤버 제외, 멤버는 공개 id. 화면 자료는 `js/contests.js`, 모양은 `css/sections/contests.css` (`ct-` 접두)
- 7일 결투 B2 (`derive/duel.ts`, 구역 `duel` 경쟁 탭): 주 = 목~수. 하루 점수 = min(600, 그날 총 경험치 증가 / 본인 평소 x 100), 주 최대 4,200. 평소 = 결투 시작 전 7일 평균 하루 증가 (가상 출발점에서 온 증가는 뺌), 없으면 시작 전 마지막 실제 점 레벨 필요 경험치의 20%. 결투 기간 동안 고정. 첫 실제 점 (생성 첫날 포함) 은 점수 없음. 기록 구멍을 나눠 채운 날은 `*`. 기본 짝 = 총 경험치 이웃 (1-2, 3-4). 방 설정에서 다음 주 짝 하나를 지정하면 그 짝이 맨 앞, 나머지는 자동
- 월간 토너먼트 B14 (`derive/tournament.ts`, 구역 `tournament`): 라운드 하나 = 1주 결투, 이번 주 목요일이 속한 달의 마지막 목요일들에 거꾸로 맞춤 (결승 = 마지막 목요일). 방 첫 기록 주와 시즌 시작 주 전 목요일은 안 씀. 대진 = min(8, 인원을 덮는 2의 거듭제곱, 2^남은 주). 시드 = 첫 라운드 전 총 경험치, 모자란 자리는 상위 시드 부전승, 동점은 높은 시드
- 2부 리그 B13 (`derive/league.ts`, 구역 `league`): 6명 이상. 시즌 시작 주 (또는 첫 기록 주) 에 총 경험치로 반씩, 주가 끝나면 상위조 꼴찌와 하위조 1등 교체. 늦게 들어온 멤버는 하위조로 가고 조 크기를 맞춤. 저장 없이 매번 첫 주부터 다시 계산 (최근 12주). 주 첫날 아무도 점수가 없으면 승강권 표지 없음
- 순위 줄 배경 B10 (`derive/backdrops.ts`, 구역 `backdrop`): 기록 안 최고 레벨이 250, 260, 270, 280, 290 에 닿으면 해금, 방 설정에서 고른 배경 (열린 것만), 안 고르면 연 것 중 가장 높은 배경을 `rank.js` 가 줄 클래스 `bd bd-lv<n>` 로 붙임 (`contests.js backdropClass`)
- 페이서 B5 (`derive/pacer.ts`, 구역 `pacer` 성장 탭): 기준 캐릭터 하나를 회색 선 (currentColor) 으로 같은 출발일 누적 증가. 순위, 칭호, 점수, 결투 제외. 실제 방은 방 설정의 페이서 (없으면 구역째 숨김), 모의 방은 `fixtures/demo-pacer.json` (가상 기준캐릭터)
- 썬데이 효과 B20 (`derive/sunday.ts`, 구역 `sunday` 주간 탭): 일요일 실제 하루 증가 (토, 일 둘 다 실제 점) / 그 앞 7일 (일요일 빼고) 실제 하루 증가 평균. 2배 이상이면 칩. 한계: 넥슨 공지 호출 없이 기록만 써서 그 주 썬데이 메이플 이벤트 여부를 모름. 이벤트가 없던 일요일도 판정
- 경험치 환산 B3 (`derive/exp-convert.ts`, 구역 `convert` 성장 탭): 레벨 % 는 경험치표로 정확 (앞 점이 보간이면 「약」). 성장의 비약 (200~229, 200~239, 200~249) 은 「최대 적용 레벨 이하면 1레벨, 넘으면 최대 레벨 필요 경험치 고정」 규칙을 경험치표에 적용 (규칙 확인: 공개 비약 계산기 tools.devcomma.com/calculators/maple-growth-potion, 2026-12-18). 하루 안이나 7일 안에 레벨이 바뀌면 「약」. 사냥 시간, 몬스터파크 회수는 확인된 표가 없어 넣지 않음
- 오늘의 운세 B4 (`derive/fortune.ts`, 구역 `fortune` 소식 탭): 시드 = 멤버 공개 id + 날짜 (FNV-1a, mulberry32). 강화, 옵션, 드롭 별 1~5. 어제 운세를 어제 장비 소식 종류 (강화 좋음 star_up, 나쁨 star_down 과 destroy_suspect. 옵션 좋음 pot_grade_up 과 add_grade_up, 나쁨 pot_reset 과 add_reset) 와 결투 하루 점수 (드롭: 120 이상 좋음, 60 미만 나쁨) 로 판정. 그날 그 일이 없으면 그 줄은 판정 없음. 어제 점이 아직 실시간 값이면 「판정 대기」
- 초반 (기록 1~2일) 빈 상태: 결투와 리그는 점수 0 과 「첫 기록 다음 날부터」, 토너먼트는 대진과 「동점」, 썬데이는 다음 일요일 날짜, 환산은 「내일부터」, 페이서는 그래프 대신 한 줄, 운세는 오늘 운세만 (어제 판정 없음)
- 지정된 짝: 결투 짝마다 `pinned` (방 설정 `duelPairs` 의 그 주 짝이면 true, 순서 무관). 화면은 「지정된 짝」 표지. 모의 방은 `fixtures/demo-duel-pin.json` (주말전사 대 뉴비샛별)

## 기록 해설 (2차 아이디어 묶음 2, 넥슨 호출 0, 쓰기 없음)

- API (`routes/insights.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/insights`, `GET /api/demo/insights` (`?v=day1|day2|empty`). 보기 링크로 읽기, 숨긴 멤버 제외, 공개 id. 캐시 열쇠 = 방 묶음 열쇠 + 장비 소식 수 + 스냅샷 수 + 매일 수집 시각 + 시즌 + 설정 rev + 전투력 표본 지문. 화면 자료는 `js/insights.js`, 모양은 `css/sections/insights.css` (`in-` 접두)
- 단계 칭호 B8 (`derive/title-tiers.ts`, 구역 `tiers` 경쟁): 칭호 15종마다 누적 1, 5, 20, 50번에 동, 은, 금, 무지개. 연속 성장 (그날 증가 > 0, 나눠 채운 날은 건너뜀) 최장 7, 30, 100일에 동, 은, 금. 날마다 `todayTitles` 를 지금 기록으로 다시 계산해 세므로 과거 채우기나 숨김이 있으면 바뀜. 최근 120일만 (`TIER_MAX_DAYS`, 기간 제곱 비용)
- 점수 분해 B12 (`derive/score-parts.ts`, 구역 `scoreparts` 경쟁): 우리만의 점수를 축별 기여 (가중치 / 쓰인 가중치 합 x 정규화 값 x 10) 누적 막대로. 다음 등급 힌트는 총 경험치, 전투력 축만, 다른 사람 값이 그대로라는 가정, 방 1등을 넘어야 하는 양이면 뺌
- 성장 궁합 B16 (`derive/chemistry.ts`, 구역 `chemistry` 기록): 최근 28일, 그날과 전날이 둘 다 실제 점인 하루 증가를 각자 평균으로 나눠 같은 날끼리 피어슨 상관. 궁합 % = (r + 1) / 2 x 100. 같이 본 날 7일부터, 한쪽 분산 0 이면 판정 없음. 같은 날 레벨업 수
- 구간 최고 B17 (`derive/best-runs.ts`, 구역 `bestruns` 기록): 하루, 3일, 7일, 30일 연속 구간 합의 최고. 하루 증가가 빠짐없이 이어진 날만, 나눠 채운 날이 섞이면 「추정」. 오늘 끝나는 구간이 앞 최고보다 크면 「오늘 경신」 (같으면 아님)
- 한 줄 해설 B18 (`derive/day-note.ts`, 구역 `daynote` 소식): 레벨 달성, 이번 주 (목요일부터) 몇 번째로 많이 오른 날, 7일 평균의 몇 배, 방 몇 등 (같은 증가는 같은 등수). 첫날은 만든 지 30일 안이면 「생성 n일 만에 Lv」, 아니면 「기록 첫날」
- 고지 사다리 B19 (`derive/ladder.ts`, 구역 `ladder` 성장): 다음 5단위 레벨 넷의 예상 날짜 (경험치표 총 경험치 / 7일 평균 증가 올림, 10년 넘으면 「먼 미래」) 와 고지마다 예상 도착 순서. 기록 하루뿐이면 만든 지 60일 안 캐릭터만 생성일부터 평균, 최근 7일 성장이 없으면 「예상 못 해요」
- 활동 링 B23 (`derive/rings.ts`, 구역 `rings` 기록): 경험치 (그날 증가 / 결투 평소, 100% 면 닫힘), 숙제 (전날 대비 성장한 심볼 지역 / 만렙 아닌 지역, 스냅샷 둘 다 있을 때), 접속 (basic `access_flag` 최근 7일 접속 여부, 그날 값이 없으면 앞 7일 안 마지막 값). 값 있는 링이 모두 닫히면 별, 최근 7일 별. 한계: 접속은 7일 단위라 하루 판정이 아님, 숙제는 확정값이라 하루 늦음
- 사건 표식 B27 (`derive/markers.ts`, 구역 `markers` 성장): 한 사람의 레벨 진행선 (실제 점만) 위에 200 위 5단위 고지 첫 도착, 장비 대박 (star_up, pot_grade_up, add_grade_up 중 중요도 60 이상), 터졌나 (destroy_suspect). 성장 그래프 구역 (`charts.js`) 과 따로 그리는 작은 그래프. 표식이나 아래 줄을 누르면 내용. 소식 구역으로 건너가기는 소식 구역에 id 가 없어 안 함
- 전투력 백분위 B7 (`derive/power-rank.ts`, 구역 `powerrank` 성장): 표본 = 서비스 모든 방의 보이는 멤버, 오늘 (KST) 기준 최근 14일 안 마지막 전투력, 같은 캐릭터 (ocid) 는 한 번, 이 방 멤버는 지금 값 먼저. 레벨대 5단위, 30명 미만이면 숨김. 상위 % = (나보다 높은 수 + 1) / 표본 수 올림. 응답에는 비율, 레벨대, 표본 수만 (이름, 방, ocid 없음). 표본은 10분 메모리 캐시. 모의 방은 `fixtures/demo-power-sample.json` (가상 590명, 레벨대마다 수를 달리해 숨김도 보임)
- 하루 경계 B11 (`derive/day-boundary.ts`, 구역 `boundary` 소식): 실시간 점 수, 확정된 마지막 날 (멤버 중 가장 이른 날), 매일 수집 시각 (`collect/daily-run.ts DAILY_RUN_AFTER_MIN_KST`, 02:10) 과 다음까지 남은 시간 (화면이 KST 지금 시각으로, 모의 방은 안 셈). 잔디 아래 날짜 경계 문구는 잔디 구역 몫이라 안 붙임
- 초반 (기록 1~2일) 빈 상태: 단계 칭호와 점수 분해는 「기록 둘째 날부터」, 궁합은 「같이 본 날 7일부터 (지금 n일)」, 구간 최고는 구간마다 「n일 뒤」, 해설은 「기록 첫날」, 사다리는 「기록 둘째 날부터」 (새 캐릭터는 생성일 기준), 링은 경험치 링 「둘째 날부터」, 표식은 「둘째 날부터 선」, 백분위는 표본 수
- 보류 (넥슨 추가 호출이나 쓰기가 필요): B6 직업 선두 (ranking class 호출), B9 배지 전시대, B15 경쟁 숨기기, B21 대표 포즈, B26 두 배 도전 (멤버 쓰기), B22 베스트 드레서 (cashitem 호출과 투표), B24 알림 구독 (구독 저장과 웹 푸시), B28 시즌 보관함 (지난 시즌을 얼려 저장하는 쓰기, 지금 방 설정은 지금 시즌 하나만)

## 방 설정 (편집 링크 전용, 2026-12-18 추천안)

- 저장: `Room.settings` (선택 필드, `src/room-settings.ts` 타입과 검증, 쓰기는 `store.ts` 의 `setSeason`, `setBackdrop`, `setDuelPair`, `setPacer`, `clearPacer`). 옛 저장본 = 전부 기본값
- API (`routes/settings.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/settings` (보기 링크도 읽기, ocid 없음, 보기 링크에는 숨긴 멤버 id 안 냄), `POST .../settings/season { start, end }`, `.../pacer { nickname | null }`, `.../backdrop { member, key | null }`, `.../duel { a, b } | { a: null }`. 쓰기는 편집 키 (없거나 틀리면 403), JSON 본문만 (415), 4KB. `GET /api/demo/settings` 읽기만, 쓰기 403
- 실제로 바뀐 것만 방 활동 (`editedAt`) 이고 `rev` 가 올라 파생 캐시 (derived, contests, records, share 와 클럽) 가 무효화. 같은 값 재저장, 없는 지정 지우기는 `changed: false`. 화면은 바뀌면 다시 읽음
- 시즌: 기본 시작 2026-12-17, 끝날 없음. 시작일은 KST 오늘 이전이고 730일 안, 끝날은 시작일 뒤 400일 안 (없는 날짜, 형식 밖은 `bad_date`). 레이스, 누적 순위, D+N, 토너먼트, 리그, 결산, 칭호, 기록 (records), 투표, 쓰기 놀이, 공유가 방 값을 씀. 끝날이 있으면 방 머리 배지가 「남은 N일」 (오늘 포함), 지나면 「시즌 끝」 이고 시즌 결산, 레이스, 공유 막대, 클럽이 끝날에 고정 (`/derived` 의 `season`). 토너먼트와 리그는 끝날 뒤에도 돎
- 페이서 (B5): 닉네임 하나. 등록은 멤버 추가와 같은 추가 전용 몫 (ocid 1 + 실시간 basic, stat 2 = 3회). 방 멤버 (숨긴 멤버 포함) 와 같은 캐릭터는 409 `member`. 매일 수집 끝에 `collect/pacer.ts runPacerPass` (`daily-run.ts` 한 줄) 가 방 몫에서 어제 확정값 2회 (오늘 기록 몫은 남김, 이미 있으면 0회). 120일 보관, 지난 날 채우기 없음 (등록한 날부터). ocid 는 서버 전용
- 순위 줄 배경 (B10): 멤버마다 열린 배경 하나 (잠긴 것 409 `locked`), null = 가장 높은 것
- 결투 짝 (B2): 다음 주 (방 기록 마지막 날이 속한 주의 다음 목요일) 두 명. 같은 사람 400, 없는 멤버 404. 지난 주까지 최근 3주만 보관
- 화면: `public/js/sections/settings.js` (묶음 「관리」, 편집 링크에서만 보임, 보기 링크와 모의 방은 숨김), `css/sections/settings.css` (`st-` 접두)

## 캐릭터 상세 (WP3)

- 방 화면 「캐릭터 상세」 줄에서 멤버를 누르면 탭 창: 히스토리, 장비, 스탯, 스킬, 헥사, V 매트릭스, 심볼, 유니온, 펫, 치장, 인기도 (메이플로드 상세와 같은 범위, 무릉 제외). 첫 탭은 히스토리 (넥슨 호출 0). 탭 줄은 가로 스크롤
- 주소 `#<방코드>/m/<멤버id>/<탭>` (편집 링크는 `#<방코드>/<편집키>/m/...`, 모의 방은 `#demo/m/...`). 창의 「이 탭 링크 복사」 는 보기 링크로 복사
- API `GET /api/rooms/:code/members/:id/detail/:tab`, 모의 `GET /api/demo/members/:id/detail/:tab`. 보기 링크로도 열람, 숨긴 멤버는 편집 키가 있어야
- 넥슨 탭은 열 때만 받고 서버 메모리에 1시간 (`collect/detail.ts`). 같은 탭 동시 요청은 한 번만. 호출 수는 화면에 없고 서버 로그 `[maple-room] 상세 <탭> <닉>: 넥슨 N회, 오늘 남은 예산 M`
- 탭별 넥슨 호출: 장비 1 (item-equipment), 스탯 3 (stat, hyper-stat, ability), 스킬 1 (link-skill), 헥사 2 (hexamatrix, hexamatrix-stat), V 매트릭스 1 (vmatrix), 심볼 1 (symbol-equipment), 유니온 2 (union, union-raider), 펫 1 (pet-equipment), 치장 1 (cashitem-equipment), 인기도 1 (popularity). 넥슨 탭 10개 다 열면 14회. ocid 는 저장본을 씀 (옛 저장본만 닉네임 조회 1회, 앞 12자가 멤버 id 와 다르면 남의 캐릭터라 404)
- 상세 전용 하루 몫: 방마다 전체 몫의 1/5 (900 이면 27, `detailRoomDailyCallsFor`), 전체 = 하루 예산의 15% (900 이면 135, `detailDailyCallsFor`). 같은 캐릭터 같은 탭의 1시간 저장본은 방 사이에 공유 (다른 방이 열어도 넥슨 0회). 몫 초과 로그는 스택과 닉네임 없이 한 줄. 하루 예산 안의 일부라 방 몫은 이것을 뺀 나머지. 사용 수는 `nexon-budget.json` 에 같이 남아 재시작 (배포) 해도 이어짐. 보기 링크로 누구나 열 수 있어 일일 기록 몫을 굶기지 않게. 넘으면 429 `detail_quota`, 히스토리는 계속 열림
- 히스토리 = 저장 기록의 일별 레벨, 경험치, 전투력, 유니온 표와 그래프, 예상 레벨업일 (최근 7일 페이스, 다음 레벨과 다음 5단위. 레벨+경험치%/100 단위 근사라 높은 레벨일수록 실제보다 이르게 나옴)
- 자리만 둔 곳: 우리만의 점수 `data-slot="our-score"` (WP4), 장비 판정 `data-slot="equip-verdict"` (WP6)
- 모의 상세 원본 `fixtures/demo-detail.json` (넥슨 응답 필드 이름 그대로, 화면이 쓰는 필드만). 전투력과 유니온 레벨은 모의 방 멤버 기록으로 덮음
- 심볼과 헥사 코어는 `derive/symbols.ts` 의 `normalizeSymbols`, `normalizeHexa` 를 씀. V 코어 종류는 넥슨 글자 그대로 (2026-12 실측: 직업 코어, 강화 코어, 공용 코어)
- 아이콘 (장비, 링크 스킬, 심볼, 펫, 치장): 정리 값의 `icon` 은 넥슨 URL 로 캐시하고 응답 때 `routes/img.ts proxyIcons` 가 `/img/item/<해시>` 로 바꿈. 모의 원본에는 아이콘 없음

## 그림 대리 (`routes/img.ts`)

- `GET /img/<char|item>/<해시32>`. CSP `img-src 'self'` 를 그대로 두고 넥슨 그림 (캐릭터 그림, 아이콘) 을 같은 출처로
- SSRF 방지: 클라이언트는 URL 을 주지 않는다. 서버가 넥슨 응답에서 본 URL 만 `registerImage` 로 등록 (https, 호스트 `open.api.nexon.com` 정확 일치, 포트와 계정 정보 없음, 2KB 이하). 등록부는 메모리 최근 4000개
- 받기: 리다이렉트 안 따라감, 200 만, png, gif, jpeg, webp 만 (svg 거절), 512KB 상한 (길이 머리글과 실제 몸통), 5초 시간 제한. 실패는 502
- 캐시에 없는 동작, 표정 변형을 새로 받는 것은 IP 마다 분당 20회 (`IMG_VARIANT_FETCHES_PER_MINUTE`), 넘으면 기본 그림으로 대신
- 디스크 캐시 `MAPLE_ROOM_DATA/img-cache/`, 7일, 합계 64MB와 2000개를 넘으면 오래된 것부터. 재시작 뒤 등록부가 비어도 디스크에 있는 그림은 서빙
- 캐릭터 그림: 갱신 때 basic 의 `character_image` 를 멤버 선택 필드 `image` 에 저장, 방 응답에는 `/img/char/<해시>` 만
- 동작과 표정 (WP8e): `/img/char/<해시>?a=A02&e=E09`. 코드는 허용 목록만 (동작 A02, A04, A05, A07, 표정 E03, E09, E12, E13, E20, `public/js/face.js` 와 같음). 서버가 등록된 URL 에 `action`, `emotion` 을 붙인 URL 의 해시로 따로 캐시. 목록 밖 코드와 item 종류는 404

## 공유 주소 (`routes/share.ts`, WP8e)

- `GET /s/<코드>`: 단톡방 미리보기 전용 HTML. `og:title` 은 사이트 이름 「메이플 친구방」 만, `og:description` 없음 (방 이름, 닉네임, 오늘의 한 줄을 넣지 않음, 사용자 2026-12-18 결정). 그다음 `meta refresh` 로 `/#코드`. 방 주소는 # 뒤라 서버가 방을 몰라서 따로 둠
- 보기 링크와 같은 권한: 경로 조각은 코드 하나 (편집 키 자리 없음), 쓰기 405, 없는 코드와 형식 밖 코드 404, 숨긴 멤버 제외 (그림 막대), noindex (머리글과 meta)
- `GET /s/<코드>/og.png`: 1200x630 PNG 를 `node:zlib` 로 직접 만듦 (`src/og-png.ts`, 의존성 0). 글꼴 래스터가 없어 글자 없이 멤버 색 원과 시즌 증가 막대만. 절대 주소의 출처는 `MAPLE_ROOM_ORIGIN` (https 만), 없으면 `https://maple.mascari4615.com`
- `GET /api/rooms/<코드>/clubs`, `/api/demo/clubs`: 성향 클럽 (`derive/clubs.ts`)
- 방 없이 닉네임으로 여는 비교 링크 (`?q=a,b,c`) 는 만들지 않음: 처음 보는 닉네임마다 과거 채우기로 약 90회가 들고 링크만 알면 누구나 예산을 쓸 수 있음. 방 보기 링크와 상세 딥링크가 그 역할

## 넥슨 호출 계산 (리뷰 1 반영)

갱신 1회가 부르는 것

- 저장된 ocid 로 바로 (닉네임 조회 없음)
- 어제 확정값 (날짜별) = basic + stat + union = 멤버당 3회, 하루 한 번
- 실시간 값 = basic + stat = 멤버당 2회. union 은 그날 첫 실시간에서만 1회, 같은 날 다음 갱신은 그 값을 이어 씀

| 방 하나 | 하루 고정 (확정 3 + union 1) | 갱신 1회 (실시간 2) | 6시간 자동 갱신 (하루 4회) | 방 20개 |
| --- | --- | --- | --- | --- |
| 2명 | 8 | 4 | 24 | 480 |
| 4명 | 16 | 8 | 48 | 960 |
| 6명 | 24 | 12 | 72 | 1,440 |
| 12명 | 48 | 24 | 144 | 2,880 |

- 처음 넣는 캐릭터의 과거 30일 = 멤버당 최대 1 + 3 + 90 = 94회 (방 몫에서 며칠에 나눠 채움)
- 개발 단계 키 (하루 약 1000, 예산 900, 방 몫 38) 로는 20개 방 x 12명 x 6시간이 안 맞음 (2,880 > 900)

하루 예산 분배 (예산 900, 리뷰 4 반영)

- 예산 = 방 몫 (38 x 방 상한 20 = 760, 나머지 5 는 버림) + 상세 몫 135. 멤버 추가 전용 몫 (예산의 20%) 은 쓴 만큼 그 방 몫에도 세어 그날 방 몫이 줄어듦
- 매일 새벽 수집 (02:10 뒤) 은 어제 확정값이 먼저: 방 몫 38 에서 확정값 (멤버 x 3) 을 먼저 쓰고, 남는 만큼만 오늘 기록 (멤버 x 3) 몫으로 남김. 6명까지는 둘 다 들어가고, 7명부터는 낮 갱신의 오늘 기록이 그만큼 줄어듦 (12명 방은 확정값 36, 오늘 기록 몫 2 = 낮 실시간 0명). 지난 날 점은 늘 확정값이라 하루 증가, 오늘의 MVP, 메달이 갱신 시각에 안 흔들림
- 주간 계정 수집은 분배 밖에서 남는 것만: 남은 호출이 「오늘 남은 방 몫 합 + 오늘 더 만들 수 있는 방 (하루 생성 상한 5, 방 상한 20 안) 의 몫 + 남은 상세 몫 + 남은 멤버 추가 몫 (180) + 여유 11 (멤버 한 묶음)」 아래면 멈춤 (`store.weeklyReserve`). 그래서 주간이 도는 날에도 낮 갱신, 상세 탭, 멤버 추가가 전역 예산 (budget) 으로 굶지 않음. 멤버 추가 몫은 방 몫이 0 이어도 통과하는 길이라 따로 남김
- 주간이 하루에 쓸 수 있는 최대 = 900 - 38 x (방 수 + 오늘 더 만들 수 있는 방 수) - 135 - 180 - 11. 주간 필요량 = 멤버 x 11회 (기본 6 + 8c 나머지 직업 순위, 공격대, 캐시 장비, 연무장 목록 4 + 새 리플레이 결과 최대 1) 를 금~수 6일에 나눠 하루 평균 멤버 x 11 / 6

| 방 수 (멤버 12명씩) | 방 몫 합 | 더 생길 방 몫 | 상세 + 추가 + 여유 | 주간이 하루에 쓸 수 있는 최대 | 주간 하루 필요 (평균) | 주간 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 (지금 운영) | 38 | 190 | 326 | 346 (31명) | 22 | 돎 |
| 5 | 190 | 190 | 326 | 194 (17명) | 110 | 돎 |
| 7 | 266 | 190 | 326 | 118 (10명) | 154 | 조금씩 밀림 |
| 8 | 304 | 190 | 326 | 80 (7명) | 176 | 밀림 (주 안에 못 받는 멤버 생김) |
| 10 | 380 | 190 | 326 | 4 (0명) | 220 | 안 돎 |
| 11 이상 | 418 이상 | 190 이하 | 326 | 0 | 242 이상 | 안 돎 |

- 8c 나머지 (2026-12-18) 전 기본 6회 때는 1방 351 (58명) / 필요 12, 7방까지 돎이었음. 4~5회를 더해 7방부터 밀림. 방 수가 늘면 서비스 단계 키로 예산을 올리거나 8c 호출을 격주로 돌리는 것이 다음 수
- 위 표는 그날 방 몫을 다 쓰는 날 기준. 방 몫을 덜 쓴 방이 있어도 그 몫은 그날 끝까지 남겨 둠 (낮에 열릴 수 있음). 주간이 밀린 멤버는 그 주 안에 다음 날 다시 (`weeklyDue`)
- 서비스 단계 키로 예산을 올리면 방 몫이 같이 커져 12명 방도 확정값과 오늘 기록을 함께 받음 (예산 1,800 이면 방 몫 76 = 확정 36 + 오늘 기록 36 + 4, 시험 `src/collect/budget-fairness.test.ts`)

적응 규칙 (`src/derive/refresh-plan.ts`)

- 하루 갱신 횟수 = (방 몫 - 멤버 x 4) / (멤버 x 2), 최소 1
- 자동 갱신 간격 = 24시간 / 하루 갱신 횟수, 6시간 ~ 24시간
- 방 몫 38 에서: 2명 6시간, 4명 12시간, 6명 이상 24시간. 몫이 고정 비용에도 모자라면 24시간마다 이어서 받고 남은 날은 다음 날
- 서비스 단계 키로 바꾸면 환경 변수 `MAPLE_ROOM_DAILY_BUDGET` 하나만 올림 (저장소 변수, 다음 배포에 반영). 방 몫 = 예산 / 방 상한이 따라감. 코드 기본값은 `src/collect/nexon.ts` 의 `NEXON_DAILY_LIMIT` 의 90%

오류와 순서

- 4xx = 데이터 없음 (생성 전 날 등), 다시 안 받음. 5xx, 네트워크, 시간 초과, 429 재시도 소진 = 일시 오류, 그 날짜는 못 받은 목록에 남아 다음 갱신이 다시 받음. 한 멤버에서 세 번 연달아면 그 멤버는 다음으로
- 모든 방이 넥슨 호출 한 줄 (전역 직렬 큐) 을 같이 씀. 호출 간격 250ms, 429 는 Retry-After (최대 10초)
- 갱신 결과 (`lastRun`: 끝난 시각, 일시 오류 수), 오늘 남은 몫 (`quotaLeft` 방, `budgetLeft` 전체), 자동 갱신 간격 (`autoRefreshMs`) 을 방 응답에 실음. 화면 머리 줄에 표시

화면 계산

- 조회 기간은 점 개수가 아니라 날짜 (방에서 가장 늦은 기록 날짜부터 거슬러). 그래프 가로축도 날짜
- 일일 성장은 전날 점과의 차이를 그 사이 일수로 나눈 평균. 최고 하루와 요일별 막대는 구멍 뒤 점 (여러 날 몰림) 을 뺌. 하루 평균 = 기간 성장 / 첫 기록과 끝 기록 사이 일수

로그와 그 밖

- 접근 로그 한 줄: 시각, 메서드, 가린 경로 (`/api/rooms/:code/...`, 방 코드는 보기 링크 비밀), 상태, ms, IP 가명 8자. 편집 키 (머리글), 닉네임 (본문), IP 원문, 방 코드는 안 남음. `/healthz`, 화면 파일은 안 남김
- IP 가명 = 서버 메모리에만 있고 KST 날마다 바뀌는 무작위 열쇠의 HMAC (`src/daily-hmac.ts`). 평범한 해시는 IPv4 전수 대입으로 되돌려짐. 방 생성 IP 제한도 같은 가명으로 세어 저장본에 되돌릴 수 있는 IP 해시가 없음. 대가: 재시작하면 그날 IP 별 생성 수가 처음부터 (전역 하루 상한은 파일에 남음)
- 오류 로그에도 방 코드를 안 남김
- API 의 멤버 id 는 무작위 공개 id (ocid 와 무관). 새 방 코드는 36진 12자 (옛 10자도 유효)
- 방을 만든 직후 「주소창이 편집 링크」 안내
- 요청 시간 제한 10초, 너무 큰 본문은 413 뒤 연결 닫음, CSP `script-src 'self'` (인라인 스크립트 없음)

## 모의 데이터

- `/#demo` 로 연다. 원본은 한 벌: `fixtures/demo-room.json` (6명 x 60일). 모든 모의 API (방, derived, records, votes, recap, social, clubs, 상세) 가 `routes/demo.ts demoSource` 하나로 읽음
- 변형 `#demo-day1` (마지막 1일), `#demo-day2` (마지막 2일), `#demo-empty` (멤버 없음). 화면은 모든 모의 요청에 `?v=` 를 붙이고 (`core.js demoUrl`), 서버는 그 창 밖의 장비 스냅샷, 투표 주, 응원, 예측, 목표, 내기를 뺌. 창 첫날에 장비 스냅샷이 없으면 그 전 마지막 것을 첫날 것으로 (실제 방도 첫 갱신 때 장비를 받으니). 시즌 시작일 = 창 첫날
- 6명 고정 예시: 꾸준형 (꾸준토끼, 터줏대감), 주말 몰아치기였다가 12/14 부터 잠수 (주말전사, 잠수 현상금), 중간 잠수 뒤 몰아치기 (잠수함), 후반 역전 (늦깎이), 레벨 차이 큰 신규 (뉴비샛별), 오늘 만든 캐릭터 (오늘시작, 기록 하루뿐)
- 상세 (`routes/demo-detail.ts`): `fixtures/demo-detail.json` 하나를 직업 칸 (`_classes`: 주스탯, 부스탯, 마법사, 오리진과 마스터리 코어, 5차 코어, 링크, 성별) 과 레벨, 전투력으로 고쳐 넥슨 응답 모양으로 만든 뒤 실제 정리 함수로. 문턱: 하이퍼 140, 아케인과 V 매트릭스 200, 헥사와 어센틱 260. 심볼 레벨은 캐릭터 레벨에서, 성장치는 필요치 아래. 아케인포스 = 심볼 합, 스타포스 = 장비 별 합. 장비 탭은 방 장비 비교와 같은 스냅샷
- 심볼, 헥사 일일 스냅샷도 같은 식으로 그날 레벨에서 만듦 (따로 된 파일 없음). 그래서 육각형, 시즌 첫날 카드, 상세가 같은 값. 시험 `src/routes/demo.test.ts`
- 공개 예시라 시험용 문장 (태그 이스케이프 등) 은 fixtures 에 두지 않고 단위 시험으로 (`src/screen-escape.test.ts`)
- 넥슨 호출 없음, 저장 파일에 안 씀, 닉네임 추가와 갱신 막힘. 화면 위에 「모의 데이터」 띠
- 시험이 이 파일의 패턴을 확인한다 (`src/app.test.ts` 모의 방 절)
- 계정: `fixtures/demo-account.json` (`days` = 멤버별 날짜별 계정 필드를 그날 점에 덧붙임, `weekly` = 주간 기록). 사건: 늦깎이 월드 리프와 해방 2 -> 3, 뉴비샛별 길드 가입과 6차 전직과 월드 순위 진입, 주말전사 길드 이동과 어빌 레전드리, 잠수함 월드 순위 312계단 상승, 꾸준토끼 인기도 +12 와 더 시드 최고층, 잠수함 7일 접속만. 붙이는 곳은 `routes/demo.ts demoSource` 안 `collect/weekly.ts attachDemoAccount` 한 줄. 주간 기록의 유니온 레벨은 파일에 없고 `alignDemoWeekly` 가 그 기록일 일일 점의 union 으로 채움 (점에 유니온이 없으면 유니온 칸 전부 null). 인기도는 주간 기록이 원본이고 상세 인기도 탭이 그 마지막 값을 씀. 그래서 서버 순위, 업적 레이스, 상세가 같은 값 (시험 `src/routes/demo.test.ts` 「모의 계정 값 한 원본」)
- 장비: `fixtures/demo-equipment.json` (멤버 id 별 날짜 스냅샷) 을 수집과 같은 쌓기 함수로 기록으로 만들어 붙임. 파괴 추정, 22성, 레전드리, 추옵, 재설정 하락, 상위 교체, 에디 등급 사건 포함. 다시 만들기 `node fixtures/equipment/make-demo.ts` (실제 응답 셋 `fixtures/equipment/{a,b,c}.json`, 닉네임 지움)

## 구조

서버 (`src/`, Node 타입 제거 실행, 빌드 없음)

- `server.ts` 진입. `app.ts` 라우트 목록을 순서대로 묻고 아무도 안 맡으면 404
- `http.ts` 라우트 공용 (보안 머리글, CSP, JSON 응답, 본문 4KB 상한)
- `routes/rooms.ts` 방 API, `routes/demo.ts` 모의 방, `routes/derived.ts` 파생 묶음 (`GET /api/rooms/:code/derived`, `GET /api/demo/derived`. 보기 링크로 읽기, 숨긴 멤버 제외, ocid 없음, 방 갱신 시각 기준 메모리 캐시. `app.ts` 목록에서 `roomsRoute` 보다 앞), `routes/votes.ts` 친구 투표와 공동 목표 값 (`GET/POST /api/rooms/:code/votes`, `POST /api/rooms/:code/goal`, `GET /api/demo/votes`), `routes/recap.ts` 결산 (`GET /api/rooms/:code/recap`, `/api/demo/recap`). 둘 다 `roomsRoute` 보다 앞, `routes/static.ts` 셸과 `public/js`, `public/css`, `public/fonts` 파일 (빌드 id 경로 `/v/<id>/`), robots.txt, `routes/img.ts` 넥슨 그림 대리, `routes/health.ts` 헬스 체크
- `votes.ts` 투표 저장소 (방 저장본과 별도 파일, 임시 파일 뒤 rename, 속도 제한, 없어진 방 정리)
- `store.ts` 방 저장소 (방 20개, 멤버 12명, 편집 키 해시, 숨김, 자동 갱신 판정, 과거 30일 거슬러 채우기, 갱신 간격 60초, 방별 잠금, 임시 파일 뒤 rename)
- `collect/` 넥슨 수집. `collect/nexon.ts` 클라이언트 (호출 간격, 429 재시도, 10초 시간 제한, 하루 호출 예산)
- `derive/` 파생 계산. 기록에서 다시 만들 수 있는 값, 저장 안 함. 순수 함수, 같은 자리 `<이름>.test.ts`
  - `progress.ts` 레벨+경험치%, 순위 순서
  - `refresh-plan.ts` 방 몫에 맞춘 자동 갱신 간격
  - `common.ts` 입력 모델 (`MemberInput`, `DayPoint`), KST 날짜 산술, `formatExp` (1.23조, 4,567억)
  - `exp.ts` + `exp-table.json` 레벨별 필요 경험치 표, 총 경험치 T (BigInt), 멤버 트랙 (구멍 보간, 시즌 캐릭터 가상 출발점), 비교 문장, 추월과 도달 예상. 표 정본은 memo `projects/maple-room/data/exp-table/exp-table.json` (사본, 해시 같아야 함)
  - `titles.ts` 칭호, 메달판, 순위 시계열, 추월, 레벨 고지 도착 순서, 구간 기록, 내 최고 하루
  - `room.ts` 오늘의 한 줄, 방 이어달리기, 주간 보스, 공동 목표, 도달 예상
  - `hexagon.ts` 육각형 6축, `score.ts` 우리만의 점수와 단풍 6등급, `news.ts` 소식 피드, `symbols.ts` 심볼과 헥사 스냅샷 정규화
  - `vote.ts` 투표 창, 주간 MVP, 판정과 예언자판. `recap.ts` 이번 주, 지난 주, 시즌 결산
  - `bundle.ts` 위 계산을 묶어 `/derived` 응답 하나로 (BigInt 는 10진 문자열, 표시 글자는 `*Text`). 시즌 시작일 기본 `SEASON_START` 2026-12-17 (실제 방은 방 설정 `room-settings.ts seasonOf`, 끝날은 `seasonEnd`), 모의 방은 기록 첫날 (변형은 창 첫날)
  - `test-helpers.ts` 시험 전용 (모의 방, `fixtures/nexon/` 넥슨 원본 응답)
- 장비 (WP6): `collect/equipment.ts` 가 방 갱신 때 멤버마다 item-equipment 를 하루 1회 (어제 확정값, 새벽 2시 뒤, 남은 호출 150 이상일 때) 불러 `Member.equipment` 에 쌓음. `derive/items.ts` 판정 (직업 주스탯 표 48직업, 좋은 잠재 문턱 레전드리 27, 유니크 18, 에픽 12), `derive/equipment-news.ts` 저장 형식 (최근 이틀 정규화 스냅샷, 옛날은 바뀐 날 슬롯 요약, 소식 30일, 비교 카드). 방 응답에는 소식과 카드만 실음. 예외로 소식은 감지한 날 문장으로 저장 (요약만 남은 날은 다시 감지 못 함)
- 심볼, 헥사 (WP8a): `collect/snapshot.ts` 가 장비 뒤에 멤버마다 symbol-equipment, hexamatrix 를 하루 1회 (2회 호출, 어제 확정값, 새벽 2시 뒤, 남은 호출 250 이상이고 방 몫 2회 이상일 때) 불러 `Member.snapshots` 에 정규화본으로 쌓음 (최근 35일 + 처음 받은 하나). 방 응답에는 안 실음. `/derived`, `/records` 가 계산 전에 그날 점에 `symbols`, `hexa` 로 붙여 육각형 심볼, 헥사 축, 시즌 첫날 카드, 심볼 소식, 칭호가 읽음. 모의 방은 `routes/demo.ts` 가 상세와 같은 식으로 만듦
- basic 계정 필드 (WP8a): 하루 점에 `acc` (최근 7일 접속), `lib` (해방 단계), `clv` (전직 차수), `guild`, `world` 를 남김. 추가 호출 0, 옛 저장본은 없음
- 계정 소식 (WP8a): `derive/account-news.ts` 가 그 필드로 해방 단계 증가 (감소는 무시), 길드 가입, 탈퇴 (빈 문자열), 이동, 월드 리프, 6차 전직 (5 -> 6), 생성 100일과 n주년 (방 첫 기록 뒤만) 을 만들고, 주간 계정 사건 (`derive/ranking.ts weeklyNews`: 월드 순위 100계단 상승과 진입, 어빌 레전드리, 업적 등급, 인기도 +10, 더 시드 최고층. 월드 리프한 주는 순위 비교 안 함) 과 함께 `bundle.ts` 가 `newsFeed` 의 `extra` 로 소식 피드에 섞음. 필드가 없는 점은 건너뛰고 앞의 값과 비교
- 주간 계정 수집 (WP8c): `collect/weekly.ts` 가 매일 수집이 모든 방을 끝낸 뒤 (`daily-run.ts` 의 한 줄) 멤버마다 주 1회 ranking/overall (월드), ranking/union, ranking/achievement, ranking/theseed, character/popularity, character/ability 6회 + 8c 나머지 (아래) 4회, 새 연무장 리플레이면 1회 더 (최대 11, `WEEKLY_CALLS_PER_MEMBER`). 우선순위 맨 뒤: 전역 남은 호출이 `store.weeklyReserve()` (위 「하루 예산 분배」) + 11 아래면 그날 멈춤, 방 몫은 안 씀. 주 = 목요일 시작, 멤버마다 주 안 요일 (금~수, 목요일은 어제 값이 지난 주라 안 씀) 을 id 해시로 고정 (몰림 방지), 그 요일이 지나도 못 받았으면 그 주 안에 다음 날 다시. 같은 주 두 번 안 부름, 일시 오류는 그 주 2번까지. 키 없는 서버는 안 돎. 문턱은 멤버 시작 전에만 보므로 429 재시도가 겹치면 조금 아래로 내려갈 수 있음. 순위 API date 는 그제 (`rd`), 캐릭터 API 는 어제 (`d`). 옛 기록은 `routes/account.ts` 가 rd = d 의 전날로 채움. 종료 신호 때는 지금 멤버를 마치고 (10초 안) 그 값까지 저장한 뒤 끝냄 (`server.ts`). 순위 밖 = null. `Member.weekly` 에 최근 8주 (방 응답에는 안 실음). 서버 로그 `[maple-room] 주간 계정 <날짜>: 멤버 N명, 넥슨 호출 M회`
- 계정 묶음 API (`routes/account.ts`): `GET /api/rooms/:code/account`, `/api/demo/account` = 심볼 숙제 격자 (`derive/homework.ts`, 마지막 스냅샷과 바로 전날 비교, 없으면 unknown), 주간 카드와 판 (`derive/ranking.ts weeklyView`, 이번 주 기록 여부), 장비 전당 (`derive/hall.ts`, WP6 `equipment` 의 card, news 만 읽음: 부위별 최고 별과 주인, 별 합, 22성, 레전드리, 큐브 흔적 = 최근 30일 잠재와 에디 사건 수). 보기 링크로 읽기, 숨긴 멤버 제외, 공개 id
- 8c 나머지 (2026-12-18, `derive/weekly-extra.ts`, 구역 `jobplay` 경쟁 탭 「직업」): 주간 계정 수집이 멤버마다 4회 더 부름 (넥슨 필드는 공식 문서 yaml `openapi.nexon.com/static/api/maplestory/{18,15,14,59}_ko_*.yaml` 로 확인, 실측 7회). 계정 묶음 응답 `extra = { jobRank, alts, fashion, practice }`
  - 직업 순위 (6): ranking/overall 에 world_name + class + ocid (그제). class 인자는 월드 순위 줄의 `class_name`, `sub_class_name` (탐험가 「마법사-비숍」, 단일 직업은 sub 가 빈 문자열이라 「아란-전체 전직」, 실측), 줄이 없으면 basic 직업 이름으로 문서 enum 표 (`RANKING_CLASSES`) 에서 찾음. 빈 배열 (순위 밖이거나 그날 집계 전) 은 null 로 저장하고 화면은 같은 월드, 같은 직업의 지난 값을 「지난 기록」 으로. 10, 50, 100위 안에 새로 들면 소식 줄
  - 본캐 부캐 (16): user/union-raider `union_block[].block_class, block_level` (어제) 을 블록 수, 레벨 합, 가장 높은 블록, 직업 목록으로 줄여 저장. 가장 높은 블록이 이 캐릭터보다 높으면 부캐 (같은 직업 한 레벨 차이는 날짜 어긋남으로 보고 자신). 부캐 성장 = 앞 주 대비 블록 합 증가 - 본인 레벨 증가, 5 이상이거나 새 직업 블록이면 「부캐 키우는 중」. 공격대 두 주가 없으면 일일 점의 유니온 레벨 7일 증가로 근사 (호출 0)
  - 패션왕 (8): character/cashitem-equipment `cash_item_equipment_base[].cash_item_name` (어제, 장착 중) 의 이름 집합. 매일 수집과 상세 치장 탭 (열 때만) 은 주간에 쓸 값이 없어 주간 1회 추가. 앞 주와 다른 주 수가 최근 8주 중 가장 많은 사람 (동점 모두). 주 단위라 같은 주 안 여러 번 갈아입은 것은 한 번
  - 연무장 (58, 수련장): battle-practice/replay-id (등록 안 한 캐릭터는 400 = 없음, 실측) 에서 기간 번호, 등록일이 가장 늦은 리플레이. 저장된 것과 id 가 다를 때만 result 1회 (`total_dps`, `total_play_time`, `skill_statistic[].damage_percent` 상위 셋). 리플레이 id 는 서버 전용 (계정 응답 전에 지움)
  - 모의 방: `fixtures/demo-8c.json` (멤버 id -> 주 -> 덧붙일 필드) 을 `attachDemoAccount` 가 같은 주 기록에 합침. 꾸준토끼 비숍 10위 안 진입, 주말전사 50위 안 진입과 패션왕, 잠수함 100위 안 진입과 부캐 키우는 중 (새 직업), 늦깎이 부캐 (본캐 아크 Lv.278), 뉴비샛별 빈 응답 주 (지난 기록), 연무장 셋
- 매일 자동 수집 (WP8a): `collect/daily-run.ts` 가 KST 02:10 뒤 하루 한 번 모든 방을 오늘 기록이 오래된 순으로 돌며 `store.runDaily`: 어제 확정값, 장비, 심볼과 헥사 (실시간 호출 없음, 어제 확정값을 먼저 받고 남는 방 몫에서 오늘 기록 몫 (멤버당 3회) 을 남김, 지난 날 채우기는 방을 열 때). 마지막 실행 날짜와 끝낸 방은 `data/maple-room-daily.json`, 재시작해도 같은 날 다시 안 돌고 종료로 멈춘 날은 남은 방만 이어서. 전역 예산이 다하면 그날 멈춤. 서버 로그 `[maple-room] 매일 수집 <날짜>: 방 N개, 넥슨 호출 M회`

화면 (`public/`, 빌드 없는 ES 모듈)

- `index.html` 셸. 방 머리 (방 이름, 갱신 시각, 링크 복사 아이콘, 추가, 갱신), 오늘 1등 머리 카드 자리 `#headline`, 붙는 탭 바 `#tabs`, 새 방 만들기
- `css/tokens.css` 디자인 토큰 (색, 글자, 간격, 모서리). `css/app.css` 공용 클래스
- `js/shell.js` 화면 뼈대. 머리 카드와 순위 (`data-group="home"`) 는 옆 기둥, 나머지 구역은 묶음 탭 (경쟁, 주간, 기록, 성장, 소식, 장비, 관리) 으로 한 번에 한 묶음만. 넓은 화면 (1080 이상) 은 왼쪽 머리 카드 + 순위 (붙어 따라옴), 오른쪽 탭 + 묶음. 폰은 머리 카드, 탭 바, 순위, 구역 순으로 쌓고 경쟁 말고 다른 탭에서 순위는 한 줄 띠. 탭을 고르면 그 자리에서 `render()` (숨은 동안 폭 0 이던 그래프를 실제 폭으로)
- `js/format.js` 숫자와 날짜 형식 한 곳 (`num` 쉼표 정수, `eok` 억 단위 축, `big` 전투력, `lv` 「Lv.266 79.23%」, `md` 「12/7」, `clock` KST 「12/17 21:00」, `tidy` 서버 문장의 `->` 를 `→` 로, 네 자리 넘는 맨 정수에 쉼표). 구역은 여기서만 가져다 씀. `src/screen-format.test.ts` 가 시험
- `js/main.js` 진입. 구역을 등록 순서대로 붙이고 머리 줄 버튼을 잇고 라우팅 시작
- `js/core.js` 상태, API 호출, 라우팅, 이스케이프, 구역 그리기 순서
- `js/chart.js` SVG 꺾은선 공용 (날짜 가로축, 눈금, 빈 값 끊기)
- `js/dates.js` 날짜 계산 공용 (기간 자르기, 구멍 평균). DOM 없음, `src/screen-dates.test.ts` 가 시험
- `js/sections/index.js` 구역 등록 목록 (한 줄에 하나, 화면 위에서 아래 순서)
- `js/sections/<구역>.js` 구역 하나 = `{ html, render(ctx) }`. 지금 weekboard (이번 주 판), headline, rank, detail, race, badges, score, boss, goal, vote, range, members, charts, rankmove, rival, hexagon, feed, table, weekday, equipment, recap, manage 와 계정 구역 homework, server, trophy, hall
- `js/account.js` 계정 묶음 (`/account`) 받기와 보관. 모양은 `css/sections/account.css` (`ac-` 접두)
- `js/play.js` 투표 묶음 (`/votes`) 과 결산 (`/recap`) 받기, 기기 투표 토큰. 모양은 `css/sections/play.css` (`pl-` 접두)
- `js/derived.js` 파생 묶음 (`/derived`) 받기와 보관, 파생 구역 공용 도구 (사람 표시, 고르기 칩). 모양은 `css/sections/derived.css` (`dv-` 접두)

## 디자인 규칙

다크가 기본, 폰 (375 폭) 우선. 값은 `css/tokens.css` 변수만 쓰고 색과 크기를 직접 적지 않는다.

- 토큰: 바탕 `--bg` < 카드 `--surface` < 띄운 칸 `--surface-2`, `--surface-3`. 글자 `--fg`, `--fg-2`, `--fg-3`. 강조는 단풍 주황 `--acc` 하나, 보조 `--sky`. 증감 `--up`, `--down`. 메달 `--gold`, `--silver`, `--bronze`. 글자 `--fs-xs`..`--fs-2xl`, 간격 `--sp-1`..`--sp-6` (4 단위), 모서리 `--radius-sm`, `--radius`, `--radius-lg`, `--pill`, 손가락 최소 높이 `--touch` (44px). 밝은 판은 `<html data-theme="light">`
- 카드: 구역은 `<section>` 하나. 클래스 없이도 카드 모양이고 탭 바 아래로 스크롤 여백이 잡힌다
- 섹션 머리: `<div class="sec-head"><h2>이름</h2><span class="badge">덧붙임</span></div>`. 덧붙임이 없으면 `<h2>` 만. 설명은 한 줄 `<p class="sec-note">`
- 묶음 탭 (2026-12-18 개편 3): 구역은 `data-group="경쟁"` 으로 묶음 하나를 고른다 (경쟁, 주간, 기록, 성장, 소식, 장비, 관리, 늘 보이는 `home`). 옛 이름 「분석」 은 「성장」 으로 옮김 (`shell.js` ALIAS). 기록 = 잔디, 고스트, 그때와 지금, 등반, 성향 클럽. 성장 = 그래프, 비교 표, 요일, 능력 비교, 상세. 없으면 `shell.js` 의 BY_TAB (data-tab 이름) 자리, 그래도 없으면 소식. 묶음 안 구역이 모두 숨으면 (`hide`) 탭도 빠짐. 멤버가 없으면 묶음 기둥째 숨김. `data-tab` 은 구역의 짧은 이름 (BY_TAB 열쇠)
- 칩: 사람은 `<span class="chip static"><i style="background:색"></i>이름</span>`, 켜고 끄는 칩은 `<button class="chip">` + `.off`. 작은 표지는 `.badge` (`.warn`, `.acc`)
- 묶음 버튼: `<div class="seg">` 안에 버튼, 고른 것 `.on` (`core.js buttonRow` 그대로 씀)
- 숫자: `.num` (tabular-nums). 표는 자동 적용
- 사람 얼굴: `face.js faceAvatar(m, face)` 하나 (`m.image` 가 `/img/char/<해시>` 면 그림을 4배로 키워 얼굴 쪽만, 아니면 직업 첫 글자 원. 그림 대리가 실패해 깨지면 직업 첫 글자로 바꿈). 표정의 오늘 1등 = 서버 메달판 오늘 1등. 색은 `colorOf(m)` 을 `--c` 로
- 오늘 1등은 한 기준: 총 경험치 증가 (`/derived` medals.today 1등 = 오늘의 MVP 칭호 = 표정 1등). 화면에서 레벨% 로 따로 고르지 않음
- 기록 첫날 규칙: 시즌 캐릭터의 가상 출발점 (Lv.1 0%) 에서 첫 실제 점까지의 증가는 세지 않음 (그날 증가 null, 이어 붙이는 보간도 없음). 그래서 첫날은 MVP, 메달, 이어달리기, 터줏대감, 잔디 연속이 없고 「내일부터」. 기간 창 (소식, 터줏대감) 은 기록 시작일 앞으로 넘어가지 않음
- 터줏대감 동률: 창 안 성장일, 시즌 전체 성장일, 창 안 증가 합 순. 성장일은 그 멤버 평소 증가의 바닥 (`steadyFloor`) 을 넘은 날만, 빈 날 채움은 제외. 둘 다 같으면 공동
- 빈 상태: `<div class="empty">` 에 이유와 언제 채워지는지 한 줄. 빈 축, 0, `-` 만 있는 칸을 두지 않음. 기록 하루뿐이면 「내일부터」
- 오늘 1등 머리 카드: `#headline` (`.hero`). 묶음이 오면 `headline.js` 가 맡아 오늘 1등의 캐릭터 그림 (없으면 직업 첫 글자) 을 크게, 이름, 오늘 증가, 「방 소식」 한 줄, 시즌 날 `D+N` (방 설정에 끝날이 있으면 「남은 N일」, 지나면 「시즌 끝」), 공유 버튼 (`maple-open` 으로 공유 구역). 첫날은 최고 레벨을 「기록 첫날」 로, 모두 쉰 날은 1위를. 오기 전에는 `rank.js` 기본 카드. 다른 구역이 맡으려면 `$('headline').dataset.owner = '<구역>'`
- 첫 화면 (375x812) 에 머리 카드, 탭 바 (y 약 210), 순위 6줄이 같이 들어가야 한다. 머리 카드 높이를 늘리는 변경은 이 수치를 다시 잰다
- 다른 묶음의 구역 열기: `dispatchEvent(new CustomEvent('maple-open', { detail: '<section id>' }))`. 접힌 쓰기 놀이 (`data-fold="play"`: 투표, 응원과 예측, 내 목표, 내기) 는 이번 주 판 목록으로 펼침
- 손가락 목표 44px: 탭, 칩, `.seg` 버튼, `button.small`, 아이콘 버튼 (`button.icon` + `aria-label` + `title`). 예외는 잔디 칸 (약 25px, 24px 최소는 넘김)
- 숫자 형식: 구역에서 직접 `toLocaleString`, `toFixed` 로 레벨%나 날짜를 만들지 않고 `format.js` 를 씀. 서버 문장은 `tidy` 를 거쳐 보임. 표는 좁은 화면 (600 아래) 에서 넓은 칸 (`.w`) 을 빼고 「열 모두」 로 켬
- 순위 줄 (56px): 메달, 얼굴, 이름 + 오늘 칭호 칩 하나 (`.tchip`, 나머지는 +수), 레벨, 오른쪽 총 경험치 (`/derived` exp, formatExp) 와 「오늘 +증가」. 등급 칩과 막대는 빼서 점수 구역에만. 줄을 누르면 캐릭터 상세. 폰의 다른 탭에서는 `.rank-strip` 띠. 성장 비교 표도 기간 총 경험치 순
- 모의 방 변형: `#demo-day1` (실제 방 첫날), `#demo-day2` (둘째 날), `#demo-empty` (멤버 없음, 순위 자리에 「닉네임 추가」). 서버 `routes/demo.ts demoSource`
- 그래프: `chart.js drawLines` 는 범례 없이 선 끝에 이름 (넓으면 마지막 값까지). 날짜가 하루뿐이면 출발선과 `startNote`
- 메이플 느낌은 색과 메달, 칩으로만. 게임 로고, 게임 그림, 남의 아이콘은 쓰지 않음 (공개 저장소)
- 글꼴: Pretendard Variable (공식 릴리스 v1.3.9, OFL, `public/fonts/Pretendard-LICENSE.txt`) 을 서버가 `font/woff2` 1년 캐시로 서빙. `tokens.css` 의 `@font-face` 가 기기 글꼴 먼저, 없으면 이 파일. 변수 글꼴은 한국어 부분 집합이 릴리스에 없어 전체본 (2MB, 한 번 받으면 캐시)

- 코드 식별자는 영문. 게임 값 (등급, 직업, 지역, 탭 이름) 을 열쇠로 쓰는 객체는 `{ '레어': 1 }` 처럼 따옴표로 적는다. 맨 이름 `{ 레어: 1 }` 은 verify 의 식별자 래칫 (`scripts/audit-identifier-lang.mjs`) 에 걸려 main 이 빨개진다 (2026-12-18)

## 새로 붙이는 법

- 새 화면 구역: `public/js/sections/<이름>.js` 파일 하나 + `sections/index.js` 에 한 줄. 구역 전용 스타일은 `public/css/sections/<이름>.css` + `index.html` 에 link 한 줄. 구역끼리 직접 부르지 않고 `core.js` 의 상태와 도구만 씀
- 새 계산: `src/derive/<이름>.ts` + 같은 자리 `<이름>.test.ts`. 순수 함수만 (넥슨, 파일, 시계 접근 금지, 시각은 인자로). `npm test` 가 `src/**/*.test.ts` 를 다 돈다
- 새 넥슨 수집 (장비, 심볼, 헥사 스냅샷): `src/collect/<이름>.ts`. 호출은 `collect/nexon.ts` 클라이언트를 거쳐 하루 예산을 같이 씀
- 새 API: `src/routes/<이름>.ts` (`Route` 하나 export) + `app.ts` 목록에 한 줄

## 병렬 작업 규칙

여러 작업이 동시에 붙어도 충돌이 줄 단위 (등록 목록 한 줄) 로만 나게 파일을 나눈다. 자기 묶음 파일만 고치고, 공용 파일 (`core.js`, `chart.js`, `app.css`, `store.ts`, `collect/nexon.ts`, `http.ts`) 을 바꿔야 하면 한 커밋에 그 변경만 먼저 올리고 알린다.

| 묶음 | 새로 만드는 파일 | 한 줄 추가 |
| --- | --- | --- |
| WP2 경험치표 총 경험치 | `src/derive/exp.ts`, `derive/exp-table.json`, `derive/common.ts` (+ 시험). 표시 (`sections/rank.js`, `sections/table.js`) 는 WP10 몫: `/derived` 응답의 `exp` 를 쓰면 된다 | 없음 |
| WP3 캐릭터 상세 탭 | `public/js/sections/detail.js`, `css/sections/detail.css`, `src/routes/detail.ts`, `src/collect/detail.ts` | `sections/index.js`, `app.ts`, `index.html` link |
| WP4 칭호, 메달, 순위 변동, 라이벌, 오늘의 한 줄 | `src/derive/titles.ts`, `derive/room.ts`, `derive/news.ts` (+ 시험), `src/routes/derived.ts`, `public/js/sections/headline.js`, `badges.js`, `rankmove.js`, `rival.js`, `feed.js` | `sections/index.js`, `app.ts` |
| WP5 육각형, 시즌 레이스, 우리만의 점수 | `src/derive/hexagon.ts`, `derive/score.ts`, `derive/symbols.ts` (+ 시험), `public/js/sections/hexagon.js`, `race.js`, `score.js` | `sections/index.js` |
| WP6 장비 소식 | `src/collect/equipment.ts`, `src/derive/equipment-news.ts` (+ 시험), `public/js/sections/equipment.js` | `sections/index.js` |
| WP7 심볼, 헥사 소식, 피드, 투표, 공동 목표, 결산 | `src/collect/symbol.ts`, `collect/hexa.ts`, `src/derive/feed.ts`, `derive/recap.ts` (+ 시험), `src/routes/votes.ts`, `public/js/sections/feed.js`, `sections/vote.js`, `sections/goal.js`, `sections/recap.js` | `sections/index.js`, `app.ts` |
| WP8b 개인 기록 (터줏대감, 휴식권, 단짝, 핸디캡, 등반, 잔디, 고스트, 시즌 첫날) | `src/derive/streaks.ts`, `derive/handicap.ts`, `derive/then-now.ts` (+ 시험), `src/routes/records.ts` (`/records`), `public/js/records.js`, `public/js/sections/climb.js`, `grass.js`, `ghost.js`, `then-now.js`, `css/sections/records.css`. 네 구역은 탭 "기록" 하나 (climb 만 data-tab, 나머지 data-notab) | `sections/index.js`, `app.ts`, `index.html` link |
| WP8d 방 안 쓰기 놀이 (짝, 응원, 예측, 개인 목표, 내기, 희귀도) | `src/social.ts`, `src/derive/social.ts`, `src/routes/social.ts` (+ 시험), `fixtures/demo-social.json`, `public/js/social.js`, `public/js/sections/pairs.js`, `cheer.js`, `mygoal.js`, `bets.js`, `rarity.js`, `css/sections/social.css` | `sections/index.js`, `app.ts`, `server.ts` (저장소와 정리), `index.html` link |
| WP8e 공유, 표정, 트랙, 클럽 | `src/derive/clubs.ts`, `src/og-png.ts`, `src/routes/share.ts` (+ 시험), `public/js/face.js` (+ `src/screen-face.test.ts`), `public/js/sections/track.js` (트랙과 다시보기 한 구역), `clubs.js` (결산 탭에 묶임), `sharecard.js`, `css/sections/share.css` | `sections/index.js`, `app.ts`, `index.html` link |
| WP8a 남은 몫 + WP8c 계정 소식, 심볼 숙제, 주간 계정, 장비 전당 | `src/derive/account-news.ts`, `derive/homework.ts`, `derive/ranking.ts`, `derive/hall.ts`, `src/collect/weekly.ts`, `src/routes/account.ts` (+ 시험), `fixtures/demo-account.json`, `public/js/account.js`, `public/js/sections/homework.js` (성장), `server.js`, `trophy.js` (경쟁), `hall.js` (장비), `css/sections/account.css` (`ac-` 접두) | `collect/nexon.ts` `Point.world`, `store.ts` `Member.weekly?` 와 `nexon`, `persist()`, `daily-run.ts` 주간 호출 한 줄, `news.ts` `extra`, `bundle.ts` 계정 소식 한 줄, `routes/derived.ts` 모의 붙이기 한 줄, `sections/index.js`, `app.ts`, `index.html` link |
| 8c 나머지 (직업 순위, 본캐 부캐, 패션왕, 연무장) | `src/derive/weekly-extra.ts` (+ 시험), `fixtures/demo-8c.json`, `public/js/sections/jobplay.js`, `css/sections/jobplay.css` (`jp-` 접두, 목록은 `ac-` 공용) | `collect/weekly.ts` 호출과 모의 합치기, `derive/ranking.ts` `WeeklyEntry` 선택 필드, `routes/account.ts` `extra` 한 줄, `sections/index.js`, `index.html` link |
| 방 설정 (시즌, 페이서, 배경, 결투 짝) | `src/room-settings.ts`, `src/routes/settings.ts` (+ 시험), `src/collect/pacer.ts`, `public/js/sections/settings.js`, `css/sections/settings.css` | `store.ts` `Room.settings` 와 설정 메서드, `daily-run.ts` 페이서 호출 한 줄, 시즌을 쓰는 경로의 인자 (`derived`, `contests`, `records`, `recap`, `share`, `social`, `votes`), `derive/duel.ts`, `backdrops.ts`, `recap.ts`, `bundle.ts` 선택 인자, `sections/headline.js` 배지, `sections/index.js`, `app.ts`, `index.html` link |
| 2차 묶음 2 기록 해설 (B7, B8, B11, B12, B16, B17, B18, B19, B23, B27) | `src/derive/title-tiers.ts`, `score-parts.ts`, `chemistry.ts`, `best-runs.ts`, `day-note.ts`, `ladder.ts`, `rings.ts`, `markers.ts`, `power-rank.ts`, `day-boundary.ts` (+ 시험), `src/routes/insights.ts` (+ 시험), `fixtures/demo-power-sample.json`, `fixtures/demo-duel-pin.json`, `public/js/insights.js`, `public/js/sections/tiers.js`, `scoreparts.js`, `chemistry.js`, `bestruns.js`, `daynote.js`, `ladder.js`, `rings.js`, `markers.js`, `powerrank.js`, `boundary.js`, `css/sections/insights.css` | `sections/index.js`, `app.ts`, `index.html` link, `routes/contests.ts` (`pinned`), `sections/duel.js` (표지) |
| 2차 묶음 1 경쟁 놀이 (결투, 토너먼트, 리그, 배경, 페이서, 썬데이, 환산, 운세) | `src/derive/duel.ts`, `tournament.ts`, `league.ts`, `backdrops.ts`, `pacer.ts`, `sunday.ts`, `exp-convert.ts`, `fortune.ts` (+ 시험, `contest-test-helpers.ts`), `src/routes/contests.ts` (+ 시험), `fixtures/demo-pacer.json`, `public/js/contests.js`, `public/js/sections/duel.js`, `tournament.js`, `league.js`, `backdrop.js`, `pacer.js`, `sunday.js`, `convert.js`, `fortune.js`, `css/sections/contests.css` | `sections/index.js`, `app.ts`, `index.html` link, `sections/rank.js` (줄 클래스 한 줄과 import) |
| 2차 쓰기 놀이 (찌르기 B1, 소식 댓글 B25) | `src/derive/poke.ts`, `derive/comments.ts` (+ `poke.test.ts`), `src/routes/writeplay.test.ts`, `src/screen-comments.test.ts`, `public/js/comments.js`, `public/js/sections/poke.js`, `css/sections/writeplay.css` (`wp-` 접두) | `social.ts`, `routes/social.ts`, `fixtures/demo-social.json`, `sections/index.js`, `index.html` link, `sections/feed.js` 훅 한 줄, `sections/weekboard.js` 찌르기 한 줄과 아이콘 |

저장 형식 (`store.ts` 의 `Room`, `Member`) 에 필드를 더하는 묶음은 선택 필드 (`?`) 로만 더해 옛 저장본을 그대로 읽게 한다.

## 파생 묶음 쓰는 법 (화면)

- `rank.js` 와 `table.js` 는 `derived.exp[멤버 id]` 를 쓰면 된다: `totalExp` (10진 문자열), `formatExp` (「1.23조」), `todayGainText`, `paceText` (7일 평균), `rank` (총 경험치 순위). 첫 화면 순위 기준 (총 경험치) 과 같은 순서
- 화면은 `public/js/derived.js` 의 `derived()` 로 받는다. 방이 바뀌거나 갱신 시각이 바뀌면 다시 받고, 받은 뒤 `render()` 를 한 번 부름
- 오늘의 한 줄 (`#headline`) 은 묶음이 오면 `headline.js` 가 맡는다 (`data-owner`). 오기 전에는 `rank.js` 기본 문장
- 장비 소식 (WP6) 은 `deriveBundle(room, { equip })` 의 `equip` 으로 넣으면 `feed.js` 소식에 같이 섞인다
- 판정 기록 (추천안으로 진행, 2026-12-18): 꾸준왕 동점은 모두 받음. 비교 문장은 「레벨 n 차이, 총 경험치 x배, 한 레벨 무게 y배」

## 한계

- 서버 쪽 정기 수집 없음. 아무도 방을 안 열면 기록이 안 쌓이고, 다음 갱신 때 최대 30일까지 거슬러 채움
- 넥슨 호출은 키당 하루 약 1000회. 캐릭터 하나 처음 넣을 때 최대 약 94회라 방 몫 38회로는 며칠에 나눠 채움
- 로그인 없음. 편집 키를 잃으면 되찾는 길 없음
- 경험치 절대량은 `derive/exp-table.json` 이 아는 레벨 (1~350) 까지만. 넥슨이 필요 경험치를 바꾸면 표 갱신 필요
- 같은 방 작업 중 (과거 채우기, 갱신) 의 추가와 갱신은 busy 로 거절
- 저장은 JSON 파일 하나. 프로세스 하나 전제 (여러 프로세스가 같은 폴더를 쓰면 덮어씀)
- 실패 추가 상한 없음 (사용자 2026-12-18 결정). 편집 키 방 몇 개가 서로 다른 없는 닉네임으로 전역 추가 몫을 다 쓰는 보안 리뷰 3 R5 재현은 남음 (방마다 하루 48회, 전역 20% 상한만)
