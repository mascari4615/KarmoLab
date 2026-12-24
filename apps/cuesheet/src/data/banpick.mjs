// 밴픽에서 찾는 이름들. "이름 | 줄여 부르는 말과 영어 이름". 초성은 이름에서 나옴
const read = t => t.trim().split('\n').map(x => { const [name, more = ''] = x.split('|'); return { t: name.trim(), also: more.trim().split(/\s+/).filter(Boolean) } }).sort((a, b) => a.t.localeCompare(b.t, 'ko'))

export const CHAMPS = read(`
가렌 | Garen
갈리오 | galio
갱플랭크 | 갱플 갱 gangplank gp
그라가스 | 그라 gragas
그레이브즈 | 그브 그레 graves
그웬 | gwen
나르 | gnar
나미 | nami
나서스 | 나서 nasus
나피리 | naafiri
노틸러스 | 노틸 nautilus
녹턴 | nocturne
누누와 윌럼프 | 누누 윌럼프 nunu willump
니달리 | 니달 nidalee
니코 | neeko
닐라 | nilah
다리우스 | 다리 darius
다이애나 | 다이아나 diana
드레이븐 | 드븐 draven
라이즈 | ryze
라칸 | rakan
람머스 | 람머 rammus
럭스 | lux
럼블 | rumble
레나타 글라스크 | 레나타 renata glasc
레넥톤 | 레넥 renekton
레오나 | leona
렉사이 | reksai
렐 | rell
렝가 | rengar
로크 | locke
루시안 | 루시 lucian
룰루 | lulu
르블랑 | 르블 leblanc lb
리 신 | 리신 이신 leesin
리븐 | riven
리산드라 | 리산 lissandra
릴리아 | lillia
마스터 이 | 마이 마스터이 masteryi
마오카이 | 마오 maokai
말자하 | 말자 malzahar
말파이트 | 말파 malphite
멜 | mel
모데카이저 | 모데 mordekaiser
모르가나 | 모르 morgana
문도 박사 | 문도 drmundo mundo
미스 포츈 | 미포 미스포춘 missfortune mf
밀리오 | milio
바드 | bard
바루스 | varus
바이 | vi
베이가 | veigar
베인 | vayne
벡스 | vex
벨베스 | belveth
벨코즈 | 벨코 velkoz
볼리베어 | 볼베 볼리 volibear
브라움 | braum
브라이어 | briar
브랜드 | brand
블라디미르 | 블라디 vladimir
블리츠크랭크 | 블츠 블리츠 blitzcrank
비에고 | viego
빅토르 | viktor
뽀삐 | poppy
사미라 | samira
사이온 | sion
사일러스 | 사일 sylas
샤코 | shaco
세나 | senna
세라핀 | seraphine
세주아니 | 세주 sejuani
세트 | sett
소나 | sona
소라카 | 라카 soraka
쉔 | shen
쉬바나 | shyvana
스몰더 | smolder
스웨인 | swain
스카너 | skarner
시비르 | sivir
신 짜오 | 짜오 신짜오 xinzhao
신드라 | syndra
신지드 | singed
쓰레쉬 | 쓰레시 thresh
아리 | ahri
아무무 | amumu
아우렐리온 솔 | 아우솔 아솔 aurelionsol asol
아이번 | ivern
아지르 | azir
아칼리 | akali
아크샨 | akshan
아트록스 | 아트 aatrox
아펠리오스 | 아펠 aphelios
알리스타 | 알리 alistar
암베사 | ambessa
애니 | annie
애니비아 | anivia
애쉬 | 애시 ashe
야스오 | yasuo
에코 | ekko
엘리스 | elise
오공 | 손오공 우콩 wukong
오로라 | aurora
오른 | ornn
오리아나 | 오리 orianna
올라프 | olaf
요네 | yone
요릭 | yorick
우디르 | udyr
우르곳 | urgot
워윅 | warwick ww
유나라 | yunara
유미 | yuumi
이렐리아 | 이렐 irelia
이블린 | evelynn
이즈리얼 | 이즈 ezreal
일라오이 | illaoi
자르반 4세 | 자르반 자반 jarvan j4
자야 | xayah
자이라 | zyra
자크 | zac
자헨 | zaahen
잔나 | janna
잭스 | jax
제드 | zed
제라스 | xerath
제리 | zeri
제이스 | jayce
조이 | zoe
직스 | ziggs
진 | jhin
질리언 | zilean
징크스 | jinx
초가스 | 초가 chogath
카르마 | karma
카밀 | camille
카사딘 | kassadin
카서스 | karthus
카시오페아 | 카시 cassiopeia
카이사 | kaisa
카직스 | 카직 khazix
카타리나 | 카타 katarina
칼리스타 | 칼리 kalista
케넨 | kennen
케이틀린 | 케틀 케이틀 caitlyn
케인 | kayn
케일 | kayle
코그모 | kogmaw
코르키 | corki
퀸 | quinn
크산테 | ksante
클레드 | kled
키아나 | qiyana
킨드레드 | 킨드 kindred
타릭 | taric
탈론 | talon
탈리야 | taliyah
탐 켄치 | 켄치 탐켄치 tahmkench
트런들 | 트런 trundle
트리스타나 | 트타 트리 tristana
트린다미어 | 트린 tryndamere
트위스티드 페이트 | 트페 twistedfate tf
트위치 | twitch
티모 | teemo
파이크 | pyke
판테온 | 판테 빵테 pantheon
피들스틱 | 피들 fiddlesticks
피오라 | fiora
피즈 | fizz
하이머딩거 | 하딩 딩거 heimerdinger
헤카림 | 헤카 hecarim
흐웨이 | hwei
`)

/** 처음 들어 있는 맵 일곱. 2026년 10월부터의 경쟁전 맵. 철마다 바뀌므로 옆 판에서 넣고 뺌 */
export const MAPS = ['서밋', '어비스', '선셋', '로터스', '코로드', '헤이븐', '바인드']
/** 지금까지 나온 맵 전부 */
export const ALL = [...MAPS, '어센트', '스플릿', '아이스박스', '브리즈', '프랙처', '펄']
