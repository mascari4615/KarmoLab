/**
 * 패널: 북마크 (2단계, 읽고 쓰기).
 *
 * 읽는 것은 셋. `data/bookmarks/summary.json` 항목 전부, `data/bookmarks/axes.json` 축
 * 정의, 그리고 이벤트 브랜치의 `bookmarks/events/<YYYY-MM>/*.json`.
 * **축 이름과 축 값 라벨은 코드에 안 박음.** 의도, 영역, 우선순위, 생애주기의 값 목록은 계속
 * 변경 대상이라 박아 두면 값 하나 늘 때마다 배포 필요. 화면은 axes.json 을 읽어 칩만
 * 만들고, 거기 없는 값이 항목에 있으면 그 값 자체를 라벨로 표시 (미아 은닉 금지).
 *
 * `axes.json` 은 **선택.** 못 받으면 빈 정의로 대체, 값 자체가 라벨.
 * 화면을 못 그리게 하는 것은 `summary.json` 실패 하나뿐.
 *
 * 링크는 킷의 `safeLinkUrl` 로 판정. http 도 통과 (실측 2026-09-10: 1,097건 중 22건 http).
 * 거부된 주소는 링크 대신 글자 옆에 "주소 열 수 없음" 표식.
 *
 * ## 쓰기 (2단계)
 *
 * 쓰기는 **append 전용 이벤트 파일**. summary.json 은 생성기 소관이라 화면이 안 건드림.
 * 파일 하나에 이벤트 하나, 경로는
 * `bookmarks/events/<YYYY-MM>/<epoch-ms>-<device6>-<nonce4>.json`, 수정과 삭제 없음.
 * `nonce4` 는 탭마다 다른 4자 hex (셸이 만들고 탭 수명 동안 고정). 같은 기기에서 탭 둘이
 * 같은 ms 에 저장해도 경로 안 겹침. 옛 꼴 `<epoch-ms>-<device6>.json` 도 읽음.
 * 화면이 보는 값은 summary 의 `foldedThrough` 이후 이벤트를 항목 위에 덮은 결과. 같은 대상에 대해 `at` 이 늦은 이벤트가 이기고, 덮는 범위는 그 이벤트의 type 이
 * 가진 축뿐 (tag 는 intent 와 domain, priority 는 priority, status 는 status, note 는 note).
 * `bundle:<묶음 열쇠>` 대상은 그 묶음 전체에 걸리되 항목 개별 이벤트가 더 늦으면 개별이 승.
 *
 * 격자와 분류 편집, 일괄 작업이 같은 states와 이벤트 저장 경로 사용.
 * 보기 전환 없이 체크박스에서 선택 진입, 필터와 일괄 분류는 top-layer 팝업.
 *
 * 출처 라벨(X, 브라우저, 카톡)만 i18n 소관. `src` 는 축이 아니라 데이터 갈래라
 * axes.json 에 정의 없음. 모르는 갈래는 값 그대로 표시.
 */
import { whenIdle } from './fresh';
import { dashRegistry, esc, safeLinkUrl } from './kit';
import type { DashPanelCtx, DashRepoWrite } from './kit';
import { t, loadNamespace } from '../../lib/i18n';
import { createMediaViewer, nextItem, type MediaItem } from '../../../../../packages/media-browser/index.js';
import { cardPicture, documentBody, loadCardItems, type CardItem } from './bookmark-cards';
import gridCss from './bookmark-grid.css';
import { isPending as judgePending } from './bookmark-judge';
import type { JudgeEvent, Verdict, Vote } from './bookmark-judge';
import { mountRoom } from './bookmark-room';
import type { RoomModel } from './bookmark-room-types';
import type { CardPic } from './bookmark-view';
import type { TagGroup } from './bookmark-detail';

(function (): void {
  'use strict';

  type AxisValue = { key: string; label?: string; hint?: string; retired?: boolean; /** 옛 이름 */ aliases?: string[] };
  type Axis = {
    key: string;
    label?: string;
    multi?: boolean;
    /** 값별 상한. 우선순위 축의 `now` 만 씀 */
    cap?: Record<string, number>;
    values?: AxisValue[];
  };
  type AxesFile = { schema?: string; axes?: Axis[]; data?: { axes?: Axis[] } };

  type Item = {
    id: string;
    src?: string;
    url?: string | null;
    label?: string | null;
    author?: string | null;
    recordedAt?: string | null;
    /** 정본 문서에 들어온 날 (배치 머리줄 날짜). recordedAt 은 출처마다 뜻이 달라 새로 들어옴 필터는 이것 */
    addedAt?: string | null;
    note?: string | null;
    /** 원본 줄의 작은 제목. label 이 비었을 때 표시 문자열의 첫 조각이 된다 */
    subhead?: string | null;
    /** 사람 판정 대기 표식. 값이 있으면 의도가 비어 있는 것이 정상이다 */
    pending?: string | null;
    /** 묶음 열쇠. 생성기가 항목에 직접 달거나 `data.bundles` 로 따로 낸다. 둘 다 받는다 */
    bundle?: string | null;
    bundleKey?: string | null;
    axes?: Record<string, unknown>;
    /** 생성기가 접은 OK 와 아님, 개추와 비추 */
    verdict?: Verdict | null;
    vote?: Vote | null;
    fact?: boolean;
    /**
     * 같은 주소가 다른 출처에서 또 나온 기록. 생성기가 배열로 낸다 (`shares` 라는 이름의
     * 숫자 필드는 스키마에 없음). 재발굴 점수에서 이 배열 길이를 나눗수로 사용.
     */
    shared?: unknown[];
    /**
     * 원문 미리보기 (MVP 5). 생성기가 접어 넣는다. 트윗은 본문과 그림 주소, 페이지는 Open Graph.
     * 없으면 못 받은 것. 그때는 지금처럼 라벨만
     */
    media?: Media | null;
  };
  type MediaPhoto = { url: string; w?: number; h?: number };
  type Media = {
    kind?: 'tweet' | 'page' | 'memo';
    text?: string | null;
    who?: { name?: string; handle?: string } | null;
    photos?: MediaPhoto[] | null;
    video?: { poster?: string; src?: string; durationMs?: number; w?: number; h?: number } | null;
    deleted?: boolean;
    reason?: string;
    sensitive?: boolean;
    title?: string | null;
    description?: string | null;
    image?: string | null;
    site?: string | null;
  };
  type BundleDef = { key?: string; id?: string; items?: string[] };
  type Summary = {
    schema?: string;
    generatedAt?: string;
    /** 생성기가 여기까지의 이벤트를 이미 접어 넣음. 화면은 이 뒤만 읽음 */
    foldedThrough?: string;
    counts?: { items?: number; parseFailed?: number };
    data?: { items?: Item[]; bundles?: BundleDef[] };
    items?: Item[];
  };

  /** 이벤트가 건드리는 축 갈래. 갈래 하나가 파일 하나 */
  type EvType = 'tag' | 'deck' | 'status' | 'priority' | 'verdict' | 'vote' | 'note' | 'preview';
  type DashEvent = {
    v: number;
    at: string;
    device: string;
    type: EvType;
    /** 항목 id 또는 `bundle:<묶음 열쇠>` */
    target: string;
    intent?: string[];
    /** 주제 (NSFW 등). tag 이벤트에 실린다. 사용자 2026-09-19: 화면에서 분류를 못 하잖아 */
    topic?: string[];
    deck?: string[];
    domain?: string | null;
    priority?: string | null;
    status?: string;
    verdict?: Verdict | null;
    vote?: Vote | null;
    /** 사실 카드를 누를 때 본 글. 글이 바뀌면 그 판단을 안 씀 (고친 글에 옛 OK 가 붙어 가는 것 방지) */
    seen?: string;
    note?: string;
    preview?: Media & { id: string };
  };

  /** 이벤트를 다 덮은 뒤의 한 항목. 화면과 필터가 보는 값은 전부 여기서 나옴 */
  type ItemState = {
    intent: string[];
    topic: string[];
    deck: string[];
    domain: string | null;
    priority: string | null;
    status: string;
    verdict: Verdict | null;
    vote: Vote | null;
    note: string;
    /** tag 이벤트가 한 번이라도 걸렸나. 판정 대기 해제 판정에 씀 */
    tagged: boolean;
    /** 사람이 주제를 붙였나 (tag 이벤트에 topic 이 실림). 주제만 붙여도 판정 끝 (사용자 2026-09-19) */
    topicByUser: boolean;
  };

  const DATA_DIR = 'data/bookmarks';
  const SUMMARY_PATH = DATA_DIR + '/summary.json';
  const AXES_PATH = DATA_DIR + '/axes.json';
  /** 이벤트 뿌리. 이 아래가 `<YYYY-MM>/<epoch-ms>-<device6>-<nonce4>.json` */
  const EVENTS_DIR = 'bookmarks/events';

  /** 이 패널이 아는 봉투 판. 메이저가 다르면 반쯤 그리지 않고 다시 배포하라고 적는다 */
  const SCHEMA_MAJOR = 1;
  /** 이벤트 봉투 판 */
  const EVENT_V = 1;
  /** 한 번에 보이는 줄 수. 묶음은 접힌 채로 한 줄이다 */
  const PAGE = 100;
  /** 격자 열 폭과 간격. bookmark-grid.css와 같은 값 */
  const GRID_COL = 224;
  const GRID_GAP = 12;
  /** note 로 제목을 대신할 때 잘라 쓰는 길이 */
  const NOTE_HEAD = 40;
  /** 항목 축으로 거르는 칸. 값 목록은 실제 데이터에서 나옴 */
  const FILTER_AXES = ['intent', 'domain', 'form', 'topic'];
  /** 이벤트로 바뀌는 축. 값 목록은 axes.json 정의 전부 (0건이어도 칩을 세움) */
  const STATE_AXES = ['status', 'priority'];
  /** 덱으로도 보이는 태그. 덱과 태그가 한 몸: 한쪽에서 넣고 빼면 다른 쪽도 */
  const DECK_TOPIC = 'NSFW';
  /** 시트에서 고를 수 있는 생애주기. unsorted 와 tagged 는 사람이 직접 고르는 값 아님 */
  const PICKABLE_STATUS = ['opened', 'promoted', 'dropped'];
  /** 기본 목록에서 뺄 생애주기. 아카이브 무한 증식 방지, 필터로 켜야 보임 */
  const HIDDEN_STATUS = ['dropped', 'promoted'];
  /** axes.json 에 상한이 없을 때 쓰는 `now` 상한 */
  const NOW_CAP_FALLBACK = 8;
  /** 한 달 폴더 안에서 동시에 읽을 이벤트 파일 수. 수백 건이 한 번에 나가는 것 방지 */
  const EVENT_READ_LIMIT = 8;
  /** 일괄 적용에서 쓰기 요청 사이 간격 ms. 한 건씩 순차라 왕복 시간이 여기 더해진다 */
  const BULK_GAP_MS = 150;
  /** 출처 칸 차례. 나머지는 뒤에 이름순으로 붙는다 */
  const SRC_ORDER = ['task', 'x', 'edge', 'kakao', 'kakao-group', 'youtube', 'memo', 'doc'];
  const KST_OFFSET_MS = 9 * 3600000;
  /** 새로 들어옴 필터의 기간 (일) */
  const FRESH_DAYS = 7;
  type Sort = 'recent' | 'oldest' | 'title' | 'priority';
  const SORT_KEY = 'karmolab.mydash.bm.sort';
  const SORTS: Sort[] = ['recent', 'oldest', 'title', 'priority'];

  function gap(): Promise<void> {
    return new Promise<void>((done) => window.setTimeout(done, BULK_GAP_MS));
  }

  /** 출처 차례 재는 자. 칩 줄과 재발굴 후보가 같은 차례를 쓴다 */
  function bySrcOrder(a: string, b: string): number {
    const ai = SRC_ORDER.indexOf(a);
    const bi = SRC_ORDER.indexOf(b);
    if (ai !== bi) return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    return a < b ? -1 : 1;
  }

  const STYLE_ID = 'mydash-bookmarks-style';
  function ensureStyle(): void {
    let style = document.getElementById(STYLE_ID);
    if (!style) { style = document.createElement('style'); style.id = STYLE_ID; document.head.appendChild(style); }
    style.textContent = gridCss;
  }

  /* ── 데이터 읽기. 생성기가 아직 굳지 않아 **둘 다 받는다** ─────────── */

  function itemsOf(raw: Summary): Item[] {
    const list = (raw && raw.data && raw.data.items) || (raw && raw.items) || [];
    return Array.isArray(list) ? list.filter((it) => !!it && typeof it === 'object') : [];
  }

  function axesOf(raw: AxesFile): Axis[] {
    const list = (raw && raw.axes) || (raw && raw.data && raw.data.axes) || [];
    return Array.isArray(list) ? list : [];
  }

  function schemaMajor(schema: unknown): number | null {
    if (typeof schema !== 'string') return null;
    const at = schema.lastIndexOf('/');
    const n = parseInt(at < 0 ? schema : schema.slice(at + 1), 10);
    return isFinite(n) ? n : null;
  }

  /** 항목이 그 축에 가진 값들. 하나만 담는 축은 글자, 여럿은 배열로 온다 */
  function axisValues(it: Item, key: string): string[] {
    const v = it.axes ? (it.axes as Record<string, unknown>)[key] : undefined;
    if (typeof v === 'string') return v ? [v] : [];
    if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && !!x);
    return [];
  }

  function text(v: unknown): string {
    return typeof v === 'string' ? v : '';
  }

  /** 주소의 집 이름. 표시 문자열의 마지막 조각으로 쓴다 */
  function hostOf(url: unknown): string {
    const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(text(url).trim());
    return m ? m[1].replace(/^www\./i, '').toLowerCase() : '';
  }

  /**
   * 화면에 보일 제목. 원본에 제목이 없는 항목이 193건이라 그대로 두면 원시 id 노출.
   * 차례는 셋. label, 없으면 메모 앞 40자, 그래도 없으면 작은 제목과 작성자와 집 이름.
   * 메모는 사람이 note 이벤트로 덮을 수 있어 **덮은 뒤 값**을 받는다 (안 주면 원본 note).
   * 검색도 이 문자열 대상 (보이는 글자로 못 찾는 것 방지).
   */
  /** 트위터 그림 주소에 크기 표식. 목록은 small, 옆판은 medium. 다른 곳 그림은 그대로 */
  function picUrl(url: string, size: 'small' | 'medium' | 'orig'): string {
    const clean = text(url).trim();
    if (!clean) return '';
    if (/^https:\/\/pbs\.twimg\.com\//.test(clean)) return clean + (clean.indexOf('?') >= 0 ? '&' : '?') + 'name=' + size;
    return clean;
  }

  /** 유튜브 주소면 영상 id. watch?v=, youtu.be/, shorts/, embed/ 네 꼴 */
  function youtubeId(url: unknown): string {
    const u = text(url).trim();
    const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(u);
    return m ? m[1] : '';
  }

  function mediaOf(it: Item): Media | null {
    return it.media && typeof it.media === 'object' ? it.media : null;
  }

  function xStatus(url: unknown): { handle: string; id: string } | null {
    const match = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{1,20})(?:[/?#]|$)/i.exec(text(url));
    return match ? { handle: match[1], id: match[2] } : null;
  }

  function needsXPreview(it: Item): boolean {
    return !!xStatus(it.url) && (it.media?.kind !== 'tweet' || !!it.media.deleted);
  }

  function xPreview(value: unknown, id: string): DashEvent['preview'] {
    const raw = value as (Media & { id?: string }) | null | undefined;
    if (!raw || raw.id !== id) return;
    const cdn = (url: unknown, origin: string): string => {
      try {
        const parsed = new URL(text(url));
        return parsed.origin === origin && !parsed.username && !parsed.password ? parsed.href : '';
      } catch { return ''; }
    };
    const photos = (Array.isArray(raw.photos) ? raw.photos : []).slice(0, 4).flatMap(photo => {
      const url = cdn(photo?.url, 'https://pbs.twimg.com');
      return url ? [{ url }] : [];
    });
    const poster = cdn(raw.video?.poster, 'https://pbs.twimg.com');
    const src = cdn(raw.video?.src, 'https://video.twimg.com');
    const video = poster || src ? { poster, src } : null;
    const body = text(raw.text).replace(/https:\/\/t\.co\/\S+/g, '').trim().slice(0, 30000);
    if (!body && !photos.length && !video) return;
    return { id, kind: 'tweet', text: body, photos, video, sensitive: !!raw.sensitive,
      who: raw.who ? { name: text(raw.who.name).slice(0, 100), handle: text(raw.who.handle).slice(0, 15) } : null };
  }

  function mediaItems(it: Item): MediaItem[] {
    const media = mediaOf(it);
    if (!media || media.deleted) return [];
    const title = text(it.label) || text(media.title) || text(media.text) || text(it.id);
    const photos = media.photos || (media.image ? [{ url: media.image }] : []);
    const images: MediaItem[] = photos.flatMap((photo, index) => {
      /* 직접 쓰는 카드의 그림은 받아서 만든 data 주소 */
      const src = media.kind === 'memo' ? text(photo.url) : safeLinkUrl(picUrl(text(photo.url), 'orig'));
      return src ? [{ id: text(it.id) + '::image:' + index, kind: 'image', src, title }] : [];
    });
    const video = safeLinkUrl(media.video?.src);
    if (video) images.push({ id: text(it.id) + '::video', kind: 'video', src: video, title, poster: safeLinkUrl(media.video?.poster) || undefined });
    return images;
  }

  /**
   * 원문 첫 줄. 사용자 2026-09-19: AI 해석보다 원문 그대로가 먼저.
   * 카톡은 라벨이 곧 내가 쓴 말이라 라벨. 트윗은 본문 첫 줄, 페이지는 라벨 (Edge 는 페이지 제목).
   * 트윗 본문이 없는 그림 트윗은 라벨 (없으면 기존 대체 문자열)
   */
  function headOf(it: Item, note?: string): string {
    const m = mediaOf(it);
    if (m && m.kind === 'tweet' && text(m.text).trim() && text(it.src) === 'x') {
      return text(m.text).trim().split('\n')[0];
    }
    return displayLabel(it, note);
  }

  function displayLabel(it: Item, note?: string): string {
    const label = text(it.label).trim();
    if (label) return label;
    const memo = (typeof note === 'string' ? note : text(it.note)).trim();
    if (memo) return memo.length > NOTE_HEAD ? memo.slice(0, NOTE_HEAD) + '...' : memo;
    const bits: string[] = [text(it.subhead).trim() || t('mydash.bm.noTitle', undefined, '제목 없음')];
    const author = text(it.author).trim();
    if (author) bits.push(author);
    const host = hostOf(it.url);
    if (host) bits.push(host);
    return bits.join(', ');
  }

  function bakedAgo(iso: unknown): string {
    const at = Date.parse(text(iso));
    if (!isFinite(at)) return '';
    const d = Math.floor((Date.now() - at) / 86400000);
    if (d <= 0) return t('mydash.bm.baked.today', undefined, '오늘 구움');
    if (d === 1) return t('mydash.bm.baked.yesterday', undefined, '어제 구움');
    return t('mydash.bm.baked.days', { n: d }, '{n}일 전에 구움');
  }

  /* ── 이벤트 ────────────────────────────────────────
     **자르는 자는 파일 이름이 아니라 달 폴더다.** 이름 앞머리의 epoch 로 자르면, 이름을 저
     꼴로 안 지은 파일이나 시계가 어긋난 기기가 낸 파일이 통째로 안 읽힌다. 게다가 nonce 가
     붙어 이름이 한 꼴이 아니다.
     이번 달과 지난 달은 무조건 전부 읽고, 그보다 오래된 달만 `foldedThrough` 로 건너뛴다.
     달이 통째로 접힌 것이 확실할 때만 건너뛰므로 (그 달의 마지막 ms 까지 접혔을 때),
     생성기가 접다 만 달은 다시 읽힌다. 받은 뒤 `at` 으로 한 번 더 잰다. */

  const EV_TYPES: EvType[] = ['tag', 'deck', 'priority', 'status', 'verdict', 'vote', 'note', 'preview'];

  function evAt(ev: DashEvent): number {
    const n = Date.parse(text(ev.at));
    return isFinite(n) ? n : 0;
  }

  /** 기기 이름 꼴. 셸의 `deviceId` 가 6자 hex 를 만든다 */
  const DEVICE_RE = /^[0-9a-f]{6}$/i;

  /**
   * 봉투가 이 화면이 아는 판이고 필수 칸이 찼나. 아니면 조용히 버림
   * (미아 은닉 아님, 로그로 셈). 생성기 `eventProblem` 과 같은 잣대.
   * `at` 은 글자만으로 부족하다. 못 읽는 날짜는 evAt 이 0 이 되어 어떤 이벤트보다도
   * 이르게 취급되어 사람이 마지막에 정한 값이 안 이기는 결과로 이어짐.
   */
  function isEvent(v: unknown): v is DashEvent {
    if (!v || typeof v !== 'object') return false;
    const e = v as Record<string, unknown>;
    if (e.v !== EVENT_V) return false;
    if (typeof e.at !== 'string' || !isFinite(Date.parse(e.at))) return false;
    if (typeof e.device !== 'string' || !DEVICE_RE.test(e.device)) return false;
    if (typeof e.target !== 'string' || !e.target) return false;
    return EV_TYPES.indexOf(e.type as EvType) >= 0;
  }

  /** 동시 실행 수를 묶어 도는 map. 한 달에 수백 건이 한 번에 나가는 것 방지 */
  async function mapLimit<A, B>(list: A[], limit: number, fn: (a: A) => Promise<B>): Promise<B[]> {
    const out: B[] = [];
    for (let i = 0; i < list.length; i += limit) {
      const part = await Promise.all(list.slice(i, i + limit).map(fn));
      for (const r of part) out.push(r);
    }
    return out;
  }

  function monthKey(ms: number): string {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  /** 이번 달과 지난 달. 이 둘은 `foldedThrough` 와 무관하게 전부 읽는다 */
  function recentMonthKeys(now: number): string[] {
    const d = new Date(now);
    return [monthKey(now), monthKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1))];
  }

  /**
   * `YYYY-MM` 폴더가 담을 수 있는 마지막 ms. 이름이 저 꼴이 아니면 무한대라
   * 어떤 `foldedThrough` 로도 안 건너뛴다 (모르는 폴더는 읽어 본다).
   */
  function monthEndMs(name: string): number {
    const m = /^(\d{4})-(\d{2})$/.exec(name);
    if (!m) return Number.POSITIVE_INFINITY;
    return Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10), 1) - 1;
  }

  /* ── 화면 ─────────────────────────────────────────── */

  type Group = { key: string; label: string; values: Array<{ key: string; label: string }> };
  /** 시트가 지금 무엇을 고치고 있나. 묶음이면 items 가 그 묶음 전부 */
  type SheetTarget = { target: string; items: Item[]; bundle: boolean };

  function srcLabel(key: string): string {
    /* 아는 갈래 셋만 옮긴 말이 있다. 새 갈래는 값 그대로 보인다. */
    return t('mydash.bm.src.' + key, undefined, key);
  }

  function sameSet(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    const s = new Set(a);
    for (const v of b) if (!s.has(v)) return false;
    return true;
  }

  /** 셸이 던지는 오류의 갈래. 셸의 `DashError.kind` 와 같은 말 */
  function errKind(e: unknown): string {
    const k = e && typeof e === 'object' ? (e as Record<string, unknown>).kind : undefined;
    return typeof k === 'string' ? k : '';
  }

  /**
   * 쓰기 권한 없음인가. 큐에 안 남기고 사람에게 설정을 고치라고 알림.
   *
   * **갈래를 먼저 본다.** 셸은 `DashError` 를 던지는데 거기 `status` 가 없고 글월도
   * 한국어라, 숫자만 재던 옛 판정은 403 을 net 실패로 보고 큐에 쌓았다. 권한이 없는 동안은
   * 몇 번을 다시 보내도 같은 자리에서 막혀 큐만 늚.
   * `auth` 도 여기로 옴. 토큰이 죽은 것이라 재전송으로 안 풀림.
   */
  function isPermError(e: unknown): boolean {
    const kind = errKind(e);
    if (kind === 'perm' || kind === 'auth') return true;
    const st = e && typeof e === 'object' ? (e as Record<string, unknown>).status : undefined;
    if (st === 403 || st === 401) return true;
    const msg = e instanceof Error ? e.message : String(e || '');
    return /\b(403|401)\b/.test(msg);
  }

  /**
   * 같은 경로가 이미 있나 (GitHub 422). 큐에 넣으면 안 된다. 재전송해도 같은 422 라
   * 큐에서 안 빠지거나, 빠져도 이벤트가 두 벌이 됨.
   */
  function isExistsError(e: unknown): boolean {
    if (errKind(e) === 'exists') return true;
    const st = e && typeof e === 'object' ? (e as Record<string, unknown>).status : undefined;
    if (st === 422) return true;
    const msg = e instanceof Error ? e.message : String(e || '');
    return /\b422\b/.test(msg);
  }

  /* video 태그는 referrerpolicy 속성을 안 받는다 (Chromium). video.twimg.com 은 referer 있으면 403 (2026-09-19 curl 실측).
     문서 단위 meta 로 끈다. 이 페이지는 로그인한 사람만 보는 대시보드라 잃는 것 없음 */
  function ensureNoReferrer(): void {
    if (document.querySelector('meta[name="referrer"]')) return;
    const m = document.createElement('meta');
    m.name = 'referrer';
    m.content = 'no-referrer';
    document.head.appendChild(m);
  }

  async function render(ctx: DashPanelCtx<DashRepoWrite>): Promise<void> {
    ensureStyle();
    ensureNoReferrer();
    /* 옮긴 말이 안 와도 그린다. 아래 모든 t 호출에 한국어 원본이 딸려 있다 */
    await loadNamespace('mydash').catch(() => undefined);
    const { root, repo, status } = ctx;
    root.innerHTML =
      '<div class="bm"><div class="tool-status">' +
      esc(t('mydash.bm.loading', undefined, '저장소에서 받는 중...')) +
      '</div></div>';
    const read = () => Promise.all([repo.readJson<Summary>(SUMMARY_PATH), repo.readJson<AxesFile>(AXES_PATH).catch((): AxesFile => ({})), loadCardItems(repo)]);
    const first = await read();
    const [rawSummary] = first;

    const major = schemaMajor(rawSummary.schema);
    if (major !== null && major !== SCHEMA_MAJOR) {
      root.innerHTML =
        '<div class="bm"><div class="tool-status error">' +
        esc(
          t(
            'mydash.bm.schemaBad',
            { schema: text(rawSummary.schema) },
            '모르는 판입니다 ({schema}). 대시보드를 다시 배포하세요'
          )
        ) +
        '</div></div>';
      return;
    }

    /* 자료. 뒤에서 새 판이 오면 같은 그릇의 내용만 갈아 끼움 (take) */
    const items: Item[] = [];
    const itemById = new Map<string, Item>();
    const bundleMembers = new Map<string, Item[]>();
    /** 묶음 열쇠. 항목에 달려 오면 그대로, `data.bundles` 로 오면 표로 뒤집어 붙임 */
    const bundleOf = new Map<string, string>();
    const axisByKey = new Map<string, Axis>();
    /** 생성기가 준 그림. 이벤트로 덮기 전 값 */
    const summaryMedia = new Map<string, Item['media']>();
    /* 문서 카드에서 이미 받은 것 (표지, 나머지 그림, 본문) */
    const coverAsked = new Set<string>(), restAsked = new Set<string>(), bodyAsked = new Set<string>();
    let foldedThrough = -1;
    type Got = Awaited<ReturnType<typeof read>>;
    function take([rawSummary, rawAxes, loaded]: Got): void {
      const foldedMs = Date.parse(text(rawSummary.foldedThrough));
      foldedThrough = isFinite(foldedMs) ? foldedMs : -1;
      const next = itemsOf(rawSummary).concat(loaded.items);
      for (const it of next) {
        /* 표지가 그대로인 카드는 받아 둔 그림을 이어 씀. 바뀌었으면 다시 받게 */
        const id = text(it.id), old = itemById.get(id), cover = (x?: Item): string => (x as (Item & { images?: string[] }) | undefined)?.images?.join() || '';
        if (it.media || !coverAsked.has(id)) continue;
        if (old && cover(old) === cover(it)) it.media = summaryMedia.get(id); else { coverAsked.delete(id); restAsked.delete(id); }
      }
      items.splice(0, items.length, ...next);
      bundleOf.clear();
      const defs = (rawSummary.data && rawSummary.data.bundles) || [];
      if (Array.isArray(defs)) {
        for (const d of defs) {
          const key = text(d && (d.key || d.id));
          const ids = d && Array.isArray(d.items) ? d.items : [];
          if (!key) continue;
          for (const id of ids) if (typeof id === 'string') bundleOf.set(id, key);
        }
      }
      itemById.clear(); bundleMembers.clear(); summaryMedia.clear(); axisByKey.clear();
      for (const it of items) {
        itemById.set(text(it.id), it);
        summaryMedia.set(text(it.id), it.media);
        const k = bundleKey(it);
        if (k) bundleMembers.set(k, [...(bundleMembers.get(k) || []), it]);
      }
      for (const a of axesOf(rawAxes)) if (a && typeof a.key === 'string') axisByKey.set(a.key, a);
      status(
        t('mydash.bm.status.scoped', { n: items.filter(it => it.src !== 'kakao-group').length,
          m: items.filter(it => it.src === 'kakao-group').length, when: bakedAgo(rawSummary.generatedAt) },
          '내 자료 {n}건, 단체방 수집 {m}건, {when}') + (loaded.failed ? ', 카드 ' + loaded.failed : '')
      );
    }

    const bundleKey = (it: Item): string => {
      const own = text(it.bundle || it.bundleKey);
      return own || bundleOf.get(text(it.id)) || '';
    };

    /* ── 축 정의 ── */
    function axisLabel(key: string): string {
      if (key === 'deck') return '덱';
      if (key === 'topic') return '태그';
      const a = axisByKey.get(key);
      return (a && text(a.label)) || key;
    }
    /** 그 축에서 고를 수 있는 값. retired 는 새로 못 고름 (이미 달린 항목에는 그대로 보임) */
    function axisPicks(key: string): Array<{ key: string; label: string }> {
      const a = axisByKey.get(key);
      const out: Array<{ key: string; label: string }> = [];
      for (const v of (a && a.values) || []) {
        if (!v || typeof v.key !== 'string' || v.retired) continue;
        out.push({ key: v.key, label: text(v.label) || v.key });
      }
      return out;
    }
    function valueLabel(axisKey: string, value: string): string {
      const a = axisByKey.get(axisKey);
      for (const v of (a && a.values) || []) {
        if (v && v.key === value) return text(v.label) || v.key;
      }
      return value;
    }
    /** 이름이 바뀐 값은 새 이름으로 (옛 이벤트는 고쳐 쓰지 않음) */
    function valueName(axisKey: string, value: string): string {
      const renamed = (axisByKey.get(axisKey)?.values || []).find((v) => v?.aliases?.includes(value));
      return renamed ? renamed.key : value;
    }
    /** `now` 상한. axes.json 의 값이 있으면 그것, 없으면 8 */
    function nowCap(): number {
      const a = axisByKey.get('priority');
      const n = a && a.cap ? a.cap.now : undefined;
      return typeof n === 'number' && n > 0 ? n : NOW_CAP_FALLBACK;
    }

    /* ── 이벤트를 덮은 상태 ──
       `latest` 는 대상별, 갈래별로 가장 늦은 이벤트 하나. 항목 상태는 여기서 계산한다.
       낙관적 갱신도 같은 지도에 이벤트를 하나 넣고 다시 계산하는 것이라 화면이 안 갈라진다. */
    const latest = new Map<string, Map<EvType, DashEvent>>();
    const states = new Map<string, ItemState>();

    function noteEvent(ev: DashEvent): void {
      let m = latest.get(ev.target);
      if (!m) {
        m = new Map<EvType, DashEvent>();
        latest.set(ev.target, m);
      }
      const cur = m.get(ev.type);
      if (!cur || evAt(ev) >= evAt(cur)) m.set(ev.type, ev);
    }

    function baseState(it: Item): ItemState {
      const domain = axisValues(it, 'domain')[0];
      return {
        intent: axisValues(it, 'intent'),
        topic: axisValues(it, 'topic'),
        deck: axisValues(it, 'deck'),
        domain: domain || null,
        priority: axisValues(it, 'priority')[0] || null,
        status: axisValues(it, 'status')[0] || 'unsorted',
        verdict: it.verdict || null,
        vote: it.vote || null,
        note: text(it.note),
        tagged: (axisValues(it, 'status')[0] || 'unsorted') !== 'unsorted',
        topicByUser: false,
      };
    }

    function applyEvent(s: ItemState, ev: DashEvent): void {
      if (ev.type === 'deck') {
        /* 덱은 분류 판정이 아님. 대기와 상태를 안 건드림 */
        if (Array.isArray(ev.deck)) s.deck = ev.deck.filter((x) => typeof x === 'string');
      } else if (ev.type === 'tag') {
        if (Array.isArray(ev.intent)) s.intent = ev.intent.filter((x) => typeof x === 'string');
        if (Array.isArray(ev.topic)) {
          s.topic = [...new Set(ev.topic.filter((x) => typeof x === 'string').map((x) => valueName('topic', x)))];
          if (s.topic.length) s.topicByUser = true;
        }
        if (ev.domain !== undefined) s.domain = typeof ev.domain === 'string' ? ev.domain : null;
        s.tagged = true;
        /* tag 가 오면 unsorted 를 tagged 로 올린다. 생성기 applyEvent 와 같은 규칙 */
        if (s.status === 'unsorted') s.status = 'tagged';
      } else if (ev.type === 'priority') {
        s.priority = typeof ev.priority === 'string' ? ev.priority : null;
      } else if (ev.type === 'status') {
        if (typeof ev.status === 'string' && ev.status) s.status = ev.status;
      } else if (ev.type === 'verdict') {
        s.verdict = ev.verdict === 'ok' || ev.verdict === 'no' ? ev.verdict : null;
      } else if (ev.type === 'vote') {
        s.vote = ev.vote === 'up' || ev.vote === 'down' ? ev.vote : null;
      } else if (ev.type === 'note') {
        s.note = typeof ev.note === 'string' ? ev.note : '';
      }
    }

    function computeState(it: Item): ItemState {
      const s = baseState(it);
      const mine = latest.get(text(it.id));
      const key = bundleKey(it);
      const theirs = key ? latest.get('bundle:' + key) : undefined;
      for (const type of EV_TYPES) {
        const a = mine ? mine.get(type) : undefined;
        const b = theirs ? theirs.get(type) : undefined;
        /* 같은 갈래에 둘 다 있으면 늦은 쪽. 시각이 같으면 개별이 이긴다 */
        const win = !a ? b : !b ? a : evAt(a) >= evAt(b) ? a : b;
        if (win && (win.seen === undefined || !it.fact || win.seen === it.label)) applyEvent(s, win);
      }
      /* 영역과 왜 담았나는 덱으로 보임. 원래 값은 그대로 두고, 덱을 한 번이라도 고치면 그 목록이 정본 */
      if (!mine?.get('deck') && !theirs?.get('deck')) {
        const extra = [...s.intent.map((v) => valueLabel('intent', v)), ...(s.domain ? [valueLabel('domain', s.domain)] : [])];
        s.deck = [...new Set([...s.deck, ...extra])];
      }
      s.deck = s.deck.filter((d) => d !== DECK_TOPIC);
      if (s.topic.includes(DECK_TOPIC)) s.deck.push(DECK_TOPIC);
      return s;
    }

    function rebuildStates(only?: Item[]): void {
      for (const it of only || items) {
        const id = text(it.id);
        const status = xStatus(it.url);
        const event = latest.get(id)?.get('preview');
        const preview = status && event && xPreview(event.preview, status.id);
        it.media = summaryMedia.get(id);
        if (preview && needsXPreview(it)) it.media = preview;
        states.set(id, computeState(it));
      }
    }

    /** 이벤트가 닿는 항목들. 낙관적 갱신에서 다시 계산할 범위 */
    function touched(target: string): Item[] {
      if (target.indexOf('bundle:') === 0) return bundleMembers.get(target.slice(7)) || [];
      const it = itemById.get(target);
      return it ? [it] : [];
    }

    function stateOf(it: Item): ItemState {
      return states.get(text(it.id)) || baseState(it);
    }

    /* ── 이벤트 받아오기 ── */
    /** 이벤트 브랜치의 것. `folded` 까지는 summary 에 이미 접혀 있어 뺌 */
    async function readEvents(folded: number): Promise<DashEvent[]> {
      const ref = repo.eventsBranch;
      /* 브랜치 트리 한 번. 빈 폴더를 contents API 로 물으면 404 가 콘솔에 찍히던 소음 제거 (2026-09-13).
         브랜치 자체가 없을 때만 빈 배열 */
      const entries = await repo.tree(ref).catch(() => []);
      type Entry = (typeof entries)[number];
      const prefix = EVENTS_DIR + '/';
      const byMonth = new Map<string, Entry[]>();
      for (const e of entries) {
        if (e.type !== 'file' || e.path.indexOf(prefix) !== 0 || !/\.json$/i.test(e.name)) continue;
        const month = e.path.slice(prefix.length).split('/')[0];
        if (!month) continue;
        const bag = byMonth.get(month);
        if (bag) bag.push(e);
        else byMonth.set(month, [e]);
      }
      const keep = recentMonthKeys(Date.now());
      const dirs = Array.from(byMonth.keys()).filter(
        (name) => keep.indexOf(name) >= 0 || folded < 0 || monthEndMs(name) > folded
      );
      /* 달 단위로 병렬. 못 읽은 파일은 빼고 나머지는 그림. 이름으로는 안 자름, 자르는 것은 위의 달 폴더뿐 */
      const perMonth = await Promise.all(dirs.map((name) => mapLimit(byMonth.get(name) || [], EVENT_READ_LIMIT, (f) =>
        repo.readJson<unknown>(f.path, { ref }).catch(() => null))));
      return perMonth.flat().filter((raw): raw is DashEvent => isEvent(raw) && !(folded >= 0 && evAt(raw) <= folded));
    }

    take(first);
    /* 직접 쓰는 카드의 이벤트는 summary 에 접히지 않아 생성기가 따로 모아 둠 (foldedThrough 와 무관) */
    for (const raw of first[2].events) if (isEvent(raw)) noteEvent(raw);
    for (const ev of await readEvents(foldedThrough)) noteEvent(ev);
    rebuildStates();

    /** 보내는 중인 이벤트. 새 자료를 끼울 때 잃지 않게 */
    const sending = new Set<DashEvent>();
    let refreshing = false;
    /**
     * 뒤에서 온 새 자료를 끼움. 화면 값이 옛것으로 되돌아가지 않게 셋을 새 자료 위에 다시 얹음
     * - 접힌 시각 뒤의 이벤트, 카드의 이벤트 (summary 에 안 접힘)
     * - 보내는 중이거나 이 기기에 남은 것 (접힌 시각보다 앞이어도 아직 안 접힌 것)
     */
    async function refresh(): Promise<void> {
      refreshing = true;
      try {
        const got = await read();
        const major = schemaMajor(got[0].schema);
        if ((major !== null && major !== SCHEMA_MAJOR) || (got[2].failed && !got[2].items.length)) return;
        const at = Date.parse(text(got[0].foldedThrough)), folded = isFinite(at) ? at : -1;
        const events = await readEvents(folded);
        /* 이미 연 문서 카드의 본문. 새 목록에는 첫머리만 있음 */
        const bodies = new Map<string, string>();
        await Promise.all([...bodyAsked].map(async (id) => {
          const card = got[2].items.find((x) => x.id === id);
          if (card?.path) bodies.set(id, documentBody(card.path, await repo.readText(card.path)));
        }).map((p) => p.catch(() => undefined)));
        if (!await whenIdle(ctx.isCurrent, model.busy)) return;
        const stay = [...latest].flatMap(([target, by]) => [...by.values()].filter((ev) => target.startsWith('card:') || folded < 0 || evAt(ev) > folded));
        const mine = [...(repo.queued?.(EVENTS_DIR + '/') || []).filter(isEvent), ...sending];
        for (const card of got[2].items) {
          const body = bodies.get(card.id);
          if (body !== undefined) { card.note = body; card.unread = false; } else bodyAsked.delete(card.id);
        }
        take(got);
        latest.clear();
        for (const ev of [...got[2].events.filter(isEvent), ...events, ...stay, ...mine]) noteEvent(ev);
        states.clear();
        rebuildStates();
        model.onItems?.();
      } catch { /* 못 받았으면 보던 자료 그대로 */ } finally { refreshing = false; }
    }

    await loadNamespace('media');

    /* ── 방 화면에 넘길 모델 ──
       화면 (bookmark-room.ts) 은 데이터와 이벤트 전송을 이 모델로만 만진다 */
    const wrap = document.createElement('div');
    root.textContent = '';
    root.appendChild(wrap);
    const mediaViewer = createMediaViewer({ parent: wrap, labels: {
      title: t('media.viewer.title'), zoom: t('media.viewer.zoom'), fit: t('media.viewer.fit'),
      close: t('media.viewer.close'), previous: t('media.viewer.previous'), next: t('media.viewer.next'), error: t('media.viewer.error'), loading: t('media.viewer.loading'), retry: t('media.viewer.retry'),
    } });
    ctx.onDispose(() => mediaViewer.dispose());
    const model: RoomModel = {
      ctx, items, onChange: null,
      stateOf, isPending: (it) => judgePending(it, stateOf(it as Item)),
      unread: (it) => !!(it as unknown as CardItem).unread && !latest.get(text(it.id))?.has('note'),
      title: (it) => titleOf(it as Item), haystack: (it) => haystackOf(it as Item), pic: (it) => picOf(it as Item), who: (it) => whoOf(it as Item),
      detail: (it) => detailOf(it as Item), tagGroups: (it) => tagGroupsOf(it as Item), nowCap,
      tagsOf: (it, axis) => {
        const s = stateOf(it as Item);
        if (axis === 'deck') return s.deck;
        if (axis === 'topic') return s.topic;
        return axisValues(it as Item, axis);
      },
      axisLabel, tagLabel: valueLabel,
      tagChoices: () => [{ axis: 'deck' as const, label: axisLabel('deck'), chips: deckNames().map((d) => ({ key: d, label: d, on: false })) }, ...(['topic'] as const).map((axis) => ({ axis, label: axisLabel(axis), chips: axisPicks(axis).map((p) => ({ ...p, on: false })) }))].filter((g) => g.chips.length),
      sendJudge: (id, events) => sendBatch(id, events.map((e) => judgeOut(id, e))),
      sendNote: (id, note) => sendBatch(id, [makeEvent('note', id, { note })]),
      sendTag: (id, tag) => sendBatch(id, tagEvents(id, tag)),
      sendMany: (jobs) => sendMany(jobs.map((j) => ({ target: j.id, outs: [
        ...(j.tag ? tagEvents(j.id, j.tag) : []),
        ...(j.events || []).map((e) => judgeOut(j.id, e)),
      ] }))),
      sendWord, retryPreview,
      openMedia: (it, trigger) => { const list = mediaItems(it as Item); if (list.length) mediaViewer.open(list, list[0].id, trigger); },
    };

    /** 카드 제목: 트윗은 본문 첫 줄, 나머지는 표시 제목 (AI 가 지은 라벨을 원문 자리에 안 놓음) */
    function titleOf(it: Item): string {
      const m = mediaOf(it);
      const first = m && m.kind === 'tweet' && !m.deleted ? text(m.text).trim().split('\n')[0] : '';
      /* 본문이 마크다운이라 제목에는 첫 줄의 기호를 뗌 */
      return first || headOf(it, stateOf(it).note.replace(/^[\s#>*-]+(\[[ x]\]\s*)?/, ''));
    }
    function haystackOf(it: Item): string {
      const m = mediaOf(it);
      const body = m ? [m.text, m.title, m.description, m.who && m.who.name].map(text).join(' ') : '';
      const s = stateOf(it);
      const tags = [...s.deck, ...s.topic.map((v) => valueLabel('topic', v)), ...s.intent.map((v) => valueLabel('intent', v)), s.domain ? valueLabel('domain', s.domain) : ''].join(' ');
      return (displayLabel(it, s.note) + ' ' + text(it.author) + ' ' + s.note + ' ' + body + ' ' + tags).toLowerCase();
    }
    /** 카드 그림: 첫 사진, 없으면 영상 포스터, 없으면 페이지 대표 그림 */
    function picOf(it: Item): CardPic | null {
      loadCover(it);
      const m = mediaOf(it);
      if (!m) return null;
      const ph = m.photos && m.photos.length ? m.photos[0] : null;
      if (ph && ph.url) return { url: picUrl(ph.url, 'small'), more: ((it as Item & { images?: string[] }).images || (m.photos as MediaPhoto[])).length - 1, w: ph.w, h: ph.h, video: false };
      if (m.video && m.video.poster) return { url: picUrl(m.video.poster, 'small'), more: 0, w: m.video.w, h: m.video.h, video: true };
      const img = m.image ? safeLinkUrl(m.image) : '';
      return img ? { url: img, more: 0, video: false } : null;
    }
    function whoOf(it: Item): string {
      if (text(it.id).startsWith('card:')) return '';
      const m = mediaOf(it);
      if (m && m.kind === 'tweet' && m.who) return [text(m.who.name), m.who.handle ? '@' + text(m.who.handle) : ''].filter(Boolean).join(' ');
      return text(it.author) || hostOf(it.url);
    }
    /* 문서 카드가 수천 장이라 표지는 그려지는 카드만 받음. 다시 그리기는 모아서 한 번 */
    let coverPaint = 0;
    function loadCover(it: Item): void {
      const paths = (it as Item & { images?: string[] }).images;
      const id = text(it.id);
      if (!paths?.length || mediaOf(it) || coverAsked.has(id)) return;
      coverAsked.add(id);
      void cardPicture(repo, paths[0]).then((url) => {
        if (!url) return void coverAsked.delete(id);
        const media = { kind: 'memo' as const, photos: [{ url }] };
        summaryMedia.set(id, media);
        /* 받는 사이 새 자료로 갈렸을 수 있음 */
        (itemById.get(id) || it).media = media;
        if (!coverPaint) coverPaint = window.setTimeout(() => { coverPaint = 0; if (ctx.isCurrent()) model.onPictures?.(); }, 150);
      });
    }
    /* 문서 카드의 본문은 열 때 원본에서. 읽기 전에는 편집기를 안 띄움 (첫머리를 본문으로 저장하지 않게) */
    function loadBody(it: Item): void {
      const card = it as unknown as CardItem;
      if (!card.unread || bodyAsked.has(card.id)) return;
      bodyAsked.add(card.id);
      void repo.readText(card.path!).then((raw) => {
        const now = (itemById.get(card.id) || it) as unknown as CardItem;
        now.note = documentBody(card.path!, raw);
        now.unread = false;
        rebuildStates([now as unknown as Item]);
        if (ctx.isCurrent()) model.onChange?.();
      }).catch(() => { bodyAsked.delete(card.id); });
    }
    /** 상세를 처음 열 때 표지 다음 그림들 */
    function loadRest(it: Item): void {
      const paths = (it as Item & { images?: string[] }).images;
      const media = mediaOf(it);
      if (!paths || paths.length < 2 || !media?.photos || restAsked.has(text(it.id))) return;
      restAsked.add(text(it.id));
      void Promise.all(paths.slice(1).map((path) => cardPicture(repo, path))).then((urls) => {
        media.photos?.push(...urls.filter(Boolean).map((url) => ({ url })));
        /* 못 받은 그림이 있으면 다음에 열 때 다시 받음 */
        if (urls.some((url) => !url)) { media.photos?.splice(1); restAsked.delete(text(it.id)); return; }
        model.onChange?.();
      });
    }
    function detailOf(it: Item): ReturnType<RoomModel['detail']> {
      const m = mediaOf(it);
      const id = text(it.id);
      const tweet = !!m && (m.kind === 'tweet' || m.kind === 'memo') && !m.deleted;
      loadBody(it);
      loadRest(it);
      const ph = tweet && m && m.photos && m.photos.length ? m.photos[0] : null;
      const poster = tweet && m && m.video && m.video.poster ? picUrl(m.video.poster, 'medium') : '';
      const page = m && m.kind === 'page' && m.image ? safeLinkUrl(m.image) : '';
      const image = ph ? picUrl(text(ph.url), 'medium') : poster || page || '';
      const videoSrc = tweet && m && m.video ? safeLinkUrl(m.video.src) || '' : '';
      const blurb = tweet && m ? text(m.text).trim() : m && m.kind === 'page' ? text(m.description).trim() : '';
      return {
        image, images: tweet && m && m.photos ? m.photos.slice(1).map((p) => picUrl(text(p.url), 'medium')).filter(Boolean) : [], video: videoSrc ? { src: videoSrc, poster } : null, playable: !!poster && !ph, viewable: mediaItems(it).length > 0, blurb, youtube: youtubeId(it.url), link: safeLinkUrl(it.url) || '',
        preview: needsXPreview(it) ? { message: retryMessage.get(id) || previewReason(m?.reason), busy: retrying.has(id) } : null,
      };
    }
    /** 지금 쓰이는 덱 이름 전부. 덱은 따로 정의하지 않고 카드에 달린 이름이 곧 덱 */
    function deckNames(docs = false): string[] {
      /* 카드 덱이 먼저. 문서만 든 덱은 문서에서만 */
      const names = new Map<string, boolean>();
      for (const it of items) {
        const card = it as unknown as CardItem;
        if (!card.doc || docs) for (const d of stateOf(it).deck) names.set(d, !!names.get(d) || !!card.fact);
      }
      return [...names].sort((a, b) => Number(b[1]) - Number(a[1]) || a[0].localeCompare(b[0])).map(([d]) => d);
    }
    /** 바뀐 갈래만 보냄. 덱만 바꿨는데 분류 이벤트가 같이 가면 자동 주제가 사람 판정이 되어 대기에서 빠짐 */
    function tagEvents(id: string, tag: { intent: string[]; topic: string[]; deck: string[]; domain: string | null }): Outgoing[] {
      const it = itemById.get(id);
      const s = it ? stateOf(it) : null;
      const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((v) => b.indexOf(v) >= 0);
      const outs: Outgoing[] = [];
      /* 덱과 태그 중 바뀐 쪽을 따름. 덱 이벤트에는 안 적음 */
      const was = !!s && s.topic.includes(DECK_TOPIC);
      const inDeck = tag.deck.includes(DECK_TOPIC), inTopic = tag.topic.includes(DECK_TOPIC);
      const want = inDeck !== was ? inDeck : inTopic;
      const topic = [...tag.topic.filter((v) => v !== DECK_TOPIC), ...(want ? [DECK_TOPIC] : [])];
      const plain = (list: string[]): string[] => list.filter((v) => v !== DECK_TOPIC);
      const deck = plain(tag.deck);
      if (!s || !same(s.intent, tag.intent) || !same(s.topic, topic) || s.domain !== tag.domain) outs.push(makeEvent('tag', id, { intent: tag.intent, topic, domain: tag.domain }));
      if (!s || !same(plain(s.deck), deck)) outs.push(makeEvent('deck', id, { deck }));
      return outs;
    }
    function judgeOut(id: string, e: JudgeEvent): Outgoing {
      const { type, ...fields } = e;
      const it = itemById.get(id);
      return makeEvent(type, id, it?.fact && (type === 'verdict' || type === 'vote') ? { ...fields, seen: text(it.label) } : fields);
    }
    function tagGroupsOf(it: Item): TagGroup[] {
      const s = stateOf(it);
      const make = (axis: 'topic', on: (v: string) => boolean): TagGroup => ({ axis, label: axisLabel(axis), chips: axisPicks(axis).map((p) => ({ key: p.key, label: p.label, on: on(p.key) })) });
      return [{ axis: 'deck', label: axisLabel('deck'), chips: deckNames((it as unknown as CardItem).doc).map((d) => ({ key: d, label: d, on: s.deck.indexOf(d) >= 0 })) }, make('topic', (v) => s.topic.indexOf(v) >= 0)];
    }
    /** 보내기가 안 끝난 갈래 중 더 나쁜 쪽 */
    function worse(a: SendResult, b: SendResult): SendResult {
      const rank: Record<SendResult, number> = { sent: 0, queued: 1, collided: 2, denied: 3 };
      return rank[b] > rank[a] ? b : a;
    }
    /* 연달아 눌러 여러 전송이 겹칠 때 되돌림: 실패한 것은 건너뛰고 그 앞 값으로 */
    const prevOf = new WeakMap<DashEvent, DashEvent | undefined>();
    const dead = new WeakSet<DashEvent>();

    /** 보내기 전에 화면 값을 먼저 바꿈 */
    function applyFirst(target: string, outs: Outgoing[]): void {
      for (const o of outs) prevOf.set(o.ev, latest.get(target)?.get(o.ev.type));
      for (const o of outs) applySent(o.ev);
    }
    function rollBack(target: string, outs: Outgoing[]): void {
      for (const o of outs) dead.add(o.ev);
      for (const o of outs) {
        const mm = latest.get(target);
        /* 뒤에 더 누른 것이 있으면 그대로 둠 */
        if (!mm || mm.get(o.ev.type) !== o.ev) continue;
        let before = prevOf.get(o.ev);
        while (before && dead.has(before)) before = prevOf.get(before);
        if (before) mm.set(o.ev.type, before); else mm.delete(o.ev.type);
      }
      rebuildStates(touched(target));
    }

    /**
     * 이벤트 묶음 하나를 한 대상에 보냄. 화면을 먼저 바꾸고 (키보드 판정이 네트워크를 안 기다림)
     * 권한 없음이나 시각 충돌로 못 보내면 원래 값으로 되돌림
     */
    async function sendBatch(target: string, outs: Outgoing[]): Promise<SendResult> {
      applyFirst(target, outs);
      let worst: SendResult = 'sent';
      for (const o of outs) sending.add(o.ev);
      try {
        for (const o of outs) {
          worst = worse(worst, await sendEvent(o));
          if (worst === 'denied') break;
        }
      } finally { for (const o of outs) sending.delete(o.ev); }
      if (worst === 'denied' || worst === 'collided') rollBack(target, outs);
      return worst;
    }

    /** 여러 대상을 커밋 하나로 (전부 들어가거나 하나도 안 들어감). 권한 말고 다른 실패는 큐에 넣음 */
    async function sendMany(jobs: Array<{ target: string; outs: Outgoing[] }>): Promise<SendResult> {
      const all = jobs.flatMap((j) => j.outs);
      if (!all.length) return 'sent';
      for (const j of jobs) applyFirst(j.target, j.outs);
      for (const o of all) sending.add(o.ev);
      try {
        await repo.putNewJsonMany(all.map((o) => ({ path: o.path, value: o.ev })), 'dash: ' + all[0].ev.type + ' ' + jobs.length + '건');
        return 'sent';
      } catch (e) {
        if (isPermError(e)) { for (const j of jobs) rollBack(j.target, j.outs); return 'denied'; }
        for (const o of all) repo.enqueueJson(o.path, o.ev, 'dash: ' + o.ev.type + ' ' + o.ev.target);
        return 'queued';
      } finally { for (const o of all) sending.delete(o.ev); }
    }

    /* ── 쓰기 ──
       파일 이름의 epoch 가 겹치면 putNewJson 이 던진다 (append 전용). 한 번 저장에 최대
       네 벌이 나가므로 시각을 세션 안에서 단조 증가로 뽑는다. */
    let lastStamp = 0;
    function nextStamp(): number {
      const now = Date.now();
      lastStamp = now > lastStamp ? now : lastStamp + 1;
      return lastStamp;
    }

    /** 보낼 이벤트 한 벌. 경로는 만들 때 정해진다 (파일 이름이 곧 시각과 기기와 탭) */
    type Outgoing = { ev: DashEvent; path: string };

    /** `<epoch-ms>-<device6>-<nonce4>.json`. nonce 는 셸이 탭마다 하나 만든다 */
    function eventPath(ms: number): string {
      return (
        EVENTS_DIR + '/' + monthKey(ms) + '/' + ms + '-' + repo.deviceId + '-' + repo.nonce + '.json'
      );
    }

    function makeEvent(type: EvType, target: string, fields: Partial<DashEvent>): Outgoing {
      const ms = nextStamp();
      const ev: DashEvent = {
        v: EVENT_V,
        at: new Date(ms).toISOString(),
        device: repo.deviceId,
        type,
        target,
      };
      if (fields.intent) ev.intent = fields.intent;
      if (fields.topic) ev.topic = fields.topic;
      if (fields.deck) ev.deck = fields.deck;
      if (fields.domain !== undefined) ev.domain = fields.domain;
      if (fields.priority !== undefined) ev.priority = fields.priority;
      if (fields.status !== undefined) ev.status = fields.status;
      if (fields.verdict !== undefined) ev.verdict = fields.verdict;
      if (fields.vote !== undefined) ev.vote = fields.vote;
      if (fields.seen !== undefined) ev.seen = fields.seen;
      if (fields.note !== undefined) ev.note = fields.note;
      if (fields.preview) ev.preview = fields.preview;
      return { ev, path: eventPath(ms) };
    }

    /** 같은 이벤트를 새 시각으로 다시. `nextStamp` 가 단조 증가라 경로가 반드시 달라진다 */
    function restamp(out: Outgoing): Outgoing {
      const ms = nextStamp();
      const ev: DashEvent = { ...out.ev, at: new Date(ms).toISOString() };
      return { ev, path: eventPath(ms) };
    }

    /** `collided` 는 새 시각으로 다시 보내도 또 이미 있는 것. 사람이 다시 눌러야 한다 */
    type SendResult = 'sent' | 'queued' | 'denied' | 'collided';

    function applySent(ev: DashEvent): void {
      noteEvent(ev);
      rebuildStates(touched(ev.target));
    }

    /**
     * 이벤트 하나 보내기. 네트워크 실패는 큐로, 권한 없음과 이미 있음은 큐에 안 남김.
     * 보냈든 큐에 넣었든 화면은 바로 갱신 (낙관적).
     *
     * 이미 있음(422)을 큐에 넣으면 안 된다. 재전송해도 같은 422 고, 셸 outbox 는 그것을
     * 보낸 것으로 치고 버린다. 그래서 이벤트가 조용히 사라진다. nonce 가 붙은 뒤로는
     * 같은 탭에서 같은 ms 가 두 번 나올 때만 나므로, 새 시각으로 **한 번만** 다시 보냄.
     */
    async function sendEvent(out: Outgoing, queueOnFailure = true): Promise<SendResult> {
      const first = await putOnce(out, queueOnFailure);
      if (first !== 'collided') return first;
      const again = await putOnce(restamp(out), queueOnFailure);
      return again;
    }

    async function putOnce(out: Outgoing, queueOnFailure: boolean): Promise<SendResult> {
      const { ev, path } = out;
      const message = 'dash: ' + ev.type + ' ' + ev.target;
      try {
        await repo.putNewJson(path, ev, message);
        applySent(ev);
        return 'sent';
      } catch (e) {
        if (isPermError(e)) return 'denied';
        if (isExistsError(e)) return 'collided';
        if (!queueOnFailure) throw e;
        repo.enqueueJson(path, ev, message);
        applySent(ev);
        return 'queued';
      }
    }

    function sendWord(r: SendResult): string {
      if (r === 'sent') return t('mydash.bm.save.ok', undefined, '저장함');
      if (r === 'queued') {
        return t('mydash.bm.save.queued', undefined, '네트워크 실패. 큐에 넣었고 다음에 다시 보냅니다');
      }
      if (r === 'collided') {
        return t('mydash.bm.save.collided', undefined, '같은 시각 충돌, 다시 저장');
      }
      return t(
        'mydash.bm.save.denied',
        undefined,
        '쓰기 권한이 없습니다. GitHub App 권한 Contents 를 Read & write 로 바꾸고 설치에서 승인하세요'
      );
    }

    const retrying = new Set<string>();
    const retryMessage = new Map<string, string>();

    function previewReason(reason?: string): string {
      if (reason === 'login') return t('mydash.bm.media.login', undefined, 'Edge에서 X에 로그인한 뒤 다시 시도하세요.');
      if (reason === 'busy') return t('mydash.bm.media.busy', undefined, '다른 글을 확인 중입니다. 잠시 뒤 다시 시도하세요.');
      if (reason === 'extension') return t('mydash.bm.media.extension', undefined, '이 기능은 KarmoDevExtension이 설치된 Edge에서 사용할 수 있습니다.');
      if (reason === 'transport' || reason === 'load incomplete') return t('mydash.bm.media.load', undefined, 'X 응답을 받지 못했습니다. 잠시 뒤 다시 시도하세요.');
      if (reason === 'rate-limit') return t('mydash.bm.media.rate', undefined, 'X 요청 한도에 도달했습니다. 나중에 다시 시도하세요.');
      if (reason === 'restricted') return t('mydash.bm.media.restricted', undefined, 'X가 접근을 제한한 글입니다. 원문에서 확인하세요.');
      if (reason === 'suspended') return t('mydash.bm.media.suspended', undefined, 'X가 작성자 계정을 정지했다고 응답했습니다.');
      if (reason === 'removed') return t('mydash.bm.media.removed', undefined, 'X가 삭제된 게시물이라고 응답했습니다.');
      if (reason === 'not-found') return t('mydash.bm.media.notFound', undefined, 'X에서 게시물을 찾을 수 없다고 응답했습니다.');
      return t('mydash.bm.media.deleted', undefined, '미리보기를 가져오지 못했습니다. X에서 원문을 열어 보세요.');
    }

    async function retryPreview(id: string): Promise<void> {
      const item = items.find(it => text(it.id) === id);
      const status = xStatus(item?.url);
      if (!item || !status || retrying.has(id)) return;
      type Reply = { preview?: unknown; error?: string; reason?: string };
      const browser = globalThis as typeof globalThis & { chrome?: { runtime?: {
        lastError?: { message?: string };
        sendMessage: (extensionId: string, request: object, callback: (reply?: Reply) => void) => void;
      } } };
      const runtime = browser.chrome?.runtime;
      if (!runtime?.sendMessage) { retryMessage.set(id, previewReason('extension')); model.onChange?.(); return; }
      retrying.add(id);
      retryMessage.set(id, t('mydash.bm.media.checking', undefined, 'X에서 미리보기를 확인 중입니다.'));
      model.onChange?.();
      try {
        const reply = await new Promise<Reply>(resolve => {
          const timer = setTimeout(() => resolve({ error: 'transport' }), 30000);
          try {
            runtime.sendMessage('lojdjbbekohhajlefkklkfoddldpheom', { type: 'dash.x.preview', ...status }, result => {
              clearTimeout(timer);
              resolve(runtime.lastError || !result ? { error: 'extension' } : result);
            });
          } catch {
            clearTimeout(timer);
            resolve({ error: 'extension' });
          }
        });
        const preview = xPreview(reply.preview, status.id);
        if (!preview) { retryMessage.set(id, previewReason(reply.reason || reply.error)); return; }
        const saved = await sendEvent(makeEvent('preview', id, { preview }), false);
        retryMessage.set(id, sendWord(saved));
        if (saved === 'sent') model.onChange?.();
      } catch {
        retryMessage.set(id, t('mydash.bm.media.saveFailed', undefined, '미리보기를 받았지만 저장하지 못했습니다. 다시 시도하세요.'));
      } finally {
        retrying.delete(id);
        if (ctx.isCurrent()) model.onChange?.();
      }
    }

    /** 보내기가 안 끝난 것. 화면이 선택을 안 비우고, 사람에게 말을 남기는 갈래 */
    function isBad(r: SendResult): boolean {
      return r === 'denied' || r === 'collided';
    }


    ctx.onFresh?.(() => {
      if (refreshing || model.busy?.()) return false;
      void refresh();
      return true;
    });
    await mountRoom(model, wrap);
  }

  /* 탭 이름은 **등록하는 순간** 셸 소관, 그 자리는 기다릴 곳 없어 되받을 글 동봉 방식.
     묶음 받기를 여기서 미리 걸어 두면 로그인 뒤 칩이 그려질 때는 대개 옮긴 말 도착. */
  void loadNamespace('mydash').catch(() => undefined);

  dashRegistry().register({
    id: 'bookmarks',
    get title(): string {
      return t('mydash.bm.title', undefined, '북마크');
    },
    access: 'write',
    paths: [SUMMARY_PATH, AXES_PATH, EVENTS_DIR],
    render,
  });
})();

export {};
