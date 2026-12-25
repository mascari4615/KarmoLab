// 짧은 소리. 파일 없이 만들어 냄
let ac
let vol = 0.6
export const setVolume = v => { vol = v }
function tone(f, { at = 0, ms = 90, type = 'triangle', gain = 0.2, to } = {}) {
  if (!vol) return
  try {
    ac ??= new AudioContext()
    if (ac.state === 'suspended') ac.resume()
    const t = ac.currentTime + at
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + ms / 1000)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain * vol, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000)
    o.connect(g).connect(ac.destination)
    o.start(t)
    o.stop(t + ms / 1000 + 0.02)
  } catch { /* 소리를 못 내는 환경. 화면은 그대로 */ }
}
export const sfx = {
  tick: () => tone(1400, { ms: 28, gain: 0.09, type: 'square' }),
  pop: () => tone(620, { ms: 70, gain: 0.1, to: 880 }),
  count: () => tone(880, { ms: 110, gain: 0.14 }),
  hit: () => { tone(523, { ms: 260, gain: 0.16 }); tone(784, { at: 0.09, ms: 300, gain: 0.16 }); tone(1047, { at: 0.18, ms: 520, gain: 0.18 }) },
  end: () => { tone(660, { ms: 200, gain: 0.18 }); tone(440, { at: 0.2, ms: 460, gain: 0.18 }) },
}
