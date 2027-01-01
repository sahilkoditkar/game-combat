// DOM helpers, menu navigation and the in-fight display.
import { ROSTER } from './roster.js';
import { maxHp } from './sim.js';

export const $ = (q, r = document) => r.querySelector(q);
export function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const k in props) { const v = props[k]; if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else if (k === 'style') e.style.cssText = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c); return e;
}

const ARROW = { F: 0, D: 90, B: 180, U: 270 };
// Direction arrow as seen on screen; face = -1 flips forward and back.
export const arrow = (d, face = 1) => h('b.g.dir', { role: 'img', 'aria-label': { F: 'forward', B: 'back', D: 'down', U: 'up' }[d], html: `<svg viewBox="0 0 20 20" style="transform:rotate(${face < 0 && (d === 'F' || d === 'B') ? ARROW[d] + 180 : ARROW[d]}deg)"><path d="M3 8h7V3.5L17.5 10 10 16.5V12H3z"/></svg>` });
export const glyph = (g) => h('b.g.' + g.k.replace(/ /g, '.'), {}, g.t);
const BTN = ['', 'fp', 'bp', 'fk', 'bk'];
export const command = (cmd, input, slot, face = 1) => h('span.cmd', {}, [...cmd].map((c) => (c >= '1' && c <= '4' ? glyph(input.glyph(BTN[c], slot)) : arrow(c, face))));

// Keyboard and controller movement between whatever is focusable on the current screen.
export class Nav {
  constructor(audio) { this.audio = audio; this.root = null; this.mem = new Map(); }
  items() { return this.root ? [...this.root.querySelectorAll('[data-nav]')].filter((e) => !e.disabled && e.offsetParent !== null) : []; }
  cur() { const a = document.activeElement; return this.root?.contains(a) && a.hasAttribute('data-nav') ? a : null; }
  set(root, key) { this.root = root; this.key = key; const it = this.items(), m = it[this.mem.get(key) ?? -1]; const t = root.querySelector('[data-first]') || m || it[0]; t?.focus({ preventScroll: true }); t?.scrollIntoView?.({ block: 'nearest' }); }
  act(a) {
    const it = this.items(); if (!it.length) return false; let c = this.cur(); if (!c) { it[0].focus(); return true; }
    if (a === 'ok') { this.mem.set(this.key, it.indexOf(c)); c.click(); return true; } if ((a === 'left' || a === 'right') && c.cycle) { c.cycle(a === 'left' ? -1 : 1); this.audio.ui('move'); return true; } if (!['up', 'down', 'left', 'right'].includes(a)) return false;
    const r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, v = a === 'up' || a === 'down', sg = a === 'down' || a === 'right' ? 1 : -1; let best = null, bd = 1e9;
    for (const e of it) { if (e === c) continue; const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - x, dy = q.top + q.height / 2 - y, main = (v ? dy : dx) * sg, side = Math.abs(v ? dx : dy); const ov = v ? Math.min(r.right, q.right) - Math.max(r.left, q.left) : Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (main < 4) continue; if (!v && ov <= 0) continue; const d = main + (ov > 0 ? 0 : side * 2.2); if (d < bd) { bd = d; best = e; } }
    if (!best && v) best = sg > 0 ? it[0] : it[it.length - 1]; if (best && best !== c) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest' }); this.audio.ui('move'); } return true;
  }
}

// A labelled value that left/right (or a click) steps through.
export function cycler(label, opts, get, put, extra = {}) {
  const val = h('span.v'), e = h('button.cycle', { 'data-nav': true, type: 'button', ...extra }, h('span.l', {}, label), h('span.c', {}, h('i.ar', { html: '<svg viewBox="0 0 10 16"><path d="M8 2 2 8l6 6"/></svg>' }), val, h('i.ar', { html: '<svg viewBox="0 0 10 16"><path d="m2 2 6 6-6 6"/></svg>' })));
  const sync = () => { const o = opts(); const i = Math.max(0, o.findIndex((q) => q[0] === get())); val.textContent = o[i][1]; e.setAttribute('aria-label', label + ': ' + o[i][1]); };
  e.cycle = (d) => { const o = opts(), i = Math.max(0, o.findIndex((q) => q[0] === get())); put(o[(i + d + o.length) % o.length][0]); sync(); }; e.sync = sync; e.addEventListener('click', (ev) => { const r = e.querySelector('.c').getBoundingClientRect(); e.cycle(ev.clientX && ev.clientX < r.left + r.width * 0.3 && ev.clientX > r.left - 10 ? -1 : 1); }); sync(); return e;
}

const seal = '<svg viewBox="0 0 40 40"><path class="w" d="M36.6 17.8Q38.2 20.0 36.8 22.3Q35.4 24.5 35.4 27.2Q35.3 29.8 32.8 30.8Q30.2 31.8 28.9 34.2Q27.6 36.6 25.0 36.5Q22.4 36.4 19.9 37.2Q17.4 38.0 15.4 36.3Q13.3 34.6 10.7 34.2Q8.1 33.8 7.5 31.1Q6.9 28.4 4.7 26.8Q2.5 25.1 3.0 22.6Q3.4 20.0 3.0 17.4Q2.5 14.9 4.5 13.1Q6.5 11.3 7.3 8.8Q8.1 6.2 10.8 6.0Q13.5 5.8 15.5 3.9Q17.4 2.0 19.9 2.8Q22.4 3.6 25.0 3.5Q27.6 3.4 29.1 5.6Q30.5 7.8 32.9 9.0Q35.3 10.2 35.1 12.9Q35.0 15.6 36.6 17.8z"/><circle cx="20" cy="20" r="11.500" class="r"/><path class="m" d="M13 15h14M20 12v16M14.500 15l-3 6.500h6zM25.500 15l-3 6.500h6zM16 28h8"/></svg>';
export const SEAL = seal;

export class Hud {
  constructor(root, input) {
    this.root = root; this.input = input; root.innerHTML = `
    <div class="bars"><div class="side p0"><div class="hp"><i class="lag"></i><i class="fill"></i></div><div class="row"><span class="nm"></span><span class="seals"></span><span class="tag"></span></div></div>
    <div class="clock"><span></span></div>
    <div class="side p1"><div class="hp"><i class="lag"></i><i class="fill"></i></div><div class="row"><span class="nm"></span><span class="seals"></span><span class="tag"></span></div></div></div>
    <div class="combo c0"><b></b><span></span></div><div class="combo c1"><b></b><span></span></div>
    <div class="meters"><div class="mt m0"><div><i></i></div><span></span></div><div class="mt m1"><div><i></i></div><span></span></div></div>
    <div class="call" aria-live="polite"></div><div class="card"></div><div class="prompt"></div><div class="net"></div>`;
    const q = (s) => $(s, root); this.e = [0, 1].map((i) => ({ hp: q(`.p${i} .fill`), lag: q(`.p${i} .lag`), bar: q(`.p${i} .hp`), nm: q(`.p${i} .nm`), seals: q(`.p${i} .seals`), tag: q(`.p${i} .tag`), mt: q(`.m${i} i`), mw: q(`.m${i}`), ml: q(`.m${i} span`), cb: q(`.c${i}`) })); this.clock = q('.clock span'); this.callE = q('.call'); this.card = q('.card'); this.prompt = q('.prompt'); this.net = q('.net');
  }
  begin(s, o = {}) {
    this.o = { human: [true, false], slots: ['solo', null], tags: ['', ''], ...o }; this.lag = [1, 1]; this.hold = [0, 0]; this.cbT = [0, 0]; this.cbN = [0, 0]; this.last = {}; this.calls = []; this.callT = 0; this.say = ''; this.call('');
    for (const i of [0, 1]) { const c = ROSTER[s.p[i].c], e = this.e[i]; e.nm.textContent = c.name; e.tag.textContent = this.o.tags[i]; this.root.style.setProperty('--a' + i, c.accent); e.seals.innerHTML = this.o.noClock ? '' : Array(s.need).fill(seal).join(''); e.cb.classList.remove('on'); }
    this.meterLabels(); this.card.className = 'card'; this.prompt.className = 'prompt'; this.net.textContent = ''; this.root.hidden = false;
  }
  meterLabels() { for (const i of [0, 1]) { const e = this.e[i].ml; e.replaceChildren(); if (this.o?.human[i]) { const g = this.input.glyph('super', this.o.slots[i]); e.append(...(g.k.includes('touch') ? ['Super'] : ['Super ', glyph(g)])); } else e.textContent = 'Super'; } this.promptKey = ''; }
  end() { this.root.hidden = true; }
  // Large words in the middle of the screen.
  call(t, cls = '', dur = 70) { this.callT = dur; if (!t) { this.callE.className = 'call'; return; } this.callE.className = 'call'; this.callE.replaceChildren(...t.split('\n').map((q, i) => h(i ? 'small' : 'strong', {}, q))); void this.callE.offsetWidth; this.callE.className = 'call on ' + cls; }
  set(k, v, fn) { if (this.last[k] !== v) { this.last[k] = v; fn(v); } }

  tick(s) {
    for (const i of [0, 1]) {
      const f = s.p[i], e = this.e[i], r = Math.max(0, f.hp / maxHp(s, i)); this.set('hp' + i, r.toFixed(3), (v) => { e.hp.style.transform = `scaleX(${v})`; e.bar.classList.toggle('low', r < 0.25 && r > 0); });
      const busy = s.p[1 - i].combo > 0 || s.cine; if (r < this.lag[i]) { if (busy) this.hold[i] = 22; else if (this.hold[i] > 0) this.hold[i]--; else this.lag[i] = Math.max(r, this.lag[i] - 0.012); } else this.lag[i] = r; this.set('lg' + i, this.lag[i].toFixed(3), (v) => { e.lag.style.transform = `scaleX(${v})`; });
      this.set('mt' + i, Math.floor(f.mt), (v) => { e.mt.style.transform = `scaleX(${v / 100})`; e.mw.classList.toggle('full', v >= 100); }); this.set('w' + i, f.wins, (v) => [...e.seals.children].forEach((q, n) => q.classList.toggle('on', n < v)));
      const n = f.combo; if (n >= 2 && n !== this.cbN[i]) { this.cbT[i] = 75; e.cb.firstChild.textContent = n; e.cb.lastChild.textContent = `hits, ${Math.round((f.comboD / maxHp(s, 1 - i)) * 100)}%`; e.cb.classList.remove('on'); void e.cb.offsetWidth; e.cb.classList.add('on'); } this.cbN[i] = n; if (this.cbT[i] > 0 && --this.cbT[i] === 0) e.cb.classList.remove('on');
    }
    this.set('ck', this.o.noClock ? '∞' : Math.max(0, s.clock), (v) => { this.clock.textContent = v; this.clock.parentNode.classList.toggle('low', s.clock <= 10); });
    if (this.callT > 0 && --this.callT === 0) this.callE.className = 'call'; this.intro(s); this.finish(s); this.set('cine', !!s.cine || s.ph === 'finisher', (v) => this.root.classList.toggle('cine', v));
  }
  intro(s) { const k = s.ph === 'intro' && s.round === 1 && s.pt < 66 ? (s.pt < 33 ? 0 : 1) : -1; this.set('card', k, () => { if (k < 0) { this.card.className = 'card'; return; } const c = ROSTER[s.p[k].c]; this.card.className = 'card'; this.card.replaceChildren(h('strong', {}, c.name), h('span', {}, c.title)); void this.card.offsetWidth; this.card.className = 'card on s' + k; }); }
  finish(s) {
    const w = s.ph === 'finish' && s.p[s.loser].st === 'dizzy' && this.o.human[s.winner] ? s.winner : -1, f = w >= 0 ? s.p[w] : null, face = f ? (s.p[s.loser].x >= f.x ? 1 : -1) : 0, key = w + ':' + face; if (this.promptKey === key) return; this.promptKey = key;
    if (!f) { this.prompt.className = 'prompt'; return; } const c = ROSTER[f.c], sl = this.o.slots[w]; this.prompt.replaceChildren(h('strong', {}, c.finisher.name), h('span.cmds', {}, command(c.finisher.cmd, this.input, sl, face), h('em', {}, 'or'), h('span.cmd', {}, arrow('D'), glyph(this.input.glyph('special', sl))))); this.prompt.className = 'prompt on';
  }
}
