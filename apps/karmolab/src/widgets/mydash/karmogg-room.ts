/**
 * 머신 방 Mois2 상세의 "KarmoGG" 칸. 운영에서 소유자만 할 수 있는 두 가지: 새 방 만들기, 방에 라이엇 ID 추가
 *
 * - 서버는 memo `laptop-ops/src/routes/karmogg.ts`. 편집 링크는 방 만들기 응답에서 한 번만 나옴
 * - 방 링크는 보기와 편집 어느 쪽이든 됨. 방 코드만 뽑아 보내고 편집 키는 안 보냄
 * - 칸은 장에 하나. 머신 방이 1분마다 다시 그리거나 다른 방에 다녀와도 같은 DOM 을 자리 (`data-kgg-slot`) 에 다시 붙여 링크가 남음
 */
const API = 'https://laptop.mascari4615.com/dash/karmogg/';
// 옛 주소도 받음: laptop-ops 와 이 화면은 따로 배포되고, 링크는 한 번만 나와 거절하면 잃음
const LINK = /^https:\/\/(?:karmogg|maple)\.mascari4615\.com\/#/;
const HOST = 'Mois2';
const FETCH_MS = 15000;

type GhToken = () => Promise<string | null>;

export interface KarmoggRoom {
  slotHtml(hostId: string): string;
  beforeRepaint(): void;
  attach(wrap: HTMLElement): void;
}

/** 방 링크 (`#코드`, `#코드/편집키`, `/s/코드`) 나 코드 -> 방 코드. 아니면 빈 글자 */
export function roomCode(text: string): string {
  return /^(?:https?:\/\/[^/\s]+\/(?:s\/|#))?([a-z0-9]{12}|[a-z0-9]{10})(?=$|[/?&#])/.exec(text.trim())?.[1] ?? '';
}

let ghToken: GhToken = async () => null;
let box: KarmoggRoom | null = null;

export function createKarmoggRoom(opts: { ghToken: GhToken }): KarmoggRoom {
  ghToken = opts.ghToken;
  return (box ??= build());
}

function build(): KarmoggRoom {
  const node = document.createElement('div');
  node.className = 'mc-env mc-envrow';
  node.innerHTML =
    '<div class="mc-envhead"><span class="mc-lab">KarmoGG</span></div>' +
    '<form class="mc-envin" autocomplete="off"><input name="room" maxlength="30" placeholder="새 방 이름" aria-label="새 방 이름">' +
    '<button type="submit" class="btn">방 만들기</button></form>' +
    '<form class="mc-env" autocomplete="off"><div class="mc-envin"><input name="link" placeholder="방 링크" aria-label="라이엇 ID 를 넣을 방 링크"></div>' +
    '<div class="mc-envin"><input name="riot" maxlength="40" placeholder="이름#KR1" aria-label="추가할 라이엇 ID">' +
    '<button type="submit" class="btn">추가</button></div></form>' +
    '<div class="mc-foot" role="status"></div>';
  const [roomForm, riotForm] = Array.from(node.querySelectorAll('form'));
  const field = (name: string): HTMLInputElement => node.querySelector(`[name=${name}]`) as HTMLInputElement;
  const buttons = Array.from(node.querySelectorAll('button'));
  const said = node.querySelector('[role=status]') as HTMLElement;
  let busy = false;
  let focused: HTMLElement | null = null;

  // 화면을 떠나도 요청은 안 끊음. 끊어도 서버에서는 되고 편집 링크만 잃음
  async function send(path: string, body: unknown, done: (j: Record<string, unknown>) => void): Promise<void> {
    if (busy) return;
    busy = true;
    for (const b of buttons) b.disabled = true;
    said.textContent = '보내는 중';
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), FETCH_MS);
    try {
      const token = await ghToken();
      if (!token) throw new Error('로그인이 풀림');
      const res = await fetch(API + path, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: ac.signal,
      });
      const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.status === 404) throw new Error('이 기계 laptop-ops 가 아직 이 기능이 없는 판');
      if (!res.ok) throw new Error(typeof j.error === 'string' ? j.error : '실패');
      done(j);
    } catch (e) {
      // 답을 받는 중에 끊겨도 서버에서는 됐을 수 있음
      said.textContent = ac.signal.aborted || e instanceof TypeError ? '답을 못 받음. 이미 됐을 수 있음' : e instanceof Error ? e.message : String(e);
    } finally {
      window.clearTimeout(timer);
      busy = false;
      for (const b of buttons) b.disabled = false;
    }
  }

  roomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void send('rooms', { name: field('room').value.trim() || undefined }, (j) => {
      if (typeof j.url !== 'string' || !LINK.test(j.url)) throw new Error('응답 오류');
      field('room').value = '';
      field('link').value = j.url;
      const a = document.createElement('a');
      a.href = j.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = '새 방 편집 링크';
      said.replaceChildren(a, document.createTextNode(' 다시 볼 수 없으니 열어서 저장'));
    });
  });

  riotForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = roomCode(field('link').value);
    const riotId = field('riot').value.trim();
    if (!code || !riotId.includes('#')) {
      said.textContent = code ? '이름#태그 형식 필요' : '방 링크 확인';
      return;
    }
    void send('members', { code, riotId }, (j) => {
      field('riot').value = '';
      said.textContent = `${String(j.name ?? '')}에 ${riotId} 추가됨`;
    });
  });

  return {
    slotHtml: (hostId) => (hostId === HOST ? '<div class="mc-sec" data-kgg-slot="1"></div>' : ''),
    beforeRepaint() {
      focused = node.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    },
    attach(wrap) {
      const slot = wrap.querySelector('[data-kgg-slot]');
      if (!slot) return;
      slot.appendChild(node);
      focused?.focus();
      focused = null;
    },
  };
}
