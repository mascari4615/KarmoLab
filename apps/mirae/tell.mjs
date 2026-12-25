// letter.json 을 디스코드로. 보낸 뒤에만 data.json 의 told 를 지금으로. 못 보내면 다음 실행이 이어서 보내고, 배포는 막지 않음
import fs from 'node:fs';
import path from 'node:path';
/** file: data.json. 돌려주는 말은 실행 기록에 남길 것 */
export async function tell(body, hook, file) {
  if (!body) return '보낼 것 없음';
  try {
    const r = await fetch(hook, {
      method: 'POST',
      // 이 모양의 이름이 없는 요청은 디스코드가 막을 수 있음 (개발자 문서 Reference 의 User Agent)
      headers: { 'content-type': 'application/json', 'user-agent': 'DiscordBot (https://mirae.mascari4615.com, 1)' },
      body,
      signal: AbortSignal.timeout(20e3),
    });
    if (!r.ok) throw new Error(`${r.status}`);
    const data = JSON.parse(fs.readFileSync(file));
    fs.writeFileSync(file, JSON.stringify({ ...data, told: data.at }));
    return '디스코드로 보냄';
  } catch (e) {
    return `::warning::디스코드로 못 보냄. 다음 실행이 다시 보냄: ${e.message}`;
  }
}
if (path.basename(process.argv[1] ?? '') === 'tell.mjs') {
  const at = (f) => new URL(f, import.meta.url);
  console.log(await tell(fs.readFileSync(at('letter.json'), 'utf8'), process.env.HOOK, at('dist/data.json')));
}
