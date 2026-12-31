# Karmo Launcher

내 프로그램 (KarmoLab, Dash, WM 등) 라이브러리. 목록, 받기, 설치, 버전, 실행, 제거. Steam 결의 사용자용 런처.

- 정본: memo `changes/launcher.md`, 조사 `notes/launcher/references-2026-09-25.md`
- 목록: `manifest.json` (이 파일이 main 에 올라가면 런처가 raw 주소로 읽음). 개발 중 로컬 파일은 `KARMO_LAUNCHER_MANIFEST=<경로>`
- 백엔드 `src-tauri/src/lib.rs`, 화면 `ui/` (번들러 없음)
- 로컬 실행: `npm run dev`. 릴리스 없이 실제 앱으로 확인. 식별자가 달라 설치된 런처와 같이 켜지고, 제목 옆 버전이 `v0.0.0-dev`, 자동 업데이트 안 함. 데이터 폴더도 별도지만 NSIS 앱 설치와 제거는 이 PC 의 실제 앱을 건드림. 앱 자동 업데이트 설정이 켜져 있으면 로컬 판도 실제 앱을 업데이트함. 설치된 런처가 자동 업데이트되면 로컬 판도 같이 꺼짐 (2026-11-05 시각 일치로 판단, 실행 파일 이름이 같음). 다시 `npm run dev`
- 화면만 보기: `node scripts/ui/serve.mjs` 뒤 브라우저. 실제 `ui/` 에 가짜 백엔드 (`scripts/ui/fake.js`) 만 끼움. 앱과 같은 CSP, Windows 없이도 됨. 상황 (처음 까는 PC, 오프라인, 받다가 실패 등) 은 주소 뒤에 붙임
- 시험: `npm test` (판단과 무대 계산, Rust), `npm run test:ui` (Playwright 로 화면을 실제로 누름)
- 설치판: `npm run build` (NSIS). 실측 시험: `cd src-tauri && cargo test -- --include-ignored`
- 설치 형식 (`install.format`): `nsis` (설치 프로그램, 상태는 HKCU Uninstall 레지스트리, 런처 밖에서 깐 것도 보임, minisign 서명 필수), `zip` (런처 데이터 폴더 `apps/<id>` 에 풂, 상태는 `.karmo-version`, GitHub 자산 sha256 필수, 실행 설정은 설치된 묶음의 `karmo-launch.json` (`entry`, `exe`, `console`, `env`) 이 정본이고 그 파일이 없는 옛 묶음만 목록의 `install.entry`, `install.exe`, `install.env` 로 띄우되 터미널은 숨기지 않음, 끄기는 그 `exe` 와 그것을 띄운 `cmd.exe`, `node.exe` 부모까지 강제 종료), `local` (받지 않음, 작업 폴더 아래 `local.path` 가 있으면 `local.run` 실행)
- 최신 판 (`source.type`): `tauri-latest` (catalog 먼저, 없으면 latest.json), `gh-release` (`repo` 릴리스에서 `tag_prefix`, `asset_prefix`, `asset_suffix` 가 맞는 첫 자산)
- 비공개 목록: memo 저장소 `data/launcher/apps.json`. 런처에 GitHub 토큰이 있을 때만 받아 공개 목록 뒤에 붙임. 토큰은 자격 증명 관리자 `karmo-launcher:github`. 화면 오른쪽 위 열쇠에서 붙여 넣기 또는 이 PC 의 git 로그인 (`git:https://github.com`) 복사
- 동시 작업: 진행 상태는 앱별. 한 앱을 받는 동안 다른 앱을 조작할 수 있음. NSIS 설치와 제거 프로그램만 한 번에 하나 (`native_setup_turn`). 런처 자체 업데이트는 앱 작업이 다 끝난 뒤. 켤 때, 30분마다, 창을 열 때 (1분 간격) 확인, 설정의 "업데이트 확인" 과 다운로드 창의 "지금 확인" 으로 손으로도 확인
- 외부 명령을 창 없이 띄우지 않음. 레지스트리, 프로세스, 자격 증명은 Windows API (Defender 오탐 2026-11-02, memo `changes/launcher.md`)
- 설치 화면: `setup/`. 자체 창이 안에 넣은 NSIS 설치 파일을 숨겨 실행. 릴리스 첨부 `Karmo-Launcher-Setup.exe`, NSIS 설치 파일도 유지. 런처 자체 업데이트는 `installMode` `quiet`
- 받기: 판마다 조각 파일 `<id>-<판>.part`. 끊기거나 일시정지하면 Range 로 이어 받고, 다 받은 뒤 이름을 바꿔 서명과 해시 확인. 받기 전 남은 공간 확인 (nsis 나머지 + 전체, zip 나머지 + 전체 3배, 추정). 일시정지 상태는 `prefs.paused`
- 되돌리기: zip 앱은 판이 바뀔 때 옛 판을 `apps/<id>.prev` 에 하나 보관 (디스크를 그만큼 더 씀), 속성에서 맞바꿈. 되돌린 판의 최신 판은 `apps.<id>.skip` 으로 자동 업데이트 제외, 더 새 판이나 손 설치로 풀림. nsis 앱은 옛 릴리스를 안 남겨서 아직 안 됨
- 노트북 빌드 고르기 (Steam 베타 자리): 항목에 `builds: "laptop"` 이 있으면 속성 창에 빌드 칸. 첫 줄 기본 (최신 릴리스), 아래 laptop-ops `/dash/builds` 의 PC zip (GitHub 토큰으로 조회). 받기는 `/dl` 서명 링크 + 다운로드 비밀번호 (설정 또는 빌드 칸 입력란, 자격 증명 `karmo-launcher:laptop-dl`). 저장하거나 받기 전에 `laptop_dl_check` 가 목록의 받기 링크 하나로 노트북에 확인 (맞음, 틀림 401, 확인 못 함). 설정은 저장 여부와 확인 결과를 보이고, 저장돼 있고 틀리지 않았으면 입력칸 대신 바꾸기, 다시 확인, 지우기. 틀리면 속성 창을 닫지 않고 그 자리에서 다시 넣게 함, sha256 은 laptop-ops 값. 고른 빌드는 `apps.<id>.build` 로 고정돼 자동 업데이트 제외, 기본으로 돌리면 최신 릴리스 설치. 설치 판 이름 `<버전>+<실행 번호>`. 정본 memo `notes/launcher/builds/README.md`
- PC 간 설정: 즐겨찾기와 앱별 업데이트 방식만 memo `data/launcher/sync.json` 에 (GitHub API, 앱별 `syncAt` 이 큰 쪽이 이김). 켤 때, 30분마다, 바꾸고 20초 뒤. 쓰기 권한 있는 토큰 필요. 실행 시간과 머신 현황은 안 올림 (현황은 Dash)
- 로그: 앱 로그 폴더 `launcher.log` (1MB 넘으면 `launcher.old.log`). 시작, 자체 업데이트, 설치. 설정의 "로그 폴더 열기". 토큰을 남기지 않음
- 알림: 창을 안 볼 때 앱 업데이트 끝과 판마다 첫 실패. 설정으로 끔. 창 안에는 토스트 (`toast()`): 설치 끝과 실패 (자동은 판마다 첫 실패만), 손으로 한 런처 업데이트 확인 결과, 비밀번호 저장과 확인 결과. 받기 연결 실패 글은 호스트만 남기고 주소는 안 남김 (`net_err`, 서명 링크 보호) 트레이: 열기, 실행, 업데이트 확인, 끝내기
- 자동 업데이트: 판단은 `ui/updates.js` (시험 `node --test scripts/updates.test.mjs`), 실행은 `ui/app.js` 받기 줄. 30분마다 확인, 자동은 줄을 서서 동시에 둘, 손으로 누른 것은 바로 시작, 앱이 떠 있으면 꺼질 때까지 미룸. 설치가 끝난 판은 상태 답을 기다리지 않고 바로 새 판으로 보고, 그 전에 물은 답은 버림. 다시 재도 옛 판이면 (PC 를 다시 켜야 바뀌는 앱) 런처를 다시 켜기 전까지 같은 판을 자동으로 또 받지 않음. 앱별 방식 `auto`, `priority`, `launch`, `off`. 설정은 `settings.json` 의 `prefs`. 실측 memo `notes/launcher/e2e-auto-update-2026-11-05.ps1`
- 로컬 서버 항목: `local.open`의 루프백 HTTP 주소에서 상태 확인과 시작·중지 대기에 쓸 포트를 읽음. 이미 열려 있으면 브라우저만 엶. 주소가 없는 기존 항목은 `local.port` 사용. `local.stop`은 끄는 명령 (`{path}` 치환), 두 번 눌러 실행하고 포트가 닫히길 15초까지 기다림. `local.remote`는 HTTPS 원격 주소, 이 PC에 파일이 없으면 주 버튼, 있으면 보조 버튼.
- 트레이 시작: 인자 `--tray`. Windows 시작 등록은 설정에서 켤 때만 (HKCU Run)
- 설정: 판 전체 화면. 런처 관리인이 서고 대사는 목록 `launcher.cast.lines.settings` (원본 memo `characters/mascot-launcher/launcher.json`). 하늘 (`prefs.sky`: `now`, `day`, `dusk`, `night`, `system`), 화면 움직임 (`prefs.motion`), 캐릭터 표시 (`prefs.mdd`). 옛 `prefs.theme` 는 `skyMode()` 가 이어받음
- 마스코트: `art.mascot` 은 `ui/img/mascot-<이름>.webp` (공개), `art.mascot_private` 는 memo `data/launcher/mascots/` 경로 (비공개, 토큰으로 받아 하루 캐시). 없거나 못 읽으면 그림 없음 (기본 캐릭터 없음). 그림 규격 1024x1536 투명. `art.poses` 에 적은 표정은 파일 이름 뒤 `-running`, `-busy`, `-error` 로 찾고, 적지 않은 표정은 평소 그림. 캐릭터를 누르면 있는 표정을 차례로 6초 보여 주고 실제 상태로 복귀, 대사는 실제 상태를 따름
- 움직임: 그림은 그대로 두고 화소만 옮겨 눈 깜박임, 시선, 고개, 숨, 말하는 입, 머리카락을 움직임. 그림마다 자료 하나 `ui/rig/mascot-<이름>.png` (비공개는 그림 옆 `.rig.png`), 만드는 법 [scripts/rig](scripts/rig/README.md). 자료가 없는 그림은 숨만 쉼
- 로고와 대표색: 마스코트와 별개. `art.logo` 는 `ui/img/logo-<이름>.webp`, `art.logo_private` 는 memo `data/launcher/mascots/` 경로. 128x128 단색 마스크, 색은 화면에서 입힘. 로고 윤곽은 별자리가 됨. `art.accent` 는 6자리 색, 정본은 이 목록 자체. 목록 로고, 고른 줄 왼쪽 끝의 띠, 진행 막대에 씀 (고른 줄 바탕과 시작 버튼은 디자인 정본의 색). 캐릭터를 꺼도 유지. 로고 없는 앱은 `art.icon`
- 런처 자체 로고: 제목 줄 `ui/img/logo-launcher.webp` (마스크, 색 `#d9701a` 고정), 작업 표시줄과 트레이와 설치 화면은 `src-tauri/icons`. 다시 만들기는 memo `notes/launcher/logos/apply-launcher-logo.mjs` (`npx tauri icon` 뒤 ico 의 16, 24px 만 윤곽 보강)
- 하늘: 창 전체가 지금 시각의 하늘. 해 높이로 낮, 노을, 밤 그림을 섞고 달은 실제 위상과 뜨고 지는 때를 따름 (`ui/scene/hours.js`, 위치를 묻지 않고 서울 위도). 12월에서 2월 사이 며칠과 성탄 전날, 성탄에는 눈. 고른 앱의 로고가 별자리로 뜨고 쓴 시간만큼 별이 켜짐 (120시간이면 다, `ui/scene/stars.js`)
- 무대: 하늘과 캐릭터는 WebGL2 화면 하나 (`ui/scene/`), 배치와 색은 `ui/stage.js`. 보고 있으면 화면 속도, 20초 가만두면 느리게, 창을 숨기면 멈춤. WebGL 이 없으면 같은 그림을 정지로. 화면 움직임을 끄거나 Windows 가 동작 줄이기면 멈춘 한 장
- 색과 재질: 디자인 정본 (`packages/design`). `ui/karmo.css` 는 거기서 만든 사본, `body.k` 의 값을 `ui/style.css` 가 씀. 판은 밤과 노을에 검정 유리, 낮에 크림 유리 (가장 중요한 단추는 검정 알약). 설치 화면은 쓰는 값만 옮겨 적음
- 화면 배치: 왼쪽 위에 목록 (맨 위 버튼으로 아이콘만, `prefs.sideSlim`, 접으면 검색과 필터를 풂), 위쪽은 빈 하늘, 아래쪽 본문 단 `.main` 에 제목과 판 번호, 유리판 하나 (`.slab`). 유리판은 플레이 바 (`.acts`: 큰 버튼, 기록이나 진행, 작은 버튼, 더 보기 메뉴) 와 릴리스 글. 본문은 캐릭터 앞에서 멈춤. 받는 중엔 큰 버튼이 일시정지, 윗변이 진행 바. 진행 이벤트는 숫자만 바꿈 (`paintProgress`)
- 창이 좁아지면 차례로: 목록이 아이콘만, 캐릭터가 작아지다 쉼, 안내 글과 릴리스 글을 접음 (`fit()`)
- 창 크기 조절: 틀 없는 투명 창이라 판 가장자리 손잡이 (`.rz`) 가 `startResizeDragging` 을 부름
