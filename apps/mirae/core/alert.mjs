// 손볼 것이 새로 생기면 한 통, 그대로면 2, 4, 8, 16일째에 다시. 마지막으로 보낸 때 (data.json 의 told) 와 지금만으로 정함
import { ms, DAY } from './time.mjs';
/** first: 며칠 지나야 처음 알리나. 접속 실패는 하루, 나머지는 바로 */
export const due = (since, prev, now, first = 0) =>
  [first, 2, 4, 8, 16, 32, 64, 128, 256].some((d) => {
    const t = ms(since) + d * DAY;
    return t > prev && t <= now;
  });
export function letter(data, prev, now, site) {
  const list = data.todo.filter((t) => due(t.since, prev, now, t.net ? 1 : 0));
  if (!list.length) return null;
  const block = ([g, L]) => {
    const { short, ok } = data.games[g],
      stuck = L.some((t) => t.id === 'net' || t.id === 'refused'),
      seen = !stuck ? '' : ok ? ` (화면은 ${ok.slice(5, 16).replace('T', ' ')} 에 받은 것)` : ' (아직 한 번도 못 받음)';
    const rows = L.slice(0, 5).map((t) => `- ${t.text.slice(0, 220)}${t.src ? ` <${t.src}>` : ''}`);
    if (L.some((t) => t.odd)) rows.push(`- 새 값이 맞으면 mirae 작업을 \`accept: ${g}\` 로 다시 돌릴 것`);
    return [`**${short}**${seen}`, ...rows, ...(L.length > 5 ? [`- 그 밖에 ${L.length - 5}건`] : [])].join('\n');
  };
  const text = Object.entries(Object.groupBy(list, (t) => t.game))
    .map(block)
    .join('\n');
  return `${text.length > 1900 ? text.slice(0, 1880) + '\n(글이 길어 잘림)' : text}\n<${site}>`;
}
