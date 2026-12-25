/* 설정 판의 마법 탭. 소원 칸, 걸려 있는 것, 지은 것들.
 *
 * 카드를 누르면 바로 걸리고, 걸려 있는 카드를 다시 누르면 거둔다. 연필은 소원 칸을 고치기로 바꾸고, 휴지통은 두 번 눌러야 지운다.
 * 틀은 face.html 의 .menu-page[data-page="magic"] 안에 있다 (아이콘 이름을 시험이 거기서 셈)
 */
const ARMED_MS = 3000;

export class MagicPanel {
  /**
   * @param o.root 탭 (.menu-page)
   * @param o.magic Magic. 지금 걸려 있는 것과 짓는 중인지
   * @param o.post (길, 몸통) => Promise<답>
   * @param o.icons (뿌리) 아이콘 채우기
   * @param o.changed 높이나 칸이 바뀜
   * @param o.wished 소원을 빌었음. 판을 접어 몸이 보이게
   * @param o.ready 곧 빌 것 같음. 짓는 쪽이 미리 깨어 있게
   */
  constructor({ root, magic, post, icons, changed, wished, ready }) {
    Object.assign(this, { root, magic, post, icons, changed, wished });
    const at = (name) => root.querySelector(`#mg${name}`);
    this.form = at('Wish');
    this.text = at('Text');
    this.target = at('Target');
    this.note = at('Note');
    this.count = at('Count');
    this.book = at('Book');
    this.stopAll = at('Stop');
    this.card = at('Card');
    this.pages = [];
    this.cards = new Map();
    this.order = [];
    this.fixing = null; // 고치는 중인 장
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.wish();
    });
    this.text.addEventListener('input', ready);
    this.text.addEventListener('keydown', (e) => {
      // Esc 는 판을 닫는 키지만 고치기 중이면 고치기만 그만둠
      if (e.key === 'Escape' && this.fixing !== null) {
        e.stopPropagation();
        this.fix(null);
      }
    });
    this.target.addEventListener('click', () => this.fix(null));
    this.stopAll.addEventListener('click', () => void this.post('/magic/stop', {}));
    at('Folder').addEventListener('click', async () => {
      const got = await this.post('/magic/folder', {});
      if (got?.ok !== true) this.say(`폴더를 못 열었다. ${got?.why ?? ''}`, true);
    });
    this.placeholder = this.text.placeholder;
  }

  get visible() {
    return !this.root.hidden && this.root.closest('[hidden]') === null;
  }

  say(text, bad = false) {
    this.note.textContent = text;
    this.note.classList.toggle('bad', bad);
    this.changed();
  }

  /** 탭이 열림. 늦게 지은 것부터 다시 줄 세움 */
  async open() {
    this.order = [];
    await this.refresh();
  }

  /** 걸린 것이나 책이 바뀜. 안 보이면 다음에 열 때 */
  touch() {
    if (this.visible) void this.refresh();
  }

  async refresh() {
    let got;
    try {
      got = await (await fetch('/magic/book.json', { cache: 'no-store' })).json();
    } catch (e) {
      this.say(`지은 것들을 못 읽었다: ${e?.message ?? e}`, true);
      return;
    }
    this.pages = got.pages;
    this.countUp(got);
    this.shelve();
    this.showState();
  }

  showState() {
    const live = this.magic.live;
    this.stopAll.hidden = live.length === 0;
    if (this.magic.job !== null) this.say('짓는 중');
    else if (this.magic.failure !== '') this.say(`안 됐다. ${this.magic.failure}`, true);
    else this.say(live.length === 0 ? '' : `${live.length}개 걸려 있다`);
  }

  countUp({ hands, made }) {
    const box = (n, words) => {
      const el = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = String(n);
      el.append(words, b);
      return el;
    };
    // 띠 하나를 둘이 나눠 가짐. 스스로 지은 쪽이 밀고 들어감
    const bar = document.createElement('i');
    bar.style.setProperty('--share', `${(made / Math.max(1, made + hands)) * 100}%`);
    this.count.replaceChildren(box(made, '스스로 지은 마법'), box(hands, '넣어 준 재주'), bar);
  }

  /** 카드들. 열려 있는 동안에는 자리를 안 바꾸고 새것만 앞에 끼움. 누른 카드가 손 밑에서 도망가지 않게 */
  shelve() {
    const live = new Set(this.magic.live.map((p) => p.id));
    const byId = new Map(this.pages.map((p) => [p.id, p]));
    this.order = [...this.pages.map((p) => p.id).filter((id) => !this.order.includes(id)), ...this.order.filter((id) => byId.has(id))];
    for (const [id, card] of this.cards) {
      if (byId.has(id)) continue;
      card.remove();
      this.cards.delete(id);
    }
    this.order.forEach((id, i) => {
      const page = byId.get(id);
      let card = this.cards.get(id);
      if (card === undefined) {
        card = this.newCard(id);
        this.cards.set(id, card);
      }
      const go = card.querySelector('.mg-go');
      const name = go.querySelector('b');
      if (name.textContent !== page.name) name.textContent = page.name;
      const isLive = live.has(id);
      go.classList.toggle('live', isLive);
      go.setAttribute('aria-pressed', String(isLive));
      go.title = page.wish === '' ? page.name : page.wish;
      const img = go.querySelector('img');
      const src = page.picture ? `/magic/picture?id=${encodeURIComponent(id)}&at=${page.at}` : '';
      if (img.getAttribute('src') !== src) {
        if (src === '') img.removeAttribute('src');
        else img.src = src;
      }
      if (this.book.children[i] !== card) this.book.insertBefore(card, this.book.children[i] ?? null);
    });
    this.changed();
  }

  newCard(id) {
    const card = this.card.content.firstElementChild.cloneNode(true);
    this.icons(card);
    card.querySelector('.mg-go').addEventListener('click', async () => {
      const isLive = this.magic.live.some((p) => p.id === id);
      const got = await this.post(isLive ? '/magic/stop' : '/magic/cast', { id });
      if (got?.ok !== true && !isLive) this.say(got?.why ?? '못 걸었다', true);
    });
    card.querySelector('.mg-fix').addEventListener('click', () => this.fix(this.pages.find((p) => p.id === id) ?? null));
    const drop = card.querySelector('.mg-drop');
    let armed = null;
    drop.addEventListener('click', () => {
      const name = this.pages.find((p) => p.id === id)?.name ?? '';
      if (armed === null) {
        drop.classList.add('armed');
        this.say(`한 번 더 누르면 지운다: ${name}`);
        armed = setTimeout(() => {
          armed = null;
          drop.classList.remove('armed');
          this.showState();
        }, ARMED_MS);
        return;
      }
      clearTimeout(armed);
      void this.post('/magic/forget', { id }).then(() => this.refresh());
    });
    return card;
  }

  /** 소원 칸을 이 장 고치기로. null 이면 도로 소원 */
  fix(page) {
    this.fixing = page;
    this.target.hidden = page === null;
    this.target.querySelector('span').textContent = page?.name ?? '';
    this.text.placeholder = page === null ? this.placeholder : '어떻게 바꿔 줄까';
    this.changed();
    this.text.focus({ preventScroll: true });
  }

  async wish() {
    const text = this.text.value.trim();
    const page = this.fixing;
    if (page !== null && text === '') {
      this.say('어떻게 바꿀지 적어 줘', true);
      return;
    }
    const got = page === null ? await this.post('/magic/wish', { text }) : await this.post('/magic/change', { id: page.id, how: text });
    if (got?.ok !== true) {
      this.say(got?.why ?? '서버가 답이 없다', true);
      return;
    }
    this.text.value = '';
    if (page !== null) this.fix(null);
    // 전에 지은 것이라 바로 걸렸으면 판을 그대로 둠
    if (got.cast === undefined) this.wished();
  }
}
