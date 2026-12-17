import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../web/js/engine.js';
import * as R from '../web/js/rules.js';
import * as C from '../web/js/concepts.js';

const game = (board = 'classic', extra = {}) => { const g = E.newGame('ABCD', 'host', 'Pranav'); g.board = board; Object.assign(g, extra); E.start(g); return g; };

test('plain classic needs no rules sheet, anything else does', () => {
  assert.equal(C.needsGuide(game()), false);
  for (const b of R.BOARDS.filter(b => b.id !== 'classic')) assert.equal(C.needsGuide(game(b.id)), true, b.id);
  for (const extra of [{ quick: true }, { easyEnd: true }, { ruthless: true }, { blocks: true }, { n: 2 }]) assert.equal(C.needsGuide(game('classic', extra)), true, JSON.stringify(extra));
});

test('the sheet is remembered per setup, not per game', () => {
  assert.equal(C.guideKey(game('neon')), C.guideKey(game('neon')));
  assert.notEqual(C.guideKey(game('neon')), C.guideKey(game('space')));
  assert.notEqual(C.guideKey(game('neon')), C.guideKey(game('neon', { ruthless: true })));
});

test('every special square and board rule of every board has a name, a short line and a sentence', () => {
  for (const b of R.BOARDS) {
    const g = game(b.id), items = C.legend(g);
    assert.equal(items[0].kind, 'safe');
    assert.equal(items.filter(c => c.kind === 'fx').length, new Set(b.fx.map(f => f[1])).size, b.id);
    for (const c of items) {
      assert.ok(c.name && c.short && c.long, `${b.id} ${c.id}`);
      assert.ok(c.short.length <= 32, `${b.id} ${c.id} short line is short: ${c.short}`);
    }
    // a board rule shows up as a concept
    for (const k of Object.keys(b.rules)) assert.ok(items.some(c => c.id === k || (k === 'blocks' && c.id === 'blocks')), `${b.id} shows ${k}`);
  }
});

test('table settings show up as concepts, and nothing-is-safe replaces the safe star', () => {
  const g = game('classic', { quick: true, easyEnd: true, ruthless: true, blocks: true, n: 2 });
  const ids = C.legend(g).map(c => c.id);
  for (const id of ['quick', 'easyEnd', 'blocks', 'sprint']) assert.ok(ids.includes(id), id);
  assert.equal(C.safety(g).icon, 'nosafe');
  assert.equal(C.safety(game()).icon, 'safe');
});

test('special squares list the squares they are on, four times over', () => {
  const g = game('neon');
  for (const s of C.specials(g)) assert.equal(s.squares.length, 4 * R.BOARD('neon').fx.filter(f => f[1] === s.type).length);
});

test('the basics follow the table', () => {
  const a = C.basics(game()).map(b => b[1]).join(' ');
  assert.match(a, /Roll a 6/); assert.match(a, /exact roll/);
  const b = C.basics(game('classic', { quick: true, easyEnd: true, n: 2 })).map(x => x[1]).join(' ');
  assert.match(b, /Any roll brings/); assert.match(b, /all 2 tokens/); assert.match(b, /Any roll that reaches home/);
});
