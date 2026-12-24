/** 「몇 달 전 오늘」: 그날에서 꼭 몇 달 지났나 (순수 함수). 31일 것은 짧은 달의 마지막 날에. 아니면 0 */
export function monthsBack(d: string, today: string): number {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number], [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  const months = (ty - y) * 12 + tm - m, last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return months > 0 && td === Math.min(day, last) ? months : 0;
}
