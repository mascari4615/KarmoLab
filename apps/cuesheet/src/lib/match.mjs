// 나눈 팀을 다음 도구로 넘기기. 팀 나누기, 드래프트, 팀장 경매, 대진표가 함께 씀
import { place, fitSize } from './bracket.mjs'

const FRESH = 12 * 3600e3

/** 마지막으로 나눈 팀들의 이름. 팀 나누기, 드래프트, 팀장 경매 가운데 가장 나중 것이고 지난 방송 것은 뺌
 *  own 은 이름을 직접 지었는지 (1팀, 2팀 그대로가 아닌지) */
export function lastTeams({ tools = {} } = {}, now = Date.now()) {
  const { team, draft, auction } = tools
  const all = [
    team?.phase === 'done' && { at: team.at, names: team.teams.map((_, i) => team.names?.[i]?.trim() || `${i + 1}팀`), own: !!team.names?.some(t => t?.trim()) },
    draft?.phase === 'done' && { at: draft.at, names: draft.caps.map(c => c.t), own: true },
    auction?.phase === 'end' && { at: auction.began, names: auction.teams.map(t => t.t), own: true },
  ].filter(x => x && x.names.length > 1 && now - (x.at ?? 0) < FRESH)
  return all.sort((a, b) => b.at - a.at)[0] ?? null
}

/** 점수판으로. key 는 어느 편 나누기인지. 같은 것을 다시 넘기면 점수는 그대로 두고 여기서 바꾼 이름만 옮김 */
export function toScore({ room, go }, names, key, title) {
  const was = room.get().tools.score
  const same = was?.from?.key === key && was.sides.length === names.length
  const from = { key, names }
  if (!same) room.setTool('score', { sides: names.map((t, i) => ({ id: 't' + i, t, n: 0 })), from, ...(title ? { title } : {}) }, true)
  else if (names.some((t, i) => t !== was.from.names[i])) {
    // 점수판에서 직접 고친 이름과 바꾼 자리는 둠
    const put = x => { const i = +x.id.slice(1); return names[i] == null || names[i] === was.from.names[i] ? x : { ...x, t: names[i] } }
    room.setTool('score', { sides: was.sides.map(put), from }, true)
  }
  go('score')
}

/** 대진표로. 같은 팀들이 이미 들어가 있으면 결과를 두고 보러만 감 */
export function toBracket({ room, go }, names, title) {
  const was = (room.get().tools.bracket?.slots ?? []).map(x => x?.t?.trim()).filter(Boolean)
  if (was.length !== names.length || names.some(t => !was.includes(t))) room.setTool('bracket', { ...filled(names), ...(title ? { title } : {}) }, true)
  go('bracket')
}
/** 이름들을 채운 새 대진표. 크기는 다 들어가는 가장 작은 것 */
export const filled = (names, size = fitSize(names.length)) => ({ slots: place(names, size).map((t, i) => ({ id: 's' + Date.now().toString(36) + i, t: t ?? '' })), wins: [], on: false, end: false, page: null })
