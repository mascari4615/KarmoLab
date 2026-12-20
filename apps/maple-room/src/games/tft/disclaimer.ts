/**
 * Riot 고지 문구 (방 화면에는 글자로 안 보임, 사용자 결정 2026-12-20: 방 머리 정보 아이콘이 /legal 페이지로 연결)
 * - 이 파일이 /legal 본문 정본 (src/routes/static.ts legalPage 가 읽음)
 * - 영문 = 공식 문구에 제품 이름만 넣은 것 (https://developer.riotgames.com/policies/general 의 Core Policies, 2026-12-21 핵심 두 문장 대조). 한글은 풀이
 * - 사이트는 공식 랭킹 사다리처럼 보이면 안 됨
 */
/** 넥슨 약관이 요구하는 출처 문구. 첫 화면 맨 아래 (public/index.html) 와 /legal 에 같은 글자로 */
export const NEXON_NOTICE = 'Data based on NEXON Open API';

export const RIOT_DISCLAIMER_EN =
  "KarmoGG isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";

export const RIOT_DISCLAIMER_KO =
  'KarmoGG 는 Riot Games 가 보증하는 서비스가 아닙니다. Riot Games 또는 Riot Games 자산의 제작과 운영에 공식적으로 관여한 누구의 견해도 반영하지 않습니다. Riot Games 와 관련 자산은 Riot Games, Inc. 의 상표 또는 등록 상표입니다.';
