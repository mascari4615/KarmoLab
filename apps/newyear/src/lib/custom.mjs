/**
 * 사용자가 넣는 영상. 주소 조각 (#v=<영상>@<초>) 하나로 장면을 만들어, 주소를 보내면 받은 사람도 같은 장면으로 열림
 */

/** 유튜브 주소나 영상 ID 에서 11자 ID 를 뽑는다. 못 찾으면 null */
export function parseVideoId(input) {
  const text = String(input || '').trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  if (!/(^|[/.])(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(text)) return null;
  const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/|\/v\/)([\w-]{11})(?![\w-])/.exec(text);
  return m ? m[1] : null;
}

/** "1:17", "1:17.5", "77.5", "1:02:03" 을 초로. 못 읽으면 null */
export function parseMoment(input) {
  const text = String(input || '').trim();
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(text)) return null;
  const pieces = text.split(':');
  // 분:초 로 적었으면 초와 분 자리는 60 미만이어야 한다 (1:75 같은 오타를 받지 않음)
  if (pieces.slice(1).some((part) => Number(part) >= 60)) return null;
  const sec = pieces.reduce((acc, part) => acc * 60 + Number(part), 0);
  return Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 10) / 10 : null;
}

/** 주소 조각에서 사용자 장면을. 형식이 아니면 null */
export function sceneFromHash(hash) {
  // 메신저가 @ 를 %40 으로 바꿔 보내는 경우까지 받음
  const m = /^#v=([\w-]{11})@(\d+(?:\.\d+)?)$/.exec(String(hash || '').replace(/%40/gi, '@'));
  if (!m) return null;
  const hit = Number(m[2]);
  const mm = Math.floor(hit / 60);
  const ss = (hit % 60).toFixed(1).replace(/\.0$/, '').padStart(2, '0');
  return {
    id: `v=${m[1]}@${hit}`,
    kind: 'mine',
    videoId: m[1],
    hit,
    title: '내 영상',
    moment: `영상의 ${mm}:${ss.includes('.') ? ss.padStart(4, '0') : ss} 지점`,
  };
}

/** 장면을 가리키는 주소 조각 */
export function hashForScene(scene) {
  if (scene.kind === 'mine') return `#v=${scene.videoId}@${scene.hit}`;
  return `#${scene.id}`;
}
