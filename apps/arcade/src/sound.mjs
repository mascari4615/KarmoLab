/** 소리. 파일 없이 전부 만들어 냄. 제목은 기기의 한국어 목소리가 외침 */
let ac;
let out;
let hush = false;
let hiss;
let woke = 0;
/** 손댄 김에 소리를 켬. 기기가 막아 두었으면 쌓지 않고 버림. 쌓인 소리가 한꺼번에 터지지 않게 */
const off = () => !ac || hush || document.hidden || (ac.state !== 'running' && performance.now() - woke > 1500);
export function wake() {
  woke = performance.now();
  try {
    if (!ac) {
      unlock();
      ac = new AudioContext();
      out = ac.createDynamicsCompressor();
      const g = ac.createGain();
      g.gain.value = 0.5;
      out.connect(g).connect(ac.destination);
      hiss = ac.createBuffer(1, ac.sampleRate / 2, ac.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    }
    ac.resume();
  } catch { /* 소리 없는 기기 */ }
}
/** 아이폰은 손댈 때 한 번 말해 둬야 그 뒤로 목소리가 나옴 */
function unlock() {
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  } catch { /* 목소리 없는 기기 */ }
}
export function doze(on) {
  try {
    if (on) { ac?.suspend(); speechSynthesis.cancel(); } else ac?.resume();
  } catch { /* 소리 없는 기기 */ }
}
export function mute(v) {
  hush = v;
  if (v) try { speechSynthesis.cancel(); } catch { /* 목소리 없는 기기 */ }
}
export function tone(f, to, t, v = 0.3, type = 'square', delay = 0) {
  if (off()) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const n = ac.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(f, n);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + t);
  g.gain.setValueAtTime(v, n);
  g.gain.exponentialRampToValueAtTime(0.001, n + t);
  o.connect(g).connect(out);
  o.start(n);
  o.stop(n + t);
}
export function noise(t, v = 0.3, cut = 2000, delay = 0) {
  if (off()) return;
  const s = ac.createBufferSource();
  const g = ac.createGain();
  const f = ac.createBiquadFilter();
  const n = ac.currentTime + delay;
  s.buffer = hiss;
  f.frequency.value = cut;
  g.gain.setValueAtTime(v, n);
  g.gain.exponentialRampToValueAtTime(0.001, n + t);
  s.connect(f).connect(g).connect(out);
  s.start(n);
  s.stop(n + t);
}
export const fx = {
  key: (b) => tone([392, 494, 587][b], [392, 494, 587][b] * 1.02, 0.07, 0.16),
  good: () => { tone(880, 1320, 0.09, 0.2); },
  bad: () => { tone(200, 70, 0.32, 0.4, 'sawtooth'); noise(0.18, 0.3, 900); },
  slam: (i) => { tone(150, 45, 0.28, 0.7, 'sine'); noise(0.16, 0.45, 1400 + i * 900); tone([262, 330, 523][i], [262, 330, 523][i], 0.2, 0.22); },
  go: () => { tone(523, 1046, 0.3, 0.3); },
  tick: () => tone(1200, 1200, 0.05, 0.14),
  end: () => { tone(988, 988, 0.12, 0.3); tone(988, 988, 0.4, 0.3, 'square', 0.17); },
  lose: () => [392, 370, 349, 262].forEach((f, i) => tone(f, f * 0.97, i === 3 ? 0.5 : 0.17, 0.28, 'triangle', i * 0.17)),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, i === 3 ? 0.5 : 0.13, 0.26, 'square', i * 0.11)),
};
export function shout(s, i) {
  if (hush || document.hidden) return;
  try {
    const u = new SpeechSynthesisUtterance(s);
    u.lang = 'ko-KR';
    u.rate = 1.55;
    u.pitch = [0.8, 1.1, 1.6][i];
    if (!i) speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* 목소리 없는 기기 */ }
}
/* 하는 동안 도는 짧은 가락. 뒤 판일수록 빨라짐 */
const BASS = [131, 131, 175, 196, 131, 131, 220, 196];
const LEAD = [523, 0, 659, 784, 0, 659, 587, 523, 440, 0, 523, 587, 0, 523, 440, 392];
let song = 0;
let beat = 0;
export function music(on, fast = 1) {
  clearInterval(song);
  song = 0;
  if (!on) return;
  beat = 0;
  song = setInterval(() => {
    if (beat % 2 === 0) tone(BASS[(beat >> 1) % 8], BASS[(beat >> 1) % 8], 0.12, 0.2, 'triangle');
    const l = LEAD[beat % 16];
    if (l) tone(l, l, 0.08, 0.055);
    if (beat % 4 === 2) noise(0.05, 0.1, 6000);
    beat += 1;
  }, 118 / fast);
}
