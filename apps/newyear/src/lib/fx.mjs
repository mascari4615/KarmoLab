/**
 * 자정 불꽃. 캔버스 한 장에 점만 그린다. 움직임 줄이기 설정이면 아무것도 안 함
 */
const COLORS = ['#FFCB3D', '#FF6A45', '#F3EEE0', '#FF9E7A', '#8FD3FF'];

export function createFireworks(canvas) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d');
  let sparks = [];
  let until = 0;
  let nextBurst = 0;
  let raf = 0;
  let last = 0;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvas.clientWidth * ratio);
    canvas.height = Math.floor(canvas.clientHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function burst() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const x = w * (0.1 + Math.random() * 0.8);
    const y = h * (0.12 + Math.random() * 0.4);
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const count = 46 + Math.floor(Math.random() * 30);
    const power = 140 + Math.random() * 180;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.2;
      const speed = power * (0.55 + Math.random() * 0.45);
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, fade: 0.5 + Math.random() * 0.4, color });
    }
  }

  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    if (t < until && t > nextBurst) {
      burst();
      nextBurst = t + 260 + Math.random() * 520;
    }
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    for (const s of sparks) {
      s.vy += 90 * dt;
      s.vx *= 1 - 0.9 * dt;
      s.vy *= 1 - 0.9 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= s.fade * dt;
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.2 + s.life * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    sparks = sparks.filter((s) => s.life > 0);
    if (t < until || sparks.length) raf = requestAnimationFrame(frame);
    else raf = 0;
  }

  return {
    /** seconds 동안 터뜨린다 */
    fire(seconds = 40) {
      if (reduced) return;
      resize();
      until = performance.now() + seconds * 1000;
      nextBurst = 0;
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    },
    stop() {
      until = 0;
    },
  };
}
