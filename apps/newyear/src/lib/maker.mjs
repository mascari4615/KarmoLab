/**
 * 내 영상 넣는 칸. 주소를 넣으면 영상이 뜨고, 틀어 놓고 단추를 눌러 그 순간을 찍음. 초를 직접 적어도 됨
 * 찍은 뒤 0.1초씩 옮기고, 3초 앞부터 다시 들어 볼 수 있음
 */
import { loadYouTubeApi, PLAYER_HOSTS } from './player.mjs';
import { videoIdOf, secondsOf } from './room.mjs';

const CHECK_SEC = 3;
const TYPING_MS = 400;

/** 초를 1:23.4 로. 한 시간이 넘으면 1:00:05.5 */
export function clockOf(sec) {
  const tenths = Math.round(sec * 10);
  const s = Math.floor(tenths / 10);
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  const tail = `${String(s % 60).padStart(2, '0')}.${tenths % 10}`;
  return h ? `${h}:${String(m).padStart(2, '0')}:${tail}` : `${m}:${tail}`;
}

/** 유튜브 주소에 적힌 시작 시각 (초). t=67, t=1m7s, start=5. 없으면 0 */
export function startOf(text) {
  let at;
  try {
    const q = new URL(text.trim()).searchParams;
    at = q.get('t') || q.get('start') || '';
  } catch {
    return 0;
  }
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(at);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

export function createMaker({ $, askVideo, wrong, txt }) {
  let player = null;
  let ready = false;
  /** 지금 떠 있는 영상 */
  let shownId = '';
  /** 적힌 순간이 어느 영상의 것인지 */
  let hitId = '';
  let typing = 0;
  let checking = 0;

  const hit = () => secondsOf($('make-hit').value);
  const setHit = (sec) => {
    $('make-hit').value = clockOf(Math.max(0, sec));
    $('make-hit').setCustomValidity('');
  };

  /** 다른 영상으로 바꾸면 앞 영상에서 찍은 순간은 버림 */
  function follow(id) {
    if (hitId && hitId !== id) $('make-hit').value = '';
    hitId = id;
  }

  function endCheck() {
    clearInterval(checking);
    checking = 0;
    $('make-check-text').textContent = txt('check');
  }

  function stop() {
    clearTimeout(typing);
    if (checking) endCheck();
    try {
      player?.destroy();
    } catch {
      /* 이미 떼어진 플레이어 */
    }
    player = null;
    ready = false;
    shownId = '';
    $('make-player').replaceChildren();
    $('make-video').hidden = true;
  }

  /** 주소의 영상을 띄움. 틀린 주소면 치움 */
  async function show() {
    const id = videoIdOf($('make-url').value);
    if (id === shownId) return;
    stop();
    if (!id) return;
    shownId = id;
    follow(id);
    const start = Math.floor(hit() ? Math.max(0, hit() - CHECK_SEC) : startOf($('make-url').value));
    const [YT, video] = await Promise.all([loadYouTubeApi().catch(() => null), askVideo(id)]);
    // 기다리는 동안 다른 주소를 넣었거나 창을 닫음
    if (shownId !== id) return;
    if (!video.ok || !YT) shownId = '';
    if (!video.ok) return wrong($('make-url'), txt('noEmbed'));
    if (!YT) return;
    const slot = document.createElement('div');
    $('make-player').replaceChildren(slot);
    $('make-video').hidden = false;
    player = new YT.Player(slot, {
      host: PLAYER_HOSTS[0],
      videoId: id,
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, rel: 0, start },
      events: { onReady: () => (ready = shownId === id) },
    });
  }

  /** 영상이 아직 없을 때 누름. 주소가 맞으면 띄움 */
  const open = () => (videoIdOf($('make-url').value) ? show() : wrong($('make-url'), txt('badLink')));

  function mark() {
    if (!ready) return open();
    if (checking) endCheck();
    setHit(player.getCurrentTime());
  }

  /** 순간 3초 앞부터 틀고 단추가 초를 셈 */
  function check() {
    if (!ready) return open();
    const at = hit();
    if (at === null) return wrong($('make-hit'), txt('badMoment'));
    endCheck();
    player.seekTo(Math.max(0, at - CHECK_SEC), true);
    player.playVideo();
    const from = performance.now();
    checking = setInterval(() => {
      const left = (hit() ?? at) - player.getCurrentTime();
      // 자리를 옮기는 동안의 옛 자리는 세지 않음
      if (left > CHECK_SEC + 1 || (left < -1 && performance.now() - from < 1500)) return;
      $('make-check-text').textContent = String(Math.max(0, Math.ceil(left)));
      if (left < -1) endCheck();
    }, 50);
  }

  const nudge = (by) => {
    const at = hit();
    if (at === null) return wrong($('make-hit'), txt('badMoment'));
    setHit(at + by);
  };

  $('make-url').addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(async () => {
      await show();
      // 영상과 순간 찍는 단추가 한눈에 들게
      if (player) $('own').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, TYPING_MS);
  });
  $('make-mark').addEventListener('click', mark);
  $('make-check').addEventListener('click', check);
  $('make-earlier').addEventListener('click', () => nudge(-0.1));
  $('make-later').addEventListener('click', () => nudge(0.1));

  return {
    stop,
    /** 주소가 적혀 있으면 영상을 띄움 */
    show,
    /** 소리가 나는 중. 무대 소리와 겹치지 않게 */
    playing: () => ready && player?.getPlayerState?.() === 1,
    /** 창을 열 때. 지금 방이 내 영상이면 그 값으로 */
    fill(scene) {
      $('make-url').value = scene ? `https://youtu.be/${scene.videoId}` : '';
      $('make-hit').value = scene ? clockOf(scene.hit) : '';
      for (const id of ['make-url', 'make-hit']) $(id).setCustomValidity('');
      stop();
      hitId = '';
    },
    /** 적은 값. 틀린 칸이 있으면 알리고 null */
    async read() {
      const id = videoIdOf($('make-url').value);
      if (!id) return wrong($('make-url'), txt('badLink')), null;
      follow(id);
      const at = hit();
      if (at === null) return wrong($('make-hit'), txt('badMoment')), null;
      const video = await askVideo(id);
      if (!video.ok) return wrong($('make-url'), txt('noEmbed')), null;
      return { id, hit: at };
    },
  };
}
