import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../web/js/engine.js';
import * as R from '../web/js/rules.js';
import * as T from '../web/js/talk.js';

const fresh = (board = 'classic', extra = {}) => { const g = E.newGame('ABCD', 'host', 'Pranav'); g.board = board; Object.assign(g, extra); E.start(g); return g; };
const nm = (g, s) => g.seats[s].name;

test('while others play, a digest says only what matters and never repeats my own moves', () => {
  const g = fresh();
  g.tokens[0] = [10, -1, -1, -1]; g.tokens[1] = [20, 8, -1, -1];
  g.turn = 0; g.phase = 'roll';
  E.roll(g, 0, 4); E.move(g, 0, 0);                         // my own move
  E.roll(g, 1, 3); E.move(g, 1, 0);                         // a plain move by Yellow
  E.roll(g, 2, 2);                                           // Blue: no move
  const lines = g.log.slice(-4);
  const d = T.digest(g, lines, 0);
  assert.ok(!d.includes('You moved'));
  assert.ok(d.includes(`${nm(g, 1)} moved token 1`));
  assert.ok(!d.includes('No move'));
});

test('more than two plain moves collapse into one sentence', () => {
  const g = fresh();
  g.tokens[1] = [20, 8, -1, -1]; g.tokens[2] = [5, -1, -1, -1]; g.tokens[3] = [7, -1, -1, -1];
  g.turn = 1; g.phase = 'roll';
  for (const s of [1, 2, 3]) { E.roll(g, s, 2); E.move(g, s, 0); }
  const d = T.digest(g, g.log.slice(-3), 0);
  assert.equal(d, `${nm(g, 1)}, ${nm(g, 2)} and ${nm(g, 3)} played.`);
});

test('a capture of my token comes first and is spoken in the second person', () => {
  const g = fresh();
  g.tokens[0] = [17, -1, -1, -1]; g.tokens[1] = [10, 20, -1, -1];
  g.turn = 1; g.phase = 'roll';
  E.roll(g, 1, 4); E.move(g, 1, 0);                          // Yellow idx 23? no: pos 14 = idx 27. Use a real hit below
  g.tokens[1] = [4, -1, -1, -1]; g.tokens[0] = [17 + 0, -1, -1, -1];
  g.turn = 1; g.phase = 'roll';
  const before = g.logN;
  E.roll(g, 1, 6); E.move(g, 1, 0);                          // 4 + 6 = 10: idx 23, not Red's square
  const g2 = fresh(); g2.tokens[0] = [30, -1, -1, -1]; g2.tokens[1] = [17, -1, -1, -1]; g2.turn = 1; g2.phase = 'roll';
  // Yellow pos 17 is idx 30, which is Red pos 30; Yellow moves 0 steps, so set Yellow to land on Red: pos 15 + 2
  g2.tokens[1] = [15, -1, -1, -1];
  E.roll(g2, 1, 2); E.move(g2, 1, 0);
  const d = T.digest(g2, g2.log.slice(-1), 0);
  assert.match(d, /capturing your token 1/);
  void before;
});

test('quiet mode keeps only what touches me', () => {
  const g = fresh();
  g.tokens[0] = [30, -1, -1, -1]; g.tokens[1] = [15, 20, -1, -1]; g.turn = 1; g.phase = 'roll';
  E.roll(g, 1, 2); E.move(g, 1, 0);                          // captures Red
  g.tokens[2] = [5, -1, -1, -1]; E.roll(g, 2, 3); E.move(g, 2, 0);
  const lines = g.log.slice(-3);
  assert.match(T.digest(g, lines, 0, true), /capturing your token 1/);
  assert.ok(!T.digest(g, lines, 0, true).includes(`${nm(g, 2)} moved`));
});

test('my roll is answered with the choices, one short sentence each', () => {
  const g = fresh();
  g.tokens[0] = [10, 20, -1, -1];
  E.roll(g, 0, 3);
  const t = T.rollLine(g, 0, true);
  assert.match(t, /^You rolled 3\. Choose\. Token 1 to square 14 \(safe\)\. Token 2 to square 24\./);
  assert.match(t, /Press the token number\.$/);
  assert.equal(T.rollLine(g, 0, false).includes('Press'), false);
  const h = fresh(); h.tokens[0] = [10, -1, -1, -1];
  E.roll(h, 0, 3);
  assert.match(T.rollLine(h, 0, true), /^You rolled 3\. Only one move\. Token 1 to square 14 \(safe\)\. Press R to play it\.$/);
  const n = fresh(); E.roll(n, 0, 3);
  assert.equal(T.rollLine(n, 0, true), 'You rolled 3. No move.');
});

test('a combo is announced when I roll it', () => {
  const g = fresh('neon'); g.tokens[0] = [15, 30, -1, -1];
  E.roll(g, 0, 3); E.move(g, 0, 0); for (const s of [1, 2, 3]) E.roll(g, s, 2);
  E.roll(g, 0, 3);
  assert.match(T.rollLine(g, 0, false), /^Combo! You rolled 3 twice in a row, so you roll again after this move\./);
});

test('my move says what happened, then what the end of the round did', () => {
  const g = fresh('haunted'); g.ruthless = true;
  g.tokens[1][0] = 9; g.turn = 3; g.phase = 'roll';
  g.tokens[3] = [5, -1, -1, -1]; g.ghost = 20;
  E.roll(g, 3, 2, () => 2);
  E.move(g, 3, 0, () => 2);                                   // Green moves, the round ends, the ghost lands on square 23
  const t = T.ownMove(g, 3);
  assert.match(t, /^You moved token 1 to square 47\./);
  assert.match(t, /The ghost drifts to square 23 and sends home .*token 1\.$/);
});

test('the carousel tells me what I now have', () => {
  const g = fresh('fair');
  g.tokens = [[5, -1, -1, -1], [7, 8, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]];
  g.round = 10; g.turn = 3; E.roll(g, 3, 2, () => 1);
  assert.match(T.endLines(g, g.ev, 1)[0], /Carousel! .* You now have 0 home, 1 on the board, 3 in the yard\./);
});

test('the answers to keys are right on a built position', () => {
  const g = fresh('haunted');
  g.tokens[0] = [14, 30, -1, -1]; g.tokens[1] = [4, 41, -1, -1]; g.tokens[2] = [10, -1, -1, -1]; g.ghost = 28; g.stuck[0][1] = 1;
  g.turn = 0; g.phase = 'roll';
  assert.match(T.statusLine(g, 0), /^Round 1\. Your turn\. Roll the dice\. You have 0 home, 2 on the board, 2 in the yard\. The ghost is on square 29\.$/);
  assert.equal(T.tokensLine(g, 0), '2 in the yard. Token 1: square 15, 42 to go. Token 2: square 31, 26 to go, stuck.');
  assert.match(T.dangerLine(g, 0), /^In danger\. Token 2 on square 31: the ghost is 2 behind\.$/);
  assert.equal(T.chancesLine(g, 0), `Chances: token 1 captures ${nm(g, 1)}'s token 1 with a 3.`);
  assert.match(T.standingsLine(g, 0), /^You are second of 4\./);
  assert.match(T.tokenDetail(g, 0, 1), /stuck and cannot move on your next turn/);
  assert.match(T.tokenDetail(g, 0, 2), /in the yard\. A 6 brings it out\.$/);
  assert.match(T.tokenDetail(g, 0, 3), /^Token 4 is in the yard/);
  assert.match(T.squaresLine(g), /^Haunted Manor\. Secret passage, on squares 3, 16, 29, 42/);
  assert.match(T.ghostWarn(g, 0), /^Careful, the ghost is on square 29: token 2 is 2 squares ahead of it\.$/);
  assert.equal(T.ghostWarn(fresh('classic'), 0), '');
});

test('the keys: one letter each, none clash with the fixed ones, all listed in the help line', () => {
  const ks = T.ASK_KEYS.map(k => k[0]);
  assert.equal(new Set(ks).size, ks.length);
  for (const k of ks) { assert.match(k, /^[a-z]$/); assert.ok(!['r', 'm', 'v'].includes(k)); }
  const line = T.keysLine();
  for (const k of ks) assert.ok(line.includes(k.toUpperCase() + ','), k);
  assert.ok(line.includes('Shift and 1 to 4') && line.includes('Question mark'));
});

test('every answer is a clean sentence on every board in the middle of real games', () => {
  for (const b of R.BOARDS) {
    const g = fresh(b.id); let steps = 0;
    while (g.phase !== 'over' && steps++ < 600) {
      const s = g.turn;
      if (g.phase === 'roll') E.roll(g, s, E.d6()); else E.move(g, s, E.botMove(g, s));
      if (steps % 7) continue;
      for (const me of [0, 1, 2, 3]) {
        const all = [T.statusLine(g, me), T.tokensLine(g, me), T.dangerLine(g, me), T.chancesLine(g, me), T.othersLine(g, me), T.standingsLine(g, me), T.lastLine(g, me), T.squaresLine(g), T.tableLine(g),
          T.digest(g, g.log, me), T.ghostWarn(g, me), ...[0, 1, 2, 3].map(i => T.tokenDetail(g, me, i))];
        if (g.phase === 'move' && g.turn === me) all.push(T.rollLine(g, me, true), ...T.choices(g, me));
        for (const t of all) { assert.equal(typeof t, 'string'); assert.ok(!/undefined|NaN|\[object|null/.test(t), `${b.id}: ${t}`); }
        assert.ok(T.statusLine(g, me).length > 5);
      }
      for (const l of g.log) assert.ok(T.lineFor(g, l, 0).length > 3);
    }
  }
});

test('a digest of many things keeps the ones that matter, not the oldest', () => {
  const g = fresh('classic');
  const mk = (k, t, extra = {}) => ({ k, t, s: 1, ...extra });
  const lines = [];
  for (let i = 0; i < 5; i++) lines.push(mk('cap', `Chip captured Pixel's token ${i + 1}.`, { v: [2], e: { k: 'move', s: 1, i: 0, from: 3, landed: 4, to: 4, r: 1, caps: [{ s: 2, j: i, to: -1 }] } }));
  lines.push(mk('cap', 'Chip captured Pranav.', { v: [0], e: { k: 'move', s: 1, i: 0, from: 3, landed: 4, to: 4, r: 1, caps: [{ s: 0, j: 2, to: -1 }] } }));
  lines.push({ k: 'win', t: `${nm(g, 1)} wins!`, s: 1 });
  const d = T.digest(g, lines, 0);
  assert.match(d, /capturing your token 3/);
  assert.match(d, /wins!/);
  assert.match(d, /older things happened too\./);
  assert.ok(d.indexOf('capturing your token 3') < d.indexOf('wins!'));   // still in the order they happened
});

test('when nothing can move, a glued token is named', () => {
  const g = fresh('candy');
  g.tokens[0] = [20, -1, -1, -1]; g.stuck[0][0] = 1;
  E.roll(g, 0, 3);
  assert.equal(T.rollLine(g, 0, true), 'You rolled 3. No move. Token 1 is stuck.');
});

test('follow along: every other player move is one short sentence, mine are left to my own answers', () => {
  const g = fresh('classic');
  g.tokens[0] = [15, -1, -1, -1]; g.tokens[1] = [-1, -1, -1, -1];
  g.turn = 1; g.phase = 'roll';
  E.roll(g, 1, 6); E.move(g, 1, 0);                                   // Yellow brings a token out, rolls again
  const l = g.log.at(-1);
  assert.deepEqual(T.followItem(g, l, 0), { t: `${nm(g, 1)} rolled 6, token 1 out onto square 14 (safe), rolls again.`, hot: false, who: nm(g, 1) });
  assert.equal(T.followItem(g, l, 1), null);                          // Yellow's own move is answered when Yellow plays it
  const n = fresh('classic'); n.turn = 2; n.phase = 'roll';
  E.roll(n, 2, 3);                                                     // Blue has nothing to move
  const none = T.followItem(n, n.log.at(-1), 0);
  assert.equal(none.t, `${nm(n, 2)} rolled 3, no move.`);
  assert.equal(none.hot, false);
});

test('follow along: captures, tricks and home are marked as the ones to keep', () => {
  const g = fresh('classic');
  g.tokens[0] = [30, -1, -1, -1]; g.tokens[1] = [15, -1, -1, -1]; g.turn = 1; g.phase = 'roll';
  E.roll(g, 1, 2); E.move(g, 1, 0);
  const it = T.followItem(g, g.log.at(-1), 0);
  assert.equal(it.t, `${nm(g, 1)} rolled 2, token 1 to square 31, capturing your token 1, rolls again.`);
  assert.equal(it.hot, true);
  const h = fresh('classic'); h.tokens[1] = [54, -1, -1, -1]; h.turn = 1; h.phase = 'roll';
  E.roll(h, 1, 2); E.move(h, 1, 0);
  assert.equal(T.followItem(h, h.log.at(-1), 0).t, `${nm(h, 1)} rolled 2, token 1 home, rolls again.`);
  assert.equal(T.followItem(h, h.log.at(-1), 0).hot, true);
});

test('follow along also covers the ghost, the carousel and joins', () => {
  const g = fresh('haunted'); g.turn = 3; E.roll(g, 3, 3, () => 2);
  const gi = T.followItem(g, g.log.at(-1), 0);
  assert.match(gi.t, /^The ghost drifts to square 23\.$/); assert.equal(gi.hot, false);
  const f = fresh('fair'); f.round = 10; f.turn = 3; E.roll(f, 3, 3, () => 1);
  assert.equal(T.followItem(f, f.log.at(-1), 0).hot, true);
  assert.equal(T.followItem(g, { k: 'sys', t: 'Sam joined as Blue.', s: undefined }, 0).t, 'Sam joined as Blue.');
});

test('my turn starts with a short line that warns about danger, and a game starts with what is special', () => {
  const g = fresh('haunted');
  g.tokens[0] = [14, 30, -1, -1]; g.ghost = 28; g.turn = 0; g.phase = 'roll';
  assert.equal(T.yourTurn(g, 0, false), 'Your turn. Token 2 is in danger.');
  assert.equal(T.yourTurn(g, 0, true), 'Your turn. Token 2 is in danger. Press R, or choose Roll the dice.');
  assert.equal(T.yourTurn(fresh('classic'), 0, false), 'Your turn.');
  assert.match(T.boardIntro(g), /^Haunted Manor\. Secret passages.*Press X for the details\.$/);
  assert.equal(T.boardIntro(fresh('classic')), 'Classic Cloth. No tricks.');
});

test('a block is not in danger, and the red warning list agrees with the spoken one', () => {
  const mk = blocks => { const g = fresh('classic', { blocks }); g.tokens[0] = [10, 10, -1, -1]; g.tokens[1] = [-1, -1, -1, -1]; g.tokens[2] = [-1, -1, -1, -1]; g.tokens[3] = [-1, -1, -1, -1];
    g.tokens[1] = [43, -1, -1, -1]; /* Yellow pos 43 = idx 4, six behind idx 10 */ return g; };
  const open = mk(false), blocked = mk(true);
  assert.deepEqual(T.atRiskIdx(open, 0), [0, 1]);
  assert.deepEqual(T.atRiskIdx(blocked, 0), []);
  assert.match(T.dangerLine(open, 0), /In danger/);
  assert.equal(T.dangerLine(blocked, 0), 'None of your tokens is in danger.');
});
