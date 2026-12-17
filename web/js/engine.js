// The game itself: seats, turns, bots and the message handler. No DOM and no network, so the room server,
// the offline mode and the tests all run exactly this code.
import { COLORS, BOARDS, BOARD, legal, outcome, moveSentence, ghostSentence, capWho, trackIdx, seatName, isSafe, rule, blocksOn, carouselEvery, fxAt } from './rules.js';

const BOT_NAMES = ['Chip', 'Pixel', 'Nova', 'Dot', 'Byte', 'Ziggy', 'Pip', 'Echo', 'Blip', 'Juno', 'Moxie', 'Sprout'];
const JOIN_ORDER = [2, 1, 3, 0]; // a second human sits opposite the host, the next two fill the sides
const GHOST_START = 20;
export const REACTIONS = { clap: 'Nice one!', laugh: 'Ha!', wow: 'Whoa!', hurry: 'Hurry up!', gg: 'Good game' };
export const AFK_MS = 15000;

export const d6 = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % 6 + 1; };
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';

function addLog(g, k, t, extra) {
  g.log.push({ k, t, ...extra });
  g.logN++;
  while (g.log.length > 10) g.log.shift();
}
function bump(g, ev) { g.rev++; g.ev = { n: g.rev, ...ev }; return g; }

function botName(g) {
  const used = new Set(g.seats.filter(Boolean).map(s => s.name.toLowerCase()));
  const pool = BOT_NAMES.filter(n => !used.has(n.toLowerCase()));
  return pool[Math.floor(Math.random() * pool.length)] || 'Bot';
}
function uniqueName(g, name, except = -1) {
  const used = new Set(g.seats.map((s, i) => (s && i !== except ? s.name.toLowerCase() : null)));
  let n = name, k = 2;
  while (used.has(n.toLowerCase())) n = name.slice(0, 13) + ' ' + k++;
  return n;
}

const yardTokens = n => [0, 1, 2, 3].map(() => new Array(n).fill(-1));
const zeroTokens = n => [0, 1, 2, 3].map(() => new Array(n).fill(0));

// the state that belongs to one game and is reset for the next
function initRound(g) {
  g.round = 1; g.stuck = zeroTokens(g.n); g.prevRoll = [null, null, null, null]; g.combo = false;
  g.ghost = rule(g, 'ghost') ? GHOST_START : null;
}

// Games saved by an older version of the server get the new fields.
export function upgrade(g) {
  if (!g) return g;
  if (!g.stuck) g.stuck = zeroTokens(g.n || 4);
  if (!g.prevRoll) g.prevRoll = [null, null, null, null];
  if (g.round === undefined) g.round = 1;
  if (g.ghost === undefined) g.ghost = null;
  if (g.combo === undefined) g.combo = false;
  g.v = 3;
  return g;
}

export function newGame(code, hostId, hostName) {
  const g = {
    v: 3, code, rev: 0, started: false, seats: [null, null, null, null],
    board: 'classic', n: 4, quick: false, skill: 'smart', speed: 'normal', ruthless: false, blocks: false, easyEnd: false, tokens: yardTokens(4),
    turn: 0, phase: 'lobby', roll: null, rollBy: null, sixes: 0, winner: null, log: [], logN: 0, ev: { n: 0, k: 'new' },
    round: 1, stuck: zeroTokens(4), prevRoll: [null, null, null, null], combo: false, ghost: null,
  };
  g.seats[0] = { kind: 'human', id: hostId, name: cleanName(hostName) };
  for (let i = 1; i < 4; i++) g.seats[i] = { kind: 'bot', name: botName(g) };
  addLog(g, 'sys', `${g.seats[0].name} created the game. Bots play any empty seat.`);
  return bump(g, { k: 'new' });
}

export const seatOf = (g, id) => g.seats.findIndex(s => s.kind === 'human' && s.id === id);
export const humans = g => g.seats.filter(s => s.kind === 'human');

export function join(g, id, name, online) {
  const have = seatOf(g, id);
  if (have >= 0) return { seat: have, rejoin: true };
  name = cleanName(name);
  // someone coming back on a new device: take over the offline seat with the same name
  let s = g.seats.findIndex(x => x.kind === 'human' && !online.has(x.id) && x.name.toLowerCase() === name.toLowerCase());
  if (s >= 0) {
    g.seats[s].id = id;
    addLog(g, 'sys', `${g.seats[s].name} is back as ${COLORS[s]}.`);
    bump(g, { k: 'join', s, back: true });
    return { seat: s };
  }
  for (const kind of ['bot', 'off']) {
    for (const k of JOIN_ORDER) {
      if (g.seats[k].kind !== kind) continue;
      const was = g.seats[k].name;
      g.seats[k] = { kind: 'human', id, name: uniqueName(g, name, k) };
      addLog(g, 'sys', kind === 'bot' ? `${g.seats[k].name} joined as ${COLORS[k]}, taking over from ${was}.` : `${g.seats[k].name} joined as ${COLORS[k]}.`);
      bump(g, { k: 'join', s: k });
      return { seat: k };
    }
  }
  return { error: 'full' };
}

export function leave(g, id) {
  const s = seatOf(g, id);
  if (s < 0) return false;
  const was = g.seats[s].name;
  g.seats[s] = { kind: 'bot', name: botName(g) };
  addLog(g, 'sys', `${was} left. ${g.seats[s].name} takes over ${COLORS[s]}.`);
  bump(g, { k: 'leave', s });
  return true;
}

export const active = g => g.seats.map((s, i) => (s.kind === 'off' ? -1 : i)).filter(i => i >= 0);
const nextActive = (g, from) => { let s = from; for (let k = 0; k < 4; k++) { s = (s + 1) % 4; if (g.seats[s].kind !== 'off') return s; } return from; };

export function start(g) {
  if (g.started || active(g).length < 2) return false;
  g.started = true; g.phase = 'roll'; g.turn = active(g)[0]; // Red goes first, unless Red's seat is switched off
  initRound(g);
  addLog(g, 'sys', `Game on. ${seatName(g, g.turn)} (${COLORS[g.turn]}) goes first.`);
  bump(g, { k: 'start' });
  return true;
}

export function rematch(g) {
  if (g.phase !== 'over') return false;
  if (g.nextN) { g.n = g.nextN; }
  delete g.nextN;
  g.tokens = yardTokens(g.n);
  g.turn = nextActive(g, g.winner); g.phase = 'roll'; g.roll = null; g.rollBy = null; g.sixes = 0; g.winner = null;
  initRound(g);
  addLog(g, 'sys', `New game. ${seatName(g, g.turn)} (${COLORS[g.turn]}) goes first.`);
  bump(g, { k: 'reset' });
  return true;
}

// Board and rule options. They can change before the game starts and between games, never during one.
export function setOptions(g, id, o) {
  if (g.started && g.phase !== 'over') return false;
  const seat = seatOf(g, id);
  if (seat < 0) return false;
  const said = [];
  const set = (k, v, text) => { if (g[k] !== v) { g[k] = v; said.push(text); } };
  if (typeof o.board === 'string' && BOARDS.some(b => b.id === o.board)) set('board', o.board, `${BOARD(o.board).name} board`);
  if (o.n === 2 || o.n === 4) {
    if (!g.started) set('n', o.n, `${o.n} tokens each`);
    else if (o.n !== (g.nextN || g.n)) { g.nextN = o.n === g.n ? undefined : o.n; said.push(`${o.n} tokens each from the next game`); } // the finished game keeps its tokens on screen
  }
  if (typeof o.quick === 'boolean') set('quick', o.quick, o.quick ? 'any roll leaves the yard' : 'a 6 leaves the yard');
  if (o.skill === 'smart' || o.skill === 'casual') set('skill', o.skill, `${o.skill} bots`);
  if (['relaxed', 'normal', 'fast'].includes(o.speed)) set('speed', o.speed, `${o.speed} bots`);
  if (typeof o.ruthless === 'boolean') set('ruthless', o.ruthless, o.ruthless ? 'nothing is safe' : 'safe squares protect');
  if (typeof o.blocks === 'boolean') set('blocks', o.blocks, o.blocks ? 'two of a colour make a block' : 'no blocks');
  if (typeof o.easyEnd === 'boolean') set('easyEnd', o.easyEnd, o.easyEnd ? 'no exact roll needed to finish' : 'exact roll needed to finish');
  if (!said.length) return false;
  if (!g.started) { g.tokens = yardTokens(g.n); g.stuck = zeroTokens(g.n); }
  addLog(g, 'sys', `${g.seats[seat].name} changed the table: ${said.join(', ')}.`);
  bump(g, { k: 'opts' });
  return true;
}

// Move to a seat that has no human (a bot or empty), before the game or between games. The old seat gets a bot.
export function sit(g, id, s) {
  if (g.started && g.phase !== 'over') return false;
  const from = seatOf(g, id);
  if (from < 0 || !(s >= 0 && s < 4) || from === s || g.seats[s].kind === 'human') return false;
  const me = g.seats[from];
  g.seats[s] = { kind: 'human', id, name: me.name };
  g.seats[from] = { kind: 'bot', name: botName(g) };
  addLog(g, 'sys', `${me.name} moved to ${COLORS[s]}.`);
  bump(g, { k: 'seat', s });
  return true;
}

// Turn a seat that has no human into a bot or switch it off. Switched-off seats are skipped and their tokens stay out of play.
export function setSeat(g, id, s, mode) {
  if (g.started && g.phase !== 'over') return false;
  const who = seatOf(g, id);
  if (who < 0 || !(s >= 0 && s < 4) || g.seats[s].kind === 'human') return false;
  if (mode !== 'bot' && mode !== 'off') return false;
  if (g.seats[s].kind === mode) return false;
  if (mode === 'off' && active(g).length <= 2) return false;
  g.seats[s] = mode === 'bot' ? { kind: 'bot', name: botName(g) } : { kind: 'off', name: 'Empty' };
  addLog(g, 'sys', mode === 'bot' ? `${g.seats[who].name} put a bot on ${COLORS[s]}.` : `${g.seats[who].name} switched ${COLORS[s]} off.`);
  bump(g, { k: 'seat', s });
  return true;
}

/* ---------- turns and rounds ---------- */

// Every player's progress passes to the next player in turn order. Colours stay where they are.
function rotateProgress(g) {
  const act = active(g);
  const toks = act.map(s => g.tokens[s]), stk = act.map(s => g.stuck[s]);
  act.forEach((s, k) => { const to = act[(k + 1) % act.length]; g.tokens[to] = toks[k]; g.stuck[to] = stk[k]; });
}

// Everyone has played once: the ghost drifts, the carousel may turn. What happened is added to the event as ev.end.
function endRound(g, ev, rnd) {
  g.round++;
  const end = { round: g.round };
  if (rule(g, 'ghost') && g.ghost !== null && g.ghost !== undefined) {
    const from = g.ghost, to = (from + rnd()) % 52, caps = [];
    g.ghost = to;
    if (!isSafe(g, to)) {
      for (let o = 0; o < 4; o++) {
        const here = [];
        g.tokens[o].forEach((pos, j) => { if (pos >= 0 && pos <= 50 && trackIdx(o, pos) === to) here.push({ s: o, j, to: -1 }); });
        if (blocksOn(g) && here.length >= 2) continue;
        caps.push(...here);
      }
    }
    caps.forEach(c => { g.tokens[c.s][c.j] = -1; g.stuck[c.s][c.j] = 0; });
    end.ghost = { from, to, caps };
    addLog(g, caps.length ? 'cap' : 'ghost', ghostSentence(g, end), { s: -1, v: [...new Set(caps.map(c => c.s))], e: { ghost: end.ghost } });
  }
  if (rule(g, 'carousel') && (g.round - 1) % carouselEvery(g) === 0) {
    rotateProgress(g);
    end.carousel = true;
    addLog(g, 'carousel', 'Carousel! Every player\'s progress passes to the next player.', { s: -1, e: { carousel: 1 } });
  }
  if (end.ghost || end.carousel) ev.end = end;
}

// The turn moves on. A glued token has now sat out the turn it was glued in or the one after.
function pass(g, ev, rnd) {
  const from = g.turn;
  g.stuck[from].forEach((v, i) => { if (v > 0) g.stuck[from][i] = v - 1; });
  const next = nextActive(g, from);
  g.turn = next; g.phase = 'roll'; g.sixes = 0; g.combo = false;
  if (next <= from) endRound(g, ev, rnd);
}

export function roll(g, seat, r, rnd = d6) {
  if (g.phase !== 'roll' || g.turn !== seat) return false;
  const n = seatName(g, seat);
  g.roll = r; g.rollBy = seat;
  const before = g.prevRoll[seat];
  g.prevRoll[seat] = r;
  if (r === 6) g.sixes++; else g.sixes = 0;
  const ev = { k: 'roll', s: seat, r };
  if (g.sixes >= 3) {
    addLog(g, 'roll', `${n} rolled a 6 for the third time in a row. Turn lost.`, { s: seat, e: { r, lost: 1 } });
    ev.lost = 1; g.prevRoll[seat] = null; pass(g, ev, rnd);
  } else if (!legal(g, seat, r).length) {
    addLog(g, 'roll', `${n} rolled ${r}. No move possible.`, { s: seat, e: { r, none: 1 } });
    ev.none = 1;
    const glued = g.tokens[seat].map((p, i) => (g.stuck[seat][i] > 0 && p >= 0 ? i : -1)).filter(i => i >= 0);
    if (glued.length) ev.glued = glued;                 // said with "No move": those tokens are the reason
    pass(g, ev, rnd);
  } else {
    g.phase = 'move';
    if (rule(g, 'combo') && before === r && r !== 6) {
      g.combo = true; ev.combo = 1;
      addLog(g, 'roll', `Combo! ${n} rolled ${r} twice in a row and earns a bonus turn.`, { s: seat, e: { r, combo: 1 } });
    }
  }
  ev.next = g.turn;
  bump(g, ev);
  return true;
}

export function move(g, seat, i, rnd = d6) {
  if (g.phase !== 'move' || g.turn !== seat) return false;
  const m = legal(g, seat, g.roll).find(x => x.i === i);
  if (!m) return false;
  const dip = m.to >= 0 && m.to <= 50 && fxAt(g.board, trackIdx(seat, m.to)) === 'dip' ? rnd() : undefined;
  const o = outcome(g, seat, m, dip);
  g.tokens[seat][i] = o.to;
  g.stuck[seat][i] = o.stuck ? 2 : 0;
  o.caps.forEach(c => { g.tokens[c.s][c.j] = c.to; g.stuck[c.s][c.j] = 0; });
  if (o.fx && o.fx.with) { const w = o.fx.with; g.tokens[w.s][w.j] = w.to; }
  const win = g.tokens[seat].every(p => p === 56);
  const bonus = g.combo;
  g.combo = false;
  const again = !win && (g.roll === 6 || o.caps.length > 0 || o.to === 56 || o.again || bonus);
  const ev = { k: 'move', s: seat, i, from: m.from, to: o.to, landed: o.landed, fx: o.fx, r: g.roll, caps: o.caps };
  if (again) ev.again = 1;
  if (win) ev.win = 1;
  const victims = [...new Set(o.caps.map(c => c.s))];
  addLog(g, o.caps.length ? 'cap' : 'move', moveSentence(g, ev, -1, true), { s: seat, v: victims, e: { ...ev } });
  if (win) {
    g.phase = 'over'; g.winner = seat;
    addLog(g, 'win', `${seatName(g, seat)} wins!`, { s: seat });
  } else if (again) {
    g.phase = 'roll';
  } else pass(g, ev, rnd);
  ev.next = g.turn;
  bump(g, ev);
  return true;
}

/* ---------- bots ---------- */

// Chance (0..1) that an opponent, or the ghost, can land on track square idx before the token there moves again.
function threat(g, seat, idx) {
  if (isSafe(g, idx)) return 0;
  const ds = new Set();
  for (let o = 0; o < 4; o++) {
    if (o === seat) continue;
    for (const q of g.tokens[o]) {
      if (q < 0 || q > 50) continue;
      const d = (idx - trackIdx(o, q) + 52) % 52;
      if (d >= 1 && d <= 6 && q + d <= 50) ds.add(d);
    }
  }
  let p = ds.size / 6;
  if (g.ghost !== null && g.ghost !== undefined) { const d = (idx - g.ghost + 52) % 52; if (d >= 1 && d <= 6) p += 1 / 6; }
  return Math.min(1, p);
}

// What a capture is worth to the bot: the victim's lost progress, plus the sting of going back to the yard.
function captureValue(g, c) {
  const lost = g.tokens[c.s][c.j] - (c.to >= 0 ? c.to : -1);
  return 14 + lost * 1.2 + (c.to === -1 ? 26 : 0);
}

// Pick a token for a seat that has rolled. Looks one move ahead: captures, getting home, safe squares,
// how likely the landing square is to be hit, and whether the token is in danger where it stands.
export function botMove(g, seat, rnd = Math.random) {
  const r = g.roll, ms = legal(g, seat, r);
  if (!ms.length) return -1;
  if (ms.length === 1) return ms[0].i;
  if (g.skill === 'casual' && rnd() < 0.55) return ms[Math.floor(rnd() * ms.length)].i;
  const out = g.tokens[seat].filter(p => p >= 0 && p < 56).length;
  let best = -Infinity, bi = ms[0].i;
  for (const m of ms) {
    let s = 0;
    const o = outcome(g, seat, m), to = o.to;
    for (const c of o.caps) s += captureValue(g, c);
    if (to === 56) s += 70;
    else if (to >= 51) s += m.from < 51 ? 28 : 6;
    if (m.from === -1) s += out === 0 ? 60 : 34;
    if (o.stuck) s -= 22;
    if (o.again) s += 16;
    if (o.fx && o.fx.how === 'swap' && o.fx.with) s += (o.to - m.landed) * 0.4;
    if (to <= 50) {
      const ti = trackIdx(seat, to);
      if (isSafe(g, ti)) s += 12;
      if (blocksOn(g) && g.tokens[seat].some((q, j) => j !== m.i && q >= 0 && q <= 50 && trackIdx(seat, q) === ti)) s += 10; // a pair is a block
      s -= threat(g, seat, ti) * (to + 12) * 1.15;
      let chase = 0;
      for (let o2 = 0; o2 < 4; o2++) {
        if (o2 === seat) continue;
        for (const q of g.tokens[o2]) {
          if (q < 0 || q > 50) continue;
          const d = (trackIdx(o2, q) - ti + 52) % 52;
          if (d >= 1 && d <= 6) chase++;
        }
      }
      s += Math.min(chase, 3) * 3;
    }
    if (m.from >= 0 && m.from <= 50) s += threat(g, seat, trackIdx(seat, m.from)) * (m.from + 12);
    s += (to - Math.max(m.from, 0)) * 1.1 + to * 0.08 + rnd() * 3;
    if (s > best) { best = s; bi = m.i; }
  }
  return bi;
}

// How long clients need to play out the last event before a bot acts again.
function settleMs(g) {
  const ev = g.ev || {};
  let ms = 700;
  if (ev.k === 'move') ms = 350 + Math.abs(ev.to - Math.max(ev.from, 0)) * 130 + (ev.caps && ev.caps.length ? 800 : 0) + (ev.fx ? 700 : 0) + (ev.win ? 2500 : 0);
  else if (ev.k === 'roll') ms = 1000;
  else if (ev.k === 'start' || ev.k === 'reset') ms = 1400;
  if (ev.end) ms += (ev.end.ghost ? 1100 + (ev.end.ghost.caps.length ? 800 : 0) : 0) + (ev.end.carousel ? 1800 : 0);
  return ms;
}

// What the room should do next without anyone pressing anything: a bot's turn, or a turn left to a human who
// has gone offline. `online` is the set of connected human ids. Returns null when nothing is due.
export function nextAction(g, online) {
  if (!g || !g.started || (g.phase !== 'roll' && g.phase !== 'move')) return null;
  const watching = g.seats.some(s => s.kind === 'human' && online.has(s.id));
  if (!watching) return null;
  const s = g.seats[g.turn], kind = g.phase === 'roll' ? 'roll' : 'move';
  if (s.kind === 'bot') {
    const k = { relaxed: 1.7, normal: 1, fast: 0.45 }[g.speed] || 1;
    const delay = Math.max(250, (g.phase === 'roll' ? 600 + settleMs(g) * 0.8 : 950 + Math.random() * 350) * k);
    return { seat: g.turn, kind, delay };
  }
  if (!online.has(s.id)) return { seat: g.turn, kind, delay: AFK_MS, auto: true };
  return null;
}

export function runAction(g, act, rnd = d6) {
  if (act.seat !== g.turn) return false;
  if (act.kind === 'roll') {
    if (act.auto) addLog(g, 'sys', `${seatName(g, act.seat)} is away. A bot plays their turn.`);
    return roll(g, act.seat, rnd(), rnd);
  }
  return move(g, act.seat, botMove(g, act.seat), rnd);
}

/* ---------- the message handler (server and offline mode) ---------- */

// room is {g}. id is the sender. m is the parsed message. online is a Set of connected human ids.
// Returns {changed, err, react}. Never throws on bad input.
export function handle(room, id, m, online) {
  const out = { changed: false, err: null, react: null };
  if (!m || typeof m !== 'object' || typeof id !== 'string') { out.err = 'bad'; return out; }
  let g = room.g;
  if (g && g.v !== 3) upgrade(g);
  if (m.t === 'hi') {
    const name = cleanName(m.name);
    if (m.create) {
      if (g && seatOf(g, id) < 0) { out.err = 'taken'; return out; }
      if (!g) { room.g = newGame(String(m.code || '').toUpperCase().slice(0, 4), id, name); out.changed = true; }
      return out;
    }
    if (!g) { out.err = 'nogame'; return out; }
    const r = join(g, id, name, online);
    if (r.error) out.err = r.error; else out.changed = !r.rejoin;
    return out;
  }
  if (!g) { out.err = 'nogame'; return out; }
  const seat = seatOf(g, id);
  if (seat < 0) { out.err = 'noseat'; return out; }
  switch (m.t) {
    case 'start': out.changed = start(g); if (!out.changed && !g.started) out.err = 'needmore'; break;
    case 'roll': out.changed = roll(g, seat, d6()); break;
    case 'move': out.changed = move(g, seat, Number(m.i)); break;
    case 'rematch': out.changed = rematch(g); break;
    case 'opts': out.changed = setOptions(g, id, m); break;
    case 'sit': out.changed = sit(g, id, Number(m.s)); break;
    case 'seat': out.changed = setSeat(g, id, Number(m.s), m.mode); break;
    case 'leave': out.changed = leave(g, id); break;
    case 'react': if (REACTIONS[m.e]) out.react = { s: seat, e: m.e }; break;
    default: break;
  }
  return out;
}

export { capWho };
