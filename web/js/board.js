// The board: drawn once per theme as SVG, with 16 pawn sprites that hop between squares.
// board.update(g, ev, opts) moves the pawns to match a game state. If ev is the single move that led to it,
// the pawn hops square by square (with sound), rides boosts and portals, and captured pawns fly home.
// A newer update fast-forwards whatever is still playing, so the board never lags behind the game.
import { TRACK, HOME_COL, YARD, SAFE, START, trackIdx, fxAt, BOARD, legal, outcome, rule } from './rules.js';
import { theme, inkOn } from './themes.js';
import * as sfx from './audio.js';
import * as fx from './fx.js';
import { drawGlyph, star as starEl } from './glyphs.js';

const NS = 'http://www.w3.org/2000/svg';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const VB = { x: -0.25, y: -0.25, w: 15.5, h: 15.8 };

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c * amt : (255 - c) * amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// tween(ms, fn(p), alive): calls fn with 0..1 each frame. Resolves at the end, or at once if the board moved on.
function tween(ms, fn, alive = () => true) {
  return new Promise(res => {
    if (ms <= 0 || reduced()) { fn(1); return res(); }
    const t0 = performance.now();
    let done = false;
    const finish = () => { if (!done) { done = true; res(); } };
    const loop = now => {
      if (done) return;
      if (!alive()) return finish();
      const p = Math.min(1, (now - t0) / ms);
      fn(p);
      if (p < 1) requestAnimationFrame(loop); else finish();
    };
    requestAnimationFrame(loop);
    setTimeout(finish, ms + 150); // a hidden tab pauses animation frames
  });
}

const STACK = { 2: [[-0.2, 0], [0.2, 0]], 3: [[-0.2, -0.14], [0.2, -0.14], [0, 0.2]], 4: [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] };
const STACK_SCALE = { 1: 1, 2: 0.8, 3: 0.72, 4: 0.66 };

// centre of a token's square, in board units
export function cellXY(p, pos, i, n = 4) {
  if (pos === -1) return YARD[p][i];
  if (pos <= 50) { const [r, c] = TRACK[trackIdx(p, pos)]; return [c + 0.5, r + 0.5]; }
  if (pos <= 55) { const [r, c] = HOME_COL[p](pos - 51); return [c + 0.5, r + 0.5]; }
  const k = (i - (n - 1) / 2) * 0.34;
  return [[6.78, 7.5 + k], [7.5 + k, 6.78], [8.22, 7.5 + k], [7.5 + k, 8.22]][p];
}

export function createBoard(root, { onPick, onInspect = () => {} }) {
  const svg = el('svg', { viewBox: `${VB.x} ${VB.y} ${VB.w} ${VB.h}`, 'aria-hidden': 'true', focusable: 'false', class: 'board-svg' });
  root.prepend(svg);
  let th = theme('classic'), boardId = 'classic';
  let gStatic, gHl, gMarks, gTokens, gGhost, ghost = null, T = [], cur = null, epoch = 0, busy = Promise.resolve(), me = -1, choices = [], gx = null;

  /* ---------- the static board ---------- */

  const star = starEl;

  function dirDeg(idx) {
    const [r1, c1] = TRACK[idx], [r2, c2] = TRACK[(idx + 1) % 52];
    return Math.atan2(r2 - r1, c2 - c1) * 180 / Math.PI;
  }

  const glyph = (parent, cx, cy, idx, type) => drawGlyph(parent, cx, cy, type, { boardId, angle: dirDeg(idx) });

  function drawStatic() {
    gStatic.textContent = '';
    const b = th.board, S = th.seats, rd = rng(7);
    const defs = el('defs', {}, gStatic);
    const clip = el('clipPath', { id: 'bclip' }, defs);
    el('rect', { x: 0, y: 0, width: 15, height: 15, rx: 0.9 }, clip);
    el('rect', { x: 0, y: 0.26, width: 15, height: 15, rx: 0.9, fill: b.edge }, gStatic);
    el('rect', { x: 0, y: 0, width: 15, height: 15, rx: 0.9, fill: b.base }, gStatic);
    const pat = el('g', { 'clip-path': 'url(#bclip)' }, gStatic);
    if (b.bg === 'cloth') for (let k = -15; k < 30; k += 0.7) el('line', { x1: k, y1: 0, x2: k + 15, y2: 15, stroke: b.bgColor, 'stroke-width': 0.05 }, pat);
    if (b.bg === 'grid') for (let k = 0; k <= 15; k++) { el('line', { x1: k, y1: 0, x2: k, y2: 15, stroke: b.bgColor, 'stroke-width': 0.03 }, pat); el('line', { x1: 0, y1: k, x2: 15, y2: k, stroke: b.bgColor, 'stroke-width': 0.03 }, pat); }
    if (b.bg === 'stars') for (let k = 0; k < 90; k++) el('circle', { cx: rd() * 15, cy: rd() * 15, r: 0.02 + rd() * 0.05, fill: b.bgColor, opacity: 0.25 + rd() * 0.6 }, pat);
    if (b.bg === 'sprinkles') for (let k = 0; k < 70; k++) { const x = rd() * 15, y = rd() * 15; el('rect', { x: x - 0.12, y: y - 0.035, width: 0.24, height: 0.07, rx: 0.035, fill: S[k % 4], opacity: 0.4, transform: `rotate(${rd() * 180} ${x} ${y})` }, pat); }
    if (b.bg === 'leaves') for (let k = 0; k < 22; k++) { const x = rd() * 15, y = rd() * 15; el('ellipse', { cx: x, cy: y, rx: 0.55, ry: 0.2, fill: b.bgColor, transform: `rotate(${rd() * 180} ${x} ${y})` }, pat); }
    if (b.bg === 'stripes') for (let k = 0; k < 15; k += 1.5) el('rect', { x: k, y: 0, width: 0.75, height: 15, fill: b.bgColor }, pat);
    if (b.bg === 'mist') for (let k = 0; k < 9; k++) el('circle', { cx: rd() * 15, cy: rd() * 15, r: 1 + rd() * 2, fill: b.bgColor, opacity: 0.5 }, pat);

    // yards
    [[0, 0], [9, 0], [9, 9], [0, 9]].forEach(([ox, oy], p) => {
      const yg = el('g', { class: 'yard', 'data-seat': p }, gStatic);
      el('rect', { x: ox + 0.3, y: oy + 0.3, width: 5.4, height: 5.4, rx: 0.7, fill: S[p] }, yg);
      el('rect', { x: ox + 0.9, y: oy + 0.9, width: 4.2, height: 4.2, rx: 0.6, fill: b.plate }, yg);
      YARD[p].forEach(([x, y], i) => {
        const s = el('g', { class: 'slot slot' + i, 'data-seat': p }, gStatic);
        el('circle', { cx: x, cy: y, r: 0.62, fill: b.slot }, s);
        el('circle', { cx: x, cy: y, r: 0.62, fill: 'none', stroke: S[p], 'stroke-width': 0.05, opacity: 0.55 }, s);
      });
    });

    // track squares
    const tileAt = (r, c, fill, op = 1, stroke = b.tileLine) => {
      if (b.shape === 'circle') {
        el('circle', { cx: c + 0.5, cy: r + 0.56, r: 0.45, fill: b.tileEdge }, gStatic);
        return el('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.45, fill, 'fill-opacity': op, stroke, 'stroke-width': 0.04 }, gStatic);
      }
      el('rect', { x: c + 0.05, y: r + 0.11, width: 0.9, height: 0.9, rx: b.r, fill: b.tileEdge }, gStatic);
      return el('rect', { x: c + 0.05, y: r + 0.05, width: 0.9, height: 0.9, rx: b.r, fill, 'fill-opacity': op, stroke, 'stroke-width': 0.04 }, gStatic);
    };
    TRACK.forEach(([r, c], i) => {
      const startSeat = START.indexOf(i), type = fxAt(boardId, i);
      tileAt(r, c, startSeat >= 0 ? S[startSeat] : b.tile);
      if (startSeat >= 0) { el('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.2, fill: 'none', stroke: inkOn(S[startSeat]), 'stroke-width': 0.06, opacity: 0.85, class: 'safe-mark' }, gStatic); }
      else if (type) { tileAt(r, c, th.fx[type], 1, 'rgba(255,255,255,.55)'); glyph(gStatic, c + 0.5, r + 0.5, i, type); }
      else if (SAFE.has(i)) star(c + 0.5, r + 0.52, 0.27, 0.12, gStatic, b.star).setAttribute('class', 'safe-mark');
      // a see-through tap area, so any special or safe square can say what it is
      const what = startSeat >= 0 || SAFE.has(i) ? (type ? null : 'safe') : null, hitType = type || what;
      if (hitType) {
        const h = el('rect', { x: c, y: r, width: 1, height: 1, fill: 'transparent', class: 'insp' }, gStatic);
        h.addEventListener('click', () => onInspect({ kind: type ? 'fx' : 'safe', type: hitType, idx: i }));
      }
    });

    // home columns and the middle
    S.forEach((col, p) => { for (let k = 0; k < 5; k++) { const [r, c] = HOME_COL[p](k); tileAt(r, c, col, 0.5 + k * 0.12, shade(col, -0.2)); } });
    [[[6, 6], [6, 9], [7.5, 7.5]], [[6, 6], [9, 6], [7.5, 7.5]], [[9, 6], [9, 9], [7.5, 7.5]], [[6, 9], [9, 9], [7.5, 7.5]]].forEach((pts, p) => {
      el('polygon', { points: pts.map(q => q.join(',')).join(' '), fill: S[p], stroke: b.base, 'stroke-width': 0.05, 'stroke-linejoin': 'round' }, gStatic);
    });
    el('circle', { cx: 7.5, cy: 7.5, r: 0.28, fill: b.base, stroke: b.tileLine, 'stroke-width': 0.04 }, gStatic);
  }

  /* ---------- pawns ---------- */

  function shapeEl(seat, color, r, dy, parent) {
    if (seat === 0) return el('circle', { cx: 0, cy: dy, r, fill: color }, parent);
    if (seat === 1) return el('rect', { x: -r * 0.78, y: dy - r * 0.78, width: r * 1.56, height: r * 1.56, rx: r * 0.28, fill: color, transform: `rotate(45 0 ${dy})` }, parent);
    if (seat === 2) return el('rect', { x: -r * 0.86, y: dy - r * 0.86, width: r * 1.72, height: r * 1.72, rx: r * 0.3, fill: color }, parent);
    return el('path', { d: `M0 ${dy - r * 0.95} L${r * 0.92} ${dy + r * 0.7} L${-r * 0.92} ${dy + r * 0.7}Z`, fill: color, stroke: color, 'stroke-width': r * 0.5, 'stroke-linejoin': 'round' }, parent);
  }

  function makeToken(p, i) {
    const col = th.seats[p], g = el('g', { class: 'tk', 'data-seat': p, 'data-i': i });
    el('ellipse', { cx: 0, cy: 0.3, rx: 0.44, ry: 0.17, fill: th.fx.stick, stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 0.035, class: 'puddle' }, g);
    const sh = el('ellipse', { cx: 0, cy: 0.3, rx: 0.34, ry: 0.12, fill: 'rgba(0,0,0,.3)', class: 'sh' }, g);
    const bd = el('g', { class: 'bd' }, g);
    if (th.finish === 'halo') el('circle', { r: 0.62, fill: col, opacity: 0.22 }, bd);
    shapeEl(p, shade(col, -0.38), 0.4, 0.1, bd);
    const top = shapeEl(p, col, 0.4, 0, bd);
    if (th.finish === 'halo') { top.setAttribute('stroke', '#fff'); top.setAttribute('stroke-width', 0.04); top.setAttribute('stroke-opacity', 0.8); }
    if (th.finish === 'gloss' || th.finish === 'gummy') el('ellipse', { cx: -0.13, cy: -0.15, rx: th.finish === 'gummy' ? 0.17 : 0.12, ry: th.finish === 'gummy' ? 0.1 : 0.07, fill: '#fff', opacity: 0.42, transform: 'rotate(-30 -.13 -.15)' }, bd);
    if (th.finish === 'gummy') el('circle', { r: 0.3, fill: 'none', stroke: '#fff', 'stroke-width': 0.05, opacity: 0.28 }, bd);
    if (th.deco === 'ring') el('ellipse', { rx: 0.64, ry: 0.17, fill: 'none', stroke: '#fff', 'stroke-width': 0.05, opacity: 0.8, transform: 'rotate(-22)' }, bd);
    const tx = el('text', { x: 0, y: 0.17, 'text-anchor': 'middle', 'font-size': 0.5, 'font-weight': 800, fill: inkOn(col), class: 'num' }, bd);
    tx.textContent = i + 1;
    const warn = el('g', { class: 'warn', transform: 'translate(.38 -.4)' }, g);
    el('circle', { r: 0.26, fill: '#ff3b30', stroke: '#fff', 'stroke-width': 0.06 }, warn);
    const wt = el('text', { y: 0.11, 'text-anchor': 'middle', 'font-size': 0.38, 'font-weight': 900, fill: '#fff' }, warn); wt.textContent = '!';
    const ring = el('circle', { r: 0.56, fill: 'none', class: 'ring' }, g);
    const hit = el('circle', { r: 0.6, fill: 'transparent', class: 'hit' }, g);
    hit.addEventListener('click', () => { if (g.classList.contains('can')) onPick(i); });
    gTokens.appendChild(g);
    return { g, bd, sh, ring, p, i, x: 0, y: 0, s: 1, shown: true };
  }

  function buildTokens() {
    gTokens.textContent = '';
    T = [0, 1, 2, 3].map(p => [0, 1, 2, 3].map(i => makeToken(p, i)));
  }

  // The ghost of the Haunted Manor: a sheet with a wavy hem that bobs about above everything else.
  function buildGhost() {
    gGhost.textContent = '';
    const g = el('g', { class: 'ghost' }, gGhost);
    g.style.display = 'none';
    const f = el('g', { class: 'float' }, g);
    el('circle', { r: 0.55, fill: '#cdbbff', opacity: 0.22 }, f);
    el('path', { d: 'M-.3 .32 L-.3 -.04 Q-.3 -.4 0 -.4 Q.3 -.4 .3 -.04 L.3 .32 L.2 .22 L.1 .32 L0 .22 L-.1 .32 L-.2 .22Z', fill: '#f4efff', stroke: '#8f7bd6', 'stroke-width': 0.035, 'stroke-linejoin': 'round' }, f);
    el('ellipse', { cx: -0.11, cy: -0.11, rx: 0.05, ry: 0.08, fill: '#1a1030' }, f);
    el('ellipse', { cx: 0.11, cy: -0.11, rx: 0.05, ry: 0.08, fill: '#1a1030' }, f);
    el('ellipse', { cx: 0, cy: 0.07, rx: 0.06, ry: 0.08, fill: '#1a1030' }, f);
    ghost = { g, x: 0, y: 0 };
  }
  function placeGhost(x, y, lift = 0) {
    ghost.x = x; ghost.y = y;
    ghost.g.style.transform = `translate(${x}px,${y - lift}px)`;
  }
  const squareXY = idx => { const [r, c] = TRACK[idx]; return [c + 0.5, r + 0.5]; };

  function place(t, x, y, lift = 0, sx = 1, sy = 1, s = t.s, rot = 0) {
    t.x = x; t.y = y;
    t.g.style.transform = `translate(${x}px,${y}px)`;
    t.bd.style.transform = `translate(0px,${-lift}px) rotate(${rot}deg) scale(${s * sx},${s * sy})`;
    t.sh.style.transform = `scale(${s * (1 - Math.min(lift, 1.5) * 0.28)})`;
  }

  // where every pawn should rest for state g
  function layout(g) {
    const items = [], groups = new Map();
    g.tokens.forEach((arr, p) => arr.forEach((pos, i) => {
      const [x, y] = cellXY(p, pos, i, g.n);
      const it = { p, i, x, y, s: pos === 56 ? 0.62 : 1 };
      items.push(it);
      if (pos >= 0 && pos < 56) { const k = x + ',' + y; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
    }));
    for (const arr of groups.values()) {
      if (arr.length < 2) continue;
      const m = Math.min(arr.length, 4);
      arr.forEach((it, k) => { const o = STACK[m][k % 4]; it.x += o[0]; it.y += o[1]; it.s = STACK_SCALE[m]; });
    }
    return items;
  }

  function sortZ(top) {
    const all = T.flat().filter(t => t.shown).sort((a, b) => a.y - b.y);
    all.forEach(t => gTokens.appendChild(t.g));
    (top || []).forEach(t => gTokens.appendChild(t.g));
  }

  function setGlide(on) { T.flat().forEach(t => t.g.classList.toggle('glide', on)); }

  function snapTo(g, glide) {
    setGlide(glide);
    svg.classList.toggle('ruthless', !!g.ruthless);
    const items = layout(g);
    T.flat().forEach(t => { t.shown = false; t.g.style.display = 'none'; }); // only the pawns this game uses come back below
    items.forEach(it => {
      const t = T[it.p][it.i];
      t.shown = it.i < g.n && g.seats[it.p].kind !== 'off';
      t.g.style.display = t.shown ? '' : 'none';
      t.g.classList.toggle('stuck', !!(g.stuck && g.stuck[it.p] && g.stuck[it.p][it.i] > 0 && it.i < g.n));
      t.s = it.s;
      place(t, it.x, it.y, 0, 1, 1, it.s);
    });
    gStatic.querySelectorAll('.slot').forEach(s => {
      const i = Number([...s.classList].find(c => /^slot\d$/.test(c)).slice(4));
      s.classList.toggle('unused', i >= g.n || g.seats[Number(s.dataset.seat)].kind === 'off');
    });
    gStatic.querySelectorAll('.yard').forEach(y => y.classList.toggle('off', g.seats[Number(y.dataset.seat)].kind === 'off'));
    sortZ();
    const showGhost = rule(g, 'ghost') && g.ghost !== null && g.ghost !== undefined && g.started;
    ghost.g.style.display = showGhost ? '' : 'none';
    if (showGhost) { const [x, y] = squareXY(g.ghost); placeGhost(x, y); }
    markChoices(g);
  }

  /* ---------- choices ---------- */

  function markChoices(g) {
    gMarks.textContent = '';
    T.flat().forEach(t => t.g.classList.remove('can'));
    choices = [];
    if (!g || me < 0 || g.turn !== me || g.phase !== 'move') return;
    choices = legal(g, me, g.roll);
    choices.forEach(m => {
      T[me][m.i].g.classList.add('can');
      const o = outcome(g, me, m), [x, y] = cellXY(me, o.landed, m.i, g.n);
      const mk = el('g', { class: 'mark', 'data-i': m.i }, gMarks);
      mk.style.transform = `translate(${x}px,${y}px)`;
      el('circle', { r: 0.33, fill: th.seats[me], 'fill-opacity': 0.25, stroke: th.seats[me], 'stroke-width': 0.07, 'stroke-dasharray': '.14 .1' }, mk);
      const tx = el('text', { y: 0.12, 'text-anchor': 'middle', 'font-size': 0.36, 'font-weight': 800, fill: th.ui.ink }, mk);
      tx.textContent = m.i + 1;
      mk.addEventListener('click', () => onPick(m.i));
    });
  }

  // Pulse every square of one kind ('boost', 'safe', ...) so a player can see where they are. null clears it.
  let hlType = null;
  function highlight(type) {
    hlType = type;
    gHl.textContent = '';
    if (!type) return;
    for (let i = 0; i < 52; i++) {
      const t = fxAt(boardId, i), here = type === 'safe' ? (SAFE.has(i) && !(cur && cur.ruthless)) : t === type;
      if (!here) continue;
      const [x, y] = squareXY(i);
      const c = el('circle', { cx: x, cy: y, r: 0.6, fill: 'none', stroke: '#fff', 'stroke-width': 0.12, class: 'hl-ring' }, gHl);
      c.style.setProperty('--d', (i % 4) * 0.08 + 's');
    }
  }

  // my tokens (0-based) that could be captured before my next turn
  function setDanger(list) {
    T.flat().forEach(t => t.g.classList.remove('danger'));
    if (me >= 0) (list || []).forEach(i => T[me][i] && T[me][i].g.classList.add('danger'));
  }

  function preview(i) {
    gMarks.querySelectorAll('.mark').forEach(m => m.classList.toggle('on', i !== null && Number(m.dataset.i) === i));
    T[me >= 0 ? me : 0].forEach(t => t.g.classList.toggle('look', i !== null && t.i === i));
  }

  /* ---------- animation ---------- */

  const toScreen = (x, y) => { const r = svg.getBoundingClientRect(); return [r.left + (x - VB.x) / VB.w * r.width, r.top + (y - VB.y) / VB.h * r.height]; };
  const panOf = x => Math.max(-1, Math.min(1, (x - 7.5) / 7));
  const near = (a, b) => Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05;

  function ring(x, y, color) {
    if (reduced()) return;
    const c = el('circle', { r: 0.4, fill: 'none', stroke: color, 'stroke-width': 0.12, class: 'burst' }, gMarks);
    c.style.transform = `translate(${x}px,${y}px)`;
    const a = c.animate([{ transform: `translate(${x}px,${y}px) scale(.3)`, opacity: 1 }, { transform: `translate(${x}px,${y}px) scale(2.6)`, opacity: 0 }], { duration: 520, easing: 'ease-out' });
    a.onfinish = () => c.remove();
  }

  async function hop(t, to, ms, h, alive, s1 = t.s) {
    const [x0, y0, s0] = [t.x, t.y, t.s];
    await tween(ms, p => {
      const a = Math.sin(p * Math.PI);
      place(t, x0 + (to[0] - x0) * p, y0 + (to[1] - y0) * p, a * h, 1 - a * 0.06, 1 + a * 0.1, s0 + (s1 - s0) * p);
    }, alive);
    t.s = s1;
  }

  async function squash(t, alive) {
    await tween(130, p => { const k = 1 - p; place(t, t.x, t.y, 0, 1 + k * 0.2, 1 - k * 0.22); }, alive);
    if (alive()) place(t, t.x, t.y, 0, 1, 1);
  }

  async function sendHome(victims, g, alive) {
    if (!victims.length || !alive()) return;
    const [x, y] = [T[victims[0].s][victims[0].j].x, T[victims[0].s][victims[0].j].y];
    ring(x, y, th.ui.accent);
    fx.shake(root);
    sfx.play('capture', { pan: panOf(x) });
    sfx.buzz([25, 40, 70]);
    const slung = victims.some(v => v.to >= 0);
    setTimeout(() => sfx.play(slung ? 'fling' : 'fly', { pan: panOf(x) }), 240);
    const jobs = victims.map(async v => {
      const t = T[v.s][v.j];
      sortZ([t]);
      const dest = v.to >= 0 ? cellXY(v.s, v.to, v.j, g.n) : YARD[v.s][v.j], [x0, y0] = [t.x, t.y];
      await tween(520, p => {
        const e = p * p * (3 - 2 * p);
        place(t, x0 + (dest[0] - x0) * e, y0 + (dest[1] - y0) * e - Math.sin(p * Math.PI) * 1.2, Math.sin(p * Math.PI) * 1.6, 1, 1, 1, p * 360 * (v.j % 2 ? 1 : -1));
      }, alive);
      if (!alive()) return;
      t.s = 1;
      place(t, dest[0], dest[1], 0, 1, 1, 1, 0);
      await squash(t, alive);
    });
    await Promise.all(jobs);
  }

  async function playMove(prev, g, ev, who, alive) {
    const p = ev.s, i = ev.i, t = T[p][i], n = g.n, mine = p === who;
    const cell = pos => cellXY(p, pos, i, n);
    setGlide(false);
    sortZ([t]);
    const victims = ev.caps || [];
    const landing = cell(ev.landed);
    if (ev.from === -1) {
      sfx.play('out', { pan: panOf(landing[0]) });
      await hop(t, landing, 340, 1.4, alive, 1);
    } else {
      const steps = ev.landed - ev.from, ms = Math.max(95, 175 - steps * 11);
      for (let q = ev.from + 1; q <= ev.landed; q++) {
        if (!alive()) return;
        const dest = cell(q);
        sfx.play('hop', { k: q - ev.from - 1, pan: panOf(dest[0]), mine, seat: p });
        if (q === 51 && ev.from < 51) setTimeout(() => sfx.play('column', { pan: panOf(dest[0]) }), ms * 0.6);
        await hop(t, dest, ms, 0.5, alive, q === 56 ? 0.62 : 1);
      }
      if (ev.landed === 56) {
        const [sx, sy] = toScreen(...cell(56));
        sfx.play('home', { pan: panOf(landing[0]) });
        fx.confetti(sx, sy, [th.seats[p], '#ffffff', th.ui.accent], { count: 50, power: 8 });
        sfx.buzz([20, 30, 20]);
        ring(...landing, th.seats[p]);
      }
    }
    if (!alive()) return;
    await squash(t, alive);
    sfx.play('settle', { pan: panOf(landing[0]) });

    // captures where it landed
    const atLanding = victims.filter(v => near(cellXY(v.s, prev.tokens[v.s][v.j], v.j, n), landing));
    await sendHome(atLanding, g, alive);

    // the square's trick
    if (ev.fx && alive()) {
      const f = ev.fx, how = f.how || f.type, dest = cell(f.to), pan = panOf(landing[0]);
      ring(...landing, th.fx[f.type]);
      if (f.type === 'dip') { sfx.play('dip', { pan }); await wiggle(t, 620, alive); if (!alive()) return; }
      if (how === 'boost') {
        sfx.play('boost', { pan });
        for (let q = f.from + 1; q <= f.to; q++) { if (!alive()) return; await hop(t, cell(q), 70, 0.25, alive); }
      } else if (how === 'slip') {
        sfx.play('slip', { pan });
        const [x0, y0] = [t.x, t.y];
        await tween(460, q => place(t, x0 + (dest[0] - x0) * q, y0 + (dest[1] - y0) * q, Math.sin(q * Math.PI * 2) * 0.25, 1 + Math.sin(q * 12) * 0.08, 1, 1, q * 540), alive);
        if (!alive()) return;
        place(t, dest[0], dest[1], 0, 1, 1, 1, 0);
      } else if (how === 'warp') {
        sfx.play('warp', { pan });
        await tween(230, q => place(t, landing[0], landing[1], 0, 1 - q, 1 - q, 1, q * 360), alive);
        if (!alive()) return;
        place(t, dest[0], dest[1], 0, 0.01, 0.01, 1, 0);
        ring(...dest, th.fx.warp);
        await tween(300, q => { const e = 1 + Math.sin(q * Math.PI) * 0.25; place(t, dest[0], dest[1], 0, q * e, q * e, 1, (1 - q) * -240); }, alive);
      } else if (how === 'swap') {
        sfx.play('swap', { pan });
        if (f.with) {
          const tp = T[f.with.s][f.with.j], [px, py] = [tp.x, tp.y], [mx, my] = [t.x, t.y];
          sortZ([tp, t]);
          await tween(640, q => {
            const e = q * q * (3 - 2 * q), a = Math.sin(q * Math.PI);
            place(t, mx + (dest[0] - mx) * e, my + (dest[1] - my) * e, a * 1.3, 1, 1, 1, e * 360);
            place(tp, px + (mx - px) * e, py + (my - py) * e, a * 1.3, 1, 1, 1, -e * 360);
          }, alive);
          if (!alive()) return;
          place(t, dest[0], dest[1], 0, 1, 1, 1, 0);
          place(tp, mx, my, 0, 1, 1, 1, 0);
          ring(...dest, th.fx.swap); ring(mx, my, th.fx.swap);
        } else await wiggle(t, 400, alive);
      } else if (how === 'bonus') {
        sfx.play('bonus', { pan });
        const [sx, sy] = toScreen(...landing);
        fx.confetti(sx, sy, [th.fx.bonus, '#ffffff', th.ui.accent], { count: 26, power: 6 });
        await tween(420, q => place(t, landing[0], landing[1], Math.sin(q * Math.PI) * 0.9, 1, 1, 1, q * 360), alive);
        if (!alive()) return;
        place(t, landing[0], landing[1], 0, 1, 1, 1, 0);
      } else if (how === 'stick') {
        sfx.play('stick', { pan });
        t.g.classList.add('stuck');
        await tween(520, q => place(t, landing[0], landing[1], 0, 1 + Math.sin(q * 18) * 0.12 * (1 - q), 1 - Math.sin(q * 18) * 0.1 * (1 - q), 1, 0), alive);
      } else if (f.type === 'dip') { // a dud
        sfx.play('nomove');
      }
      if (!alive()) return;
      await squash(t, alive);
      sfx.play('settle', { pan: panOf(dest[0]) });
      await sendHome(victims.filter(v => !atLanding.includes(v)), g, alive);
    }
  }

  // a quick shake on the spot
  async function wiggle(t, ms, alive) {
    const [x, y] = [t.x, t.y];
    await tween(ms, q => place(t, x, y, Math.abs(Math.sin(q * 14)) * 0.25 * (1 - q), 1, 1, 1, Math.sin(q * 22) * 14 * (1 - q)), alive);
    if (alive()) place(t, x, y, 0, 1, 1, 1, 0);
  }

  const wait = (ms, alive) => tween(ms, () => {}, alive);

  // what happens when everyone has had a turn: the ghost drifts, the carousel turns
  async function playEnd(g, ev, alive) {
    const end = ev.end;
    if (end.ghost && ghost && ghost.g.style.display !== 'none') {
      const { from, to, caps } = end.ghost, steps = (to - from + 52) % 52;
      sfx.play('ghost', { pan: panOf(ghost.x) });
      for (let k = 1; k <= steps; k++) {
        if (!alive()) return;
        const [x0, y0] = [ghost.x, ghost.y], [x1, y1] = squareXY((from + k) % 52);
        await tween(125, q => placeGhost(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, Math.sin(q * Math.PI) * 0.15), alive);
      }
      if (caps.length && alive()) { ring(ghost.x, ghost.y, '#cdbbff'); await sendHome(caps, g, alive); }
    }
    if (end.carousel && alive()) {
      sfx.play('carousel');
      if (reduced()) { snapTo(g, false); return; }
      const spin = svg.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 1300, easing: 'ease-in-out' });
      await wait(650, alive);
      if (alive()) snapTo(g, false);
      await Promise.race([spin.finished.catch(() => {}), wait(900, alive)]);
    }
  }

  /* ---------- public ---------- */

  function setBoard(id) {
    boardId = id; th = theme(id);
    if (!gStatic) { gStatic = el('g', {}, svg); gHl = el('g', { class: 'hl' }, svg); gMarks = el('g', { class: 'marks' }, svg); gTokens = el('g', { class: 'tokens' }, svg); gGhost = el('g', { class: 'ghostlayer' }, svg); }
    drawStatic(); buildTokens(); buildGhost();
    if (cur) snapTo(cur, false);
  }

  setBoard('classic');

  return {
    el: svg,
    setBoard,
    get boardId() { return boardId; },
    // Bring the pawns in line with state g. ev is the event that produced g, opts: {me, animate}.
    update(g, ev, opts = {}) {
      me = opts.me ?? me;
      const my = ++epoch, alive = () => my === epoch, prev = cur;
      if (g.board !== boardId) setBoard(g.board);
      if (prev && g.board === prev.board) snapTo(prev, false);
      cur = g;
      const play = opts.animate && prev && ev && (ev.k === 'move' || ev.end) && prev.rev + 1 === g.rev;
      if (!play) {
        snapTo(g, !!prev && !reduced());
        if (opts.animate && ev && ev.k === 'move') sfx.play('settle');
        busy = Promise.resolve();
        return busy;
      }
      markChoices(null);
      busy = (async () => {
        if (ev.k === 'move') await playMove(prev, g, ev, me, alive);
        else await wait(opts.delay || 0, alive);   // let the die land first
        if (alive() && ev.end) await playEnd(g, ev, alive);
        if (alive()) { snapTo(g, true); }
      })();
      return busy;
    },
    refresh(g) { me = g ? me : me; markChoices(g); },
    setMe(m) { me = m; },
    reset() { cur = null; epoch++; busy = Promise.resolve(); },
    preview, highlight, setDanger,
    get highlighted() { return hlType; },
    idle: () => busy,
    flash(x, y, color) { ring(x, y, color); },
  };
}
