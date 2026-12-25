// 사람들을 다음 도구로 넘기기
/** 추첨으로. 명단이 이 사람들로 바뀌고 지난 당첨은 비움. 명단은 되돌리기로 돌아옴 */
export function toDraw({ room, go }, people, note) {
  room.set({ people })
  room.setTool('draw', { picks: [], used: [], roll: null, endsAt: 0, phase: 'idle', ...(note ? { note } : {}) })
  go('draw')
}
/** 팀 나누기로. 명단은 그대로 두고 이 사람들만 나눔 */
export function toTeam({ room, go }, people) {
  room.setTool('team', { from: people.map(({ id, t }) => ({ id, t })), teams: [], bench: [], phase: 'idle' })
  go('team')
}
