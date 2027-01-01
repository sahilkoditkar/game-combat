// Peer-to-peer link between two browsers over WebRTC. A public PeerJS server introduces them; the fight itself
// travels directly between the players.
import { Peer } from '../vendor/peerjs.bundle.js';

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', PRE = 'grimverdict-';
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (v) => ALPHA[v % ALPHA.length]).join('');
export const cleanCode = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function peerOpts() { const b = new URLSearchParams(location.search).get('broker'); if (!b) return { debug: 0 }; const [host, port] = b.split(':'); return { host, port: +port || 9000, path: '/', secure: false, debug: 0, config: { iceServers: [] } }; }

export class Link {
  // on: { code, open, msg, fast, close, error }
  constructor(on) { this.on = on; this.ping = 0; this.dead = false; this.lastSeen = 0; }
  host() { this.isHost = true; this.tries = 0; this.listen(); }
  listen() {
    this.code = makeCode(); const p = (this.peer = new Peer(PRE + this.code, peerOpts()));
    p.on('open', () => this.on.code?.(this.code)); p.on('connection', (c) => { if (this.ctl && c.label === 'ctl') { c.on('open', () => { c.send({ k: 'full' }); setTimeout(() => c.close(), 400); }); return; } this.wire(c); }); this.errors(p);
  }
  join(code) { this.isHost = false; this.code = cleanCode(code); const p = (this.peer = new Peer(peerOpts())); p.on('open', () => { this.wire(p.connect(PRE + this.code, { label: 'ctl', reliable: true, serialization: 'json' })); this.timer = setTimeout(() => { if (!this.ready) this.fail('The room did not answer. Check the code, or ask your friend to open a new room.'); }, 20000); }); this.errors(p); }
  errors(p) {
    p.on('error', (e) => { if (this.dead) return; if (e.type === 'unavailable-id' && this.isHost && this.tries++ < 4) { p.destroy(); this.listen(); return; } if (this.ready) return; // the match no longer needs the introduction server
      this.fail({ 'peer-unavailable': 'No room with that code. It may have closed.', network: 'The matchmaking server could not be reached. Check your connection and try again.', 'server-error': 'The matchmaking server is not answering. Try again in a minute.', 'browser-incompatible': 'This browser does not support direct connections.' }[e.type] || 'The connection failed. Try again.'); });
    p.on('disconnected', () => { if (!this.dead && !this.ready) setTimeout(() => { if (!this.dead && !p.destroyed && p.disconnected) p.reconnect(); }, 1500); });
  }
  wire(c) {
    if (c.label === 'fast') { this.fastC = c; c.on('data', (d) => { this.lastSeen = performance.now(); this.on.fast?.(d); }); return; } this.ctl = c;
    c.on('open', () => { clearTimeout(this.timer); this.ready = true; this.lastSeen = performance.now(); if (!this.isHost) { const q = this.peer.connect(PRE + this.code, { label: 'fast', reliable: false, serialization: 'json' }); this.wire(q); } this.iv = setInterval(() => { this.send({ k: 'ping', t: performance.now() }); if (performance.now() - this.lastSeen > 9000) this.drop(); }, 1000); this.on.open?.(); });
    c.on('data', (d) => { this.lastSeen = performance.now(); if (d.k === 'ping') this.send({ k: 'pong', t: d.t }); else if (d.k === 'pong') { const r = performance.now() - d.t; this.ping = this.ping ? this.ping * 0.7 + r * 0.3 : r; } else if (d.k === 'full') this.fail('That room already has two players.'); else if (d.k === 'bye') this.drop(); else this.on.msg?.(d); });
    c.on('close', () => this.drop()); c.on('error', () => this.drop());
  }
  send(o) { if (this.ctl?.open) this.ctl.send(o); }
  fast(o) { if (this.fastC?.open) { if ((this.fastC.dataChannel?.bufferedAmount || 0) < 65536) this.fastC.send(o); } else this.send({ k: 'i', ...o }); }
  fail(m) { if (this.dead) return; this.close(); this.on.error?.(m); }
  drop() { if (this.dead) return; const r = this.ready; this.close(); if (r) this.on.close?.(); }
  close() { if (this.dead) return; if (this.ready) this.send({ k: 'bye' }); this.dead = true; clearInterval(this.iv); clearTimeout(this.timer); setTimeout(() => this.peer?.destroy(), 250); }
}
