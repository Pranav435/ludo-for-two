// A 3D die made of six CSS faces. It spins while a roll is on its way, then tumbles to rest on the value.
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// rotation (x, y) in degrees that brings each face to the front: 1 front, 6 back, 2 top, 5 bottom, 3 right, 4 left
const FACE = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createDie(el) {
  el.innerHTML = '<div class="die-shadow"></div><div class="die-lift"><div class="cube"></div></div>';
  const cube = el.querySelector('.cube'), lift = el.querySelector('.die-lift'), shadow = el.querySelector('.die-shadow');
  for (let v = 1; v <= 6; v++) {
    const f = document.createElement('div');
    f.className = 'face f' + v;
    for (let i = 0; i < 9; i++) { const c = document.createElement('i'); if (PIPS[v].includes(i)) c.className = 'pip'; f.appendChild(c); }
    cube.appendChild(f);
  }
  let rx = -20, ry = 25, rz = 0, raf = 0, token = 0;
  const draw = (y = 0) => {
    cube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;
    lift.style.transform = `translateY(${-y}px)`;
    shadow.style.transform = `scale(${1 - Math.min(y, 40) / 90})`;
    shadow.style.opacity = String(0.55 - Math.min(y, 40) / 110);
  };
  const stop = () => { cancelAnimationFrame(raf); token++; };
  const target = v => { const [a, b] = FACE[v]; return [a, b]; };

  const api = {
    // show a value with no animation
    set(v, color, stale) {
      stop();
      if (color) el.style.setProperty('--die', color);
      el.classList.toggle('stale', !!stale);
      if (v) { [rx, ry] = target(v); rz = 0; } else { rx = -20; ry = 25; rz = 0; }
      draw();
    },
    color(c, ink) { el.style.setProperty('--die', c); if (ink) el.style.setProperty('--pip', ink); },
    stale(on) { el.classList.toggle('stale', on); },
    // spin freely until land() is called (the roll is on its way to the server)
    spin(color) {
      stop(); const my = token;
      if (color) el.style.setProperty('--die', color);
      el.classList.remove('stale');
      if (reduced()) return;
      let last = performance.now(), t0 = last;
      const loop = now => {
        if (my !== token) return;
        const dt = (now - last) / 1000; last = now;
        rx += 540 * dt; ry += 700 * dt; rz += 260 * dt;
        draw(Math.abs(Math.sin((now - t0) / 140)) * 14);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    },
    // tumble to rest on v. Resolves when it has settled.
    land(v, color, ms = 720) {
      const my = ++token; cancelAnimationFrame(raf);
      if (color) el.style.setProperty('--die', color);
      el.classList.remove('stale');
      const [tx, ty] = target(v);
      if (reduced()) { rx = tx; ry = ty; rz = 0; draw(); return Promise.resolve(); }
      // finish a whole number of extra turns ahead of where it is now
      const fx = tx + 360 * (Math.ceil((rx - tx) / 360) + 1), fy = ty + 360 * (Math.ceil((ry - ty) / 360) + 2);
      const x0 = rx, y0 = ry, z0 = rz, t0 = performance.now();
      return new Promise(res => {
        const loop = now => {
          if (my !== token) return res();
          const p = Math.min(1, (now - t0) / ms), e = 1 - (1 - p) ** 3;
          rx = x0 + (fx - x0) * e; ry = y0 + (fy - y0) * e; rz = z0 * (1 - e);
          draw(Math.abs(Math.sin(p * Math.PI * 3)) * 26 * (1 - p));
          if (p < 1) raf = requestAnimationFrame(loop);
          else { rx = tx; ry = ty; rz = 0; draw(); res(); }
        };
        raf = requestAnimationFrame(loop);
      });
    },
    // a little hop to say "your turn"
    nudge() {
      if (reduced()) return;
      el.animate([{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-8px) rotate(-6deg)' }, { transform: 'translateY(0) rotate(3deg)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
    },
  };
  draw();
  return api;
}
