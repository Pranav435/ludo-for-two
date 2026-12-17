# Ludo

Ludo for up to four players, at https://ludo.blindiephoenix.com. Create a game and share the four-letter code, or play
against bots. Bots play any empty seat, and a friend can join at any time to take over from a bot.

## What is in it

- Four colours (Red, Yellow, Blue, Green). Humans and bots sit at the same table and follow the same rules.
- Seven boards, each with its own look, its own sound and its own twists. Special squares are repeated in all four
  quarters of the track, so no colour has an advantage, and every one of them happens by itself: nobody has to choose.
  - Classic Cloth: no tricks.
  - Neon Arcade: turbo pads (+3), portals (to the opposite side), coin squares (another turn), and combos: the same
    number twice in a row is a bonus turn.
  - Wormhole Station: wormholes and thrusters, and a captured token is slung to the far side of the board instead of
    going home (which can help a token that has not travelled far).
  - Candy Kingdom: sugar rushes, free lollipop rolls, sticky syrup that glues a token for a turn, and two tokens of a
    colour on a square can never be captured.
  - Banana Run: banana peels, a vine to swing on, a monkey that swaps you with the leader, and coconuts (a lucky dip: a
    die decides between back 5, stuck, nothing, forward 5, a free roll or a portal).
  - Haunted Manor: secret passages, trapdoors, cobwebs, and a ghost that drifts 1 to 6 squares at the end of every
    round and sends home whatever it lands on (unless that square is safe).
  - Funfair Carousel: free rides, bumper cars that swap you with the leader, a prize wheel, and a carousel that passes
    every player's progress to the next player every ten rounds (six in Sprint).
- Options before a game: 4 tokens or 2 (Sprint), a 6 or any roll to leave the yard, smart or casual bots, and any empty
  seat can be a bot or switched off.
- Sound for every move, all synthesised in the browser (`web/js/audio.js`), with a voice per board. Moves climb a scale
  and pan left to right by where the pawn is. `/sounds.html` plays everything.
- Built for screen readers, and meant to be easy to follow. By default every move by another player is one short
  sentence, in order ("Chip rolled 4, token 2 to square 18." "Pixel rolled 6, token 1 out onto square 14, rolls
  again."), the ghost and the carousel are announced, and your turn starts with "Your turn." plus a warning if a token is
  in danger. The game start says what is special about the board. Your own roll and move are answered at once. If the
  speech falls behind the game, ordinary moves are squeezed into "Chip and Pixel moved." while captures, tricks and
  wins are kept in full. Settings can switch to a summary only on your turn, or to only what involves you. The Roll
  button never disappears from under the cursor, the moves are one short sentence each, and the board picture is hidden
  because the lists say the same.
- Built to be read at a glance, too. The play screen is pictures first: four player cards (shape, name, a pip per
  token and a race bar), the board, a legend strip under it with one chip for every special square and rule on the
  table (tap a chip, or a square on the board, to see what it does and watch every such square pulse), one dock with
  whose turn it is, the die and a big Roll button, and a feed of what just happened (who, the number, then pictures:
  out of the yard, capture, trick, home, roll again). Your moves are buttons with pictures, one per token; their
  accessible name is still the full sentence. A red ! sits on your tokens that a rival could capture next turn. On any
  board or setting that is not plain Classic, a short rules sheet opens by itself the first time that setup is played
  (what each square means, then the five basics), and the ? button in the header opens it any time. The sheet is not
  modal when it opens by itself, so it never takes focus from a screen reader. The old text lists (your tokens, other
  players, recent moves) are all still in the page for assistive technology, drawn only if you tab into them.
- Keys for people who want to know more (they can be turned off in Settings, and each has a button under "Ask the
  game"): R rolls, and plays the only move when there is just one; 1 to 4 plays that token; Shift and 1 to 4 describes a
  token (where it is, what could hit it, what is ahead); S status; T my tokens; D danger; C chances to capture; O other
  players; P race standings; L last moves; X special squares and rules of this board; G table settings; A say the last
  thing again; M sound on or off; V change how much is spoken; ? lists the keys.
- Calm sounds by default (one soft thud per move and the sounds that mean something); Settings has Full for every
  step and every die.
- Reduced motion and sound off are both respected.

## How it works

`web/` is the site. `src/worker.js` is a Cloudflare Worker with one Durable Object per game code (`Room`). The room
holds the game, rolls the dice (so nobody can roll for someone else), plays the bots on a timer, and plays a turn for a
human who has been offline for 15 seconds. The browser sends what the player wants (roll, move, options) and draws
whatever state comes back.

- `web/js/rules.js`: squares, boards and their rules, moves, captures, the sentences describing a move.
- `web/js/talk.js`: everything the game says out loud (digests, answers to keys). Pure, so it is tested without a page.
- `web/js/engine.js`: seats, turns, bots and `handle()`, the one message handler the Room and the offline mode both use.
- `web/js/net.js`: the WebSocket to the room, and the same engine run inside the page for `?offline`.
- `web/js/concepts.js`: what a table needs explained (special squares, board and table rules, the basics), as short
  pieces with names, a few words and one sentence. Pure and tested. `glyphs.js` draws the pictures for them.
- `web/js/board.js`, `dice.js`, `fx.js`, `themes.js`, `audio.js`, `app.js`: the board and pawns, the 3D die, confetti,
  the seven looks, sound, and the page.

Rooms delete themselves after a day without anyone in them.

## Run, test, deploy

```
npm install
npm test            # rules, bots, boards, twists, options (node --test)
npx wrangler dev    # http://localhost:8787, with the room server running locally
npx wrangler deploy # puts it live on ludo.blindiephoenix.com
```

`http://localhost:8787/?offline` plays against bots with no server. On localhost, `window.__ludo.feed(state, seat)` lets
you feed the page made-up states.

`index.html` at the top of the repo only redirects the old GitHub Pages address to the new one.
