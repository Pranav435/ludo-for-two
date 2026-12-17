// Everything the game says out loud, as plain sentences from the point of view of one seat ("me").
// No DOM here, so the room, the page and the tests can all use it. The page decides when to speak; this decides what.
//
// Calm speech is built on one idea: while other players move, say nothing. When it becomes your turn, give one short
// summary of what mattered. Your own roll and move are answered at once. Everything else is on request, by key.
import * as R from './rules.js';

export const lst = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const ord = n => ['first', 'second', 'third', 'fourth'][n] || `${n + 1}th`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const nameOf = (g, s, me) => (s === me ? 'You' : R.seatName(g, s) + (g.seats[s].kind === 'bot' ? '' : ''));
const poss = (g, s, me) => (s === me ? 'your' : `${R.seatName(g, s)}'s`);
export const activeSeats = g => g.seats.map((s, i) => (s.kind === 'off' ? -1 : i)).filter(i => i >= 0);
const sqs = (p, pos, g) => `square ${R.trackIdx(p, pos) + 1}${R.isSafe(g, R.trackIdx(p, pos)) ? ', safe' : ''}`;

/* ---------- what is happening ---------- */

export function statusText(g, me) {
  if (!g.started) return 'Waiting to start.';
  if (g.phase === 'over') return g.winner === me ? 'You win!' : `${g.seats[g.winner].name} wins.`;
  if (g.turn === me) return g.phase === 'roll' ? 'Your turn. Roll the dice.' : `You rolled ${g.roll}. Choose a token to move.`;
  const w = g.seats[g.turn], n = w.name + (w.kind === 'bot' ? ' (bot)' : '');
  return g.phase === 'roll' ? `${n} is rolling.` : `${n} rolled ${g.roll} and is choosing.`;
}

export function boardNote(g, me) {
  const out = [];
  if (R.rule(g, 'ghost') && g.ghost !== null && g.ghost !== undefined) out.push(`The ghost is on square ${g.ghost + 1}.`);
  if (R.rule(g, 'carousel')) {
    const e = R.carouselEvery(g), left = e - ((g.round - 1) % e);
    out.push(left === 1 ? 'The carousel turns at the end of this round.' : `The carousel turns in ${left} rounds.`);
  }
  return out.join(' ');
}

// 'S': where things stand
export function statusLine(g, me) {
  if (!g.started) return 'The game has not started.';
  const out = [`Round ${g.round}.`, statusText(g, me)];
  if (me >= 0 && g.phase !== 'over') out.push(`You have ${R.summary(g, me)}.`);
  const note = boardNote(g, me);
  if (note) out.push(note);
  return out.join(' ');
}

// What the move buttons would do, as a list of sentences.
export function choices(g, me) {
  return R.legal(g, me, g.roll).map(m => R.cap1(R.brief(g, me, m)) + '.');
}

// Spoken straight after I roll.
export function rollLine(g, me, hint) {
  const ev = g.ev;
  if (ev.lost) return 'You rolled a 6 for the third time in a row. Turn lost.';
  if (ev.none) {
    const glued = ev.glued || [];
    return `You rolled ${ev.r}. No move.` + (glued.length ? ` Token ${glued.map(i => i + 1).join(' and ')} ${glued.length > 1 ? 'are' : 'is'} stuck.` : '');
  }
  const ms = R.legal(g, me, g.roll);
  const pre = ev.combo ? `Combo! You rolled ${ev.r} twice in a row, so you roll again after this move. ` : `You rolled ${ev.r}. `;
  if (ms.length === 1) return pre + `Only one move. ${R.cap1(R.brief(g, me, ms[0]))}.` + (hint ? ' Press R to play it.' : '');
  return pre + 'Choose. ' + choices(g, me).join(' ') + (hint ? ' Press the token number.' : '');
}

const carouselLine = (g, me) => (me >= 0 && g.seats[me].kind !== 'off'
  ? `Carousel! Every player's progress passes to the next player. You now have ${R.summary(g, me)}.`
  : 'Carousel! Every player\'s progress passes to the next player.');

// The round-end things (ghost, carousel) that came with an event.
export function endLines(g, ev, me) {
  const out = [];
  if (!ev.end) return out;
  if (ev.end.ghost) out.push(R.ghostSentence(g, ev.end, me));
  if (ev.end.carousel) out.push(carouselLine(g, me));
  return out;
}

// One log entry as a sentence for seat me.
export function lineFor(g, l, me) {
  const e = l.e;
  if (e) {
    if (e.ghost) return R.ghostSentence(g, { ghost: e.ghost }, me);
    if (e.carousel) return carouselLine(g, me);
    if (e.k === 'move') return R.moveSentence(g, e, me);
  }
  return l.t;
}

// What I say right after my own move: the move, then whatever the end of the round did.
export function ownMove(g, me) {
  const ev = g.ev;
  const out = [R.moveSentence(g, ev, me)];
  if (ev.win) out.push('You win!');
  out.push(...endLines(g, ev, me));
  return out.join(' ');
}

const kind = l => {
  if (l.k === 'cap' || l.k === 'carousel' || l.k === 'win' || l.k === 'sys') return 'hot';
  if (l.k === 'move') return l.e && (l.e.fx || l.e.landed === 56) ? 'hot' : 'plain';
  if (l.k === 'roll') return l.e && l.e.lost ? 'hot' : 'skip';
  return 'skip';
};

// Close to the user: my tokens captured, or something that changes the whole game.
const touchesMe = (l, me) => (l.v || []).includes(me) || l.k === 'carousel' || l.k === 'win' || l.k === 'sys';

// One summary of what other players did, for the moment my turn comes round.
export function digest(g, lines, me, quiet = false) {
  const hot = [], plain = [];
  for (const l of lines) {
    if (l.s === me && l.k !== 'sys') continue;
    const c = kind(l);
    if (c === 'hot' && (!quiet || touchesMe(l, me))) hot.push(l);
    else if (c === 'plain' && !quiet) plain.push(l);
  }
  // keep the four that matter most (a win, my tokens, the carousel, the ghost, then the rest, newest first), said in the order they happened
  const rank = l => (l.k === 'win' ? 0 : (l.v || []).includes(me) ? 1 : l.k === 'carousel' ? 2 : l.e && l.e.ghost ? 3 : 4);
  const keep = hot.map((l, i) => ({ l, i })).sort((a, b) => rank(a.l) - rank(b.l) || b.i - a.i).slice(0, 4).sort((a, b) => a.i - b.i);
  const out = keep.map(x => lineFor(g, x.l, me));
  if (hot.length > 4) out.push(`${hot.length - 4} older things happened too.`);
  if (plain.length && plain.length <= 2) out.push(...plain.map(l => lineFor(g, l, me)));
  else if (plain.length) {
    const who = [...new Set(plain.map(l => g.seats[l.s].name))];
    out.push(`${lst(who)} played.`);
  }
  return out.join(' ');
}

// My tokens that the ghost could reach next round.
export function ghostWarn(g, me) {
  if (!R.rule(g, 'ghost') || g.ghost === null || g.ghost === undefined || me < 0) return '';
  const hits = [];
  g.tokens[me].forEach((pos, i) => {
    if (pos < 0 || pos > 50) return;
    const idx = R.trackIdx(me, pos), d = (idx - g.ghost + 52) % 52;
    if (d >= 1 && d <= 6 && !R.isSafe(g, idx)) hits.push(`token ${i + 1} is ${plural(d, 'square')} ahead of it`);
  });
  return hits.length ? `Careful, the ghost is on square ${g.ghost + 1}: ${lst(hits)}.` : '';
}

// Which of my tokens could be hit before I move again, by a player or the ghost.
function atRisk(g, me) {
  const out = [];
  g.tokens[me].forEach((pos, i) => { if (pos >= 0 && pos <= 50) { const a = dangerFor(g, me, pos); if (a && a.length) out.push(i + 1); } });
  return out;
}

// The same, 0-based, for the page to draw a warning on those tokens.
export const atRiskIdx = (g, me) => (me < 0 ? [] : atRisk(g, me).map(n => n - 1));

// Said when my turn begins: short, and it warns me about danger because that changes what I will do.
export function yourTurn(g, me, hint) {
  const out = ['Your turn.'];
  const r = atRisk(g, me);
  if (r.length) out.push(r.length === 1 ? `Token ${r[0]} is in danger.` : `Tokens ${lst(r.map(String))} are in danger.`);
  if (hint) out.push('Press R, or choose Roll the dice.');
  return out.join(' ');
}

// At the start of a game: what is special about this board, in one go.
export function boardIntro(g) {
  const b = R.BOARD(g.board);
  return b.fx.length || Object.keys(b.rules).length ? `${b.name}. ${b.blurb} Press X for the details.` : `${b.name}. No tricks.`;
}

// One new log entry as a spoken item for the running commentary: {t, hot, who}. `hot` ones survive when the speech has to catch up.
export function followItem(g, l, me) {
  const e = l.e;
  if (l.s === me && l.k !== 'sys') return null;                // my own things are answered when I do them
  if (e && e.k === 'move') return { t: R.moveSentence(g, e, me, true, true), hot: !!(e.caps && e.caps.length) || !!e.fx || e.landed === 56, who: R.seatName(g, e.s) };
  if (l.k === 'roll' && e) {
    const nm = R.seatName(g, l.s);
    if (e.lost) return { t: `${nm} rolled a 6 for the third time and loses the turn.`, hot: true };
    if (e.none) return { t: `${nm} rolled ${e.r}, no move.`, hot: false, who: nm };
    if (e.combo) return { t: `Combo! ${nm} rolled ${e.r} twice in a row.`, hot: true };
  }
  if (e && e.ghost) return { t: R.ghostSentence(g, { ghost: e.ghost }, me), hot: e.ghost.caps.length > 0 };
  if (e && e.carousel) return { t: carouselLine(g, me), hot: true };
  if (l.k === 'win' || l.k === 'sys') return { t: l.t, hot: true };
  return null;
}

/* ---------- answers to keys ---------- */

// 'T': my tokens
export function tokensLine(g, me) {
  if (me < 0) return '';
  const t = g.tokens[me], out = [];
  const yard = t.filter(x => x === -1).length, home = t.filter(x => x === 56).length;
  const bits = [];
  if (home) bits.push(`${home} home`);
  if (yard) bits.push(`${yard} in the yard`);
  if (bits.length) out.push(`${lst(bits)}.`);
  t.forEach((pos, i) => {
    if (pos < 0 || pos === 56) return;
    const glue = g.stuck && g.stuck[me][i] > 0 ? ', stuck' : '';
    if (pos >= 51) out.push(`Token ${i + 1}: home column, ${56 - pos} to go${glue}.`);
    else out.push(`Token ${i + 1}: ${sqs(me, pos, g)}, ${56 - pos} to go${glue}.`);
  });
  return out.join(' ');
}

// opponent tokens that could land on square idx with one roll: [{s, j, d}]
function attackers(g, me, idx) {
  const out = [];
  for (let o = 0; o < 4; o++) {
    if (o === me || g.seats[o].kind === 'off') continue;
    g.tokens[o].forEach((q, j) => {
      if (q < 0 || q > 50) return;
      const d = (idx - R.trackIdx(o, q) + 52) % 52;
      if (d >= 1 && d <= 6 && q + d <= 50) out.push({ s: o, j, d });
    });
  }
  return out.sort((a, b) => a.d - b.d);
}

const dangerFor = (g, me, pos) => {
  const idx = R.trackIdx(me, pos);
  if (R.isSafe(g, idx)) return null;
  // two of my tokens on one square are a block where blocks are on: nothing can capture them
  if (R.blocksOn(g) && g.tokens[me].filter(q => q >= 0 && q <= 50 && R.trackIdx(me, q) === idx).length >= 2) return null;
  const a = attackers(g, me, idx).map(x => `${poss(g, x.s, me)} token ${x.j + 1} is ${x.d} behind`);
  if (g.ghost !== null && g.ghost !== undefined) { const d = (idx - g.ghost + 52) % 52; if (d >= 1 && d <= 6) a.push(`the ghost is ${d} behind`); }
  return a;
};

// 'D': what could hit me
export function dangerLine(g, me) {
  if (me < 0) return '';
  const out = [];
  g.tokens[me].forEach((pos, i) => {
    if (pos < 0 || pos > 50) return;
    const a = dangerFor(g, me, pos);
    if (a && a.length) out.push(`Token ${i + 1} on ${sqs(me, pos, g)}: ${lst(a)}.`);
  });
  return out.length ? `In danger. ${out.join(' ')}` : 'None of your tokens is in danger.';
}

// 'C': what I could capture
export function chancesLine(g, me) {
  if (me < 0) return '';
  const out = [];
  g.tokens[me].forEach((pos, i) => {
    if (pos < 0 || pos > 50 || (g.stuck && g.stuck[me][i] > 0)) return;
    for (let d = 1; d <= 6 && pos + d <= 50; d++) {
      const c = R.capturesAt(g, me, pos + d);
      if (c.length) out.push(`token ${i + 1} captures ${R.capText(g, c)} with a ${d}`);
    }
  });
  return out.length ? `Chances: ${lst(out)}.` : 'No captures within reach.';
}

// Shift and a number: one token in detail
export function tokenDetail(g, me, i) {
  if (me < 0 || i < 0 || i >= g.n) return `You have no token ${i + 1} at this table.`;
  const pos = g.tokens[me][i], t = `Token ${i + 1}`;
  if (pos === -1) return `${t} is in the yard. ${g.quick ? 'Any roll brings it out.' : 'A 6 brings it out.'}`;
  if (pos === 56) return `${t} is home.`;
  const glue = g.stuck && g.stuck[me][i] > 0 ? ' It is stuck and cannot move on your next turn.' : '';
  if (pos >= 51) return `${t} is in your home column, step ${pos - 50} of 5. ${g.easyEnd ? `Any roll of ${56 - pos} or more finishes.` : `An exact ${56 - pos} finishes.`}${glue}`;
  const out = [`${t} is on ${sqs(me, pos, g)}. ${pos} steps travelled, ${56 - pos} to go.${glue}`];
  const danger = dangerFor(g, me, pos);
  if (danger && danger.length) out.push(`Danger: ${lst(danger)}.`);
  const ahead = [];
  for (let d = 1; d <= 12 && pos + d <= 50; d++) {
    const idx = R.trackIdx(me, pos + d), t2 = R.fxAt(g.board, idx);
    if (t2 && !ahead.some(a => a.startsWith(R.fxName(g, t2)))) ahead.push(`${R.fxName(g, t2)} ${plural(d, 'square')} ahead`);
    for (let o = 0; o < 4; o++) {
      if (o === me) continue;
      g.tokens[o].forEach((q, j) => { if (q >= 0 && q <= 50 && R.trackIdx(o, q) === idx) ahead.push(`${poss(g, o, me)} token ${j + 1} ${plural(d, 'square')} ahead`); });
    }
  }
  for (let d = 1; d <= 12 && pos + d <= 50; d++) {
    if (R.isSafe(g, R.trackIdx(me, pos + d))) { ahead.push(`a safe square ${plural(d, 'square')} ahead`); break; }
  }
  if (pos <= 50 && 51 - pos <= 12) ahead.push(`your home column ${plural(51 - pos, 'square')} ahead`);
  if (ahead.length) out.push(`Ahead: ${lst(ahead)}.`);
  return out.join(' ');
}

// 'O': the other players
export function othersLine(g, me) {
  const out = [];
  for (const s of activeSeats(g)) {
    if (s === me) continue;
    const seat = g.seats[s];
    const on = g.tokens[s].map((q, j) => ({ q, j })).filter(x => x.q >= 0 && x.q <= 50).sort((a, b) => b.q - a.q);
    const far = on.length ? ` Furthest on ${sqs(s, on[0].q, g)}.` : '';
    out.push(`${seat.name}${seat.kind === 'bot' ? ' (bot)' : seat.on === false ? ' (away)' : ''}, ${R.COLORS[s]}: ${R.summary(g, s)}.${far}`);
  }
  return out.join(' ');
}

// 'P': the race
export function standingsLine(g, me) {
  const rows = activeSeats(g).map(s => ({ s, steps: R.progress(g, s), home: R.homeCount(g, s) }))
    .sort((a, b) => b.steps - a.steps);
  const rank = rows.findIndex(r => r.s === me);
  const say = r => `${r.s === me ? 'you' : g.seats[r.s].name} ${r.steps} steps${r.home ? `, ${r.home} home` : ''}`;
  const head = rank >= 0 ? `You are ${ord(rank)} of ${rows.length}. ` : '';
  return `${head}${lst(rows.map(say))}. Each token needs 56 steps.`;
}

// 'L': the last few things that happened
export function lastLine(g, me, k = 4) {
  const lines = g.log.filter(l => l.k !== 'sys' || g.started).slice(-k);
  if (!lines.length) return 'Nothing has happened yet.';
  return lines.map(l => lineFor(g, l, me)).join(' ');
}

// special squares on this board, one sentence each
export function fxLines(g) {
  const b = R.BOARD(g.board), types = [...new Set(b.fx.map(f => f[1]))];
  const out = [];
  types.forEach(t => {
    const sq = []; for (let i = 0; i < 52; i++) if (R.fxAt(g.board, i) === t) sq.push(i + 1);
    out.push(`${R.fxName(g, t)}, on squares ${sq.join(', ')}: a token that lands there ${R.fxHow[t]}.`);
  });
  return out;
}

// 'X': the special squares and rules of this board
export function squaresLine(g) {
  const b = R.BOARD(g.board);
  const out = [`${b.name}.`];
  const f = fxLines(g);
  if (!f.length) out.push('No special squares.');
  out.push(...f);
  out.push(...R.ruleTexts(g));
  if (f.length) out.push('Special squares work only on the shared track, and they never chain.');
  return out.join(' ');
}

// 'G': the table settings
export function tableLine(g) {
  return `This table: ${R.BOARD(g.board).name} board, ${g.n} tokens each, ${g.quick ? 'any roll leaves the yard' : 'a 6 leaves the yard'}, ${g.easyEnd ? 'any roll that gets home finishes' : 'an exact roll finishes'}, ${g.ruthless ? 'nothing is safe' : 'safe squares protect'}, ${g.blocks ? 'two tokens of a colour make a block' : 'no blocks'}. Bots are ${g.skill} and ${g.speed}.`;
}

/* ---------- the keys ---------- */

// [key, name for the button, what it does]
export const ASK_KEYS = [
  ['s', 'Status', 'where things stand'],
  ['t', 'My tokens', 'where each of your tokens is'],
  ['d', 'Danger', 'which of your tokens could be captured'],
  ['c', 'Chances', 'what you could capture'],
  ['o', 'Other players', 'how the others are doing'],
  ['p', 'Race', 'who is ahead'],
  ['l', 'Last moves', 'the last few things that happened'],
  ['x', 'Special squares', 'the special squares and rules of this board'],
  ['g', 'Table rules', 'the settings of this table'],
  ['a', 'Say again', 'the last thing said'],
];

export const keysLine = () => 'R rolls, and plays the only move when there is just one. 1 to 4 plays that token. Shift and 1 to 4 describes that token. '
  + ASK_KEYS.map(([k, , d]) => `${k.toUpperCase()}, ${d}`).join('. ') + '. M turns sound on or off. V changes how much I talk. Question mark lists the keys.';
