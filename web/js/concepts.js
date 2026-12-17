// What a player needs to know about a table, as short pieces: each has a name, a few words, one sentence and a
// picture (named here, drawn in glyphs.js). No DOM, so the legend, the rules sheet and the table screen share it,
// and the tests can check it. Wording is deliberately short: the picture does most of the talking.
import * as R from './rules.js';

// What each special square does, in a few words and in one sentence.
export const FX_SHORT = {
  boost: 'Jump ahead 3', slip: 'Slide back 3', warp: 'Zap to the far side', swap: 'Swap with the leader',
  bonus: 'Roll again', stick: 'Stuck for a turn', dip: 'Anything can happen',
};
export const FX_LONG = {
  boost: 'Land here and you shoot 3 squares forward.',
  slip: 'Land here and you slide 3 squares back.',
  warp: 'Land here and you are flung to the matching portal on the opposite side of the board.',
  swap: 'Land here and you trade places with the opponent token that has gone furthest.',
  bonus: 'Land here and you get another turn.',
  stick: 'Land here and this token cannot move on your next turn.',
  dip: 'A die decides: back 5, stuck, nothing, forward 5, roll again, or a portal.',
};

// what a lucky dip can do, in the order of the die: [icon, label]
export const DIP_ICONS = [['slip', 'Back 5'], ['stick', 'Stuck'], ['none', 'Nothing'], ['boost', 'Forward 5'], ['bonus', 'Roll again'], ['warp', 'Portal']];

const squaresOf = (g, type) => { const out = []; for (let i = 0; i < 52; i++) if (R.fxAt(g.board, i) === type) out.push(i); return out; };

// the special squares of a board: [{id, type, name, short, long, squares}]
export function specials(g) {
  const b = R.BOARD(g.board), seen = [];
  b.fx.forEach(([, t]) => { if (!seen.includes(t)) seen.push(t); });
  return seen.map(t => ({ id: 'fx-' + t, kind: 'fx', type: t, name: R.fxName(g, t), short: FX_SHORT[t], long: FX_LONG[t], squares: squaresOf(g, t) }));
}

// board rules and table rules that are not plain Ludo: [{id, kind, icon, name, short, long}]
export function rules(g) {
  const r = R.BOARD(g.board).rules, out = [];
  const add = (id, icon, name, short, long) => out.push({ id, kind: 'rule', icon, name, short, long });
  if (r.combo) add('combo', 'combo', 'Combo', 'Same number twice = bonus turn', 'Roll the same number twice in a row and you get a bonus turn.');
  if (r.fling) add('fling', 'fling', 'Slingshot', 'Captured tokens are flung', 'A captured token is flung across the board instead of going to its yard. Capturing a rookie can help it.');
  if (r.blocks || g.blocks) add('blocks', 'blocks', r.blocks ? 'Gumdrops' : 'Blocks', 'Pairs cannot be captured', 'Two tokens of one colour on a square can never be captured.');
  if (r.ghost) add('ghost', 'ghost', 'The ghost', 'Sends home what it lands on', 'Once a round the ghost drifts 1 to 6 squares and sends home any token where it stops, unless that square is safe.');
  if (r.carousel) add('carousel', 'carousel', 'Carousel', `Swaps progress every ${R.carouselEvery(g)} rounds`, `Every ${R.carouselEvery(g)} rounds each player's tokens jump to where the player before them had theirs.`);
  if (g.quick) add('quick', 'out', 'Easy start', 'Any roll leaves the yard', 'Any roll brings a token out of the yard, not just a 6.');
  if (g.easyEnd) add('easyEnd', 'home', 'Easy finish', 'Any roll that gets home', 'No exact roll needed: any roll that reaches home finishes.');
  if (g.n === 2) add('sprint', 'sprint', 'Sprint', '2 tokens each', 'Each player has only 2 tokens, so a game is much shorter.');
  return out;
}

// the safe squares, or the lack of them: always the first thing in the legend
export function safety(g) {
  return g.ruthless
    ? { id: 'safe', kind: 'safe', icon: 'nosafe', name: 'Nothing safe', short: 'Any token can be captured', long: 'The stars and start squares do not protect anyone at this table.' }
    : { id: 'safe', kind: 'safe', icon: 'safe', name: 'Safe', short: 'Stars and starts protect', long: 'A token on a star or on any start square cannot be captured.' };
}

// everything for the always-there legend strip, in order
export const legend = g => [safety(g), ...specials(g), ...rules(g)];

// the five things that are true on every board, as a short list [icon, text]
export function basics(g) {
  return [
    ['die', g.quick ? 'Any roll brings a token out of the yard.' : 'Roll a 6 to bring a token out of the yard.'],
    ['again', 'A 6, a capture, or getting home gives another turn. Three 6s in a row lose it.'],
    ['capture', 'Land on a rival token to send it back to its yard.'],
    [g.ruthless ? 'nosafe' : 'safe', g.ruthless ? 'Nothing is safe at this table.' : 'Stars and start squares are safe.'],
    ['alert', 'A red ! on your token means a rival could capture it next turn.'],
    ['home', g.easyEnd ? `Get all ${g.n} tokens home. Any roll that reaches home finishes.` : `Get all ${g.n} tokens home. You need the exact roll to finish.`],
  ];
}

// Is this table different enough from plain Ludo that the rules sheet should open by itself?
export const needsGuide = g => g.board !== 'classic' || !!(g.quick || g.easyEnd || g.ruthless || g.blocks) || g.n !== 4;
// The sheet is shown once for each setup, so a second game on the same board does not nag.
export const guideKey = g => [g.board, g.n, +!!g.quick, +!!g.easyEnd, +!!g.ruthless, +!!g.blocks].join('-');
