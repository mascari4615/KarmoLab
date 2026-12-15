/**
 * 북마크 방 상세 패널 HTML (카드 상세, 대화 패널 틀)
 *
 * 순수 함수. 시안 v1c 의 openHtml 과 같은 구조: 위 줄 (뒤로, 이전, 다음, 원본), 그림, 큰 판정, 정보, 메모, 분류 접힘
 */
import { esc } from './kit';
import { ic, judgeBig, md, srcIcon } from './bookmark-view';
import type { Judge } from './bookmark-judge';

export type TagChip = { key: string; label: string; on: boolean };
export type TagGroup = { axis: 'intent' | 'topic' | 'domain'; label: string; chips: TagChip[] };

export type DetailData = {
  id: string;
  title: string;
  src: string;
  bot: boolean;
  date: string;
  time: string;
  who: string;
  judge: Judge | null;
  note: string;
  /** 큰 그림 주소, 없으면 빈 글자 */
  image: string;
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
  /** 카톡 링크 상세에 붙는 대화 HTML, 없으면 빈 글자 */
  convo: string;
};

function dvideo(v: { src: string; poster: string }): string {
  return '<video class="bm-dvid" controls playsinline preload="metadata" src="' + esc(v.src) + '"' + (v.poster ? ' poster="' + esc(v.poster) + '"' : '') + '></video>';
}

function dpic(d: DetailData): string {
  if (!d.image) return '';
  const img = '<img class="bm-bgf" src="' + esc(d.image) + '" alt="" referrerpolicy="no-referrer"><img class="bm-main" src="' + esc(d.image) + '" alt="" referrerpolicy="no-referrer">';
  const play = d.playable ? '<span class="bm-play lg" aria-hidden="true">▶</span>' : '';
  return d.viewable
    ? '<button type="button" class="bm-dpic" data-act="media" aria-label="' + esc(d.title) + ' 크게 보기">' + img + play + '</button>'
    : '<div class="bm-dpic">' + img + play + '</div>';
}

function tagsFold(groups: TagGroup[]): string {
  const total = groups.reduce((n, g) => n + g.chips.filter((c) => c.on).length, 0);
  if (!groups.some((g) => g.chips.length)) return '';
  return '<details class="bm-fold bm-tags"><summary>분류 ' + total + '<span class="bm-tsum">' + esc(groups.flatMap((g) => g.chips.filter((c) => c.on).map((c) => c.label)).join(', ')) + '</span><span class="bm-ar" aria-hidden="true">▼</span></summary><div class="bm-in">' +
    groups.filter((g) => g.chips.length).map((g) => '<div class="bm-tg"><span class="bm-tgl">' + esc(g.label) + '</span>' + g.chips.map((c) =>
      '<button type="button" class="bm-tag" data-tag="' + g.axis + '" data-value="' + esc(c.key) + '" aria-pressed="' + c.on + '">' + esc(c.label) + '</button>').join('') + '</div>').join('') + '</div></details>';
}

export function detailHtml(d: DetailData): string {
  let h = '<div class="bm-dtop"><button type="button" class="bm-btn" data-act="close" aria-label="뒤로" title="뒤로 (Esc)">←</button><span class="bm-sp"></span>' +
    '<button type="button" class="bm-btn" data-act="prev" aria-label="이전 카드" title="이전 카드 (k)">이전</button>' +
    '<button type="button" class="bm-btn" data-act="nextc" aria-label="다음 카드" title="다음 카드 (j)">다음</button>' +
    (d.link ? '<a class="bm-btn" href="' + esc(d.link) + '" target="_blank" rel="noopener noreferrer" aria-label="원본 열기" title="원본 열기">원본 ↗</a>' : '') + '</div><div class="bm-dscroll">';
  // 영상 포스터뿐인 항목 (playable) 은 그림 자리를 영상이 대신함. 사진도 있으면 사진 아래에 영상
  h += (d.video && d.playable ? '' : dpic(d)) + (d.video ? dvideo(d.video) : '') + judgeBig(d.judge);
  h += '<div class="bm-dinfo"><b class="bm-dttl">' + esc(d.title) + '</b><div class="bm-dmeta">' + srcIcon(d.src, 's24', d.bot) + '<time>' + esc(d.time || md(d.date)) + '</time><span>' + esc(d.who) + '</span></div>';
  if (d.blurb) h += '<div class="bm-dbody">' + esc(d.blurb) + '</div>';
  if (d.youtube) h += '<iframe class="bm-yt" referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube-nocookie.com/embed/' + esc(d.youtube) + '" title="유튜브" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>';
  if (d.preview) {
    h += '<p class="bm-hint" role="status">' + esc(d.preview.message) + '</p><button type="button" class="bm-btn" data-act="x-preview"' + (d.preview.busy ? ' disabled' : '') + '>미리보기 다시 가져오기</button>';
  }
  h += '<label class="bm-noterow"><span class="bm-pl s24">' + ic('memo') + '</span><input type="text" id="bm-note" aria-label="내가 쓴 말" placeholder="내가 쓴 말" value="' + esc(d.note) + '" autocomplete="off"></label></div>';
  h += tagsFold(d.tags);
  if (d.convo) h += d.convo;
  return h + '</div>';
}

export function convoShell(body: string): string {
  return '<div class="bm-dtop"><button type="button" class="bm-btn" data-act="close" aria-label="뒤로" title="뒤로 (Esc)">←</button><span class="bm-sp"></span></div><div class="bm-dscroll">' + body + '</div>';
}
