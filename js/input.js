// Keyboard, gamepad and touch input, all reduced to the simulation's button mask plus a queue of menu actions.
import { U, D, L, R, P, H, K, W, B, S, T, X } from './sim.js';

export const ACTIONS = ['up', 'down', 'left', 'right', 'fp', 'bp', 'fk', 'bk', 'block', 'throw', 'special', 'super'];
export const LABEL = { up: 'Jump', down: 'Crouch', left: 'Left', right: 'Right', fp: 'Front punch', bp: 'Back punch', fk: 'Front kick', bk: 'Back kick', block: 'Block', throw: 'Throw', special: 'Easy special', super: 'Super' };
const BIT = { up: U, down: D, left: L, right: R, fp: P, bp: H, fk: K, bk: W, block: B, throw: T, special: S, super: X };

export const DEFAULTS = {
  kb: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', fp: 'KeyJ', bp: 'KeyI', fk: 'KeyK', bk: 'KeyL', block: 'Space', throw: 'KeyU', special: 'KeyO', super: 'KeyP' },
  kbL: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', fp: 'KeyF', bp: 'KeyG', fk: 'KeyV', bk: 'KeyB', block: 'Space', throw: 'KeyT', special: 'KeyR', super: 'KeyQ' },
  kbR: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fp: 'KeyK', bp: 'KeyL', fk: 'Comma', bk: 'Period', block: 'Slash', throw: 'KeyO', special: 'KeyP', super: 'KeyI' },
  // Standard gamepad indices, laid out like the arcade fighters this genre comes from:
  // punches on the left and top face buttons, kicks on the bottom and right, block on the right trigger.
  pad: { up: 12, down: 13, left: 14, right: 15, fp: 2, bp: 3, fk: 0, bk: 1, block: 7, throw: 4, special: 5, super: 6 },
};
const KEYNAME = { Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt', Enter: 'Enter', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Tab: 'Tab' };
export const keyName = (c) => KEYNAME[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
const XB = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→'], PS = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→'], NS = ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', '↑', '↓', '←', '→'];
export const padKind = (p) => (/054c|sony|dualsense|dualshock|playstation|^wireless controller/i.test(p?.id || '') ? 'ps' : /057e|nintendo|pro controller|joy-?con/i.test(p?.id || '') ? 'ns' : 'xb');
export const padName = (i, kind) => ({ ps: PS, ns: NS, xb: XB }[kind] || XB)[i] || 'B' + i;
const TOUCHNAME = { fp: 'FP', bp: 'BP', fk: 'FK', bk: 'BK', special: 'Special' };
const SUPER_COMBO = [6, 7]; // both triggers

const MENUKEY = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', KeyJ: 'ok', KeyF: 'ok', Escape: 'back', Backspace: 'back' };
const MENUPAD = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'ok', 1: 'back', 9: 'start', 3: 'alt' };

export class Input {
  constructor() {
    this.keys = new Set(); this.hit = new Set(); this.menu = []; this.touch = this.tapped = 0; this.pads = []; this.prev = {}; this.rep = {}; this.last = 'kb'; this.slots = ['solo', null]; this.capture = null; this.onConnect = null; this.game = false;
    this.maps = structuredClone(DEFAULTS); try { const q = JSON.parse(localStorage.getItem('gv.keys') || '{}'); for (const k in this.maps) Object.assign(this.maps[k], q[k]); } catch { /* storage may be blocked */ }
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input,select,textarea')) return; if (e.metaKey || e.ctrlKey && e.code.startsWith('Key') && !this.game) return;
      if (this.capture?.kind === 'key') { e.preventDefault(); const c = this.capture; this.capture = null; c.done(e.code === 'Escape' ? null : e.code); return; }
      if (!e.repeat) { this.keys.add(e.code); this.hit.add(e.code); if (this.last !== 'kb') { this.last = 'kb'; this.onDevice?.(); } }
      const a = MENUKEY[e.code]; if (!(e.repeat && !['up', 'down', 'left', 'right'].includes(a))) this.menu.push({ a: a === 'back' && this.game ? 'start' : a, dev: 'kb', code: e.code });
      if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash', 'Quote', 'Backspace'].includes(e.code) && (this.game || e.code !== 'Tab')) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space' && !e.target.closest?.('input')) e.preventDefault(); }); addEventListener('blur', () => { this.keys.clear(); this.touch = 0; });
    addEventListener('gamepadconnected', (e) => this.onConnect?.(e.gamepad, true)); addEventListener('gamepaddisconnected', (e) => this.onConnect?.(e.gamepad, false));
  }
  save() { try { localStorage.setItem('gv.keys', JSON.stringify(this.maps)); } catch { /* ignore */ } }
  reset(k) { this.maps[k] = { ...DEFAULTS[k] }; this.save(); }
  bind(k, act, v) { const m = this.maps[k]; for (const a in m) if (m[a] === v && a !== act) m[a] = m[act]; m[act] = v; this.save(); }

  poll(now = performance.now()) {
    let g = []; try { g = [...(navigator.getGamepads?.() || [])].filter((p) => p && p.connected && p.buttons.length > 3); } catch { /* blocked by policy */ } this.pads = g;
    g.forEach((p, n) => {
      const pr = this.prev[p.index] || {}, st = {}, ax = this.stick(p);
      p.buttons.forEach((b, i) => { st[i] = b.pressed || b.value > 0.4; }); st[12] ||= ax.y < -0.5; st[13] ||= ax.y > 0.5; st[14] ||= ax.x < -0.5; st[15] ||= ax.x > 0.5;
      for (const i in st) {
        if (st[i] && !pr[i]) {
          if (this.last !== 'pad' || this.lastPad !== p.index) { this.last = 'pad'; this.lastPad = p.index; this.onDevice?.(); } this.any = true;
          if (this.capture?.kind === 'pad') { const c = this.capture; this.capture = null; c.done(+i === 9 ? null : +i); continue; }
          if (MENUPAD[i]) { this.menu.push({ a: MENUPAD[i], dev: 'pad' + n }); this.rep[p.index + ':' + i] = now + 380; }
        } else if (st[i] && i >= 12 && now > this.rep[p.index + ':' + i]) { this.menu.push({ a: MENUPAD[i], dev: 'pad' + n }); this.rep[p.index + ':' + i] = now + 110; }
      }
      this.prev[p.index] = st;
    });
  }
  stick(p) { const a = p.axes, x = Math.abs(a[0]) > 0.35 ? a[0] : 0, y = Math.abs(a[1]) > 0.42 ? a[1] : 0; return { x: x || 0, y: y || 0 }; }
  padMask(n) {
    const p = this.pads[n]; if (!p) return 0; const m = this.maps.pad, dn = (i) => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4); let r = 0; for (const a of ACTIONS) if (a !== 'super' && dn(m[a])) r |= BIT[a];
    const { x, y } = this.stick(p); if (x < 0) r |= L; if (x > 0) r |= R; if (y < 0) r |= U; if (y > 0) r |= D;
    // Super is both triggers together by default; if it has been rebound, a single button is enough.
    if (m.super === SUPER_COMBO[0] ? dn(6) && dn(7) : dn(m.super)) r = (r & ~B) | X; return r;
  }
  keyMask(k) { const m = this.maps[k]; let r = 0; for (const a of ACTIONS) if (this.keys.has(m[a]) || this.hit.has(m[a])) r |= BIT[a]; return r; }
  // A slot is 'solo' (everything plugged in), 'kb', 'kbL', 'kbR' or 'pad0'...
  mask(i) { const s = this.slots[i]; if (!s) return 0; let r; if (s === 'solo') { r = this.keyMask('kb') | this.touch | this.tapped; this.pads.forEach((_, n) => { r |= this.padMask(n); }); } else r = s.startsWith('pad') ? this.padMask(+s[3]) : this.keyMask(s); if ((r & 12) === 12) r &= ~12; if ((r & 3) === 3) r &= ~1; return r; }
  // Keys pressed and released between two simulation steps still count once.
  flush() { this.hit.clear(); this.tapped = 0; }
  devices() { return [...this.pads.map((_, n) => 'pad' + n), 'kb', 'kbL', 'kbR']; }
  autoSlots() { const n = this.pads.length; return n >= 2 ? ['pad0', 'pad1'] : n === 1 ? ['pad0', 'kb'] : ['kbL', 'kbR']; }
  deviceName(s) { return s === 'solo' ? 'Any device' : s.startsWith('pad') ? 'Controller ' + (+s[3] + 1) : { kb: 'Keyboard', kbL: 'Keyboard, left side', kbR: 'Keyboard, right side' }[s]; }
  rumble(i, pw) { const s = this.slots[i]; if (!s || this.noRumble) return; const list = s === 'solo' ? (this.last === 'pad' ? this.pads.filter((p) => p.index === this.lastPad) : []) : s.startsWith('pad') ? [this.pads[+s[3]]] : []; for (const p of list) { const v = p?.vibrationActuator, k = Math.min(1, 0.22 + pw * 0.26); try { v?.playEffect?.('dual-rumble', { duration: 60 + pw * 70, strongMagnitude: k, weakMagnitude: k * 0.7 })?.catch?.(() => {}); } catch { /* unsupported */ } } }
  // Glyph for an action on whichever device the slot uses.
  glyph(act, slot = 'solo') { let s = slot; if (this.touchUI && !this.pads.length && s === 'solo') return { t: TOUCHNAME[act] || LABEL[act], k: 'pad touch' }; if (s === 'solo') s = this.last === 'pad' && this.pads.length ? 'pad' + Math.max(0, this.pads.findIndex((p) => p.index === this.lastPad)) : 'kb'; if (s.startsWith('pad')) { const k = padKind(this.pads[+s[3]]), i = this.maps.pad[act]; return act === 'super' && i === 6 ? { t: padName(6, k) + '+' + padName(7, k), k: 'pad ' + k } : { t: padName(i, k), k: 'pad ' + k + ' b' + i }; } return { t: keyName(this.maps[s][act]), k: 'key' }; }
}

// On-screen controls for phones and tablets.
export class Touch {
  constructor(root, input) {
    this.root = root; root.innerHTML = '<div class="t-stick"><i></i></div><div class="t-btns">' + [['fp', 'FP'], ['bp', 'BP'], ['fk', 'FK'], ['bk', 'BK'], ['block', 'Block'], ['throw', 'Throw'], ['special', 'Special'], ['super', 'Super']].map(([a, l]) => `<button class="t-${a}" data-a="${a}" tabindex="-1">${l}</button>`).join('') + '</div>';
    const st = root.querySelector('.t-stick'), kn = st.firstChild; let id = null, dir = 0, btn = 0; const up = () => { input.touch = dir | btn; };
    const mv = (e) => { const r = st.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, d = Math.hypot(x, y), m = r.width / 2; dir = 0; if (d > m * 0.24) { const a = Math.atan2(y, x) / Math.PI * 4; const s = (Math.round(a) + 8) % 8; dir = [R, R | D, D, L | D, L, L | U, U, R | U][s]; } const k = Math.min(1, (m * 0.7) / (d || 1)); kn.style.transform = `translate(${x * k}px,${y * k}px)`; up(); };
    st.addEventListener('pointerdown', (e) => { id = e.pointerId; st.setPointerCapture(id); mv(e); e.preventDefault(); }); st.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); const end = (e) => { if (e.pointerId !== id) return; id = null; dir = 0; kn.style.transform = ''; up(); }; st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    for (const b of root.querySelectorAll('button')) { const bit = BIT[b.dataset.a], off = () => { btn &= ~bit; b.classList.remove('on'); up(); }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); btn |= bit; input.tapped |= bit; b.classList.add('on'); up(); navigator.vibrate?.(8); }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); }
  }
}
