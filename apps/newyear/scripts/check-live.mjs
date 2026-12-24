/**
 * 장면의 영상이 아직 살아 있는지 유튜브 oEmbed 로 묻는다. 지워졌거나 비공개면 실패로 끝남
 * 다른 사이트 재생이 막혔는지는 oEmbed 가 401 로 알려 준다. 네트워크가 필요해 시험 (npm test) 과 따로 실행
 */
import { SCENES } from '../src/scenes.mjs';

let bad = 0;
for (const scene of SCENES) {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${scene.videoId}`)}`;
  let line;
  try {
    const res = await fetch(url);
    if (res.ok) {
      const body = await res.json();
      line = `ok   ${scene.id}  ${body.title}`;
    } else {
      bad += 1;
      line = `FAIL ${scene.id}  ${scene.videoId}  HTTP ${res.status}`;
    }
  } catch (err) {
    bad += 1;
    line = `FAIL ${scene.id}  ${scene.videoId}  ${err.message}`;
  }
  console.log(line);
}
console.log(bad ? `${bad}개가 재생 안 됨` : `${SCENES.length}개 모두 살아 있음`);
process.exit(bad ? 1 : 0);
