/**
 * 서비스마다 바탕색 하나와 그 서비스에서 꺼낸 것 하나 (memo systems/sites-page.md, 시안 29).
 * bg 바탕, fg 글자, art 창을 채우는 것 (class 는 page.html 의 자리), title 과 titleStyle 은 이름 글자를 로고로 바꿀 때.
 * 그림은 전부 그 서비스에 있던 것. 새로 그리거나 생성하지 않음
 */
export const LOOKS = {
  'wm': {
    bg: '#274d1c', fg: '#fff',
    title: "<img src=\"/img/title.webp\" alt=\"마녀: 귀찮아!\">",
    art: `<img src="/img/wm.webp" alt="" class="full" style="">`,
  },
  'karmolab': {
    bg: '#0e0e15', fg: '#f1eefc',
    titleStyle: "font-family:KarmoSerif,Georgia,serif;font-weight:700;letter-spacing:-.03em;padding-bottom:.06em;background:linear-gradient(120deg,#c9bdff,#a99bf5 34%,#fff 56%,#a99bf5);-webkit-background-clip:text;color:transparent",
    art: `<div class=lab><svg class=spin viewBox="0 0 333 333"><defs><linearGradient id=g x1=0 y1=0 x2=.3 y2=1><stop stop-color="#e6b7d6"/><stop offset=.5 stop-color="#8b7ce8"/><stop offset=1 stop-color="#3fb5a8"/></linearGradient></defs><path fill="url(#g)" d="M313.0 166.5L312.1 171.1L309.2 175.5L304.6 179.6L298.4 183.2L290.9 186.2L282.3 188.6L272.9 190.3L263.1 191.3L253.2 191.7L243.7 191.6L234.7 191.1L226.7 190.3L219.8 189.6L214.3 189.0L210.2 188.8L207.7 189.1L206.7 190.3L207.2 192.3L209.0 195.4L211.9 199.5L215.8 204.7L220.3 211.0L225.1 218.2L230.1 226.2L234.8 234.8L239.0 243.7L242.5 252.7L245.1 261.5L246.6 269.8L247.0 277.3L246.2 283.8L244.2 288.9L241.0 292.5L236.9 294.6L231.9 294.9L226.3 293.5L220.1 290.4L213.8 285.9L207.4 280.0L201.1 273.0L195.2 265.2L189.7 257.0L184.9 248.6L180.6 240.5L177.0 232.9L174.0 226.2L171.6 220.7L169.6 216.5L168.0 214.0L166.5 213.1L165.0 214.0L163.4 216.5L161.4 220.7L159.0 226.2L156.0 232.9L152.4 240.5L148.1 248.6L143.3 257.0L137.8 265.2L131.9 273.0L125.6 280.0L119.2 285.9L112.9 290.4L106.7 293.5L101.1 294.9L96.1 294.6L92.0 292.5L88.8 288.9L86.8 283.8L86.0 277.3L86.4 269.8L87.9 261.5L90.5 252.7L94.0 243.7L98.2 234.8L102.9 226.2L107.9 218.2L112.7 211.0L117.2 204.7L121.1 199.5L124.0 195.4L125.8 192.3L126.3 190.3L125.3 189.1L122.8 188.8L118.7 189.0L113.2 189.6L106.3 190.3L98.3 191.1L89.3 191.6L79.8 191.7L69.9 191.3L60.1 190.3L50.7 188.6L42.1 186.2L34.6 183.2L28.4 179.6L23.8 175.5L20.9 171.1L20.0 166.5L20.9 161.9L23.8 157.5L28.4 153.4L34.6 149.8L42.1 146.8L50.7 144.4L60.1 142.7L69.9 141.7L79.8 141.3L89.3 141.4L98.3 141.9L106.3 142.7L113.2 143.4L118.7 144.0L122.8 144.2L125.3 143.9L126.3 142.7L125.8 140.7L124.0 137.6L121.1 133.5L117.2 128.3L112.7 122.0L107.9 114.8L102.9 106.8L98.2 98.2L94.0 89.3L90.5 80.3L87.9 71.5L86.4 63.2L86.0 55.7L86.8 49.2L88.8 44.1L92.0 40.5L96.1 38.4L101.1 38.1L106.7 39.5L112.9 42.6L119.2 47.1L125.6 53.0L131.9 60.0L137.8 67.8L143.3 76.0L148.1 84.4L152.4 92.5L156.0 100.1L159.0 106.8L161.4 112.3L163.4 116.5L165.0 119.0L166.5 119.9L168.0 119.0L169.6 116.5L171.6 112.3L174.0 106.8L177.0 100.1L180.6 92.5L184.9 84.4L189.7 76.0L195.2 67.8L201.1 60.0L207.4 53.0L213.8 47.1L220.1 42.6L226.3 39.5L231.9 38.1L236.9 38.4L241.0 40.5L244.2 44.1L246.2 49.2L247.0 55.7L246.6 63.2L245.1 71.5L242.5 80.3L239.0 89.3L234.8 98.2L230.1 106.8L225.1 114.8L220.3 122.0L215.8 128.3L211.9 133.5L209.0 137.6L207.2 140.7L206.7 142.7L207.7 143.9L210.2 144.2L214.3 144.0L219.8 143.4L226.7 142.7L234.7 141.9L243.7 141.4L253.2 141.3L263.1 141.7L272.9 142.7L282.3 144.4L290.9 146.8L298.4 149.8L304.6 153.4L309.2 157.5L312.1 161.9Z"/></svg></div>`,
  },
  'arcade': {
    bg: '#ffd84a', fg: '#2b2036',
    art: `<img src="/img/arcade.webp" alt="" class="arcade" style="">`,
  },
  'cuesheet': {
    bg: '#131416', fg: '#f2f2f3',
    art: `<div class=cue><svg class=spin viewBox="-864 -864 1728 1728"><g><path d="M0 0L-864.0 0.0A864 864 0 0 1 -699.0 -507.8Z" fill="var(--w1)"></path><text transform="rotate(18)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">치킨</text></g><g><path d="M0 0L-699.0 -507.8A864 864 0 0 1 -267.0 -821.7Z" fill="var(--w2)"></path><text transform="rotate(54)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">마라탕</text></g><g><path d="M0 0L-267.0 -821.7A864 864 0 0 1 267.0 -821.7Z" fill="var(--w1)"></path><text transform="rotate(90)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">피자</text></g><g><path d="M0 0L267.0 -821.7A864 864 0 0 1 699.0 -507.8Z" fill="var(--w2)"></path><text transform="rotate(126)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">굶기</text></g><g><path d="M0 0L699.0 -507.8A864 864 0 0 1 864.0 -0.0Z" fill="var(--w1)"></path><text transform="rotate(162)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">초밥</text></g><g><path d="M0 0L864.0 -0.0A864 864 0 0 1 699.0 507.8Z" fill="var(--w2)"></path><text transform="rotate(198)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">족발</text></g><g><path d="M0 0L699.0 507.8A864 864 0 0 1 267.0 821.7Z" fill="var(--w1)"></path><text transform="rotate(234)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">떡볶이</text></g><g><path d="M0 0L267.0 821.7A864 864 0 0 1 -267.0 821.7Z" fill="var(--w2)"></path><text transform="rotate(270)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">한 번 더</text></g><g><path d="M0 0L-267.0 821.7A864 864 0 0 1 -699.0 507.8Z" fill="var(--key)"></path><text transform="rotate(306)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="fill: var(--on);">햄버거</text></g><g><path d="M0 0L-699.0 507.8A864 864 0 0 1 -864.0 0.0Z" fill="var(--w2)"></path><text transform="rotate(342)" x="-803.5200000000001" dy=".35em" font-size="82.08" style="">국밥</text></g><circle r="120.96000000000001" class="hub"></circle></svg></div>`,
  },
  'mirae': {
    bg: '#fff', fg: '#151a28',
    art: `<img src="/img/mirae.webp" alt="" class="mirae" style="">`,
  },
  'karmo-edit': {
    bg: '#fff', fg: '#17181f',
    art: `<div class=full style="background:repeating-conic-gradient(#eceef1 0 25%,#fff 0 50%) 0 0/4.4rem 4.4rem"></div><img src="/img/edit.webp" alt="" class="edit" style="">`,
  },
  'karmolab-bot': {
    bg: '#0d0a13', fg: '#f7f4ff',
    art: `<img src="/img/bot.webp" alt="" class="bot" style="">`,
  },
  'newyear': {
    bg: '#000', fg: '#fff',
    art: `<time class=last></time>`,
  },
  'karmo-maid': {
    bg: '#0f1322', fg: '#f6e9c6',
    art: `<img src="/img/maid.webp" alt="" class="maid" style="">`,
  },
  'karmo-launcher': {
    bg: '#0b1530', fg: '#fff',
    art: `<img src="/img/launcher.webp" alt="" class="full launcher" style="">`,
  },
  'karmolab-extension': {
    bg: '#f2f2f2', fg: '#0f0f0f',
    art: `<div class=ext>2026. 9. 24.</div>`,
  },
  'blog': {
    bg: '#fff', fg: '#141414',
    art: `<img src="/img/blog.webp" alt="" class="full blog" style="">`,
  },
  'karmo-dash': {
    bg: '#0a1130', fg: '#fff',
    art: `<time class="last" data-now></time>`,
  },
  'karmo-files': {
    bg: '#16181d', fg: '#fff',
    art: `<div class=files><img src="/img/f0.webp" alt="" class="" style=""><img src="/img/f1.webp" alt="" class="" style=""><img src="/img/f2.webp" alt="" class="" style=""><img src="/img/f3.webp" alt="" class="" style=""></div>`,
  },
};
