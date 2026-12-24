# maple-room

KarmoGG (폴더와 서비스 이름은 maple-room). 친구들 캐릭터 닉네임을 한 방에 묶고 레벨+경험치, 일일 성장, 전투력, 유니온을 날짜별 그래프로 비교한다.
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
| `NEXON_API_KEY` | 없음 | 넥슨 오픈 API 키. 없으면 조회만, 추가와 갱신은 503. 운영은 Dash 환경 변수 칸의 값이 먼저, 없으면 배포가 넣은 값 (아래 배포 절의 키) |
| `MAPLE_ROOM_DATA` | `./data` | 저장 폴더 (git 제외). `maple-room-state.json` 방, `nexon-budget.json` 그날 넥슨 호출 수, `maple-room-votes.json` 친구 투표, `maple-room-social.json` 응원, 예측, 개인 목표, 내기, 희귀도 표본, `archive/` 정리된 방 보관 (30일 뒤 완전 삭제), `history/<방>/<달>.json` 지난 판과 스팀 날짜 기록 (줄이지 않음, 정리된 방과 방에서 뺀 친구의 것은 30일 뒤 삭제), `access/` 접근 로그 (30일), `img-cache/` 넥슨 그림 대리 캐시 (7일, 64MB) |
| `MAPLE_ROOM_IP_SECRET` | 없음 | IP 가명 열쇠의 비밀 (32자 이상, 배포 값은 64자 16진). 없거나 짧으면 프로세스 메모리 무작위 값과 경고 한 줄 (멈추지 않음, 재시작하면 IP 별 상한이 비워짐) |
| `NODE_ENV` | 없음 | `production` 이면 라이엇 ID 추가와 롤토체스 방 만들기를 소유자만으로 잠금 (`src/owner-secret.ts`). 소유자 값은 서버가 첫 실행 때 만들어 저장 폴더 `owner-secret.txt` 에 둠. 사람이 정하는 값이 아님 |
| `AUTH_KEY_KARMOGG` | 없음 | 계정 서버 내부 API 열쇠 (32자 이상, 계정 서버와 같은 값). 없으면 로그인만 닫힘. 로그인 절 |
| `MAPLE_ROOM_AUTH_URL` | `http://127.0.0.1:4641` | 계정 서버 내부 API (같은 기계의 `apps/auth`) |
| `MAPLE_ROOM_TFT_OPEN` | 없음 | `true` 면 롤토체스 방 만들기와 라이엇 ID 추가를 모두에게 엶 (남용 방지 절) |
| `MAPLE_ROOM_CREATES_PER_DAY` | `5` | 서비스 전체 하루 방 생성 상한 |
| `MAPLE_ROOM_MAX_ROOMS` | `20` | 방 수 상한. 방별 몫 = 나머지 예산 / 이 값이라 예산과 같이 올림. 운영은 서비스 단계 키 뒤 100 (사용자 2026-12-21, 예산 20,000, 하루 생성 10) |
| `MAPLE_ROOM_DAILY_BUDGET` | `900` | 하루 넥슨 호출 예산. 상세 탭 몫 = 예산의 10%, 멤버 추가 몫 = 예산의 10% (최소 48), 방별 몫 = (예산 - 상세 몫 - 추가 몫) / 방 상한 20 (900 이면 상세 90, 추가 90, 방 36). 서비스 단계 키로 바꾸면 이것만 올림 |
| `RIOT_API_KEY`, `RIOT_DAILY_CAP`, `TFT_FIXTURES` | 없음, `10000`, 없음 | TFT 방. 자세히는 아래 게임 이음새 절의 TFT |
| `RIOT_LOL_API_KEY` | 없음 | 롤. 롤 앱의 키 (롤토체스 키와 다름, 식별값도 앱마다 다름) |
| `STEAM_API_KEY` | 없음 | 스팀 Web API 키 |
| `LOSTARK_API_KEY` | 없음 | 로스트아크 Open API 키 (JWT 한 줄, `bearer` 없이) |
| `PORT` | `4630` | 4620 은 런처 컴패니언 서버 몫 |
| `HOST` | `127.0.0.1` | 외부 공개는 터널이나 리버스 프록시 뒤에서. 루프백일 때만 `CF-Connecting-IP` 를 믿음 |

운영

- `GET /healthz` 200 `{"ok":true,"version":"<package.json version>","build":"<화면 빌드 id 12자>"}`. 넥슨 호출 없음, noindex 머리글. build 가 바뀌었으면 새 화면이 배포된 것
- 화면 파일 캐시: 셸 (`/`) 은 `no-store` 이고 js, css 참조를 `/v/<빌드 id>/js/...`, `/v/<빌드 id>/css/...` 로 바꿔 내보냄. 그 경로는 1년 `immutable` (앞단 Cloudflare 가 js, css 를 4시간 붙잡아도 주소가 바뀌어 상관없음). 빌드 id = `public/js`, `public/css` 내용 해시 (`routes/static.ts assetBuild`). 확인: `curl -sI https://karmogg.mascari4615.com/` 가 no-store, 셸 안 js 하나가 immutable
- SIGTERM, SIGINT 때 새 요청과 새 작업을 끊고 진행 중 작업을 10초까지 기다려 저장한 뒤 종료 (nssm 재시작 대비)

## 배포 (MOIS2, https://karmogg.mascari4615.com)

- 주소 (`src/origin.ts`): 옛 주소 maple.mascari4615.com 의 화면 (`/`, `/legal`, `/s/...`) 은 새 주소로 302. # 뒤 방 코드와 편집 키는 브라우저가 그대로 들고 감. `/api`, 화면 파일, `/healthz` 는 옛 주소에서도 그대로라 열려 있던 화면이 안 끊김
- 저장분 옮기기 (`js/moved.js`): 내 방 목록, 투표 표지, 방별 기간은 주소마다 따로 저장됨. 새 주소를 처음 열 때 옛 주소의 `/moved` 를 숨은 틀로 열어 한 번 합침. 새 주소만 품을 수 있고, 편집 키는 주소나 서버로 안 나감. 옛 주소가 답하지 않으면 다음 방문에 다시
- 새 주소가 `/healthz` 200 을 안 주면 배포가 시작 전에 멈춤
- 서비스: nssm `karmo-maple-room` (LocalSystem, 자동 시작) 가 `node src/server.ts` 를 `127.0.0.1:4630` 에. 터널 서비스 `karmo-maple-tunnel` (전용 터널, 설정 `C:\ProgramData\karmo-maple\cloudflared.yml`) 이 하위 도메인을 이 포트로
- 자리: 코드 `C:\ProgramData\karmo-maple\repo` (전용 sparse checkout), 데이터 `C:\ProgramData\karmo-maple\data` (`MAPLE_ROOM_DATA`, 코드 밖이라 배포가 안 지움), 로그 `C:\ProgramData\karmo-maple\logs`
- 처음 한 번: MOIS2 관리자 PowerShell 에서 `deploy/install-mois2.ps1`. 폴더, 서비스 등록, 레지스트리 키와 폴더 잠금까지. 서비스는 켜지 않음
- 배포: `apps/maple-room/**` 이 main 에 오르면 `.github/workflows/deploy-maple-room.yml` 이 시험 (ubuntu) 뒤 MOIS2 러너에서 checkout, `npm ci --omit=dev`, 환경변수 다시 쓰기, 재시작, `/healthz` 확인. 손으로는 `gh workflow run deploy-maple-room.yml -R Mascari4615/KarmoLab`
- 스위치: 저장소 변수 `MAPLE_ROOM_DEPLOY_ENABLED` 가 `true` 일 때만 MOIS2 에 올림. 선택 변수 `MAPLE_ROOM_CREATES_PER_DAY`, `MAPLE_ROOM_DAILY_BUDGET`, `MAPLE_ROOM_MAX_ROOMS`
- 비밀: 저장소 secret `MAPLE_ROOM_IP_SECRET` (IP 가명, 비면 배포 경고). `NEXON_API_KEY` 는 Dash 로 옮기는 동안만 남은 예비. 배포가 서비스 레지스트리 `AppEnvironmentExtra` 에 쓰고 값은 출력하지 않음
- 키 (`src/api-keys.ts`): `NEXON_API_KEY`, `RIOT_API_KEY`, `RIOT_LOL_API_KEY`, `STEAM_API_KEY`, `LOSTARK_API_KEY` 는 Dash 머신 방, Mois2, 환경 변수 칸에서 넣고 바꾸고 지움. 서버가 기계 범위 환경 변수를 15초마다 다시 읽어 재시작 없이 바꿈
  - 서비스 로그에 `NEXON_API_KEY: Dash 값`, `배포 값`, `키 없음` 중 하나만 남음 (값은 안 남김). 못 읽은 때는 쓰던 키를 유지
  - Riot 은 Dash 값만 씀. 넥슨만 Dash 값이 없거나 넥슨이 그 값을 거절하면 (`OPENAPI00005`) 배포 값으로 돌아감. 옮기기가 끝나면 `DEPLOY_FALLBACK`, 워크플로의 `NEXON_API_KEY`, `src/api-keys.test.ts` 의 넥슨 배포 값 시험 둘을 같이 지움
  - 기계 범위 환경 변수라 그 PC 의 다른 프로그램도 평문으로 읽을 수 있음
- 되돌리기: 새 판이 30초 안에 `/healthz` 200 을 못 내면 직전 커밋으로 자동 되돌림. 손으로는 main 에서 revert 커밋 push. 서비스를 내리려면 MOIS2 에서 `nssm stop karmo-maple-room` 과 변수 `MAPLE_ROOM_DEPLOY_ENABLED` 를 `false` 로
- 메이플 첫 화면 배경: 데이터 폴더의 `scene\maple.webp` 를 손으로 한 번 넣음 (남의 게임 그림이라 저장소에 없음). 없으면 하늘과 땅 색으로 그림
- 게임 아이콘: 같은 폴더의 `icon-maple.webp`, `icon-tft.webp`, `icon-lol.webp`, `icon-steam.webp`, `icon-loa.webp` (각 공식 사이트의 아이콘을 손으로 넣음, 저장소에 없음). 없으면 선 아이콘

## 방 정책 (사용자 결정 2026-12-18)

- 링크 둘: 보기 `/#<방코드>` (조회만), 편집 `/#<방코드>/<편집키>` (닉네임 추가, 멤버 빼기, 갱신). 편집 키는 방 만들 때 한 번만 받고 서버에는 해시만 저장
- 로그인 편집 (`src/editors.ts`, `Room.editors`): 로그인한 채 편집 링크로 열거나 방을 만들면 그 계정이 방에 연결되고, 그 뒤로는 키 없는 주소에서도 편집. 라우트는 `mayEdit` 하나로 판정. 쿠키로 하는 쓰기는 같은 출처만. 첫 화면 「내 방」 = 이 브라우저 저장분 + `GET /api/my-rooms`. 머리의 연필 = 방 편집 창 (`js/editroom.js`)
- 이게 나 (`src/me.ts`, `Room.me`): 로그인하면 보기 링크로도 방 편집 창에서 자기 캐릭터와 계정을 고름. 고른 본인 화면에만 「나」. 묶은 사람과 같은 라이엇 계정은 하나만 골라도 같이. 본인 확인 (`claims.ts`) 한 계정은 자동이고 남은 못 고름. 증명은 아님
- 이 기기의 나 (`js/remember.js`): 로그인 없이 순위에서 고른 친구를 「나로 두기」. 방과 게임마다 localStorage 에만. 로그인으로 정한 나가 먼저. 같은 파일이 주소별 스크롤과 게임별 고른 친구도 탭 안에서 기억
- 소식 (`src/derive/news.ts`, `src/crew.ts`): 승급은 끝난 날만, 다음 날 06시부터. 장비 소식 id 는 캐릭터와 날짜로만 정해 묶어도 반응이 남음. 주간 상은 진짜 1등이 상 둘을 채웠으면 그 상을 생략
- 멤버 빼기 = 숨김. 기록은 남고 편집 링크의 멤버 관리에서 되돌리기. 같은 닉네임을 다시 넣어도 복귀
- 검색 제외: `noindex` 메타와 `X-Robots-Tag`, `robots.txt` 전체 차단, 방 목록 API 없음
- 첫 화면 순위 = 시즌 누적 경험치 순서 (레벨, 경험치% 순. 누적 경험치는 이 순서에 대해 단조 증가)
- 갱신: 방을 열 때 마지막 갱신 (또는 멤버 추가) 뒤 자동 갱신 간격 (6시간, 방 몫이 모자라면 최대 24시간) 이 지났으면 자동 갱신 (보기 링크도). 수동 버튼은 편집 링크, 60초 간격
- 상한: 방 20개, 방당 보이는 멤버 12명 (숨김 포함 저장 24명), 넥슨 호출 하루 900회

남용 방지 (보안 리뷰 2026-12-18)

- 신원: 멤버마다 ocid 전체를 저장 (화면과 API 응답에는 안 나감). 갱신은 ocid 로만, 닉네임은 넥슨 basic 응답을 따라감. ocid 가 없는 옛 저장본은 이름으로 찾되 돌아온 ocid 앞 12자가 멤버 id 와 다르면 갱신을 건너뛰고 「닉네임 확인 필요」 표시
- 방 생성: IP 당 하루 2개 (IPv6 는 /64 접두, IPv4-mapped 는 IPv4 로 정규화한 뒤 날마다 바뀌는 HMAC 가명으로만 저장). 서비스 전체 하루 5개 (`MAPLE_ROOM_CREATES_PER_DAY`). 운영도 누구나 만듦 (사용자 2026-12-21, 나중에 정식 서비스). 방 자리 5개 (`OWNER_ROOMS`) 와 하루 1개 (`OWNER_CREATES_PER_DAY`) 는 소유자 몫으로 남김: 남이 만들 수 있는 것은 방 15개, 하루 4개. 첫 화면에서 게임을 고르고 만듦. 롤토체스 (`game: tft`) 는 스위치 `MAPLE_ROOM_TFT_OPEN` 이 켜질 때까지 소유자만 (403 `owner_only`). `GET /api/rooms` = `{create:'open', soon:[아직 안 연 게임]}`
- 라이엇 ID 추가: 운영은 소유자만 (사용자 2026-12-20 "본인만 추가하게 막기"). 편집 링크로 넣으면 403 `owner_only`. 예외는 로그인 (아래 로그인 절). 소유자는 화면에서 로그인하거나 Dash 의 `KarmoGG` 칸에 방 링크와 ID 를 넣음 (`X-Owner-Secret`). 이미 있는 멤버, 숨기기와 되돌리기, 메이플 닉네임 추가는 그대로. 시험 `src/owner-adds.test.ts`
- 롤토체스 여는 스위치: `MAPLE_ROOM_TFT_OPEN` 이 정확히 `true` 일 때만 방 만들기와 라이엇 ID 추가를 모두에게 엶. Riot 개인용 키는 공개 이용이 금지라 운영용 (Production) 키 승인 전에는 안 켬. 켜기 = 저장소 변수를 넣고 배포 워크플로를 손으로 한 번 (코드 변경 없음)
- Riot 키를 다른 앱의 것으로 바꾸면 옛 식별값 (puuid) 이 400. 갱신 때 라이엇 ID 로 새 식별값을 받고, 저장한 최근 판에 그 사람이 있을 때만 기록을 이어 씀 (멤버마다 최대 3회 더 부름). 딴 사람이거나 견줄 판이 없으면 안 잇고 `warning: identity`, 친구를 지금 이름으로 다시 넣으면 이어짐. 시험 `src/games/tft-relink.test.ts`
- 정리 (방을 만들 때와 한 시간마다, 기록 있는 방은 지우기 전 `data/archive/<코드>-<날짜>.json`, 이 파일은 30일 뒤 완전 삭제 (`ARCHIVE_KEEP_DAYS`, 고객센터 KarmoGG 부록과 같은 값)). 방이 20개로 가득 차면 생성은 `rooms_full`, 생성 요청이 남의 방을 회수하는 경로는 없음

  | 규칙 | 기준 | 열람으로 연장 | 편집으로 연장 |
  | --- | --- | --- | --- |
  | 빈 방 | 멤버 0명, 생성 뒤 24시간 | 안 됨 | 안 됨 |
  | 오래 안 열림 | 열람 30일 없음 | 됨 | 안 됨 |
  | 멈춘 방 | 방 활동 14일 없음 AND 열람 14일 없음 | 됨 | 됨 |
  | 기록 정지 | 넥슨 기록 변화 60일 없음 | 안 됨 | 안 됨 |
  | 한 사람 방 수 | 상한 없음 (사용자 2026-12-18 결정, 옛 `creator_limit` 3개 뺌). 서버 20개와 IP 하루 2개, 전체 하루 5개만 | - | - |

  넥슨 기록 변화 (`lastChangedAt`) = 갱신 때 오늘 쪽 새 점의 레벨이나 경험치 (로스트아크는 전투력도) 가 앞 점과 다를 때, 롤과 롤토체스는 새 판이 들어왔을 때 (지난 날 채우기와 값이 그대로인 매일 수집은 안 셈, 옛 저장본은 읽을 때 마지막 갱신 시각). 방 활동 = max(넥슨 기록 변화, 편집 `editedAt`, 생성, 마지막 멤버 추가). 편집은 검증을 통과해 상태가 실제로 바뀐 것만 (같은 값 재저장, 404, 속도 제한, 키 틀림은 아님)
- 방 생성 `POST /api/rooms` 는 Content-Type `application/json` 만 (다른 사이트 form POST 차단). 다른 쓰기도 본문이 있으면 JSON 만 (415)
- 멤버 추가는 오늘 기록 (ocid 1 + 실시간 3) 만 즉시, 방 몫과 따로 추가 전용 몫으로 막음: 방마다 하루 48회 (12명분), 서비스 전체 하루 예산의 10% (900 이면 90, 예산 분배 안에 떼어 둔 몫, 아래 「하루 예산 분배」). 없는 닉네임도 1회 차감, 넘으면 429 add_quota. 같은 방 같은 닉네임 「없음」 은 1시간 기억 (넥슨 0회). 전역 추가 수는 저장본에 남아 재시작해도 이어짐. 「없음」 으로 끝난 추가만 따로 세는 상한은 없음 (한계 절). 이미 있는 닉네임은 넥슨 호출 전에 duplicate. 과거 채우기는 방 몫에서 멤버 사이를 돌아가며 하루씩
- 갱신 순서: 오늘 기록을 받은 지 오래된 멤버부터 전원 오늘 기록 먼저, 확정값과 과거 채우기는 남은 몫으로 라운드 로빈, 장비는 그 뒤
- 방마다 하루 넥슨 몫 = (하루 예산 - 상세 몫 - 멤버 추가 몫) / 방 상한 (720 / 20 = 36회). 방 몫 합 + 상세 몫 + 추가 몫이 예산을 안 넘음 (점검 6차 하1). 12명 방의 오늘 기록 한 회차 (36회) 가 들어감. 단 매일 새벽 수집이 어제 확정값을 먼저 받으므로 7명 넘는 방은 개발 키 예산에서 낮 실시간이 그만큼 줄어듦 (아래 「하루 예산 분배」). 과거 채우기도 몫에서 차감. 넘으면 남은 날짜는 다음 날 갱신이 이어서 받고 화면에 안내. 방이 적은 날은 보장 몫 36 에 풀 (36 x 20 = 720) 의 남는 여유를 더 씀 (정리된 방이 그날 쓴 양과 멤버 추가 호출은 풀 계산에서 따로 처리, 같은 절) (아래 「방 몫 풀」). 몫이 0 이면 수동 갱신은 429 quota
- 하루 호출 수는 KST 날짜별로 파일에 남아 재시작해도 이어짐

## 로그인 (Karmo 계정 1단계)

계정 정본은 계정 서버 (`auth.mascari4615.com`, `apps/auth`), 여기는 빌려 씀. 로그인이 없어도 보기, 방 만들기 (메이플), 편집은 그대로.

1. 「디스코드 로그인」 -> `GET https://auth.mascari4615.com/auth/discord?return=<karmogg 주소>`. # 뒤 (방 코드, 편집 키) 는 보내지 않고 탭의 sessionStorage 에 두었다가 되돌림
2. 돌아오면 (`kl_login=ok`) 화면이 `POST /auth/ticket {aud:"karmogg"}` 로 표를 받음 (계정 서버 쿠키 + 허용 출처. 60초, 한 번)
3. 화면이 `POST /api/session {ticket}` -> 서버가 `POST http://127.0.0.1:4641/internal/ticket/verify` (Bearer `AUTH_KEY_KARMOGG`) 로 확인 -> `__Host-kgg_session` 쿠키 (HttpOnly, Secure, SameSite=Lax, 7일, 무작위 값)
4. 서버는 세션 (쿠키 해시, accountId, sessionId) 과 변경 목록을 읽은 자리를 데이터 폴더 `maple-room-sessions.json` 에 두고, 10초마다 `/internal/changes` 를 읽어 `session.revoked`, `account.deleted`, `account.merged` 의 세션을 끊음. 409 `reset_required` 면 전부 끊고 snapshot 부터

- 닫힌 쪽: 열쇠가 없거나 목록을 1분 넘게 못 읽으면 로그인과 로그인 상태만 꺼짐 (503 `account_unavailable`), 나머지는 그대로
- `GET /api/session`, `POST /api/session/logout` (KarmoGG 세션만 끝냄. 계정 서버는 이 출처에 표 받기만 허용, KarmoLab 로그인은 그대로). 코드 `src/auth-client.ts`, `src/session.ts`, `src/routes/session.ts`, `public/js/session.js`, 시험 `src/routes/session.test.ts`
- 운영자 (계정 서버의 `ADMIN_IDS`): 소유자 값과 같은 권한 (롤토체스 방 만들기, 라이엇 ID 추가. 편집 키 없이도 API 는 받음, 화면의 추가 칸은 편집 링크에만)
- 그 밖의 로그인: 편집 링크가 있고 소유자가 만든 방 (`ownerMade`: 소유자가 롤토체스 방을 만들었거나 라이엇 ID 를 넣은 방) 일 때만 라이엇 ID 추가. 이 표시는 이 기능 뒤의 행동부터 남음 (전의 방은 소유자가 한 명 넣으면 열림)
- 화면: 로그아웃 상태면 「디스코드 로그인 필요」, 로그인했는데 권한이 없으면 「준비 중」
- 운영자 표시는 로그인 때 값 (계정 변경이 오면 갱신) 이라 `ADMIN_IDS` 에서 빼도 7일 남을 수 있음. 급하면 `maple-room-sessions.json` 삭제 + 재시작 (모두 로그아웃)
- 로컬 개발 주소 (127.0.0.1:4630) 는 계정 서버의 표 허용 출처에 없음. 브라우저 로그인 확인은 운영에서

## 친구 투표, 주간 보스, 결산 (WP7b)

- 투표: 이번 주 MVP 맞히기. 주 = 목요일 0시 (KST) 부터 7일, 투표는 목, 금만 (`derive/vote.ts VOTE_RULES.openDays`). 주가 끝나면 그 주 경험치 증가 합 1등이 MVP (동점 모두, 아무도 안 오르면 없음), 맞힌 투표자가 「예언자」. 같은 기기는 창 안에서 표를 바꿀 수 있음
- 판정 확정: 다음 목요일 2시 (KST, 넥슨이 수요일 값을 확정) 가 지나고 기록에 수요일 확정값 (실시간 점 아님) 이나 그 뒤 날이 들어온 첫 계산에서 그 주 MVP 를 `maple-room-votes.json` 의 `results` 에 저장. 이후엔 저장본만 써서 기록이 늘거나 멤버를 숨겨도 소급 변경 없음. 그 전에는 「확정 대기」 (잠정 1등, 예언자 없음). 예언자는 저장된 MVP 와 그 주 표로 셈
- 투표 권한: 보기 링크로도 투표 (가벼운 쓰기). 로그인 대신 기기 토큰 (화면 localStorage, 32자) + 투표자 이름 (12자). 서버는 토큰을 방 코드와 섞은 sha256 앞 24자로만 저장. 숨긴 멤버는 못 고름, 멤버 둘 이상일 때만
- 남용 방지 (`votes.ts VOTE_LIMITS`): 방 한 주 투표자 max(30, 보이는 멤버 x 3) 명 (`voterCapFor`, 화면 집계와 같이 지금 후보에게 간 표만 셈: 구경만, 숨김이 된 멤버에게 간 묵은 표는 칸을 차지하지 않음, `cast` 의 `counts`), IP 분당 쓰기 6회, 방 시간당 새 투표자 첫 표 120회, 같은 기기 표 바꾸기는 기기 시간당 6회 (방 상한을 안 씀), IP (/64) 마다 방 한 주 새 투표자 3명, IPv6 /48 묶음마다 6명 (토큰이나 /64 를 바꿔 여러 표 막기). 한 주 새 투표자 수는 저장본 (`newVoters`, IP 가명만, 이번 주 것만) 이라 재시작해도 이어짐. 분, 시간 속도 기록은 메모리
- 공동 목표 (이번 주 방 레벨업 합) 는 2026-12-20 에 뺐음: 270대는 한 레벨에 몇 주라 게이지가 안 움직이고 레벨은 각자 올리는 것이라 같이 채운다는 느낌이 없었음 (사용자). `/derived` 의 goal, `POST /api/rooms/:code/goal`, `goal.js`, 저장된 `goalTarget` 모두 없음. 옛 저장본의 `goalTarget` 은 읽지 않고 남아만 있음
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
- 남용 방지 (`social.ts SOCIAL_LIMITS`): IP 분당 쓰기 6회, 방 시간당 보기 링크 새 쓰기 120회 (같은 기기 예측 고치기는 기기 시간당 6회로 따로), IP 마다 방 하루 새 기기 3개, 방 하루 응원과 예측 각 200. 응원과 예측도 찌르기, 댓글처럼 모든 상한이 남았을 때만 기록 (`admit`, 거절된 요청은 몫을 안 태움, 점검 6차 중1). 편집 키 쓰기 (목표, 내기) 는 방 시간당 120 만이고 열쇠가 따로 (`roomEdit`) 라 보기 링크 쓰기가 편집자 몫을 못 씀. 열린 내기 상한 20 은 숨긴 멤버의 내기 (판정 못 함) 도 셈. 오래된 응원, 예측, 내기 정리는 모든 쓰기와 한 시간 정리 주기. 저장은 2초 디바운스, 실패는 로그만 (`json-file.ts`)
- 화면: 구역 `pairs`, `cheer`, `mygoal`, `bets`, `rarity` 모두 묶음 「주간」 (`data-group`). 자료는 `js/social.js`, 모양은 `css/sections/social.css` (`sc-` 접두)
- 남은 것: 36 의 「고지 도착 예언판」 은 내기 「레벨 먼저」 로 대신함

## 찌르기와 소식 한 줄 댓글 (2차 B1, B25, 넥슨 호출 0)

- 저장: `maple-room-social.json` 의 방마다 `pokes`, `comments` (옛 저장본에는 없음, 읽을 때 빈 목록). 기기 토큰은 방 코드와 섞은 해시로만
- 찌르기 B1 (`derive/poke.ts`, 구역 `poke` 주간 탭): `POST /api/rooms/:code/social/poke { to }`. 보기 링크 + 기기 토큰, 글은 받지 않음 (수만). 오늘 (KST) 기록에 경험치 증가가 아직 없는 멤버만 (오른 멤버는 409 `already_up`). 줄마다 「오늘 N명」 (기기 수) 와 7일 횟수. 찔린 날 같은 날 기록에서 오르면 「찔리고 일어남」 (구역 목록, 소식 피드 그날 묶음 맨 위). 찌르기는 찌른 시각 `at` 과 그 멤버 그날 기록을 받은 시각 `seen` (`Member.liveAt`, 그날 기록이 없으면 null) 을 남기고, 일어남은 `seen` 이 있고 찌르기 전 3시간 (`POKE_RULES.freshHours`) 안일 때만 셈 (찌를 때 안 오른 상태가 확인된 뒤 받은 증가만. 그날 기록이 없던 방이 다음 날 확정값으로 받은 증가는 안 셈, 점검 8차 중2). 시각 없는 옛 기록은 날짜만으로
- 시즌 끝날 뒤 (점검 8차 중1): `/social` 은 끝날까지 자른 기록이라 끝날 뒤에는 찌르기를 닫고 (`poke.closed`, POST 409 `season_ended`), 대상 날 (내일) 이 끝날 뒤인 예측도 닫음 (`predict.closed`, 같은 409). 응답에 `seasonEnd`. 화면은 버튼과 입력 대신 「시즌 종료 (M/D)」
- 소식 한 줄 댓글 B25 (`derive/comments.ts`, `js/comments.js`): `POST .../social/comment { name, line, text }` (보기 링크 + 토큰), 지우기 `{ remove: id }` (편집 키만). 줄 열쇠 = `날짜|종류|멤버 공개 id|같은 날 같은 종류 같은 멤버 안 순번` 을 화면이 소식 줄에서 만들고 서버는 모양 (최근 7일, 보이는 멤버나 빈 칸) 만 봄. 글은 벌칙과 같은 규칙 (`social.ts cleanShortText`: NFKC 뒤 링크 모양, 4자리 넘는 숫자 열, 제어와 서식 문자 거절). 서버는 그대로 저장하고 화면은 `esc()`. 소식 구역 (`sections/feed.js`) 은 그린 뒤 `attachComments(el, groups)` 한 줄만 부름
- 모의 방: `fixtures/demo-social.json` 의 `pokes`, `comments` (주말전사 오늘 3명이 찌름, 늦깎이 찔리고 일어남, 댓글 7개). 변형 창 밖 날짜는 뺌. 쓰기는 403
- 쓰기 상한 (`social.ts SOCIAL_LIMITS`, `derive/comments.ts COMMENT_RULES`). 메모리 상한은 모두 남았는지 먼저 보고 다 통과했을 때만 기록 (거절된 요청이 남의 몫을 태우지 않게)

  | 놀이 | 상한 | 셈 | 넘으면 |
  | --- | --- | --- | --- |
  | 찌르기 | 같은 기기 같은 멤버 하루 1번 | 저장본 | 409 `already` |
  | 찌르기 | 기기당 하루 10번 | 저장본 | 429 `device_limit` |
  | 찌르기 | 방 시간당 60번 | 메모리 | 429 `rate_limit` |
  | 찌르기, 댓글 | IP 분당 쓰기 6 (응원, 예측과 공용), IP 마다 방 하루 새 기기 3 | 메모리 (분당), 저장본 (새 기기, 재시작해도 이어짐) | 429 `rate_limit`, `new_device_limit` |
  | 댓글 | 20자 | 글 | 400 `bad_comment` |
  | 댓글 | 줄당 20개, 같은 기기 같은 줄 3개 | 저장본 | 409 `line_full`, `line_mine` |
  | 댓글 | 방 하루 200개 (줄 열쇠를 지어내도 저장이 안 늚) | 저장본 | 409 `full` |
  | 댓글 | 기기 시간당 10개, IP 마다 방 시간당 30개, 방 시간당 120개 | 메모리 | 429 `rate_limit` |
  | 댓글 지우기 | 편집 키, 방 시간당 120 (새 쓰기 상한과 따로) | 메모리 | 403, 429 |
  | 정리 | 댓글은 단 지 7일, 찌르기는 7일 (쓰기와 한 시간 정리 주기) | | |

- 한계: 줄 열쇠는 서버가 소식을 다시 계산해 대조하지 않음 (방 하루 200 이 저장 상한). 한글로 적은 숫자 (공일공) 는 못 막음. 분, 시간 단위 메모리 상한은 재시작하면 비워짐 (저장본 상한과 IP 마다 하루 새 기기 3 은 이어짐)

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

- API (`routes/insights.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/insights`, `GET /api/demo/insights` (`?v=day1|day2|empty`). 보기 링크로 읽기, 숨긴 멤버 제외, 공개 id. 캐시 열쇠 = 방 묶음 열쇠 + 장비 소식 수 + 스냅샷 수 + 매일 수집 시각 + 시즌 + 설정 rev + 전투력 표본 지문. 캐시는 `src/period-cache.ts` (방 기본 32칸, 보는 사람 기간 8칸). 응답 `seasonStart` 는 늘 방 시즌, 보는 사람 기간 시작은 `period.from`. 화면 자료는 `js/insights.js`, 모양은 `css/sections/insights.css` (`in-` 접두)
- 단계 칭호 B8 (`derive/title-tiers.ts`, 구역 `tiers` 경쟁): 칭호 15종마다 누적 1, 5, 20, 50번에 동, 은, 금, 무지개. 연속 성장 (그날 증가 > 0, 나눠 채운 날은 건너뜀) 최장 7, 30, 100일에 동, 은, 금. 날마다 `todayTitles` 를 지금 기록으로 다시 계산해 세므로 과거 채우기나 숨김이 있으면 바뀜. 최근 120일만 (`TIER_MAX_DAYS`, 기간 제곱 비용)
- 점수 분해 B12 (`derive/score-parts.ts`, 구역 `scoreparts` 경쟁): 우리만의 점수를 축별 기여 (가중치 / 쓰인 가중치 합 x 정규화 값 x 10) 누적 막대로. 다음 등급 힌트는 총 경험치, 전투력 축만, 다른 사람 값이 그대로라는 가정, 방 1등을 넘어야 하는 양이면 뺌
- 성장 궁합 B16 (`derive/chemistry.ts`, 구역 `chemistry` 기록): 최근 28일 (창 시작은 기간 시작과 첫 실제 기록보다 앞으로 안 감, 폼 카드 7일 창도 같음), 그날과 전날이 둘 다 실제 점인 하루 증가를 각자 평균으로 나눠 같은 날끼리 피어슨 상관. 궁합 % = (r + 1) / 2 x 100. 같이 본 날 7일부터, 한쪽 분산 0 이면 판정 없음. 같은 날 레벨업 수
- 구간 최고 B17 (`derive/best-runs.ts`, 구역 `bestruns` 기록): 하루, 3일, 7일, 30일 연속 구간 합의 최고. 하루 증가가 빠짐없이 이어진 날만, 나눠 채운 날이 섞이면 「추정」. 오늘 끝나는 구간이 앞 최고보다 크면 「오늘 경신」 (같으면 아님)
- 한 줄 해설 B18 (`derive/day-note.ts`, 구역 `daynote` 소식): 레벨 달성, 이번 주 (목요일부터) 몇 번째로 많이 오른 날, 7일 평균의 몇 배, 방 몇 등 (같은 증가는 같은 등수). 첫날은 만든 지 30일 안이면 「생성 n일 만에 Lv」, 아니면 「기록 첫날」
- 고지 사다리 B19 (`derive/ladder.ts`, 구역 `ladder` 성장): 다음 5단위 레벨 넷의 예상 날짜 (경험치표 총 경험치 / 7일 평균 증가 올림, 10년 넘으면 「먼 미래」) 와 고지마다 예상 도착 순서. 기록 하루뿐이면 만든 지 60일 안 캐릭터만 생성일부터 평균, 최근 7일 성장이 없으면 「예상 못 해요」
- 활동 링 B23 (`derive/rings.ts`, 구역 `rings` 기록): 경험치 (그날 증가 / 결투 평소, 100% 면 닫힘), 숙제 (전날 대비 성장한 심볼 지역 / 만렙 아닌 지역, 스냅샷 둘 다 있을 때), 접속 (basic `access_flag` 최근 7일 접속 여부, 그날 값이 없으면 앞 7일 안 마지막 값). 값 있는 링이 모두 닫히면 별, 최근 7일 별. 한계: 접속은 7일 단위라 하루 판정이 아님, 숙제는 확정값이라 하루 늦음
- 사건 표식 B27 (`derive/markers.ts`, 구역 `markers` 성장): 한 사람의 레벨 진행선 (실제 점만) 위에 200 위 5단위 고지 첫 도착, 장비 대박 (star_up, pot_grade_up, add_grade_up 중 중요도 60 이상), 파괴 추정 (destroy_suspect). 성장 그래프 구역 (`charts.js`) 과 따로 그리는 작은 그래프. 표식이나 아래 줄을 누르면 내용. 소식 구역으로 건너가기는 소식 구역에 id 가 없어 안 함
- 전투력 백분위 B7 (`derive/power-rank.ts`, 구역 `powerrank` 성장): 표본 = 서비스 모든 방의 보이는 멤버, 오늘 (KST) 기준 최근 14일 안 마지막 전투력, 같은 캐릭터 (ocid) 는 한 번, 이 방 멤버는 지금 값 먼저. 레벨대 5단위, 30명 미만이면 숨김. 상위 % = (나보다 높은 수 + 1) / 표본 수 올림. 응답에는 비율, 레벨대, 표본 수만 (이름, 방, ocid 없음). 표본은 10분 메모리 캐시. 모의 방은 `fixtures/demo-power-sample.json` (가상 590명, 레벨대마다 수를 달리해 숨김도 보임)
- 하루 경계 B11 (`derive/day-boundary.ts`, 구역 `boundary` 소식): 실시간 점 수, 확정된 마지막 날 (멤버 중 가장 이른 날), 매일 수집 시각 (`collect/daily-run.ts DAILY_RUN_AFTER_MIN_KST`, 02:10) 과 다음까지 남은 시간 (화면이 KST 지금 시각으로, 모의 방은 안 셈). 잔디 아래 날짜 경계 문구는 잔디 구역 몫이라 안 붙임
- 초반 (기록 1~2일) 빈 상태: 단계 칭호와 점수 분해는 「기록 둘째 날부터」, 궁합은 「같이 본 날 7일부터 (지금 n일)」, 구간 최고는 구간마다 「n일 뒤」, 해설은 「기록 첫날」, 사다리는 「기록 둘째 날부터」 (새 캐릭터는 생성일 기준), 링은 경험치 링 「둘째 날부터」, 표식은 「둘째 날부터 선」, 백분위는 표본 수
- 보류 (넥슨 추가 호출이나 새 저장이 필요): B24 알림 구독 (구독 저장과 웹 푸시). B6, B22 는 아래 「직업 1위와 베스트 드레서」 절로 구현. B9, B15, B21, B26, B28 은 아래 「멤버 꾸미기」 절로 구현

## 분야별 1등과 한눈에 보는 그림 (3차 아이디어 묶음, 넥슨 호출 0, 쓰기 없음)

- API (`routes/spotlight.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/spotlight`, `GET /api/demo/spotlight` (`?v=day1|day2|empty`). 보기 링크로 읽기, 숨긴 멤버 제외, 공개 id, 멤버는 id, 이름, 직업만. 기간 = `period.ts` (방 시즌 또는 `?from&to`), 응답 `period` 와 `past` (기간 끝이 가장 늦은 기록보다 앞). 캐시 열쇠 = 방 묶음 열쇠 + 매일 수집 시각 + 설정 rev + 기간. 구경만 멤버 (B15) 는 겨루는 판 (왕관, 상대 전적, 점유율의 날 막대와 1등 띠) 에서만 빠짐 (점유율 도넛과 방 합계에는 회색 조각). 화면 자료는 `js/spotlight.js` (보는 사람 기간은 `core.js api` 가 붙임), 모양은 `css/sections/spotlight.css` (`sp-` 접두). 계산의 「실제 하루」 = 그날과 전날이 둘 다 실제 점 (`derive/spot-days.ts exactDays`, 나눠 채운 날과 가상 출발점 제외, 음수는 0)
- 분야별 1등 C1 (`derive/awards.ts`, 구역 `awards` 경쟁 > 왕관): 11 분야 (총 증가, 레벨업, 최고 하루, 성장일, 연속, 하루 1등, 스펙 %, 유니온, 안정, 막판 스퍼트, 컴백) 1등 카드와 2등과의 격차, 사람별 왕관 수. 동점은 모두 1등. 안정과 막판 스퍼트는 실제 하루 7일부터, 막판 스퍼트는 달력 최근 3일, 컴백은 2일 이상 쉰 뒤
- 상대 전적 C2 (`derive/h2h.ts`, 구역 `h2h` 경쟁 > 왕관): 그날 둘 다 실제 하루면 한 판, 각자 기간 평균 대비 더 오른 쪽이 승 (레벨 무관). 멤버 x 멤버 격자와 승률 순. 기간 끝날 실시간 점은 판정 안 함. 판이 없는 멤버는 격자 밖 한 줄
- 요즘 폼 C5 (`derive/form.ts`, 구역 `formcard` 경쟁 > 왕관): 최근 7일 대 기간 (하루 평균, 오른 날, 최고 하루, 7일당 레벨업), 하루 평균 ±15% 로 상승세, 하락세
- 사냥 대 스펙 C3 (`derive/quadrant.ts`, 구역 `quadrant` 성장 > 스타일): 가로 = 기간 증가 / 출발 레벨 (Lv.200 하한) 한 레벨 필요 경험치, 세로 = from 부터 전투력 상승률. 방 중앙값으로 네 칸, 두 축 로그 눈금
- 플레이 스타일 C8 (`derive/play-style.ts`, 구역 `style` 성장 > 스타일): 꾸준함, 폭발력, 주말 비중, 회복력, 가속도, 스펙 투자 0~100 레이더와 방 평균 점선. 실제 하루 7일부터
- 레벨 스플릿 C9 (`derive/level-splits.ts`, 구역 `splits` 성장 > 스타일): 레벨 하나에 걸린 날 (최근 12), 앞보다 빠르면 초록, 구멍 사이 도착은 「쯤」, 진행 중 레벨은 점선. 시작 레벨은 도착일을 몰라 그다음부터
- 경험치 점유율 C6 + 그날 1등 띠 C32 (`derive/exp-share.ts`, 구역 `expshare` 성장 > 판세): 도넛 = 기간 총 증가 (총 증가왕과 같은 기준) 몫, 날 막대 = 그날 실제 하루 몫 100%, 띠 = 그날 단독 1등 색 (동점 회색). 90일 넘으면 최근 90일. 구경만 멤버는 도넛과 방 합계에 회색 조각 (`donut[].watch`) 으로만 들어가고 날 막대, 띠, 왕관에서는 빠짐. 그래서 도넛 방 합계 = 방 누적 계기판 합계 = 결산 방 증가 (방 합계는 함께 만드는 기록, 점검 8차 하3)
- 레벨 게이지 C7 (`derive/level-gauge.ts`, 구역 `gauge` 성장 > 판세): 지금 레벨 % 원, 오늘 채운 몫 (레벨업 날은 0 부터), 다음 레벨까지 날 (`daysToLevel`). 지난 기간이면 「그날」 기준
- 내일 예보 C4 (`derive/forecast.ts`, 구역 `forecast` 성장 > 판세): 같은 요일 최근 8주 0.6 + 최근 7일 0.4, 70% 맑음, 40% 구름, 아래 비. 실제 기록 3일부터, 오늘 실시간 점 제외, 지난 기간이면 안 냄
- 초반 (기록 1~2일) 빈 상태: 1등, 전적, 사분면, 점유율은 「기록 둘째 날부터」 (안정, 스퍼트, 스타일은 7일부터), 폼은 「9일째부터」, 예보는 「실제 기록 3일부터」, 스플릿은 「레벨업 두 번부터」, 게이지는 첫날도 채움 (「오늘 첫 기록」)
- 아이디어 정본과 보류: memo `projects/maple-room/feature-ideas-round3-20261218.md`

## 흐름, 명장면, 분포, 리듬, 레벨, 심볼 (3차 둘째 묶음 C10~C31, 넥슨 호출 0, 쓰기 없음)

- API: 위와 같은 `/spotlight` 응답에 키를 더함. 구역은 새 파일 (`public/js/sections/*.js`), 모양은 `css/sections/spotlight2.css` (`sx-` 접두), 선 그림은 `js/spotdraw.js lineSvg`. 아직 안 끝난 오늘 (기간 끝날 실시간 점) 은 하루 증가를 쓰는 판정에서 뺌 (`exactDays(..., true)`). 구경만 멤버는 겨루는 판 (1등과의 거리, 명장면의 붙은 날, 등수 분포) 에서만 빠짐
- 성장 > 흐름: 1등과의 거리 C12 (`gap`, `derive/leader-gap.ts`, 레벨 + 경험치% 차이 선, 50레벨 넘게 떨어진 선은 아래 끝), 컨디션 C19 (`condition`, `condition.ts`, 평소 하루 = 100 의 28일과 7일 지수 평균, 폼 = 7일 - 28일), 전투력 지수 C29 (`power`, `power-index.ts`, 기간 출발 전투력 = 100)
- 성장 > 레벨 (새 칩): 같은 레벨 누가 빨랐나 C15 (`lvrace`, `level-race.ts`, 레벨 스플릿과 같은 걸린 날), 예상 적중 C27 (`eta`, `eta-check.ts`, 도착 7일 전 `daysToLevel` 예상과 실제 차이, 최근 5개 평균)
- 기록 > 명장면: 방 명장면 C13 (`moments`, `moments.ts`, 다섯 카드, 같으면 늦은 날), 방 누적 계기판 C26 (`meter`, `room-meter.ts`, 점유율 도넛과 같은 합, Lv.260, 270 분량), 레벨업 축제일 C18 (`festival`, `festival.ts`, 같은 날 방 인원 절반 최소 3명 레벨업, 최근 6주 달력), 캐릭터 나이 C30 (`age`, `char-age.ts`, 저장된 생성일, 평생 하루는 7일부터)
- 기록 > 분포: 성장 줄무늬 C10 (`stripes`, `stripes.ts`, 자기 평균의 몇 배 다섯 단계, 90일), 네 글자 성장 유형 C25 (`types`, `growth-type.ts`, S/B, H/G, W/E (주말 1.15배), T/A), 하루 증가 분포 상자 C20 (`box`, `gain-box.ts`, 자기 평균 = 100 사분위와 표준편차), 평균 등수 C21 (`ranks`, `rank-spread.ts`, 같으면 같은 등수)
- 기록 > 리듬 (새 칩): 이번 주 노력 범위 C14 (`effort`, `effort-range.ts`, 지난 3주 같은 날 수 최저~최고, 목요일이면 지난 주, 오늘이 실시간이면 어제까지), 완벽한 주 C17 (`perfect`, `perfect-week.ts`, 목~수 7일 모두 성장), 주중 대 주말 C28 (`weeksplit`, `week-split.ts`, 15% 안이면 비슷)
- 장비 > 심볼 (새 칩): 심볼 완성 지도와 숙제 연속 C22, C24 (`symbols`, `symbol-map.ts`, 매일 수집 스냅샷 `collect/snapshot.ts withSnapshots` 를 붙여 읽음, 캐시 열쇠에 스냅샷 수, 수집이 끊긴 멤버의 연속은 0. 폰 폭 (480px 이하) 은 이름 칸을 얼굴 동그라미만 두고 칸을 줄여 지역 8개가 카드 안에 들어감, 더 많으면 카드 안 가로 밀기, 시험 `src/screen-symbolmap.test.ts`, 점검 8차 화면), 헥사 코어 진행판 C23 (`hexa`, `hexa-progress.ts`, 코어 수 x 30 대비, 기간 전날 스냅샷 기준 상승)
- 경쟁 > 업적: 너만 있고 나는 없는 C31 (`only`, `only-you.ts`, 두 사람 사이 한쪽만 가진 단계 칭호 (B8 과 같은 셈), 연속 성장 단계, 5단위 레벨 고지. 모든 짝을 미리 계산, 서로 비교라 구경만 멤버도 포함)
- 빈 상태: 대부분 「기록 둘째 날부터」, 성장 유형과 주중 주말은 실제 7일, 분포 상자는 5일, 노력 범위는 지난 주 2주, 예상 적중은 기록 8일 넘게, 심볼과 헥사는 매일 수집 다음 날부터, 축제일은 멤버 셋부터
- 보류 (만들지 않음): C11 (레벨 대비 스펙 산점도, 기준선이 B7 과 같은 방 밖 표본이고 「내 레벨대에서 내 전투력 위치」 는 B7 이 이미 보여 줌), C16 (모든 방 하루 백분위, 방 밖 하루 증가 표본이 필요해 방이 적은 지금은 B7 처럼 30명 미만 숨김에 걸리고, 남의 방 변화마다 캐시가 깨짐). 이유는 아이디어 문서 4절

## 매일 다시 열 이유와 주 마감 (4차 D1~D13, 넥슨 호출 0, 쓰기 없음)

- 근거: 4차 벤치마킹 (Duolingo 리그 마감과 친구 연속, Strava Local Legend, Apple 활동 공유, NYT 친구 순위, Wordle 격자). 아이디어 문서 memo `projects/maple-room/feature-ideas-round4-20261218.md`
- API: 위와 같은 `/spotlight` 응답에 키를 더함 (`routes/spotlight.ts` 의 `// 4차` 묶음). 구역은 새 파일, 모양은 `css/sections/spotlight3.css` (`d4-` 접두). 아직 안 끝난 오늘 (끝날 실시간 점) 은 하루 증가가 있는 판정에서 진행 중 값으로, 하루가 끝났는지 (끊김, 그날 마감) 는 끝날 점의 `live` 로 가름
- 소식 > 매일 (새 칩, 주인공 오늘의 문턱): 오늘의 문턱 D1 (`thresholds`, `derive/thresholds.ts`, 레벨업, 한 칸 위 추월, 개인 최고 하루, 오늘 1등까지 남은 양, 가까운 둘만 칸, 된 것은 한 줄), 오늘의 미션 D3, D27 (`missions`, `daily-missions.ts`, 날짜 시드로 고른 방 미션 셋, 주말 넷, 모두 끝난 날 연속과 최근 14일 점), 어제 시상식 D2 (`podium`, `yesterday-podium.ts`, 3등부터 눌러 펼침, 단독 1등 며칠째), 연속 위기 D4 (`risk`, `streak-risk.ts`, 3일 이상 연속인데 오늘 아직 안 오른 사람, 하루가 끝났으면 끊김), 오늘의 숨은 통계 D5, D31 (`fact`, `daily-fact.ts`, 후보 일곱 중 날짜 해시로 하나, 다른 통계 버튼)
- 주간 > 마감 (새 칩, 주인공 주 마감 레이스): 주 마감 레이스 D7 (`week`, `week-race.ts`, 목~수 증가 합 순위, 1등과의 차와 남은 날 하루 필요량, 7칸 점, 지난 주 마감 셋, 이번 주 잴 날 없는 멤버는 등수 없이 뒤), 공유 격자 D10 (같은 구역 버튼, 글자 그림을 클립보드로), 주간 빙고 D8 (`bingo`, `week-bingo.ts`, 3x3 방 공동 칸과 줄, 칸을 누르면 그날과 사람), 지난 주 이맘때 D9 (`weekvs`, `week-vs-last.ts`, 목요일부터 같은 날 수끼리, 방 합계는 두 주 모두 잰 멤버만), 짝 연속 D6 (`pairs`, `pair-streaks.ts`, 모든 두 사람 짝의 둘 다 오른 날 연속, 한쪽만이면 남은 사람 차례)
- 성장 > 레벨: 그날의 방 D12 (`thatday`, `that-day.ts`, 1주 전과 4주 전 오늘의 순위와 레벨, 그 뒤 오른 레벨과 등수 변화)
- 기록 > 리듬: 90일 터줏대감 D13 (`laurel`, `laurel.ts`, 최근 90일 성장한 날 최다에 월계관, 2등이 뺏는 데 며칠)
- 구경만 멤버: 겨루는 판 (문턱의 추월과 오늘 1등, 시상식, 주 마감 레이스, 터줏대감, 그날의 방 등수, 숨은 통계의 단독 1등) 에서 빠지고, 함께 보는 판 (미션, 연속 위기, 빙고, 지난 주 이맘때, 짝 연속) 에는 들어감
- 빈 상태 (한 줄): 대부분 「기록 둘째 날부터」, 시상식은 전날 하루 증가가 잡힌 뒤, 터줏대감은 하루가 끝난 성장일이 생긴 뒤, 지난 주 이맘때는 지난 주 같은 날 기록이 생긴 뒤, 그날의 방은 기록 8일째부터
- 보류: D11 (오늘 레벨업까지 남은 양, C7 게이지와 겹침). 나머지 미구현 아이디어는 문서 4절

## 직업 1위와 베스트 드레서 (2차 B6, B22, 주간 수집에 얹음)

- 넥슨 필드: 공식 문서 yaml (`openapi.nexon.com/static/api/maplestory/18_ko_*.yaml` OverallRanking, `14_ko_*.yaml` cashitem-equipment) 과 실측 6회 (2026-12-18, 키는 프로세스 환경에만). ranking/overall 에 world_name + class 만 주면 1쪽 200줄, 첫 줄 `ranking` 1, `character_level`, `character_exp` (그 레벨 안 경험치). cashitem-equipment 는 프리셋을 쓰는 캐릭터면 `cash_item_equipment_base` 에 프리셋 밖 몇 칸 (투명 장비 등) 만 있고 실제 코디는 `cash_item_equipment_preset_<preset_no>`
- 직업 1위까지 B6 (`collect/weekly.ts` `classTop`, `derive/weekly-extra.ts jobLeadView`, 구역 `joblead` 경쟁 > 직업): 주간 계정 수집이 직업 순위 class 인자 (8c) 를 정한 뒤 ocid 없이 1회. 열쇠 `주|월드|class` 로 프로세스 메모리에 담아 같은 주 같은 직업은 모든 방이 한 번만 (빈 응답 null 도 담음, 재시작하면 그 주 안에 한 번 더 부를 수 있음). 주간 기록 `jobTop: { lv, exp }`. 화면 = 레벨 차이 (1위 - 나) 와 총 경험치 비율 (내 지금 마지막 점 / 1위, 경험치표). 월드 리프나 전직 뒤에는 옛 1위를 안 씀, 이번 주 빈 응답이면 같은 판의 지난 값. 1위 이름은 저장하지 않음. 자리는 경쟁 > 직업 칩 (`shell.js LAYOUT` 의 `jobLeadBox` 한 줄, 시험 `src/screen-layout.test.ts`)
- 베스트 드레서 B22 (`derive/dresser.ts`, `routes/dresser.ts`, 구역 `dresser` 주간 > 함께, 모양 `css/sections/dresser.css` `dr-` 접두): 코디 = 같은 캐시 장비 응답의 입은 칸 (프리셋 먼저, 프리셋에 없는 슬롯만 기본) 을 부위 순서로 주간 기록 `outfit: [{ p, n }]` 에 (넥슨 추가 0, 저장 크기 때문에 가장 최근 주에만). 패션왕 (8c) 의 `cash` 이름 집합도 같은 입은 칸으로 바꿈 (전에는 기본 칸만 봐서 프리셋 캐릭터의 갈아입기를 못 봄. 바뀐 첫 주에 한 번 「갈아입음」 으로 셀 수 있음)
- 투표: `GET/POST /api/rooms/:code/dresser { name, pick }` (보기 링크 + X-Voter-Token, JSON 만), `GET /api/demo/dresser` (fixtures/demo-dresser.json, 쓰기 403). 저장은 `votes.ts` 의 `dress` 상자 (MVP 투표와 따로, 같은 기기 해시와 속도 제한, 새 투표자 수는 종류마다 따로 셈). 주 = 목요일부터 7일 내내 열림, 같은 기기는 바꾸기. 코디가 있는 멤버가 둘 이상일 때만, 코디 없는 멤버는 409 `no_outfit`, 숨긴 멤버 400. 지난 주 1등 = 표 최다 (동점 모두, 숨긴 멤버 표는 뺌, 판정 저장 없이 저장된 표로), 최근 4주. 그림은 방 응답의 캐릭터 그림 (`faceAvatar`, 모의 방은 직업 첫 글자). 장비 아이콘은 안 씀 (그림 대리 등록이 늘어서)
- 모의 방: `fixtures/demo-8c.json` 에 멤버마다 `jobTop` (늦깎이는 월드 리프 주의 1위), 마지막 주 `outfit` (`cash` 이름을 담음), `fixtures/demo-dresser.json` (지난 두 주와 이번 주 3표)

## 멤버 꾸미기, 두 배 도전, 시즌 보관함 (2차 B9, B15, B21, B26, B28, 넥슨 호출 0)

- 누가 쓰나: 방에 계정이 없어 「멤버 본인」 을 확인할 길이 없다. 그래서 다섯 기능의 쓰기는 모두 편집 키 (보기 링크 403). B26 선언도 보기 링크 기기 키로 열지 않음: 선언은 「그 멤버가 했다」 는 주장이고 실패하면 소식에 「아쉽게 실패」 가 남는데, 기기 키는 아무 친구나 만들 수 있어 남의 이름으로 걸어 놀리는 길이 됨 (찌르기와 댓글은 쓴 사람이 자기 기기라 괜찮았음). 방장이 단톡방에서 받아 대신 누름
- 저장: 방 설정 `Room.settings` 의 새 선택 필드 `prefs` (멤버 공개 id -> `{ showcase?, spectator?, pose? }`), `challenges` (`{ member, week, at }[]`, 최근 12주), 방의 새 선택 필드 `Room.seasons` (얼린 시즌 목록). 옛 저장본은 없음 = 기본값. 쓰기는 `store.updateSettings` (방 설정 `changeSettings` 와 같은 규칙: 같은 값은 `changed: false`, 방 활동 아님, rev 그대로), 시즌 끝내기는 `store.endSeason`
- API: `routes/member-prefs.ts` (`GET /api/rooms/:code/prefs`, `POST .../prefs/member { member, showcase?, spectator?, pose? }`, `POST .../prefs/challenge { member, on }`, `GET /api/demo/prefs`), `routes/seasons.ts` (`GET /api/rooms/:code/seasons`, `POST .../seasons/end { end? }`, `GET /api/demo/seasons`). 둘 다 `roomsRoute` 보다 앞. JSON 본문만 (415), 4KB, 모의 방 쓰기 403. 계산은 `derive/member-prefs.ts`, `derive/double-challenge.ts`, `derive/season-archive.ts` (+ `member-prefs.test.ts`)
- 배지 전시대 B9: 멤버마다 3개까지. 후보 = 지금 기록으로 받은 단계 칭호 (`t:<칭호>`, B8 과 같은 셈), 연속 성장 (`streak`), 두 배 달성 (`x2`, 성공 1번 동, 3번 은, 6번 금). 저장은 갈래 열쇠만, 단계는 보일 때 다시 셈. 받지 않은 것을 고르면 409 `not_earned`. 기록이 바뀌어 지금 못 받은 열쇠는 저장은 남고 화면에서만 빠짐. 순위 줄은 레벨 줄의 메달 뒤에 한 글자 테두리 원 (오늘 칭호 칩 `.tchip` 은 채운 칩이라 구분, 줄 높이 56px 그대로). 폭 520px 이하 폰은 레벨 줄이 레벨, 퍼센트, 메달로 꽉 차 순위 줄 전시를 숨기고 상세 머리에서만 보임. 상세 머리는 이름과 단계
- 경쟁 숨기기 B15: 「구경만」 멤버는 순위 줄 (번호 없는 「구경 중」 줄로 맨 아래), 결투, 토너먼트, 리그 입력에서 빠짐 (`routes/contests.ts` 가 `withoutSpectators`). 기록, 총 경험치, 소식, 칭호, 협동 (보스, 공동 목표), 상세는 그대로. 시즌을 얼릴 때 구경만 멤버는 순위 번호 없이 맨 뒤이고 메달, 칭호도 결산과 같은 규칙으로 얼림. 오늘 1등 (머리 카드의 `todayLine` 오늘 1등 줄, 메달판 `medals`, MVP 칭호, 표정 1등) 과 놀림 칭호 (잠수왕, 접속만 함, 99% 지옥) 에서도 빠짐: `/derived` 가 방 설정 prefs 의 구경만 id 를 `deriveBundle` 의 `spectators` 로 넘기고 `medalBoard`, `todayTitles`, `todayLine`, 칭호 소식이 같은 집합을 씀 (1등은 다음 멤버에게, 2차 B15 나머지). 기간 결산 (`derive/recap.ts`, `/recap`) 도 같은 집합: 메달은 `medalBoard(spectators)` 그대로라 메달판과 같은 수, MVP, 메달 수집가, 잠수왕은 다음 멤버에게 (`RECAP_SPECTATOR_SKIP`), 결산 줄과 레벨업왕, 꾸준왕, 한방왕은 남음. MVP 맞히기 (`routes/votes.ts`) 는 `withoutSpectators` 로 판정과 후보에서 빼고 구경만 고르기는 409 `spectator` (이미 확정 기록된 주는 그대로, 투표자 상한은 구경만을 뺀 멤버 수). 구경만이 되기 전에 받은 이번 주 표는 집계, 투표자 수, 표 목록, 내 표에서 빠지고 (`view` 가 후보 집합으로 거름), 그 표의 주인은 다른 후보로 다시 고를 수 있음 (시험 `routes/votes.test.ts`). 단계 칭호 누적은 그대로 (7차 점검 상1). 모의 방: 일곱째 멤버 구경꾼 (`fixtures/demo-spectator.json`, 6명 원본을 읽는 derive 시험을 안 흔들게 따로 두고 `demoSource` 가 붙임) 이 구경만. 마지막 날 몰아치기라 구경만이 아니면 오늘 1등. 빼도 리그 6명이 남음. 시험 `derive/spectator-titles.test.ts`, `routes/member-prefs.test.ts` (모의 방 모든 멤버의 메달판 = 시즌 결산 메달)
- 대표 포즈 B21: 동작 A02, A04, A05, A07 과 표정 없음, E03, E09, E12, E13, E20 (그림 대리 허용 목록 그대로, 새 넥슨 호출 없음. 캐시에 없는 변형은 그림 대리의 IP 분당 20회 규칙). 자동 표정 (`face.js`) 은 그날 사건 (1등, 레벨업, 역주행, 99%, 파괴) 이 있을 때만 표정을 덮고 동작은 고른 것. 모의 방은 그림이 없어 보이지 않음
- 두 배 도전 B26: 그 주 (목요일 시작) 목, 금 (KST) 에만 선언과 취소 (밖은 409 `closed`). 평소 = 7일 결투와 같은 기준 (`duel.ts duelBase`), 목표 = 평소 x 7일 x 2, 진행 = 선언한 날 (KST) 부터 그 주 하루 증가 합 (가상 출발점 증가 뺌, 금요일 선언이면 목요일 증가는 안 셈, 점검 7차 하7). 넘는 순간 성공, 방 기록이 그 주 수요일을 지나면 실패. 판정은 저장 없이 기록에서 매번 다시 계산 (선언만 저장). 소식 한 줄 (`bundle.ts` 의 `challenges` 선택 인자, 성공은 넘은 날, 실패는 주 끝 다음 날). 구역 `challenge` (주간 탭). 성공 보상 단계 건너뛰기 (`title-tiers.ts applySkips`): 성공 한 번에 단계 칭호 하나가 한 칸 위 (다음 단계까지 남은 수가 가장 적은 칭호부터, 칭호마다 한 번, 무지개는 빠짐, 횟수는 그대로). `/prefs` 의 전시 후보와 전시대 배지에 반영. 업적 탭의 단계 칭호 표 (`/insights` tiers) 도 같은 셈 (`double-challenge.ts tiersWithSkips` 한 곳, `/prefs` 도 심볼, 헥사 일일 스냅샷을 붙인 방 `routes/member-prefs.ts prefsRoomOf` 로 계산해 건너뛸 칭호가 같음, insights 가 방 설정 `challenges` 를 읽음, 모의 방은 `fixtures/demo-prefs.json`, 시험 `routes/insights.test.ts`). 실패 벌 허세 칩 (`double-challenge.ts bluffOf`): 실패한 주 다음 날 (목요일, 실패 소식과 같은 날, 방 기록 마지막 날 기준) 하루, `/prefs` members 의 `bluff`, 순위 줄과 상세 머리의 전시대 앞 (`prefs.js showcaseChips`, 폰 순위 줄에도). 구경만 멤버는 허세 없음. 모의 방은 주말전사 (12/10 주 실패). 시험 `derive/challenge-skip.test.ts`
- 시즌 보관함 B28: 편집 링크의 「지난 시즌」 구역 (기록 탭) 에서 끝날을 골라 「얼려서 보관」. 끝날 = 시작일 + 6일 이상, 방 기록 마지막 날과 어제 (KST) 이하, 정해 둔 끝날이 있으면 그날 이하 (밖은 400 `too_short`, 409 `end_future`, 400 `after_season_end`, 점검 7차 하9. 응답 `endLimit` 도 정해 둔 끝날을 안 넘음). 보관본이 있으면 방 설정 시즌 시작일은 마지막 보관본 끝날 다음 날부터 (400 `before_archived`), 시작일이 그래도 겹치면 끝내기 409 `overlaps_archive` (같은 기간을 다시 얼려 보관함 중복과 8개 상한의 옛 보관본 밀림을 막음, 점검 8차 하1). 그 시즌의 순위 (끝날 총 경험치), 시즌 증가, 메달, 기간 칭호, 점수 등급, 방 합계와 최고의 하루를 결산 (`recap.ts season`) 으로 계산해 글자와 수만 저장하고, 새 시즌 시작일 = 끝날 다음 날로 방 설정을 바꿈 (끝날은 지움). 이후 기록이 늘거나 과거 채우기, 숨김이 있어도 보관본은 그대로 (시험). 보기 링크에는 지금 숨긴 멤버의 공개 id 를 빼고 얼린 이름만
- 지난 시즌의 나 B28 (`season-archive.ts ghostOf, ghostView`, 구역 `seasonghost` 기록 탭): 얼릴 때 시즌 누적 증가선 (`ghost`, 멤버마다 억 단위 수, 점 최대 60개, 시즌이 60일보다 길면 며칠씩 건너 찍고 마지막 날은 늘 넣음, 기준점은 시즌 레이스와 같음) 을 보관본에 같이 저장. 보관본이 크기 상한을 넘으면 선만 빼고 저장 (`fitSeason`). `GET .../seasons` 의 `ghost` = 가장 최근 보관 시즌 선 (`last`) + 지금 시즌 시작일부터 기록 마지막 날까지 같은 간격 선 (`now`), 목록 (`seasons`) 에는 선을 안 실음. 선 필드 전에 얼린 보관본은 지금 기록으로 다시 그림. 보기 링크는 지금 보이는 멤버 선만 (숨긴 멤버 선은 뺌). 화면은 멤버 하나를 골라 지금 시즌 날짜에 지난 시즌 n일째를 맞춰 겹치고 같은 날 번호의 앞섬, 뒤짐 한 줄. 모의 방은 앞 4주 (10/19 ~ 11/15) 가 지난 시즌, 11/16 부터 지금 시즌. 시험 `routes/member-prefs.test.ts`, `derive/season-ghost.test.ts`
- 상한: 전시 3개, 도전 보관 12주, prefs + challenges JSON 24KB (UTF-8 바이트) (`PREFS_MAX_BYTES`, 넘으면 413 `store_full` 이고 저장 그대로), 보관 시즌 방마다 8개 (넘으면 가장 오래된 것부터 버리고 응답 `dropped`), 보관본 하나 16KB (UTF-8 바이트, 넘으면 413 `too_large`), 시즌 최소 7일
- 화면: `js/prefs.js` (묶음 받기와 다른 구역에 붙는 도구 `isSpectator`, `showcaseChips`, `poseFace`, `watchList`), 구역 `sections/memberprefs.js` (관리, 편집 링크 전용), `challenge.js` (주간), `seasons.js` (기록), 모양 `css/sections/prefs.css` (`pf-` 접두)
- 남의 파일에 붙인 훅: `sections/rank.js` (import 한 줄, 구경만 거르기 한 줄, 얼굴 `poseFace` 두 곳, 레벨 줄 `showcaseChips`, 빈 방 조건에 `watch.length`, 핸들러 뒤 `watchList` 한 줄. 구경만 줄은 `#rank` 바로 뒤 따로 만든 `ul.pf-watchlist` 에 그려 넓은 화면의 두 열 격자 칸 수를 안 바꿈. 폰의 접힌 띠 (`.rank-strip`) 에는 순위 멤버만), `sections/detail.js` (import 한 줄, 머리 이름 뒤 `showcaseChips` 한 줄), `routes/contests.ts` (`withoutSpectators` 와 모의 방 `demoPrefs`, `routes/demo.ts` 에 있음), `routes/derived.ts` 와 `derive/bundle.ts` (도전 소식), `room-settings.ts` (`RoomSettings` 새 필드 둘), `store.ts` (`Room.seasons`, `updateSettings`, `endSeason`), `app.ts` 두 줄, `sections/index.js` 세 줄, `index.html` link 한 줄
- 모의 방: `fixtures/demo-prefs.json` (꾸준토끼와 늦깎이 전시, 주말전사 포즈, 지난 도전 셋과 이번 주 하나). 읽기는 `routes/demo.ts demoPrefs` 하나 (수정 시각이 바뀔 때만 다시 읽고 풀어 둠). 지난 시즌은 전체 모의 기록의 앞 4주를 요청 때 얼린 모양으로 보임 (변형에는 없음)

## 방 설정 (편집 링크 전용, 2026-12-18 추천안)

- 저장: `Room.settings` (선택 필드, `src/room-settings.ts` 타입과 검증, 쓰기는 `store.ts` 의 `setSeason`, `setBackdrop`, `setDuelPair`, `setPacer`, `clearPacer`). 옛 저장본 = 전부 기본값
- API (`routes/settings.ts`, `roomsRoute` 보다 앞): `GET /api/rooms/:code/settings` (보기 링크도 읽기, ocid 없음, 보기 링크에는 숨긴 멤버 id 안 냄), `POST .../settings/season { start, end }`, `.../pacer { nickname | null }`, `.../backdrop { member, key | null }`, `.../duel { a, b } | { a: null }`. 쓰기는 편집 키 (없거나 틀리면 403), JSON 본문만 (415), 4KB. `GET /api/demo/settings` 읽기만, 쓰기 403
- 실제로 바뀐 것만 방 활동 (`editedAt`) 이고 `rev` 가 올라 파생 캐시 (derived, contests, records, share 와 클럽) 가 무효화. 같은 값 재저장, 없는 지정 지우기는 `changed: false`. 화면은 바뀌면 다시 읽음
- 시즌: 기본 시작 2026-12-17, 끝날 없음. 시작일은 KST 오늘 이전이고 730일 안, 끝날은 시작일 다음 날부터 400일 안 (없는 날짜, 형식 밖은 `bad_date`). 하루짜리 시즌 (끝날 = 시작일) 은 막음: 시즌 레이스 기준점과 끝이 같은 날이라 증가가 늘 0. 끝날이 시작일과 같거나 앞이면 `end_not_after_start` (옛 이름 `end_before_start`, 점검 6차 하5). 레이스, 누적 순위, D+N, 토너먼트, 리그, 결산, 칭호, 기록 (records), 투표, 쓰기 놀이, 공유가 방 값을 씀. 끝날이 있으면 방 머리 배지가 「남은 N일」 (오늘 포함), 지나면 「시즌 끝」 이고 시즌 결산, 레이스, 공유 막대, 클럽이 끝날에 고정 (`/derived` 의 `season`). 토너먼트와 리그는 끝날 뒤에도 돎
- 페이서 (B5): 닉네임 하나. 등록은 멤버 추가와 같은 추가 전용 몫 (ocid 1 + 실시간 basic, stat 2 = 3회). 방 멤버 (숨긴 멤버 포함) 와 같은 캐릭터는 409 `member`. 반대로 페이서와 같은 캐릭터를 멤버로 넣으면 409 `pacer` (닉네임이 같으면 넥슨 호출 전, 닉네임이 바뀌었으면 ocid 확인 뒤, 점검 8차 하2). 매일 수집 끝에 `collect/pacer.ts runPacerPass` (`daily-run.ts` 한 줄) 가 방 몫에서 어제 확정값 2회 (오늘 기록 몫은 남김, 이미 있으면 0회). 120일 보관, 지난 날 채우기 없음 (등록한 날부터). ocid 는 서버 전용
- 순위 줄 배경 (B10): 멤버마다 열린 배경 하나 (잠긴 것 409 `locked`), null = 가장 높은 것
- 결투 짝 (B2): 다음 주 (방 기록 마지막 날이 속한 주의 다음 목요일) 두 명. 같은 사람 400, 없는 멤버 404. 지난 주까지 최근 3주만 보관
- 화면: `public/js/sections/settings.js` (묶음 「관리」, 편집 링크에서만 보임, 보기 링크와 모의 방은 숨김), `css/sections/settings.css` (`st-` 접두)

## 캐릭터 상세 (WP3)

- 방 화면 「캐릭터 상세」 줄에서 멤버를 누르면 탭 창: 요약, 히스토리, 장비, 스탯, 스킬, 헥사, V 매트릭스, 심볼, 유니온, 펫, 치장, 인기도 (메이플로드 상세와 같은 범위, 무릉 제외). 첫 탭은 요약 (넥슨 호출 0, 상세 몫 안 씀). 넥슨 탭은 누를 때만 받음. 탭 줄은 가로 스크롤
- 주소 `#<방코드>/m/<멤버id>/<탭>` (편집 링크는 `#<방코드>/<편집키>/m/...`, 모의 방은 `#demo/m/...`). 창의 「이 탭 링크 복사」 는 보기 링크로 복사
- API `GET /api/rooms/:code/members/:id/detail/:tab`, 모의 `GET /api/demo/members/:id/detail/:tab`. 보기 링크로도 열람, 숨긴 멤버는 편집 키가 있어야
- 넥슨 탭은 열 때만 받고 서버 메모리에 1시간 (`collect/detail.ts`). 같은 탭 동시 요청은 한 번만. 호출 수는 화면에 없고 서버 로그 `[maple-room] 상세 <탭> <닉>: 넥슨 N회, 오늘 남은 예산 M`
- 탭별 넥슨 호출: 장비 1 (item-equipment), 스탯 3 (stat, hyper-stat, ability), 스킬 1 (link-skill), 헥사 2 (hexamatrix, hexamatrix-stat), V 매트릭스 1 (vmatrix), 심볼 1 (symbol-equipment), 유니온 2 (union, union-raider), 펫 1 (pet-equipment), 치장 1 (cashitem-equipment), 인기도 1 (popularity). 넥슨 탭 10개 다 열면 14회. ocid 는 저장본을 씀 (옛 저장본만 닉네임 조회 1회, 앞 12자가 멤버 id 와 다르면 남의 캐릭터라 404)
- 상세 전용 하루 몫: 방마다 전체 몫의 1/5 (900 이면 18, 넥슨 탭 10개를 한 번 다 열면 14, `detailRoomDailyCallsFor`), 전체 = 하루 예산의 10% (900 이면 90, `detailDailyCallsFor`). 같은 캐릭터 같은 탭의 1시간 저장본은 방 사이에 공유 (다른 방이 열어도 넥슨 0회). 몫 초과 로그는 스택과 닉네임 없이 한 줄. 하루 예산 안의 일부라 방 몫은 이것과 추가 몫을 뺀 나머지. 사용 수는 `nexon-budget.json` 에 같이 남아 재시작 (배포) 해도 이어짐. 보기 링크로 누구나 열 수 있어 일일 기록 몫을 굶기지 않게. 넘으면 429 `detail_quota`, 히스토리는 계속 열림
- 요약 (`derive/member-summary.ts`, 화면 `js/detail.js`, 모양 `css/sections/detail-summary.css` `ds-` 접두). 저장된 일별 기록, 스냅샷, 주간 계정 기록에서만 계산. 보기 링크는 보이는 멤버로만 (숨긴 대상은 편집 키로 열 때 그 하나만 더함)
  - 지표 8칸 (최근 30일 창): 평균 일일 (창 첫 실제 점의 바로 전날 실제 점 (없으면 창 첫 점) 부터 끝 점까지 증가 / 일수, 오늘 실시간 점은 빼고 앞 날까지. 그래서 일수가 휴식일의 「판정 n일」 과 같음, 구멍 날만 다름), 최대 하루 (전날도 실제 점인 날만), 휴식일 (실제 점 중 증가 0, 오늘과 구멍 날 제외), 연속 성장 (지금은 오늘 안 올랐으면 어제까지, 점이 없는 날에서 끊김, 최장은 기록 전체), 마지막 레벨업 (이웃한 실제 점 사이, 구멍 사이면 「약」), 다음 레벨 예상 (`exp.ts daysToLevel`, 최근 7일 평균), 시즌 누적 (첫 화면 시즌 레이스와 같은 기준점), 방 안 순위 (오늘과 7일 전, 멤버 첫 기록이 더 늦으면 그날). 빈 칸은 「아직」 과 채워지는 때, 기록 1~2일이면 한 줄 안내. 기록이 30일 넘게 멈춘 멤버는 「최근 30일 기록 없음」
  - 공식 랭킹 = 주간 계정 기록의 마지막 주 (월드 종합, 월드 직업, 유니온, 업적, 더 시드) 와 앞 주 대비 (월드 리프한 주는 월드와 직업 비교 안 함, 직업이 바뀐 주는 직업 비교 안 함). 기록이 없으면 「주간 수집 뒤」, 그 주 기록에 직업 순위 필드가 없으면 (8c 나머지 전 기록) 그 칸만 「다음 주간 수집 뒤」. 통합 (전 월드) 순위는 받지 않음
  - 이력 = 일별 점의 길드, 월드, 유니온 레벨이 바뀐 날만, 종류마다 최근 10줄. 닉네임은 보류 (하루 점에 이름을 남기지 않고 지금 이름 하나만 저장)
  - 요일 패턴 = 그 멤버 하나, 최근 8주, 전날도 실제 점인 날의 평균 하루 증가. 경험치가 줄어든 날 (사망 손실) 은 그 요일 평균에 0 으로 넣고 `lossDays` 로 따로 셈 (막대 share 는 0~100, 점검 6차 하2). 휴식일 칸의 「성장 n일」 도 줄어든 날은 안 셈. 7일 미만이면 안내
  - 비슷한 레벨 레이더 = 방 안에서 레벨 (레벨 + 경험치%) 이 가장 가까운 두 명과 `derive/hexagon.ts` 값 (방 1등 = 100) 을 겹침. 본인 채움, 둘은 점선. 첫날과 혼자면 숨김
- 히스토리 = 저장 기록의 일별 레벨, 경험치, 전투력, 유니온 표와 그래프, 예상 레벨업일 (최근 7일 페이스, 다음 레벨과 다음 5단위. 레벨+경험치%/100 단위 근사라 높은 레벨일수록 실제보다 이르게 나옴)
- 자리만 둔 곳: 우리만의 점수 `data-slot="our-score"` (WP4), 장비 판정 `data-slot="equip-verdict"` (WP6)
- 모의 상세 원본 `fixtures/demo-detail.json` (넥슨 응답 필드 이름 그대로, 화면이 쓰는 필드만). 전투력과 유니온 레벨은 모의 방 멤버 기록으로 덮음
- 심볼과 헥사 코어는 `derive/symbols.ts` 의 `normalizeSymbols`, `normalizeHexa` 를 씀. V 코어 종류는 넥슨 글자 그대로 (2026-12 실측: 직업 코어, 강화 코어, 공용 코어)
- 아이콘 (장비, 링크 스킬, 심볼, 펫, 치장): 정리 값의 `icon` 은 넥슨 URL 로 캐시하고 응답 때 `routes/img.ts proxyIcons` 가 `/img/item/<해시>` 로 바꿈. 모의 원본에는 아이콘 없음

## 그림 대리 (`routes/img.ts`)

- `GET /img/<char|item|icon|art>/<해시32>`. CSP `img-src 'self'` 를 그대로 두고 넥슨 그림 (캐릭터 그림, 아이콘) 을 같은 출처로
- SSRF 방지: 클라이언트는 URL 을 주지 않는다. 서버가 넥슨 응답에서 본 URL 만 `registerImage` 로 등록 (https, 호스트 `open.api.nexon.com` 정확 일치, 포트와 계정 정보 없음, 2KB 이하). 등록부는 메모리 최근 4000개
- 받기: 리다이렉트 안 따라감, 200 만, png, gif, jpeg, webp 만 (svg 거절), 512KB 상한 (길이 머리글과 실제 몸통), 5초 시간 제한. 실패는 502
- 캐시에 없는 동작, 표정 변형을 새로 받는 것은 IP 마다 분당 20회 (`IMG_VARIANT_FETCHES_PER_MINUTE`), 넘으면 기본 그림으로 대신
- 첫 화면 그림: `icon` 은 티어 엠블럼 (`tft-regalia`) 과 챔피언 얼굴 (`tft-champion`), `art` 는 챔피언 큰 그림 (`champion/splash`). 모두 Data Dragon 의 정해진 경로 넷만 통과. `GET /img/scene/maple` 은 `MAPLE_ROOM_DATA/scene/maple.webp` (없으면 404)
- 디스크 캐시 `MAPLE_ROOM_DATA/img-cache/`, 7일, 합계 64MB와 2000개를 넘으면 오래된 것부터. 재시작 뒤 등록부가 비어도 디스크에 있는 그림은 서빙
- 캐릭터 그림: 갱신 때 basic 의 `character_image` 를 멤버 선택 필드 `image` 에 저장, 방 응답에는 `/img/char/<해시>` 만
- 롤체 프로필 아이콘: 추가할 때 바로, 그 뒤에는 갱신이 이름 확인과 같은 20시간 주기에 TFT-SUMMONER-V1 (kr, `by-puuid`) 로 `profileIconId` 를 받아 멤버 `profileIconId` 에 저장 (Riot 계량기는 기존 호출과 같은 길. 호출 몫이 다한 것만 갱신을 멈추고 다른 실패는 사진만 건너뜀). 같이 한 사람 목록의 사진도 같은 조회. 그림 주소는 Data Dragon `https://ddragon.leagueoflegends.com/cdn/<버전>/img/profileicon/<id>.png` 로 조립 (버전 = `api/versions.json` 첫 항목 하루 캐시, 못 받으면 `games/tft/ddragon.ts` 상수). 방 응답에는 `/img/icon/<해시>` 만. 허용은 (호스트 + 경로) 쌍: 넥슨 호스트 일치, 또는 `ddragon.leagueoflegends.com` 의 `/cdn/<숫자.숫자.숫자>/img/profileicon/<숫자>.png` 한 경로 (쿼리 없음). icon 종류는 동작과 표정 변형 없음
- 동작과 표정 (WP8e): `/img/char/<해시>?a=A02&e=E09`. 코드는 허용 목록만 (동작 A02, A04, A05, A07, 표정 E03, E09, E12, E13, E20, `public/js/face.js` 와 같음). 서버가 등록된 URL 에 `action`, `emotion` 을 붙인 URL 의 해시로 따로 캐시. 목록 밖 코드와 item 종류는 404

## 처음 쓰는 사람의 길 (온보딩, 2026-12-18)

목표: 링크를 받은 친구나 첫 화면에 온 사람이 5초 안에 무엇인지 알고, 폰으로 1분 안에 방 만들기, 닉네임 넣기, 보기 링크를 단톡방에 보내기까지. 코드 `public/js/onboard.js`, 모양 `public/css/onboarding.css` (`ob-` 접두), 시험 `src/screen-onboard.test.ts`

- 내 방 보관 (`js/myrooms.js`, 시험 `src/myrooms.test.ts`): 편집 링크로 방을 열면 `{code, editKey, name, savedAt}` 를 이 브라우저 localStorage `maple-room-mine` 에 저장 (한 목록, 최근 순, 10개). 서버로는 안 보냄 (방 요청의 `X-Edit-Key` 머리만). 보기 링크와 모의 방은 저장 안 함. 해시 없는 첫 화면은 방 만들기 위에 「내 방」 줄 (이름, N일 전, 누르면 편집 링크 열기, 「잊기」 로 이 기기에서 지움), 비면 안 보임. 다른 기기는 편집 링크 복사가 필요
- 없는 방의 이유 (`store.ts` 묘비, `routes/rooms.ts`, 시험 `src/room-tombstone.test.ts`): 정리 규칙 = 멤버 0명 + 생성 1일, 30일 안 열림, 14일 활동과 열람 없음, 60일 기록 변화 없음 (`sweep`/`retire`). 정리된 방은 상태 파일 `retired` (코드 -> 정리 시각, 90일, 500개, 선택 칸이라 옛 저장본도 읽힘) 에 묘비를 남김. `GET /api/rooms/:code` 없는 방은 404 `{error:'no_room', reason:'retired', retiredAt}` 또는 `reason:'unknown'`. `?check=1` 은 있으면 200 `{exists:true}` (열람 시각과 자동 갱신을 안 일으킴). 화면: 없는 방을 열면 첫 화면 위에 이유 (`missingText`), 내 방 목록에 있던 방이면 안내와 「지우기」, 「새 방 만들기」. 내 방 줄은 뒤에서 한 번씩 (최대 10, 자동 삭제 없음) 확인해 없는 방에 경고 아이콘 (`checkRooms`, `rowState`)
- 첫 화면 (`#start`). 시작하는 길이 예시보다 먼저 (사용자 2026-12-21 "화면에 예시 보는 거밖에 없네"): 내 방, 방 만들기, 받은 방 링크로 들어가기 (`roomPath`, 공유 글 통째로, 보기, 편집, 공유, 옛 주소, 코드만. 게임과 상세는 그대로, 잘린 편집 링크는 이유를 보임). 방 이름 칸과 세 단계는 `GET /api/rooms` 가 `{create:'open'}` 일 때만. 닫혀 있으면 방 링크로 들어가기만 보임. 관리 화면 주소와 운영 안내는 공개 파일과 응답에 안 씀 (`src/routes/static.test.ts` 가 막음). 한 문장 제목, 고른 게임 하나만의 예시 카드 (메이플 = 실제 `/api/demo/derived` 의 오늘 오른 경험치 순 셋, 롤토체스 = 모의 방이 없어 고정 예시), 메이플 예시 방 링크 (`#demo`). 제목과 안내 글은 게임 공통이고 게임 이름은 카드와 고르는 단추에만, 게임 고르기 (서버가 안 연 게임은 만들기 단추가 「지금은 만들 수 없음」), 방 이름 (비워도 됨, 기본 「친구방」) 과 주된 버튼 「방 만들기」 하나, 시즌 기본 시작일 한 줄 (`/api/demo/settings` 의 `defaultSeasonStart`, 바꾸기는 만든 뒤 관리 탭), 세 단계. 폰은 예시가 맨 아래, 넓은 화면 (900 이상) 은 두 칸
- 편집 링크 안내 칸 (`#onboard`, 방 머리 안. 셸이 `#room > section` 을 탭으로 옮기므로 section 이 아님): 맨 위 「이 주소는 내 편집 링크」 (이 브라우저에 저장했고 다른 기기는 복사, 나만), 1 닉네임 여러 개 붙여 넣기 (쉼표, 띄어쓰기, 줄바꿈, 대소문자 무시 중복 제거 `parseNicknames`), 2 보기 링크 보내기 (`/s/<코드>`, 폰은 `navigator.share`, 아니면 복사, 친구가 볼 순위 미리보기). 칸은 보여 줄 순위가 없는 빈 방, 넣는 중, 사용자가 연 동안만 앞에 나오고 (`userOpen`, 화면을 다시 열면 접힘, 저장 안 함), 친구가 있으면 접혀 순위가 첫 화면 (2026-12-20, 전엔 「다 했어요, 접기」 를 누르기 전까지 열려 있었음). 여는 곳은 방 머리 아이콘 「친구 추가」 (누르면 열고 닫음, 편집 링크에서만, 옆에 「기록 갱신」 아이콘). 머리의 닉네임 입력 줄, 「추가」 「갱신」 글자 버튼, 점선 「친구 더 넣기」 줄, 편집 링크 설명 문장은 상시 자리를 쓴다는 지적으로 뺌 (사용자 2026-12-20). 넣기에 실패한 이름이 있으면 고치도록 열린 채 둠. 빈 방 순위 카드의 「닉네임 추가」 는 같은 아이콘을 누른 것과 같음
  - 친구가 있는 방에서 여는 친구 추가 칸은 화면 위 팝업 (바깥 누르기, Esc, 닫기 단추로 닫음. 넣는 중에는 안 닫힘). 빈 방은 화면 안에 그대로. 디스코드 로그인 칸은 방 화면에서 머리 줄 오른쪽으로 옮겨감 (`session.js`)
- 여러 닉네임 추가는 서버를 바꾸지 않음: 기존 `POST .../members` 를 한 명씩 차례로. 앞 사람 과거 채우기로 방이 busy 면 방 상태를 2초마다 읽으며 기다렸다 보냄 (409 를 미리 안 받게, 최대 약 80초). 이름마다 상태 (들어옴, 이미 있음, 못 찾음, 형식 확인, 오늘 한도, 자리 없음, 실패) 와 그 줄의 풀이. 형식 밖 이름은 서버에 안 보냄 (넥슨 0회). 예산, 추가 몫, 키 없음이면 남은 이름은 보내지 않고 「오늘 한도」 로 입력 칸에 남김, 12명이 차면 「자리 없음」. 추가 몫과 실패 상한 없음 규칙은 그대로
- 보기 링크로 처음 온 친구에게 소개 띠 없음 (사용자 결정 2026-12-20, 바로 순위). 못 받은 지난 기록 안내 (`deferred`) 는 편집 링크에만
- 기록 첫날 (보이는 멤버 기록 날짜가 하루뿐, 모의 `#demo-day1` 포함): 안내 줄 없음. 머리 카드의 「기록 첫날」 글자만 (2026-12-20)
- 오류 문구 (`core.js ERR`): 무엇을 확인할지, 언제 다시 되는지 (예산과 추가 몫은 자정) 를 말함. 구역이 아닌 머리 쪽 그리기는 `core.js afterRender` 에 함수 하나를 넣어 구역 다음에 부름

## 공유 주소 (`routes/share.ts`, WP8e)

- `GET /s/<코드>`: 단톡방 미리보기 전용 HTML. `og:title` 은 사이트 이름 「KarmoGG」 만, `og:description` 없음 (방 이름, 닉네임, 오늘의 한 줄을 넣지 않음, 사용자 2026-12-18 결정). 그다음 `meta refresh` 로 `/#코드`. 방 주소는 # 뒤라 서버가 방을 몰라서 따로 둠
- 보기 링크와 같은 권한: 경로 조각은 코드 하나 (편집 키 자리 없음), 쓰기 405, 없는 코드와 형식 밖 코드 404, 숨긴 멤버 제외 (그림 막대), noindex (머리글과 meta)
- `GET /s/<코드>/og.png`: 1200x630 PNG 를 `node:zlib` 로 직접 만듦 (`src/og-png.ts`, 의존성 0). 글꼴 래스터가 없어 글자 없이 멤버 색 원과 시즌 증가 막대만. 절대 주소의 출처는 `MAPLE_ROOM_ORIGIN` (https 만), 없으면 `https://karmogg.mascari4615.com`
- 그림 캐시 (점검 8차 하4): `/s/<코드>` 의 og:image 는 `og.png?v=<판>` (판 = 방 묶음 열쇠와 설정 rev 의 sha256 앞 12자). 멤버 숨김, 갱신, 설정이 바뀌면 판이 바뀌어 새 미리보기는 새 주소를 받음. 지금 판 주소만 `public, max-age=600`, 판 없는 주소와 지난 판 주소는 `no-cache` (앞단 캐시에 숨긴 멤버 막대가 남지 않게). 그림은 서버 메모리 캐시라 다시 확인해도 비용이 작음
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
- 개발 단계 키 (하루 약 1000, 예산 900, 방 몫 36) 로는 20개 방 x 12명 x 6시간이 안 맞음 (2,880 > 900)

하루 예산 분배 (예산 900, 리뷰 4, 점검 6차 하1 반영)

- 예산 = 방 몫 (36 x 방 상한 20 = 720) + 상세 몫 90 (10%) + 멤버 추가 몫 90 (10%) = 900. 합이 예산을 넘지 않음 (`store-quota.test.ts`). 멤버 추가는 방 몫이 0 이어도 통과하는 길이라 따로 떼어 두고 (실패 상한은 두지 않음, 사용자 2026-12-18), 쓴 만큼 그 방 자신의 몫에는 세어 과거 채우기가 뒤로 밀리지만, 다른 방의 풀 여유는 깎지 않음 (그래서 실제 합은 900 보다 적을 수 있음)
- 전 분배 (방 38 x 20 + 상세 135 + 추가 180 = 1,075) 는 추가 몫이 분배 밖이라 늦게 열리는 방의 낮 갱신이나 상세가 `budget` 503 을 받을 수 있었음. 대가: 방 몫 38 -> 36 (12명 방 낮 실시간 여유 2 가 0), 방 하루 상세 27 -> 18, 전역 추가 180 -> 90 (12명 방 하루 약 둘)

  | 몫 | 비율 | 예산 900 | 예산 1,800 |
  | --- | --- | --- | --- |
  | 방 (방 하나, 상한 20개) | 나머지 / 20 | 36 (합 720) | 72 (합 1,440) |
  | 상세 (전체, 방 하나는 1/5) | 10% | 90 (방 18) | 180 (방 36) |
  | 멤버 추가 (전체, 방 하나는 48) | 10%, 최소 48 | 90 | 180 |
  | 합 | | 900 | 1,800 |

- 방 몫 풀: 방마다 보장 몫 36 은 그대로, 거기에 풀 720 - 다른 방들의 max(36, 쓴 양) 합 - 오늘 더 만들 수 있는 방 (하루 생성 상한 5, 방 상한 20 안) x 36 의 여유를 먼저 온 방이 더 씀 (`store.ts roomLimit`). 쓴 양은 멤버 추가 호출을 뺀 방 호출 (추가는 전용 몫 90 으로 따로 막혀 예산 합에 이미 들어 있음). 그날 정리된 방은 max(36, 쓴 양) 을 `retiredSpentToday` 로 이월해 풀에 계속 셈. 그래서 (남은 방 + 정리된 방) 의 max(36, 쓴 양) 합이 늘 720 이하라 방이 몇 개든, 방이 중간에 생기거나 정리돼도 방 몫 합 + 상세 + 추가 <= 예산 900 (`store-pool.test.ts`, 무작위 순서 포함). 주간 수집 문턱 (`weeklyReserve`) 은 보장 몫의 남은 양만 셈. 효과: 방 하나인 첫날 한도 576 (720 - 4 x 36), 4명 방 과거 30일 376회가 하루에 참 (전에는 36/일 = 약 11일). 방 20개면 방마다 36 이라 전과 같음. roomDailyCalls 만 준 시험 설정은 풀 없이 방 몫 그대로
- 매일 새벽 수집 (02:10 뒤) 은 어제 확정값이 먼저: 방 몫 36 에서 확정값 (멤버 x 3) 을 먼저 쓰고, 남는 만큼만 오늘 기록 (멤버 x 3) 몫으로 남김. 6명까지는 둘 다 들어가고, 7명부터는 낮 갱신의 오늘 기록이 그만큼 줄어듦 (12명 방은 확정값 36, 오늘 기록 몫 0 = 낮 실시간 0명). 지난 날 점은 늘 확정값이라 하루 증가, 오늘의 MVP, 메달이 갱신 시각에 안 흔들림
- 주간 계정 수집은 분배 밖에서 남는 것만: 남은 호출이 「오늘 남은 방 몫 합 + 오늘 더 만들 수 있는 방 (하루 생성 상한 5, 방 상한 20 안) 의 몫 + 남은 상세 몫 + 남은 멤버 추가 몫 (90) + 여유 12 (멤버 한 묶음)」 아래면 멈춤 (`store.weeklyReserve`). 그래서 주간이 도는 날에도 낮 갱신, 상세 탭, 멤버 추가가 전역 예산 (budget) 으로 굶지 않음
- 주간이 하루에 쓸 수 있는 최대 = 900 - 36 x (방 수 + 오늘 더 만들 수 있는 방 수) - 90 - 90 - 12. 주간 필요량 = 멤버 x 12회 (기본 6 + 8c 나머지 직업 순위, 공격대, 캐시 장비, 연무장 목록 4 + 새 리플레이 결과 최대 1 + 2차 B6 직업 1위 최대 1) 를 금~수 6일에 나눠 하루 평균 멤버 x 12 / 6 = 멤버 x 2. 직업 1위는 같은 주 같은 월드, 같은 직업이면 모든 방이 한 번만 불러 실제는 이보다 적음 (B22 코디는 이미 부르는 캐시 장비 응답이라 0)

| 방 수 (멤버 12명씩) | 방 몫 합 | 더 생길 방 몫 | 상세 + 추가 + 여유 | 주간이 하루에 쓸 수 있는 최대 | 주간 하루 필요 (평균) | 주간 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 (지금 운영) | 36 | 180 | 192 | 492 (41명) | 24 | 돎 |
| 5 | 180 | 180 | 192 | 348 (29명) | 120 | 돎 |
| 8 | 288 | 180 | 192 | 240 (20명) | 192 | 돎 |
| 9 | 324 | 180 | 192 | 204 (17명) | 216 | 조금씩 밀림 (직업 1위가 겹치면 맞음) |
| 10 | 360 | 180 | 192 | 168 (14명) | 240 | 밀림 |
| 12 | 432 | 180 | 192 | 96 (8명) | 288 | 밀림 (주 안에 못 받는 멤버 생김) |
| 14 | 504 | 180 | 192 | 24 (2명) | 336 | 거의 안 돎 |
| 15 이상 | 540 이상 | 180 이하 | 192 | 0 | 360 이상 | 안 돎 |

- 8c 나머지 (2026-12-18) 전 기본 6회 때는 1방 351 (58명) / 필요 12, 7방까지 돎이었음. 4~5회를 더해 7방부터 밀렸고, 점검 6차 하1 재분배 (상세, 추가 몫을 줄임) 뒤로 9방까지 돎. 2차 B6 직업 1위 (멤버당 최대 1) 를 더해 8방까지 돎 (2026-12-18). 방 수가 늘면 서비스 단계 키로 예산을 올리거나 8c 호출을 격주로 돌리는 것이 다음 수
- 위 표는 그날 방 몫을 다 쓰는 날 기준. 방 몫을 덜 쓴 방이 있어도 그 몫은 그날 끝까지 남겨 둠 (낮에 열릴 수 있음). 주간이 밀린 멤버는 그 주 안에 다음 날 다시 (`weeklyDue`)
- 서비스 단계 키로 예산을 올리면 방 몫이 같이 커져 12명 방도 확정값과 오늘 기록을 함께 받음 (예산 1,800 이면 방 몫 72 = 확정 36 + 오늘 기록 36, 시험 `src/collect/budget-fairness.test.ts`)

적응 규칙 (`src/derive/refresh-plan.ts`)

- 하루 갱신 횟수 = (방 몫 - 멤버 x 4) / (멤버 x 2), 최소 1
- 자동 갱신 간격 = 24시간 / 하루 갱신 횟수, 6시간 ~ 24시간
- 방 몫 36 에서: 2명 6시간, 4명 12시간, 6명 이상 24시간. 몫이 고정 비용에도 모자라면 24시간마다 이어서 받고 남은 날은 다음 날
- 서비스 단계 키로 바꾸면 환경 변수 `MAPLE_ROOM_DAILY_BUDGET` 하나만 올림 (저장소 변수, 다음 배포에 반영). 방 몫 = (예산 - 상세 10% - 추가 10%) / 방 상한이 따라감. 코드 기본값은 `src/collect/nexon.ts` 의 `NEXON_DAILY_LIMIT` 의 90%

오류와 순서

- 4xx = 데이터 없음 (생성 전 날 등), 다시 안 받음. 5xx, 네트워크, 시간 초과, 429 재시도 소진 = 일시 오류, 그 날짜는 못 받은 목록에 남아 다음 갱신이 다시 받음. 한 멤버에서 세 번 연달아면 그 멤버는 다음으로
- 모든 방이 넥슨 호출 한 줄 (전역 직렬 큐) 을 같이 씀. 호출 간격 250ms, 429 는 Retry-After (최대 10초) 뒤 최대 4번 (시도마다 예산 1). 주간 수집만 429 를 다시 부르지 않음
- 호출 수 저장 (`nexon-budget.json`) 이 실패하면 그 호출부터 그날 넥슨 호출을 멈춤. 시작 때 파일이 있는데 못 읽고 오늘 고친 파일이면 오늘은 다 쓴 것으로 (재시작 뒤 옛 수로 하루 한도를 넘지 않게, 점검 7차 하5)
- 갱신 결과 (`lastRun`: 끝난 시각, 일시 오류 수), 오늘 남은 몫 (`quotaLeft` 방, `budgetLeft` 전체), 자동 갱신 간격 (`autoRefreshMs`) 을 방 응답에 실음. 화면 머리 줄에 표시
- 신선도 (리뷰 5차 상2): 방 응답 `dataAt` = 기록을 받은 가장 늦은 시각 (수동 갱신 `refreshedAt`, 매일 수집 `lastRun.at`, 멤버 추가, 멤버 오늘 기록 중 최댓값. 매일 수집만 돈 방은 `refreshedAt` 이 0 이라 머리 시각은 이것으로). 멤버마다 `lastFetchedAt` (오늘 기록을 마지막으로 받은 시각, 없으면 null), 그 뒤 시작한 갱신이 끝났는데 이 멤버만 못 받았으면 `stale: true` (갱신 중이면 안 붙임). 그래서 「실시간」 점이 언제 값인지 화면이 「n시간 전」 으로 보일 수 있음. 실제 방의 12/18 실시간 점이 12/17 확정값과 같던 것은 멤버를 넣을 때 받은 값 (수동 갱신 없음, 자동 갱신은 추가 뒤 6~24시간) 이라 그 뒤 오른 레벨이 아직 안 들어온 것

화면 계산

- 조회 기간은 점 개수가 아니라 날짜 (방에서 가장 늦은 기록 날짜부터 거슬러). 그래프 가로축도 날짜
- 일일 성장은 전날 점과의 차이를 그 사이 일수로 나눈 평균. 최고 하루와 요일별 막대는 구멍 뒤 점 (여러 날 몰림) 을 뺌. 하루 평균 = 기간 성장 / 첫 기록과 끝 기록 사이 일수

로그와 그 밖

- 접근 로그 자리: 운영은 데이터 폴더 `access/access-<KST 날짜>.log`, 개발은 화면 출력. 보관 30일 (`src/retention.ts`, 시작 때와 한 시간마다). 깨진 저장본 (`*.json.corrupt-<ms>`) 과 nssm 이 나눈 옛 `stdout-*.log`, `stderr-*.log` 도 30일. 쓰는 중인 `stdout.log` 는 안 건드리므로, 처음 운영에 올릴 때 옛 접근 로그가 든 파일을 `nssm rotate karmo-maple-room` 으로 한 번 나눔. 시험 `src/retention.test.ts`
- 접근 로그 한 줄: 시각, 메서드, 가린 경로 (`/api/rooms/:code/...`, 방 코드는 보기 링크 비밀), 상태, ms, IP 가명 8자. 편집 키 (머리글), 닉네임 (본문), IP 원문, 방 코드는 안 남음. `/healthz`, 화면 파일은 안 남김
- IP 가명 = KST 날마다 (투표는 주마다) 바뀌는 열쇠의 HMAC (`src/daily-hmac.ts`). 평범한 해시는 IPv4 전수 대입으로 되돌려짐. 방 생성 (`store`), 쓰기 놀이 (`social`), 투표 (`votes`) 의 단위 열쇠 = HMAC(`MAPLE_ROOM_IP_SECRET`, `용도|단위`). 비밀이 서비스 환경 (레지스트리 `AppEnvironmentExtra`, SYSTEM 과 관리자만) 에만 있고 데이터 폴더에는 열쇠가 없어 폴더만 가진 사람은 가명을 되돌릴 수 없음. 같은 비밀이라 재시작해도 같은 날, 같은 주 안에서 같은 가명이고 하루, 한 주 상한 (IP 하루 생성 2, IP 마다 방 하루 새 기기 3, IP 마다 방 한 주 새 투표자 3과 /48 6) 이 배포마다 비워지지 않음 (점검 6차 중2). 비밀이 없으면 메모리 대체 값 (재시작하면 상한이 비워짐). 비밀 바꾸기: `gh secret set MAPLE_ROOM_IP_SECRET` 뒤 배포, 그날 (투표는 그 주) 상한이 한 번 비워짐. 비밀을 가진 사람은 지난 날 가명도 다시 계산할 수 있으나 저장본에는 이번 날, 이번 주 가명만 남음. 옛 열쇠 파일 `maple-room-keys.json` (7일치 열쇠를 폴더에 남겼음) 은 서버 시작 때 지움 (`removeLegacyKeyFile`, 종료 조건: MOIS2 에 파일이 없고 2027-01-18 이 지나면 함수와 호출 줄을 지움). 저장본에는 IP 원문과 평범한 해시가 없음. 접근 로그와 그림 대리 가명은 메모리 열쇠 그대로 (재시작하면 바뀜). 시험 `src/restart-limits.test.ts` (서버를 두 번 띄움, 비밀에서 같은 가명, 열쇠 파일 없음)
- 오류 로그에도 방 코드를 안 남김
- API 의 멤버 id 는 무작위 공개 id (ocid 와 무관). 새 방 코드는 36진 12자 (옛 10자도 유효)
- 방을 만든 직후 「주소창이 편집 링크」 안내
- 요청 시간 제한 10초, 너무 큰 본문은 413 뒤 연결 닫음, CSP `script-src 'self'` (인라인 스크립트 없음)

## 기간과 일수 (2026-12-18 정합)

- 시즌 몇째 날 = `derive/common.ts seasonDay(start, asOf, end)` 하나: 시작일이 1일째, 시작 전 0, 끝날이 있으면 끝날에서 멈춤. 머리 배지 D+N, 방 이어달리기 (기록 첫날 = 출발선이 1일째), 시즌 결산 일수 (시즌 시작일부터, 첫 기록이 늦어도), 클럽 시즌 일수가 다 이 값. 모의 방 (10/19~12/17) 은 어디서나 60. 시험 `src/routes/period.test.ts`.
- 기간 하나 = `src/period.ts periodOf(room, query)`. 방 기본 = 방 설정 시즌 (시작일 ~ min(끝날, 가장 늦은 기록)). 끝날 뒤 기록은 `clipRoom` 이 잘라 결투, 토너먼트, 리그, 기록, 짝, 결산, 클럽이 끝날 값에서 멈춤 (`today` 도 끝날)
- 보는 사람 기간: 읽기 API `/derived`, `/contests`, `/records`, `/recap`, `/insights`, `/clubs` 가 `?from=YYYY-MM-DD&to=YYYY-MM-DD` 를 받으면 그 기간을 시즌 자리에 씀 (방 설정은 안 바뀜, 쓰기 없음). 맞는 기간: 실제 날짜, from 이 방 첫 기록 이상, to 가 가장 늦은 기록 이하 (없으면 가장 늦은 기록), from <= to, 400일 이하. 틀리면 조용히 방 기본. 캐시 열쇠에 기간이 들어가고 방 기본 32칸, 보는 사람 기간 8칸을 따로 담음 (`src/period-cache.ts`, 공개 모의 경로로 기간을 바꿔 불러도 방 기본 결과가 안 밀림). `/s/`, `/votes`, `/social` (짝, 내기, 응원 판정) 은 늘 방 기본
- 응답 필드 `period: { from, to, days, source: 'room' | 'viewer' }` (위 일곱 경로 모두). 머리 배지 `season` 은 보는 사람 기간과 상관없이 방 시즌
- 가상 출발점 (시즌 캐릭터의 생성 전날 Lv.1) 은 첫 점이 Lv.200 이하일 때만 (`exp.ts VIRTUAL_START_MAX_LEVEL`). 생성일이 시즌 안인데 Lv.260 으로 시작하는 캐릭터 (월드 리프 등) 를 Lv.1 에서 오른 것으로 세지 않게. 기간 출발값은 `exp.ts periodBase` 하나 (기간 전날의 실제 점, 없으면 기간 안 첫 실제 점): 짝 퀘스트, 핸디캡, 결투 시드, 결산, 공동 목표가 씀
- 레벨 고지 도착: 첫 기록에서 이미 넘은 고지는 「기록 전」 (날짜 없음) 이고 착순 앞자리를 차지. 그래서 시즌 첫날 가짜 도착 소식이 없고, 기록 안 도착은 「방 n착」 에 먼저 넘은 사람 수가 들어감
- 우리만의 점수 「어제 대비」 는 어제도 점수가 보였을 때만 (기록 둘째 날은 비교 없음)
- 예상 날짜 (고지 사다리, 도달 예상, 레벨업 예상, 개인 목표) = `common.ts forecastDate`: 기준일과 같은 해면 「12/18」, 다른 해면 「27.12.18」. 사다리 칸 `dateText`, 상세 `eta.next.dateText`
- 경험치 글자 `formatExp`: 1만 미만 쉼표 그대로 (「8,228」), 1만 이상 만 정수 (「4,505만」), 1억 이상 억 정수 (「3,098억」), 1조 이상 유효 숫자 셋 (「4.28조」, 「42.8조」, 「428조」). 반올림이 단위를 넘으면 위 단위. 화면 `format.js eok` (입력은 억 단위 수) 와 글자까지 같음, 1만 미만 포함 (시험 `src/format-parity.test.ts`, 점검 7차 하1). 전투력 글자는 `formatPower` 하나 (화면 `big` 과 같은 규칙: 억 소수 둘째, 만 정수, 만 반올림이 1만만에 닿으면 「1억」). 칭호 「방 최고 전투력」 과 점수 분해 필요량 (올림) 이 씀 (점검 7차 중5)

## 모의 데이터

- `/#demo` 로 연다. 원본은 한 벌: `fixtures/demo-room.json` (6명 x 60일). 모든 모의 API (방, derived, records, votes, recap, social, clubs, 상세) 가 `routes/demo.ts demoSource` 하나로 읽음
- 변형 `#demo-day1` (마지막 1일), `#demo-day2` (마지막 2일), `#demo-empty` (멤버 없음). 화면은 모든 모의 요청에 `?v=` 를 붙이고 (`core.js demoUrl`), 서버는 그 창 밖의 장비 스냅샷, 투표 주, 응원, 예측, 목표, 내기를 뺌. 창 첫날에 장비 스냅샷이 없으면 그 전 마지막 것을 첫날 것으로 (실제 방도 첫 갱신 때 장비를 받으니). 시즌 시작일 = 창 첫날
- 6명 고정 예시: 꾸준형 (꾸준토끼, 터줏대감, 12/17 Lv.260 도착), 주말 몰아치기였다가 12/14 부터 잠수 (주말전사, 잠수 현상금. 주 합이 꾸준토끼와 비슷해 주말마다 앞서고 주 중반에 도로 밀림), 늘 1위인 Lv.266 (잠수함, 하루 2~4% 라 경험치로는 다른 사람과 비슷해 메달이 나뉨. 10/28 경험치 감소, 11/08 ~ 11/27 잠수, 11/28 컴백), 후반 역전 (늦깎이, 11/28 부터 몰아쳐 12/15 구경꾼, 12/17 주말전사를 넘음. 첫 화면 순위 화살표 ▲1, ▼1), 레벨 차이 큰 신규 (뉴비샛별), 오늘 만든 캐릭터 (오늘시작, 기록 하루뿐). 구경꾼 (구경만) 은 이삼일 하고 쉬기를 되풀이하고 마지막 날 몰아치기
- 레벨 기록 다시 만들기: `node fixtures/make-demo-room.ts` (꾸준토끼, 주말전사, 잠수함, 늦깎이, 구경꾼의 lv, rate 만. 고정 씨앗이라 몇 번 돌려도 같은 값. 날짜, 전투력, 유니온, 뉴비샛별, 오늘시작은 그대로)
- 상세 (`routes/demo-detail.ts`): `fixtures/demo-detail.json` 하나를 직업 칸 (`_classes`: 주스탯, 부스탯, 마법사, 오리진과 마스터리 코어, 5차 코어, 링크, 성별) 과 레벨, 전투력으로 고쳐 넥슨 응답 모양으로 만든 뒤 실제 정리 함수로. 문턱: 하이퍼 140, 아케인과 V 매트릭스 200, 헥사와 어센틱 260. 심볼 레벨은 캐릭터 레벨에서, 성장치는 필요치 아래. 아케인포스 = 심볼 합, 스타포스 = 장비 별 합. 장비 탭은 방 장비 비교와 같은 스냅샷
- 심볼, 헥사 일일 스냅샷도 같은 식으로 그날 레벨에서 만듦 (따로 된 파일 없음). 그래서 육각형, 시즌 첫날 카드, 상세가 같은 값. 시험 `src/routes/demo.test.ts`
- 공개 예시라 시험용 문장 (태그 이스케이프 등) 은 fixtures 에 두지 않고 단위 시험으로 (`src/screen-escape.test.ts`)
- 넥슨 호출 없음, 저장 파일에 안 씀, 닉네임 추가와 갱신 막힘. 화면 위에 「모의 데이터」 띠
- 시험이 이 파일의 패턴을 확인한다 (`src/app.test.ts` 모의 방 절)
- 계정: `fixtures/demo-account.json` (`days` = 멤버별 날짜별 계정 필드를 그날 점에 덧붙임, `weekly` = 주간 기록). 사건: 늦깎이 월드 리프와 해방 2 -> 3, 뉴비샛별 길드 가입과 6차 전직과 월드 순위 진입, 주말전사 길드 이동과 어빌 레전드리, 잠수함 월드 순위 312계단 상승, 꾸준토끼 인기도 +12 와 더 시드 최고층, 잠수함 7일 접속만. 붙이는 곳은 `routes/demo.ts demoSource` 안 `collect/weekly.ts attachDemoAccount` 한 줄. 주간 기록의 유니온 레벨은 파일에 없고 `alignDemoWeekly` 가 그 기록일 일일 점의 union 으로 채움 (점에 유니온이 없으면 유니온 칸 전부 null). 인기도는 주간 기록이 원본이고 상세 인기도 탭이 그 마지막 값을 씀. 그래서 서버 순위, 업적 레이스, 상세가 같은 값 (시험 `src/routes/demo.test.ts` 「모의 계정 값 한 원본」)
- 짝 퀘스트 실패: `fixtures/demo-pairs-fail.json` (가상 둘, 주 12/10~16, 성장 1일, 레벨업 합 1). `src/derive/social.test.ts` 가 읽음. 화면의 짝 구역은 이번 주와 지난 주만 보여 60일 모의 방의 실패 주 (11/05, 11/12) 는 안 보임
- 장비: `fixtures/demo-equipment.json` (멤버 id 별 날짜 스냅샷) 을 수집과 같은 쌓기 함수로 기록으로 만들어 붙임. 파괴 추정, 22성, 레전드리, 추옵, 재설정 하락, 상위 교체, 에디 등급 사건 포함. 다시 만들기 `node fixtures/equipment/make-demo.ts` (실제 응답 셋 `fixtures/equipment/{a,b,c}.json`, 닉네임 지움)

## 구조

서버 (`src/`, Node 타입 제거 실행, 빌드 없음)

- `server.ts` 진입. `app.ts` 라우트 목록을 순서대로 묻고 아무도 안 맡으면 404
- `http.ts` 라우트 공용 (보안 머리글, CSP, JSON 응답, 본문 4KB 상한)
- `routes/rooms.ts` 방 API, `routes/demo.ts` 모의 방, `routes/derived.ts` 파생 묶음 (`GET /api/rooms/:code/derived`, `GET /api/demo/derived`. 보기 링크로 읽기, 숨긴 멤버 제외, ocid 없음, 방 갱신 시각 기준 메모리 캐시. `app.ts` 목록에서 `roomsRoute` 보다 앞), `routes/votes.ts` 친구 투표 (`GET/POST /api/rooms/:code/votes`, `GET /api/demo/votes`. 공동 목표 값 `POST .../goal` 은 없어져 404 not_found), `routes/recap.ts` 결산 (`GET /api/rooms/:code/recap`, `/api/demo/recap`). 둘 다 `roomsRoute` 보다 앞, `routes/static.ts` 셸과 `public/js`, `public/css`, `public/fonts` 파일 (빌드 id 경로 `/v/<id>/`), robots.txt, `routes/img.ts` 넥슨 그림 대리, `routes/health.ts` 헬스 체크
- `votes.ts` 투표 저장소 (방 저장본과 별도 파일, 임시 파일 뒤 rename, 속도 제한, 없어진 방 정리)
- `store.ts` 방 저장소 (방 20개, 멤버 12명, 편집 키 해시, 숨김, 자동 갱신 판정, 과거 30일 거슬러 채우기, 갱신 간격 60초, 방별 잠금, 임시 파일 뒤 rename)
- `collect/` 넥슨 수집. `collect/nexon.ts` 클라이언트 (호출 간격, 429 재시도, 10초 시간 제한, 하루 호출 예산)
- `derive/` 파생 계산. 기록에서 다시 만들 수 있는 값, 저장 안 함. 순수 함수, 같은 자리 `<이름>.test.ts`
  - `progress.ts` 레벨+경험치%, 순위 순서
  - `refresh-plan.ts` 방 몫에 맞춘 자동 갱신 간격
  - `common.ts` 입력 모델 (`MemberInput`, `DayPoint`), KST 날짜 산술, `seasonDay`, `forecastDate`, `formatExp` (4.28조, 4,567억, 1만)
  - `exp.ts` + `exp-table.json` 레벨별 필요 경험치 표, 총 경험치 T (BigInt), 멤버 트랙 (구멍 보간, 시즌 캐릭터 가상 출발점), 비교 문장, 추월과 도달 예상. 표 정본은 memo `projects/maple-room/data/exp-table/exp-table.json` (사본, 해시 같아야 함)
  - `titles.ts` 칭호, 메달판, 순위 시계열, 추월, 레벨 고지 도착 순서, 구간 기록, 내 최고 하루
  - `room.ts` 오늘의 한 줄, 방 이어달리기, 주간 보스, 도달 예상
  - `hexagon.ts` 육각형 6축, `score.ts` 우리만의 점수와 단풍 6등급, `news.ts` 소식 피드, `symbols.ts` 심볼과 헥사 스냅샷 정규화
  - `vote.ts` 투표 창, 주간 MVP, 판정과 예언자판. `recap.ts` 이번 주, 지난 주, 시즌 결산
  - `bundle.ts` 위 계산을 묶어 `/derived` 응답 하나로 (BigInt 는 10진 문자열, 표시 글자는 `*Text`). 시즌 시작일 기본 `SEASON_START` 2026-12-17 (실제 방은 방 설정 `room-settings.ts seasonOf`, 끝날은 `seasonEnd`), 모의 방은 기록 첫날 (변형은 창 첫날)
  - `test-helpers.ts` 시험 전용 (모의 방, `fixtures/nexon/` 넥슨 원본 응답)
- 장비 (WP6): `collect/equipment.ts` 가 방 갱신 때 멤버마다 item-equipment 를 하루 1회 (어제 확정값, 새벽 2시 뒤, 남은 호출 150 이상일 때) 불러 `Member.equipment` 에 쌓음. `derive/items.ts` 판정 (직업 주스탯 표 48직업, 좋은 잠재 문턱 레전드리 27, 유니크 18, 에픽 12), `derive/equipment-news.ts` 저장 형식 (최근 이틀 정규화 스냅샷, 옛날은 바뀐 날 슬롯 요약, 소식 30일, 비교 카드). 방 응답에는 소식과 카드만 실음. 예외로 소식은 감지한 날 문장으로 저장 (요약만 남은 날은 다시 감지 못 함)
- 심볼, 헥사 (WP8a): `collect/snapshot.ts` 가 장비 뒤에 멤버마다 symbol-equipment, hexamatrix 를 하루 1회 (2회 호출, 어제 확정값, 새벽 2시 뒤, 남은 호출 250 이상이고 방 몫 2회 이상일 때) 불러 `Member.snapshots` 에 정규화본으로 쌓음 (최근 35일 + 처음 받은 하나). 방 응답에는 안 실음. `/derived`, `/records` 가 계산 전에 그날 점에 `symbols`, `hexa` 로 붙여 육각형 심볼, 헥사 축, 시즌 첫날 카드, 심볼 소식, 칭호가 읽음. 모의 방은 `routes/demo.ts` 가 상세와 같은 식으로 만듦
- basic 계정 필드 (WP8a): 하루 점에 `acc` (최근 7일 접속), `lib` (해방 단계), `clv` (전직 차수), `guild`, `world` 를 남김. 추가 호출 0, 옛 저장본은 없음
- 계정 소식 (WP8a): `derive/account-news.ts` 가 그 필드로 해방 단계 증가 (감소는 무시), 길드 가입, 탈퇴 (빈 문자열), 이동, 월드 리프, 6차 전직 (5 -> 6), 생성 100일과 n주년 (방 첫 기록 뒤만) 을 만들고, 주간 계정 사건 (`derive/ranking.ts weeklyNews`: 월드 순위 100계단 상승과 진입, 어빌 레전드리, 업적 등급, 인기도 +10, 더 시드 최고층. 월드 리프한 주는 순위 비교 안 함) 과 함께 `bundle.ts` 가 `newsFeed` 의 `extra` 로 소식 피드에 섞음. 필드가 없는 점은 건너뛰고 앞의 값과 비교
- 주간 계정 수집 (WP8c): `collect/weekly.ts` 가 매일 수집이 모든 방을 끝낸 뒤 (`daily-run.ts` 의 한 줄) 멤버마다 주 1회 ranking/overall (월드), ranking/union, ranking/achievement, ranking/theseed, character/popularity, character/ability 6회 + 8c 나머지 (아래) 4회, 새 연무장 리플레이면 1회 더, 2차 B6 직업 1위 1회 (같은 주 같은 월드, 같은 직업은 모든 방이 한 번만) (최대 12, `WEEKLY_CALLS_PER_MEMBER`). 우선순위 맨 뒤: 전역 남은 호출이 `store.weeklyReserve()` (위 「하루 예산 분배」) + 12 아래면 그날 멈춤, 방 몫은 안 씀. 주 = 목요일 시작, 멤버마다 주 안 요일 (금~수, 목요일은 어제 값이 지난 주라 안 씀) 을 id 해시로 고정 (몰림 방지), 그 요일이 지나도 못 받았으면 그 주 안에 다음 날 다시. 같은 주 두 번 안 부름, 일시 오류는 그 주 2번까지. 키 없는 서버는 안 돎. 문턱은 멤버 시작 전에만 봄. 주간 호출은 429 를 다시 부르지 않아 (`client.get` attempts 1) 멤버 하나가 12회를 못 넘음 (429 는 그 주 일시 오류 수에 셈). 순위 API date 는 그제 (`rd`), 캐릭터 API 는 어제 (`d`). 옛 기록은 `routes/account.ts` 가 rd = d 의 전날로 채움. 종료 신호 때는 지금 멤버를 마치고 (10초 안) 그 값까지 저장한 뒤 끝냄 (`server.ts`). 순위 밖 = null. `Member.weekly` 에 최근 8주 (방 응답에는 안 실음). 서버 로그 `[maple-room] 주간 계정 <날짜>: 멤버 N명, 넥슨 호출 M회`
- 계정 묶음 API (`routes/account.ts`): `GET /api/rooms/:code/account`, `/api/demo/account` = 심볼 숙제 격자 (`derive/homework.ts`, 마지막 스냅샷과 바로 전날 비교, 없으면 unknown), 주간 카드와 판 (`derive/ranking.ts weeklyView`, 이번 주 기록 여부), 장비 전당 (`derive/hall.ts`, WP6 `equipment` 의 card, news 만 읽음: 부위별 최고 별과 주인, 별 합, 22성, 레전드리, 큐브 흔적 = 최근 30일 잠재와 에디 사건 수). 보기 링크로 읽기, 숨긴 멤버 제외, 공개 id
- 8c 나머지 (2026-12-18, `derive/weekly-extra.ts`, 구역 `jobplay` 경쟁 탭 「직업」): 주간 계정 수집이 멤버마다 4회 더 부름 (넥슨 필드는 공식 문서 yaml `openapi.nexon.com/static/api/maplestory/{18,15,14,59}_ko_*.yaml` 로 확인, 실측 7회). 계정 묶음 응답 `extra = { jobRank, alts, fashion, practice }`
  - 직업 순위 (6): ranking/overall 에 world_name + class + ocid (그제). class 인자는 월드 순위 줄의 `class_name`, `sub_class_name` (탐험가 「마법사-비숍」, 단일 직업은 sub 가 빈 문자열이라 「아란-전체 전직」, 실측), 줄이 없으면 basic 직업 이름으로 문서 enum 표 (`RANKING_CLASSES`) 에서 찾음. 빈 배열 (순위 밖이거나 그날 집계 전) 은 null 로 저장하고 화면은 같은 월드, 같은 직업의 지난 값을 「지난 기록」 으로. 10, 50, 100위 안에 새로 들면 소식 줄
  - 본캐 부캐 (16): user/union-raider `union_block[].block_class, block_level` (어제) 을 블록 수, 레벨 합, 가장 높은 블록, 직업 목록으로 줄여 저장. 가장 높은 블록이 이 캐릭터보다 높으면 부캐 (같은 직업 한 레벨 차이는 날짜 어긋남으로 보고 자신). 부캐 성장 = 앞 주 대비 블록 합 증가 - 본인 레벨 증가, 5 이상이거나 새 직업 블록이면 「부캐 키우는 중」. 공격대 두 주가 없으면 일일 점의 유니온 레벨 7일 증가로 근사 (호출 0)
  - 패션왕 (8): character/cashitem-equipment `cash_item_equipment_base[].cash_item_name` (어제, 장착 중) 의 이름 집합. 매일 수집과 상세 치장 탭 (열 때만) 은 주간에 쓸 값이 없어 주간 1회 추가. 앞 주와 다른 주 수가 최근 8주 중 가장 많은 사람 (동점 모두). 주 단위라 같은 주 안 여러 번 갈아입은 것은 한 번
  - 연무장 (58, 수련장): battle-practice/replay-id (등록 안 한 캐릭터는 400 = 없음, 실측) 에서 기간 번호, 등록일이 가장 늦은 리플레이. 저장된 것과 id 가 다를 때만 result 1회 (`total_dps`, `total_play_time`, `skill_statistic[].damage_percent` 상위 셋). 리플레이 id 는 서버 전용 (계정 응답 전에 지움)
  - 모의 방: `fixtures/demo-8c.json` (멤버 id -> 주 -> 덧붙일 필드) 을 `attachDemoAccount` 가 같은 주 기록에 합침. 꾸준토끼 비숍 10위 안 진입, 주말전사 50위 안 진입과 패션왕, 잠수함 100위 안 진입과 부캐 키우는 중 (새 직업), 늦깎이 부캐 (본캐 아크 Lv.278), 뉴비샛별 빈 응답 주 (지난 기록), 연무장 셋
- 매일 자동 수집 (WP8a): `collect/daily-run.ts` 가 KST 02:10 뒤 하루 한 번 모든 방을 오늘 기록이 오래된 순으로 돌며 `store.runDaily`: 어제 확정값, 장비, 심볼과 헥사 (실시간 호출 없음, 어제 확정값을 먼저 받고 남는 방 몫에서 오늘 기록 몫 (멤버당 3회) 을 남김, 지난 날 채우기는 방을 열 때). 마지막 실행 날짜와 끝낸 방은 `data/maple-room-daily.json`, 재시작해도 같은 날 다시 안 돌고 종료로 멈춘 날은 남은 방만 이어서. 전역 예산이 다하면 그날 멈춤. 서버 로그 `[maple-room] 매일 수집 <날짜>: 방 N개, 넥슨 호출 M회`

화면 (`public/`, 빌드 없는 ES 모듈)

- `js/home.js` (붙이기, 누르기), `js/home-view.js` (글 만들기, DOM 없음), `css/home.css` (`h-` 접두, 방 머리 포함) 방 첫 화면. 방 주소를 열면 이 화면. 캐릭터 상세 `/m/` 은 옛 구역 화면 위에 뜨고, 닫으면 열었던 쪽으로 돌아감. 첫 화면에서는 구역을 안 그려 구역용 묶음도 안 부름
- 「우리」 화면 = 게임을 안 고른 방 주소 (`#코드`, `core.isUs`). 친구가 없는 방과 모의 방은 전처럼 게임 첫 화면. 게임 화면은 `#코드/g/<게임>`
  - `js/us-view.js` (글, 시험 `src/screen-us.test.ts`), `js/us.js` (받기와 쓰기), `css/us.css` (`u-` 접두). 재료 `GET /api/rooms/:code/crew` = `src/crew.ts` (순수, 시험 `src/crew.test.ts`)
  - 기간은 최근 7일이나 달 (`#코드?p=YYYY-MM`, API `?p=`). 위부터 친구마다 가장 오래 한 게임의 그림 칸, 이야깃거리, 큰 숫자 넷, 게임마다 한 사람끼리의 순위 (`src/crew-period.ts`), 그 아래 상, 소식 (주만), 판 시각. 게임 점수를 하나로 환산하지 않음
  - 가장 오래 한 게임은 시간으로 고름. 메이플, 롤토체스, 로아는 시간 기록이 없어 어림 (`crew-period.ts`). 메달은 게임마다 그날 가장 잘한 한 명, 오늘은 뺌
  - 지난 기록 (`src/history.ts`): 방 상태에서 밀려나는 롤, 롤토체스 판과 스팀 날짜를 한 시간마다 달 파일에 합침. 깨진 파일은 덮어쓰지 않음. 진행 중인 달은 7일째부터 지난달 같은 날까지와 견줌. 시험 `src/crew-period.test.ts`
  - 소식 반응 (`POST /crew/react`, `social.ts REACTIONS` 순번) 과 익명 댓글 (`POST /crew/comment`, 60자, 이름을 받지 않음). 저장 키 `코드~crew`. 소식의 것은 7일, 이야깃거리의 것은 방이 있는 동안 (방마다 오래된 것 1000개까지). 지우기는 단 기기 또는 편집 링크
  - 이야깃거리와 명장면: `src/crew-stories.ts` (순수, 시험 `src/crew-stories.test.ts`), `js/story-view.js` (글, 시험 `src/screen-story.test.ts`), `css/story.css` (`s-` 접두). 남긴 기록 전체에서 셈
    - 이야깃거리: 방 기록을 깬 판, 맞대결 뒤집힘, 연승, 추월, 오랜만에 켠 스팀 게임, 흑역사. 기준을 못 넘으면 있는 만큼만 보임. 「보내기」 는 편집 키 없는 주소를 복사 (`?s=<이야깃거리>&t=<보던 날>`, 새 기록에 밀려나도 열림)
    - 명장면: 친구 칸을 누르면 `#코드?who=<멤버>` (`&p=week` 나 달, 없으면 전체). `GET /crew/who?id=`
    - 흑역사 끄기 (`POST /crew/quiet`, `Room.quiet`) 는 본인 확인한 계정만. 끄면 본인에게만 보이고 이야깃거리에서도 빠짐
  - 카드 상세: `src/deep.ts` (순수, 시험 `src/deep.test.ts`), `js/deep-view.js` (글, 시험 `src/screen-deep.test.ts`), `js/deep.js` (받기와 이동), `css/deep.css` (`dp-` 접두). `GET /crew/deep`
    - 주소 `#코드/g/<게임>?deep=<멤버>` 뒤에 조건: `t` 기간 (`w`, `m`, `s` 롤토체스 시즌, `YYYY-MM`), `q` 종류, `f` 같은 편이나 견줄 친구, `c` 챔피언이나 스팀 게임, `h` 시간대, `y` 요일. 링크로 보내면 그 조건 그대로 열림
    - 카드에서 여는 링크는 `deepHash`, `deepLink` (`dp-card` 는 카드 전체, `dp-row` 는 이름). 카드 안의 단추는 그 위에 있어야 함. 모의 방은 기록이 없어 링크도 없음
    - 롤과 롤토체스는 판, 메이플과 스팀과 로아는 날짜 단위. 친구 평균은 같은 조건으로 다섯 판 넘게 한 친구끼리
  - 게임 하나의 기간 (`#코드/g/<게임>?p=week|YYYY-MM|s`, API `/crew?g=<게임>&p=`): `src/game-period.ts` (순수, 시험 `src/game-period.test.ts`), `js/when-view.js` (글, 시험 `src/screen-when.test.ts`), `css/when.css` (`w-` 접두). 받기와 댓글은 「우리」 와 같은 `js/us.js`
    - 게임 홈 오른쪽 위의 「지금, 주, 달」. 메이플 (방 설정의 시즌 첫날) 과 롤토체스 (받은 판의 가장 새 시즌) 는 「시즌」 도. 고른 달은 게임을 옮겨도 그대로
    - 순위는 카드 상세와 같은 셈이라 눌러 들어가도 같은 값. 앞 기간과는 같은 날수끼리, 그 앞부터 기록이 있는 친구만 견줌
  - 덜 쓰는 고르기 (판 종류, 사람별, 서버, 내 계정 확인) 는 단추 하나 뒤 (`home-view.js filters`)
- `js/all-view.js` (글 만들기, DOM 없음, 시험 `src/screen-all.test.ts`), `css/all.css` (`a-` 접두) 기록 네 쪽과 방 화면 탭 줄 (`nav`: 홈, 네 쪽. 옛 화면은 방 아래 「방 설정과 옛 기록」 링크 = 옛 구역 화면 `/all/more`). 주소 `/all/<쪽>`: `recent` (롤토체스 최근 20판, 메이플 날마다), `board` 순위표, `games` (롤토체스 같이한 판. 메이플 소식은 날마다 쪽 아래), `versus` 맞대결 (메이플은 비교: 승패 없이 총 경험치 차이). 쪽이 없으면 `recent`. 그리기와 누르기는 `home.js`. 아래 구역과 탭은 전부 「그 밖의 기록」 (`/all/more`)
- `js/challengers.js` (값과 출처), `js/challengers-view.js` (글 만들기, 시험 `src/screen-challengers.test.ts`), `css/challengers.css` (`c-` 접두) 메이플 「챌섭」 쪽, 주소 `/all/guide`. 친구가 없는 방에도 보임. 다음 시즌에는 `challengers.js` 만 바꿈. 조사 원본은 memo `projects/maple-room/challengers-guide-20261224.md`
- 비랭크 판 (일반, 초고속, 더블업, 그 밖은 「기타」) 은 같이한 판에만 셈. 화면에서 종류별로 거름 (`ofKind`, `kindSwitch`, 전체 전적과 같이 한 판 모두. 티어는 랭크). 서버를 켜면 덜 받은 방을 이어 받음 (`resumeRecent`)
- 최근 40판 밖의 같이 한 판: 멤버마다 판 번호를 끝까지 (최대 1000) 받아 두고 (`recent.ids`, 처음 한 번) 이번 시즌의 모르는 판을 방 순서대로 한 사람씩 끝까지 받음 (그 안에서는 같이 한 판부터). 다 받은 사람은 건너뛰고, 서버를 다시 켜도 남은 판부터 이어 받음. 랭크, 비랭크 각 1000판까지 남기고 챔피언은 최신 50판만. 방 몫 3000, 전역 10000 (`RIOT_DAILY_CAP`), 사용할 몫 300 은 남김
- 받은 판 상세는 `<데이터>/tft-matches/<판 번호>.json` (`tft-match-store.ts`). 다시 받지 않음 (`recent.casual`, `TFT_CASUAL_QUEUES`). 더블업 등수는 팀 등수라 평균에 안 섞음. 개인 기록과 순위는 랭크만
- 롤토체스 「전체 전적 | 같이 한 판」 전환 (`home-view.js` `scoped`, `modeSwitch`): 같이 한 판 = 보이는 멤버 둘 이상이 들어간 판의 등수만으로 순위 줄, 최근, 순위표를 다시 셈. 멤버가 둘 미만이면 전환 없음. 순위 줄 그림은 프로필 사진이고 티어 문장은 티어 글자 앞 작은 그림
  - 롤토체스: 고른 친구의 챔피언 큰 그림 옆에 순위 (줄마다 최근 10판 띠, 10판 이상이면 칭호 하나), 아래에 마지막으로 같이한 판 (지난 판은 눌러 펼침) 과 같은 판에서 누가 위였나 (5판 미만은 흐림). 방 응답의 `tft` 만으로 그림
  - 같은 사람 묶기 (`src/people.ts`, `js/people.js`, 편집 링크): 메이플 캐릭터와 라이엇 계정을 한 사람으로. 넥슨은 남의 계정 캐릭터 목록을 안 줘서 손으로 묶고, 유니온 챔피언의 캐릭터 이름만 추천 (`/alts`, 호출 1). 「사람별」 (`byPerson`) = 묶음에서 순위가 가장 높은 캐릭터 하나, 롤토체스는 계정들의 판을 합침
  - 라이엇 계정 본인 확인 (`src/claims.ts`, `js/claim.js`, 디스코드 로그인): 지정한 기본 아이콘으로 바꿨는지 Summoner 조회로 확인. 공식 로그인 (RSO) 은 운영 키 전용. 넥슨은 로그인 연동이 지정 제작자 전용이고 남의 API 키 이용이 약관 제5조로 금지라 없음
  - 메이플 「전체 | 챌린저스 | 본서버」 (`byRealm`, 멤버의 `world`): 둘 다 있는 방에만 단추. 모든 쪽이 고른 서버끼리 셈
  - 메이플 재미 카드 두 장 (`js/fun-cards.js`, 순위와 카드 넷 사이): 왼쪽 한 사람 = 오늘의 칭호, 오른쪽 두 사람 = 성장 궁합 (닮은꼴 70% 이상, 엇갈린 사이 40% 미만), 함께 오른 날 (3일부터), 같은 날 레벨업 (최근 4주 2일부터). 날짜로 하나씩 돌고 누르면 다음 것. 오늘 1등과 순위 1위, 셋 이상이 받은 칭호, 같은 사람의 캐릭터끼리는 뺌. 말할 것이 없거나 첫날이면 카드 없음. 두 사람 값은 `/derived` 의 `duo` (`src/derive/duo.ts`, 메이플만). 시험 `src/screen-fun.test.ts`
  - 라이엇 계정은 하나: 롤토체스나 롤 한쪽에 넣으면 다른 쪽도 뒤에서 찾아 넣음 (`store.ts` `linkRiot`, 기록이 없으면 일주일 뒤 다시). 「우리」 는 라이엇 ID 가 같으면 한 사람으로 셈
  - 스팀 친구 추천: 친구 추가에서 스팀을 고르면 방 멤버의 공개 친구 목록 (`steam-friends`, 여럿과 친구인 사람 먼저)
  - 롤토체스, 롤, 스팀 재미 카드 (`js/fun-games.js`, 틀은 `fun-cards.js` 의 `cardRow`): 방 응답에 이미 있는 판과 시간만 씀. 한 사람 = 순방 행진, 연승, 한 우물, 수집가 등. 두 사람 = 라이벌, 승리 콤비, 적으로 만난 사이, 요즘 같은 게임 등. 문턱은 파일 안. 시험 `src/screen-fun-games.test.ts`
  - 메이플: 마을에 선 고른 친구 (처음은 1위, 오늘 1등이면 증가량 말풍선) 옆에 순위 (줄마다 최근 5일 하루 등수, 위와의 격차), 아래 카드 넷 = 오늘 얻은 경험치, 바로 위와의 격차 (최근 7일 새 벌어짐, 좁혀짐. RPG 라 승패로 안 셈, 사용자 2026-12-23), 목표 레벨 먼저 찍기, 시즌 달리기. 파생 묶음이 오기 전에는 뼈대, 실패면 다시 받기
  - 첫 로딩과 실패는 `core.js boot`, 친구 없는 방은 `onboard.js` 칸 (보기 링크는 흐린 순위 자리)
- `index.html` 셸. 방 머리 (이름, 게임 탭, 추가, 갱신, 링크 아이콘), 아래쪽 기준 시각과 남은 조회, 오늘 1등 머리 카드 자리 `#headline`, 붙는 탭 바 `#tabs`, 새 방 만들기
- `css/tokens.css` 디자인 토큰 (색, 글자, 간격, 모서리). `css/app.css` 공용 클래스
- `js/shell.js` 화면 뼈대. 머리 카드와 순위 (`data-group="home"`) 는 옆 기둥, 나머지 구역은 탭 (경쟁, 주간, 기록, 성장, 소식, 장비, 관리) 과 탭 안 하위 칩 (`#subtabs`) 으로 한 번에 한 칩만. 배치 정본은 `LAYOUT` (구역 id 나 data-tab -> [탭, 칩]). 넓은 화면 (1080 이상) 은 왼쪽 머리 카드 + 순위 (붙어 따라옴), 오른쪽 탭 + 칩 + 구역. 폰은 머리 카드, 탭 바, 칩 줄, 순위, 구역 순으로 쌓고 순위는 경쟁 > 오늘에서만 크게, 나머지는 멤버 칸 띠. 탭과 칩을 누를 때마다 history 항목 (같은 주소, 상태만) 을 쌓아 뒤로, 앞으로 가기로 되돌림. 고르면 그 자리에서 `render()` (숨은 동안 폭 0 이던 그래프를 실제 폭으로)
- `js/format.js` 숫자와 날짜 형식 한 곳 (`num` 쉼표 정수, `eok` 억 단위 축, `exp` 경험치 원값 (10진 문자열) 을 「901억」, `big` 전투력, `lv` 「Lv.266 79.23%」, `md` 「12/7」, `clock` KST 「12/17 21:00」, `tidy` 서버 문장의 `->` 를 `→` 로, 네 자리 넘는 맨 정수에 쉼표). 구역은 여기서만 가져다 씀. `src/screen-format.test.ts` 가 시험
- `js/main.js` 진입. 머리 줄 버튼을 잇고 라우팅 시작. 옛 구역 (`sections/*`) 은 옛 화면이나 상세에 들어갈 때만 받고, 실패하면 다시 받기 (2026-12-24)
- `js/core.js` 상태, API 호출, 라우팅, 이스케이프, 구역 그리기 순서
- `js/chart.js` SVG 꺾은선 공용 (날짜 가로축, 눈금, 빈 값 끊기)
- `js/dates.js` 날짜 계산 공용 (기간 자르기, 구멍 평균). DOM 없음, `src/screen-dates.test.ts` 가 시험
- `js/sections/index.js` 구역 등록 목록 (한 줄에 하나, 화면 위에서 아래 순서)
- `js/sections/<구역>.js` 구역 하나 = `{ html, render(ctx) }`. 지금 weekboard (이번 주 판), headline, rank, detail, race, badges, score, boss, vote, charts, rankmove, rival, hexagon, feed, table, weekday, equipment, recap, manage 와 계정 구역 homework, server, trophy, hall
- `js/account.js` 계정 묶음 (`/account`) 받기와 보관. 모양은 `css/sections/account.css` (`ac-` 접두)
- `js/play.js` 투표 묶음 (`/votes`) 과 결산 (`/recap`) 받기, 기기 투표 토큰. 모양은 `css/sections/play.css` (`pl-` 접두)
- `js/derived.js` 파생 묶음 (`/derived`) 받기와 보관, 파생 구역 공용 도구 (사람 표시, 고르기 칩). 모양은 `css/sections/derived.css` (`dv-` 접두)

## 디자인 규칙

다크가 기본, 폰 (375 폭) 우선. 값은 `css/tokens.css` 변수만 쓰고 색과 크기를 직접 적지 않는다.

- 롤과 스팀 (`src/games/lol.ts`, `src/games/steam.ts`, 공통 면 `src/games/play.ts`, 화면 `js/lol-view.js`, `js/steam-view.js`, `css/plays.css`). 키가 없으면 탭과 고르기에서 안 보임
  - 롤: 추가와 갱신은 티어와 판 목록만, 판 상세는 뒤에서 한 사람씩 끝까지 (`store.ts fillPlay`, 한 사람 300판). 상세는 `lol-matches` 에 남겨 같이 한 친구가 다시 안 받음. 추가 권한은 롤토체스와 같음 (개인 키). 증바람 (큐 2400) 은 라이엇이 비공개
    - 남기는 값: 참가자의 숫자 전부와 도전 과제 숫자. 핑은 2026-12-24 부터이고, 그 전 판은 새 판을 다 받은 뒤 한 번만 다시 받음 (`LolGame.pg`)
  - 나다운 숫자와 언제 끊나 (롤, 롤토체스): 판마다 잰 값 (`LolGame.y` 는 `src/games/lol/style.ts`, 롤토체스 `y` 는 `tft.ts checkGame`) 을 `src/derive/style.ts` 가 사람마다 평균과 흩어진 정도로, 화면 `public/js/style-view.js` 가 보이는 친구끼리 견줌. 20판부터, 우연이 아닐 만큼 다른 것만 최대 셋. 승률은 사람의 특징이 아니라 안 씀 (memo `projects/maple-room/mirror-research-20261224.md`)
  - 스팀 (`steam-home.ts steamStyleOf`, 10시간부터) 과 메이플 (`style-view.js mapleStyles`, 최근 28일 중 14일부터, 오늘은 뺌) 도 같은 칸. 롤과 롤토체스는 40판부터 「예전과 달라진 것」 (`style.ts shiftOf`) 과 「누구와 있을 때」 (`companyOf`) 가 붙음
  - 디스코드 게임 기록: 내 설정 (머리의 톱니바퀴, `js/settings.js`) 에서 계정마다 끔 (기본), 나만 보기, 친구에게 공개. `src/discord-plays.ts`, `src/routes/discord.ts` (GET, POST `/api/discord`). 기록은 벼루 봇 (`apps/discord-bots/apps/karmolab-bot/src/services/karmogg-plays.ts`, `karmogg-plays-link.ts`) 이 적고 데이터 폴더의 `discord/` 로 주고받음: `settings.json` 은 여기만, `plays.json` 은 봇만 씀. 끄면 봇이 1분 안에 지우고, 백업하지 않음. 디스코드 개발자 포털의 Presence Intent 가 켜져 있어야 받음 (꺼져 있으면 봇은 5분마다 확인만)
  - 얼마나 아나와 판에 남기는 한 줄: `src/routes/know.ts` (GET `/api/rooms/:code/know?game=`, POST `/know/guess`, `/know/line`), 저장 `social.ts` 키 `코드~know` (안 지워짐), 화면 `js/know-view.js` (글), `js/know.js` (받기와 쓰기). 한 줄은 이름을 받지 않고, 다음 달부터 같은 날에 「그날의 한 줄」 로 다시 보임 (`derive/that-month.ts`). 맞았나는 저장하지 않고 지금 숫자로 가림
  - 게임이 바뀌어도 그대로 (우리 화면): `src/derive/across.ts`. 두 게임에서 같은 쪽으로 뚜렷할 때만, 롤토체스는 이번 시즌 판만
  - 스팀 업적 비공개 판정: 공개 계정에서도 스팀이 몇몇 게임만 비공개라고 답함. 여러 게임이 모두 그럴 때만 비공개 (`steam.ts`)
  - 스팀: 언제 했는지를 안 주므로 받을 때마다 총합의 차이를 그날에 적음. 처음과 비공개였던 동안은 기준만 잡음. 새벽 수집분은 어제 몫. 편집 링크면 누구나 추가
    - 화면 재료는 `src/games/steam-home.ts`: 게임마다 순위 (둘 이상이 한 시간 넘게 한 게임), 업적 (최근, 드문 것), 인생 게임, 여럿이 하는 게임, 안 켠 게임
    - 업적: 갱신 뒤 `fillPlay` 가 게임 하나씩 (시간이 바뀐 게임만 다시. 실패한 게임은 다음 갱신에). 딴 날은 GetPlayerAchievements, 비율과 그림은 GetTopAchievementsForGames. 뒤의 것은 비공개인 사람 것도 오므로, 앞의 것이 비공개라고 답하면 그 사람 업적은 안 받고 지움 (`SteamLog.shut`. 화면이 공개로 바꾸는 법을 안내, `steam-view.js openHelp`)
    - 상점 (`src/games/steam-shop.ts`, 키 없음, `steam-shop.json`): 여럿이 하는 게임인가, 정가와 할인가, 분류, 그림 주소. 하루마다 다시. 새 게임의 그림은 해시 폴더에 있어 상점이 알려 준 주소라야 나옴
    - 총 플레이 시간만 비공개인 사람 (게임은 있는데 시간이 모두 0) 은 안 켠 게임을 안 셈
  - 롤, 스팀, 로스트아크는 첫 화면 한 쪽 (`games.js isOnePage`). 방을 열 때 30분이 지났으면 다시 받음 (`PLAY_REFRESH_MS`), 게임마다 하루 `PLAY_DAILY_CALLS`
  - 「우리」: 롤 메달 = 그날 KDA (2판부터), 스팀 메달 = 그날 한 시간 (30분부터). 로스트아크는 메달과 소식 없이 오른 레벨 칸만
- 로스트아크 (`src/games/loa.ts`, 화면 `js/loa-view.js`, 길은 롤과 스팀과 같은 `play.ts`). 공식 API 의 profiles 와 siblings, 추가 3번, 갱신 2번 호출. 편집 링크면 누구나 추가
  - 하루 점: `lv` = 아이템 레벨 (소수 둘째 자리), `power` = 전투력. 하루는 새벽 6시에 바뀜 (`store.ts loaDay`). 지난 날은 못 받아 추가한 날부터 쌓임
  - 신원은 캐릭터 이름 (바뀌지 않는 식별값을 안 줌). 이름을 바꾸면 갱신 실패로 보이고 새 이름으로 다시 넣어야 함 (기록은 새로 시작). 원정대 레벨이 줄었거나 다른 캐릭터가 하나도 안 겹치면 남이 그 이름을 가져간 것으로 보고 안 섞음
  - 오른 레벨은 앞선 최고를 넘은 만큼 (장비를 바꿔 낮아졌다 돌아온 것은 안 셈). 첫 화면과 「우리」가 같은 규칙
  - 키 하나에 1분 100번이라 몰아서 30번, 그 뒤는 1초에 하나. 점검 중 (503) 과 한도 (429) 는 잠깐 실패
  - 그림은 `cdn-lostark.game.onstove.com` 의 전신 그림 한 장 (612x708, 대리 종류 `pose`, 작은 체형 직업은 `posek`). 얼굴 원은 `css/app.css` 가 머리 자리만 자름. 오래 안 쓴 캐릭터는 그림이 없어 첫 글자
  - 실제 응답 (2026-12-24, V11): 없는 이름은 profiles 200 `null`, siblings 200 `[]`. 있는 캐릭터도 기록이 없으면 profiles 가 `null` 이라 못 넣음. 원정대 레벨은 400 이 끝
- 토큰: 바탕 `--bg` < 카드 `--surface` < 띄운 칸 `--surface-2`, `--surface-3`. 글자 `--fg`, `--fg-2`, `--fg-3`. 강조는 게임마다 하나 `--acc` (메이플 주황, 롤토체스 금색, `home.css`), 보조 `--sky`. 증감 `--up`, `--down`. 메달 `--gold`, `--silver`, `--bronze`. 글자 `--fs-2xs` (11, 멤버 칸 띠의 숫자만) `--fs-xs`..`--fs-2xl`, 간격 `--sp-1`..`--sp-6` (4 단위), 모서리 `--radius-sm`, `--radius`, `--radius-lg`, `--pill`, 손가락 최소 높이 `--touch` (44px). 밝은 판은 `<html data-theme="light">`
- 카드: 구역은 `<section>` 하나. 클래스 없이도 카드 모양이고 탭 바 아래로 스크롤 여백이 잡힌다
- 섹션 머리: `<div class="sec-head"><h2>이름</h2><span class="badge">덧붙임</span></div>`. 덧붙임이 없으면 `<h2>` 만. 설명은 한 줄 `<p class="sec-note">`
- 탭과 하위 칩 (2026-12-18 개편 4): 자리 정본은 `shell.js` 의 `LAYOUT` 한 표 (구역 id 나 data-tab -> [탭, 칩]). 표에 없으면 구역의 `data-group` 탭의 첫 칩 (그래서 새 구역은 data-group 만 적어도 보이고, 칩을 고르려면 LAYOUT 에 한 줄). 지금 배치

  | 탭 | 칩 | 구역 |
  | --- | --- | --- |
  | 경쟁 | 오늘 | (순위 크게), 추월과 예상, 오늘의 칭호, 우리만의 점수, 점수 분해, 라이벌 |
  | 경쟁 | 왕관 | 분야별 1등, 상대 전적, 요즘 폼 |
  | 경쟁 | 대결 | 7일 결투, 월간 토너먼트, 2부 리그 |
  | 경쟁 | 시즌 | 시즌 레이스, 아바타 트랙, 순위 변동, 등반 (시즌 흐름은 여기 한 곳) |
  | 경쟁 | 업적 | 서버 순위, 업적 레이스, 단계 칭호 |
  | 경쟁 | 직업 | 직업 순위, 부캐, 패션왕, 연무장 (jobplay), 직업 1위까지 (joblead) |
  | 주간 | 함께 | 이번 주 판, 주간 보스, 짝 퀘스트, (접힌 쓰기 놀이: 투표, 응원, 찌르기, 내 목표, 내기) |
  | 주간 | 결산 | 결산 카드, 썬데이, 칭호 희귀도 |
  | 주간 | 마감 | 주 마감 레이스와 격자 복사, 주간 빙고, 지난 주 이맘때, 짝 연속 (4차) |
  | 기록 | 잔디 / 비교 | 잔디, 고스트, 활동 링 / 시즌 첫날의 나, 성향 클럽, 궁합, 구간 최고 |
  | 성장 | 그래프 / 능력 | 성장 그래프 (지표, 증가분, 기간, 멤버 조작 한 줄), 비교 표, 요일, 페이서, 사건 표식 / 능력 비교, 심볼 숙제, 환산, 고지 사다리, 전투력 백분위, 상세 |
  | 성장 | 스타일 / 판세 | 사냥 대 스펙, 플레이 스타일, 레벨 스플릿 / 경험치 점유율과 그날 1등 띠, 레벨 게이지, 내일 예보 |
  | 소식 | 소식 / 놀이 | 소식 (댓글), 한 줄 해설, 하루 경계 / 운세, 순위 줄 배경, 단톡방 공유 |
  | 소식 | 매일 | 오늘의 문턱, 오늘의 미션, 어제 시상식, 연속 위기, 오늘의 숨은 통계 (4차) |
  | 장비 | 변화 / 전당 | 장비 소식과 비교 / 장비 전당 |

  목표 길이: 375 폭에서 칩 하나 3,000px 안. 넘으면 칩을 나누거나 구역 안을 접는다. 옛 이름 「분석」 은 「성장」 으로 (`ALIAS`), data-group 이 없으면 `BY_TAB`, 그래도 없으면 소식. 칩 안 구역이 모두 숨으면 칩이, 탭 안이 모두 숨으면 탭이 빠지고, 보이는 칩이 하나뿐이면 칩 줄을 숨김. 멤버가 없으면 본 기둥째 숨김. 고른 탭과 칩은 `#room[data-tab]`, `#room[data-view="탭/칩"]`
- 칩 줄 모양 (개편 5): 탭 바의 둘째 단. 테두리, 턱, 강조색 없이 작은 글자, 고른 칩만 옅은 알약 바탕 (`--surface-3`). 누르는 칸은 44px. 단풍 주황은 탭 바 막대 하나에만
- 구역 위계 (개편 5): 칩마다 주인공 구역 하나 (`shell.js LEAD`, 없으면 첫 보이는 구역) 에 `.lead`. 주인공 = 띄운 카드 (`--surface-lead`, 그림자, 제목 24px), 보조 = 카드 없이 가는 줄 위 (제목 15px, 안의 `--surface` 는 페이지 바탕). 폰은 조작 줄 (`.ctl`) 과 주인공이 먼저. 폰 경쟁 > 오늘은 순위 카드가 주인공이라 칭호도 보조 모양
- 넓은 화면 배치 (1080 이상, 개편 7 「리그 판 가운데」): 왼쪽 넓은 본 기둥 (탭, 칩, 구역) + 오른쪽 곁 기둥 (`.room-aside`, 붙어 따라옴, 360px). 곁 기둥 맨 위는 오늘 1등 머리 카드. 경쟁 > 오늘은 리그 판이 본 기둥의 주인공 (칩 줄 바로 아래, 폭 가득, 줄 = 순위, 얼굴, 이름 + 칭호, 레벨과 메달 칸, 오늘 오른 양) 이고 칭호 카드가 곁으로 (`shell.js ASIDE`). 다른 칩은 곁 기둥에 리그 판 줄만 (풀이 줄, 오늘 일어난 일 숨김). 옮기기는 `shell.js arrange` 한 곳 (바뀔 때만 옮김, 폰으로 돌아오면 등록 순서 자리로). 보조 구역은 넓은 화면에서 납작한 카드 (`--surface-flat`), 주인공은 띄운 카드
- 넓은 화면 2열 (1240 이상): 본 기둥을 2열 격자로. 탭, 칩, 조작 줄, 주인공, 그래프와 표 (`.scroll`, `table`, `svg[role=img]`, `.chart-wrap`, `.in-svg`, 소식) 가 있는 구역은 두 칸, 나머지 보조 구역은 둘씩. 두 칸 구역 앞에 남은 반 칸은 뒤의 보조 구역이 당겨 채움 (`grid-auto-flow: row dense`, 개편 6). 반 칸 구역이 홀수면 마지막 하나가 두 칸 (`shell.js pairUp` 이 `.solo`, 반쪽만 쓰고 옆이 비던 것) 나란한 반 칸 둘은 같은 높이 (`align-items: stretch`, 개편 8)
- 색 체계 (개편 5): 멤버 색 12 = `tokens.css --p1..--p12` (어두운 판, 밝은 판 따로). 단풍 주황 (강조), 초록 (상승), 빨강 (하락), 노랑 (경고, 금메달) 근처 색상을 비우고 파랑, 보라, 청록, 자주, 연두와 밝기 변형만. `core.js COLORS` 가 토큰에서 실제 값을 읽음 (캔버스, SVG 속성), 서버 og 그림 (`routes/share.ts`) 도 같은 값. 의미 색을 사람 색으로, 사람 색을 뜻으로 쓰지 않음 (사건 표식의 고지는 `--fg`)
- 빈 상태 미리보기 (개편 5): 그래프, 막대, 목록, 고리로 채워질 구역의 `.empty` 위에 그 모양을 흐리게 (`app.css` 의 선택자 한 곳, `--pv-line|bars|rows|ring`). 빈 방 머리 카드는 「오늘 1등 자리」 미리보기 (`face.js ghostHero`)
- 순위 줄 배경 (B10) 은 오른쪽 끝 (총 경험치 자리) 옅은 빛만 (사선 줄무늬 없음). 1등 줄은 따로 칠하지 않음. 칭호 칩은 무채색
- 보는 사람 기간 (사용자 결정 2026-12-18 「기본방장 설정하되, 유저가 원하는 기간설정가능하게」): 방 머리 아래 칩 줄 (`sections/period.js`, 시즌 = 방 기본, 7일, 30일, 직접). 7일과 30일은 종류만 저장 (`#코드?k=7`, localStorage `{ kind }`) 하고 끝을 읽을 때마다 방 기록 마지막 날에서 셈 (`core.js resolvePeriod`, 누른 날로 굳지 않음). 직접 고른 기간은 `#코드?from=YYYY-MM-DD&to=YYYY-MM-DD&k=custom`. 시작과 끝은 보이는 멤버 기록 안으로 당김 (기록이 칩보다 짧은 방도 서버가 방 기본으로 되돌리지 않게), 날짜 입력에 min, max. 저장은 주소 # 뒤 질의와 이 기기 localStorage (`maple-room-period:<방>`), 질의가 먼저. 기간 붙이기는 `core.js api()` 한 곳 (`PERIOD_ENDPOINTS`: 방, derived, records, contests, account, clubs, insights, spotlight). 공유, 투표, 결산, 꾸미기, 시즌 보관함, 드레서, 쓰기 놀이, 설정, 상세는 늘 방 기본 (시험 `src/screen-period.test.ts`). 보는 사람 기간은 계산 창만 바꾸고 시즌 일수 (클럽 「시즌 N일째」), 응답 `seasonStart` 는 방 시즌. 「시즌 첫날의 나」 는 보는 사람 기간이면 「기간 첫날의 나」. 파생 캐시 열쇠는 `core.js dataKey()` (기간, 서버 `rev`, 기록 기준 시각 `dataAt`, 매일 수집 `lastRun.at`) 라 기간이나 서버 값이 바뀌면 다시 받음. 응답에 `period` 가 없으면 (서버가 아직 모름) 칩째 숨김, `period.source === 'viewer'` 면 「내 기간으로 보는 중」 과 「기본으로」 (방 기본으로 되돌림). 상세 주소로 가면 질의는 빠지고 localStorage 가 이어 줌
- 방 머리 (개편 7): 한 격자. 1줄 = 방패 표지 (`.brand-mark`, CSS 만), 방 이름 (24px), 모의 표지 또는 링크 아이콘. 2줄 = 기준 시각 (왼쪽) 과 보는 기간 묶음 버튼 (오른쪽, 테두리 상자 없는 낮은 알약, 칸 44px). 폰 (520 아래) 은 기간 글자 (「10/19 ~ 12/17」) 를 숨기고 기준 시각이 두 줄로 접힘. 직접 고르기와 「내 기간」 줄은 머리 3줄 전체 폭
- 글자 단계 (개편 7): 카드마다 주인공 수 하나. 머리 카드 오늘 증가 `--fs-hero` (34, 넓은 화면 40, 폰 28), 넓은 리그 판 오늘 오른 양 `--fs-hero-row` (24), 분야별 1등 값 `--fs-xl`. 카드 리듬은 `--card-gap`, `--card-pad`, `--tile-gap` 셋 (칭호, 분야별 1등, 계정, 파생 카드 칸은 `app.css` 끝 한 곳에서 맞춤)
- 페이서 선은 `--fg-2` 끊은 선 (바탕 대비 어두운 판 약 9:1, 밝은 판 약 7:1). 칭호 카드 글은 자르지 않고 두 줄까지, 폰 가로 칭호 줄은 오른쪽 끝을 흐림. 페이서 차이 목록은 칸으로 접고 (폰 두 칸), 뒤짐은 보통 글자색, 앞섬만 초록 (개편 8)
- 기록 신선도 (점검 5차 상2): 방 머리 `#dataAge` 에 「n분 전 기준」 (title 에 KST 시각, 1분마다 다시 씀, `format.js asOf`). 모의 방은 고정 기록이라 「모의 기록 12/17 21:00 기준」 처럼 그 시각 그대로 (점검 6차 하6). 기준 시각은 서버 `dataAt`, 없으면 `max(refreshedAt, lastRun.at)` (`core.js dataAt`). 멤버 `stale` 이면 순위 줄을 흐리게 하고 오늘 값 자리에 「갱신 실패」 (경고색, title 에 `lastFetchedAt` 몇 분 전), 「쉼」 과 다름. 머리에도 「n명 갱신 실패」
- 꺾은선 (`chart.js drawLines`, 개편 8 그래프 한 말씨): 그래프 높이는 svg 의 실제 높이 (CSS 가 정함, 성장 그래프는 `clamp(320px, 52vh, 440px)`). 선 2px, 고른 사람 3px, 나머지는 흐리고 1.5px. 고른 사람은 그래프끼리 같이 (이름표 탭, 다시 탭하면 풀림, 이 탭 sessionStorage `maple-room-chart-focus`). `dimOthers` 는 고른 사람이 없을 때 마지막 값이 가장 큰 선. 기준 선 (`color: 'currentColor'`: 페이서, 고스트 7일 전, 지난 시즌) 은 회색 끊은 선 한 모양 (선 색 대신 이것만 쓰면 됨). 선 끝 이름표는 오른쪽 여백 한 세로줄, 한 줄 16px. 겹치면 이웃끼리 묶어 묶음 가운데를 제 점들 평균에 세우고 꺾인 끌줄로 이음. 자리가 모자라면 흐린 선, 값이 작은 선 이름부터 빼고 맨 아래 「+N」. 바닥 0 눈금은 숫자 없이 진한 바탕선. 눈금 숫자는 선 위에 카드 색 테두리, 맨 위 눈금 뒤에 단위 (`unit`), 가리키거나 탭하면 그 날 세로선과 값 풍선 (값 큰 순 6명, 레벨업이면 ▲), 레벨업한 날은 선 위 작은 삼각형 (`points[].up`, 마지막 점 제외). 값이 바뀐 그리기만 선이 왼쪽에서 그려짐 (폭, 고른 사람만 바뀐 다시 그리기는 그대로, 움직임 줄이기면 없음). 자작 꺾은선 (순위 변동, 등반) 도 선 2px
- 칩: 사람은 `<span class="chip static"><i style="background:색"></i>이름</span>`, 켜고 끄는 칩은 `<button class="chip">` + `.off`. 작은 표지는 `.badge` (`.warn`, `.acc`)
- 묶음 버튼: `<div class="seg">` 안에 버튼, 고른 것 `.on` (`core.js buttonRow` 그대로 씀)
- 숫자: `.num` (tabular-nums). 표는 자동 적용
- 사람 얼굴: `face.js faceAvatar(m, face)` 하나 (`m.image` 가 `/img/char/<해시>` 면 그림을 4배로 키워 얼굴 쪽만, `/img/icon/<해시>` (롤체 프로필 아이콘) 면 원 안에 꽉 채우고 `--c` 링을 위에 겹침, 아니면 직업 첫 글자 원. 그림 대리가 실패해 깨지면 직업 첫 글자로 바꿈). 표정의 오늘 1등 = 서버 메달판 오늘 1등. 색은 `colorOf(m)` 을 `--c` 로
- 오늘 1등은 한 기준: 총 경험치 증가 (`/derived` medals.today 1등 = 오늘의 MVP 칭호 = 표정 1등). 화면에서 레벨% 로 따로 고르지 않음
- 기록 첫날 규칙: 시즌 캐릭터의 가상 출발점 (Lv.1 0%) 에서 첫 실제 점까지의 증가는 세지 않음 (그날 증가 null, 이어 붙이는 보간도 없음). 그래서 첫날은 MVP, 메달, 이어달리기, 터줏대감, 잔디 연속이 없고 「내일부터」. 기간 창 (소식, 터줏대감) 은 기록 시작일 앞으로 넘어가지 않음
- 터줏대감 동률: 창 안 성장일, 시즌 전체 성장일, 창 안 증가 합 순. 성장일은 그 멤버 평소 증가의 바닥 (`steadyFloor`) 을 넘은 날만, 빈 날 채움은 제외. 둘 다 같으면 공동
- 빈 상태: `<div class="empty">` 에 이유와 언제 채워지는지 한 줄. 빈 축, 0, `-` 만 있는 칸을 두지 않음. 기록 하루뿐이면 「내일부터」
- 오늘 1등 머리 카드: `#headline` (`.hero`). 묶음이 오면 `headline.js` 가 맡아 오늘 1등의 캐릭터 그림 (없으면 직업 첫 글자) 을 크게, 이름, 오늘 증가, 「방 소식」 한 줄, 시즌 날 `D+N` (방 설정에 끝날이 있으면 「남은 N일」, 지나면 「시즌 끝」), 공유 버튼 (`maple-open` 으로 공유 구역). 첫날은 최고 레벨을 「기록 첫날」 로, 모두 쉰 날은 1위를. 오기 전에는 `rank.js` 기본 카드. 다른 구역이 맡으려면 `$('headline').dataset.owner = '<구역>'`
- 첫 화면 (375x812) 에 머리 카드, 탭 바 (y 약 240), 칩 줄, 순위 5~6줄이 같이 들어가야 한다. 머리 카드 높이를 늘리는 변경은 이 수치를 다시 잰다. 폰 (420 아래) 머리 카드는 그림 68px, 순위 줄 오늘 수 15px 에 「오늘 N등」 을 빼서 레벨 줄 (레벨, 리그 표지, 메달 수) 이 안 잘림, 오늘 1등이 있는 날은 방 소식 줄을 빼고 「2위와 차이」 한 줄 (`hero-gap`, 서버 medals.today 1, 2등 gain 차)
- 다른 묶음의 구역 열기: `dispatchEvent(new CustomEvent('maple-open', { detail: '<section id>' }))`. 접힌 쓰기 놀이 (`data-fold="play"`: 투표, 응원과 예측, 내 목표, 내기) 는 이번 주 판 목록으로 펼침
- 보조 구역 풀이 (개편 8, `js/notes.js`): 본 기둥 보조 구역 (주인공 아님) 의 `.sec-note` 는 접고 섹션 머리 끝 (i) 단추 (44px, `aria-expanded`) 로 펼침. 주인공과 곁 기둥은 그대로 보임. 보조 구역 머리의 덧붙임 배지 (`.acc`, `.warn` 아닌 것) 는 바탕 없는 작은 글자. 새 구역은 풀이를 `.sec-note` 에 두고 `.sec-head` 를 쓰면 따라옴
- 손가락 목표 44px: 탭, 칩, `.seg` 버튼, `button.small`, 아이콘 버튼 (`button.icon` + `aria-label` + `title`). 예외는 잔디 칸 (약 25px). 잔디 카드는 넓으면 (760 이상) 둘로: 왼쪽 연속, 격자 (주 수만큼, 칸 최대 약 56px), 단짝, 오른쪽 터줏대감. 기록 탭 멤버 고르기 (`.rc-chips`) 는 한 줄, 넘치면 옆으로 (개편 8): 격자 위를 누르거나 끌면 가장 가까운 칸 (24px 안) 이 골라지고 그 칸 위에 그날 말풍선 (`grass.js nearest`, `.rc-pop`)
- 움직임 (개편 8, 모두 `prefers-reduced-motion: no-preference` 안): 칩을 바꾸면 새 구역이 8px 떠오름, 리그 판 처음 그릴 때 ▲▼ 가 튀어나옴 (`rank.js` `.rank.play`), 같은 날 다시 받은 기록에서 오늘 값이 오른 줄은 수가 한 번 빛남 (`.rk.bump`), 방 머리 기준 시각은 새 기록이 오면 한 번 깜빡이고 (`#dataAge.fresh`) 받는 중에는 앞에 점 (`.busy`)
- 숫자 형식: 구역에서 직접 `toLocaleString`, `toFixed` 로 레벨%나 날짜를 만들지 않고 `format.js` 를 씀. 위아래로 견주는 목록 (순위 오른쪽 수) 은 `expUnit` 으로 목록의 단위 하나를 정해 `inUnit` 으로 적음 (단위가 섞이면 크기가 안 읽힘, 개편 6). 서버 문장은 `tidy` 를 거쳐 보임. 표는 좁은 화면 (600 아래) 에서 넓은 칸 (`.w`) 을 빼고 「열 모두」 로 켬
- 오늘의 리그 판 (`rank.js`, 개편 6. 사용자가 고른 첫 화면 방향 「리그 순위 (Duolingo)」, 목표 「오늘 무슨 일이 있었나」 가 3초에): 순서는 총 경험치 그대로 (방 정책). 줄 56px = 순위 (1~3 메달) 와 그 아래 어제 대비 칸 수 (`▲2` 초록, `▼1` 빨강, 처음 들어온 멤버 `새`. 서버 `rankSeries` 끝 두 날), 얼굴, 이름 + 오늘 칭호 칩 하나 (`.tchip`, 나머지는 +수), 레벨 + 누적 메달 (리본 달린 작은 메달과 수, 가장 높은 메달 하나, 전부는 title), 오른쪽 굵은 수 = 오늘 오른 양 (`+3,098억`, 쉰 날은 흐린 「쉼」, 오늘 가장 많이 오른 줄은 한 단계 크게), 그 아래 작게 누적 총 경험치. 오른쪽 두 수는 목록마다 단위 하나 (`format.js expUnit`, `inUnit`: 17.7조, 0.66조, <0.01조 처럼 가장 큰 값의 단위로). 오늘 증가 막대는 없앰. 왼쪽 끝 4px 색띠 = 이번 주 2부 리그 승급권 (초록), 강등권 (빨강) (`/contests` league mark, 6명 미만이면 없음). 머리 배지는 요약 (「4명 오름, 2명 쉼, 1명 자리 바뀜」), 판 아래 표지 풀이 한 줄은 그 방에 보이는 표지만. 그 아래 「오늘 일어난 일」 셋 (서버 소식의 오늘 묶음, 중요도 순) 과 「소식 전체」 (`maple-open` `feedBox`). 움직임: 묶음이 처음 왔을 때 오늘 숫자가 0 에서 올라가고 (0.7초), 순위가 바뀐 줄은 어제 자리에서 미끄러져 옴. `prefers-reduced-motion` 이면 둘 다 없음. 첫날은 굵은 수 자리에 누적, 줄마다 「내일부터」 대신 목록 아래 한 줄 (`.rank-foot`). 메달 시상대와 누적 메달 표는 없음 (칭호 구역은 칭호 카드만). 줄을 누르면 캐릭터 상세
- 멤버 칸 띠 (`.rank-strip`, 폰에서 경쟁 > 오늘 말고 다른 곳): 멤버 하나 = 얼굴 + 등수 표지, 이름, 오늘 증가 (+ 없이, 첫날은 총 경험치). 6명이 375 한 줄, 더 많으면 옆으로. 성장 비교 표도 기간 총 경험치 순
- 첫날 같은 안내를 줄마다 되풀이하지 않음: 비교 표, 요일별 활동, 순위 줄 모두 한 줄 빈 상태
- 빈 방: 흐린 순위 줄 셋 (`.rk-ghost`, `.rk` 가 아니라 셸이 멤버 있음으로 오해하지 않음) + 세 단계 (닉네임 추가, 내일, 매일) + 편집 링크면 닉네임 추가 버튼
- 모의 방 변형: `#demo-day1` (실제 방 첫날), `#demo-day2` (둘째 날), `#demo-empty` (멤버 없음, 순위 자리에 「닉네임 추가」). 서버 `routes/demo.ts demoSource`
- 성장 그래프 (`charts.js`, 개편 6): 화면 폭 가득 (폰은 본문 여백까지 넓히고 카드 양옆 테두리를 뺌), 제목 줄 없음. 조작은 그래프 위 한 줄 (`.gbar`, 넘치면 옆으로 밂): 지표 묶음 버튼, 증가분 켜기 (`.gtoggle`), 기간 (7, 14, 30, 60일, `state.days`), 멤버 얼굴 단추 (`.gface`, 끄면 흐리고 회색, 이름은 aria-label 과 title, 얼굴 테두리 = 선 색). 옛 네 단 (기간 구역 `range.js`, 멤버 구역 `members.js`, 보기 방식, 지표) 은 이 한 줄로 합쳐 두 구역 파일은 지움. 기간과 멤버 끄기는 같은 칩의 비교 표, 요일, 페이서도 같이 씀
- 새 구역 위계 (개편 6): 두 배 도전은 이번 주 줄 오른쪽에 굵은 수 (목표의 몇 %), 지난 시즌은 우승 한 줄 (금 원, 이름, 시즌 증가) 을 표 위에, 표의 1~3위는 메달 원. 상세 요약은 방 안 순위, 시즌 누적, 평균 일일을 띄운 큰 줄 하나로 먼저, 나머지 다섯은 작은 격자
- 그래프: `chart.js drawLines` 는 범례 없이 선 끝에 이름 (넓으면 마지막 값까지). 이름표는 오른쪽 한 세로줄에서 겹치는 것끼리 묶어 세우고 카드 색 테두리 (`paint-order="stroke"`) 를 둘러 선 위에서도 읽힘. 날짜가 하루뿐이면 출발선과 `startNote`, 눈금 숫자는 오른쪽 끝 (왼쪽 출발선의 이름표와 안 겹침)
- 장비 비교 칸: 별, 잠재 등급 상자 (글자 하나 R E U L, 칠함), 잠재 옵션, 에디 등급 상자 (테두리만), 에디 옵션. 등급 이름과 앞선 이유는 title
- 메이플 느낌은 색과 메달, 칩으로만. 게임 로고, 게임 그림, 남의 아이콘은 쓰지 않음 (공개 저장소)
- 글꼴: Pretendard Variable (공식 릴리스 v1.3.9, OFL, `public/fonts/Pretendard-LICENSE.txt`) 을 서버가 `font/woff2` 1년 캐시로 서빙. `tokens.css` 의 `@font-face` 가 기기 글꼴 먼저, 없으면 이 파일. 변수 글꼴은 한국어 부분 집합이 릴리스에 없어 전체본 (2MB, 한 번 받으면 캐시)

- 코드 식별자는 영문. 게임 값 (등급, 직업, 지역, 탭 이름) 을 열쇠로 쓰는 객체는 `{ '레어': 1 }` 처럼 따옴표로 적는다. 맨 이름 `{ 레어: 1 }` 은 verify 의 식별자 래칫 (`scripts/audit-identifier-lang.mjs`) 에 걸려 main 이 빨개진다 (2026-12-18)

## 새로 붙이는 법

- 새 화면 구역: `public/js/sections/<이름>.js` 파일 하나 + `sections/index.js` 에 한 줄. 구역 전용 스타일은 `public/css/sections/<이름>.css` + `index.html` 에 link 한 줄. 구역끼리 직접 부르지 않고 `core.js` 의 상태와 도구만 씀
- 새 계산: `src/derive/<이름>.ts` + 같은 자리 `<이름>.test.ts`. 순수 함수만 (넥슨, 파일, 시계 접근 금지, 시각은 인자로). `npm test` 가 `src/**/*.test.ts` 를 다 돈다
- 새 넥슨 수집 (장비, 심볼, 헥사 스냅샷): `src/collect/<이름>.ts`. 호출은 `collect/nexon.ts` 클라이언트를 거쳐 하루 예산을 같이 씀
- 새 API: `src/routes/<이름>.ts` (`Route` 하나 export) + `app.ts` 목록에 한 줄
- 시험 서버: `server.listen(0)` 대신 `src/test-listen.ts` 의 `base = await listen(server)`. Windows 동적 포트가 fetch 막힌 포트 (6000, 6665 등) 를 줄 수 있어 닫고 다시 받음. 날 `listen(0` 는 `test-listen.test.ts` 래칫이 막음

## 게임 이음새 (`src/games/`)

방은 게임 하나를 고름 (`room.game`, 기본 `maple`, 옛 저장본은 읽을 때 `maple`). 저장 버전은 그대로 1, 칸은 다음 저장에 써짐.

- 인터페이스 `games/adapter.ts` `GameAdapter`: `id`, `displayName`, `hasKey`, `supportsBackfill`, `callsLeft`, `resolveId(nick, meter?)` (식별자, `'missing'`, null), `snapshot(id, date?, meter?, withUnion?)` (날짜 없음 = 실시간, 기존 `Point` 와 `CharacterMeta` 를 그대로 돌려줌), 표시 훅 `progress`, `formatProgress`, `levelLabel`
- 메이플 `games/maple.ts` 는 `NexonMapleClient` 를 감싸 위임만 함. 하루 호출 예산, 방 몫 meter, 429 재시도는 클라이언트 안쪽 그대로
- 목록 `games/registry.ts` `GAMES`: 열린 게임만 방을 만들 수 있음. 닫힌 게임 (키 없는 TFT) 은 `GET /api/games` 에 `available: false, reason: 'no_key'` 로 보이고 `POST /api/rooms { game }` 는 400 `game_unavailable` (방 생성 한도는 안 씀)
- `store.ts` 의 넥슨 직접 호출 (닉네임 조회, 하루 점, 남은 호출 수) 은 `store.adapter()` 를 거침

새 게임 붙이는 법:

1. `games/<게임>.ts` 에 `GameAdapter` 구현 (순수 데이터층은 그 게임 폴더에)
2. `registry.ts` 의 `GAMES` 항목을 `status: 'available'` 과 `create` 로 바꾸고 `GameDeps` 에 클라이언트 추가
3. 그 게임에 맞는 구역만 켬. 구역 선택은 아직 없음 (아래 미일반화)

일부러 일반화하지 않은 것 (지금은 메이플 전용):

- `derive/*` 와 `sections/*` 전체: 경험치 표, 레벨, 시즌 시작 `SEASON_START`, 레벨 200과 300 같은 상수
- 화면 글자 `Lv`, `억`, `경험치` 와 화면 코드 `public/js`
- 장비, 심볼, 헥사, 주간 수집 (`collect/equipment.ts`, `snapshot.ts`, `weekly.ts`) 은 넥슨 클라이언트를 직접 받음. 어댑터 뒤로 안 옮김
- 상세 탭 수집기 (`DetailCollector`) 와 상세 몫 (`poolUsed('detail')`)
- 저장된 점 모양 `{lv, rate, power, union}` 은 메이플 모양 그대로

LP 방식 게임 (TFT 등) 은 점수가 오르내림 (비단조). 연속 성장과 추월 계산은 올라가기만 한다고 가정하므로, TFT 방은 그 가정에 기대지 않는 줄인 구역 집합만 써야 함.

### 파생 층의 게임 프로필 (`derive/profile.ts`)

파생이 게임마다 달라지는 자리를 `GameProfile` 하나로 모음 (어댑터 = 수집 쪽, 프로필 = 파생 쪽). `buildRoom(input, { profile })`, `deriveBundle(input, { profile })`, `spotlightBody(room, from, prefs, upTo, profile)` 로 넘김. 라우트 (`routes/derived.ts`, `spotlight.ts`) 는 `roomProfile(store, room)` 으로 만듦. 프로필이 없으면 메이플이고, 메이플은 프로필을 붙이지 않아 출력이 이전과 한 바이트도 안 달라짐 (`maple-golden.test.ts` 가 base 9a5a23d7a 에서 뽑은 묶음 JSON 의 sha256 과 대조).

- `gainKind`: `monotonic` (메이플) 은 줄어든 날을 0 으로 읽음. `signed` (TFT) 는 음수 그대로
- `hasLevels`: false 면 레벨업 소식, 레벨 고지 (`milestones`), 도달 예상 (`reachForecast` 는 `{ target: 0, rows: [days null], first: null, text: '' }`), 주간 보스 (빈 모양), 폼 카드의 「7일당 레벨업」, 가상 출발점 (Lv1) 이 빠짐. 오늘의 한 줄은 레벨 없는 문구
- `T` = 어댑터 `progress` 를 반올림한 BigInt (메이플은 경험치 표). 레벨 없는 게임의 보간 점은 앞 점의 lv, rate 를 그대로 (표시는 실제 점만 씀)
- 메이플이 아닌 게임의 `exp[id]` 에만 `label` (현재 단계 글자) 와 `todayGainLabel` (`+12LP`, `-8LP`, `0`, 오늘 못 쟀으면 null) 이 붙음. 메달 `gainText`, `personalBest.bestText` 도 같은 글자. `race` 는 단위가 `LP` 이고 값이 점수 차 그대로

부호 게임 (signed) 에서 정한 정의:

- 하루 증가 = 그날 T - 전날 T (두 점 모두 실제). 음수 = 하락, 0 = 쉼, 양수 = 성장
- 쉼 연속 (`idleStreak`) 은 증가가 정확히 0 인 날만. 하락 날은 쉼이 아님
- 성장 연속 (`growthStreak`, 연속 성장 칭호, 단짝 연속) 은 양수만 셈. 하락과 0 모두 연속을 끊음
- 메달: 그날 증가가 양수인 사람만 1, 2, 3등. 하락과 0 은 메달 없음. 잰 사람이 둘 이상인 날만
- 완벽한 주: 7칸 모두 up. 점은 up (양수), rest (0), down (음수, 부호 게임만), gap, out
- 주 마감 레이스: 합은 부호 그대로 (음수 가능), 등수는 합 순서. 점은 up, rest, down, none, future. 1등과의 차와 하루 필요량 계산은 그대로
- 주 비교 (`weekVsLast`), 오늘의 사실 (`dailyFact`), 궁합 (`chemistry`) 도 하락을 0 으로 누르지 않음. 궁합은 평균 절댓값으로 나눠 모양만 비교
- 빙고의 「쉬고 온 날」 연속은 하락 날에서 끊김
- 소식: 하락은 `drop` 소식 (`가 -8LP 하락`). 「사망 추정」 (`regress`) 은 메이플 (단조) 만
- 나머지 「오른 날」 판정 (`gain > 0`) 은 그대로라 하락은 오른 날이 아님

아직 안 한 것: `titles` 칭호 문구, `symbol`, `hexa`, `items`, 레벨 게이지와 레벨 레이스 같은 레벨 구역은 레벨 없는 게임에서 의미 없는 값을 낼 수 있음 (던지지는 않음, `profile-spotlight.test.ts`). 구역 선택 (화면) 은 UI 쪽 몫. `contests`, `insights`, `records`, `votes` 라우트의 `buildRoom` 은 아직 프로필을 안 넘김.

### TFT (`games/tft.ts`, 데이터층 `games/tft/`)

친구들의 지금 상태와 티어를 봄. 하루 점은 지난 날을 안 채움 (`supportsBackfill = false`, 랭크와 LP 는 Riot 가 지금 값만 줌). 최근 판 목록만 지난 판까지 받음.

환경변수

| 이름 | 기본 | 뜻 |
| --- | --- | --- |
| `RIOT_API_KEY` | 없음 | Riot 키. 있으면 TFT 가 열림. 운영은 Dash 환경 변수 칸의 값만 (위 배포 절의 키). 값은 로그와 응답 어디에도 안 나감. 키가 만료되면 (401, 403) 사용자에게는 `no_key` (503) |
| `RIOT_DAILY_CAP` | `10000` | 하루 Riot 호출 상한. 넥슨 예산 (900) 과 완전히 따로. 파일 `riot-budget.json` (저장 폴더) 에 그날 쓴 수 |
| `TFT_FIXTURES` | 없음 | `1` 이면 가짜 원본 (`games/tft-fake-source.ts`). 시험 서버 전용, 운영에서 켜지 말 것. 이 값이 있으면 `RIOT_API_KEY` 보다 우선 |

가짜 원본: 아무 Riot ID 나 라이엇 ID 와 KST 날짜의 해시로 계정, 랭크, 최근 매치를 만듦. 랭크 점수가 날마다 오르내려 (하루 -33 ~ +37, 가끔 3배) LP 상승, 하락, 단계 변화가 모두 나옴. 이름이 `FakeUnranked` 로 시작하면 항상 배치 전, `FakeNotFound` 로 시작하면 항상 없는 계정 (화면 오류 경로 시험용). 서버 시작 로그에 `TFT: 가짜 데이터` 가 찍힘.

입력과 신원

- 멤버 추가 본문은 메이플과 같은 `{ nickname }` 칸에 라이엇 ID `gameName#tagLine`. 검증은 방의 게임으로 분기 (`store.ts isValidMemberInput`): gameName 3~16자 (글자, 숫자, 공백, `_ . -`, 앞뒤 공백 없음) + `#` + tagLine 글자와 숫자 3~5자 (한글, 일본어 포함). 화면의 추가 칸은 게임을 먼저 고르고, 롤토체스에서 태그를 안 적으면 `#KR1` 로 찾음 (Riot 은 이름만으로 찾는 조회가 없음). 메이플 닉네임 규칙은 그대로
- 멤버 키 `id` = puuid 앞 12자 (메이플 ocid 앞 12자와 같은 길이), 중복 판정도 이 키와 riotId (대소문자 무시). 저장한 `name` = gameName 만, `riotId` = 전체 (조회용, 서버 전용), `puuid` = 전체 (서버 전용). TFT 멤버에는 `ocid` 가 없어 넥슨 수집기 (주간, 장비, 심볼) 가 건너뜀
- 못 찾음 = `resolveId` 가 `'missing'` (404 `not_found`, 한 시간 기억). 키 만료 = Error `no_key` (503), 호출 한도 = `quota` (429), Riot 서버 오류 = 일시 오류 (502 `upstream`), 계량기 상한 = `budget` (503)

점 매핑 (저장되는 `Point` `{d, lv, rate, power, union}` 에 얹음, 메이플 모양은 안 바꿈)

| 칸 | TFT 값 |
| --- | --- |
| `lv` | 랭크 점수 (Iron IV 0LP = 0, 단계 +100, 마스터 이상 2800 + LP). 배치 전 = 0. 순위 비교와 변화 판정이 옛 코드에서도 굴러가게 |
| `rate`, `power`, `union` | `null` |
| 추가 칸 | `rankScore` (배치 전 null), `tier`, `rank`, `lp`, `wins` (1등), `losses` (2~8등), `games`, `avgPlacement`, `top4Rate` (그날 랭크 큐 1100 만, `TFT_COUNTED_QUEUES` 한 곳), `tierLabel` (Gold II, Master, 배치 전), `placements` (그날 판별 등수 1~8, 시간순, 선택 칸: 없다 = 모름, 빈 배열 = 그날 0판), `lastGameAt` (그날 마지막 판 epoch ms, 판이 있을 때만). 등수와 시각뿐이고 닉네임은 안 저장, 새 Riot 호출 없음 (그날 매치 상세에서). 어제 마감 점에는 없음 |

- `progress(point)` = 랭크 점수 `bigint` (내려갈 수 있음, 배치 전 = -1n), `formatProgress` = `Gold II 47LP`, `levelLabel` = `Gold II`. 멤버 `cls` 칸에 단계 글자가 들어감
- 티어 표시 (`public/js/tier.js` 한 곳): 순위 줄, 머리 카드, 점수 그래프 (축, 선 끝, 풍선). 색 보석 + 한국어 이름 + 단계 숫자 + LP, 영어 원문은 title 과 aria-label. 이름은 서버 글자가 먼저, 없거나 낯설면 점수로 (그랜드마스터와 챌린저는 점수로 알 수 없어 파생 트랙 `exp.ts` 가 `tier`, `rank` 를 유지). 배치 전은 미배치, 그래프에서는 값 없음. 시험 `src/screen-tier.test.ts`
- 최근 판 목록 (멤버 `recent`, `games/tft/recent.ts`): `games` `[{ id, at, p }]` (판 id, 시각 epoch ms, 등수 1~8, 최신순 최대 50), `seen` (받아 봤지만 안 세는 비랭크 판 id, 최대 60), `todo` (아직 못 받은 판 수 어림), `deep` (둘째 쪽까지 봄). 다른 참가자의 puuid 와 이름은 저장 안 함. 공개 응답에는 `recent: [{ at, p }]` 와 `recentTodo` 만. 칸이 없는 옛 저장본은 다음 갱신이 채움
- 시즌 나누기: 판마다 세트 번호 `s` 와 쓴 챔피언 `u` (`[id, 별]`) 를 같이 저장. 공개 응답의 `recent` 는 지금 시즌 것만이라 평균, 1등 수, 4등 안 비율에 지난 시즌이 안 섞임 (지금 시즌 = 방에서 본 가장 큰 세트 번호). 세트 번호가 없는 옛 판은 다음 갱신 때 다시 받아 채우고, 그때까지는 지금 시즌 첫 판 뒤의 것만 셈
- 방 응답 `tft` (`games/tft/together.ts`): `{ season, together: [{ at, cut?, r: [{ id, p, u }] }], recent: { <멤버>: [{ at, p, u }] }, champs, people: { <멤버>: { emblem, art, artName, stars } } }`. 같은 판 id 에 둘 넘게 있으면 같이한 판 (이번 시즌, 최대 300, 챔피언 `u` 는 최신 40판만, 나머지는 `cut: true`). `recent` 는 멤버별 이번 시즌 최근 20판. 판 id 는 안 내보냄
- 최근 판 채우기 (`games/tft-recent-fill.ts`): 추가, 갱신, 매일 수집이 하루 점을 받은 뒤 방 잠금 밖에서 뒤로 돎 (방 응답 `filling`, 화면은 3초마다 다시 읽음). 목록 한 번 (`count` 20) -> 처음 보는 판만 상세, 멤버 사이를 돌아가며 최신 판부터. 랭크 판이 20개가 안 차고 첫 쪽이 꽉 찼으면 둘째 쪽 (`start` 20) 까지 한 번만 (TFT match-v1 목록에는 큐 거르기가 없음, Riot 공식 문서 2026-12-20 확인)
- 채우기의 몫: 방 몫 3000 (`ROOM_TFT_DAILY_CALLS`, 12명이 첫날에 20판씩 차고 같이 한 사람 찾기를 몇 번 할 값. 300 은 8명에서 멈춘 실측 2026-12-22) 안에서 추가와 갱신 몫을 남기고 씀 (`TFT_KEEP_PER_MEMBER` 4 x 멤버, 방을 만든 날은 `TFT_KEEP_PER_OPEN_SEAT` 6 x 빈 자리도), Riot 하루 상한에서도 200 을 남김 (`TFT_KEEP_GLOBAL`). 한도기에서는 창의 70% 까지만 (`BACKGROUND_SHARE`) 써서 2분 100회 대기가 사람이 기다리는 호출을 막지 않음. 모자라면 받은 만큼 저장하고 다음 갱신이 이어 받음. 상세 하나의 실패는 그 판만 건너뛰고 다음 갱신에 다시, 연달아 셋이면 멈춤. 없어진 판 (404) 은 안 세는 판으로 기억해 다시 안 물음
- 최근 판 줄 (`public/js/tftrecent.js`, 순위 줄 `.meta` 끝): `recent` 에서 최근 20판 (최근순 칸, 색과 높이 = 등수), 평균 등수, 4위 이내 %, 1등 수. 못 받은 판은 흐린 빈 칸. 오늘 0판이면 마지막 판 때와 7일 판 수가 붙음 (받은 판이 전부 7일 안이면 `20+`). 좁은 줄에서는 칸을 통째로 뺌 (비율과 1등 수, 7일 판 수, 때 순서, 80px 이하면 줄 전체). 목록이 없으면 줄 자체가 없음 (시험 `src/screen-tft-recent.test.ts`, `src/games/tft-recent.test.ts`)
- 옛 저장본: 읽을 때 (`migrate`) `lv` 만 있는 TFT 점에 `rankScore`, `tierLabel` 을 채우고 `ocid` 칸에 있던 puuid 는 `puuid` 로 옮김. 메이플 저장본과 `game` 칸 없는 방은 그대로
- 방 응답 `budgetLeft` 는 TFT 방에서 Riot 계량기의 남은 수, `quotaLeft` 는 그것과 방 몫 남은 수 중 작은 쪽. 한도로 멈춘 갱신은 `lastRun.stop` (`quota`, `budget`), Riot 의 429 는 일시 오류. 마지막 추가 시각은 게임마다 따로 (`addedAt`, `room-view.ts lastAddedOf`). `refresh` 간격 (60초) 과 자동 갱신 간격은 메이플과 같은 규칙
- 호출 몫 (`store.ts`, 메이플 추가 몫 `addMeter` 와 같은 틀, 몫은 메이플과 따로 셈): 멤버 추가 시도 (성공 + 없음) 는 방마다 하루 24 (`ROOM_TFT_ADD_DAILY_ATTEMPTS`), 서비스 전체 100 (`TFT_ADD_DAILY_ATTEMPTS`), 넘으면 Riot 호출 없이 `add_quota` (429). 방마다 하루 Riot 호출 300 (`ROOM_TFT_DAILY_CALLS`, 추가, 갱신, 매일 수집, 최근 판 채우기 전부), 넘으면 `quota` 로 그 방만 멈춤. 어댑터가 호출마다 방 계량기를 전역 Riot 계량기보다 먼저 지남
- 추가 순서: 보이는 멤버 상한, 중복, 저장 상한 (24), 없음 기억 확인 -> 시도 몫 차감 -> Riot. 앞 단계에서 걸리면 Riot 호출도 시도 몫도 안 씀. 없음 기억 열쇠 = 방 코드 + NFC + 소문자 + trim 한 Riot ID, 최대 5000개 (넘으면 가장 오래된 것부터 버림)
- 매일 수집은 오늘 점 한 회차와 최근 판 이어 받기. Riot 한도가 다하면 그 방은 `quota` 로 건너뜀 (넥슨 방 수집을 멈추지 않음). 한 갱신 비용 = 멤버당 순위 1 + 오늘 매치 목록 1 + 최근 판 목록 1 + 새 매치 수만큼, 멤버 추가는 여기에 계정 조회 1 과 첫 채우기 (상세 최대 20, 비랭크가 많으면 둘째 쪽까지 목록 1 + 상세 최대 20). 끝난 매치는 메모리에 400개까지 기억해 (`TFT_MATCH_CACHE`) 다시 안 받음

## 병렬 작업 규칙

여러 작업이 동시에 붙어도 충돌이 줄 단위 (등록 목록 한 줄) 로만 나게 파일을 나눈다. 자기 묶음 파일만 고치고, 공용 파일 (`core.js`, `chart.js`, `app.css`, `store.ts`, `collect/nexon.ts`, `http.ts`) 을 바꿔야 하면 한 커밋에 그 변경만 먼저 올리고 알린다.

| 묶음 | 새로 만드는 파일 | 한 줄 추가 |
| --- | --- | --- |
| WP2 경험치표 총 경험치 | `src/derive/exp.ts`, `derive/exp-table.json`, `derive/common.ts` (+ 시험). 표시 (`sections/rank.js`, `sections/table.js`) 는 WP10 몫: `/derived` 응답의 `exp` 를 쓰면 된다 | 없음 |
| WP3 캐릭터 상세 탭 | `public/js/sections/detail.js`, `css/sections/detail.css`, `src/routes/detail.ts`, `src/collect/detail.ts` | `sections/index.js`, `app.ts`, `index.html` link |
| 상세 요약 (메이플로드 동등) | `src/derive/member-summary.ts` (+ 시험), `public/js/detail.js`, `css/sections/detail-summary.css` | `routes/detail.ts` summary 탭, `sections/detail.js` 탭 한 줄과 그리기, `index.html` link |
| WP4 칭호, 메달, 순위 변동, 라이벌, 오늘의 한 줄 | `src/derive/titles.ts`, `derive/room.ts`, `derive/news.ts` (+ 시험), `src/routes/derived.ts`, `public/js/sections/headline.js`, `badges.js`, `rankmove.js`, `rival.js`, `feed.js` | `sections/index.js`, `app.ts` |
| WP5 육각형, 시즌 레이스, 우리만의 점수 | `src/derive/hexagon.ts`, `derive/score.ts`, `derive/symbols.ts` (+ 시험), `public/js/sections/hexagon.js`, `race.js`, `score.js` | `sections/index.js` |
| WP6 장비 소식 | `src/collect/equipment.ts`, `src/derive/equipment-news.ts` (+ 시험), `public/js/sections/equipment.js` | `sections/index.js` |
| WP7 심볼, 헥사 소식, 피드, 투표, 결산 | `src/collect/symbol.ts`, `collect/hexa.ts`, `src/derive/feed.ts`, `derive/recap.ts` (+ 시험), `src/routes/votes.ts`, `public/js/sections/feed.js`, `sections/vote.js`, `sections/recap.js` | `sections/index.js`, `app.ts` |
| WP8b 개인 기록 (터줏대감, 휴식권, 단짝, 핸디캡, 등반, 잔디, 고스트, 시즌 첫날) | `src/derive/streaks.ts`, `derive/handicap.ts`, `derive/then-now.ts` (+ 시험), `src/routes/records.ts` (`/records`), `public/js/records.js`, `public/js/sections/climb.js`, `grass.js`, `ghost.js`, `then-now.js`, `css/sections/records.css`. 네 구역은 탭 "기록" 하나 (climb 만 data-tab, 나머지 data-notab) | `sections/index.js`, `app.ts`, `index.html` link |
| WP8d 방 안 쓰기 놀이 (짝, 응원, 예측, 개인 목표, 내기, 희귀도) | `src/social.ts`, `src/derive/social.ts`, `src/routes/social.ts` (+ 시험), `fixtures/demo-social.json`, `public/js/social.js`, `public/js/sections/pairs.js`, `cheer.js`, `mygoal.js`, `bets.js`, `rarity.js`, `css/sections/social.css` | `sections/index.js`, `app.ts`, `server.ts` (저장소와 정리), `index.html` link |
| WP8e 공유, 표정, 트랙, 클럽 | `src/derive/clubs.ts`, `src/og-png.ts`, `src/routes/share.ts` (+ 시험), `public/js/face.js` (+ `src/screen-face.test.ts`), `public/js/sections/track.js` (트랙과 다시보기 한 구역), `clubs.js` (결산 탭에 묶임), `sharecard.js`, `css/sections/share.css` | `sections/index.js`, `app.ts`, `index.html` link |
| WP8a 남은 몫 + WP8c 계정 소식, 심볼 숙제, 주간 계정, 장비 전당 | `src/derive/account-news.ts`, `derive/homework.ts`, `derive/ranking.ts`, `derive/hall.ts`, `src/collect/weekly.ts`, `src/routes/account.ts` (+ 시험), `fixtures/demo-account.json`, `public/js/account.js`, `public/js/sections/homework.js` (성장), `server.js`, `trophy.js` (경쟁), `hall.js` (장비), `css/sections/account.css` (`ac-` 접두) | `collect/nexon.ts` `Point.world`, `store.ts` `Member.weekly?` 와 `nexon`, `persist()`, `daily-run.ts` 주간 호출 한 줄, `news.ts` `extra`, `bundle.ts` 계정 소식 한 줄, `routes/derived.ts` 모의 붙이기 한 줄, `sections/index.js`, `app.ts`, `index.html` link |
| 8c 나머지 (직업 순위, 본캐 부캐, 패션왕, 연무장) | `src/derive/weekly-extra.ts` (+ 시험), `fixtures/demo-8c.json`, `public/js/sections/jobplay.js`, `css/sections/jobplay.css` (`jp-` 접두, 목록은 `ac-` 공용) | `collect/weekly.ts` 호출과 모의 합치기, `derive/ranking.ts` `WeeklyEntry` 선택 필드, `routes/account.ts` `extra` 한 줄, `sections/index.js`, `index.html` link |
| 방 설정 (시즌, 페이서, 배경, 결투 짝) | `src/room-settings.ts`, `src/routes/settings.ts` (+ 시험), `src/collect/pacer.ts`, `public/js/sections/settings.js`, `css/sections/settings.css` | `store.ts` `Room.settings` 와 설정 메서드, `daily-run.ts` 페이서 호출 한 줄, 시즌을 쓰는 경로의 인자 (`derived`, `contests`, `records`, `recap`, `share`, `social`, `votes`), `derive/duel.ts`, `backdrops.ts`, `recap.ts`, `bundle.ts` 선택 인자, `sections/headline.js` 배지, `sections/index.js`, `app.ts`, `index.html` link |
| 2차 묶음 2 기록 해설 (B7, B8, B11, B12, B16, B17, B18, B19, B23, B27) | `src/derive/title-tiers.ts`, `score-parts.ts`, `chemistry.ts`, `best-runs.ts`, `day-note.ts`, `ladder.ts`, `rings.ts`, `markers.ts`, `power-rank.ts`, `day-boundary.ts` (+ 시험), `src/routes/insights.ts` (+ 시험), `fixtures/demo-power-sample.json`, `fixtures/demo-duel-pin.json`, `public/js/insights.js`, `public/js/sections/tiers.js`, `scoreparts.js`, `chemistry.js`, `bestruns.js`, `daynote.js`, `ladder.js`, `rings.js`, `markers.js`, `powerrank.js`, `boundary.js`, `css/sections/insights.css` | `sections/index.js`, `app.ts`, `index.html` link, `routes/contests.ts` (`pinned`), `sections/duel.js` (표지) |
| 2차 묶음 1 경쟁 놀이 (결투, 토너먼트, 리그, 배경, 페이서, 썬데이, 환산, 운세) | `src/derive/duel.ts`, `tournament.ts`, `league.ts`, `backdrops.ts`, `pacer.ts`, `sunday.ts`, `exp-convert.ts`, `fortune.ts` (+ 시험, `contest-test-helpers.ts`), `src/routes/contests.ts` (+ 시험), `fixtures/demo-pacer.json`, `public/js/contests.js`, `public/js/sections/duel.js`, `tournament.js`, `league.js`, `backdrop.js`, `pacer.js`, `sunday.js`, `convert.js`, `fortune.js`, `css/sections/contests.css` | `sections/index.js`, `app.ts`, `index.html` link, `sections/rank.js` (줄 클래스 한 줄과 import) |
| 서버 값 정합 (일수, 경험치 단위, 기간, 신선도) | `src/period.ts`, `src/routes/period.test.ts`, `fixtures/demo-pairs-fail.json` | `derive/common.ts`, `exp.ts`, `room.ts`, `recap.ts`, `titles.ts`, `score.ts`, `social.ts`, `duel.ts`, `clubs.ts`, `ladder.ts`, `bundle.ts` 최소 줄, 기간을 받는 경로 (`derived`, `contests`, `records`, `recap`, `insights`, `share`, `social`, `votes`, `detail`) 와 `rooms.ts` 신선도, `sections/ladder.js`, `detail.js` 날짜 한 줄 |
| 2차 멤버 꾸미기, 두 배 도전, 시즌 보관함 (B9, B15, B21, B26, B28) | `src/derive/member-prefs.ts`, `double-challenge.ts`, `season-archive.ts` (+ `member-prefs.test.ts`), `src/routes/member-prefs.ts`, `seasons.ts` (+ `member-prefs.test.ts`), `fixtures/demo-prefs.json`, `public/js/prefs.js`, `public/js/sections/memberprefs.js`, `challenge.js`, `seasons.js`, `css/sections/prefs.css` (`pf-` 접두) | `room-settings.ts` 필드 둘, `store.ts` `Room.seasons` 와 메서드 둘, `routes/contests.ts`, `routes/derived.ts`, `derive/bundle.ts`, `sections/rank.js`, `sections/detail.js`, `sections/index.js`, `app.ts`, `index.html` link |
| 2차 쓰기 놀이 (찌르기 B1, 소식 댓글 B25) | `src/derive/poke.ts`, `derive/comments.ts` (+ `poke.test.ts`), `src/routes/writeplay.test.ts`, `src/screen-comments.test.ts`, `public/js/comments.js`, `public/js/sections/poke.js`, `css/sections/writeplay.css` (`wp-` 접두) | `social.ts`, `routes/social.ts`, `fixtures/demo-social.json`, `sections/index.js`, `index.html` link, `sections/feed.js` 훅 한 줄, `sections/weekboard.js` 찌르기 한 줄과 아이콘 |
| 2차 지난 시즌의 나 (B28 고스트) | `public/js/sections/seasonghost.js`, `src/derive/season-ghost.test.ts` | `derive/season-archive.ts` (`ghostOf`, `ghostView`, `fitSeason`), `routes/seasons.ts`, `sections/index.js` 한 줄 |
| 2차 남은 것 (B26 업적 표 건너뛰기, B15 결산과 투표, B6 자리, IP 가명 비밀) | `src/screen-layout.test.ts` | `derive/double-challenge.ts` (`tiersWithSkips`), `routes/insights.ts`, `routes/member-prefs.ts`, `derive/recap.ts`, `derive/season-archive.ts`, `routes/recap.ts`, `routes/votes.ts`, `shell.js LAYOUT` 한 줄, `daily-hmac.ts`, `store.ts`, `social.ts`, `votes.ts` 열쇠 한 줄씩, `server.ts`, `deploy-maple-room.yml`, `deploy/install-mois2.ps1` |
| 2차 직업 1위와 베스트 드레서 (B6, B22) | `src/derive/dresser.ts`, `src/routes/dresser.ts` (+ `dresser.test.ts`), `fixtures/demo-dresser.json`, `public/js/sections/joblead.js`, `dresser.js`, `css/sections/dresser.css` | `collect/weekly.ts` 호출 한 묶음, `derive/weekly-extra.ts` (`classTopOf`, `outfitOf`, `jobLeadView`), `derive/ranking.ts` `WeeklyEntry` 선택 필드 둘, `votes.ts` `dress` 상자, `fixtures/demo-8c.json`, `sections/index.js`, `app.ts`, `index.html` link |
| 3차 분야별 1등과 그림 (C1~C9, C32) | `src/derive/spot-days.ts`, `awards.ts`, `h2h.ts`, `quadrant.ts`, `form.ts`, `play-style.ts`, `exp-share.ts`, `level-gauge.ts`, `forecast.ts`, `level-splits.ts` (+ 시험), `src/routes/spotlight.ts` (+ 시험), `public/js/spotlight.js`, `public/js/sections/awards.js`, `h2h.js`, `formcard.js`, `quadrant.js`, `style.js`, `splits.js`, `expshare.js`, `gauge.js`, `forecast.js`, `css/sections/spotlight.css` (`sp-` 접두) | `sections/index.js`, `shell.js` (`TABS` 칩 셋, `LAYOUT` 줄), `app.ts`, `index.html` link |
| 3차 둘째 묶음 (C10, C12~C15, C17~C31) | `src/derive/leader-gap.ts`, `moments.ts`, `growth-type.ts`, `room-meter.ts`, `festival.ts`, `perfect-week.ts`, `char-age.ts`, `stripes.ts`, `gain-box.ts`, `rank-spread.ts`, `week-split.ts`, `effort-range.ts`, `condition.ts`, `power-index.ts`, `level-race.ts`, `eta-check.ts`, `symbol-map.ts`, `hexa-progress.ts`, `only-you.ts` (+ 시험), `src/routes/spotlight2.test.ts`, `public/js/spotdraw.js`, `public/js/sections/gap.js`, `moments.js`, `gtype.js`, `meter.js`, `festival.js`, `perfect.js`, `age.js`, `stripes.js`, `gainbox.js`, `rankspread.js`, `weeksplit.js`, `effort.js`, `condition.js`, `powerindex.js`, `lvrace.js`, `eta.js`, `symbolmap.js`, `hexaprog.js`, `onlyyou.js`, `css/sections/spotlight2.css` (`sx-` 접두) | `routes/spotlight.ts` (import, 응답 키, 스냅샷 붙이기와 캐시 열쇠), `sections/index.js`, `shell.js` (`TABS` 칩 셋 리듬, 레벨, 심볼, `LAYOUT`, `LEAD` 줄), `index.html` link |
| 4차 매일과 주 마감 (D1~D10, D12, D13, D27) | `src/derive/thresholds.ts`, `daily-missions.ts`, `yesterday-podium.ts`, `streak-risk.ts`, `pair-streaks.ts`, `week-race.ts`, `week-bingo.ts`, `week-vs-last.ts`, `that-day.ts`, `laurel.ts`, `daily-fact.ts` (+ 시험), `public/js/sections/thresholds.js`, `missions.js`, `podium.js`, `streakrisk.js`, `pairstreak.js`, `weekrace.js`, `bingo.js`, `weekvs.js`, `thatday.js`, `laurel.js`, `dailyfact.js`, `css/sections/spotlight3.css` (`d4-` 접두) | `routes/spotlight.ts` (`// 4차` 묶음의 import 와 응답 키, `compIds`), `sections/index.js`, `shell.js` (`TABS` 칩 매일과 마감, `LAYOUT`, `LEAD` 줄), `index.html` link |

저장 형식 (`store.ts` 의 `Room`, `Member`) 에 필드를 더하는 묶음은 선택 필드 (`?`) 로만 더해 옛 저장본을 그대로 읽게 한다.

## 파생 묶음 쓰는 법 (화면)

- `rank.js` 와 `table.js` 는 `derived.exp[멤버 id]` 를 쓰면 된다: `totalExp` (10진 문자열), `formatExp` (「1.23조」), `todayGainText`, `paceText` (7일 평균), `rank` (총 경험치 순위). 첫 화면 순위 기준 (총 경험치) 과 같은 순서
- 화면은 `public/js/derived.js` 의 `derived()` 로 받는다. 방이 바뀌거나 갱신 시각이 바뀌면 다시 받고, 받은 뒤 `render()` 를 한 번 부름
- 오늘의 한 줄 (`#headline`) 은 묶음이 오면 `headline.js` 가 맡는다 (`data-owner`). 오기 전에는 `rank.js` 기본 문장
- 장비 소식 (WP6) 은 `deriveBundle(room, { equip })` 의 `equip` 으로 넣으면 `feed.js` 소식에 같이 섞인다
- 판정 기록 (추천안으로 진행, 2026-12-18): 꾸준왕 동점은 모두 받음. 비교 문장은 「레벨 n 차이, 총 경험치 x배, 한 레벨 무게 y배」

## 한계

- 넥슨 호출은 키당 하루 약 1000회. 캐릭터 하나 처음 넣을 때 최대 약 94회라 방 몫 36회로는 며칠에 나눠 채움
- 로그인은 라이엇 ID 권한에만 씀. 편집 키를 잃으면 되찾는 길 없음
- 경험치 절대량은 `derive/exp-table.json` 이 아는 레벨 (1~350) 까지만. 넥슨이 필요 경험치를 바꾸면 표 갱신 필요
- 같은 방 작업 중 (과거 채우기, 갱신) 의 추가와 갱신은 busy 로 거절
- 저장은 JSON 파일 하나. 프로세스 하나 전제 (여러 프로세스가 같은 폴더를 쓰면 덮어씀)
- 실패 추가 상한 없음 (사용자 2026-12-18 결정). 편집 키 방 몇 개가 서로 다른 없는 닉네임으로 전역 추가 몫을 다 쓰는 보안 리뷰 3 R5 재현은 남음 (방마다 하루 48회, 전역 10% 상한만)
