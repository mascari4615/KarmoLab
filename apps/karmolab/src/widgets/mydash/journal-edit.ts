/**
 * 그림일지 하루 고치기. 원문에서 줄을 누르거나 일부를 긁으면 그 말이 썸네일이 됨
 *
 * 저장은 이벤트 브랜치에 새 파일 하나. memo 의 처음 글은 그대로라 언제든 처음 것으로 되돌림
 */
import type { DashPanelCtx, DashRepoWrite } from './kit';
import { EVENTS, lineOf, specOf } from './journal-data';
import type { DayRec, JournalEvent } from './journal-data';
import { icon } from './journal-icons';
import type { IconName } from './journal-icons';
import { drawThumb } from './journal-thumb';
import type { ThumbKind } from './journal-thumb';
import { box } from './journal-view';
import type { Stage } from './journal-view';

/** 줄 수와 줄마다 글자 수. 나눌 때만 쓰는 값이라 넘쳐도 그림이 글자를 줄임 (memo scripts/journal/lib/rules.mjs 와 같은 값) */
const FORMS: Array<[ThumbKind, string, number[]]> = [
  ['big', '큰 글씨', [9, 9, 9]], ['low', '아래 글씨', [10, 10]], ['cap', '자막', [17, 17]], ['bar', '위 띠', [17, 11]], ['cute', '귀여운 글씨', [6, 6, 6]],
  ['many', '여럿', [9, 9]], ['news', '속보', [17, 32]], ['num', '숫자', [11, 11]], ['still', '조용히', [20, 20]],
];

/** 낱말 사이에서 끊어 칸 수에 맞춤. 넘치면 줄 길이를 늘림 */
export function split(text: string, room: number[]): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean); if (!words.length) return [''];
  for (let more = 0; more < 80; more++) {
    const out: string[] = []; let line = '';
    for (const w of words) { const next = line ? line + ' ' + w : w; if (line && next.length > (room[out.length] ?? 0) + more) { out.push(line); line = w; } else line = next; }
    out.push(line);
    if (out.length <= room.length && out.every((l, i) => l.length <= room[i]! + more)) return out;
  }
  return [text.trim()];
}

/** 그림 한 장이 담을 만큼만. 긴 줄은 낱말 끝에서 자르고, 더 뒤의 말은 원문에서 긁어 고름 */
export function fit(text: string, room: number[]): string {
  const most = Math.round(room.reduce((a, b) => a + b, 0) * 1.5); if (text.length <= most) return text;
  const cut = text.slice(0, most + 1); const at = cut.lastIndexOf(' ');
  return at > most / 2 ? cut.slice(0, at) : cut.slice(0, most);
}

/** 색을 바꿀 말. 고르기 전에는 가장 긴 낱말, 같으면 뒤의 것 */
export const longest = (lines: string[]): string | undefined => {
  const words = lines.join(' ').split(/\s+/).filter((w) => w.length > 1);
  return words.length > 1 ? words.reduce((a, b) => (b.length >= a.length ? b : a)) : undefined;
};

/** 이벤트 하나 저장. 못 보내면 이 기기에 남기고, 어떻게 됐는지 한마디. 로그인이 풀린 것도 남겨 두면 셸이 다시 로그인한 뒤 보냄 */
export async function send(repo: DashRepoWrite, ev: JournalEvent, saved: string): Promise<string> {
  const path = EVENTS + '/' + new Date(ev.at + 9 * 3600000).toISOString().slice(0, 7) + '/' + ev.at + '-' + repo.deviceId + '-' + repo.nonce + '.json'; const message = 'dash: journal ' + ev.d;
  try { await repo.putNewJson(path, ev, message); return saved; } catch (e) {
    const kind = (e as { kind?: string }).kind; if (kind === 'exists') return saved;
    repo.enqueueJson(path, ev, message);
    return kind === 'auth' ? '로그인이 풀려 이 기기에 남김. 다시 로그인하면 보냄' : kind === 'config' ? '설정 문제로 이 기기에 남김' : kind === 'perm' ? '쓰기 권한이 없어 이 기기에만 남김' : '연결되면 저장됨';
  }
}

export class Edit {
  private el = box('jr-ed');
  private rec: DayRec;
  /** 열 때의 그림. 그대로면 저장할 것이 없음 */
  private start: string;
  private first: DayRec;
  private hero: HTMLElement;
  private raw: HTMLElement;
  private frame = 0;
  private open = true;
  private saving = false;
  /** 자르기 전 글. 모양을 바꿀 때마다 여기서 다시 나눔 */
  private full = '';
  /** 모양마다 마지막 글. 속보의 둘째 줄처럼 다른 모양에 자리가 없는 것이 돌아오면 그대로 있게 */
  private kept = new Map<ThumbKind, string[]>();

  constructor(private s: Stage, private ctx: DashPanelCtx<DashRepoWrite>, private view: HTMLElement, private day: string, private done: (changed: boolean) => void, draft?: DayRec) {
    this.first = s.j.first(day)!; const now = s.j.rec(day) || this.first; this.start = JSON.stringify(specOf(now)); this.rec = { ...(draft || now) };
    this.hero = view.querySelector('.jr-hero')!; this.raw = view.querySelector('.jr-raw')!;
    view.classList.add('is-edit'); view.querySelector('.jr-main')!.appendChild(this.el);
    this.hero.querySelector('img')?.remove();
    const tool = (a: string, i: IconName, label: string): string => '<button type="button" data-e="' + a + '" aria-label="' + label + '" title="' + label + '">' + icon(i) + '</button>';
    this.el.innerHTML = '<div class="jr-forms" role="group" aria-label="모양">' + FORMS.map(([k, n]) => '<button type="button" data-k="' + k + '" aria-label="' + n + '" title="' + n + '"><canvas></canvas></button>').join('') + '</div>' +
      '<div class="jr-words"><textarea rows="3" aria-label="썸네일 글" spellcheck="false"></textarea><div class="jr-side"><input data-f="g" aria-label="작은 글" placeholder="작은 글" autocomplete="off"><input data-f="n" aria-label="큰 숫자" placeholder="숫자" autocomplete="off"><input data-f="e" aria-label="이모지" placeholder="이모지" autocomplete="off"><div class="jr-hl" role="group" aria-label="색 바꿀 말"></div></div>' +
      '<div class="jr-tools">' + tool('seed', 'dices', '다시 그리기') + tool('undo', 'undo-2', '처음 것으로') + tool('hide', 'eye-off', '이 날 숨기기') + tool('close', 'x', '닫기') + tool('save', 'check', '저장') + '</div></div>' +
      '<div class="jr-faces" role="group" aria-label="캐릭터"></div><div class="jr-shots" role="group" aria-label="사진"></div>';
    this.el.addEventListener('click', this.click); this.el.addEventListener('input', this.input);
    this.raw.addEventListener('click', this.line);
    void this.fill();
  }

  /** 저장 안 한 채 다른 날로 갔을 때 남겨 둘 것. 바꾼 것이 없으면 없음 */
  get draft(): DayRec | undefined { return this.open && !this.saving && JSON.stringify(specOf(this.rec)) !== this.start ? this.rec : undefined; }

  close(): void {
    if (!this.open) return;
    this.open = false; cancelAnimationFrame(this.frame);
    this.raw.removeEventListener('click', this.line); this.el.remove(); this.view.classList.remove('is-edit');
    const c = this.hero.querySelector('canvas'); const r = this.s.j.rec(this.day); if (c && r) this.s.art.paint(c, specOf(r), this.hero.clientWidth, { big: true });
  }

  /* ── 채우기 ── */
  private async fill(): Promise<void> {
    const { s } = this; const cast = s.j.index.cast;
    this.write();
    await s.art.need([specOf(this.rec), { ...specOf(this.rec), c: 'smug' }]);
    if (!this.open) return;
    const faces = this.el.querySelector('.jr-faces')!;
    for (const id of ['', ...Object.keys(cast?.at || {})]) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.c = id; b.setAttribute('aria-label', id ? '캐릭터 ' + id : '캐릭터 없음');
      const m = id ? s.art.cast(id) : null;
      if (m) { const c = document.createElement('canvas'); c.width = c.height = 96; const side = m.face[2] * m.w * 2.1; c.getContext('2d')!.drawImage(m.img, m.x + m.face[0] * m.w - side / 2, m.y + m.face[1] * m.h - side / 2, side, side, 0, 0, 96, 96); b.appendChild(c); } else b.innerHTML = icon('x');
      faces.appendChild(b);
    }
    const raw = await s.j.raw(this.day); const shots = this.el.querySelector('.jr-shots')!;
    for (const [id, cap] of raw?.pics || []) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.p = 'img:' + id; b.title = cap; b.setAttribute('aria-label', cap || '사진'); const img = document.createElement('img'); img.alt = ''; b.appendChild(img); shots.appendChild(b);
      void s.art.url(s.j.pic(id)).then((u) => { img.src = u; });
    }
    this.paint();
  }
  private write(): void {
    const set = (q: string, v: string): void => { const f = this.el.querySelector<HTMLInputElement | HTMLTextAreaElement>(q)!; if (document.activeElement !== f) f.value = v; };
    set('textarea', this.rec.t.join('\n')); set('[data-f="g"]', this.rec.g || ''); set('[data-f="n"]', this.rec.n || ''); set('[data-f="e"]', this.rec.e || '');
  }

  /* ── 손 ── */
  private put(set: Partial<DayRec>): void { this.rec = { ...this.rec, ...set }; this.write(); this.paint(); }
  /** 글이 새로 바뀜. 모양마다 남겨 둔 글은 옛것이라 버림 */
  private said(text: string): void { this.full = text; this.kept.clear(); }
  private click = (e: Event): void => {
    const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.k) { this.shape(b.dataset.k as ThumbKind); return; }
    if (b.dataset.c !== undefined) { this.put({ c: b.dataset.c || undefined }); return; }
    if (b.dataset.p) { this.put({ p: this.rec.p === b.dataset.p ? undefined : b.dataset.p }); return; }
    if (b.dataset.w) { this.put({ hl: this.rec.hl === b.dataset.w ? undefined : b.dataset.w }); return; }
    if (b.dataset.e === 'seed') this.put({ s: (this.rec.s || 0) + 1 });
    else if (b.dataset.e === 'undo') { this.said(''); this.rec = { ...this.first }; this.write(); this.paint(); }
    else if (b.dataset.e === 'hide') void this.save(true);
    else if (b.dataset.e === 'save') void this.save();
    else if (b.dataset.e === 'close') { this.close(); this.done(false); }
  };
  private input = (e: Event): void => {
    const f = e.target as HTMLInputElement;
    if (f.tagName === 'TEXTAREA') { this.said(''); this.rec = { ...this.rec, t: f.value.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3), a: undefined }; if (this.rec.hl && !this.rec.t.some((l) => l.includes(this.rec.hl!))) this.rec.hl = undefined; }
    else if (f.dataset.f) this.rec = { ...this.rec, [f.dataset.f]: f.value.trim() || undefined };
    this.paint();
  };
  /** 원문 줄을 누르거나 긁은 말을 썸네일 글로 */
  private line = (e: Event): void => {
    const pic = (e.target as Element).closest<HTMLElement>('[data-pic]');
    if (pic) { const p = 'img:' + pic.dataset.pic; this.put({ p: this.rec.p === p ? undefined : p }); return; }
    const at = (e.target as Element).closest('p, h3'); if (!at || (e.target as Element).closest('a')) return;
    const picked = getSelection()?.toString().trim() || '';
    const copy = at.cloneNode(true) as Element; copy.querySelector('time')?.remove();
    const text = (picked && this.raw.contains(getSelection()!.anchorNode) ? picked : copy.textContent || '').replace(/\s+/g, ' ').trim(); if (!text) return;
    const long = text.length > 27; const kind = long && !['cap', 'still', 'news', 'bar'].includes(this.rec.k) ? 'cap' : this.rec.k === 'num' ? 'big' : this.rec.k;
    this.said(text); const t = this.lay(kind, text); this.put({ k: kind, t, hl: longest(kind === 'bar' ? t.slice(1) : t), n: undefined, a: undefined });
  };
  private lay(k: ThumbKind, whole: string): string[] {
    const room = FORMS.find((f) => f[0] === k)![2]; const text = fit(whole, k === 'bar' || k === 'news' ? [room[0]!] : room);
    if (k === 'bar') return [(this.rec.k === 'bar' && this.rec.t[0]) || this.rec.g || Number(this.day.slice(5, 7)) + '월 ' + Number(this.day.slice(8)) + '일', text];
    return k === 'news' ? [text] : split(text, room);
  }
  /** 지금 글 한 줄로. 띠의 작은 말과 속보의 둘째 줄은 다른 모양에 자리가 없음 */
  private words(): string { const { k, t } = this.rec; return this.full || (k === 'bar' ? t.slice(1) : k === 'news' ? t.slice(0, 1) : t).join(' ') || t.join(' '); }
  /** 다른 모양으로 바꿔 본 것. 위 띠는 작은 말을 띠에 이미 적어 작은 글을 비움 */
  private as(k: ThumbKind): DayRec {
    const { rec } = this; if (k === rec.k) return rec; const said = this.words();
    return { ...rec, k, t: this.kept.get(k) || this.lay(k, said), g: k === 'bar' ? undefined : rec.k === 'bar' && rec.t.length > 1 ? rec.t[0] : rec.g, n: k === 'num' ? rec.n || (/\d+/.exec(said)?.[0] ?? String(rec.t.length)) : undefined };
  }
  private shape(k: ThumbKind): void { if (k === this.rec.k) return; const next = this.as(k); this.kept.set(this.rec.k, this.rec.t); this.put(next); }

  /* ── 그리기 ── */
  /** 창 크기가 바뀌면 방도 부름 */
  paint(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => { void this.draw(); });
  }
  private async draw(): Promise<void> {
    const { s, rec, el } = this; await s.art.need([specOf(rec)], true);
    if (!this.open || rec !== this.rec) return;
    let c = this.hero.querySelector('canvas'); if (!c) { c = document.createElement('canvas'); this.hero.appendChild(c); }
    c.dataset.id = 'edit'; drawThumb(c, specOf(rec), s.art, this.hero.clientWidth, Math.min(2, window.devicePixelRatio || 1));
    el.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => {
      const k = b.dataset.k as ThumbKind; b.setAttribute('aria-pressed', String(k === rec.k));
      drawThumb(b.querySelector('canvas')!, specOf(this.as(k)), s.art, 144, 2);
    });
    el.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => b.setAttribute('aria-pressed', String((rec.c || '') === b.dataset.c)));
    el.querySelectorAll<HTMLElement>('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(rec.p === b.dataset.p)));
    el.querySelector<HTMLElement>('[data-f="g"]')!.hidden = rec.k !== 'cap' && rec.k !== 'news'; el.querySelector<HTMLElement>('[data-f="n"]')!.hidden = rec.k !== 'num';
    el.querySelector('.jr-hl')!.replaceChildren(...[...new Set(rec.t.join(' ').split(/\s+/).filter(Boolean))].slice(0, 10).map((w) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.w = w; b.textContent = w; b.setAttribute('aria-pressed', String(rec.hl === w)); return b; }));
  }

  /* ── 저장 ── */
  private async save(hide?: boolean): Promise<void> {
    const { s, rec: r } = this; if (this.saving) return;
    const now = JSON.stringify(specOf(r));
    if (!hide && !lineOf(r)) { s.say('글이 비어 있음'); return; }
    if (!hide && now === this.start) { this.close(); this.done(false); return; }
    this.saving = true; this.el.querySelectorAll<HTMLButtonElement>('.jr-tools button').forEach((b) => { b.disabled = true; });
    // 숨기기는 고치던 것을 버리고 마지막으로 저장한 그림 그대로
    const set = hide ? s.j.events.get(this.day)?.set ?? null : now === JSON.stringify(specOf(this.first)) ? null : { k: r.k, t: r.t, hl: r.hl, c: r.c, e: r.e, p: r.p, n: r.n, g: r.g, s: r.s, a: r.a };
    const ev: JournalEvent = { type: 'journal-edit', d: this.day, at: Date.now(), set, ...(hide ? { hide: true } : {}) };
    const note = await send(this.ctx.repo, ev, hide ? '숨김' : '저장함');
    s.j.put([ev]); s.say(note); this.close(); this.done(true);
  }
}
