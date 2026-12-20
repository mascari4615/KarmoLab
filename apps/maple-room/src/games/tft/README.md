# TFT 데이터 층 (키 없이 시험되는 독립 모듈)

롤토체스 (한국 서버) 친구방용. 기존 메이플 코드는 건드리지 않고 이 폴더만 추가. GameAdapter 설계가 나오면 그쪽에 붙임.

## 담은 것
- `client.ts`: 주입형 HTTP 클라이언트 (fetch, apiKey, now, sleep). 한도기, 429 한 번 재시도, 오류 4종 (not_found, bad_key, rate_limited, upstream)
- `rank-score.ts`: 티어, 단계, LP 를 한 숫자로. Iron IV = 0, 단계 +100, Diamond I = 2700, Master 이상 2800 + LP. 역변환은 표시용
- `stats.ts`: KST 날짜 묶기, 7일 창, 평균 순위, 상위 4 비율
- `recent.ts`: 최근 랭크 판 목록과 상한 (순수 함수)
- `snapshot.ts`: 하루 한 점 (랭크 현재값 + 그날 매치 통계), 순수 함수
- `disclaimer.ts`: Riot 고지 문구 초안
- `fixtures/`: 계정, 랭크 (골드 2, 마스터 120LP, 미배치), 매치 6건

## 조사로 확인한 사실
- 계정: `asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/{name}/{tag}` -> puuid
- 랭크: `kr.api.riotgames.com/tft/league/v1/by-puuid/{puuid}`. wins = 1등 횟수, losses = 2~8등. 현재 값만 있고 과거는 없음
- 매치 id: `asia.../tft/match/v1/matches/by-puuid/{puuid}/ids?start&count&startTime&endTime` (epoch 초), 매치: `.../matches/{id}`
- 키는 `X-Riot-Token` 헤더만. 개인 키 초당 20, 2분당 100 (지역별). 개발 키는 더 엄격하고 24시간 뒤 만료
- 그래서 랭크는 매일 스냅샷을 쌓아야 하고, 게임 수와 평균 순위와 상위 4 비율은 매치 id 시간 범위로 과거도 채울 수 있음

## 확인 못 한 것
- 매치 id 호출의 `count` 최댓값
- 매치 보존 기간 (얼마나 옛날 매치까지 받히는지)
- 개발 키의 정확한 한도 (코드는 10초당 10 으로 보수 가정, `DEV_LIMITS`)
- 증강 정보가 매치 DTO 에 없는 것으로 보임 (참가자에 traits, units 만 확인)
- 개인 키 승인에 걸리는 시간

## 코드가 둔 가정
- 랭크 큐는 `RANKED_TFT` 항목만 사용 (더블업 등 제외)
- 스냅샷 매치 통계는 넘긴 매치 중 그 KST 날짜 몫을 모두 셈 (큐 구분 없음. 랭크만 보려면 호출 쪽에서 `queue_id` 로 거름)
- Grandmaster 와 Challenger 는 점수가 Master 와 같은 축 (2800 + LP). 구분은 tier 필드로
- 429 대기 상한 30초, 재시도 1회

## 소유자가 직접 할 일
1. developer.riotgames.com 에서 개인 API 키 등록 (제품 등록 필요, 소유자만 가능). 개발 키는 24시간 만료
2. `disclaimer.ts` 문구가 Riot 정책의 필수 문구와 맞는지 확인
3. 사이트를 공식 랭킹 사다리처럼 보이게 만들지 않기 (친구끼리 비교 화면임을 분명히)
