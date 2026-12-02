# KarmoDash PC

- Windows 앱. 캘린더, 오늘 할 일, 다음 일정과 개인 대시보드.
- 기존 Dash 웹 화면을 전용 WebView2 창에서 표시. 인터넷 연결 필요.
- 창 막대: OS 막대와 네이티브 메뉴를 끄고 Dash 웹의 막대 (`apps/karmolab/src/widgets/mydash/titlebar.ts`) 를 쓴다. 가운데에 이름만 있고 왼쪽 위 `…` 아이콘 뒤에 메뉴 (연결 가져오기, 새로고침, 브라우저로 열기, 끝내기), 오른쪽에 창 제어. 앱이 심는 `window.KarmoDashChrome` 이 있을 때만 그려지며, 옛 앱 (OS 막대) 에서는 겹치지 않는다. 원격 Dash 화면에 여는 권한은 `capabilities/dash-chrome.json` 의 창 조작 여섯과 앱 명령 `chrome_action` (동사 셋) 뿐. 앱 없이 모양 보기는 로컬 dev 서버에서 `?kdbar=preview`.
- 메뉴의 `브라우저 연결 가져오기`: 기본 브라우저에서 기존 로그인, 구글 연결, 로컬 일정 복사 확인. 브라우저의 원본 유지. 가져오기는 한 번만, 이후 로컬 일정은 앱과 브라우저에서 별도 저장.
- 닫기는 트레이로, 열기와 끝내기는 트레이 메뉴 (창 메뉴에서는 열기를 뺐다). 두 번째 실행은 기존 창 표시. `--quit`로 종료.
- 디스코드 알림은 연결한 서버에서 계속 수집. PC 앱 종료와 독립.
- 설치와 업데이트는 Karmo Launcher. 앱 자체 업데이터 없음.
- `npm ci`, `npm run build`. 검사 `npm test`.
