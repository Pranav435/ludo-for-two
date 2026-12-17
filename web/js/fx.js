// Confetti, banners and shakes. Nothing here is needed to play, and all of it stays quiet if the person asked for less motion.
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let canvas, cx, parts = [], raf = 0, dpr = 1;

function fit() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
}

export function initFx(c) {
  canvas = c; cx = c.getContext('2d'); fit();
  addEventListener('resize', fit);
}

function tick() {
  cx.clearRect(0, 0, canvas.width, canvas.height);
  parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.vy += p.g; p.vx *= 0.992; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= 1;
    cx.save();
    cx.translate(p.x * dpr, p.y * dpr); cx.rotate(p.r);
    cx.globalAlpha = Math.min(1, p.life / 25);
    cx.fillStyle = p.c;
    if (p.round) { cx.beginPath(); cx.arc(0, 0, p.s * 0.5 * dpr, 0, 6.3); cx.fill(); }
    else cx.fillRect(-p.s * 0.5 * dpr, -p.s * 0.28 * dpr, p.s * dpr, p.s * 0.56 * dpr);
    cx.restore();
  }
  if (parts.length) raf = requestAnimationFrame(tick);
  else { cancelAnimationFrame(raf); raf = 0; cx.clearRect(0, 0, canvas.width, canvas.height); }
}

// A burst from a point on the screen.
export function confetti(x, y, colors, { count = 40, power = 7, spread = Math.PI * 2, angle = -Math.PI / 2 } = {}) {
  if (reduced() || !canvas) return;
  for (let i = 0; i < count; i++) {
    const a = angle + (Math.random() - 0.5) * spread, v = power * (0.4 + Math.random() * 0.8);
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.18, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, s: 6 + Math.random() * 7, c: colors[i % colors.length], life: 70 + Math.random() * 60, round: Math.random() < 0.3 });
  }
  if (!raf) raf = requestAnimationFrame(tick);
}

// Streamers from both top corners for a win.
export function celebrate(colors) {
  if (reduced() || !canvas) return;
  let n = 0;
  const id = setInterval(() => {
    confetti(innerWidth * 0.1, innerHeight * 0.15, colors, { count: 30, power: 11, spread: 1.1, angle: -0.6 });
    confetti(innerWidth * 0.9, innerHeight * 0.15, colors, { count: 30, power: 11, spread: 1.1, angle: -Math.PI + 0.6 });
    if (++n > 6) clearInterval(id);
  }, 260);
}

export function shake(el) {
  if (reduced() || !el) return;
  el.animate([
    { transform: 'translate(0,0)' }, { transform: 'translate(-5px,2px) rotate(-.4deg)' }, { transform: 'translate(5px,-2px) rotate(.4deg)' },
    { transform: 'translate(-3px,1px)' }, { transform: 'translate(2px,0)' }, { transform: 'none' },
  ], { duration: 340, easing: 'ease-out' });
}

// Big word over the board.
export function banner(el, text, color, ink) {
  if (!el) return;
  el.textContent = text;
  el.style.setProperty('--bc', color || 'var(--accent)');
  el.style.setProperty('--bi', ink || 'var(--accent-ink)');
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
