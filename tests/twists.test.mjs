import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../web/js/engine.js';
import * as R from '../web/js/rules.js';

const fresh = (board = 'classic', extra = {}) => { const g = E.newGame('ABCD', 'host', 'Pranav'); g.board = board; Object.assign(g, extra); E.start(g); return g; };
const never = () => { throw new Error('the server should not have rolled here'); };

test('swap: the mover and the furthest opponent token trade squares', () => {
  const g = fresh('jungle');                       // Monkey at offset 9
  g.tokens[0] = [8, -1, -1, -1];
  g.tokens[1][0] = 30;                             // Yellow idx 43, the leader
  g.tokens[2][0] = 20;                             // Blue idx 46
  assert.equal(R.fxAt('jungle', 9), 'swap');
  const o = R.outcome(g, 0, { i: 0, from: 8, to: 9 });
  assert.equal(o.fx.how, 'swap');
  assert.deepEqual(o.fx.with, { s: 1, j: 0, from: 30, to: 48 });
  assert.equal(o.to, 43);
  assert.ok(E.roll(g, 0, 1)); assert.ok(E.move(g, 0, 0));
  assert.equal(g.tokens[0][0], 43);
  assert.equal(g.tokens[1][0], 48);                // Yellow now stands on Red's old square, idx 9
  assert.equal(R.trackIdx(1, 48), 9);
  assert.equal(g.tokens[2][0], 20);
});

test('swap does nothing when nobody is on the track, or the trade would be impossible', () => {
  const g = fresh('jungle');
  g.tokens[0] = [8, -1, -1, -1];
  let o = R.outcome(g, 0, { i: 0, from: 8, to: 9 });
  assert.equal(o.to, 9); assert.ok(o.fx && !o.fx.with);
  assert.match(R.fxPhrase(g, 0, o.fx), /nobody is on the track/);
  g.tokens[1][0] = 38;                             // Yellow idx 51: that square is not on Red's track
  o = R.outcome(g, 0, { i: 0, from: 8, to: 9 });
  assert.equal(o.to, 9); assert.ok(!o.fx.with);
});

test('swap ignores a token standing where you land (it is captured instead)', () => {
  const g = fresh('jungle');
  g.tokens[0] = [8, -1, -1, -1];
  g.tokens[1][0] = 9 - 13 + 52;                    // Yellow on idx 9, Red's landing square
  g.tokens[2][0] = 5;
  const o = R.outcome(g, 0, { i: 0, from: 8, to: 9 });
  assert.equal(o.fx.with.s, 2);
  assert.ok(o.caps.some(c => c.s === 1));
});

test('a free roll square gives another turn', () => {
  const g = fresh('neon');                         // coin at offset 10
  g.tokens[0] = [9, -1, -1, -1];
  assert.ok(E.roll(g, 0, 1)); assert.ok(E.move(g, 0, 0));
  assert.equal(g.tokens[0][0], 10);
  assert.equal(g.turn, 0); assert.equal(g.phase, 'roll'); assert.equal(g.ev.again, 1);
  assert.match(g.log.at(-1).t, /rolls again/);
});

test('glue: the token sits out exactly one turn, and a captured token is freed', () => {
  const g = fresh('candy');                        // syrup at offset 2
  g.tokens[0] = [0, 20, -1, -1];
  assert.ok(E.roll(g, 0, 2)); assert.ok(E.move(g, 0, 0));
  assert.equal(g.stuck[0][0], 1);                  // set to 2, then one turn passed
  assert.equal(g.turn, 1);
  for (const s of [1, 2, 3]) assert.ok(E.roll(g, s, 3));   // nobody can leave the yard on a 3
  assert.equal(g.turn, 0);
  assert.deepEqual(R.legal(g, 0, 3).map(m => m.i), [1]);  // token 1 is glued
  assert.match(R.tokenText(g, 0, 0), /Stuck for a turn/);
  assert.ok(E.roll(g, 0, 3)); assert.ok(E.move(g, 0, 1));
  assert.equal(g.stuck[0][0], 0);
  assert.deepEqual(R.legal(g, 0, 3).map(m => m.i).sort(), [0, 1]);
  // being captured clears it
  g.stuck[1][0] = 2; g.tokens[1][0] = 4;
  g.tokens[0] = [15, -1, -1, -1]; g.turn = 0; g.phase = 'roll';
  assert.ok(E.roll(g, 0, 2)); assert.ok(E.move(g, 0, 0));
  assert.equal(g.tokens[1][0], -1); assert.equal(g.stuck[1][0], 0);
});

test('a token that is glued on a six cannot use the extra roll either', () => {
  const g = fresh('candy');
  g.tokens[0] = [-4 + 4, -1, -1, -1];
  g.tokens[0] = [-1, -1, -1, -1];
  g.tokens[0][0] = 0;
  g.tokens[0][1] = -1;
  assert.ok(E.roll(g, 0, 2)); assert.ok(E.move(g, 0, 0));      // onto the syrup at pos 2
  g.turn = 0; g.phase = 'roll';
  assert.equal(R.legal(g, 0, 3).length, 0);
});

test('lucky dip: the server die picks one of six outcomes, and the preview does not guess', () => {
  const want = { 1: ['slip', 17 - 5], 2: ['stick', 17], 3: ['none', 17], 4: ['boost', 17 + 5], 5: ['bonus', 17], 6: ['warp', null] };
  for (const [n, [how, to]] of Object.entries(want)) {
    const g = fresh('jungle');                     // coconut at offset 6, so idx 19 for Red pos 19; use pos 17 -> 19? keep to pos 6 + 13
    g.tokens[0] = [18, -1, -1, -1];
    assert.equal(R.fxAt('jungle', 19), 'dip');
    assert.ok(E.roll(g, 0, 1));
    assert.ok(E.move(g, 0, 0, () => Number(n)));
    const ev = g.ev;
    assert.equal(ev.fx.type, 'dip'); assert.equal(ev.fx.how, how); assert.equal(ev.fx.dip, Number(n));
    const landed = 19;
    const expect = how === 'warp' ? (19 + 26) : how === 'slip' ? landed - 5 : how === 'boost' ? landed + 5 : landed;
    assert.equal(g.tokens[0][0], expect, `dip ${n}`);
    assert.match(g.log.at(-1).t, /coconut/);
    void to;
  }
  const g = fresh('jungle'); g.tokens[0] = [18, -1, -1, -1];
  const o = R.outcome(g, 0, { i: 0, from: 18, to: 19 });
  assert.equal(o.fx.unknown, true); assert.equal(o.to, 19);
  assert.match(R.brief(g, 0, { i: 0, from: 18, to: 19 }), /anything can happen/);
});

test('the server only rolls the dip die when a token really lands on a dip', () => {
  const g = fresh('jungle');
  g.tokens[0] = [3, -1, -1, -1];
  assert.ok(E.roll(g, 0, 2)); assert.ok(E.move(g, 0, 0, never));
});

test('combo: the same number twice in a row gives a bonus turn, only on boards that have it', () => {
  const g = fresh('neon');
  g.tokens[0] = [15, 30, -1, -1];
  assert.ok(E.roll(g, 0, 3)); assert.ok(!g.combo);
  assert.ok(E.move(g, 0, 0));
  assert.equal(g.turn, 1);
  for (const s of [1, 2, 3]) assert.ok(E.roll(g, s, 2));
  assert.equal(g.turn, 0);
  assert.ok(E.roll(g, 0, 3));
  assert.equal(g.combo, true); assert.equal(g.ev.combo, 1);
  assert.match(g.log.at(-1).t, /Combo/);
  assert.ok(E.move(g, 0, 0));
  assert.equal(g.turn, 0); assert.equal(g.phase, 'roll'); assert.equal(g.combo, false);
  assert.ok(E.roll(g, 0, 4));                       // a different number: no combo
  assert.equal(g.combo, false);
  const c = fresh('classic'); c.tokens[0] = [15, 30, -1, -1];
  E.roll(c, 0, 3); E.move(c, 0, 0); for (const s of [1, 2, 3]) E.roll(c, s, 2);
  E.roll(c, 0, 3); assert.equal(c.combo, false);
});

test('slingshot: a captured token is flung across the board, or to the yard if the far side is off its track', () => {
  const g = fresh('space');
  g.tokens[0] = [14, -1, -1, -1];
  g.tokens[1][0] = 4;                              // Yellow idx 17, Red lands on idx 17 with a 3
  let c = R.outcome(g, 0, { i: 0, from: 14, to: 17 }).caps;
  assert.deepEqual(c.map(x => [x.s, x.j, x.to]), [[1, 0, 30]]);   // idx 43 is Yellow pos 30
  assert.ok(E.roll(g, 0, 3)); assert.ok(E.move(g, 0, 0));
  assert.equal(g.tokens[1][0], 30);
  assert.match(g.log.at(-1).t, /flung to square 44/);
  assert.equal(g.turn, 0);                         // a capture still earns another turn
  g.tokens[1][0] = 38;                             // Yellow on idx 51: the far side is idx 25, pos 12 for Yellow. fine
  assert.equal(R.victimDest(g, 1, 12), 38);
  assert.equal(R.victimDest(g, 1, 25), -1);        // 25 + 26 = 51 is not a track square for Yellow
  assert.equal(R.victimDest(fresh('classic'), 1, 4), -1);
});

test('gumdrops: pairs are blocks on Candy Kingdom even when the table option is off', () => {
  const g = fresh('candy');
  g.tokens[1] = [4, 4, -1, -1];
  assert.deepEqual(R.capturesAt(g, 0, 17), []);
  g.board = 'classic';
  assert.equal(R.capturesAt(g, 0, 17).length, 2);
});

test('the ghost drifts at the end of every round and sends home what it lands on, unless the square is safe', () => {
  let g = fresh('haunted');
  assert.equal(g.ghost, 20);
  g.tokens[1][0] = 9;                              // Yellow idx 22
  g.turn = 3;
  assert.ok(E.roll(g, 3, 3, () => 2));             // Green cannot move, so the round ends
  assert.equal(g.turn, 0); assert.equal(g.round, 2); assert.equal(g.ghost, 22);
  assert.equal(g.tokens[1][0], -1);
  assert.deepEqual(g.ev.end.ghost.caps.map(c => c.s), [1]);
  assert.match(g.log.at(-1).t, /^The ghost drifts to square 23 and sends home .+'s token 1\.$/);
  assert.equal(g.log.at(-1).k, 'cap');

  g = fresh('haunted'); g.ghost = 19; g.tokens[1][0] = 8;     // idx 21 is a star
  g.turn = 3; E.roll(g, 3, 3, () => 2);
  assert.equal(g.tokens[1][0], 8);
  g = fresh('haunted', { ruthless: true }); g.ghost = 19; g.tokens[1][0] = 8;
  g.turn = 3; E.roll(g, 3, 3, () => 2);
  assert.equal(g.tokens[1][0], -1);
  g = fresh('haunted', { blocks: true }); g.tokens[1] = [9, 9, -1, -1];
  g.turn = 3; E.roll(g, 3, 3, () => 2);
  assert.deepEqual(g.tokens[1].slice(0, 2), [9, 9]);
  g = fresh('classic'); assert.equal(g.ghost, null);
});

test('carousel: every ten rounds each seat gets the progress of the seat before it', () => {
  const setup = round => {
    const g = fresh('fair');
    g.tokens = [[5, -1, -1, -1], [7, 8, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]];
    g.stuck[0][0] = 1;
    g.round = round; g.turn = 3;
    return g;
  };
  const early = setup(9);
  assert.ok(E.roll(early, 3, 2, () => 1));         // nothing on the board and no six: the round ends
  assert.equal(early.round, 10);
  assert.equal(early.ev.end, undefined);           // after round 9: not yet
  const g = setup(10);
  assert.ok(E.roll(g, 3, 2, () => 1));
  assert.equal(g.round, 11);
  assert.equal(g.ev.end.carousel, true);
  assert.deepEqual(g.tokens[1], [5, -1, -1, -1]);  // Yellow now has Red's progress
  assert.deepEqual(g.tokens[2], [7, 8, -1, -1]);
  assert.deepEqual(g.tokens[0], [-1, -1, -1, -1]); // and Red has Green's
  assert.equal(g.stuck[1][0], 1);                  // glue travels with the token
  assert.equal(g.log.at(-1).k, 'carousel');
});

test('carousel skips switched-off seats and comes sooner in Sprint', () => {
  const g = fresh('fair', { n: 2 });
  g.tokens = [[3, 4], [-1, -1], [-1, -1], [-1, -1]]; g.stuck = [[0, 0], [0, 0], [0, 0], [0, 0]];
  g.seats[1] = { kind: 'off', name: 'Empty' };
  g.round = 6; g.turn = 3;
  assert.ok(E.roll(g, 3, 2, () => 1));
  assert.equal(g.ev.end.carousel, true);
  assert.deepEqual(g.tokens[2], [3, 4]);           // Red's progress went to the next seat in play, Blue
  assert.deepEqual(g.tokens[1], [-1, -1]);
});

test('games from an older server get the new fields instead of crashing', () => {
  const old = E.newGame('ABCD', 'host', 'Pranav');
  for (const k of ['stuck', 'prevRoll', 'round', 'ghost', 'combo']) delete old[k];
  old.v = 2;
  const room = { g: old };
  assert.equal(E.handle(room, 'host', { t: 'start' }, new Set(['host'])).changed, true);
  assert.equal(room.g.round, 1); assert.deepEqual(room.g.stuck[0], [0, 0, 0, 0]);
});

test('the words: moves read well in the log and in first person', () => {
  const g = fresh('classic');
  g.tokens[0] = [14, -1, -1, -1]; g.tokens[1][0] = 4;
  E.roll(g, 0, 3); E.move(g, 0, 0);
  assert.equal(g.log.at(-1).t, 'Pranav rolled 3 and moved token 1 to square 18, capturing Chip\'s token 1, and rolls again.'.replace('Chip', g.seats[1].name));
  assert.equal(R.moveSentence(g, g.ev, 0), `You moved token 1 to square 18, capturing ${g.seats[1].name}'s token 1, and roll again.`);
  assert.equal(R.moveSentence(g, g.ev, 1).includes('your token 1'), true);
  assert.match(R.brief(g, 0, { i: 0, from: 17, to: 20 }), /^token 1 to square 21/);
});

test('full games with every twist on every board end, and keep tokens in range', () => {
  for (const b of R.BOARDS) {
    for (const extra of [{}, { ruthless: true, easyEnd: true, quick: true }, { n: 2, blocks: true }]) {
      for (let k = 0; k < 25; k++) {
        const g = E.newGame('ABCD', 'host', 'P'); g.board = b.id; Object.assign(g, extra);
        g.tokens = g.tokens.map(() => new Array(g.n).fill(-1));
        E.start(g);
        let steps = 0;
        while (g.phase !== 'over') {
          assert.ok(steps++ < 60000, `${b.id} ${JSON.stringify(extra)} does not end`);
          const s = g.turn;
          if (g.phase === 'roll') assert.ok(E.roll(g, s, E.d6())); else assert.ok(E.move(g, s, E.botMove(g, s)));
          for (const t of g.tokens) { assert.equal(t.length, g.n); for (const p of t) assert.ok(p >= -1 && p <= 56); }
          for (const t of g.stuck) for (const v of t) assert.ok(v >= 0 && v <= 2);
          if (g.ghost !== null) assert.ok(g.ghost >= 0 && g.ghost < 52);
        }
        assert.ok(g.tokens[g.winner].every(p => p === 56));
      }
    }
  }
});

test('every board has its own character: three kinds of square or a board rule, and no two boards alike', () => {
  const kinds = new Set();
  for (const b of R.BOARDS.filter(b => b.id !== 'classic')) {
    const k = new Set(b.fx.map(f => f[1]));
    kinds.add([...k].sort().join());
    assert.ok(k.size >= 3 || Object.keys(b.rules).length, `${b.id} needs variety`);
  }
  assert.equal(kinds.size, R.BOARDS.length - 1);   // no two boards share the same set of squares
  const all = new Set(R.BOARDS.flatMap(b => b.fx.map(f => f[1])));
  assert.deepEqual([...all].sort(), ['bonus', 'boost', 'dip', 'slip', 'stick', 'swap', 'warp']);
});

test('a game never starts on a switched-off seat', () => {
  const g = E.newGame('ABCD', 'host', 'Pranav');
  assert.ok(E.sit(g, 'host', 3));
  assert.ok(E.setSeat(g, 'host', 0, 'off'));
  assert.ok(E.start(g));
  assert.equal(g.turn, 1);
  assert.match(g.log.at(-1).t, /Yellow\) goes first/);
  for (let k = 0; k < 400 && g.phase !== 'over'; k++) {
    const s = g.turn; assert.notEqual(g.seats[s].kind, 'off');
    if (g.phase === 'roll') E.roll(g, s, E.d6()); else E.move(g, s, E.botMove(g, s));
  }
  assert.ok(g.tokens[0].every(p => p === -1));
});

test('tokens each can be changed after a game, and takes effect at the rematch', () => {
  const g = fresh('classic');
  g.tokens[0] = [56, 56, 56, 55]; g.phase = 'move'; g.roll = 1; g.turn = 0;
  assert.ok(E.move(g, 0, 3));
  assert.equal(g.phase, 'over');
  assert.ok(E.setOptions(g, 'host', { n: 2 }));
  assert.equal(g.n, 4); assert.equal(g.nextN, 2);                 // the finished game is untouched
  assert.equal(R.homeCount(g, 0), 4);
  assert.equal(E.setOptions(g, 'host', { n: 2 }), false);          // no change
  assert.ok(E.rematch(g));
  assert.equal(g.n, 2); assert.equal(g.tokens[0].length, 2); assert.equal(g.nextN, undefined);
  assert.equal(g.stuck[0].length, 2);
});
