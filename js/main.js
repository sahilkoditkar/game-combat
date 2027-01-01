// Game flow: screens, match setup, the fixed-step loop and online sessions.
import { ROSTER, STAGES } from './roster.js';
import { newMatch, step, maxHp, INTRO_LEN } from './sim.js';
import { CPU, LEVELS } from './ai.js';
import { View } from './render/view.js';
import { loadModels, LITE } from './render/body.js';
import { loadMoves } from './render/moves.js';
import { Audio } from './audio.js';
import { Input, Touch, ACTIONS, LABEL, keyName, padName, padKind } from './input.js';
import { Rollback } from './rollback.js';
import { Link, cleanCode } from './net.js';
import { $, h, Nav, Hud, cycler, command, arrow, glyph, SEAL } from './ui.js';

const VERSION = 1, TICK = 1000 / 60, pick = (a) => a[Math.floor(Math.random() * a.length)], coarse = matchMedia('(pointer: coarse)').matches;
const store = { get(k, d) { try { return { ...d, ...JSON.parse(localStorage.getItem('gv.' + k) || '{}') }; } catch { return { ...d }; } }, set(k, v) { try { localStorage.setItem('gv.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const opt = store.get('set', { quality: 'auto', blood: true, sfx: 0.8, music: 0.5, voice: true, rumble: true, rounds: 2, level: 1, stage: 'random' });
const save = store.get('save', { cleared: {}, last: 0 });

const audio = new Audio(opt), input = new Input(), nav = new Nav(audio), screen = $('#screen'), overlay = $('#overlay'), hud = new Hud($('#hud'), input); input.noRumble = !opt.rumble; input.touchUI = coarse;
let view, game = null, backFn = null, onMenu = null, lastLook = [null, null];
const portraits = [];

// ------------------------------------------------------------------ screens
function show(cls, kids, { back = null, menu = null, key = cls } = {}) { const a = nav.root && !screen.hidden ? nav.cur() : null; if (a) nav.mem.set(nav.key, nav.items().indexOf(a)); screen.className = cls; screen.hidden = false; if (view) view.cam.shift = cls === 'title' && innerWidth > innerHeight * 1.2 ? 0.2 : 0; hud.root.classList.toggle('off', !overlay.hidden); screen.replaceChildren(...[kids].flat().filter(Boolean)); backFn = back; onMenu = menu; nav.set(screen, key); }
function hide() { screen.hidden = true; view.cam.shift = 0; hud.root.classList.remove('off'); screen.replaceChildren(); nav.root = null; backFn = onMenu = null; document.activeElement?.blur?.(); }
const btn = (label, fn, props = {}) => h('button.item', { type: 'button', 'data-nav': true, onclick: () => { audio.unlock(); audio.ui('ok'); fn(); }, ...props }, label);
const backBtn = (fn, label = 'Back') => h('button.back', { type: 'button', 'data-nav': true, onclick: () => { audio.ui('back'); fn(); } }, label);
let toastT = 0; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const b = e.target.closest?.('[data-nav]'); if (b && nav.root?.contains(b) && document.activeElement?.tagName !== 'INPUT') b.focus({ preventScroll: true }); });

function title() {
  closeLink(); if (game?.kind !== 'demo') demo(); audio.play('menu'); history.replaceState(null, '', location.pathname + brokerQ('?')); const d = h('p.desc', { 'aria-live': 'polite' });
  const it = (l, t, fn) => btn(l, fn, { onfocus: () => { d.textContent = t; } });
  show('title', [h('h1', { 'aria-label': 'Grim Verdict' }, h('span', {}, 'Grim'), h('span', {}, 'Verdict')), h('nav', {},
    it('Tower', 'Play alone. Beat all six fighters in a row, each harder than the last, to see your ending.', () => select('tower')),
    it('Versus computer', 'Pick both fighters, the stage and how hard it hits back.', () => select('cpu')),
    it('Two players, one screen', 'Plug in two controllers, or share the keyboard.', () => select('local')),
    it('Play online', 'Send a friend a link and fight from your own machines.', () => online()),
    it('Practice', 'An opponent who never falls, and a full super meter.', () => select('practice')),
    it('Moves and controls', 'Every command, and the buttons that perform them.', () => moves(title)),
    it('Settings', 'Graphics, blood, sound and rounds.', () => settings(title))), d]);
}
function brokerQ(p) { const b = new URLSearchParams(location.search).get('broker'); return b ? p + 'broker=' + b : ''; }

function settings(back) {
  const pct = Array.from({ length: 11 }, (_, i) => [i / 10, i ? i * 10 + '%' : 'Off']), onoff = [[true, 'On'], [false, 'Off']], put = (k, fn) => (v) => { opt[k] = v; store.set('set', opt); fn?.(v); };
  show('panel settings', [h('h2', {}, 'Settings'), h('div.list', {},
    cycler('Graphics', () => [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], () => opt.quality, put('quality', applyQuality)),
    cycler('Blood', () => onoff, () => opt.blood, put('blood', (v) => view.setBlood(v))),
    cycler('Sound effects', () => pct, () => opt.sfx, put('sfx', () => { audio.set(opt); audio.hit(2); })),
    cycler('Music', () => pct, () => opt.music, put('music', () => audio.set(opt))),
    cycler('Announcer', () => onoff, () => opt.voice, put('voice', (v) => { audio.set(opt); if (v) audio.say('Fight'); })),
    cycler('Controller rumble', () => onoff, () => opt.rumble, put('rumble', (v) => { input.noRumble = !v; if (v) input.rumble(0, 2); })),
    cycler('Rounds to win', () => [[1, '1'], [2, '2'], [3, '3']], () => opt.rounds, put('rounds')),
    document.documentElement.requestFullscreen ? cycler('Full screen', () => onoff, () => !!document.fullscreenElement, (v) => { v ? document.documentElement.requestFullscreen().catch(() => toast('Use your mouse or keyboard to go full screen.')) : document.exitFullscreen(); }) : null), backBtn(back)], { back });
}

// ------------------------------------------------------------------ moves and controls
const AB = (a) => glyph(input.glyph(a));
function moveList(c, face = 1) {
  const r = ROSTER[c], row = (n, ...k) => h('li', {}, h('span', {}, n), h('span.cmds', {}, k)), or = () => h('em', {}, 'or'), one = (...k) => h('span.cmd', {}, k); const sp = (k, d) => row(r.sp[k].name, command(r.sp[k].cmd, input, 'solo', face), or(), one(d && arrow(d, face), AB('special')));
  return [h('section', {}, h('h3', {}, 'Specials'), h('ul', {}, sp('s1'), sp('s2', 'F'), sp('s3', 'D'), row(r.super.name + ' (full meter)', one(AB('super'))), row(r.finisher.name + ' (finisher)', command(r.finisher.cmd, input, 'solo', face), or(), one(arrow('D'), AB('special'))))),
    h('section', {}, h('h3', {}, 'Everyone'), h('ul', {}, row('Uppercut', one(arrow('D'), AB('bp'))), row('Sweep', one(arrow('B', face), AB('bk'))), row('Overhead', one(arrow('F', face), AB('bp'))), row('Launching knee', one(arrow('F', face), AB('bk'))), row('Throw', one(AB('throw')), or(), one(AB('fp'), AB('fk'))), row('Dash', one(arrow('F', face), arrow('F', face))), row('Combo', one(AB('fp'), AB('fp'), AB('bp'), AB('special'))), row('Block low', one(arrow('D'), AB('block')))))];
}
let mvC = 0, mvTab = 'moves', restore = null;
function moves(back) {
  const body = h('div.body'), tabs = [['moves', 'Moves'], ['kb', 'Keyboard'], ['pad', 'Controller']]; let first = true;
  const draw = (focus) => {
    const k = []; if (mvTab === 'moves') k.push(h('div.who', {}, ROSTER.map((r, i) => h('button.chip', { type: 'button', 'data-nav': true, 'aria-pressed': String(i === mvC), style: `--a:${r.accent}`, onclick: () => { mvC = i; audio.ui('move'); draw(`.who button:nth-child(${i + 1})`); } }, r.name))), h('div.mv', {}, moveList(mvC)));
    else if (mvTab === 'kb') k.push(h('div.maps', {}, [['kb', 'One player'], ['kbL', 'Two players, left'], ['kbR', 'Two players, right']].map(([m, l]) => bindTable(m, l, draw))));
    else k.push(h('div.maps', {}, bindTable('pad', input.pads[0] ? 'Controller' : 'Controller (none connected)', draw), h('p.note', {}, 'Move with the D-pad or left stick. Pull both triggers together for your super. The first controller is player 1, the second is player 2. If yours isn’t noticed, press any button on it.')));
    body.replaceChildren(...k); for (const t of tb.children) t.setAttribute('aria-pressed', String(t.dataset.t === mvTab)); if (focus) $(focus, screen)?.focus({ preventScroll: true });
  };
  const tb = h('div.tabs', {}, tabs.map(([t, l]) => h('button.tab', { type: 'button', 'data-nav': true, 'data-t': t, onclick: () => { mvTab = t; audio.ui('move'); draw(); } }, l))); show('panel moves', [h('h2', {}, 'Moves and controls'), tb, body, backBtn(back)], { back }); draw(); nav.items()[0]?.focus(); restore = () => { if (screen.classList.contains('moves')) draw(); }; first = false;
}
function bindTable(m, label, draw) {
  const pad = m === 'pad', kind = padKind(input.pads[0]), show1 = (v, a) => (pad ? (a === 'super' && v === 6 ? padName(6, kind) + ' + ' + padName(7, kind) : padName(v, kind)) : keyName(v));
  return h('section.bind', {}, h('h3', {}, label), h('ul', {}, ACTIONS.map((a) => h('li', {}, h('button.key1', { type: 'button', 'data-nav': true, 'data-b': m + a, onclick: (e) => { const b = e.currentTarget, v = b.lastChild; b.classList.add('wait'); v.textContent = pad ? 'Press a button' : 'Press a key'; setTimeout(() => { input.capture = { kind: pad ? 'pad' : 'key', done: (code) => { if (code !== null) input.bind(m, a, code); draw(`[data-b="${m + a}"]`); } }; }, 60); } }, h('span', {}, LABEL[a]), h('b', {}, show1(input.maps[m][a], a)))))), h('button.small', { type: 'button', 'data-nav': true, onclick: () => { input.reset(m); draw(); } }, 'Reset to default'));
}

// ------------------------------------------------------------------ fighter select
let sel = null;
function preview() {
  const s = newMatch({ c0: sel.cur[0], c1: sel.cur[1] }); s.ph = 'select'; for (const i of [0, 1]) { const f = s.p[i]; f.st = sel.lock[i] ? 'win' : 'idle'; f.x = sel.vis(i) ? (sel.solo ? 0 : i ? 0.82 : -0.82) : 60; } return s;
}
function look(i) { const c = sel.cur[i], alt = i === 1 && sel.cur[0] === c; view.setFighter(i, c, alt); if (i === 0) view.setFighter(1, sel.cur[1], sel.cur[0] === sel.cur[1]); view.f[i].px = null; game.s = preview(); view.cinema.reset(); }
function select(mode, keep) {
  const loc = mode === 'local', net = mode === 'online'; if (!keep) sel = null; const prev = sel?.cur || [save.last, (save.last + 1 + Math.floor(Math.random() * 5)) % 6];
  sel = { mode, cur: prev, lock: [false, false], who: 0, solo: mode === 'tower', setup: false, vis: (i) => mode === 'tower' ? i === 0 : loc || net ? net ? i === link.me || sel.theirs : true : i === 0 || sel.lock[0] }; if (net) { sel.who = link.me; sel.theirs = false; link.mine = link.pick = undefined; }
  input.slots = loc ? input.autoSlots() : ['solo', null]; hud.end(); setTouch(false); game = { kind: 'preview', s: null }; view.audio = null; view.setStage(opt.stage === 'random' ? view.stage?.id || 'court' : opt.stage); view.setFighter(0, sel.cur[0], false); view.setFighter(1, sel.cur[1], sel.cur[0] === sel.cur[1]); game.s = preview(); view.restart(); audio.play('menu'); audio.say('Choose your fighter'); drawSelect();
}
function plate(i) {
  const r = ROSTER[sel.cur[i]], on = sel.vis(i), mine = sel.mode === 'online' && i === link.me, who = sel.mode === 'local' ? 'Player ' + (i + 1) : sel.mode === 'online' ? (mine ? 'You' : 'Opponent') : i ? 'Opponent' : 'You';
  if (!on && sel.mode !== 'online') return null; return h(`div.plate.p${i}${sel.lock[i] ? '.locked' : ''}`, { style: `--a:${r.accent}` }, h('p.who', {}, who + (sel.mode === 'local' ? ', ' + input.deviceName(input.slots[i]).toLowerCase() : '')), on ? [h('h2', {}, r.name), h('p.ti', {}, r.title), i === sel.who || sel.mode === 'local' || sel.lock[i] ? [h('p.bio', {}, r.bio), h('dl', {}, ['Power', 'Speed', 'Range'].map((n, k) => [h('dt', {}, n), h('dd', { 'aria-label': r.stats[k] + ' of 5' }, Array.from({ length: 5 }, (_, q) => h('i' + (q < r.stats[k] ? '.on' : ''))))]))] : null] : sel.mode === 'online' ? h('p.ti', {}, 'Choosing…') : null);
}
function drawSelect() {
  const loc = sel.mode === 'local', net = sel.mode === 'online', turn = loc ? null : sel.who, title = sel.setup ? '' : loc ? 'Choose your fighters' : net ? (sel.lock[link.me] ? 'Waiting for your opponent' : 'Choose your fighter') : sel.who ? 'Choose your opponent' : 'Choose your fighter';
  const grid = h('div.grid', { role: 'group', 'aria-label': 'Fighters' }, ROSTER.map((r, c) => { const b = h('button.face', { type: 'button', tabindex: '-1', 'aria-label': r.name, style: `--a:${r.accent}`, onpointerenter: (e) => { if (e.pointerType === 'mouse' && !loc) hover(c); }, onclick: () => { if (loc) return; if (sel.cur[turn] === c) lock(turn); else hover(c); } }, portraits[c], h('span', {}, r.name), save.cleared[r.id] ? h('i.done', { html: SEAL, title: 'Tower cleared' }) : null); for (const i of [0, 1]) if (sel.cur[i] === c && sel.vis(i)) b.append(h(`i.cur.p${i}${sel.lock[i] ? '.locked' : ''}`, {}, h('b', {}, loc ? 'P' + (i + 1) : i === (net ? link.me : 0) ? 'You' : net ? 'Them' : 'CPU'))); return b; }));
  const kids = [title && h('p.head', {}, title), plate(0), plate(1)]; if (sel.setup) kids.push(setupPanel()); else kids.push(h('div.foot', {}, grid, loc ? h('p.hint', {}, 'Move to a fighter, then press a punch to lock in.') : net && sel.lock[link.me] ? h('p.hint', {}, 'Locked in.') : h('button.choose', { type: 'button', tabindex: '-1', onclick: () => lock(turn) }, 'Choose ' + ROSTER[sel.cur[turn]].name)));
  show('select', [...kids, backBtn(selBack)], { back: selBack, menu: sel.setup ? null : selMenu, key: 'select' + sel.setup }); if (!sel.setup) document.activeElement?.blur();
}
function hover(c, i = sel.who) { if (sel.lock[i] || sel.cur[i] === c) return; sel.cur[i] = c; audio.ui('move'); look(i); drawSelect(); }
function lock(i) {
  if (sel.lock[i]) return; sel.lock[i] = true; audio.unlock(); audio.ui('lock'); game.s = preview(); if (sel.mode !== 'online' || i === link.me) audio.say(ROSTER[sel.cur[i]].name);
  if (sel.mode === 'online') { link.mine = sel.cur[i]; link.send({ k: 'pick', c: sel.cur[i] }); drawSelect(); maybeStart(); return; } if (sel.mode === 'cpu' || sel.mode === 'practice') { if (i === 0) { sel.who = 1; look(1); } else sel.setup = true; } else if (sel.mode === 'tower' || (sel.lock[0] && sel.lock[1])) sel.setup = true; if (i === 0 && sel.mode !== 'local') { save.last = sel.cur[0]; store.set('save', save); } drawSelect();
}
function unlock(i) { sel.lock[i] = false; sel.setup = false; game.s = preview(); audio.ui('back'); drawSelect(); }
function selBack() {
  if (sel.mode === 'online') { if (sel.lock[link.me]) { link.mine = undefined; link.send({ k: 'unpick' }); unlock(link.me); } else title(); return; } if (sel.setup) { const m = sel.mode; if (m === 'local') { sel.lock = [false, false]; unlock(0); } else unlock(m === 'tower' ? 0 : 1); return; } if (sel.mode === 'local') { if (sel.lock[0] || sel.lock[1]) { sel.lock = [false, false]; unlock(0); } else title(); return; } if (sel.who === 1) { sel.who = 0; unlock(0); return; } title();
}
function selMenu(e) {
  let i = sel.who, a = e.a; if (sel.mode === 'local') {
    i = input.slots.findIndex((s) => s === e.dev || (e.dev === 'kb' && s?.startsWith('kb') && Object.values(input.maps[s]).includes(e.code))); if (e.dev === 'kb') { if (e.code === 'Escape' || e.code === 'Backspace') return selBack(); if (i < 0) return; const m = input.maps[input.slots[i]], act = ACTIONS.find((q) => m[q] === e.code); a = ['left', 'right', 'up', 'down'].includes(act) ? act : ['fp', 'bp', 'fk', 'bk'].includes(act) ? (sel.lock[i] ? 'back' : 'ok') : null; } if (i < 0) return; if (a === 'back') { if (sel.lock[i]) unlock(i); else if (e.dev !== 'kb') selBack(); return; }
  } else if (a === 'back') return selBack();
  if (a === 'left' || a === 'right') { if (!sel.lock[i]) hover((sel.cur[i] + (a === 'left' ? 5 : 1)) % 6, i); } else if (a === 'ok' || a === 'start') lock(i);
}
const TOWER = [['Merciful', [0, 0, 1, 1, 1, 2], 1], ['Fair', [0, 1, 1, 2, 2, 3], 1.1], ['Harsh', [1, 2, 2, 3, 3, 3], 1.25]];
function setupPanel() {
  const m = sel.mode, put = (k) => (v) => { opt[k] = v; store.set('set', opt); }, list = []; if (m === 'tower') { opt.tower ??= 1; list.push(cycler('Difficulty', () => TOWER.map((t, i) => [i, t[0]]), () => opt.tower, put('tower'))); } if (m === 'cpu') list.push(cycler('Difficulty', () => LEVELS.map((l, i) => [i, l.name]), () => opt.level, put('level')));
  if (m === 'practice') { opt.dummy ??= 'stand'; list.push(cycler('Opponent', () => DUMMY, () => opt.dummy, put('dummy'))); } if (m === 'local') for (const i of [0, 1]) list.push(cycler('Player ' + (i + 1), () => input.devices().map((d) => [d, input.deviceName(d)]), () => input.slots[i], (v) => { if (input.slots[1 - i] === v) input.slots[1 - i] = input.slots[i]; input.slots[i] = v; for (const c of screen.querySelectorAll('.cycle')) c.sync(); }));
  if (m !== 'tower') list.push(cycler('Stage', () => [['random', 'Any'], ...STAGES.map((s) => [s.id, s.name])], () => opt.stage, (v) => { put('stage')(v); if (v !== 'random') view.setStage(v); }));
  return h('div.setup', {}, btn(m === 'tower' ? 'Enter the tower' : 'Fight', go, { 'data-first': true, class: 'item go' }), list);
}
const DUMMY = [['stand', 'Stands still'], ['crouch', 'Crouches'], ['jump', 'Jumps'], ['block', 'Blocks'], ['fight', 'Fights back']], stageOf = () => (opt.stage === 'random' ? pick(STAGES).id : opt.stage);
function go() { const [a, b] = sel.cur; if (sel.mode === 'tower') { const rest = ROSTER.map((_, i) => i).filter((i) => i !== a).sort(() => Math.random() - 0.5); tower = { c: a, d: opt.tower ?? 1, i: 0, order: [...rest, a] }; return ladder(); } begin({ kind: sel.mode, c0: a, c1: b, stage: stageOf() }); }

// ------------------------------------------------------------------ tower
let tower = null;
const ENDING = {
  orrin: 'The bell rang once more that night, and no one had touched the rope. Orrin climbed the tower, cut it down, and carried it out through the gate.',
  sable: 'She washed her hands in the Court’s own fountain. The water ran black for a day, then clear, and for the first time in years she slept.',
  khepra: 'The judges’ bench is a hive now. Travellers say it hums when a liar walks past, and that the hum is almost a kindness.',
  rusk: 'He melted down the gavel, the gate and every lock in the building. It made a very good stove.',
  ilse: 'Ilse hung one last mirror in the empty hall, facing the door. Nobody has sat in judgement there since.',
  marek: 'The lantern went dark when the last debt was paid. Marek set it on a grave with no name and walked home by moonlight.',
};
function ladder(lost) {
  const t = tower; if (t.i >= 6) return ending(); if (game.kind !== 'demo' && game.kind !== 'preview') { /* keep the last scene behind the docket */ } const c = t.order[t.i], r = ROSTER[c], last = t.i === 5;
  show('panel docket', [h('div.sheet', {}, h('h2', {}, 'The docket'), h('ol', {}, t.order.map((q, i) => h('li' + (i < t.i ? '.done' : i === t.i ? '.now' : ''), {}, i === 5 ? 'Your own shadow' : ROSTER[q].name + ' ' + ROSTER[q].title)))), h('div.next', { style: `--a:${r.accent}` }, h('div.pic' + (last ? '.shade' : ''), {}, copy(portraits[c])), h('p', {}, lost ? 'Judgement went against you. The docket is patient.' : last ? 'The Court calls its final witness: you.' : r.bio), btn(lost ? 'Fight again' : last ? 'Face your shadow' : 'Fight ' + r.name, () => begin({ kind: 'tower', c0: t.c, c1: c, stage: STAGES[t.i % 3].id, level: TOWER[t.d][1][t.i], hpMul1: last ? TOWER[t.d][2] : 1 }), { 'data-first': true, class: 'item go' }), backBtn(title, 'Leave the tower'))], { back: title });
}
const copy = (c) => { const o = h('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o; };
function ending() { const r = ROSTER[tower.c]; save.cleared[r.id] = Math.max(save.cleared[r.id] || 0, tower.d + 1); store.set('save', save); audio.gong(1); audio.play('menu'); show('panel ending', [h('div.pic', {}, copy(portraits[tower.c])), h('div', {}, h('h2', {}, 'Case dismissed'), h('p.story', {}, ENDING[r.id]), btn('Main menu', title), btn('Climb again', () => select('tower')))], { back: title }); }

// ------------------------------------------------------------------ matches
function demo() { const a = Math.floor(Math.random() * 6), b = (a + 1 + Math.floor(Math.random() * 5)) % 6, s = newMatch({ c0: a, c1: b, rounds: 1, demo: true }); game = { kind: 'demo', s, cpu: [new CPU(0, 2), new CPU(1, 2)] }; input.game = false; hud.end(); setTouch(false); view.audio = null; view.load(s, pick(STAGES).id); warm(); }
function begin(o) {
  const s = newMatch({ c0: o.c0, c1: o.c1, rounds: o.kind === 'practice' ? 9 : opt.rounds, hpMul1: o.hpMul1 || 1, seed: 1 + Math.floor(Math.random() * 1e9) }); if (o.kind !== 'local') input.slots = ['solo', null];
  game = { kind: o.kind, o, s, cpu: [null, o.kind === 'cpu' ? new CPU(1, o.level ?? opt.level) : o.kind === 'tower' ? new CPU(1, o.level) : null], dummy: new CPU(1, 1) }; enter(s, o.stage, { human: [true, o.kind === 'local'], slots: o.kind === 'local' ? input.slots : ['solo', null], tags: o.kind === 'local' ? ['Player 1', 'Player 2'] : o.kind === 'online' ? [] : ['', o.kind === 'practice' ? '' : LEVELS[o.level ?? opt.level].name], noClock: o.kind === 'practice' });
}
function enter(s, stage, hudO) { hide(); overlay.hidden = true; view.load(s, stage); view.audio = audio; hud.begin(s, hudO); audio.play(stage); audio.heat = 0; input.game = true; input.menu.length = 0; input.keys.clear(); input.hit.clear(); setTouch(true); game.key = ''; warm(); }
function setTouch(on) { $('#touch').hidden = !(on && coarse && !input.pads.length); document.body.classList.toggle('playing', on); }

const ROUND = ['', 'One', 'Two', 'Three', 'Four', 'Five'];
function announce(s) {
  const g = game, W = s.winner >= 0 ? ROSTER[s.p[s.winner].c].name : ''; let k = '';
  if (s.ph === 'intro' && s.pt >= (s.round === 1 ? 72 : 8) && s.pt < INTRO_LEN(s.round) - 4) k = 'round' + s.round; else if (s.ph === 'fight' && s.pt < 40) k = 'fight' + s.round; else if (s.ph === 'ko' && s.pt >= 50) k = 'ko' + s.round; else if (s.ph === 'finish') k = 'finish'; else if (s.ph === 'over' && s.pt >= 8) k = 'over'; else if (s.ph === 'ko' && s.result === 'time') k = 'time' + s.round;
  if (!k || g.key === k) return; g.key = k;
  if (k.startsWith('round')) { const fin = s.p[0].wins === s.need - 1 && s.p[1].wins === s.need - 1, t = g.kind === 'practice' ? 'Practice' : fin ? 'Final round' : 'Round ' + (ROUND[s.round] || s.round); hud.call(t, '', 62); audio.say(t); } else if (k.startsWith('fight')) { hud.call('Fight', 'hot', 42); audio.say('Fight'); audio.gong(0.8); }
  else if (k.startsWith('time')) { hud.call('Time', '', 48); audio.say('Time'); } else if (k.startsWith('ko')) { if (s.winner < 0) { hud.call('Hung jury\nNo one takes the round', '', 110); audio.say('Hung jury'); } else { const clean = s.p[s.winner].hp >= maxHp(s, s.winner); hud.call(W + ' wins' + (clean ? '\nWithout a scratch' : ''), '', 110); audio.say(W + ' wins'); } }
  else if (k === 'finish') { hud.call('Pass sentence', 'hot', 100); audio.say('Pass sentence'); } else if (k === 'over') { const fin = s.result === 'finisher', r = s.winner >= 0 ? ROSTER[s.p[s.winner].c] : null; if (fin) { hud.call('Grim verdict\n' + r.finisher.name, 'hot low', 200); audio.say('Grim verdict'); audio.gong(1); } else if (r) { hud.call(W + ' wins', 'low', 170); audio.say(W + ' wins'); } }
}

function results(s) {
  const g = game, r = ROSTER[s.p[Math.max(0, s.winner)].c], won = s.winner === (g.kind === 'online' ? link.me : 0); input.game = false; setTouch(false);
  if (g.kind === 'tower') { if (won) tower.i++; hud.end(); return ladder(!won); } hud.end(); const on = g.kind === 'online'; if (on) { link.score[won ? 0 : 1]++; link.again = [false, false]; }
  const head = on ? (won ? 'You win' : 'You lose') : r.name + ' wins', st = h('p.desc', { id: 'st', 'aria-live': 'polite' }, on ? `You ${link.score[0]}, opponent ${link.score[1]}` : g.kind === 'local' ? `Player ${s.winner + 1} takes the match.` : won ? 'The Court finds in your favour.' : 'The Court finds against you.');
  show('result', [h('h2', { style: `--a:${r.accent}` }, head), st, h('nav', {}, btn('Rematch', on ? () => { link.again[0] = true; link.send({ k: 'again' }); st.textContent = 'Waiting for your opponent to accept…'; rematch(); } : () => begin({ ...g.o }), { 'data-first': true }), btn('Choose fighters', on ? () => { link.send({ k: 'repick' }); select('online', true); } : () => select(g.kind, true)), btn(on ? 'Leave' : 'Main menu', title))], { back: title });
}

function pause(msg) {
  const g = game; if (!g || !input.game || !overlay.hidden) return; const live = g.kind === 'online'; if (!live) g.paused = true; input.game = false; input.touch = 0; audio.ui('back'); setTouch(false); const face = g.s.p[0].face;
  const res = () => { overlay.hidden = true; overlay.replaceChildren(); hide(); g.paused = false; input.game = true; input.menu.length = 0; hud.meterLabels(); setTouch(true); }, sub = (fn) => () => { fn(menu); }; const menu = () => { overlay.hidden = false; overlay.className = 'dim';
    show('panel paused', [h('div', {}, h('h2', {}, live ? 'Match menu' : 'Paused'), msg ? h('p.desc', {}, msg) : live ? h('p.desc', {}, 'The fight is still going.') : null, h('nav', {}, btn('Resume', res, { 'data-first': true }), g.kind === 'practice' ? cycler('Opponent', () => DUMMY, () => opt.dummy, (v) => { opt.dummy = v; store.set('set', opt); }) : null, btn('Moves and controls', sub((b) => { mvC = g.s.p[live ? link.me : 0].c; moves(b); })), btn('Settings', sub(settings)), live ? null : btn('Start over', () => begin({ ...g.o })), live ? null : g.kind === 'tower' ? null : btn('Choose fighters', () => { overlay.hidden = true; select(g.kind, true); }), btn(live ? 'Leave match' : 'Quit to menu', () => { overlay.hidden = true; title(); }))), h('div.mv', {}, h('h3.big', {}, ROSTER[g.s.p[live ? link.me : 0].c].name), moveList(g.s.p[live ? link.me : 0].c, live ? g.s.p[link.me].face : face))], { back: res }); }; menu();
}

// ------------------------------------------------------------------ online
let link = null;
function closeLink() { if (link) { const l = link; link = null; l.net.close(); } }
const roomUrl = (c) => location.origin + location.pathname + '?room=' + c + brokerQ('&');
function online(msg) {
  closeLink(); if (game?.kind !== 'demo') demo(); audio.play('menu'); const inp = h('input', { type: 'text', maxlength: '5', 'data-nav': true, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', id: 'code', placeholder: 'ABCDE', oninput: (e) => { e.target.value = cleanCode(e.target.value); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); joinB.click(); } else if (e.key === 'Escape') { e.preventDefault(); title(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nav.act(e.key === 'ArrowUp' ? 'up' : 'down'); } } });
  const joinB = h('button.item.go', { type: 'button', 'data-nav': true, onclick: () => { const c = cleanCode(inp.value); if (c.length < 5) { st.textContent = 'Room codes have five characters.'; inp.focus(); return; } audio.unlock(); joinRoom(c); } }, 'Join'), st = h('p.desc', { 'aria-live': 'polite' }, msg || '');
  show('panel online', [h('h2', {}, 'Play online'), h('div.cols', {}, h('section', {}, h('h3', {}, 'Invite a friend'), h('p', {}, 'Open a room and send them the link. You fight on the left.'), btn('Open a room', hostRoom, { 'data-first': true, class: 'item go' })), h('section', {}, h('h3', {}, 'Join a friend'), h('label', { for: 'code' }, 'Type the code they gave you.'), h('div.join', {}, inp, joinB))), st, backBtn(title)], { back: title });
}
function newLink(me) { const l = { me, score: [0, 0], g: 0, again: [false, false], ready: [false, false] }; const mine = (fn) => (...a) => { if (link === l) fn(...a); }; l.net = new Link({ code: mine(gotCode), open: mine(opened), msg: mine(netMsg), fast: mine((d) => gotInput(d)), close: mine(() => online('Your opponent left.')), error: mine((m) => online(m)) }); l.send = (o) => l.net.send(o); link = l; return l; }
function hostRoom() { newLink(0).net.host(); waiting('Opening a room…'); }
function joinRoom(c) { newLink(1).net.join(c); waiting('Joining room ' + c + '…'); }
function waiting(t, extra = []) { show('panel online wait', [h('h2', {}, 'Play online'), h('p.big', { 'aria-live': 'polite' }, t), ...extra, backBtn(() => online(), 'Cancel')], { back: () => online() }); }
function gotCode(c) {
  const url = roomUrl(c), cp = btn('Copy link', async () => { try { if (navigator.share && coarse) await navigator.share({ title: 'Grim Verdict', text: 'Fight me.', url }); else { await navigator.clipboard.writeText(url); cp.textContent = 'Link copied'; } } catch { u.select(); } }, { 'data-first': true, class: 'item go' }), u = h('input.url', { type: 'text', readonly: true, value: url, 'aria-label': 'Room link', onfocus: (e) => e.target.select() }); if (navigator.share && coarse) cp.textContent = 'Share link';
  waiting('Waiting for your friend', [h('p.code', { 'aria-label': 'Room code ' + [...c].join(' ') }, c), u, cp, h('p.note', {}, 'They can open the link, or choose Play online and type the code. Keep this tab open.')]);
}
function opened() { link.send({ k: 'hello', v: VERSION }); audio.ui('lock'); toast('Connected'); select('online'); }
function netMsg(m) {
  if (m.k === 'i') return gotInput(m); if (m.k === 'hello') { if (m.v !== VERSION) online('You and your friend have different versions of the game. Refresh both pages and try again.'); } else if (m.k === 'pick') { link.pick = m.c | 0; if (!ROSTER[link.pick]) link.pick = 0; if (sel?.mode === 'online' && game.kind === 'preview') { const i = 1 - link.me; sel.theirs = true; sel.cur[i] = link.pick; sel.lock[i] = true; look(i); audio.ui('lock'); drawSelect(); } maybeStart(); }
  else if (m.k === 'unpick') { link.pick = undefined; if (sel?.mode === 'online' && game.kind === 'preview') { sel.theirs = false; sel.lock[1 - link.me] = false; game.s = preview(); drawSelect(); } } else if (m.k === 'start' && link.me === 1) startOnline(m); else if (m.k === 'ready' && m.g === link.g) { link.ready[1] = true; } else if (m.k === 'ck') { if (game.rb && m.g === link.g) game.rb.onSum(m.f, m.h); } else if (m.k === 'sync') { if (game.rb && m.g === link.g && link.me === 1) game.rb.importState(m); }
  else if (m.k === 'again') { link.again[1] = true; const st = $('#st'); if (st && !link.again[0]) st.textContent = 'Your opponent wants a rematch.'; rematch(); } else if (m.k === 'repick') { overlay.hidden = true; select('online', true); toast('Your opponent is choosing a new fighter.'); }
}
function maybeStart() { if (link.me !== 0 || link.mine === undefined || link.pick === undefined) return; const g = link.g; setTimeout(() => { if (link && link.g === g && link.mine !== undefined && link.pick !== undefined) hostStart(); }, 900); }
function rematch() { if (link.me === 0 && link.again[0] && link.again[1]) hostStart(); }
function hostStart() { const m = { k: 'start', g: link.g + 1, c0: link.mine, c1: link.pick, stage: pick(STAGES).id, seed: 1 + Math.floor(Math.random() * 1e9), need: opt.rounds, delay: Math.max(1, Math.min(4, Math.round(link.net.ping / 2 / TICK / 2) + 1)) }; link.send(m); startOnline(m); }
function startOnline(m) {
  const me = link.me; link.g = m.g; link.again = [false, false]; link.ready = [false, false]; const s = newMatch({ c0: m.c0, c1: m.c1, seed: m.seed, rounds: m.need }); input.slots = me ? [null, 'solo'] : ['solo', null];
  const rb = new Rollback({ state: s, me, delay: m.delay, send: (p) => link?.net.fast({ g: m.g, ...p }) }); rb.onSend = (q) => link?.send({ k: 'ck', g: m.g, ...q }); game = { kind: 'online', rb, s, cpu: [null, null], o: m }; enter(s, m.stage, { human: [me === 0, me === 1], slots: me ? [null, 'solo'] : ['solo', null], tags: me ? ['Opponent', 'You'] : ['You', 'Opponent'] }); link.ready[0] = true; link.send({ k: 'ready', g: m.g });
}
function gotInput(d) { if (game?.rb && d.g === link.g) game.rb.onRemote(d); }

// ------------------------------------------------------------------ loop
let ended = false;
function tickOnline(g) {
  const rb = g.rb; if (!link.ready[0] || !link.ready[1]) { hud.net.textContent = 'Waiting for your opponent to load'; return; } const moved = rb.tick(input.game ? input.mask(link.me) : 0); g.s = rb.s; if (moved) { input.flush(); after(g, rb.s); } if (rb.desync !== null && link.me === 0) { link.send({ k: 'sync', g: link.g, ...rb.exportState() }); rb.desync = null; rb.sums.clear(); rb.theirSums.clear(); } hud.net.textContent = rb.stalled > 30 ? 'Waiting for opponent…' : Math.round(link.net.ping) + ' ms';
}
function tick() {
  const g = game; if (!g || g.paused) return; if (g.kind === 'preview') { view.tick(g.s); g.s.ev = []; g.s.frame++; for (const f of g.s.p) f.t++; return; } if (g.kind === 'online') return tickOnline(g);
  const s = g.s, m = [0, 1].map((i) => (g.cpu[i] ? g.cpu[i].think(s) : input.mask(i))); if (g.kind === 'practice') { m[1] = opt.dummy === 'fight' ? g.dummy.think(s) : { stand: 0, crouch: 2, jump: s.frame % 70 < 4 ? 1 : 0, block: 256 | (s.p[0].mv && /^(dlk|sweep)$/.test(s.p[0].mv) ? 2 : 0) }[opt.dummy] || 0; for (const f of s.p) { if (s.p[0].combo === 0 && s.p[1].combo === 0 && !s.cine && f.st !== 'held') f.hp = ROSTER[f.c].hp; else if (f.hp < 30) f.hp = 30; } s.p[0].mt = Math.max(s.p[0].mt, s.cine || s.p[0].mv === 'super' ? 0 : 100); s.clock = 99; } step(s, m[0], m[1]); input.flush(); after(g, s);
}
function after(g, s) {
  view.tick(s); if (g.kind === 'demo') { if (s.ev.some((e) => e.k === 'matchend')) g.next = true; return; } hud.tick(s); announce(s); const lo = Math.min(...s.p.map((f, i) => f.hp / maxHp(s, i))); audio.heat = s.ph === 'fight' ? Math.max(0, Math.min(1, (0.5 - lo) * 2.5)) : 0; if (s.ev.some((e) => e.k === 'matchend')) results(s);
}

let last = 0, acc = 0, slow = 0, seen = 0, skip = 0, level = 0; const TIERS = [['high', 1], ['medium', 1], ['low', 1], ['low', 0.72]];
function warm() { skip = 50; slow = seen = 0; acc = 0; }
function applyQuality() { level = opt.quality === 'auto' ? (coarse ? 1 : 0) : { high: 0, medium: 1, low: 2 }[opt.quality]; setTier(); }
function setTier() { const [q, k] = TIERS[level]; view.scaleK = k; view.setQuality(q); view.resize(); warm(); }
function adapt(dt) { if (opt.quality !== 'auto' || document.hidden || skip-- > 0 || dt > 400) return; slow += dt; if (++seen < 80) return; const avg = slow / seen; slow = seen = 0; if (avg > 21.5 && level < 3) { level++; setTier(); } }

function frame(now) {
  requestAnimationFrame(frame); let dt = now - last; last = now; if (dt > 250) dt = 250; adapt(dt); if (Math.abs(dt - TICK) < 2.6) dt = TICK; input.poll(now); menus(); acc += dt; let n = 0; const cap = game?.kind === 'online' ? 9 : 5; while (acc >= TICK - 0.01 && n < cap) { acc -= TICK; n++; tick(); if (game?.next) { demo(); break; } } if (n === cap) acc = 0; if (game && !document.hidden) view.draw();
}
function menus() {
  const q = input.menu.splice(0); for (const e of q) {
    if (input.game) { if (e.a === 'start') pause(); continue; } if (e.a) audio.unlock(); if (onMenu) { onMenu(e); continue; } if (e.a === 'back' || (e.a === 'start' && !overlay.hidden)) { if (backFn) { audio.ui('back'); backFn(); } continue; } if (e.a === 'start') e.a = 'ok'; if (e.a && !(document.activeElement?.tagName === 'INPUT' && e.dev === 'kb')) nav.act(e.a);
  }
}

// ------------------------------------------------------------------ start-up
const LINES = ['Round one', 'Round two', 'Round three', 'Round four', 'Round five', 'Final round', 'Fight', 'Time', 'Hung jury', 'Pass sentence', 'Grim verdict', 'Choose your fighter', 'Practice', ...ROSTER.flatMap((r) => [r.name, r.name + ' wins'])];
async function boot() {
  audio.preload(LINES);
  const bar = $('#load i'), set = (k) => { bar.style.transform = `scaleX(${k})`; return new Promise((r) => setTimeout(r, 0)); };
  LITE.k = coarse || opt.quality === 'low' ? 1.7 : 1; // before the models load
  try { view = new View($('#stage'), { quality: coarse ? 'medium' : 'high', blood: opt.blood, audio: null }); } catch (e) { console.error(e); $('#boot p').textContent = 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, or try another browser.'; $('#load').hidden = true; return; }
  view.rumble = (i, pw) => { if (game?.kind !== 'demo') input.rumble(i, pw); }; await set(0.08); await document.fonts.load('700 40px "Grenze Gotisch"').catch(() => {}); await Promise.all([loadModels((k) => set(0.1 + k * 0.4)), loadMoves()]); for (let i = 0; i < 6; i++) { portraits.push(view.portrait(i, 352, 432)); await set(0.5 + (i + 1) * 0.07); } view.endPortraits(); new Touch($('#touch'), input);
  applyQuality(); demo(); await set(1); last = performance.now(); requestAnimationFrame(frame); $('#load').hidden = true; const p = $('#boot p'); p.textContent = coarse ? 'Tap to start' : 'Press any button'; $('#boot').classList.add('ready');
  const startUp = () => { if (!startUp.done) { startUp.done = true; for (const t of ['keydown', 'pointerdown']) removeEventListener(t, startUp); clearInterval(iv); input.menu.length = 0; audio.unlock(); audio.gong(0.8); audio.say('Grim verdict'); $('#boot').remove(); const room = cleanCode(new URLSearchParams(location.search).get('room')); if (room.length === 5) joinRoom(room); else title(); } }; for (const t of ['keydown', 'pointerdown']) addEventListener(t, startUp); input.any = false; const iv = setInterval(() => input.any && startUp(), 50); window.__ready = true; window.__t = performance.now();
}
input.onConnect = (p, on) => { const k = { ps: 'PlayStation controller', xb: 'Controller', ns: 'Nintendo controller' }[padKind(p)]; toast(on ? k + ' connected' : k + ' disconnected'); input.poll(); if (!on && input.game && game.kind !== 'online') pause('A controller was disconnected.'); if (sel?.mode === 'local' && game.kind === 'preview' && !sel.setup) { input.slots = input.autoSlots(); drawSelect(); } setTouch(input.game); hud.meterLabels(); restore?.(); };
input.onDevice = () => { if (input.game) hud.meterLabels(); else if (overlay.hidden) restore?.(); };
document.addEventListener('visibilitychange', () => { if (document.hidden && game?.kind !== 'online') pause(); last = performance.now(); acc = 0; });
addEventListener('pointerdown', () => audio.unlock()); addEventListener('keydown', () => audio.unlock()); $('#pauseB').addEventListener('click', () => pause()); $('#stage').addEventListener('webglcontextlost', (e) => { e.preventDefault(); toast('The graphics driver restarted. Reload the page to carry on.'); });
window.gv = { tick, draw: () => view.draw(), get game() { return game; }, get view() { return view; }, get link() { return link; }, input, audio, opt, begin, title, select, online, get level() { return level; } };
boot();
