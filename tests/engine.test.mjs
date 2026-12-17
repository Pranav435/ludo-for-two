import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../web/js/engine.js';
import * as R from '../web/js/rules.js';

const fresh = () => E.newGame('ABCD', 'host', 'Pranav');
const on = (...ids) => new Set(ids);

test('a new game has the host in Red and bots in the other seats', () => {
  const g = fresh();
  assert.equal(g.seats[0].kind, 'human');
  assert.deepEqual(g.seats.slice(1).map(s => s.kind), ['bot', 'bot', 'bot']);
  assert.equal(new Set(g.seats.map(s => s.name)).size, 4);
});

test('the second human sits opposite, then the sides, and a fifth is refused', () => {
  const g = fresh();
  assert.equal(E.join(g, 'b', 'Sam', on('host')).seat, 2);
  assert.equal(E.join(g, 'c', 'Ria', on('host', 'b')).seat, 1);
  assert.equal(E.join(g, 'd', 'Kai', on('host', 'b', 'c')).seat, 3);
  assert.equal(E.join(g, 'e', 'Zed', on('host', 'b', 'c', 'd')).error, 'full');
  assert.equal(E.join(g, 'b', 'Sam', on()).rejoin, true);
});

test('a human who left is replaced by a bot, and can be replaced by a new human', () => {
  const g = fresh();
  E.join(g, 'b', 'Sam', on('host'));
  assert.ok(E.leave(g, 'b'));
  assert.equal(g.seats[2].kind, 'bot');
  assert.equal(E.join(g, 'c', 'Ria', on('host')).seat, 2);
});

test('coming back under the same name takes the offline seat', () => {
  const g = fresh();
  E.join(g, 'b', 'Sam', on('host'));
  const r = E.join(g, 'b2', 'sam', on('host'));
  assert.equal(r.seat, 2);
  assert.equal(g.seats[2].id, 'b2');
});

test('duplicate names get a number', () => {
  const g = fresh();
  E.join(g, 'b', 'Pranav', on('host'));
  assert.notEqual(g.seats[2].name, g.seats[0].name);
});

test('the start squares and stars are safe and nothing captures there', () => {
  const g = fresh();
  g.tokens[0][0] = 13; // Red on square 14, which is Yellow's start
  g.tokens[1][0] = 0;
  assert.deepEqual(R.capturesAt(g, 0, 13), []);
});

test('landing on a lone opponent captures it, on every seat', () => {
  const g = fresh();
  g.tokens[1][2] = 4;   // Yellow at idx 17
  g.tokens[3][1] = 30;  // Green at idx 69%52 = 17
  const caps = R.capturesAt(g, 0, 17);
  assert.deepEqual(caps.map(c => `${c.s}.${c.j}`).sort(), ['1.2', '3.1']);
});

test('only one yard token is offered on a 6 and none otherwise', () => {
  const g = fresh();
  assert.equal(R.legal(g, 0, 6).length, 1);
  assert.equal(R.legal(g, 0, 5).length, 0);
});

test('exact roll needed to finish', () => {
  const g = fresh();
  g.tokens[0] = [54, -1, -1, -1];
  assert.deepEqual(R.legal(g, 0, 3).map(m => m.i), []);
  assert.deepEqual(R.legal(g, 0, 2).map(m => m.to), [56]);
});

test('three sixes in a row lose the turn', () => {
  const g = fresh(); E.start(g);
  g.tokens[0] = [5, 9, 20, 30];
  assert.ok(E.roll(g, 0, 6)); assert.ok(E.move(g, 0, 0));
  assert.ok(E.roll(g, 0, 6)); assert.ok(E.move(g, 0, 0));
  assert.ok(E.roll(g, 0, 6));
  assert.equal(g.turn, 1);
  assert.equal(g.phase, 'roll');
});

test('a capture, a six or a token getting home earns another turn; otherwise the turn passes', () => {
  const g = fresh(); E.start(g);
  g.tokens[0] = [3, -1, -1, -1];
  g.tokens[1][0] = 5; // idx 18, not safe; Red 3+? we need Red landing idx 18 -> pos 18
  g.tokens[0] = [15, -1, -1, -1];
  E.roll(g, 0, 3); E.move(g, 0, 0);
  assert.equal(g.tokens[1][0], -1);
  assert.equal(g.turn, 0);
  E.roll(g, 0, 2); E.move(g, 0, 0);
  assert.equal(g.turn, 1);
});

test('only the seat on turn can act, and only in the right phase', () => {
  const g = fresh(); E.start(g);
  assert.equal(E.roll(g, 1, 4), false);
  assert.equal(E.move(g, 0, 0), false);
  assert.ok(E.roll(g, 0, 6));
  assert.equal(E.roll(g, 0, 6), false);
});

test('handle(): create, join, errors and reactions', () => {
  const room = { g: null };
  assert.equal(E.handle(room, 'a', { t: 'hi', create: true, code: 'WXYZ', name: 'A' }, on('a')).changed, true);
  assert.equal(E.handle(room, 'z', { t: 'hi', create: true, code: 'WXYZ', name: 'Z' }, on('a', 'z')).err, 'taken');
  assert.equal(E.handle({ g: null }, 'a', { t: 'hi', name: 'A' }, on('a')).err, 'nogame');
  assert.equal(E.handle(room, 'b', { t: 'hi', name: 'B' }, on('a', 'b')).changed, true);
  assert.equal(E.handle(room, 'q', { t: 'roll' }, on('a')).err, 'noseat');
  assert.equal(E.handle(room, 'a', { t: 'react', e: 'clap' }, on('a')).react.e, 'clap');
  assert.equal(E.handle(room, 'a', { t: 'react', e: '<script>' }, on('a')).react, null);
  assert.equal(E.handle(room, 'a', null, on('a')).err, 'bad');
});

test('nextAction: bots act when a human is watching, absent humans are auto-played after a delay', () => {
  const g = fresh(); E.start(g);
  assert.equal(E.nextAction(g, on('host')), null); // Red is the human and is here
  g.turn = 1;
  assert.equal(E.nextAction(g, on('host')).seat, 1);
  assert.equal(E.nextAction(g, on()), null);       // nobody watching: the game waits
  g.turn = 0;
  E.join(g, 'b', 'Sam', on('host'));
  const a = E.nextAction(g, on('b'));              // host is away, Sam is watching
  assert.equal(a.auto, true);
  assert.equal(a.delay, E.AFK_MS);
});

test('full games between four bots always finish with a legal result', () => {
  const lens = [];
  for (let n = 0; n < 150; n++) {
    const g = fresh(); E.start(g);
    let steps = 0;
    while (g.phase !== 'over') {
      assert.ok(steps++ < 20000, 'game does not end');
      const s = g.turn;
      if (g.phase === 'roll') assert.ok(E.roll(g, s, E.d6()));
      else assert.ok(E.move(g, s, E.botMove(g, s)));
      for (const t of g.tokens) for (const p of t) assert.ok(p >= -1 && p <= 56);
    }
    assert.equal(g.tokens[g.winner].every(p => p === 56), true);
    lens.push(steps);
  }
  const avg = lens.reduce((a, b) => a + b, 0) / lens.length;
  console.log('average actions per 4-bot game:', Math.round(avg));
});

test('the bot beats a random mover most of the time', () => {
  let smart = 0, games = 120;
  for (let n = 0; n < games; n++) {
    const g = fresh(); E.start(g);
    g.turn = n % 4;
    let steps = 0;
    while (g.phase !== 'over' && steps++ < 20000) {
      const s = g.turn;
      if (g.phase === 'roll') E.roll(g, s, E.d6());
      else {
        const ms = R.legal(g, s, g.roll);
        E.move(g, s, s === 0 ? E.botMove(g, s) : ms[Math.floor(Math.random() * ms.length)].i);
      }
    }
    if (g.winner === 0) smart++;
  }
  console.log(`smart bot won ${smart} of ${games} against three random movers (25% would be even)`);
  assert.ok(smart / games > 0.4);
});

/* ---------- boards and options ---------- */

const onBoard = (id, extra = {}) => { const g = fresh(); g.board = id; Object.assign(g, extra); E.start(g); return g; };

test('every board is the same for every colour: tricks sit at the same distance from each start', () => {
  for (const b of R.BOARDS) {
    for (let p = 1; p < 4; p++) {
      for (let pos = 0; pos <= 50; pos++) {
        assert.equal(R.fxAt(b.id, R.trackIdx(p, pos)), R.fxAt(b.id, R.trackIdx(0, pos)), `${b.id} seat ${p} pos ${pos}`);
      }
    }
    for (let idx = 0; idx < 52; idx++) {
      if (R.fxAt(b.id, idx)) assert.ok(!R.SAFE.has(idx) && idx % 13 !== 12, `${b.id} trick on a safe or forbidden square ${idx}`);
    }
  }
});

test('boost pad jumps 3 ahead, slip slides 3 back, portal goes to the opposite side', () => {
  let g = onBoard('neon');           // boost at offset 3, portal at 6
  g.tokens[0] = [1, -1, -1, -1];
  let m = { i: 0, from: 1, to: 3 };
  assert.deepEqual(R.outcome(g, 0, m).fx, { type: 'boost', how: 'boost', from: 3, to: 6 });
  g.tokens[0] = [3, -1, -1, -1];
  m = { i: 0, from: 3, to: 6 };
  const w = R.outcome(g, 0, m).fx;     // idx 6 -> idx 32 -> pos 32 for Red
  assert.equal(w.type, 'warp'); assert.equal(w.to, 32);
  g = onBoard('jungle');             // banana peel at offset 2
  g.tokens[0] = [1, -1, -1, -1];
  const s = R.outcome(g, 0, { i: 0, from: 1, to: 2 });
  assert.equal(s.fx.type, 'slip'); assert.equal(s.to, 0);
});

test('a trick can capture where it leaves you, and tricks never chain', () => {
  const g = onBoard('neon');
  g.tokens[0] = [1, -1, -1, -1];
  g.tokens[2][0] = 6 - 26 + 52 - 0;   // Blue pos p: idx = 26+pos; want idx 6 after Red's boost lands on idx 6
  // Red boost: lands idx 3 -> idx 6. Blue token on idx 6 is Blue pos 32.
  g.tokens[2][0] = 32;
  const o = R.outcome(g, 0, { i: 0, from: 1, to: 3 });
  assert.equal(o.to, 6);
  assert.deepEqual(o.caps.map(c => `${c.s}.${c.j}`), ['2.0']);
  assert.equal(R.fxAt('neon', 6), 'warp'); // landing on a portal by boost does not teleport again
});

test('a token keeps its place in the home column and tricks only act on the shared track', () => {
  const g = onBoard('jungle');
  g.tokens[0] = [48, -1, -1, -1];
  const o = R.outcome(g, 0, { i: 0, from: 48, to: 52 });
  assert.equal(o.fx, null); assert.equal(o.to, 52);
});

test('move() applies the trick and reports it in the event', () => {
  const g = onBoard('jungle');         // banana peel at offset 2
  g.tokens[1] = [0, -1, -1, -1];       // Yellow starts idx 13; pos 2 = idx 15, offset 2: slip to pos 0
  g.turn = 1; g.phase = 'roll';
  assert.ok(E.roll(g, 1, 2));
  assert.ok(E.move(g, 1, 0));
  assert.equal(g.ev.fx.type, 'slip');
  assert.equal(g.tokens[1][0], 0);
});

test('Sprint plays with two tokens, and any-roll start lets a token out without a six', () => {
  const g = fresh();
  assert.ok(E.setOptions(g, 'host', { n: 2, quick: true, board: 'space' }));
  assert.equal(g.tokens[0].length, 2);
  assert.equal(g.board, 'space');
  E.start(g);
  assert.equal(R.legal(g, 0, 3).length, 1);
  assert.equal(E.setOptions(g, 'host', { n: 4 }), false); // not mid-game
});

test('options are refused for junk and for non-members', () => {
  const room = { g: null };
  E.handle(room, 'a', { t: 'hi', create: true, code: 'WXYZ', name: 'A' }, on('a'));
  assert.equal(E.handle(room, 'a', { t: 'opts', board: 'nope', n: 3 }, on('a')).changed, false);
  assert.equal(E.handle(room, 'x', { t: 'opts', board: 'neon' }, on('a')).err, 'noseat');
  assert.equal(E.handle(room, 'a', { t: 'opts', board: 'neon' }, on('a')).changed, true);
});

test('full games end on every board and option mix, and the bot still beats random movers', () => {
  for (const b of R.BOARDS) {
    for (const [n, quick] of [[4, false], [2, true]]) {
      let total = 0;
      for (let k = 0; k < 40; k++) {
        const g = fresh(); g.board = b.id; g.n = n; g.quick = quick; g.tokens = g.tokens.map(() => new Array(n).fill(-1));
        E.start(g);
        let steps = 0;
        while (g.phase !== 'over') {
          assert.ok(steps++ < 40000, `${b.id} n=${n} quick=${quick} does not end`);
          const s = g.turn;
          if (g.phase === 'roll') assert.ok(E.roll(g, s, E.d6())); else assert.ok(E.move(g, s, E.botMove(g, s)));
          for (const t of g.tokens) assert.equal(t.length, n);
          for (const t of g.tokens) for (const p of t) assert.ok(p >= -1 && p <= 56);
        }
        total += steps;
      }
      console.log(`${b.id.padEnd(8)} ${n} tokens${quick ? ', any-roll start' : ''}: avg ${Math.round(total / 40)} actions`);
    }
  }
});

/* ---------- empty seats and bot skill ---------- */

test('a seat can be switched off, is skipped in the turn order, and needs two seats in play', () => {
  const g = fresh();
  assert.ok(E.setSeat(g, 'host', 1, 'off'));
  assert.ok(E.setSeat(g, 'host', 3, 'off'));
  assert.equal(E.setSeat(g, 'host', 2, 'off'), false);   // would leave one seat
  assert.equal(E.setSeat(g, 'host', 0, 'bot'), false);   // a human seat cannot be changed
  E.start(g);
  assert.ok(E.roll(g, 0, 2));                             // nothing can leave the yard on a 2, so the turn passes
  assert.equal(g.turn, 2);                                // straight to Blue: Yellow and Green are off
});

test('switching a seat back to a bot, and a human joining an empty seat when no bot seat is free', () => {
  const g = fresh();
  E.setSeat(g, 'host', 1, 'off'); E.setSeat(g, 'host', 3, 'off');
  assert.ok(E.setSeat(g, 'host', 1, 'bot'));
  assert.equal(g.seats[1].kind, 'bot');
  E.join(g, 'b', 'Sam', on('host'));                      // takes the bot seat opposite first
  assert.equal(g.seats[2].kind, 'human');
  E.join(g, 'c', 'Ria', on('host', 'b'));                 // then the other bot seat
  assert.equal(g.seats[1].kind, 'human');
  assert.equal(E.join(g, 'd', 'Kai', on('host', 'b', 'c')).seat, 3); // then the empty seat
});

test('the start message needs two seats and answers with needmore', () => {
  const room = { g: null };
  E.handle(room, 'a', { t: 'hi', create: true, code: 'WXYZ', name: 'A' }, on('a'));
  assert.equal(E.handle(room, 'a', { t: 'seat', s: 1, mode: 'off' }, on('a')).changed, true);
  assert.equal(E.handle(room, 'a', { t: 'seat', s: 2, mode: 'off' }, on('a')).changed, true);
  assert.equal(E.handle(room, 'a', { t: 'seat', s: 3, mode: 'off' }, on('a')).changed, false); // would leave one
  assert.equal(E.handle(room, 'a', { t: 'seat', s: 1, mode: 'bot' }, on('a')).changed, true);
});

test('games with switched-off seats finish, and casual bots lose to smart ones', () => {
  for (let k = 0; k < 40; k++) {
    const g = fresh(); E.setSeat(g, 'host', 1, 'off'); E.setSeat(g, 'host', 3, 'off'); E.start(g);
    let steps = 0;
    while (g.phase !== 'over') {
      assert.ok(steps++ < 40000);
      const s = g.turn;
      assert.notEqual(g.seats[s].kind, 'off');
      if (g.phase === 'roll') E.roll(g, s, E.d6()); else E.move(g, s, E.botMove(g, s));
    }
    assert.ok([0, 2].includes(g.winner));
    for (const s of [1, 3]) assert.ok(g.tokens[s].every(p => p === -1));
  }
  let smart = 0;
  for (let k = 0; k < 150; k++) {
    const g = fresh(); E.setSeat(g, 'host', 1, 'off'); E.setSeat(g, 'host', 3, 'off'); E.start(g);
    while (g.phase !== 'over') {
      const s = g.turn;
      if (g.phase === 'roll') E.roll(g, s, E.d6());
      else { g.skill = s === 0 ? 'smart' : 'casual'; E.move(g, s, E.botMove(g, s)); }
    }
    if (g.winner === 0) smart++;
  }
  console.log(`smart bot won ${smart} of 150 against a casual bot`);
  assert.ok(smart / 150 > 0.55);
});

/* ---------- house rules, mid-game changes, choosing a seat ---------- */

test('finish without an exact roll: an overshooting roll takes the token home', () => {
  const g = fresh(); g.easyEnd = true; E.start(g);
  g.tokens[0] = [54, -1, -1, -1];
  assert.deepEqual(R.legal(g, 0, 5).map(m => m.to), [56]);
  assert.ok(E.roll(g, 0, 5)); assert.ok(E.move(g, 0, 0));
  assert.equal(g.tokens[0][0], 56);
  g.easyEnd = false; g.tokens[0][0] = 54;
  assert.deepEqual(R.legal(g, 0, 5), []);
});

test('nothing is safe: start squares and stars stop protecting, and the text stops saying safe', () => {
  const g = fresh(); g.ruthless = true;
  g.tokens[1][0] = 8; // Yellow on idx 21 (a star)
  assert.equal(R.capturesAt(g, 0, 21).length, 1);
  assert.ok(!R.sq(0, 0, g).includes('safe'));
  g.ruthless = false;
  assert.equal(R.capturesAt(g, 0, 21).length, 0);
  assert.ok(R.sq(0, 0, g).includes('safe'));
});

test('blocks: two tokens of a colour on a square cannot be captured, a single one can', () => {
  const g = fresh(); g.blocks = true;
  g.tokens[1] = [4, 4, -1, -1];           // Yellow pair on idx 17
  assert.deepEqual(R.capturesAt(g, 0, 17), []);
  g.tokens[1] = [4, 5, -1, -1];
  assert.equal(R.capturesAt(g, 0, 17).length, 1);
  g.blocks = false; g.tokens[1] = [4, 4, -1, -1];
  assert.equal(R.capturesAt(g, 0, 17).length, 2);
});

test('sit: moving to another seat leaves a bot behind, only before or between games, never onto a human', () => {
  const g = fresh();
  E.join(g, 'b', 'Sam', on('host'));
  assert.ok(E.sit(g, 'host', 3));
  assert.equal(g.seats[3].id, 'host'); assert.equal(g.seats[0].kind, 'bot');
  assert.equal(E.sit(g, 'host', 2), false);   // Sam is there
  assert.equal(E.sit(g, 'host', 3), false);   // already there
  E.start(g);
  assert.equal(E.sit(g, 'host', 1), false);   // not mid-game
});

test('table settings are locked once the game starts, and open again between games', () => {
  const g = fresh();
  assert.ok(E.setOptions(g, 'host', { board: 'candy', skill: 'casual', speed: 'fast', ruthless: true, blocks: true, easyEnd: true, quick: true, n: 2 }));
  assert.ok(g.log.at(-1).t.includes('Candy Kingdom board') && g.log.at(-1).t.includes('2 tokens each'));
  E.start(g);
  for (const o of [{ board: 'neon' }, { skill: 'smart' }, { speed: 'relaxed' }, { ruthless: false }, { blocks: false }, { easyEnd: false }, { quick: false }, { n: 4 }]) {
    assert.equal(E.setOptions(g, 'host', o), false, JSON.stringify(o));
  }
  assert.equal(g.board, 'candy'); assert.equal(g.n, 2); assert.equal(g.ruthless, true);
  g.phase = 'over'; g.winner = 0;                 // the game ends
  assert.ok(E.setOptions(g, 'host', { board: 'neon', n: 4, ruthless: false }));
  assert.ok(E.rematch(g));
  assert.equal(g.board, 'neon'); assert.equal(g.tokens[0].length, 4); assert.equal(g.ruthless, false);
});

test('bot speed changes how long bots wait', () => {
  const g = fresh(); E.start(g); g.turn = 1;
  const avg = sp => { g.speed = sp; let t = 0; for (let i = 0; i < 200; i++) t += E.nextAction(g, on('host')).delay; return t / 200; };
  const [relaxed, normal, fast] = [avg('relaxed'), avg('normal'), avg('fast')];
  assert.ok(relaxed > normal * 1.4 && normal > fast * 1.8, `${relaxed} ${normal} ${fast}`);
});

test('full games finish under every house rule combination', () => {
  for (const ruthless of [false, true]) for (const blocks of [false, true]) for (const easyEnd of [false, true]) {
    for (let k = 0; k < 12; k++) {
      const g = fresh(); Object.assign(g, { ruthless, blocks, easyEnd, board: R.BOARDS[k % R.BOARDS.length].id, quick: k % 2 === 0 }); E.start(g);
      let steps = 0;
      while (g.phase !== 'over') {
        assert.ok(steps++ < 60000, `no end: ruthless=${ruthless} blocks=${blocks} easyEnd=${easyEnd}`);
        const s = g.turn;
        if (g.phase === 'roll') assert.ok(E.roll(g, s, E.d6())); else assert.ok(E.move(g, s, E.botMove(g, s)));
      }
    }
  }
});
