/** 방송은 몇 초 늦게 보임. 시청자 화면에서 시간이 다 될 때까지 친 채팅도 받으려고 마감을 이만큼 늦춤 */
export const LATE = 3000

/** 제한 시간을 고침. 채팅을 받는 중 (on) 이면 그 자리에서 새 시간으로 다시 잼 */
export const retime = (on, secs) => (on ? { secs, endsAt: secs ? Date.now() + secs * 1000 : 0 } : { secs })
