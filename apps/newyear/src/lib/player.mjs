/**
 * 장면 하나의 유튜브 플레이어. 자정에 scene.hit 이 오도록 재생 자리를 계속 맞춤
 *
 * 맞추는 법: 주기마다 "지금 있어야 할 자리" (expectedPos) 와 실제 자리를 비교해
 * 0.3초 넘게 어긋나면 그 자리로 건너뛴다. 늦게 들어와도, 광고나 버퍼링이 끼어도 같은 식으로 따라잡음
 * 실측 (2026-12-24, 데스크톱 Edge): 자정 직전까지 오차 0.08초 유지
 */
import { expectedPos } from './time.mjs';

const PRELOAD_SEC = 90; // 출발 이만큼 전에 플레이어를 만듦
const WARMUP_FROM = 60; // 출발 60~15초 전에 소리 없이 잠깐 틀어 광고와 첫 버퍼링을 미리 치름
const WARMUP_UNTIL = 15;
const DRIFT_LIMIT = 0.3;
const SEEK_GAP_MS = 1500;
const MAX_RETRIES = 3;
const RETRY_GAP_MS = 1500;
const SEEK_AHEAD = 0.1; // 건너뛴 뒤 다시 돌기까지 걸리는 시간만큼 앞을 겨눔
const READY_TIMEOUT_MS = 20000; // 영상 틀이 이 안에 안 서면 막힌 것으로 봄
const BLOCK_WAIT_MS = 3000; // 소리 있는 재생이 이만큼 안 걸리면 소리를 끄고 재생부터 함
const RELEASE_SEC = 120; // 출발이 이보다 멀어지면 (자정 1시간 뒤 다음 해로 넘어갈 때) 플레이어를 놓음
export const YT_DOWN = '유튜브를 불러오지 못했습니다. 광고 차단기나 회사 네트워크가 막았을 수 있습니다. 풀고 새로고침해 주세요';

let apiPromise = null;
/** 유튜브 IFrame API 를 한 번만 싣는다 */
export function loadYouTubeApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = () => {
      // 실패를 붙잡아 두지 않는다. 다음 시도가 다시 실음
      apiPromise = null;
      tag.remove();
      reject(new Error(YT_DOWN));
    };
    document.head.appendChild(tag);
  });
  return apiPromise;
}

export const ERROR_TEXT = {
  2: '영상 주소가 잘못됐습니다',
  5: '이 브라우저에서 재생할 수 없는 영상입니다',
  100: '영상이 지워졌거나 비공개입니다',
  101: '올린 사람이 다른 사이트 재생을 막았습니다',
  150: '올린 사람이 다른 사이트 재생을 막았습니다',
};

export class ScenePlayer {
  /**
   * @param host 플레이어가 들어갈 빈 요소
   * @param scene 장면 데이터
   * @param env { now(): ms, target(): ms, nudge(): 초, audible(): boolean }
   */
  constructor(host, scene, env) {
    this.host = host;
    this.scene = scene;
    this.env = env;
    this.player = null;
    this.ready = false;
    this.creating = false;
    this.warmed = false;
    this.warming = false;
    this.lastSeek = 0;
    this.blockedSince = 0;
    this.forcedMute = false;
    this.error = null;
    /** 다른 장면을 골라도 같은 오류 (유튜브 자체가 막힘) */
    this.fatal = false;
    this.createdAt = 0;
    this.retries = 0;
    this.retryAt = 0;
    this.drift = null;
    /** far, waiting, playing, buffering, ended, error */
    this.phase = 'far';
  }

  from() {
    return this.scene.from || 0;
  }

  pos() {
    return expectedPos(this.env.target(), this.env.now(), this.scene, this.env.nudge());
  }

  async create() {
    if (this.player || this.creating) return;
    this.creating = true;
    try {
      const YT = await loadYouTubeApi();
      if (this.destroyed) return;
      const slot = document.createElement('div');
      this.host.replaceChildren(slot);
      const start = Math.max(this.from(), Math.floor(this.pos()));
      this.createdAt = performance.now();
      this.player = new YT.Player(slot, {
        videoId: this.scene.videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          mute: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          start,
        },
        events: {
          onReady: () => {
            this.ready = true;
            // 조작을 끈 플레이어라 Tab 이 틀 안에서 헤매지 않게 함
            try {
              this.player.getIframe().tabIndex = -1;
            } catch {
              /* 틀을 못 얻어도 재생에는 지장 없다 */
            }
          },
          onError: (e) => this.onPlayerError(e.data),
        },
      });
    } catch (err) {
      this.error = err.message;
      this.fatal = true;
      this.phase = 'error';
    } finally {
      this.creating = false;
    }
  }

  /**
   * 재생 오류. 5 (재생 중 끊김) 는 영상 탓이 아닐 때가 많아 플레이어를 새로 만들어 몇 번 더 해 봄
   * 지워짐, 비공개, 다른 사이트 재생 금지는 다시 해도 같으니 바로 알림
   */
  onPlayerError(code) {
    if (code === 5 && this.retries < MAX_RETRIES) {
      this.retries += 1;
      this.retryAt = performance.now() + RETRY_GAP_MS;
      try {
        this.player.destroy();
      } catch {
        /* 이미 떼어진 플레이어 */
      }
      this.player = null;
      this.ready = false;
      this.warming = false;
      this.warmed = true;
      this.phase = 'buffering';
      return;
    }
    this.error = ERROR_TEXT[code] || `재생 오류 (${code})`;
    this.phase = 'error';
  }

  /** 주기마다 부른다 (200ms 안팎) */
  tick() {
    if (this.error || this.destroyed) return;
    const pos = this.pos();
    const from = this.from();
    if (!this.player) {
      if (this.retryAt) {
        if (performance.now() >= this.retryAt) {
          this.retryAt = 0;
          this.create();
        }
        return;
      }
      this.phase = 'far';
      if (pos >= from - PRELOAD_SEC) this.create();
      return;
    }
    if (!this.ready) {
      if (performance.now() - this.createdAt > READY_TIMEOUT_MS) {
        this.error = YT_DOWN;
        this.fatal = true;
        this.phase = 'error';
      }
      return;
    }
    const p = this.player;
    const state = p.getPlayerState();
    const duration = p.getDuration() || 0;
    const ENDED = 0;
    const PLAYING = 1;
    const BUFFERING = 3;

    // 실제로 끝났을 때만 끝으로 본다. 계산한 자리만 보면 조금 늦게 도는 영상을 덮음
    if (pos >= from && (state === ENDED || (duration && pos >= duration + 1))) {
      this.phase = 'ended';
      this.drift = null;
      return;
    }

    if (pos < from) {
      this.phase = 'waiting';
      this.drift = null;
      const left = from - pos;
      if (left > RELEASE_SEC) {
        this.release();
        return;
      }
      // 출발 전에는 소리를 내지 않는다 (예열이 광고나 첫머리를 소리 내어 틀지 않게)
      if (!p.isMuted()) p.mute();
      if (!this.warming && state === PLAYING) p.pauseVideo();
      if (!this.warmed && left <= WARMUP_FROM && left > WARMUP_UNTIL) {
        if (!this.warming) {
          this.warming = true;
          p.mute();
          p.playVideo();
        } else if (state === PLAYING && p.getCurrentTime() > from + 0.5) {
          this.finishWarmup();
        }
      } else if (this.warming && left <= WARMUP_UNTIL) {
        this.finishWarmup();
      }
      return;
    }

    // 출발 뒤
    if (this.warming) {
      this.warming = false;
      this.warmed = true;
    }
    this.applyVolume();
    const now = performance.now();
    if (state !== PLAYING && state !== BUFFERING) {
      p.playVideo();
      if (!this.blockedSince) this.blockedSince = now;
      // 소리 있는 자동 재생이 막힌 브라우저: 소리를 끄고 재생부터 함
      if (now - this.blockedSince > BLOCK_WAIT_MS && !p.isMuted()) {
        this.forcedMute = true;
        p.mute();
        p.playVideo();
      }
      this.phase = 'buffering';
      return;
    }
    this.blockedSince = 0;
    this.phase = state === BUFFERING ? 'buffering' : 'playing';
    const drift = p.getCurrentTime() - pos;
    this.drift = drift;
    // 그 순간이 지난 뒤에는 크게 어긋났을 때만 손댄다 (여운을 끊지 않게)
    const limit = pos > this.scene.hit + 2 ? 3 : DRIFT_LIMIT;
    if (state === PLAYING && Math.abs(drift) > limit && now - this.lastSeek > SEEK_GAP_MS) {
      this.lastSeek = now;
      p.seekTo(pos + SEEK_AHEAD, true);
    }
  }

  finishWarmup() {
    this.warming = false;
    this.warmed = true;
    this.player.pauseVideo();
    this.player.seekTo(this.from(), true);
  }

  applyVolume() {
    const want = this.env.audible() && !this.forcedMute;
    const muted = this.player.isMuted();
    if (want && muted) {
      this.player.unMute();
      this.player.setVolume(100);
    } else if (!want && !muted) {
      this.player.mute();
    }
  }

  /** 사용자가 소리 버튼을 눌렀을 때. 막혔던 소리를 다시 시도하고, 출발 뒤라면 바로 반영한다 */
  retrySound() {
    this.forcedMute = false;
    this.blockedSince = 0;
    if (this.player && this.ready && this.pos() >= this.from()) this.applyVolume();
  }

  /** 플레이어를 놓고 처음 상태로. 출발이 다시 가까워지면 새로 만든다 */
  release() {
    try {
      this.player.destroy();
    } catch {
      /* 이미 떼어진 플레이어 */
    }
    this.player = null;
    this.ready = false;
    this.warmed = false;
    this.warming = false;
    this.drift = null;
    this.phase = 'far';
    this.host.replaceChildren();
  }

  destroy() {
    this.destroyed = true;
    if (this.player && this.player.destroy) {
      try {
        this.player.destroy();
      } catch {
        /* 이미 떼어진 플레이어 */
      }
    }
    this.player = null;
    this.host.replaceChildren();
  }
}
