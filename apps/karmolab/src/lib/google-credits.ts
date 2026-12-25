/** AI 사용 방 구독 탭 아래, Google 제품별 크레딧 확인 화면 링크 */
function link(label: string, url: string): HTMLAnchorElement {
  const el = document.createElement('a');
  el.textContent = label;
  el.href = url;
  el.target = '_blank';
  el.rel = 'noopener noreferrer';
  return el;
}

export function googleCreditsPanel(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'myai-card';
  const title = document.createElement('h3');
  title.className = 'myai-vendor';
  title.textContent = 'Google AI Pro 크레딧';
  section.append(title);
  const items: Array<[string, string, string]> = [
    ['Gemini 앱 사용량과 초기화', '구독 한도', 'https://gemini.google.com/usage'],
    ['Google One AI 크레딧 활동', '충전 크레딧 잔액과 사용 내역', 'https://one.google.com/ai/activity'],
    ['Google Flow 크레딧', '월 1,000 지급 기준, 잔액은 프로필 메뉴', 'https://flow.google.com/'],
    ['Flow Music 크레딧', '월 10,000 지급 기준', 'https://flowmusic.google/'],
    ['Google Cloud 개발자 크레딧', '월 US$10 지급 기준, Gemini API에 사용 가능', 'https://me.developers.google.com/benefits'],
    ['Google Cloud 결제 계정별 적용 내역', '크레딧과 사용액 확인', 'https://console.cloud.google.com/billing/credits'],
  ];
  const list = document.createElement('ul');
  for (const [name, desc, url] of items) {
    const item = document.createElement('li');
    item.append(link(name, url), document.createTextNode(' (' + desc + ')'));
    list.append(item);
  }
  const state = document.createElement('p');
  state.className = 'myai-lede';
  state.textContent = 'Flow, Flow Music과 Cloud의 실제 잔액은 연결된 공식 화면에서 확인합니다.';
  section.append(list, state, link('Google AI Pro 한국 혜택', 'https://one.google.com/intl/ko_kr/about/google-ai-plans/'));
  return section;
}
