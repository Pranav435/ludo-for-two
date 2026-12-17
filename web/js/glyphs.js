// The little pictures. One drawing of every special square, so the board, the legend, the rules sheet and the
// move buttons all show the same thing, plus a small set of plain icons (safe star, capture, home, and so on)
// that carry meaning without words. Everything is drawn in a 1 by 1 box centred on 0,0 (a tile fills -.45 to .45).
import { theme, inkOn } from './themes.js';

const NS = 'http://www.w3.org/2000/svg';

export function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function starPath(cx, cy, ro, ri) {
  let d = '';
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? ri : ro; d += (k ? 'L' : 'M') + (cx + Math.cos(a) * r).toFixed(3) + ' ' + (cy + Math.sin(a) * r).toFixed(3); }
  return d + 'Z';
}
export function star(cx, cy, ro, ri, parent, fill) { return el('path', { d: starPath(cx, cy, ro, ri), fill }, parent); }

// The picture on a special square, centred on (cx, cy). `angle` is the direction of travel for arrows.
export function drawGlyph(parent, cx, cy, type, { boardId = 'classic', angle = 0 } = {}) {
  const th = theme(boardId);
  const g = el('g', { transform: `translate(${cx} ${cy})` }, parent);
  const ink = inkOn(th.fx[type]);
  const line = (d, w = 0.07, extra = {}) => el('path', { d, fill: 'none', stroke: ink, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra }, g);
  const how = type;
  const starAt = (x, y, ro, ri, fill) => el('path', { d: starPath(x, y, ro, ri), fill }, g);
  if (how === 'boost' || (how === 'slip' && !['jungle', 'haunted'].includes(boardId))) {
    const a = angle + (how === 'slip' ? 180 : 0);
    const c = el('g', { transform: `rotate(${a}) translate(-.05 0)` }, g);
    el('path', { d: 'M-.17 -.2 L.03 0 L-.17 .2 M.05 -.2 L.25 0 L.05 .2', fill: 'none', stroke: ink, 'stroke-width': 0.11, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, c);
  } else if (how === 'warp') {
    const s = el('g', { class: 'swirl' }, g);
    el('circle', { r: 0.31, fill: 'none', stroke: ink, 'stroke-width': 0.06, 'stroke-dasharray': '.28 .16' }, s);
    el('circle', { r: 0.18, fill: 'none', stroke: ink, 'stroke-width': 0.05, 'stroke-dasharray': '.16 .12' }, s);
    el('circle', { r: 0.06, fill: ink }, g);
  } else if (how === 'slip' && boardId === 'jungle') {
    el('path', { d: 'M-.3 .02 Q-.05 .42 .3 -.2 Q.06 .1 -.3 .02Z', fill: '#ffe135', stroke: '#6b4a00', 'stroke-width': 0.035, 'stroke-linejoin': 'round' }, g);
    el('circle', { cx: 0.29, cy: -0.2, r: 0.03, fill: '#6b4a00' }, g);
  } else if (how === 'slip') { // a trapdoor
    el('rect', { x: -0.3, y: -0.24, width: 0.27, height: 0.48, rx: 0.03, fill: '#2b1808' }, g);
    el('rect', { x: 0.03, y: -0.24, width: 0.27, height: 0.48, rx: 0.03, fill: '#2b1808' }, g);
    el('circle', { cx: -0.1, cy: 0, r: 0.045, fill: '#c9a24a' }, g);
    el('circle', { cx: 0.1, cy: 0, r: 0.045, fill: '#c9a24a' }, g);
  } else if (how === 'stick' && boardId === 'haunted') { // a cobweb
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; line(`M0 0 L${(Math.cos(a) * 0.3).toFixed(3)} ${(Math.sin(a) * 0.3).toFixed(3)}`, 0.04); }
    [0.11, 0.2, 0.29].forEach(r => { let d = ''; for (let k = 0; k <= 8; k++) { const a = k * Math.PI / 4, rr = r * (k % 2 ? 0.88 : 1); d += (k ? 'L' : 'M') + (Math.cos(a) * rr).toFixed(3) + ' ' + (Math.sin(a) * rr).toFixed(3); } line(d + 'Z', 0.035); });
  } else if (how === 'stick') { // a blob of syrup or glue
    el('path', { d: 'M-.24 -.1 Q-.2 -.3 0 -.28 Q.22 -.3 .25 -.08 Q.32 .08 .13 .15 Q.11 .32 0 .32 Q-.1 .32 -.1 .15 Q-.32 .1 -.24 -.1Z', fill: boardId === 'candy' ? '#e9a063' : ink }, g);
    el('ellipse', { cx: -0.08, cy: -0.12, rx: 0.07, ry: 0.04, fill: '#fff', opacity: 0.5 }, g);
  } else if (how === 'bonus' && boardId === 'candy') { // a lollipop
    el('circle', { r: 0.2, cy: -0.07, fill: '#fff' }, g);
    line('M0 -.07 m-.1 0 a.1 .1 0 1 1 .1 .1 a.05 .05 0 1 1 -.05 -.05', 0.045, { stroke: th.fx.bonus });
    line('M.1 .06 L.2 .3', 0.07, { stroke: '#fff' });
  } else if (how === 'bonus' && boardId === 'fair') { // a ticket
    el('rect', { x: -0.3, y: -0.17, width: 0.6, height: 0.34, rx: 0.05, fill: 'none', stroke: ink, 'stroke-width': 0.06 }, g);
    el('circle', { cx: -0.3, r: 0.07, fill: th.fx.bonus }, g);
    el('circle', { cx: 0.3, r: 0.07, fill: th.fx.bonus }, g);
    starAt(0, 0.01, 0.12, 0.055, ink);
  } else if (how === 'bonus') { // a coin
    el('circle', { r: 0.27, fill: 'none', stroke: ink, 'stroke-width': 0.06 }, g);
    starAt(0, 0.01, 0.15, 0.07, ink);
  } else if (how === 'swap') { // two arrows the other way round
    line('M-.27 -.1 H.2 M.09 -.21 L.22 -.1 L.09 .01', 0.08);
    line('M.27 .12 H-.2 M-.09 .01 L-.22 .12 L-.09 .23', 0.08);
  } else if (how === 'dip' && boardId === 'jungle') { // a coconut
    el('circle', { r: 0.27, fill: '#4a2c14', stroke: '#c9a26a', 'stroke-width': 0.04 }, g);
    [[-0.09, -0.05], [0.09, -0.05], [0, 0.1]].forEach(([x, y]) => el('circle', { cx: x, cy: y, r: 0.045, fill: '#c9a26a' }, g));
  } else if (how === 'dip' && boardId === 'fair') { // a prize wheel
    const s = el('g', { class: 'swirl' }, g);
    el('circle', { r: 0.28, fill: 'none', stroke: ink, 'stroke-width': 0.06 }, s);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; line(`M0 0 L${(Math.cos(a) * 0.28).toFixed(3)} ${(Math.sin(a) * 0.28).toFixed(3)}`, 0.045, {}); }
    el('circle', { r: 0.06, fill: ink }, g);
  } else { // a question mark
    const t = el('text', { x: 0, y: 0.19, 'text-anchor': 'middle', 'font-size': 0.62, 'font-weight': 800, fill: ink }, g);
    t.textContent = '?';
  }
  return g;
}

// A whole special square as a stand-alone picture: the coloured tile with its glyph, in the look of a board.
export function tileSvg(type, boardId, cls = 'tile-ic') {
  const th = theme(boardId);
  const svg = el('svg', { viewBox: '-.5 -.5 1 1', class: cls, 'aria-hidden': 'true', focusable: 'false' });
  if (th.board.shape === 'circle') {
    el('circle', { cx: 0, cy: 0.06, r: 0.45, fill: th.board.tileEdge }, svg);
    el('circle', { cx: 0, cy: 0, r: 0.45, fill: th.fx[type], stroke: 'rgba(255,255,255,.55)', 'stroke-width': 0.04 }, svg);
  } else {
    el('rect', { x: -0.45, y: -0.39, width: 0.9, height: 0.9, rx: th.board.r, fill: th.board.tileEdge }, svg);
    el('rect', { x: -0.45, y: -0.45, width: 0.9, height: 0.9, rx: th.board.r, fill: th.fx[type], stroke: 'rgba(255,255,255,.55)', 'stroke-width': 0.04 }, svg);
  }
  drawGlyph(svg, 0, 0, type, { boardId });
  return svg;
}

/* ---------- plain icons ---------- */

const ghostPath = 'M-.3 .34 L-.3 -.04 Q-.3 -.42 0 -.42 Q.3 -.42 .3 -.04 L.3 .34 L.2 .24 L.1 .34 L0 .24 L-.1 .34 L-.2 .24Z';
// each one draws into a group, using one colour so it can take the colour of the text it sits in
const ICONS = {
  safe: (g, c, o) => { el('path', { d: starPath(0, 0.03, 0.44, 0.2), fill: c }, g); },
  nosafe: (g, c, o) => { el('path', { d: starPath(0, 0.03, 0.4, 0.18), fill: c, opacity: 0.4 }, g); o('M-.4 .4 L.4 -.4', 0.09); },
  start: (g, c, o) => { el('circle', { r: 0.34, fill: 'none', stroke: c, 'stroke-width': 0.1 }, g); },
  out: (g, c, o) => { o('M-.38 .08 V.38 H.38 V.08'); o('M0 .2 V-.38 M-.2 -.18 L0 -.38 L.2 -.18', 0.1); },
  home: (g, c, o) => { o('M-.42 -.02 L0 -.4 L.42 -.02', 0.09); o('M-.3 -.1 V.4 H.3 V-.1'); o('M-.09 .4 V.12 H.09 V.4'); },
  again: (g, c, o) => { o('M.34 -.06 A.34 .34 0 1 0 .24 .24', 0.09); o('M.4 -.3 L.34 -.04 L.1 -.14', 0.09); },
  none: (g, c, o) => { el('circle', { r: 0.34, fill: 'none', stroke: c, 'stroke-width': 0.09 }, g); o('M-.24 .24 L.24 -.24', 0.09); },
  combo: (g, c, o) => {
    el('rect', { x: -0.44, y: -0.34, width: 0.5, height: 0.5, rx: 0.1, fill: 'none', stroke: c, 'stroke-width': 0.08 }, g);
    el('rect', { x: -0.06, y: -0.16, width: 0.5, height: 0.5, rx: 0.1, fill: c, stroke: c, 'stroke-width': 0.08 }, g);
    el('circle', { cx: -0.19, cy: -0.09, r: 0.05, fill: c }, g);
    el('circle', { cx: 0.19, cy: 0.09, r: 0.05, fill: 'var(--ic-cut, #000)' }, g);
  },
  fling: (g, c, o) => { o('M-.42 .3 Q-.1 -.46 .32 -.12', 0.09); o('M.4 -.34 L.34 -.1 L.12 -.2', 0.09); el('circle', { cx: -0.38, cy: 0.3, r: 0.07, fill: c }, g); },
  blocks: (g, c, o) => {
    el('rect', { x: -0.44, y: -0.28, width: 0.88, height: 0.56, rx: 0.16, fill: 'none', stroke: c, 'stroke-width': 0.08 }, g);
    el('circle', { cx: -0.16, cy: 0, r: 0.14, fill: c }, g); el('circle', { cx: 0.16, cy: 0, r: 0.14, fill: c }, g);
  },
  ghost: (g, c, o) => { el('path', { d: ghostPath, fill: c }, g); el('circle', { cx: -0.11, cy: -0.1, r: 0.06, fill: 'var(--ic-cut, #000)' }, g); el('circle', { cx: 0.11, cy: -0.1, r: 0.06, fill: 'var(--ic-cut, #000)' }, g); },
  carousel: (g, c, o) => { o('M-.34 -.08 A.36 .36 0 0 1 .28 -.2', 0.09); o('M.34 -.34 L.3 -.14 L.1 -.22', 0.09); o('M.34 .08 A.36 .36 0 0 1 -.28 .2', 0.09); o('M-.34 .34 L-.3 .14 L-.1 .22', 0.09); },
  sprint: (g, c, o) => { el('circle', { cx: -0.2, cy: 0, r: 0.2, fill: c }, g); el('circle', { cx: 0.24, cy: 0, r: 0.2, fill: c, opacity: 0.45 }, g); },
  bot: (g, c, o) => { el('rect', { x: -0.36, y: -0.2, width: 0.72, height: 0.56, rx: 0.14, fill: c }, g); o('M0 -.2 V-.38', 0.08); el('circle', { cx: -0.13, cy: 0.05, r: 0.07, fill: 'var(--ic-cut, #000)' }, g); el('circle', { cx: 0.13, cy: 0.05, r: 0.07, fill: 'var(--ic-cut, #000)' }, g); },
  person: (g, c, o) => { el('circle', { cx: 0, cy: -0.18, r: 0.2, fill: c }, g); el('path', { d: 'M-.38 .42 Q-.38 .06 0 .06 Q.38 .06 .38 .42Z', fill: c }, g); },
  seatoff: (g, c, o) => { el('circle', { r: 0.34, fill: 'none', stroke: c, 'stroke-width': 0.09 }, g); o('M-.24 .24 L.24 -.24', 0.09); },
  help: (g, c, o) => { o('M-.2 -.2 Q-.2 -.4 0 -.4 Q.22 -.4 .22 -.2 Q.22 -.04 0 .04 V.12', 0.1); el('circle', { cx: 0, cy: 0.36, r: 0.07, fill: c }, g); },
  warn: (g, c, o) => { el('path', { d: 'M0 -.42 L.44 .34 L-.44 .34Z', fill: c, stroke: c, 'stroke-width': 0.08, 'stroke-linejoin': 'round' }, g); },
  check: (g, c, o) => { o('M-.34 .02 L-.1 .26 L.36 -.26', 0.13); },
  trophy: (g, c, o) => { el('path', { d: 'M-.26 -.4 H.26 V-.1 Q.26 .16 0 .16 Q-.26 .16 -.26 -.1Z', fill: c }, g); o('M-.26 -.3 H-.42 Q-.42 -.02 -.2 -.02 M.26 -.3 H.42 Q.42 -.02 .2 -.02'); o('M0 .16 V.3 M-.2 .4 H.2', 0.09); },
  chat: (g, c, o) => { el('path', { d: 'M-.42 -.32 H.42 V.16 H-.04 L-.24 .38 V.16 H-.42Z', fill: c, stroke: c, 'stroke-width': 0.06, 'stroke-linejoin': 'round' }, g); },
  die: (g, c, o) => { el('rect', { x: -0.4, y: -0.4, width: 0.8, height: 0.8, rx: 0.16, fill: 'none', stroke: c, 'stroke-width': 0.09 }, g); [[-0.17, -0.17], [0.17, 0.17], [0, 0], [0.17, -0.17], [-0.17, 0.17]].forEach(([x, y]) => el('circle', { cx: x, cy: y, r: 0.06, fill: c }, g)); },
  list: (g, c, o) => { o('M-.4 -.22 H.4 M-.4 0 H.4 M-.4 .22 H.4', 0.09); },
  ask: (g, c, o) => { o('M-.2 -.2 Q-.2 -.4 0 -.4 Q.22 -.4 .22 -.2 Q.22 -.04 0 .04 V.12', 0.1); el('circle', { cx: 0, cy: 0.36, r: 0.07, fill: c }, g); },
  alert: (g, c, o) => { el('circle', { r: 0.44, fill: '#ff3b30' }, g); o('M0 -.22 V.05', 0.12); el('circle', { cx: 0, cy: 0.24, r: 0.07, fill: '#fff' }, g); g.querySelector('path').setAttribute('stroke', '#fff'); },
  four: (g, c, o) => { [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(([x, y]) => el('circle', { cx: x, cy: y, r: 0.16, fill: c }, g)); },
  skull: (g, c, o) => { el('path', { d: 'M-.34 .06 Q-.34 -.4 0 -.4 Q.34 -.4 .34 .06 Q.34 .18 .2 .22 V.38 H-.2 V.22 Q-.34 .18 -.34 .06Z', fill: c }, g); el('circle', { cx: -0.13, cy: -0.04, r: 0.08, fill: 'var(--ic-cut, #000)' }, g); el('circle', { cx: 0.13, cy: -0.04, r: 0.08, fill: 'var(--ic-cut, #000)' }, g); },
};
// the capture burst: a spiky star with more points
ICONS.capture = (g, c) => {
  let d = '';
  for (let k = 0; k < 16; k++) { const a = -Math.PI / 2 + k * Math.PI / 8, r = k % 2 ? 0.25 : 0.5; d += (k ? 'L' : 'M') + (Math.cos(a) * r).toFixed(3) + ' ' + (Math.sin(a) * r).toFixed(3); }
  el('path', { d: d + 'Z', fill: c, stroke: c, 'stroke-width': 0.04, 'stroke-linejoin': 'round' }, g);
};

// icon('capture') gives an <svg class="ic"> that takes the colour of its text, or `color`.
export function icon(name, { color = 'currentColor', cut, cls = 'ic' } = {}) {
  const svg = el('svg', { viewBox: '-.5 -.5 1 1', class: cls, 'aria-hidden': 'true', focusable: 'false' });
  if (cut) svg.style.setProperty('--ic-cut', cut);
  const g = el('g', {}, svg);
  const o = (d, w = 0.08) => el('path', { d, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  (ICONS[name] || ICONS.help)(g, color, o);
  return svg;
}

// the four player shapes: circle, diamond, square, triangle
export const SEAT_SHAPES = [
  '<circle cx="8" cy="8" r="6.5"/>',
  '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5" transform="rotate(45 8 8)"/>',
  '<rect x="2" y="2" width="12" height="12" rx="3"/>',
  '<path d="M8 1.5 15 13.5 1 13.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
];
export const shapeSvg = (s, cls = 'shape') => `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="currentColor">${SEAT_SHAPES[s]}</svg>`;
