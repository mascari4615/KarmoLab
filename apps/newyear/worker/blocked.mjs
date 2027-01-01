/**
 * 닫은 방과 안 보낼 말 (주인 관리). 여기에 한 줄 더하고 main 에 올리면 배포되며 바로 먹음
 *   VIDEOS  유튜브 id 11자리. 그 영상의 방은 시간이 달라도 모두 닫힘
 *   ROOMS   방 이름 (주소의 ?r= 값) 하나만 닫을 때
 *   WORDS   채팅은 안 나가고, 제목에 있으면 공개 목록에서 빠짐. 정말 심한 것만 (사용자 2026-12-31 "정말 최악을 방지하는 느낌으로만")
 */
export const VIDEOS = new Set([]);
export const ROOMS = new Set([]);
const WORDS = ['느금마', '니애미', '걸레년', '창녀', '강간', '자살해', 'nigger', 'niggers', 'nigga', 'faggot', 'kys', 'kill yourself', 'child porn'];
/* 낱말 첫머리에서만. "한강 간다", "건강간식", skyscraper 같은 멀쩡한 말이 안 걸리게 */
const FOUL = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WORDS.map((w) => (/[a-z]/.test(w) ? `${w}(?![a-z])` : w)).join('|')})`, 'u');

export const foul = (text) => FOUL.test(String(text || '').normalize('NFKC').toLowerCase());

/** readRoom 이 준 방이 닫은 방인가 */
export const closed = (room, { videos = VIDEOS, rooms = ROOMS } = {}) => rooms.has(room.key) || videos.has(room.scene.videoId);
