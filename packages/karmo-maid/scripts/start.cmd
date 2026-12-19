@echo off
rem 한글 안내가 깨지지 않게 창 글자표를 UTF-8 로 (파일은 UTF-8, 묶을 때 CRLF)
chcp 65001 >nul
rem 동반자 시작 — 소스 없이 받은 꾸러미에서 이걸 두 번 누른다 (TASK-KAR-227).
rem
rem Node 런타임은 꾸러미에 없다. 게임의 「필수 구성 요소」와 같은 자리다 — 넣으면 87MB 가
rem 붙는데 그건 이 꾸러미(4.7MB)의 열여덟 배다. 대신 **없으면 어디서 받는지 말한다**.
rem 말없이 죽으면 사람은 「고장」으로 읽는다.
rem
rem 판 검사는 `check-node.mjs` 가 한다 — 배치 안에서 따옴표를 다루다 한 번 죽었다.
rem
rem 런처는 터미널 창 없이 띄운다 (KARMO_MAID_CONSOLE=hidden, 사용자 2026-11-16). 그때 pause 는 안 보이는 창에서
rem 영영 기다리므로, 막히면 알림 창으로 말하고 끝낸다. 서버 글은 %USERPROFILE%\.karmo-maid\서버.log 와 설정 판 기록 탭.
setlocal
cd /d "%~dp0.."

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node 가 없다 - 동반자는 Node 위에서 돈다.
  echo.
  echo   받는 곳: https://nodejs.org  (LTS 를 고르면 된다^)
  echo   깔고 나서 이 파일을 다시 누르면 된다.
  echo.
  call :stop "Node 가 없어 KarmoMaid 를 못 띄웠다. https://nodejs.org 에서 LTS 를 깔고 다시 실행해 줘."
  exit /b 1
)

node scripts\check-node.mjs
if errorlevel 1 (
  call :stop "Node 판이 맞지 않아 KarmoMaid 를 못 띄웠다. https://nodejs.org 에서 LTS 를 깔아 줘."
  exit /b 1
)

echo 동반자를 띄운다. 끝내려면 이 창에서 Ctrl+C.
node demo\face.mjs
if errorlevel 1 call :stop "KarmoMaid 서버가 멈췄다. 기록: %USERPROFILE%\.karmo-maid\서버.log"
exit /b

:stop
if /i "%KARMO_MAID_CONSOLE%"=="hidden" (
  rem 알림 창이 떠 있는 동안 이 폴더를 쥐지 않게 밖으로 나감. 쥐고 있으면 런처가 판을 못 바꿈 (2026-11-21 os error 32)
  cd /d "%TEMP%"
  powershell -NoProfile -WindowStyle Hidden -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('%~1', 'KarmoMaid') | Out-Null"
  rem 알림을 닫은 뒤 이 파일을 다시 읽지 않게 묶음 안에서 끝냄. 그사이 런처가 판을 바꿨을 수 있음
  exit 1
) else (
  pause
)
exit /b
