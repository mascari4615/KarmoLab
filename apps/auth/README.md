# Karmo 계정 서버 (auth.mascari4615.com)

신원 데이터를 쓰는 유일한 곳. Node 22.18 이상, `.ts` 직접 실행, 런타임 의존성 0, 저장은 `node:sqlite`.

- 여기 있는 것: id, handle, 보이는 이름, 그림 주소, 가입일, 디스코드 신원, 복구 코드, 패스키, 보안 기록, handle 색인 (옛 이름, 지운 이름), 세션. 메모리: 연결 코드, 로그인 표, 패스키 등록 도전값, 이미 쓴 로그인 왕복과 도전값, 긴 돌아갈 주소
- 봇에 남는 것: records, footprint, visibility, card, works, notify, weeklyDm, weeklyDmSentWeek, following, blocked

```
npm test
npm run typecheck
AUTH_CREATE_DB=1 AUTH_DATA=./data node src/server.ts   # 로컬 첫 실행
```

## 환경 변수

| 이름 | 뜻 |
| --- | --- |
| `AUTH_DATA` | `auth.db` 와 `backups/` 폴더. 기본 `apps/auth/data` |
| `AUTH_CREATE_DB=1` | DB 가 없을 때 새로 만듦. 평소에는 넣지 않음 |
| `AUTH_PUBLIC_PORT`, `AUTH_INTERNAL_PORT` | 기본 4640, 4641. 주소는 127.0.0.1 고정 |
| `CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `AUTH_OAUTH_REDIRECT_URI` | 디스코드 로그인. redirect 기본 `https://auth.mascari4615.com/auth/discord/callback` |
| `ADMIN_IDS` | 운영자 디스코드 id 목록 (쉼표). 바꾸고 다시 켜면 달라진 계정이 `account.updated` 로 실림 |
| `AUTH_KEY_KL`, `AUTH_KEY_KARMOGG` | 내부 API 열쇠, 32자 이상. 없으면 그 서비스는 못 부름 |
| `KARMOLAB_RP_ID`, `KARMOLAB_RP_ORIGINS` | 패스키. 기본 rpId `blog.mascari4615.com` (바꾸면 기존 패스키가 안 열림) |

## 저장

WAL, `synchronous=FULL`, `BEGIN IMMEDIATE`. 기동 때와 하루마다 `VACUUM INTO` 백업 (14개).
DB 가 깨졌거나 비었거나, 없는데 백업이 남아 있으면 기동하지 않음.
### 백업에서 되살리기

1. 서비스를 멈춤
2. `auth.db`, `auth.db-wal`, `auth.db-shm` 을 치우고 백업을 `auth.db` 로 복사
3. 꼭 이어서: `npm run rotate-epoch -- --data C:\ProgramData\karmo-auth\data`
4. 서비스를 켬

3 을 빼면 안 됨. 백업의 epoch 는 옛것 그대로라, 변경 번호가 다시 쌓여 읽는 쪽의 cursor 를 지나면 되살린 것을 아무도 못 알아챔. epoch 를 바꾸면 읽는 서비스는 `409 reset_required` 를 받고 snapshot 부터 다시 읽으며 자기 로그인을 끊음.
계정 서버의 로그인도 이때 전부 끊음 (백업 뒤에 로그아웃한 것이 되살아나지 않게). 복구 코드와 패스키는 백업 시점 것이 되살아남.

## 공개 API (`https://auth.mascari4615.com`)

- 쿠키 `__Host-karmo_auth` (HttpOnly, Secure, SameSite=None, 90일). 화면은 `credentials: 'include'`
- GET 이 아닌 모든 요청은 허락한 `Origin` 필수 (몸통이 없어도). 아니면 403 `bad_origin`
- 허락 출처: blog, lab, `localhost:4000`, 루프백 8800~8899. KarmoGG 출처는 `/auth/ticket` 만
- 오류: `{ error, requestId }`, 머리 `X-KL-Request-Id`
- `account` 모양: `{ handle, displayName, avatarPath, joinedAt }`. `avatarPath` 는 봇의 `/kl/u/<handle>/avatar` (없으면 null)

| 경로 | 요청 | 응답 |
| --- | --- | --- |
| `GET /healthz` | | `{ ok, login: 'discord' \| 'disabled' }` |
| `GET /auth/discord?return=<url>` | | 디스코드로 302. 돌아올 때 `?kl_login=ok\|failed\|unconfigured`. 데스크톱 (`http://127.0.0.1:<port>/kl/desktop-callback`) 은 `&code=` 도 |
| `POST /auth/logout` | | `{ ok }` |
| `POST /auth/recovery` | `{ code }` | `{ account, left }`, 401 `bad_code` |
| `POST /auth/link` | `{ code }` | `{ account }`, 401 `bad_code` |
| `POST /auth/passkey/challenge` | | `{ key, challenge, rpId }` |
| `POST /auth/passkey` | `{ key, id, clientDataJSON, authenticatorData, signature }` | `{ account }`, 400 `challenge_expired`, 401 `bad_passkey` |
| `POST /auth/ticket` | `{ aud: 'kl' \| 'karmogg' }` | `{ ticket }` (60초, 한 번). 400 `bad_audience`, 403 `bad_origin`, 401 `not_signed_in` |
| `GET /me` | | `{ account: null }` 또는 `{ account: { ..., profileUrl } }` |
| `PATCH /me` | `{ displayName }` | `{ account }`, 400 `bad_name` |
| `DELETE /me` | | `{ ok }`. 되돌릴 수 없음 |
| `POST /me/merge` | `{ code }` (합칠 계정의 복구 코드) | `{ account, mergedHandle }`, 401 `bad_code`, 400 `same_account` |
| `GET /me/recovery-codes` | | `{ left }` |
| `POST /me/recovery-codes` | | `{ codes, note }` |
| `POST /me/link-code` | | `{ code, expiresAt }` |
| `GET /me/sessions` | | `{ sessions: [{ id, createdAt, lastSeenAt, device, current }] }` |
| `POST /me/sessions/<id>/revoke` | | `{ revoked }` |
| `POST /me/sessions/revoke-others` | | `{ revoked: <개수> }` |
| `GET /me/security` | | `{ events: [{ at, kind, device?, detail? }] }` |
| `GET /me/passkeys` | | `{ passkeys: [{ id, label, createdAt, lastUsedAt }] }` |
| `POST /me/passkeys/challenge` | | `{ challenge, rp: { id, name }, user: { id, name, displayName }, exclude }` |
| `POST /me/passkeys` | `{ clientDataJSON, attestationObject, label? }` | `{ passkeys }`, 400 `challenge_expired` / `bad_passkey`, 409 `already_registered` |
| `DELETE /me/passkeys/<id>` | | `{ removed, passkeys }` |

로그인이 필요한 경로는 없으면 401 `not_signed_in`.

### 코드와 맞혀 보기 상한

- 복구 코드: 28 자 (138 비트), 네 자씩. 옛 8 자 코드도 그대로 통함
- 연결 코드: 손으로 치는 것 12 자, 데스크톱 로그인이 주소에 실어 보내는 것 28 자
- 실패만 셈. 넘으면 429 `too_many_attempts` (`/auth/recovery`, `/auth/link`, `/auth/passkey`, `/me/merge`)
- 주소 (`CF-Connecting-IP`) 별 상한은 전부에. 전체 상한은 짧은 코드 (28 자 미만: 옛 8 자 복구 코드, 손으로 치는 12 자 연결 코드) 에만. 남이 실패를 쌓아도 28 자 코드와 패스키 로그인은 안 막힘

| 갈래 | 창 | 주소별 | 전체 (짧은 코드만) |
| --- | --- | --- | --- |
| 복구 코드 | 1시간 | 10 | 100 |
| 연결 코드 | 15분 | 10 | 50 (닿으면 손으로 치는 코드를 전부 버림) |
| 패스키 | 15분 | 20 | 없음 |
| 디스코드가 거절한 로그인 (답을 기다리는 것도 셈) | 15분 | 30 | 없음. 넘으면 `kl_login=failed` |

- IPv6 는 /64 한 묶음을 한 주소로 셈
- 디스코드 왕복과 패스키 로그인 도전값은 서버에 안 쌓고 서명해 맡김 (`src/sealed.ts`). 로그인 없이 쏟아부어도 남의 것이 안 밀려남. 다시 켜면 진행 중이던 로그인만 처음부터. 패스키 도전값은 성공했을 때 소모
- 로그인 표는 계정마다 20, 연결 코드는 계정마다 5 까지. 넘으면 자기 옛것부터 버림
- 돌아갈 주소가 128 자를 넘으면 전체는 메모리에 1000 개까지. 밀려나거나 다시 켜면 질의와 `#` 뒤를 뗀 주소로, 경로도 길면 첫 화면으로 돌아감

## 다른 서비스의 로그인

1. 화면: `POST https://auth.mascari4615.com/auth/ticket {aud}` (`credentials: 'include'`)
2. 화면이 표를 자기 서비스 서버에 건넴
3. 서버: `POST http://127.0.0.1:4641/internal/ticket/verify {ticket}`
4. 서버는 자기 세션에 `accountId` 와 `sessionId` 를 함께 담고, 변경 목록의 `session.revoked`, `account.deleted`, `account.merged` 를 보고 끊음

## 내부 API (`http://127.0.0.1:4641`, 터널에 올리지 않음)

`Authorization: Bearer <서비스 열쇠>`. 열쇠가 aud 를 정함. 틀리면 401 `bad_key`. `GET /healthz` 만 열쇠 없이.

계정 모양은 열쇠마다 다름.

- `kl`: `{ id, handle, displayName, admin, avatarUrl, createdAt, discordId, discordUsername }`
- `karmogg`: `{ id, handle, displayName, admin }`

| 경로 | 응답 |
| --- | --- |
| `POST /internal/ticket/verify {ticket}` | `{ accountId, handle, displayName, admin, sessionId }` (`kl` 은 `avatarUrl`, `createdAt`, `discordId`, `discordUsername` 추가). 401 `bad_ticket` (없음, 지남, 다른 aud, 그사이 로그아웃) |
| `GET /internal/snapshot` | `{ epoch, cursor, accounts: [...], aliases: [{ handle, accountId }], tombstones: [handle] }` |
| `GET /internal/changes?since=<cursor>&epoch=<epoch>&limit=<=500` | `{ epoch, cursor, more, changes }`, 409 `{ error: 'reset_required', epoch }` |
| `POST /internal/events` (`kl` 만) | `{ accountId, kind: 'visibility-changed', detail?, device? }` -> `{ ok }` |

`changes` 의 한 칸은 `{ cursor, type, at, ... }`.

| type | 칸 | 읽는 쪽이 할 일 |
| --- | --- | --- |
| `account.updated` | `accountId`, `account` (이미 지워졌으면 null) | 사본 갱신 (`admin` 포함). 새 계정, `ADMIN_IDS` 변경도 이 종류 |
| `account.deleted` | `accountId`, `handles` (옛 이름 포함) | 사회 데이터 삭제, 글쓴이 지우기, following / blocked 에서 이름 제거 |
| `account.merged` | `keepId`, `mergedId`, `keepHandle`, `mergedHandle` | 사회 데이터 합치기 (기록 합집합, 발자국 날짜별 합, following / blocked 합집합), `mergedId` 세션 끊기 |
| `session.revoked` | `accountId`, `sessionIds` | 그 세션에서 만든 자기 세션 끊기 |

읽는 법: 처음에 `snapshot`, 그 `cursor` 와 `epoch` 로 `changes` 를 이어 읽음. 처리한 `cursor` 는 자기 쪽에 저장. 같은 칸을 두 번 처리해도 안전하게.
세션 만료 (90일) 는 목록에 안 실림.

## Cutover (옮기기)

브랜치를 한 번에 push 하면 계정 서버와 데이터가 없는 채로 봇과 화면이 배포됨. 두 번에 나눠 합치고, 그 사이에 데스크톱 판과 데이터 옮기기를 둠.

| 단계 | main 에 들어가는 것 | 그 push 로 일어나는 일 |
| --- | --- | --- |
| 합치기 A | `apps/auth`, `.github/workflows/deploy-auth.yml` 만 | 계정 서버 시험만. 배포는 `AUTH_DEPLOY_ENABLED` 가 `true` 일 때만 |
| 데스크톱 (따로 승인) | `apps/karmolab-tauri` 커밋 | `karmolab-tauri-release.yml` 이 자동으로 판을 올려 배포 |
| 합치기 B | 나머지 전부 | 봇, KarmoGG, 화면 자동 배포 |

합치기 A 에 넣을 커밋은 `git log --reverse --oneline origin/main..<브랜치> -- apps/auth .github/workflows/deploy-auth.yml` 로 골라 cherry-pick. 다른 경로가 섞인 커밋이 나오면 멈추고 가름. 합치기 B 는 그 뒤 브랜치를 새 main 위로 rebase 해 합침.

### 1. 합치기 A 와 계정 서버 준비

1. `gh variable list` 에 `AUTH_DEPLOY_ENABLED=true` 가 없는지 확인하고 합치기 A
2. MOIS2 (관리자 PowerShell): 계정 서버 전용 checkout 을 만듦. 배포 workflow 는 DB 가 생긴 뒤에야 돌아서 처음 것은 손으로
   ```
   git init -q C:\ProgramData\karmo-auth\repo
   cd C:\ProgramData\karmo-auth\repo
   git remote add origin https://github.com/Mascari4615/KarmoLab.git
   git sparse-checkout set --cone apps/auth
   git fetch --depth 1 origin main
   git checkout -q FETCH_HEAD
   powershell -ExecutionPolicy Bypass -File apps\auth\deploy\install-mois2.ps1
   ```
3. secrets, variables (`.github/workflows/deploy-auth.yml` 머리말), 디스코드 개발자 포털 redirect 추가, `auth.mascari4615.com` DNS 와 터널 (-> `127.0.0.1:4640`)

### 2. 데스크톱 판 (소유자 승인 뒤)

`apps/karmolab-tauri` 커밋만 main 에 올림. 새 판은 봇과 계정 서버 양쪽에 로그인하므로 옮기기 전에 내도 됨. release 가 끝난 것을 확인하고 다음으로.

### 3. 봇을 멈추고 옮기기

여기서 합치기 B 까지 봇이 꺼져 있음. 옮긴 뒤 옛 장부에 쓰인 변화는 사라지므로 다시 켜지지 않게 둠.

1. `gh workflow disable deploy-discord-bots.yml` 후 돌고 있는 판이 없는지 확인. 이 workflow 는 봇 경로의 아무 push 에나 옛 봇을 다시 켬
2. MOIS2 (관리자). 재부팅에도 안 켜지게:
   ```
   nssm stop karmolab-bot-prod
   nssm set karmolab-bot-prod Start SERVICE_DEMAND_START
   $bot = nssm get karmolab-bot-prod AppDirectory
   Get-FileHash "$bot\data\karmolab-accounts-state.json"   # 적어 둠
   ```
   health 알림 (`yawnbot-health.yml`) 이 울리는 것은 정상
3. 같은 창에서 계정 서버 checkout 의 코드로 옮김. 새 사회 파일 자리는 봇이 읽는 `<봇>\data\karmolab-social-state.json`
   ```
   cd C:\ProgramData\karmo-auth\repo\apps\auth
   npm run migrate -- forward --state "$bot\data\karmolab-accounts-state.json" --data C:\ProgramData\karmo-auth\data --social "$bot\data\karmolab-social-state.json"
   ```
   `errors` 가 비고 개수가 맞으면 같은 명령에 `--write`
4. `AUTH_DEPLOY_ENABLED=true` 후 `deploy-auth.yml` 실행. MOIS2 의 `/healthz` 확인

### 4. 합치기 B

1. 옛 장부의 해시가 적어 둔 값과 같은지 확인. 다르면 계정 서버를 멈추고 `data` 의 `auth.db*` 와 `backups`, 새 사회 파일을 치운 뒤 옮기기부터 다시
2. secrets `AUTH_KEY_KL`, `AUTH_KEY_KARMOGG` 확인
3. `gh workflow enable deploy-discord-bots.yml` 하고 곧바로 합치기 B (사이에 다른 push 가 끼면 옛 봇이 켜짐)
4. 봇 배포가 끝나면 `nssm set karmolab-bot-prod Start SERVICE_AUTO_START`, `/kl/health` 확인
5. 봇 배포가 실패하면 workflow 가 직전 dist (옛 봇) 를 켤 수 있음. 곧바로 `nssm stop karmolab-bot-prod` 하고 고쳐 올리거나 아래 되돌리기

모두 다시 로그인해야 함 (쿠키 주소가 바뀜). 옮기기 전에 지운 계정의 이름은 옛 장부에 안 남아 있어 tombstone 이 안 됨.

### 되돌리기

`npm run migrate` 는 `--write` 가 없으면 미리 보기. 옛 파일은 읽기만 하고, 이미 있는 파일은 덮어쓰지 않음.

```
npm run migrate -- reverse --data C:\ProgramData\karmo-auth\data --social <봇>\data\karmolab-social-state.json --out <새 파일>
```

`--write` 로 쓴 파일을 옛 장부 자리에 둠. 옮긴 뒤의 새 계정, 이름 변경, 삭제가 반영됨. 세션은 비어 있음.
사회 데이터는 봇이 `karmolab-social-state.json` 모양 (`{ version: 1, accounts: { <id>: { records, ... } } }`) 을 유지해야 실림.
