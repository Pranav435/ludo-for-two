// How the page talks to a room. connectRemote speaks to the room on the server. connectLocal runs the very same
// engine inside the page, for playing offline against bots. Both give back {send, close} and call the same handlers.
import * as E from './engine.js';

const wsBase = () => (location.hostname.endsWith('github.io')
  ? 'wss://ludo.blindiephoenix.com'
  : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);

export function connectRemote({ code, id, name, create, on }) {
  let ws = null, closed = false, tries = 0, ping = 0, createFlag = create;

  function open() {
    on.status(tries ? 'reconnecting' : 'connecting');
    try { ws = new WebSocket(`${wsBase()}/ws/${code}`); } catch (_) { on.error('network'); return; }
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hi', id, name, code, create: createFlag }));
      clearInterval(ping);
      ping = setInterval(() => { try { ws.send('ping'); } catch (_) { /* reconnects on close */ } }, 25000);
    };
    ws.onmessage = e => {
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.t === 'state') { createFlag = false; tries = 0; on.status('open'); on.state(m.g, m.me); }
      else if (m.t === 'react') on.react(m);
      else if (m.t === 'err') on.error(m.e);
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (closed) return;
      on.status('reconnecting');
      setTimeout(open, Math.min(4000, 400 * 2 ** tries++));
    };
    ws.onerror = () => { try { ws.close(); } catch (_) { /* already closed */ } };
  }
  open();
  return {
    remote: true,
    send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); },
    close() { closed = true; clearInterval(ping); try { ws.close(); } catch (_) { /* already closed */ } },
  };
}

export function connectLocal({ code, id, name, create, on }) {
  const room = { g: null }, online = new Set([id]);
  let timer = 0, closed = false;
  const view = g => ({ ...JSON.parse(JSON.stringify(g)), seats: g.seats.map(s => ({ kind: s.kind, name: s.name, on: s.kind === 'human' })) });
  const schedule = () => {
    clearTimeout(timer);
    const a = E.nextAction(room.g, online);
    if (a) timer = setTimeout(() => { if (!closed) { if (E.runAction(room.g, a)) push(); else schedule(); } }, a.delay);
  };
  const push = () => { on.state(view(room.g), E.seatOf(room.g, id)); schedule(); };
  const send = m => {
    const out = E.handle(room, id, m, online);
    if (out.err) return on.error(out.err);
    if (out.react) on.react({ s: out.react.s, e: out.react.e });
    if (out.changed || m.t === 'hi') push();
  };
  setTimeout(() => { on.status('open'); send({ t: 'hi', id, name, code, create }); }, 0);
  return { remote: false, send, close() { closed = true; clearTimeout(timer); } };
}
