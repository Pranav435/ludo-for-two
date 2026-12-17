// The page. It never changes the game itself: it sends what the player wants (roll, move, options) to the room and
// draws whatever state comes back, with sound, animation and plain-text announcements for screen readers.
import * as R from './rules.js';
import { REACTIONS } from './engine.js';
import * as T from './talk.js';
import * as sfx from './audio.js';
import { connectRemote, connectLocal } from './net.js';
import { createBoard } from './board.js';
import { createDie } from './dice.js';
import * as fx from './fx.js';
import { THEMES, applyTheme, theme, inkOn } from './themes.js';
import { icon, tileSvg, shapeSvg } from './glyphs.js';
import * as C from './concepts.js';

const $ = id => document.getElementById(id);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- storage ---------- */
const mem = {};
const store = kind => ({
  get(k) { try { return window[kind].getItem(k); } catch (_) { return mem[kind + k] ?? null; } },
  set(k, v) { try { window[kind].setItem(k, v); } catch (_) { mem[kind + k] = v; } },
});
const ss = store('sessionStorage'), ls = store('localStorage');
let myId = ss.get('ludo_id');
if (!myId) { myId = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); ss.set('ludo_id', myId); }

// talk: follow (a short sentence for every move), calm (one summary on my turn) or mine (only what involves me). amount: calm or full sound.
const prefs = Object.assign({ sound: true, vol: 70, haptics: true, talk: 'follow', amount: 'calm', keys: true, auto1: false, voice: 'auto', name: '', opts: {} }, JSON.parse(ls.get('ludo_prefs') || '{}'));
const savePrefs = () => ls.set('ludo_prefs', JSON.stringify(prefs));

/* ---------- state ---------- */
let net = null, G = null, me = -1, code = '', seen = 0, evEpoch = 0;
let pendingRoll = false, spinning = false, pendingMove = false, solo = false, madeHere = false;
let pend = [], lastSaid = '', hintRoll = 0, hintMove = 0, waitT = 0, autoT = 0, remindT = 0;
let curBoard = '', createTries = 0, failsBeforeState = 0, overShown = false, lastReact = 0;
const openOthers = new Set();

const board = createBoard($('boardWrap'), { onPick: i => wantMove(i), onInspect: c => inspectOnBoard(c) });
const die = createDie($('die'));
const heroDie = createDie($('heroDie'));
fx.initFx($('fx'));

/* ---------- small helpers ---------- */
const col = s => theme(curBoard || 'classic').seats[s];
const spaced = c => c.split('').join(' ');
const nm = () => ($('name').value.trim() || 'Player').slice(0, 16);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const emoji = { clap: '👏', laugh: '😂', wow: '😮', hurry: '⏰', gg: '🤝' };

// say() puts words in the screen reader's live region at once. narrate() is for the running commentary: it keeps
// words from running over each other by holding back what piles up until the last sentence has had time to be read.
function say(t) { lastSaid = t; const l = $('live'); l.textContent = ''; setTimeout(() => { l.textContent = t; }, 60); }
// The running commentary is a queue of short items. Each is spoken in order, as soon as the one before it has had time to
// be read. If the speech falls behind the game, what is waiting is squeezed: the ordinary moves become "Chip and Pixel
// played." and only the things that matter (captures, tricks, home, wins, my turn) are kept in full.
let queue = [], pumpT = 0, freeAt = 0;
const speakMs = t => Math.min(9000, 400 + t.length * 42);
function enqueue(items, now = false) {
  queue.push(...items.filter(i => i && i.t));
  if (now) flush();
  else if (!pumpT && queue.length) pumpT = setTimeout(flush, Math.max(0, freeAt - Date.now()));
}
function flush() {
  clearTimeout(pumpT); pumpT = 0;
  const items = queue.splice(0);
  if (!items.length) return;
  let text;
  if (items.length >= 4) {
    const names = [...new Set(items.filter(i => !i.hot && i.who).map(i => i.who))];
    text = [...(names.length ? [`${T.lst(names)} moved.`] : []), ...items.filter(i => i.hot || !i.who).map(i => i.t)].join(' ');
  } else text = items.map(i => i.t).join(' ');
  say(text);
  freeAt = Date.now() + speakMs(text);
}
const narrate = (text, now = false) => enqueue([{ t: text, hot: true }], now);
function hush() { queue = []; clearTimeout(pumpT); pumpT = 0; pend = []; clearTimeout(waitT); clearTimeout(autoT); clearTimeout(remindT); }
function show(id) { ['lobby', 'room', 'game'].forEach(x => $(x).classList.toggle('hidden', x !== id)); $('guideBtn').classList.toggle('hidden', id === 'lobby'); if (id === 'lobby') { closeGuide(); hideTip(); } }
function lobbyErr(t) { $('lobbyErr').textContent = t; if (t) say(t); }
function setConn(t) { $('conn').textContent = t; }
function banner(text, color, ink) { fx.banner($('banner'), text, color || col(me >= 0 ? me : 0), ink); setTimeout(() => $('banner').classList.remove('show'), 1500); }
function setRolling(on) { $('boardWrap').classList.toggle('rolling', on); }
function keepFocus(root, fn, fallback) {
  const a = document.activeElement, key = a && root.contains(a) && a.dataset ? a.dataset.key : null;
  fn();
  if (key) { const n = root.querySelector(`[data-key="${key}"]`); if (n) n.focus(); else if (fallback) fallback(); }
}

/* ---------- preferences ---------- */
function applyPrefs() {
  sfx.configure({ on: prefs.sound, vol: prefs.vol / 100, haptics: prefs.haptics, calm: prefs.amount !== 'full' });
  $('soundBtn').setAttribute('aria-pressed', String(prefs.sound));
  $('soundBtn').setAttribute('aria-label', 'Sound effects, ' + (prefs.sound ? 'on' : 'off'));
  $('setSound').checked = prefs.sound; $('setVol').value = prefs.vol; $('setHaptics').checked = prefs.haptics; $('setSay').value = prefs.talk; $('setVoice').value = prefs.voice;
  $('setAmount').value = prefs.amount; $('setKeys').checked = prefs.keys; $('setAuto').checked = prefs.auto1;
}
$('soundBtn').onclick = () => { prefs.sound = !prefs.sound; savePrefs(); applyPrefs(); if (prefs.sound) sfx.play('tap'); say('Sound ' + (prefs.sound ? 'on.' : 'off.')); };
$('settingsBtn').onclick = () => { applyPrefs(); $('settings').showModal(); };
$('setSound').onchange = e => { prefs.sound = e.target.checked; savePrefs(); applyPrefs(); sfx.play('tap'); };
$('setVol').oninput = e => { prefs.vol = Number(e.target.value); savePrefs(); applyPrefs(); };
$('setVol').onchange = () => sfx.play('land', { value: 4 });
$('setHaptics').onchange = e => { prefs.haptics = e.target.checked; savePrefs(); applyPrefs(); sfx.buzz(30); };
$('setSay').onchange = e => { prefs.talk = e.target.value; savePrefs(); };
$('setAmount').onchange = e => { prefs.amount = e.target.value; savePrefs(); applyPrefs(); sfx.play('settle'); };
$('setKeys').onchange = e => { prefs.keys = e.target.checked; savePrefs(); };
$('setAuto').onchange = e => { prefs.auto1 = e.target.checked; savePrefs(); };
$('setVoice').onchange = e => {
  prefs.voice = e.target.value; savePrefs(); setTheme(curBoard || 'classic');
  [0, 1, 2, 3, 4].forEach(k => setTimeout(() => sfx.play('hop', { k, mine: true, pan: -0.6 + k * 0.3 }), k * 140));
};
const unlock = () => sfx.unlock();
addEventListener('pointerdown', unlock, { once: true });
addEventListener('keydown', unlock, { once: true });

/* ---------- theme ---------- */
function setTheme(id) {
  curBoard = id;
  applyTheme(id);
  sfx.configure({ voice: prefs.voice === 'auto' ? R.BOARD(id).voice : prefs.voice });
}

/* ---------- connecting ---------- */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const genCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

function connect(c, create, offline = false) {
  if (net) net.close();
  code = c; G = null; me = -1; seen = 0; overShown = false; failsBeforeState = 0;
  hush(); hintRoll = 0; hintMove = 0;
  board.reset();
  ss.set('ludo_code', c); ss.set('ludo_mode', offline ? 'local' : 'remote');
  setConn(offline ? '' : 'Connecting…');
  net = (offline ? connectLocal : connectRemote)({ code: c, id: myId, name: nm(), create, on: { state: onState, react: onReact, status: onStatus, error: onError } });
}

function onStatus(s) {
  if (s === 'open') { setConn(''); return; }
  if (s === 'connecting') { setConn('Connecting…'); return; }
  if (s === 'reconnecting') {
    setConn('Connection lost. Retrying…');
    if (!G && ++failsBeforeState >= 3) {
      net.close(); net = null; setConn('');
      show('lobby'); $('offlineRow').classList.remove('hidden');
      lobbyErr('Could not reach the game server. Check your connection, or play offline against bots.');
      ss.set('ludo_code', '');
    }
  }
}

function onError(e) {
  if (e === 'taken' && createTries++ < 6) { connect(genCode(), true); return; }
  const text = {
    nogame: `No game found with code ${spaced(code)}. Check the code, and ask your friend to keep their page open.`,
    full: 'That game already has four players.',
    taken: 'Could not make a game code. Try again.',
    network: 'Could not reach the game server. Check your connection, or play offline against bots.',
    needmore: 'At least two seats need to be in play. Put a bot or a person on another seat.',
    noseat: 'You are no longer at that table.',
    bad: 'Something went wrong. Try again.',
  }[e] || 'Something went wrong. Try again.';
  sfx.play('error');
  if (e === 'needmore') { say(text); return; }
  if (net) net.close();
  net = null; G = null; ss.set('ludo_code', '');
  setConn(''); show('lobby'); lobbyErr(text);
  if (e === 'network') $('offlineRow').classList.remove('hidden');
}

function leave() {
  if (net) { net.send({ t: 'leave' }); setTimeout(() => net && net.close(), 80); }
  net = null; G = null; me = -1; solo = false; madeHere = false;
  hush();
  ss.set('ludo_code', '');
  board.reset(); setTheme('classic'); setRolling(false); closeGuide(); hideTip();
  $('over').classList.add('hidden'); placeOpts($('optsHome'));
  show('lobby'); setConn(''); say('Left the game.'); $('name').focus();
}

/* ---------- what is said ---------- */
// The rule of thumb: answer what I just did at once, stay quiet while others play, then give one summary when
// my turn comes round. Everything else is a key away (see ASKERS below).
const statusText = g => T.statusText(g, me);

function speakFor(g, first) {
  const ev = g.ev, d = g.logN - seen;
  seen = g.logN;
  if (first) return;
  const lines = d > 0 ? g.log.slice(-Math.min(d, g.log.length)) : [];
  const mode = prefs.talk, turnEv = ev.k === 'roll' || ev.k === 'move';

  if (!g.started) { if (lines.length) narrate(lines.map(l => l.t).join(' '), true); return; }
  if (ev.k === 'start' || ev.k === 'reset') {
    pend = [];
    narrate(`${lines.map(l => l.t).join(' ')} ${T.boardIntro(g)} ${g.turn === me ? T.yourTurn(g, me, hintRoll++ < 2) : statusText(g)}`, true);
    return;
  }
  if (!turnEv) {
    // joins, leaves and seat changes
    if (!lines.length) return;
    if (mode === 'follow' || g.phase === 'over') narrate(lines.map(l => T.lineFor(g, l, me)).join(' '));
    else pend.push(...lines);
    return;
  }

  // my own roll or move: answer at once
  if (ev.s === me) {
    narrate(ev.k === 'roll' ? [T.rollLine(g, me, hintMove++ < 2), ...T.endLines(g, ev, me)].join(' ') : T.ownMove(g, me), true);
    return;
  }

  // somebody else played
  const myTurn = g.turn === me && g.phase === 'roll';
  if (mode === 'follow') {
    const items = lines.map(l => T.followItem(g, l, me));
    if (g.phase === 'over') { enqueue(items, true); return; }
    if (myTurn) items.push({ t: T.yourTurn(g, me, hintRoll++ < 2), hot: true });
    enqueue(items, myTurn);
    return;
  }
  pend.push(...lines);
  if (pend.length > 40) pend = pend.slice(-40);
  if (g.phase === 'over') { narrate(T.digest(g, pend, me, mode === 'mine'), true); pend = []; return; }
  if (myTurn) {
    const text = [T.digest(g, pend, me, mode === 'mine'), T.yourTurn(g, me, hintRoll++ < 2)];
    pend = [];
    narrate(text.filter(Boolean).join(' '), true);
  }
}

/* ---------- state from the room ---------- */
function onState(g, seat) {
  const prev = G;
  if (prev && g.rev < prev.rev) return;
  const first = !prev;
  G = g; me = seat;
  board.setMe(me);
  if (me < 0) { leave(); lobbyErr('You are no longer at that table.'); return; }
  failsBeforeState = 0; createTries = 0;
  ss.set('ludo_code', code);
  if (g.board !== curBoard) setTheme(g.board);

  if (prev && g.rev === prev.rev) { presence(prev, g); return; }

  const ev = g.ev, live = !!prev && g.rev === prev.rev + 1;
  speakFor(g, first);
  nudge(g);

  if (!g.started) {
    if (madeHere && first) {
      // a table I just made: start from the settings I used last time, and a random board for a game against bots
      madeHere = false;
      const o = { ...prefs.opts };
      if (solo) { const ids = R.BOARDS.map(b => b.id); o.board = ids[Math.floor(Math.random() * ids.length)]; }
      if (Object.keys(o).length) setTimeout(() => net && net.send({ t: 'opts', ...o }), 0); // after this state is drawn: offline mode answers at once
    }
    $('over').classList.add('hidden'); overShown = false;
    show('room'); renderRoom(g);
    if (first) {
      say(`Your table. The code is ${spaced(g.code)}. You are ${R.COLORS[me]}. Bots play the empty seats until friends join. ${T.tableLine(g)} Start game is the first button. The board and rules are below it.`);
      requestAnimationFrame(() => $('roomH').focus());
    }
    if (live) playEvent(g, prev, ev, null);
    return;
  }

  const wasRoom = !prev || !prev.started;
  const wasOver = prev && prev.phase === 'over';
  show('game');
  if (g.phase !== 'over') { $('over').classList.add('hidden'); overShown = false; placeOpts($('optsHome')); }
  pendingRoll = ev.k === 'roll' ? false : pendingRoll; pendingMove = false;
  if (ev.k !== 'roll') { setRolling(false); updateDie(g); }
  if (!prev || prev.board !== g.board || wasRoom) hideTip();
  renderGame(g);
  const anim = board.update(g, ev, { me, animate: live && !wasRoom && !wasOver && document.visibilityState === 'visible', delay: ev.k === 'roll' ? 900 : 0 });
  if (first) {
    say(T.statusLine(g, me));
    if (g.phase === 'over') showOver(g);
  }
  // focus moves only when the screen changes: to the roll button if it is my turn, otherwise to the status
  if (g.phase === 'over' && overShown) renderOpts(g); // the table can be changed on the game-over screen
  if ((wasRoom || wasOver) && g.phase !== 'over') requestAnimationFrame(() => (g.turn === me && g.phase === 'roll' ? $('roll') : $('status')).focus());
  board.setDanger(g.turn === me && g.phase !== 'over' ? T.atRiskIdx(g, me) : []);
  if (g.phase !== 'over' && C.needsGuide(g) && !seenGuides[C.guideKey(g)] && !guideDue) {
    // a moment later, so the first words and the focus have settled and the sheet never competes with them
    guideDue = true;
    setTimeout(() => { guideDue = false; if (G && G.started && G.phase !== 'over' && C.needsGuide(G) && !seenGuides[C.guideKey(G)]) openGuide(G, true); }, 500);
  }
  if (live) playEvent(g, prev, ev, anim);
  autoPlay(g, ev);
}

// After a quiet spell with someone else's move due, say who we are waiting for. Once.
// And if it is my turn and nothing happens for a while, say what to do.
function nudge(g) {
  clearTimeout(waitT); clearTimeout(remindT);
  if (!g.started || g.phase === 'over') return;
  if (g.turn === me) {
    const rev = g.rev;
    remindT = setTimeout(() => { if (G && G.rev === rev) narrate(G.phase === 'roll' ? 'Still your turn. Press R to roll.' : `Still your turn. Choose a token. ${T.choices(G, me).join(' ')}`); }, 25000);
    return;
  }
  if (prefs.talk === 'mine') return;
  const s = g.seats[g.turn];
  if (s.kind === 'human') waitT = setTimeout(() => narrate(`Waiting for ${s.name}.`), 12000);
}

// With "play my move for me" on, a roll that leaves only one move plays it after a moment.
function autoPlay(g, ev) {
  clearTimeout(autoT);
  if (!prefs.auto1 || ev.k !== 'roll' || ev.s !== me || g.phase !== 'move' || g.turn !== me) return;
  const ms = R.legal(g, me, g.roll);
  if (ms.length !== 1) return;
  const rev = g.rev;
  autoT = setTimeout(() => { if (G && G.rev === rev) wantMove(ms[0].i); }, 1400);
}

function presence(prev, g) {
  g.seats.forEach((s, i) => {
    if (s.kind !== 'human' || i === me || !prev.seats[i]) return;
    if (!!s.on !== !!prev.seats[i].on && prefs.talk !== 'mine') say(`${s.name} is ${s.on ? 'back online' : 'offline. A bot plays their turns after a short wait'}.`);
  });
  if (!g.started) renderRoom(g); else { renderStrip(g); renderOthers(g); }
}

/* ---------- table screen (before the game) ---------- */
function miniBoard(id) {
  const t = theme(id), b = t.board, S = t.seats;
  const dots = R.BOARD(id).fx.map(([, type], k) => `<circle cx="${[28, 46, 10, 28, 46, 10][k % 6]}" cy="${[12, 28, 28, 44, 12, 44][k % 6]}" r="3.2" fill="${t.fx[type]}" stroke="#fff" stroke-opacity=".7" stroke-width="1"/>`).join('');
  return `<svg class="mini" viewBox="0 0 56 56" aria-hidden="true"><rect width="56" height="56" rx="11" fill="${b.edge}"/><rect width="56" height="53" rx="11" fill="${b.base}"/>
    <rect x="3" y="3" width="17" height="17" rx="4" fill="${S[0]}"/><rect x="36" y="3" width="17" height="17" rx="4" fill="${S[1]}"/><rect x="36" y="33" width="17" height="17" rx="4" fill="${S[2]}"/><rect x="3" y="33" width="17" height="17" rx="4" fill="${S[3]}"/>
    <rect x="22" y="3" width="12" height="47" rx="3" fill="${b.tile}"/><rect x="3" y="21" width="50" height="11" rx="3" fill="${b.tile}"/>${dots}</svg>`;
}

function buildBoardPick() {
  const box = $('boardPick');
  R.BOARDS.forEach(b => {
    const l = el('label');
    const r = el('input'); r.type = 'radio'; r.name = 'board'; r.value = b.id; r.dataset.key = 'board-' + b.id;
    r.onchange = () => sendOpts({ board: b.id });
    const t = el('span'); t.innerHTML = miniBoard(b.id);
    const x = el('span'); const h = el('b', '', b.name); const s = el('small', '', b.blurb);
    h.id = 'bn-' + b.id; s.id = 'bd-' + b.id;
    r.setAttribute('aria-labelledby', h.id); r.setAttribute('aria-describedby', s.id); // the name is read first, the blurb only on request
    x.append(h, s);
    l.append(r, t.firstElementChild, x);
    box.appendChild(l);
  });
}
buildBoardPick();

const sendOpts = o => { if (net) net.send({ t: 'opts', ...o }); prefs.opts = { ...prefs.opts, ...o }; savePrefs(); };
$('surprise').onclick = () => { const ids = R.BOARDS.map(b => b.id).filter(i => i !== G.board); sendOpts({ board: ids[Math.floor(Math.random() * ids.length)] }); sfx.play('tap'); };

// Rules as pick-one tiles. They are real radio buttons, so a screen reader and the arrow keys work as they always did.
const SEGS = {};
function buildSeg(host, key, title, options, onPick) {
  const fs = el('fieldset', 'seg'); fs.append(el('legend', '', title));
  const row = el('div', 'seg-opts');
  options.forEach(([v, label, ic, desc]) => {
    const l = el('label'), r = el('input');
    r.type = 'radio'; r.name = 'opt-' + key; r.value = v; r.dataset.key = `opt-${key}-${v}`;
    r.onchange = () => { onPick(v); sfx.play('tap'); };
    if (ic) l.append(r, icon(ic)); else l.append(r);
    l.append(el('span', '', label));
    row.appendChild(l);
    if (desc) { const d = el('span', 'vh', desc); d.id = `od-${key}-${v}`; r.setAttribute('aria-describedby', d.id); row.appendChild(d); }
  });
  fs.append(row); host.appendChild(fs);
  SEGS[key] = row;
}
const setSeg = (key, v) => { const r = SEGS[key].querySelector(`input[value="${v}"]`); if (r) r.checked = true; };
buildSeg($('rulesBody'), 'n', 'Tokens each', [['4', '4 tokens', 'four', 'The full game'], ['2', '2 tokens', 'sprint', 'Sprint: a much shorter game']], v => sendOpts({ n: Number(v) }));
buildSeg($('rulesBody'), 'quick', 'Leaving the yard', [['0', 'Needs a 6', 'die', 'Only a 6 brings a token out'], ['1', 'Any roll', 'out', 'Any roll brings a token out']], v => sendOpts({ quick: v === '1' }));
buildSeg($('rulesBody'), 'end', 'Getting home', [['0', 'Exact roll', 'check', 'You must roll exactly the number needed'], ['1', 'Any roll', 'home', 'Any roll that gets there finishes']], v => sendOpts({ easyEnd: v === '1' }));
buildSeg($('rulesBody'), 'safe', 'Safe squares', [['0', 'Stars protect', 'safe', 'Start squares and stars cannot be captured on'], ['1', 'Nothing safe', 'nosafe', 'Anything can be captured anywhere']], v => sendOpts({ ruthless: v === '1' }));
buildSeg($('rulesBody'), 'blocks', 'Two on a square', [['0', 'Can be hit', 'capture', 'Two tokens of a colour can be captured'], ['1', 'Make a block', 'blocks', 'Two tokens of a colour cannot be captured']], v => sendOpts({ blocks: v === '1' }));
buildSeg($('botsBody'), 'skill', 'How well they play', [['smart', 'Smart', null, 'Bots play well'], ['casual', 'Casual', null, 'Bots make mistakes']], v => sendOpts({ skill: v }));
buildSeg($('botsBody'), 'speed', 'How fast they play', [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast']], v => sendOpts({ speed: v }));

// One tap sets the board and the rules together. Anything not named keeps its current value.
const PRESETS = [
  ['Classic', 'The original rules', () => ({ board: 'classic', n: 4, quick: false, easyEnd: false, ruthless: false, blocks: false, skill: 'smart', speed: 'normal' })],
  ['Quick game', '2 tokens, any roll starts, no exact finish, fast bots', () => ({ n: 2, quick: true, easyEnd: true, ruthless: false, blocks: false, skill: 'smart', speed: 'fast' })],
  ['Chaos', 'Nothing is safe, any roll starts, a board full of tricks', () => { const t = ['neon', 'space', 'jungle', 'haunted', 'candy', 'fair']; return { board: t[Math.floor(Math.random() * t.length)], n: 4, quick: true, easyEnd: true, ruthless: true, blocks: false, speed: 'fast' }; }],
  ['Cosy', 'Candy board, casual bots, relaxed pace, pairs are blocks', () => ({ board: 'candy', n: 4, quick: false, easyEnd: false, ruthless: false, blocks: true, skill: 'casual', speed: 'relaxed' })],
  ['Sweaty', 'Smart bots and nothing is safe', () => ({ n: 4, quick: false, easyEnd: false, ruthless: true, blocks: false, skill: 'smart', speed: 'normal' })],
];
PRESETS.forEach(([name, hint, make]) => {
  const b = el('button', 'btn'); b.type = 'button';
  b.append(el('b', '', name), ' ', el('small', '', hint));
  b.onclick = () => { sendOpts(make()); sfx.play('tap'); };
  $('presets').appendChild(b);
});

function placeOpts(home) { if ($('opts').parentElement !== home) home.appendChild($('opts')); }

// what a concept looks like as a little picture
const conceptIcon = (c, boardId) => (c.kind === 'fx' ? tileSvg(c.type, boardId) : icon(c.icon));

// The legend: one chip per special square or rule on this table. In the game the chips can be tapped.
function legendInto(host, g, { tap = null, only = null } = {}) {
  host.textContent = '';
  C.legend(g).filter(c => !only || only(c)).forEach(c => {
    const b = el(tap ? 'button' : 'span', 'lg');
    if (tap) { b.type = 'button'; b.tabIndex = -1; b.onclick = () => tap(c); }
    b.dataset.id = c.id;
    b.append(conceptIcon(c, g.board), el('span', '', c.name));
    host.appendChild(b);
  });
}

function renderOpts(g) {
  keepFocus($('opts'), () => {
    const list = $('seatList'); list.textContent = '';
    for (let s = 0; s < 4; s++) {
      const seat = g.seats[s], li = el('li', s === me ? 'me' : ''); li.style.setProperty('--c', col(s)); li.style.setProperty('--ink-c', inkOn(col(s)));
      const sw = el('span'); sw.innerHTML = shapeSvg(s, 'swatch'); sw.firstElementChild.style.color = col(s);
      const kind = seat.kind === 'human' ? (s === me ? 'you' : seat.on ? 'player' : 'offline') : seat.kind === 'bot' ? 'bot' : 'nobody';
      const who = el('span', 'who'); who.append(el('span', '', seat.kind === 'off' ? 'Empty' : seat.name), el('small', '', `${R.COLORS[s]}, ${kind}`));
      const row = el('div', 'who-row'); row.append(sw.firstElementChild, who);
      li.append(row);
      if (seat.kind !== 'human') {
        const grp = el('div', 'seatsel'); grp.setAttribute('role', 'group'); grp.setAttribute('aria-label', `${R.COLORS[s]} seat`);
        [['bot', 'Bot', 'bot'], ['off', 'Empty', 'seatoff'], ['me', 'Sit here instead of me', 'person']].forEach(([v, t, ic]) => {
          const b = el('button'); b.type = 'button'; b.dataset.key = `seat-${s}-${v}`; b.setAttribute('aria-label', t);
          b.setAttribute('aria-pressed', String(v === seat.kind)); b.append(icon(ic, { cut: v === seat.kind ? col(s) : 'var(--table)' }));
          b.onclick = () => { net.send(v === 'me' ? { t: 'sit', s } : { t: 'seat', s, mode: v }); sfx.play('tap'); };
          grp.appendChild(b);
        });
        li.appendChild(grp);
      } else { const sy = el('div', 'seat-you', s === me ? 'You' : seat.on ? 'Player' : 'Offline'); sy.setAttribute('aria-hidden', 'true'); li.appendChild(sy); }
      list.appendChild(li);
    }
  }, () => { const h = $('roomH').offsetParent ? $('roomH') : $('overH'); h.focus(); });
  document.querySelectorAll('#boardPick input').forEach(r => { r.checked = r.value === g.board; });
  const pickedLabel = document.querySelector('#boardPick input:checked');
  if (pickedLabel && !$('boardPick').dataset.scrolled) { $('boardPick').dataset.scrolled = '1'; pickedLabel.parentElement.scrollIntoView({ inline: 'center', block: 'nearest' }); }
  // what is on the board that is picked, as pictures
  const bi = $('boardInfo'), bd = R.BOARD(g.board);
  bi.textContent = '';
  bi.append(el('p', '', bd.blurb));
  const lg = el('div', 'legend');
  legendInto(lg, { ...g, n: g.nextN || g.n, quick: false, easyEnd: false }, { only: c => c.kind !== 'rule' || ['combo', 'fling', 'blocks', 'ghost', 'carousel'].includes(c.id) });
  bi.append(lg);
  setSeg('n', String(g.nextN || g.n)); setSeg('quick', g.quick ? '1' : '0'); setSeg('skill', g.skill);
  setSeg('end', g.easyEnd ? '1' : '0'); setSeg('safe', g.ruthless ? '1' : '0'); setSeg('blocks', g.blocks ? '1' : '0'); setSeg('speed', g.speed);
}

function renderRoom(g) {
  const c = $('codeShow'); c.textContent = '';
  const vis = el('span', '', g.code); vis.setAttribute('aria-hidden', 'true');
  c.append(vis, el('span', 'sr', 'Game code ' + spaced(g.code)));
  placeOpts($('optsHome'));
  renderOpts(g);
  const act = g.seats.filter(s => s.kind !== 'off').length;
  $('start').disabled = act < 2;
  $('roomNote').textContent = act < 2 ? 'At least two seats must be in play.' : 'Friends can still join after the game starts. They take over from a bot.';
  $('roomSummary').textContent = T.tableLine(g);
  $('share').classList.toggle('hidden', !navigator.share);
}

$('copyLink').onclick = async () => {
  const url = `${location.origin}${location.pathname.replace(/index\.html$/, '')}?join=${code}`;
  try { await navigator.clipboard.writeText(url); say('Invite link copied.'); } catch (_) { say(`Could not copy. The code is ${spaced(code)}.`); }
  sfx.play('tap');
};
$('share').onclick = () => { try { navigator.share({ title: 'Ludo', text: `Join my Ludo game. The code is ${code}.`, url: `${location.origin}${location.pathname}?join=${code}` }); } catch (_) { /* cancelled */ } };
$('start').onclick = () => { sfx.play('tap'); net.send({ t: 'start' }); };
$('leave1').onclick = $('leave2').onclick = $('leave3').onclick = leave;
$('rematch').onclick = () => { sfx.play('tap'); net.send({ t: 'rematch' }); };

/* ---------- game screen ---------- */
function updateDie(g) {
  const s = g.rollBy ?? g.turn; // the die always wears the colour of whoever rolled it last
  const c = col(s);
  die.color(c, inkOn(c));
  die.set(g.roll, c, g.phase === 'roll');
}

// A player card: shape and name, a pip for each token (faint in the yard, solid on the board, ringed at home), and a race bar.
function pipsInto(host, g, s) {
  for (let k = 0; k < g.n; k++) {
    const pos = g.tokens[s][k];
    host.insertAdjacentHTML('beforeend', shapeSvg(s, 'pip' + (pos === 56 ? ' home' : pos >= 0 ? ' on' : '')));
  }
}

const bubbles = new Map(); // seat -> {text, at}, so a reaction bubble outlives the player cards being redrawn
function addBubble(li, s) {
  const b = bubbles.get(s);
  if (!b) return;
  const age = Date.now() - b.at;
  if (age > 2300) { bubbles.delete(s); return; }
  const n = el('span', 'bubble', b.text); n.style.animationDelay = `-${age}ms`; li.appendChild(n);
}
function renderStrip(g) {
  const ul = $('seats'); ul.textContent = '';
  g.seats.forEach((s, i) => {
    const li = el('li', 'seat' + (g.turn === i && g.phase !== 'over' ? ' turn' : '') + (s.kind === 'off' ? ' off' : '') + (s.kind === 'human' && !s.on ? ' away' : ''));
    li.style.setProperty('--c', col(i)); li.dataset.s = i;
    const av = el('div', 'av'); av.innerHTML = shapeSvg(i);
    if (s.kind === 'bot') { const k = el('span', 'kind'); k.append(icon('bot', { cut: 'var(--panel)' })); av.append(k); }
    li.append(av, el('div', 'nm', s.kind === 'off' ? 'Empty' : s.name));
    if (i === me) li.append(el('div', 'you', 'you'));
    if (s.kind !== 'off') {
      const p = el('div', 'pips'); pipsInto(p, g, i); li.append(p);
      const bar = el('div', 'race'); bar.append(el('i')); bar.firstChild.style.width = Math.round(100 * R.progress(g, i) / (56 * g.n)) + '%';
      li.append(bar);
    }
    addBubble(li, i);
    ul.appendChild(li);
  });
}

// whose turn it is and what is being waited for: two or three words
function renderTurn(g) {
  const t = $('turn'); t.textContent = '';
  if (g.phase === 'over') { t.className = 'whose'; return; }
  const s = g.turn, mine = s === me, seat = g.seats[s];
  t.className = 'whose' + (mine ? ' mine' : ''); t.style.setProperty('--c', col(s));
  const av = el('span', 'av'); av.innerHTML = shapeSvg(s);
  const text = mine ? (g.phase === 'roll' ? 'Your turn' : 'Pick a token') : seat.name;
  const hint = el('span', 'th');
  if (!mine) hint.append(seat.kind === 'bot' ? icon('bot') : icon('person'), g.phase === 'roll' ? 'rolling' : 'choosing');
  else if (R.rule(g, 'carousel')) { const e = R.carouselEvery(g), left = e - ((g.round - 1) % e); hint.append(icon('carousel'), left === 1 ? 'turns now' : `in ${left}`); }
  else hint.append(`Round ${g.round}`);
  t.append(av, el('span', 'tt', text), hint);
}

// the little pictures that say what a move does
function moveIcons(g, m) {
  const o = R.outcome(g, me, m), out = [];
  const add = (node, hot) => { if (hot) node.classList.add('hot'); out.push(node); };
  if (m.from === -1) add(icon('out'));
  if (o.caps.length) {
    add(icon('capture'), true);
    [...new Set(o.caps.map(c => c.s))].slice(0, 2).forEach(sd => { const w = el('span', 'mini-v'); w.innerHTML = shapeSvg(sd, 'shape'); w.firstElementChild.style.cssText = `color:${col(sd)};width:14px;height:14px`; out.push(w.firstElementChild); });
  }
  if (o.fx) out.push(tileSvg(o.fx.type, g.board));
  if (o.again) out.push(icon('again'));
  if (m.to === 56 || (m.to >= 51 && m.to < 56)) add(icon('home'));
  else if (!o.caps.length && !o.fx && m.to <= 50 && R.isSafe(g, R.trackIdx(me, m.to))) add(icon('safe'));
  if (!out.length) { const p = el('span', 'plain', '+' + (m.to - m.from)); out.push(p); }
  return out.slice(0, 4);
}

function renderGame(g) {
  const mineTurn = g.turn === me && g.phase !== 'over';
  $('status').textContent = statusText(g);
  renderTurn(g);
  // the roll button stays where it is for a screen reader; it only says it is not available
  const canRoll = mineTurn && g.phase === 'roll' && !pendingRoll;
  $('roll').setAttribute('aria-disabled', String(!canRoll));
  $('roll').style.setProperty('--edge', 'color-mix(in srgb, var(--accent) 45%, black)');

  const mv = mineTurn && g.phase === 'move' ? R.legal(g, me, g.roll) : [];
  const box = $('moves'), wasIn = box.contains(document.activeElement), fk = wasIn ? document.activeElement.dataset.key : null;
  box.textContent = '';
  box.hidden = !mv.length;
  document.querySelector('.dock').classList.toggle('choosing', mv.length > 0);
  box.style.setProperty('--n', String(Math.max(1, mv.length)));
  mv.forEach(m => {
    const b = el('button', 'mv'); b.type = 'button';
    b.dataset.key = 'mv' + m.i; b.setAttribute('aria-keyshortcuts', String(m.i + 1));
    b.setAttribute('aria-label', R.cap1(R.brief(g, me, m)) + '.'); // the words are for a screen reader; sighted players get pictures
    b.style.setProperty('--c', col(me)); b.style.setProperty('--ink-c', inkOn(col(me)));
    const badge = el('span', 'tk-badge'); badge.innerHTML = shapeSvg(me); badge.append(el('b', '', String(m.i + 1)));
    const fxs = el('span', 'fxs'); fxs.append(...moveIcons(g, m));
    b.append(badge, fxs);
    b.onclick = () => wantMove(m.i);
    b.onmouseenter = b.onfocus = () => board.preview(m.i);
    b.onmouseleave = b.onblur = () => board.preview(null);
    box.appendChild(b);
  });
  if (wasIn) { const same = fk && box.querySelector(`[data-key="${fk}"]`); (same || $('roll')).focus(); }
  const ul = $('myTokens'); ul.textContent = '';
  g.tokens[me].forEach((_, i) => ul.appendChild(el('li', '', R.tokenText(g, me, i))));
  renderOthers(g); renderStrip(g); renderFeed(g);
  const lg = $('log'); lg.textContent = '';
  g.log.slice(-6).reverse().forEach(l => lg.appendChild(el('li', '', T.lineFor(g, l, me))));
  renderFxList(g);
  $('tableSummary').textContent = T.tableLine(g);
  legendInto($('legend'), g, { tap: inspectConcept });
  markLegend();
}

function renderOthers(g) {
  const box = $('others');
  keepFocus(box, () => {
    box.textContent = '';
    for (let s = 0; s < 4; s++) {
      if (s === me || g.seats[s].kind === 'off') continue;
      const seat = g.seats[s], d = el('details'); d.style.setProperty('--c', col(s));
      if (openOthers.has(s)) d.open = true;
      d.addEventListener('toggle', () => { if (d.open) openOthers.add(s); else openOthers.delete(s); });
      const sm = el('summary'); sm.innerHTML = shapeSvg(s); sm.dataset.key = 'other' + s;
      sm.append(el('span', '', `${seat.name}${seat.kind === 'bot' ? ' (bot)' : ''}, ${R.COLORS[s]}.`), ' ', el('small', '', R.summary(g, s)));
      const ul = el('ul'); g.tokens[s].forEach((_, i) => ul.appendChild(el('li', '', R.tokenText(g, s, i))));
      d.append(sm, ul); box.appendChild(d);
    }
  });
}

// What just happened, as chips you read at a glance: who, the number rolled, then pictures for what it did.
function renderFeed(g) {
  const feed = $('feed'); feed.textContent = '';
  const items = [];
  g.log.slice().reverse().forEach(l => {
    const e = l.e;
    if (!e || l.k === 'sys' || l.k === 'win') return;
    const chip = el('span', 'ev'); chip.style.setProperty('--c', e.ghost || e.carousel ? 'var(--ink)' : col(l.s));
    const who = () => { const w = el('span'); w.innerHTML = shapeSvg(l.s); chip.append(w.firstElementChild); };
    const roll = n => chip.append(el('span', 'rl', String(n)));
    if (e.ghost) { chip.append(icon('ghost')); if (e.ghost.caps.length) chip.append(icon('capture')); }
    else if (e.carousel) chip.append(icon('carousel'));
    else if (e.k === 'move') {
      who(); roll(e.r);
      if (e.from === -1) chip.append(icon('out'));
      if (e.caps && e.caps.length) { chip.append(icon('capture')); [...new Set(e.caps.map(c => c.s))].slice(0, 2).forEach(sd => { const w = el('span'); w.innerHTML = shapeSvg(sd); w.firstElementChild.style.cssText = `color:${col(sd)};width:16px;height:16px`; chip.append(w.firstElementChild); }); }
      if (e.fx) chip.append(tileSvg(e.fx.type, g.board));
      if (e.landed === 56) chip.append(icon('home'));
      if (e.again && !e.win) chip.append(icon('again'));
    } else if (l.k === 'roll') {
      who(); roll(e.r);
      chip.append(icon(e.combo ? 'combo' : 'none'));
      if (e.lost) chip.append(el('span', 'x', 'x3'));
    } else return;
    items.push(chip);
  });
  items.slice(0, 7).forEach(c => feed.appendChild(c));
  if (!items.length) feed.appendChild(el('span', 'ev sys', 'Moves show up here'));
}

function renderFxList(g) {
  const ul = $('fxList'); ul.textContent = '';
  const f = T.fxLines(g), rules = R.ruleTexts(g);
  if (!f.length) ul.appendChild(el('li', '', `${R.BOARD(g.board).name} has no special squares.`));
  f.forEach(t => ul.appendChild(el('li', '', t)));
  rules.forEach(t => ul.appendChild(el('li', '', t)));
  if (f.length) ul.appendChild(el('li', '', 'Special squares work only on the shared track, and they never chain. A token sent somewhere can capture there.'));
}

function showOver(g) {
  if (overShown) return;
  overShown = true;
  const w = g.winner;
  $('overH').textContent = w === me ? 'You win!' : `${g.seats[w].name} wins`;
  $('overMsg').textContent = w === me ? 'All your tokens are home.' : `${g.seats[w].name} (${R.COLORS[w]}) got every token home.`;
  const ol = $('standings'); ol.textContent = '';
  g.seats.map((s, i) => ({ s, i })).filter(x => x.s.kind !== 'off').sort((a, b) => R.homeCount(g, b.i) - R.homeCount(g, a.i) || R.progress(g, b.i) - R.progress(g, a.i))
    .forEach(({ s, i }) => {
      const li = el('li'); li.style.setProperty('--c', col(i));
      const sh = el('span'); sh.innerHTML = shapeSvg(i);
      const p = el('span', 'pips'); pipsInto(p, g, i);
      const name = el('span', '', `${s.name}${i === me ? ' (you)' : ''}`);
      const cnt = el('span'); cnt.append(p, el('span', 'sr', `${R.homeCount(g, i)} of ${g.n} home`));
      li.append(sh.firstElementChild, name, cnt); ol.appendChild(li);
    });
  placeOpts($('overOpts')); renderOpts(g);
  $('over').classList.remove('hidden');
  requestAnimationFrame(() => $('overH').focus());
}

/* ---------- tapping a picture to see what it is ---------- */
let tipT = 0, tipId = null;
function hideTip() {
  clearTimeout(tipT); tipId = null;
  $('tip').hidden = true;
  board.highlight(null);
  markLegend();
}
function markLegend() { document.querySelectorAll('#legend .lg').forEach(b => b.classList.toggle('on', b.dataset.id === tipId)); }
function inspectConcept(c) {
  if (!G) return;
  if (tipId === c.id) { hideTip(); sfx.play('tap'); return; }
  clearTimeout(tipT);
  tipId = c.id;
  const tip = $('tip'); tip.textContent = '';
  const txt = el('div'); txt.append(el('b', '', c.name), el('span', '', c.long));
  const x = el('button', '', '×'); x.type = 'button'; x.tabIndex = -1; x.onclick = hideTip;
  tip.append(conceptIcon(c, G.board), txt, x);
  tip.hidden = false;
  board.highlight(c.kind === 'fx' ? c.type : c.kind === 'safe' ? 'safe' : null);
  markLegend(); sfx.play('tap');
  tipT = setTimeout(hideTip, 9000);
}
function inspectOnBoard({ kind, type }) {
  if (!G || !G.started) return;
  const c = kind === 'fx' ? C.specials(G).find(x => x.type === type) : C.safety(G);
  if (c) inspectConcept(c);
}
$('tip').addEventListener('click', e => { if (e.target === $('tip')) hideTip(); });

/* ---------- the rules sheet ---------- */
const seenGuides = JSON.parse(ls.get('ludo_guides') || '{}');
const rememberGuide = g => { seenGuides[C.guideKey(g)] = 1; ls.set('ludo_guides', JSON.stringify(seenGuides)); };
let guideAuto = false, guideDue = false;

function fillGuide(g) {
  const b = R.BOARD(g.board);
  const head = $('guideHead'); head.textContent = '';
  const m = el('span'); m.innerHTML = miniBoard(g.board);
  const t = el('div'); const h = el('h2', '', b.name); h.id = 'guideH'; t.append(h, el('p', '', b.blurb));
  head.append(m.firstElementChild, t);
  const body = $('guideBody'); body.textContent = '';
  const items = C.legend(g);
  body.append(el('h3', '', 'On this table'));
  const grid = el('div', 'gc-grid');
  items.forEach(c => { const d = el('div', 'gc'); const tx = el('div'); tx.append(el('b', '', c.name), el('span', '', c.short)); d.append(conceptIcon(c, g.board), tx); grid.appendChild(d); });
  body.append(grid);
  if (items.some(c => c.type === 'dip')) {
    body.append(el('h3', '', `${R.fxName(g, 'dip')} can give`));
    const line = el('div', 'dipline');
    C.DIP_ICONS.forEach(([t, label]) => { const sp = el('span'); sp.append(t === 'none' ? icon('none') : tileSvg(t, g.board), label); line.appendChild(sp); });
    body.append(line);
  }
  body.append(el('h3', '', 'The basics'));
  const ul = el('ul', 'basics');
  C.basics(g).forEach(([ic, text]) => { const li = el('li'); li.append(icon(ic), el('span', '', text)); ul.appendChild(li); });
  body.append(ul);
  $('guide').setAttribute('aria-labelledby', 'guideH');
}

// auto: shown by itself at the start of a new setup. It does not take focus or block anything, so a screen reader is not interrupted.
function openGuide(g, auto = false) {
  if (!g || $('guide').open) return;
  fillGuide(g);
  guideAuto = auto;
  hideTip();
  if (auto) { const keep = document.activeElement; $('guide').show(); if (keep && keep !== document.body) keep.focus({ preventScroll: true }); else document.activeElement.blur(); $('guide').scrollTop = 0; $('guideShade').hidden = false; rememberGuide(g); }
  else { $('guide').showModal(); $('guide').scrollTop = 0; }
  sfx.play('tap');
}
function closeGuide() {
  if ($('guide').open) $('guide').close();
  $('guideShade').hidden = true; guideAuto = false;
}
$('guideBtn').onclick = () => (G ? ($('guide').open ? closeGuide() : openGuide(G)) : null);
$('guideOk').onclick = closeGuide;
$('guideShade').onclick = closeGuide;
$('guide').addEventListener('close', () => { $('guideShade').hidden = true; guideAuto = false; });
document.addEventListener('keydown', e => {
  if (!$('guide').open || !guideAuto) return;
  if (e.key === 'Escape' || ((e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body)) { e.preventDefault(); closeGuide(); }
});

/* ---------- actions ---------- */
function wantRoll() {
  if (!G || !net || G.phase === 'over') return;
  if (G.turn !== me) { sfx.play('error'); say(`It is ${G.seats[G.turn].name}'s turn.`); return; }
  if (G.phase === 'move') {
    // R once more: play the only move, or hear the choices again
    const ms = R.legal(G, me, G.roll);
    if (ms.length === 1) { wantMove(ms[0].i); return; }
    say(`You rolled ${G.roll}. Choose. ${T.choices(G, me).join(' ')}`);
    return;
  }
  if (pendingRoll) return;
  pendingRoll = true; spinning = true;
  const c = col(me);
  die.color(c, inkOn(c)); die.spin(c);
  setRolling(true);
  sfx.play('rattle', { force: true }); sfx.buzz(8);
  $('roll').setAttribute('aria-disabled', 'true');
  net.send({ t: 'roll' });
  setTimeout(() => {
    if (pendingRoll) { pendingRoll = false; spinning = false; setRolling(false); updateDie(G); renderGame(G); say('The roll did not go through. Try again.'); }
  }, 6000);
}

function wantMove(i) {
  if (!G || !net || pendingMove) return;
  if (G.phase === 'over') return;
  if (G.turn !== me) { sfx.play('error'); say(`It is ${G.seats[G.turn].name}'s turn.`); return; }
  if (G.phase !== 'move') { sfx.play('error'); say('Roll the dice first.'); return; }
  if (i >= G.n) { sfx.play('error'); say(`There is no token ${i + 1} at this table. You have ${G.n}.`); return; }
  const offered = R.legal(G, me, G.roll);
  if (!offered.some(m => m.i === i) && G.tokens[me][i] === -1) { const y = offered.find(m => m.from === -1); if (y) i = y.i; } // yard tokens are all the same
  if (!offered.some(m => m.i === i)) {
    sfx.play('error');
    const why = G.stuck && G.stuck[me][i] > 0 ? 'is stuck' : G.tokens[me][i] === 56 ? 'is already home' : 'cannot move with this roll';
    say(`Token ${i + 1} ${why}. ${T.choices(G, me).join(' ')}`);
    return;
  }
  pendingMove = true;
  clearTimeout(autoT);
  board.preview(null);
  net.send({ t: 'move', i });
  setTimeout(() => { pendingMove = false; }, 4000);
}

document.querySelector('.roll-ic').append(icon('die', { color: 'currentColor' }));
$('roll').onclick = wantRoll;
$('die').addEventListener('click', wantRoll);

// Keys that answer questions. Each gives a sentence or two, spoken at once and shown under the Ask button.
const ASKERS = {
  s: () => T.statusLine(G, me), t: () => T.tokensLine(G, me), d: () => T.dangerLine(G, me), c: () => T.chancesLine(G, me),
  o: () => T.othersLine(G, me), p: () => T.standingsLine(G, me), l: () => T.lastLine(G, me), x: () => T.squaresLine(G),
  g: () => T.tableLine(G), a: () => lastSaid || 'Nothing said yet.',
};
function answer(text) {
  say(text);
  $('answer').textContent = text;
}
function ask(k) { if (G && ASKERS[k]) answer(ASKERS[k]()); }

const SPEECH = { follow: 'Follow along. A short sentence for every move.', calm: 'Summary. Quiet until it is your turn.', mine: 'Quiet. Only what involves you.' };
document.addEventListener('keydown', e => {
  if (e.repeat || e.target.matches('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey || $('settings').open || ($('guide').open && !guideAuto) || !prefs.keys) return;
  if ($('game').classList.contains('hidden') || !G) return;
  const dm = /^(Digit|Numpad)([1-4])$/.exec(e.code);
  if (dm && e.shiftKey) { e.preventDefault(); answer(T.tokenDetail(G, me, Number(dm[2]) - 1)); return; }
  if (dm) { wantMove(Number(dm[2]) - 1); return; }
  if (e.key === '?' || (e.key === '/' && e.shiftKey)) { e.preventDefault(); answer(T.keysLine()); return; }
  if (e.shiftKey) return;
  const k = e.key.toLowerCase();
  if (k === 'r') wantRoll();
  else if (ASKERS[k]) ask(k);
  else if (k === 'm') $('soundBtn').click();
  else if (k === 'v') {
    const order = ['follow', 'calm', 'mine'];
    prefs.talk = order[(order.indexOf(prefs.talk) + 1) % 3]; savePrefs(); applyPrefs();
    say('Speech: ' + SPEECH[prefs.talk]);
  }
});

{
  const box = $('ask');
  T.ASK_KEYS.forEach(([k, label, what]) => {
    const b = el('button', 'btn'); b.type = 'button'; b.setAttribute('aria-keyshortcuts', k.toUpperCase());
    b.setAttribute('aria-label', `${label}: ${what}`);
    const t = el('span', '', label), kb = el('kbd', '', k.toUpperCase()); kb.setAttribute('aria-hidden', 'true');
    b.append(t, kb);
    b.onclick = () => ask(k);
    box.appendChild(b);
  });
  const kl = $('keyList');
  [['R', 'Roll the dice. When you have only one move, R plays it.'], ['1 to 4', 'Play that token.'], ['Shift and 1 to 4', 'Describe that token: where it is, what could hit it, what is ahead.'],
    ...T.ASK_KEYS.map(([k, , what]) => [k.toUpperCase(), what.charAt(0).toUpperCase() + what.slice(1) + '.']),
    ['M', 'Sound on or off.'], ['V', 'Change how much is spoken: calm, play by play, or quiet.'], ['?', 'List the keys.']]
    .forEach(([k, d]) => { const li = el('li'); li.append(el('b', '', k + ': '), d); kl.appendChild(li); });
}

/* ---------- reactions ---------- */
Object.entries(REACTIONS).forEach(([k, text]) => {
  const b = el('button', 'btn'); b.type = 'button';
  const e = el('span', '', emoji[k] + ' '); e.setAttribute('aria-hidden', 'true');
  b.append(e, document.createTextNode(text));
  b.onclick = () => { const now = Date.now(); if (now - lastReact < 700) return; lastReact = now; net && net.send({ t: 'react', e: k }); };
  $('reacts').appendChild(b);
});

function onReact({ s, e }) {
  if (!G) return;
  sfx.play('react');
  bubbles.set(s, { text: `${emoji[e]} ${REACTIONS[e]}`, at: Date.now() });
  const li = $('seats').querySelector(`[data-s="${s}"]`);
  if (li) { li.querySelectorAll('.bubble').forEach(x => x.remove()); addBubble(li, s); }
  if (prefs.talk === 'follow' || s === me) narrate(`${G.seats[s].name}: ${REACTIONS[e]}`);
}

/* ---------- playing events with sound and motion ---------- */
async function playRoll(g, ev, alive) {
  const c = col(ev.s), ink = inkOn(c), mine = ev.s === me && spinning;
  spinning = false;
  die.color(c, ink);
  setRolling(true);
  if (!mine) sfx.play('rattle');
  await die.land(ev.r, c, mine ? 560 : 720);
  if (!alive()) return;
  setRolling(false);
  sfx.play('land', { value: ev.r }); sfx.buzz(12);
  if (ev.lost) { sfx.play('lost3'); banner('Three sixes!', c, ink); }
  else if (ev.none) { sfx.play('nomove'); banner('No move', c, ink); }
  else if (ev.combo) { sfx.play('combo'); banner('Combo!', c, ink); }
  else if (ev.r === 6) { sfx.play('six'); banner('Six!', c, ink); }
}

// What to shout when a token lands on a special square.
function fxBanner(g, fx) {
  const nm = R.fxName(g, fx.type);
  if (fx.unknown) return nm + '!';
  if (fx.type === 'dip') return ['Back 5!', 'Stuck!', 'A dud!', 'Forward 5!', 'Free roll!', 'Portal!'][fx.dip - 1];
  return { stick: 'Stuck!', bonus: 'Free roll!', swap: 'Swap!' }[fx.how] || nm + '!';
}

function endBanner(g, ev) {
  if (ev.end.ghost && ev.end.ghost.caps.length) banner('The ghost got one!', '#8f7bd6', '#ffffff');
  if (ev.end.carousel) banner('Carousel!', theme(curBoard).fx.bonus, inkOn(theme(curBoard).fx.bonus));
}

function passCue(g, ev) {
  if (g.phase === 'over' || ev.next === undefined || ev.next === ev.s) return;
  if (g.turn === me) { sfx.play('yourTurn'); sfx.buzz(30); die.nudge(); }
  else sfx.play('turn', { seat: g.turn, pan: g.turn === 0 || g.turn === 3 ? -0.5 : 0.5 });
}

async function playEvent(g, prev, ev, anim) {
  const ep = ++evEpoch, alive = () => ep === evEpoch;
  switch (ev.k) {
    case 'start': sfx.play('start'); banner('Go!'); break;
    case 'reset': sfx.play('start'); banner('Round two!'); break;
    case 'join': if (ev.s !== me) sfx.play('join'); break;
    case 'leave': sfx.play('leave'); break;
    case 'opts': case 'seat': sfx.play('tap'); break;
    case 'roll':
      await playRoll(g, ev, alive);
      if (!alive()) return;
      if (ev.end) { await anim; if (!alive()) return; endBanner(g, ev); }
      if (ev.none || ev.lost) { await sleep(450); if (alive()) passCue(g, ev); }
      break;
    case 'move': {
      await anim;
      if (!alive()) return;
      const c = col(ev.s), ink = inkOn(c);
      if (ev.win) {
        sfx.play(ev.s === me ? 'win' : 'lose'); sfx.buzz([40, 40, 40, 40, 90]);
        fx.celebrate(theme(curBoard).seats.concat([theme(curBoard).ui.accent]));
        banner(ev.s === me ? 'You win!' : `${g.seats[ev.s].name} wins!`, c, ink);
        await sleep(1400); if (G && G.phase === 'over') showOver(G); // even if a join or a leave has come in since
        return;
      }
      if (ev.caps && ev.caps.length) banner(ev.caps.some(x => x.to >= 0) ? 'Flung!' : 'Sent home!', c, ink);
      else if (ev.fx) { const fc = theme(curBoard).fx[ev.fx.type]; banner(fxBanner(g, ev.fx), fc, inkOn(fc)); }
      else if (ev.to === 56) banner('Home!', c, ink);
      if (ev.end) { await sleep(ev.caps && ev.caps.length || ev.fx ? 900 : 0); if (alive()) endBanner(g, ev); }
      passCue(g, ev);
      break;
    }
    default: break;
  }
}

/* ---------- start screen ---------- */
$('name').value = prefs.name || '';
$('joinCode').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('join').click(); });
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') $('create').click(); });
const remember = () => { prefs.name = $('name').value.trim(); savePrefs(); };

$('create').onclick = () => { lobbyErr(''); remember(); solo = false; madeHere = true; createTries = 0; sfx.play('tap'); connect(genCode(), true); };
$('solo').onclick = () => { lobbyErr(''); remember(); solo = true; madeHere = true; createTries = 0; sfx.play('tap'); connect(genCode(), true); };
$('join').onclick = () => {
  lobbyErr(''); remember(); solo = false; madeHere = false;
  const c = $('joinCode').value.trim().toUpperCase();
  if (c.length !== 4) { lobbyErr('Enter the 4 letter code.'); return; }
  sfx.play('tap'); connect(c, false);
};
$('offline').onclick = () => { lobbyErr(''); $('offlineRow').classList.add('hidden'); remember(); solo = true; madeHere = true; connect(genCode(), true, true); };

heroDie.set(6, 'var(--s1)');
heroDie.color('var(--s1)', 'var(--s1-ink)');
let heroN = 0;
$('heroDie').addEventListener('click', async () => {
  const v = 1 + Math.floor(Math.random() * 6), c = col(heroN++ % 4);
  sfx.play('rattle');
  heroDie.color(c, inkOn(c));
  await heroDie.land(v, c);
  sfx.play('land', { value: v });
  if (v === 6) sfx.play('six');
});

function boot() {
  applyPrefs();
  setTheme('classic');
  const params = new URLSearchParams(location.search);
  const join = (params.get('join') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const savedCode = ss.get('ludo_code'), mode = ss.get('ludo_mode');
  show('lobby');
  if (params.has('offline')) { solo = true; madeHere = true; connect(genCode(), true, true); return; }
  if (join) {
    $('joinCode').value = join;
    if (savedCode === join && mode === 'remote') { connect(join, false); return; }
    say(`Invite for game ${spaced(join)}. Enter your name, then choose Join game.`);
    $('name').focus();
    return;
  }
  if (savedCode && mode === 'remote' && prefs.name) { connect(savedCode, false); return; }
  say('Ludo ready. Enter your name, then create or join a game, or play against bots. Once the game starts, press the question mark key to hear the keys.');
}
boot();

// A way to feed the page made-up states when testing on this computer. It does not exist on the real site.
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') window.__ludo = { feed: (g, seat) => onState(g, seat), get G() { return G; }, board };
