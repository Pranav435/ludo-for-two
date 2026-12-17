// How each board looks. The rules for a board (its special squares) live in rules.js; this is only paint.
// ui: colours for the page around the board. seats: the four player colours. board: the board itself.
// bg: pattern on the board. finish/deco: how the pawns are drawn. fx: colour of each special square.

export const THEMES = {
  classic: {
    ui: { table: '#081329', panel: '#10224a', panel2: '#16305f', line: '#2a4684', ink: '#f6efdf', muted: '#a9b9d9', accent: '#FFC130', accentInk: '#1b1200', display: "'Young Serif', Georgia, serif" },
    seats: ['#F0455A', '#FFC130', '#3D8BFF', '#2FCB8B'],
    board: { base: '#F3E6C9', edge: '#B9A06A', tile: '#FFF8E6', tileLine: '#D9C79A', tileEdge: '#E7D6AE', shape: 'rect', r: 0.14, plate: 'rgba(255,255,255,.6)', slot: 'rgba(40,25,0,.15)', star: '#C9AE74', bg: 'cloth', bgColor: 'rgba(120,90,30,.07)' },
    finish: 'gloss', deco: 'none',
    fx: { boost: '#2FCB8B', slip: '#F0455A', warp: '#8B5CF6', swap: '#EC4899', bonus: '#F59E0B', stick: '#8B5A2B', dip: '#14B8A6' },
  },
  neon: {
    ui: { table: '#06020f', panel: '#140a2e', panel2: '#1f1147', line: '#3d2380', ink: '#f3eaff', muted: '#b9a8e6', accent: '#00e5ff', accentInk: '#00212a', display: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
    seats: ['#ff3b7f', '#ffe600', '#00c8ff', '#39ff88'],
    board: { base: '#0d0722', edge: '#2a1466', tile: '#170c38', tileLine: '#6a3bff', tileEdge: '#0a0518', shape: 'rect', r: 0.05, plate: 'rgba(255,255,255,.05)', slot: 'rgba(255,255,255,.09)', star: '#9b6bff', bg: 'grid', bgColor: 'rgba(120,70,255,.28)' },
    finish: 'halo', deco: 'none',
    fx: { boost: '#00e5ff', slip: '#ff3b7f', warp: '#c04bff', swap: '#ff4081', bonus: '#ffb300', stick: '#7c4dff', dip: '#00e676' },
  },
  space: {
    ui: { table: '#02030a', panel: '#0b1030', panel2: '#141b49', line: '#2b3578', ink: '#eaf0ff', muted: '#9fabd9', accent: '#ffd166', accentInk: '#241a00', display: "'Young Serif', Georgia, serif" },
    seats: ['#ff6b6b', '#ffd166', '#6bb6ff', '#7be0ad'],
    board: { base: '#0a0f2e', edge: '#1c2566', tile: '#18235f', tileLine: '#4455b0', tileEdge: '#0a1033', shape: 'circle', r: 0.5, plate: 'rgba(255,255,255,.06)', slot: 'rgba(255,255,255,.1)', star: '#9fb0ff', bg: 'stars', bgColor: 'rgba(255,255,255,.7)' },
    finish: 'gloss', deco: 'ring',
    fx: { boost: '#ffd166', slip: '#ff6b6b', warp: '#b388ff', swap: '#f48fb1', bonus: '#4dd0e1', stick: '#8d6e63', dip: '#ba68c8' },
  },
  candy: {
    ui: { table: '#2a1148', panel: '#3b1a63', panel2: '#4d2585', line: '#6e3dad', ink: '#fff4fb', muted: '#e3c8f7', accent: '#ff8fc7', accentInk: '#3a0526', display: "'Young Serif', Georgia, serif" },
    seats: ['#ff4f8b', '#ffb703', '#38bdf8', '#7ddc1f'],
    board: { base: '#ffe0ef', edge: '#e39bc0', tile: '#fff7fb', tileLine: '#f3bfd8', tileEdge: '#f0b4d0', shape: 'circle', r: 0.5, plate: 'rgba(255,255,255,.7)', slot: 'rgba(190,60,120,.16)', star: '#ffadd0', bg: 'sprinkles', bgColor: '#ff4f8b' },
    finish: 'gummy', deco: 'none',
    fx: { boost: '#5eead4', slip: '#a0522d', warp: '#b388ff', swap: '#7c8cff', bonus: '#e63e8c', stick: '#a0522d', dip: '#f59e0b' },
  },
  jungle: {
    ui: { table: '#0a2316', panel: '#12361f', panel2: '#1b4b2d', line: '#2f7346', ink: '#fdf6df', muted: '#b9d6b6', accent: '#ffd23f', accentInk: '#201700', display: "'Young Serif', Georgia, serif" },
    seats: ['#e63946', '#ffbe0b', '#3a86ff', '#2ec27e'],
    board: { base: '#d8c183', edge: '#8a6a2a', tile: '#f4e8bd', tileLine: '#a98b44', tileEdge: '#c9ae6a', shape: 'rect', r: 0.2, plate: 'rgba(255,255,255,.38)', slot: 'rgba(60,40,0,.22)', star: '#a98b44', bg: 'leaves', bgColor: 'rgba(40,110,50,.22)' },
    finish: 'gloss', deco: 'none',
    fx: { boost: '#4caf50', slip: '#ffe135', warp: '#9c6ade', swap: '#e07a1f', bonus: '#26a69a', stick: '#795548', dip: '#8d5524' },
  },
  haunted: {
    ui: { table: '#0b0813', panel: '#1a1228', panel2: '#271b3a', line: '#43315f', ink: '#efe9ff', muted: '#b9acd6', accent: '#ffae42', accentInk: '#241300', display: "'Young Serif', Georgia, serif" },
    seats: ['#ff5d6c', '#ffd27a', '#7aa2ff', '#7affc6'],
    board: { base: '#2b2238', edge: '#100b19', tile: '#42355c', tileLine: '#6f5e96', tileEdge: '#241b34', shape: 'rect', r: 0.22, plate: 'rgba(255,255,255,.07)', slot: 'rgba(0,0,0,.32)', star: '#a08fd6', bg: 'mist', bgColor: 'rgba(170,140,255,.1)' },
    finish: 'halo', deco: 'none',
    fx: { boost: '#7affc6', slip: '#7a4a1e', warp: '#c792ea', swap: '#ff8a80', bonus: '#ffd54f', stick: '#b7a9e0', dip: '#80cbc4' },
  },
  fair: {
    ui: { table: '#240d1e', panel: '#3b1530', panel2: '#521d41', line: '#7d3563', ink: '#fff3e0', muted: '#ecc9c9', accent: '#ffb000', accentInk: '#2a1600', display: "'Young Serif', Georgia, serif" },
    seats: ['#ff3d5a', '#ffb000', '#2d9cff', '#2ed47a'],
    board: { base: '#fff0d4', edge: '#b3263f', tile: '#fffaf0', tileLine: '#e8c48a', tileEdge: '#eed9b0', shape: 'circle', r: 0.5, plate: 'rgba(255,255,255,.65)', slot: 'rgba(120,20,40,.16)', star: '#ff6b81', bg: 'stripes', bgColor: 'rgba(214,40,70,.10)' },
    finish: 'gloss', deco: 'none',
    fx: { boost: '#2ed47a', slip: '#ff3d5a', warp: '#7c4dff', swap: '#e91e63', bonus: '#ff7a00', stick: '#8d6e63', dip: '#6a4cff' },
  },
};

export const theme = id => THEMES[id] || THEMES.classic;

// dark or white text for a colour, whichever reads better on it
const lum = h => { const n = parseInt(h.slice(1), 16), f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export function inkOn(hex) {
  return ratio('#120c1c', hex) >= ratio('#ffffff', hex) ? '#120c1c' : '#ffffff';
}

export function applyTheme(id) {
  const t = theme(id), root = document.documentElement.style;
  for (const [k, v] of Object.entries(t.ui)) root.setProperty('--' + k, v);
  t.seats.forEach((c, i) => { root.setProperty('--s' + i, c); root.setProperty('--s' + i + '-ink', inkOn(c)); });
  document.documentElement.dataset.board = id;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = t.ui.table;
  return t;
}
