/**
 * 북마크 방 상세 패널 HTML (카드 상세, 대화 패널 틀)
 *
 * 순수 함수. 조각마다 따로 만들어 바뀐 조각만 갈아 끼움 (재생 중인 영상과 유튜브가 끊기지 않음)
 * 폭이 좁으면 한 줄로, 넓으면 왼쪽 내용과 오른쪽 조작 두 칸 (CSS 컨테이너 폭으로 정함)
 */
import { esc } from './kit';
import { ic, judgeBig, md, srcIcon } from './bookmark-view';
import type { Press } from './bookmark-judge';

export type TagChip = { key: string; label: string; on: boolean };
export type TagGroup = { axis: 'deck' | 'intent' | 'topic' | 'domain'; label: string; chips: TagChip[] };

export type DetailData = {
  id: string;
  title: string;
  src: string;
  bot: boolean;
  date: string;
  time: string;
  who: string;
  pressed: Press[];
  fact: boolean;
  old: boolean;
  /** 큰 그림 주소, 없으면 빈 글자 */
  image: string;
  /** 둘째 사진부터 */
  images: string[];
  playable: boolean;
  /** 상세에서 바로 트는 영상 (트윗 mp4), 없으면 null */
  video: { src: string; poster: string } | null;
  /** 사진과 영상 큰 보기가 열리는 항목 */
  viewable: boolean;
  blurb: string;
  youtube: string;
  link: string;
  /** X 미리보기 못 받은 항목의 안내와 다시 받기 */
  preview: { message: string; busy: boolean } | null;
  tags: TagGroup[];
  /** 늘 보일 덱. 이 카드가 든 것과, 카드를 연 뒤 뺀 것 (누른 단추가 바로 사라지지 않게) */
  decks: ReadonlySet<string>;
  /** 덱 추가 판이 열려 있나 */
  deckAdd: boolean;
  /** 카톡 링크 상세에 붙는 대화 HTML, 없으면 빈 글자 */
  convo: string;
};

function dvideo(v: { src: string; poster: string }): string {
  return '<video class="bm-dvid" controls playsinline preload="metadata" src="' + esc(v.src) + '"' + (v.poster ? ' poster="' + esc(v.poster) + '"' : '') + '></video>';
}

function dpic(d: DetailData): string {
  if (!d.image) return '';
  const pic = (url: string, play = ''): string => {
    const img = '<img class="bm-main" src="' + esc(url) + '" alt="" referrerpolicy="no-referrer">' + play;
    return d.viewable ? '<button type="button" class="bm-dpic" data-act="media" aria-label="' + esc(d.title) + ' 크게 보기">' + img + '</button>' : '<div class="bm-dpic">' + img + '</div>';
  };
  return pic(d.image, d.playable ? '<span class="bm-play lg" aria-hidden="true">▶</span>' : '') + d.images.map((u) => pic(u)).join('');
}

/** 유튜브는 대표 그림 대신 바로 트는 화면. 영상 포스터뿐인 항목도 영상만, 사진도 있으면 사진 아래에 영상 */
function mediaHtml(d: DetailData): string {
  if (d.youtube) return '<iframe class="bm-yt" referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube-nocookie.com/embed/' + esc(d.youtube) + '" title="유튜브" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>';
  return (d.video && d.playable ? '' : dpic(d)) + (d.video ? dvideo(d.video) : '');
}

function tagsHtml(groups: TagGroup[], decks: ReadonlySet<string>, adding: boolean): string {
  const chips = (g: TagGroup, list: TagChip[]): string => list.map((c) =>
    '<button type="button" class="bm-tag" data-tag="' + g.axis + '" data-value="' + esc(c.key) + '" aria-pressed="' + c.on + '">' + esc(c.label) + '</button>').join('');
  /* 덱은 수십 개라 이 카드의 것만. 나머지는 덱 추가를 눌러 찾음 */
  return groups.filter((g) => g.axis === 'deck' || g.chips.length).map((g) => '<div class="bm-tg" role="group" aria-label="' + esc(g.label) + '"><span class="bm-tgl">' + esc(g.label) + '</span>' +
    (g.axis !== 'deck' ? chips(g, g.chips) : chips(g, g.chips.filter((c) => c.on || decks.has(c.key))) +
      '<button type="button" class="bm-tag bm-deckadd" data-act="deckadd" aria-expanded="' + adding + '">덱 추가</button>' +
      (adding ? '<div class="bm-deckbox"><input type="text" data-newdeck aria-label="덱 찾기" placeholder="덱 찾기" autocomplete="off"><div class="bm-decklist">' + chips(g, g.chips.filter((c) => !c.on && !decks.has(c.key))) +
        '<button type="button" class="bm-tag" data-act="decknew" hidden></button></div></div>' : '')) + '</div>').join('');
}

function topHtml(wide: boolean, link: string | null): string {
  return '<button type="button" class="bm-btn" data-act="close" aria-label="뒤로" title="뒤로 (Esc)">←</button>' +
    (link === null ? '' : '<button type="button" class="bm-btn" data-act="prev" aria-label="이전 카드" title="이전 카드 (k)">이전</button><button type="button" class="bm-btn" data-act="nextc" aria-label="다음 카드" title="다음 카드 (j)">다음</button>') + '<span class="bm-sp"></span>' +
    '<button type="button" class="bm-btn bm-widebtn" data-act="wide" title="' + (wide ? '목록과 같이 보기 (F)' : '화면 가득 보기 (F)') + '">' + (wide ? '목록 보기' : '크게') + '</button>' +
    (link ? '<a class="bm-btn" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" aria-label="원본 열기" title="원본 열기">원본 ↗</a>' : '');
}

export const DETAIL_PARTS = ['top', 'media', 'info', 'body', 'convo', 'judge', 'tags'] as const;
export type DetailPart = (typeof DETAIL_PARTS)[number];

export function detailShell(): string {
  const part = (p: DetailPart): string => '<div data-part="' + p + '"></div>';
  return '<div class="bm-dtop" data-part="top"></div><div class="bm-dscroll" tabindex="-1"><div class="bm-dmain" tabindex="-1">' + part('media') + part('info') + part('body') + part('convo') + '</div><div class="bm-dside">' + part('judge') + part('tags') + '</div></div>';
}

export function detailParts(d: DetailData, wide: boolean): Record<DetailPart, string> {
  let info = '<b class="bm-dttl">' + (d.old ? '<s>' + esc(d.title) + '</s>' : esc(d.title)) + '</b><div class="bm-dmeta">' + srcIcon(d.src, 's24', d.bot) + '<time>' + esc(d.time || md(d.date)) + '</time><span>' + esc(d.who) + '</span></div>';
  /* 본문이 제목과 같은 한 줄이면 한 번만 */
  if (d.blurb && d.blurb !== d.title) info += '<div class="bm-dbody">' + esc(d.blurb) + '</div>';
  if (d.preview) {
    info += '<p class="bm-hint" role="status">' + esc(d.preview.message) + '</p><button type="button" class="bm-btn" data-act="x-preview"' + (d.preview.busy ? ' disabled' : '') + '>미리보기 다시 가져오기</button>';
  }
  return {
    top: topHtml(wide, d.link), media: mediaHtml(d), judge: judgeBig(d.pressed, d.fact), info, convo: d.convo, tags: tagsHtml(d.tags, d.decks, d.deckAdd),
    /* 편집기가 들어갈 자리. 글자가 같아야 다시 안 그려 편집 중인 내용이 남음 */
    body: '<div class="bm-doc" data-body="' + esc(d.id) + '" aria-label="본문"></div>',
  };
}

export function convoShell(body: string, wide: boolean): string {
  return '<div class="bm-dtop">' + topHtml(wide, null) + '</div><div class="bm-dscroll is-convo" tabindex="-1">' + body + '</div>';
}
