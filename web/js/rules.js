// Ludo rules and text, shared by the browser, the room server and the tests.
// Four seats, clockwise from the top left: 0 Red, 1 Yellow, 2 Blue, 3 Green.
// A token's position: -1 in the yard, 0..50 on the shared track, 51..55 in its home column, 56 home.

export const START = [0, 13, 26, 39];
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const COLORS = ['Red', 'Yellow', 'Blue', 'Green'];

// [row, col] of the 52 squares of the shared track, clockwise from Red's start square.
export const TRACK = [[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]];

// [row, col] of step k (0..4) of a seat's home column.
export const HOME_COL = [k => [7, 1 + k], k => [1 + k, 7], k => [7, 13 - k], k => [13 - k, 7]];

// [x, y] of the four yard slots of each seat, in board squares.
export const YARD = [
  [[1.5, 1.5], [4.5, 1.5], [1.5, 4.5], [4.5, 4.5]],
  [[10.5, 1.5], [13.5, 1.5], [10.5, 4.5], [13.5, 4.5]],
  [[10.5, 10.5], [13.5, 10.5], [10.5, 13.5], [13.5, 13.5]],
  [[1.5, 10.5], [4.5, 10.5], [1.5, 13.5], [4.5, 13.5]],
];

export const clone = o => JSON.parse(JSON.stringify(o));
export const trackIdx = (p, pos) => (START[p] + pos) % 52;

// Special squares come as [offset, kind] inside one quarter of the track (0..12) and are repeated in all four
// quarters, so every colour meets the same tricks at the same points of its journey. All of them happen by
// themselves when a token lands: nobody has to choose anything.
//   boost  jump 3 squares ahead.            slip  slide 3 back.
//   warp   jump to the portal on the opposite side of the board.
//   swap   trade places with the opponent token that has travelled furthest.
//   bonus  another turn.                    stick the token cannot move on its owner's next turn.
//   dip    a lucky dip: the server rolls a die and one of the six things in DIP happens.
// Offsets 0 and 8 are safe squares and 12 is the square before a start, so none of them is used.
export const BOOST = 3, SLIP = 3;
export const DIP = [
  { how: 'slip', amt: 5, text: 'a bad one, back 5 squares' },
  { how: 'stick', text: 'a sticky one, stuck for a turn' },
  { how: 'none', text: 'a dud, nothing happens' },
  { how: 'boost', amt: 5, text: 'a lucky one, forward 5 squares' },
  { how: 'bonus', text: 'a lucky one, a free roll' },
  { how: 'warp', text: 'a portal to the other side of the board' },
];

// Board rules, on top of the squares:
//   combo     rolling the same number twice in a row earns a bonus turn.
//   fling     a captured token is thrown to the opposite side of the board instead of going to its yard.
//   blocks    two tokens of one colour on a square can never be captured.
//   ghost     a ghost drifts round the track once a round and sends home whatever it lands on.
//   carousel  every few rounds each player's progress passes to the next player.
export const BOARDS = [
  { id: 'classic', name: 'Classic Cloth', voice: 'wood', fx: [], rules: {},
    blurb: 'The original. No tricks, only dice and nerve.', names: {} },
  { id: 'neon', name: 'Neon Arcade', voice: 'chip', fx: [[3, 'boost'], [6, 'warp'], [10, 'bonus']], rules: { combo: 1 },
    blurb: 'Turbo pads, portals and coin squares. Roll the same number twice in a row for a combo and a bonus turn.',
    names: { boost: 'Turbo pad', warp: 'Portal', bonus: 'Coin' } },
  { id: 'space', name: 'Wormhole Station', voice: 'glass', fx: [[3, 'warp'], [6, 'boost'], [9, 'warp']], rules: { fling: 1 },
    blurb: 'Wormholes and thrusters. A captured token is slung across to the far side of the board instead of going home, so capturing a rookie can help them.',
    names: { boost: 'Thruster', warp: 'Wormhole' } },
  { id: 'candy', name: 'Candy Kingdom', voice: 'pluck', fx: [[2, 'stick'], [4, 'boost'], [6, 'stick'], [9, 'bonus'], [11, 'boost']], rules: { blocks: 1 },
    blurb: 'Sugar rushes and free lollipop rolls, but sticky syrup glues a token for a turn. Two of a colour stick together and cannot be captured.',
    names: { boost: 'Sugar rush', stick: 'Sticky syrup', bonus: 'Lollipop' } },
  { id: 'jungle', name: 'Banana Run', voice: 'bongo', fx: [[2, 'slip'], [4, 'boost'], [6, 'dip'], [9, 'swap'], [11, 'slip']], rules: {},
    blurb: 'Banana peels, a vine to swing on, coconuts that can do anything, and a monkey that swaps you with the leader.',
    names: { boost: 'Vine swing', slip: 'Banana peel', dip: 'Coconut', swap: 'Monkey' } },
  { id: 'haunted', name: 'Haunted Manor', voice: 'spooky', fx: [[2, 'warp'], [4, 'stick'], [6, 'slip'], [10, 'slip']], rules: { ghost: 1 },
    blurb: 'Secret passages, trapdoors and cobwebs, and a ghost that drifts round the track every round and sends home whoever it lands on.',
    names: { slip: 'Trapdoor', warp: 'Secret passage', stick: 'Cobweb' } },
  { id: 'fair', name: 'Funfair Carousel', voice: 'fair', fx: [[2, 'bonus'], [4, 'swap'], [6, 'dip'], [10, 'bonus']], rules: { carousel: 1 },
    blurb: 'Free rides, bumper cars that swap you with the leader, a prize wheel, and a carousel that passes everyone\'s progress to the next player every ten rounds.',
    names: { bonus: 'Free ride', swap: 'Bumper cars', dip: 'Prize wheel' } },
];
export const BOARD = id => BOARDS.find(b => b.id === id) || BOARDS[0];
const FX_MAP = {};
for (const b of BOARDS) {
  const m = new Array(52).fill(null);
  for (const [k, t] of b.fx) for (let q = 0; q < 4; q++) m[k + 13 * q] = t;
  FX_MAP[b.id] = m;
}
export const fxAt = (boardId, idx) => (FX_MAP[boardId] || FX_MAP.classic)[idx];
export const FX_WORDS = { boost: 'Boost pad', slip: 'Slip square', warp: 'Portal', swap: 'Swap square', bonus: 'Free roll square', stick: 'Glue', dip: 'Lucky dip' };
export const fxName = (g, t) => BOARD(g.board).names[t] || FX_WORDS[t];
export const fxHow = {
  boost: `jumps ${BOOST} squares ahead`,
  slip: `slides ${SLIP} squares back`,
  warp: 'is flung to the portal on the opposite side of the board',
  swap: 'trades places with the opponent token that has travelled furthest',
  bonus: 'earns another turn',
  stick: 'is stuck and cannot move on its owner\'s next turn',
  dip: 'gets a surprise: back 5, stuck, nothing, forward 5, a free roll or a portal, chosen by a die',
};

export const rule = (g, k) => !!BOARD(g.board).rules[k];
export const blocksOn = g => !!g.blocks || rule(g, 'blocks');
export const carouselEvery = g => (g.n === 2 ? 6 : 10);
export const ruleTexts = g => {
  const r = BOARD(g.board).rules, out = [];
  if (r.combo) out.push('Combo: roll the same number twice in a row and you get a bonus turn.');
  if (r.fling) out.push('Slingshot: a captured token is flung to the opposite side of the board instead of going to its yard. Capturing a token that has not travelled far can help it.');
  if (r.blocks) out.push('Gumdrops: two tokens of one colour on a square can never be captured.');
  if (r.ghost) out.push('The ghost: at the end of every round it drifts 1 to 6 squares along the track, and any token on the square where it stops goes home, unless that square is safe.');
  if (r.carousel) out.push(`Carousel: after every ${carouselEvery(g)} rounds, each player's progress passes to the next player. You keep your colour, but your tokens jump to where the player before you had theirs.`);
  return out;
};

// Safe squares protect, unless the table is set to "nothing is safe".
export const isSafe = (g, idx) => !g.ruthless && SAFE.has(idx);

export function sq(p, pos, g) {
  const i = trackIdx(p, pos);
  return 'square ' + (i + 1) + ((g ? isSafe(g, i) : SAFE.has(i)) ? ' (safe)' : '');
}

// Moves a seat can make with roll r. Only one yard token is offered, since they are all the same.
// A token that is glued stays put.
export function legal(g, p, r) {
  const out = [];
  let yardDone = false;
  g.tokens[p].forEach((pos, i) => {
    if (g.stuck && g.stuck[p][i] > 0) return;
    if (pos === -1) {
      if ((r === 6 || g.quick) && !yardDone) { yardDone = true; out.push({ i, from: pos, to: 0 }); }
    } else if (pos < 56 && (pos + r <= 56 || g.easyEnd)) out.push({ i, from: pos, to: Math.min(pos + r, 56) });
  });
  return out;
}

// Where a captured token of seat s, which stood on pos, ends up: -1 for its yard, or a square on the far side of
// the board on a board where captures are flung.
export function victimDest(g, s, pos) {
  if (!rule(g, 'fling')) return -1;
  const np = (((trackIdx(s, pos) + 26) % 52) - START[s] + 52) % 52;
  return np <= 50 ? np : -1;
}

// Opponent tokens a landing on `to` would capture: [{s, j, to}] where `to` is where each one goes.
// Safe squares and home columns never capture.
export function capturesAt(g, p, to) {
  if (to < 0 || to > 50) return [];
  const idx = trackIdx(p, to);
  if (isSafe(g, idx)) return [];
  const hit = [];
  for (let o = 0; o < 4; o++) {
    if (o === p) continue;
    const here = [];
    g.tokens[o].forEach((pos, j) => { if (pos >= 0 && pos <= 50 && trackIdx(o, pos) === idx) here.push({ s: o, j, to: victimDest(g, o, pos) }); });
    if (blocksOn(g) && here.length >= 2) continue; // two of a colour on one square are a block
    hit.push(...here);
  }
  return hit;
}

export const seatName = (g, s) => g.seats[s].name;
const who = (g, s, me) => (s === me ? 'You' : seatName(g, s));
const poss = (g, s, me) => (s === me ? 'your' : `${seatName(g, s)}'s`);

// "Chip's token 2 and your tokens 1 and 3"
export function capWho(g, caps, me = -1) {
  const by = {};
  caps.forEach(c => { (by[c.s] = by[c.s] || []).push(c.j + 1); });
  const nums = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  return Object.keys(by).map(s => `${poss(g, +s, me)} token${by[s].length > 1 ? 's' : ''} ${nums(by[s])}`).join(' and ');
}
export const capText = (g, caps) => capWho(g, caps, -1);

// The opponent token that a swap would trade places with from square `pos` of seat p, or null.
function swapPartner(g, p, pos) {
  const idx = trackIdx(p, pos);
  let best = null;
  for (let o = 0; o < 4; o++) {
    if (o === p || g.seats[o].kind === 'off') continue;
    g.tokens[o].forEach((q, j) => {
      if (q < 0 || q > 50 || trackIdx(o, q) === idx) return;
      if (!best || q > best.q) best = { s: o, j, q };
    });
  }
  if (!best) return null;
  const bi = trackIdx(best.s, best.q);
  const mine = (bi - START[p] + 52) % 52, theirs = (idx - START[best.s] + 52) % 52;
  if (mine > 50 || theirs > 50) return null;
  return { ...best, mine, theirs };
}

function applyFx(g, p, pos, how, amt) {
  const idx = trackIdx(p, pos);
  if (how === 'boost') { const d = amt || BOOST; return { to: pos + d <= 50 ? pos + d : pos }; }
  if (how === 'slip') return { to: Math.max(pos - (amt || SLIP), 0) };
  if (how === 'warp') return { to: (((idx + 26) % 52) - START[p] + 52) % 52 };
  if (how === 'bonus') return { to: pos, again: true };
  if (how === 'stick') return { to: pos, stuck: true };
  if (how === 'swap') {
    const w = swapPartner(g, p, pos);
    return w ? { to: w.mine, with: { s: w.s, j: w.j, from: w.q, to: w.theirs } } : { to: pos };
  }
  return { to: pos };
}

// What happens when seat p makes move m: captures where it lands, then the square's trick, then captures where the
// trick leaves it. Tricks never chain. `dip` is the number the server rolled for a lucky dip; the page never
// knows it in advance, so a preview of a lucky dip says "anything can happen".
// Returns {to, landed, fx:{type, how, from, to, with?, dip?, unknown?}|null, caps, again, stuck}.
export function outcome(g, p, m, dip) {
  const caps = capturesAt(g, p, m.to);
  let to = m.to, fx = null, again = false, stuck = false;
  if (m.to >= 0 && m.to <= 50) {
    const type = fxAt(g.board, trackIdx(p, m.to));
    if (type) {
      let how = type, amt = 0;
      if (type === 'dip') {
        if (dip === undefined) fx = { type, how: null, from: m.to, to: m.to, unknown: true };
        else { const d = DIP[dip - 1]; how = d.how; amt = d.amt || 0; }
      }
      if (!fx) {
        const r = applyFx(g, p, m.to, how, amt);
        if (r.to !== m.to || r.again || r.stuck || r.with || type === 'dip' || how === 'swap') {
          fx = { type, how, from: m.to, to: r.to };
          if (type === 'dip') fx.dip = dip;
          if (r.with) fx.with = r.with;
          to = r.to; again = !!r.again; stuck = !!r.stuck;
          if (r.to !== m.to) caps.push(...capturesAt(g, p, r.to).filter(c => !(r.with && c.s === r.with.s && c.j === r.with.j)));
        }
      }
    }
  }
  return { to, landed: m.to, fx, caps, again, stuck };
}

// "turbo pad, on to square 21" / "coconut, a lucky one, forward 5 squares, on to square 21"
export function fxPhrase(g, p, fx, me = -1) {
  const nm = fxName(g, fx.type).toLowerCase();
  if (fx.unknown) return `a ${nm}, where anything can happen`;
  const how = fx.how, lead = fx.type === 'dip' ? `${nm}, ${DIP[fx.dip - 1].text}` : nm;
  const moved = fx.to !== fx.from;
  if (how === 'swap') return fx.with ? `${lead}, swapping with ${poss(g, fx.with.s, me)} token ${fx.with.j + 1}, to ${sq(p, fx.to, g)}` : `${lead}, but nobody is on the track to swap with`;
  if (how === 'bonus') return `${lead}, a free roll`;
  if (how === 'stick') return `${lead}, stuck for a turn`;
  if (how === 'none') return lead;
  if (!moved) return `${lead}, but it stays put`;
  if (how === 'warp') return `${lead}, across to ${sq(p, fx.to, g)}`;
  if (how === 'slip') return `${lead}, back to ${sq(p, fx.to, g)}`;
  return `${lead}, on to ${sq(p, fx.to, g)}`;
}

const flung = (g, caps, me) => {
  const f = caps.filter(c => c.to >= 0);
  if (!f.length) return '';
  return ', and ' + f.map(c => `${poss(g, c.s, me)} token ${c.j + 1} is flung to ${sq(c.s, c.to, g)}`).join(', ');
};

// What one move did, as a sentence from the point of view of seat `me` (-1 for the log, which names everyone).
// With `roll` it starts with the number rolled.
// With `short` it is the running commentary for other players: "Chip rolled 4, token 2 to square 18."
export function moveSentence(g, ev, me = -1, withRoll = false, short = false) {
  const t = ev.i + 1, name = who(g, ev.s, me);
  if (short) {
    let s = `${name} rolled ${ev.r}, `;
    if (ev.from === -1) s += `token ${t} out onto ${sq(ev.s, 0, g)}`;
    else if (ev.landed === 56) s += `token ${t} home`;
    else if (ev.landed >= 51) s += `token ${t} into the home column`;
    else s += `token ${t} to ${sq(ev.s, ev.landed, g)}`;
    if (ev.fx) s += `, then ${fxPhrase(g, ev.s, ev.fx, me)}`;
    if (ev.caps && ev.caps.length) s += `, capturing ${capWho(g, ev.caps, me)}` + flung(g, ev.caps, me);
    if (ev.again && !ev.win) s += ev.s === me ? ', roll again' : ', rolls again';
    return s + '.';
  }
  const lead = withRoll ? `${name} rolled ${ev.r} and ` : `${name} `;
  let s;
  if (ev.from === -1) s = `${lead}brought token ${t} out onto ${sq(ev.s, 0, g)}`;
  else if (ev.landed === 56) s = `${lead}got token ${t} home`;
  else if (ev.landed >= 51) s = `${lead}moved token ${t} into the home column, step ${ev.landed - 50} of 5`;
  else s = `${lead}moved token ${t} to ${sq(ev.s, ev.landed, g)}`;
  if (ev.fx) s += `, then ${fxPhrase(g, ev.s, ev.fx, me)}`;
  if (ev.caps && ev.caps.length) s += `, capturing ${capWho(g, ev.caps, me)}` + flung(g, ev.caps, me);
  if (ev.again && !ev.win) s += ev.s === me ? ', and roll again' : ', and rolls again';
  return s + '.';
}

export function ghostSentence(g, end, me = -1) {
  const gh = end.ghost;
  const to = 'square ' + (gh.to + 1);
  if (!gh.caps.length) return `The ghost drifts to ${to}.`;
  return `The ghost drifts to ${to} and sends home ${capWho(g, gh.caps, me)}.`;
}

// What choosing a move would do, before it is made. Used on the move buttons and when listing the choices.
export function brief(g, p, m) {
  const t = m.i + 1, o = outcome(g, p, m);
  let s;
  if (m.from === -1) s = `token ${t} out of the yard onto ${sq(p, 0, g)}`;
  else if (m.to === 56) s = `token ${t} home`;
  else if (m.to >= 51) s = `token ${t} into the home column, step ${m.to - 50} of 5`;
  else s = `token ${t} to ${sq(p, m.to, g)}`;
  if (o.fx) s += `, then ${fxPhrase(g, p, o.fx)}`;
  if (o.caps.length) s += `, capturing ${capText(g, o.caps)}`;
  return s;
}
export const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);

export function tokenText(g, p, i) {
  const pos = g.tokens[p][i], t = 'Token ' + (i + 1);
  const glued = g.stuck && g.stuck[p][i] > 0 ? ' Stuck for a turn.' : '';
  if (pos === -1) return t + ': in the yard.';
  if (pos === 56) return t + ': home.';
  if (pos >= 51) return `${t}: in home column, step ${pos - 50} of 5. ${56 - pos} to go.${glued}`;
  return `${t}: on ${sq(p, pos, g)}. ${pos} steps travelled, ${56 - pos} to go.${glued}`;
}

export const homeCount = (g, p) => g.tokens[p].filter(x => x === 56).length;
export const progress = (g, p) => g.tokens[p].reduce((a, x) => a + Math.max(x, 0), 0);

export function summary(g, p) {
  const home = homeCount(g, p), yard = g.tokens[p].filter(x => x === -1).length;
  const board = g.tokens[p].length - home - yard;
  return `${home} home, ${board} on the board, ${yard} in the yard`;
}
