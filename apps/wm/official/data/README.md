# 공개 소식 데이터

- `news.json`: 공지, 설치 안내, UI 문구 정본. 릴리스 태그, 날짜, 파일명, 크기, 해시, 변경 요약을 중복 기입하지 않음.
- 게임 저장소는 비공개. `mirror-wm-release.yml` 이 완성된 릴리스를 KarmoLab 공개 릴리스에 `wm-` 태그로 복사하고, 여기는 그 복사본만 읽음. 화면의 버전과 날짜는 원래 값.
- `releases.generated.json`: 그 공개 릴리스에서 만든 projection. 직접 수정하지 않음.
- 갱신: `node official/sync-releases.mjs` 실행 뒤 사이트 빌드. `--github-output`은 현재 실제 다운로드의 tag/commit/isDevelopment JSON을 stdout에 출력하고 GITHUB_OUTPUT이 있으면 같은 필드를 기록.
- 비교: `node official/check-release.mjs`. 전체 공개 릴리스의 추가, 삭제, 이름/날짜/첨부/공개노트 변경 비교. 네트워크 실패는 미검증이며 성공으로 처리하지 않음.
- 원문 commit log는 저장하지 않음. 공개용 노트는 릴리스 body의 `<!-- wm:public-notes:start -->`와 `<!-- wm:public-notes:end -->` 사이 명시 블록만 전체 보존. HTML과 Markdown은 실행하지 않고 plain text로 escape.
- 공개용 블록이 없으면 이름, 배포일, 자산과 원문 링크만. 안전 검사를 통과하지 못한 블록은 보류하고 원문 링크 유지. 임의로 원문을 요약하거나 버전을 숨기지 않음.
- PORTAL_FORBIDDEN_LIST는 외부 비공개 UTF-8 줄별 목록. 항목이나 일치 내용을 출력/복제하지 않음. API 응답 원문은 저장하지 않으며 생성 projection도 검사.
- `fetchedAt`은 projection이 실제로 바뀐 때만 변경. 동일 release 내용의 재조회는 기존 파일과 타임스탬프 유지.
- 개발 빌드는 prerelease이며 ZIP 옆 `*-windows.manifest.json`의 schemaVersion1/status ready/channel development/platform windows-x64를 검증해야 현재 다운로드 후보가 됨.
- manifest source commit은 복사할 때 실제 태그를 해석해 본문에 적은 `wm:source-commit` 과 같아야 함. asset name/url/bytes/SHA256은 GitHub asset과 일치. Development buildOptions1/Succeeded/ZIP 항목 수, 디버거, 프로파일러, 디바이스로그토큰, 디버그심볼 제외 확인.
- 개발 manifest가 없는 시험 릴리스도 전체 이력에 표시하되 개발판 다운로드로 승격하지 않음. 준비된 개발 바이너리가 없으면 기존 공개 바이너리를 현재 개발 소스로 새로 빌드한 것처럼 부르지 않음.
