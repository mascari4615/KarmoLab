/**
 * 지울 때 어느 글이 걸리나. 앞뒤 공백과 대소문자는 안 가리고, 그 낱말이 들어 있으면 걸림.
 * 대화와 그 사본들이 같이 씀. 기준이 갈리면 한쪽에 남은 말이 다시 떠오름
 *
 * 빈 낱말은 아무것도 안 걸림. 그냥 견주면 모든 글에 들어 있어 통째로 지워짐
 */
export function matches(keyword: string): (text: string) => boolean {
  const needle = keyword.trim().toLowerCase();
  return needle === '' ? () => false : (text) => text.toLowerCase().includes(needle);
}
