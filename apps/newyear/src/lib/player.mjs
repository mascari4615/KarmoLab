/**
 * 장면 하나의 유튜브 플레이어. 자정에 scene.hit 이 오도록 재생 자리를 계속 맞춤
 *
 * 맞추는 법: 주기마다 "지금 있어야 할 자리" (expectedPos) 와 실제 자리를 비교해
 * 조금 어긋나면 재생 속도로 따라잡고, 많이 어긋나면 그 자리로 건너뜀. 늦게 들어와도, 광고나 버퍼링이 끼어도 같은 식
 * 건너뛰기는 되도록 피함: 다시 불러오느라 더 밀리고 유튜브가 제목과 단추를 다시 띄움
 * 실측 (2026-12-24, 데스크톱 Edge): 자정 직전까지 오차 0.08초 유지
 */
import { expectedPos } from './time.mjs';

/**
 * 재생기를 여는 주소. 앞이 먼저고 오류가 나면 번갈아 바꿈
 * 실제 주소를 로그인한 크롬으로 열면 www.youtube.com 은 14개 중 9개가 틀고 2초 뒤 매번 끊김
 * (오류 150, videoData.errorCode 'heartbeat.stop'). 유튜브 쿠키를 안 쓰는 nocookie 는 안 끊김 (실측 2026-12-31)
 * localhost 에서는 둘 다 안 끊기니 이 문제는 실제 주소에서만 확인됨
 */
export const PLAYER_HOSTS = ['https://www.youtube-nocookie.com', 'https://www.youtube.com'];

const OPEN_SEC = 2; // 출발한 뒤에 열면 여는 데 걸리는 만큼 앞에서 시작. 자정 직전에 들어와도 늦지 않게
const PRELOAD_SEC = 90; // 출발 이만큼 전에 플레이어를 만듦
const WARMUP_FROM = 60; // 출발 60~15초 전에 소리 없이 잠깐 틀어 광고와 첫 버퍼링을 미리 치름
const WARMUP_UNTIL = 15;
const WARMUP_SEC = 4; // 이만큼 돌아 봐야 예열이 끝남. 유튜브가 2~3초 틀다 끊는 일이 자정 전에 드러나게
const DRIFT_LIMIT = 0.3;
const SEEK_GAP_MS = 2500;
const GLIDE_LIMIT = 1.5; // 이 안이면 속도로 따라잡음
const GLIDE_START = 0.12;
const GLIDE_STOP = 0.04;
const GLIDE_RATE = 0.25;
const HUSH_SEC = 6; // 그 순간 앞 이만큼은 크게 어긋났을 때만 건너뜀. 다시 불러오다 순간을 놓치지 않게
const HUSH_LIMIT = 3;
const REOPEN_MS = 5000;
const MAX_RETRIES = 3;
const RETRY_GAP_MS = 1500;
const SEEK_AHEAD = 0.1; // 건너뛴 뒤 다시 돌기까지 걸리는 시간만큼 앞을 겨눔. 모자랐으면 그만큼 늘림
const SEEK_AHEAD_MAX = 4;
const READY_TIMEOUT_MS = 20000; // 영상 틀이 이 안에 안 서면 막힌 것으로 봄
const HUSH_AGAIN_MS = 1000;
const BLOCK_WAIT_MS = 3000; // 소리 있는 재생이 이만큼 안 걸리면 소리를 끄고 재생부터 함
const RELEASE_SEC = 120; // 출발이 이보다 멀어지면 (자정 1시간 뒤 다음 해로 넘어갈 때) 플레이어를 놓음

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
      reject(new Error('youtube'));
    };
    document.head.appendChild(tag);
  });
  return apiPromise;
}

export class ScenePlayer {
  /**
   * @param host 플레이어가 들어갈 빈 요소
   * @param scene 장면 데이터
   * @param env { now(): ms, target(): ms, volume(): 0~100, audible(): boolean }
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
    this.ahead = SEEK_AHEAD;
    this.rate = 1;
    this.blockedSince = 0;
    this.hushedAt = 0;
    this.forcedMute = false;
    /** 끝내 못 틀었으면 유튜브의 오류 번호 */
    this.error = null;
    /** 다른 장면을 골라도 같은 오류 (유튜브 자체가 막힘) */
    this.fatal = false;
    this.createdAt = 0;
    this.retries = 0;
    /** 지금 쓰는 주소 (PLAYER_HOSTS). 오류든 답이 없든 다시 열 때마다 바꿈 */
    this.hostAt = 0;
    this.retryAt = 0;
    this.drift = null;
    /** far, waiting, playing, buffering, ended, error */
    this.phase = 'far';
  }

  from() {
    return this.scene.from || 0;
  }

  pos() {
    return expectedPos(this.env.target(), this.env.now(), this.scene);
  }

  /** 지금 열면 틀기 시작할 자리. 앞당겨도 그 순간은 건너뛰지 않음 */
  openPos() {
    const pos = this.pos();
    if (pos <= this.from() + 1) return pos;
    const left = this.scene.hit - pos;
    return pos + (left > 0 ? Math.min(OPEN_SEC, Math.max(0, left - 1)) : OPEN_SEC);
  }

  async create() {
    if (this.player || this.creating) return;
    this.creating = true;
    try {
      const YT = await loadYouTubeApi();
      if (this.destroyed) return;
      const slot = document.createElement('div');
      this.host.replaceChildren(slot);
      const start = Math.floor(Math.max(this.from(), this.openPos()));
      this.createdAt = performance.now();
      this.player = new YT.Player(slot, {
        host: PLAYER_HOSTS[this.hostAt % PLAYER_HOSTS.length],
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
            if (!this.player || this.destroyed) return; // 이미 놓은 플레이어의 늦은 답
            this.ready = true;
            this.fatal = false;
            this.player.mute();
            // 조작을 끈 플레이어라 Tab 이 틀 안에서 헤매지 않게 함
            try {
              this.player.getIframe().tabIndex = -1;
            } catch {
              /* 틀을 못 얻어도 재생에는 지장 없다 */
            }
          },
          // 자막 기능은 재생 뒤 아무 때나 올라옴. 올라올 때마다 끔
          onApiChange: () => this.captionsOff(),
          onError: (e) => this.onPlayerError(e.data),
        },
      });
    } catch (err) {
      this.reopenLater();
    } finally {
      this.creating = false;
    }
  }

  /**
   * 재생 오류. 플레이어를 새로 만들어 몇 번 더 해 보고, 그래도 안 되면 알림
   * 지워짐 (100) 이나 재생 금지 (101, 150) 도 믿지 않음. 멀쩡한 영상에 유튜브가 잠깐 내기도 함
   */
  onPlayerError(code) {
    if (this.retries < MAX_RETRIES) {
      this.retries += 1;
      this.hostAt += 1;
      // 처음에는 주소만 바꿔 바로. 자정 가까이에서 빈 화면이 짧게
      this.retryAt = performance.now() + (this.retries > 1 ? RETRY_GAP_MS : 0);
      try {
        this.player.destroy();
      } catch {
        /* 이미 떼어진 플레이어 */
      }
      this.player = null;
      this.ready = false;
      this.rate = 1;
      this.warming = false;
      // 출발 전이면 예열부터 다시. 못 트는 영상인지 차례가 오기 전에 드러나게
      this.warmed = false;
      // 다시 여는 동안을 소리가 막힌 것으로 세지 않음
      this.blockedSince = 0;
      this.phase = 'buffering';
      return;
    }
    this.error = code || -1;
    this.phase = 'error';
  }

  /** 유튜브가 답이 없음. 알리되 (fatal) 포기하지 않고 간격을 두고 다시 엶 */
  reopenLater() {
    this.release();
    this.hostAt += 1;
    this.fatal = true;
    this.phase = 'error';
    this.retryAt = performance.now() + REOPEN_MS;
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
        this.reopenLater();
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
    if (pos >= from && ((state === ENDED && pos > duration - 3) || (duration && pos >= duration + 1))) {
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
        } else if (state === PLAYING && p.getCurrentTime() > from + WARMUP_SEC) {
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
    if (state !== PLAYING) return;
    const off = Math.abs(drift);
    const left = this.scene.hit - pos;
    const hush = left > -2 && left < HUSH_SEC;
    if (off <= (hush ? HUSH_LIMIT : GLIDE_LIMIT)) {
      if (off < GLIDE_STOP || (this.rate === 1 && off < GLIDE_START)) this.setRate(1);
      else this.setRate(drift < 0 ? 1 + GLIDE_RATE : 1 - GLIDE_RATE);
      return;
    }
    this.setRate(1);
    if (off > limit && now - this.lastSeek > SEEK_GAP_MS) {
      // 박자가 넘어가 되감는 것은 늦은 것이 아니므로 배우지 않음
      if (this.lastSeek && off < SEEK_AHEAD_MAX) this.ahead = Math.max(SEEK_AHEAD, Math.min(SEEK_AHEAD_MAX, this.ahead - drift));
      this.lastSeek = now;
      p.seekTo(pos + this.ahead, true);
    }
  }

  setRate(rate) {
    if (this.rate === rate) return;
    this.rate = rate;
    this.player.setPlaybackRate(rate);
  }

  finishWarmup() {
    this.warming = false;
    this.warmed = true;
    this.player.pauseVideo();
    this.player.seekTo(this.from(), true);
  }

  applyVolume() {
    const want = this.env.audible() && !this.forcedMute;
    if (want) {
      const volume = this.env.volume();
      const muted = this.player.isMuted();
      if (muted) this.player.unMute();
      if (muted || this.volume !== volume) this.player.setVolume(volume);
      this.volume = volume;
      return;
    }
    // isMuted 는 틀에서 늦게 오는 값이라 믿지 않고, 들리면 안 되는 화면에는 이따금 다시 못 박음
    const t = performance.now();
    if (this.player.isMuted() && t - this.hushedAt < HUSH_AGAIN_MS) return;
    this.hushedAt = t;
    this.player.mute();
  }

  /** 사용자가 소리 버튼을 눌렀을 때. 막혔던 소리를 다시 시도하고, 출발 뒤라면 바로 반영한다 */
  retrySound() {
    this.forcedMute = false;
    this.blockedSince = 0;
    if (this.player && this.ready && this.pos() >= this.from()) this.applyVolume();
  }

  /** 실제로 돌고 있는 자리 (초). 아직이면 null */
  playingPos() {
    return this.player && this.ready && this.player.getPlayerState() === 1 ? this.player.getCurrentTime() : null;
  }

  /** 유튜브 자막 끄기. 계정 설정에 따라 저절로 켜지기도 함. 영상에 박힌 자막은 못 끔 */
  captionsOff() {
    this.player?.setOption?.('captions', 'track', {});
    this.player?.unloadModule?.('captions');
  }

  /** 소리를 끄는 즉시. 다음 박자를 기다리지 않음 */
  hush() {
    if (this.player && this.ready) this.player.mute();
  }

  /** 플레이어를 놓고 처음 상태로. 출발이 다시 가까워지면 새로 만든다 */
  release() {
    try {
      this.player?.destroy();
    } catch {
      /* 이미 떼어진 플레이어 */
    }
    this.player = null;
    this.ready = false;
    this.warmed = false;
    this.warming = false;
    this.rate = 1;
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
