// ludo.blindiephoenix.com: static files from ../web, plus /ws/ABCD, a WebSocket into that game's room.
// One Durable Object per game code holds the game, rolls the dice and plays the bots, so every player sees the
// same thing and nobody can roll for someone else. Idle rooms delete themselves after a day.
import { DurableObject } from 'cloudflare:workers';
import * as E from '../web/js/engine.js';

const IDLE_MS = 24 * 3600 * 1000;
const MAX_MSG = 600;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = { g: null };
    this.lastReact = new Map();
    ctx.blockConcurrencyWhile(async () => { this.room.g = E.upgrade((await ctx.storage.get('g')) || null); });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  idOf(ws) { const a = ws.deserializeAttachment(); return a && a.id; }

  online(exclude) {
    const ids = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const id = this.idOf(ws);
      if (id) ids.add(id);
    }
    return ids;
  }

  view(g, on) {
    // never send other players' ids: an id is what lets you act as that seat
    return { ...g, seats: g.seats.map(s => ({ kind: s.kind, name: s.name, on: s.kind === 'human' && on.has(s.id) })) };
  }

  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (_) { /* socket already gone */ } }

  broadcast(exclude) {
    const g = this.room.g;
    if (!g) return;
    const on = this.online(exclude);
    const v = this.view(g, on);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const id = this.idOf(ws);
      if (id) this.send(ws, { t: 'state', g: v, me: E.seatOf(g, id) });
    }
  }

  async save() {
    await this.ctx.storage.put('g', this.room.g);
  }

  async schedule(exclude) {
    const g = this.room.g;
    if (!g) return;
    const a = E.nextAction(g, this.online(exclude));
    await this.ctx.storage.setAlarm(Date.now() + (a ? a.delay : IDLE_MS));
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > MAX_MSG) return;
    let m;
    try { m = JSON.parse(data); } catch (_) { return; }
    if (!m || typeof m !== 'object') return;

    let id = this.idOf(ws);
    if (m.t === 'hi') {
      if (typeof m.id !== 'string' || m.id.length < 8 || m.id.length > 64) return this.send(ws, { t: 'err', e: 'bad' });
      id = m.id;
      ws.serializeAttachment({ id });
    }
    if (!id) return;

    const on = this.online();
    on.add(id);
    const out = E.handle(this.room, id, m, on);
    if (out.err) {
      this.send(ws, { t: 'err', e: out.err });
      if (m.t === 'hi') ws.serializeAttachment({ id: null });
      return;
    }
    if (out.react) {
      const now = Date.now();
      if (now - (this.lastReact.get(id) || 0) > 600) {
        this.lastReact.set(id, now);
        for (const w of this.ctx.getWebSockets()) this.send(w, { t: 'react', s: out.react.s, e: out.react.e });
      }
      return;
    }
    if (m.t === 'leave') ws.serializeAttachment({ id: null });
    if (out.changed) await this.save();
    if (m.t === 'hi' && !out.changed) {
      const g = this.room.g;
      this.send(ws, { t: 'state', g: this.view(g, this.online()), me: E.seatOf(g, id) });
    }
    this.broadcast();
    await this.schedule();
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch (_) { /* already closed */ }
    this.broadcast(ws);
    await this.schedule(ws);
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    const g = this.room.g;
    if (!g) return;
    const on = this.online();
    const act = E.nextAction(g, on);
    if (act) {
      if (E.runAction(g, act)) { await this.save(); this.broadcast(); }
      await this.schedule();
      return;
    }
    if (on.size === 0) {
      // nobody here and nothing due: a day of quiet and the room goes
      const last = (await this.ctx.storage.get('seen')) || 0;
      if (Date.now() - last > IDLE_MS - 1000) { await this.ctx.storage.deleteAll(); this.room.g = null; return; }
    }
    await this.ctx.storage.put('seen', Date.now());
    await this.schedule();
  }
}

function originOk(request) {
  const o = request.headers.get('Origin');
  if (!o) return true;
  try {
    const h = new URL(o).hostname;
    return h === new URL(request.url).hostname || h === 'localhost' || h === '127.0.0.1';
  } catch (_) { return false; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ws\/([A-Z]{4})$/);
    if (!m) return new Response('Not found', { status: 404 });
    if (!originOk(request)) return new Response('Forbidden', { status: 403 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
    return stub.fetch(request);
  },
};
