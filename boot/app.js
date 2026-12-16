// Jared boot: the show-and-tell loop.
// Show: point at things (Point mode, or Alt-click), drag and resize windows.
// Tell: type or say what you mean. Jared's fast model returns edit ops in about a second; when it
// needs to think, it says so and the stage stays live while the slow model works.
import { LIBRARY, catalog } from './library.js';
import { createStage } from './stage.js';
import { applyOps, clone, validate, test, assign } from './ops.js';
import { appGraph, flowGraph, renderGraph, knownValues } from './graph.js';
import { docFromCapture, bookmarklet, keyOf, learnFromPuppet, learnFromHover, captureStates, copyAsk } from './capture-doc.js';
import { setupFeedback } from './feedback.js';
import { nextTry, frontier, partName, skipWhy, sig } from './explore.js';
import { SHELL, shellFromDom, applyShell, upgradeShell } from './shell.js';
import { ROOMS_BAR, barToDoc, docToBar, barCommand, roomsLink } from './rooms-bar.js';

const API = (window.JARED_API_BASE || '') + '/jared';
const $ = (sel) => document.querySelector(sel);
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
};

// Designs saved on the server (the estate folders): they follow the admin key to any browser and never
// ship in the public site. Every change is saved a moment later; if another browser or the feed saved in
// between, this browser's changes are replayed on the newer copy.
const ADMIN_KEY = () => store.get('jared-boot:admin') || '';
// Moving origin (Netlify to Pages, 2026-12-11) loses localStorage, so the old site hands the key over in
// the URL fragment, which never reaches a server; keep it and wipe it from the address bar at once.
(() => {
  const m = /(?:^#|&)admin=([^&]+)/.exec(location.hash || '');
  if (!m) return;
  try { const key = decodeURIComponent(m[1]); if (/^\S{8,300}$/.test(key)) store.set('jared-boot:admin', key); } catch {}
  history.replaceState(null, '', location.pathname + location.search);
})();
const serverDesigns = new Map(); // name -> { title, about }
const sync = { name: null, base: 0, pending: [], whole: false, timer: null, busy: false };
async function designsCall(method, query = '', body = null) {
  const headers = { 'content-type': 'application/json' };
  const key = ADMIN_KEY(); if (key) headers['x-jared-admin'] = key;
  try {
    const res = await fetch(`${API}/designs${query}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let out = {}; try { out = await res.json(); } catch {}
    return { ok: res.ok, status: res.status, body: out };
  } catch (error) { return { ok: false, status: 0, body: { error: error.message } }; }
}
function queueSave(ops) {
  if (!sync.name || state.name !== sync.name) return;
  if (ops) sync.pending.push(...ops); else sync.whole = true;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(saveNow, 800);
}
async function saveNow() {
  if (sync.busy || !sync.name || state.name !== sync.name) return;
  sync.busy = true;
  const doc = state.doc, sent = sync.pending.length;
  const out = await designsCall('PUT', `?name=${encodeURIComponent(sync.name)}`, { doc, base: sync.base });
  sync.busy = false;
  if (out.ok) {
    sync.base = doc.rev || 0; sync.pending.splice(0, sent); sync.whole = false;
    status('Saved.');
    if (sync.pending.length) queueSave();
    return;
  }
  if (out.status === 409) return rebase();
  status(`Not saved to the server yet (${out.body.error || out.status}). It is kept in this browser; Jared tries again on the next change.`, 'bad');
}
// Someone else saved first: take the newer copy and replay this browser's changes on it.
async function rebase() {
  const fresh = await designsCall('GET', `?name=${encodeURIComponent(sync.name)}`);
  if (!fresh.ok) return status('This design changed elsewhere and the newer copy could not be read.', 'bad');
  let doc = fresh.body, replayed = !sync.whole;
  if (replayed) { try { doc = applyOps(fresh.body, sync.pending, LIBRARY); } catch { replayed = false; doc = fresh.body; } }
  sync.base = fresh.body.rev || 0; sync.pending = []; sync.whole = false;
  state.undo.push(state.doc); state.doc = doc; show();
  status(replayed ? 'Changed elsewhere too; your changes were put on the newer copy.' : 'Changed elsewhere; this shows the newer copy.');
  if (replayed) queueSave();
}
// Back in this tab: pick up what the feed or another browser saved, when nothing here is waiting to save.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !sync.name || state.name !== sync.name || sync.pending.length || sync.whole || sync.busy) return;
  const fresh = await designsCall('GET', `?name=${encodeURIComponent(sync.name)}`);
  if (fresh.ok && (fresh.body.rev || 0) > sync.base && !sync.pending.length) {
    sync.base = fresh.body.rev || 0; state.doc = fresh.body; show(); status('Updated with what was saved elsewhere.');
  }
});

// Another Jared tab in this browser saved the open design (Edit in one window, Puppet in another):
// show its copy here too. Designs on the server come through the visibility check above instead.
window.addEventListener('storage', (e) => {
  if (!e.newValue || !state.name || e.key !== `jared-boot:${state.name}` || sync.name === state.name || state.name === 'blank') return;
  let doc; try { doc = JSON.parse(e.newValue); } catch { return; }
  if (!doc || !doc.root || JSON.stringify(doc) === JSON.stringify(state.doc)) return;
  state.undo.push(state.doc); state.redo = []; state.doc = doc; show();
  status('Updated with the change made in your other Jared tab.');
});

const state = {
  name: null, doc: null, undo: [], redo: [], mode: 'edit', step: null, history: [], thinking: 0,
  play: null, timings: [], preview: null, view: 'screen', panel: 'graph', gkind: 'flow'
};
const playing = () => state.mode === 'play' || state.mode === 'rehearse' || state.mode === 'puppet' || state.mode === 'explore';
// Explore is Puppet with Jared doing the clicking (explore.js).
const puppeting = () => state.mode === 'puppet' || state.mode === 'explore';

const stage = createStage($('#stage'), {
  library: LIBRARY,
  onCommit(ops, info) {
    if (playing()) {
      state.play.doc = applyOps(state.play.doc, ops, LIBRARY);
      stage.set(state.play.doc, { vars: stage.vars });
      checkReach();
      return;
    }
    try { commit(ops, { why: info && info.why }); } catch (error) { show(); return status(`That didn't work: ${error.message}`, 'bad'); }
    const op = ops[0], why = info && info.why;
    // Hand edits are told to Jared as "show", so "this" and "there" make sense in the next request.
    if (why === 'drag') talk('show', `moved ${op.id} to x ${op.set.props.x}, y ${op.set.props.y}`);
    if (why === 'resize') talk('show', `resized ${op.id} to ${op.set.props.w} by ${op.set.props.h}`);
    if (why === 'move') talk('show', `moved ${op.id} into ${op.parent} at place ${op.index + 1}`);
    if (why === 'text') talk('show', `changed the words of ${op.id} to "${Object.values(op.set.props)[0]}"`);
    if (why) { status({ drag: 'Moved.', resize: 'Resized.', move: 'Moved.', text: 'Words changed.' }[why] || ''); logHand(why, op); }
  },
  onPick(ids) {
    $('#picked').textContent = ids.length ? `Pointing at: ${ids.join(', ')}` : '';
    if (ids.length) talk('show', `pointed at ${ids.join(', ')}`);
  },
  onAct(act) {
    lastAct = act;
    if (playing()) playAct(act);
    else if (state.mode === 'try') { state.preview = { ...act.vars }; renderSide(); puppetAct(act.id); }
  }
});

// Hand edits go to the request log in small batches, so Jared's builders can see how it is used.
const SID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
let handQueue = [], handTimer = null;
function logHand(what, op) {
  handQueue.push({ what, op, mode: state.mode });
  clearTimeout(handTimer);
  handTimer = setTimeout(flushHand, 3000);
}
function flushHand(leaving = false) {
  clearTimeout(handTimer);
  if (!handQueue.length) return;
  const body = { sid: SID, name: state.name, events: handQueue };
  handQueue = [];
  if (leaving && navigator.sendBeacon) navigator.sendBeacon(`${API}/boot-log`, new Blob([JSON.stringify(body)], { type: 'application/json' }));
  else post('boot-log', body);
}
window.addEventListener('pagehide', () => flushHand(true));

// Mike, 2026-11-28: "Are you recording the interactions, and can you see what happened and didn't happen?"
// In Play, Rehearse and Try, every click on the stage goes to the log: what was clicked, whether it is
// wired (has on.click), whether the app acted on it, and the app state after, so a click that did nothing shows up.
var lastAct = null;
$('#stage').addEventListener('click', (e) => {
  if (!playing() && state.mode !== 'try') return;
  const hit = e.target.closest('[data-node]');
  const node = hit && findNode(state.doc.root, hit.dataset.node);
  lastAct = null;
  setTimeout(() => {
    logHand('click', { id: node?.id || null, type: node?.type || null, wired: node?.on?.click || null, acted: !!lastAct, vars: lastAct ? JSON.stringify(lastAct.vars).slice(0, 200) : undefined });
  }, 0);
}, true);

// The feedback chip: point at any part of Jared and say what should change; a builder takes it from there.
setupFeedback({ api: API, stageEl: $('#stage'), context: () => ({ sid: SID, name: state.name, doc: state.doc ? { app: state.doc.app, rev: state.doc.rev } : null, mode: state.mode, talk: state.history.filter(h => h.who !== 'show').slice(-6) }) });
const PRISTINE_BAR = shellFromDom(); // Jared's screen as shipped (Feedback chip included), before any saved changes

function talk(who, text) {
  state.history.push({ who, text, at: Date.now() });
  if (state.history.length > 40) state.history.shift();
  if (who !== 'show') renderTalk();
}

function renderTalk() {
  const box = $('#talk');
  box.replaceChildren(...state.history.filter(h => h.who !== 'show').slice(-6).map(h => {
    const line = document.createElement('div');
    line.className = `talk-${h.who}`;
    line.textContent = h.text;
    return line;
  }));
  box.scrollTop = box.scrollHeight;
}

function status(text, kind = '') {
  const s = $('#status');
  s.textContent = text;
  s.className = kind;
  if (kind === 'bad' && typeof logHand === 'function') logHand('error', { text: String(text).slice(0, 300) });
}

// ---- doc, undo, save -------------------------------------------------------
const viewVars = () => state.preview || { ...(state.doc.vars || {}) };

function show() {
  updateEmpty();
  // Play, Rehearse and Puppet run on their own copy of the doc. A change made meanwhile (a Tell, a
  // learned state, a save from another tab) goes onto that copy at once, keeping the variables and the
  // step, so the design shows its edits while it plays (Mike, 2026-12-02: an edit to the Stookey copy
  // showed in Edit but not in Puppet).
  if (playing() && state.play) {
    state.play.doc = clone(state.doc);
    state.play.steps = clone(state.doc.steps || []);
    stage.set(state.play.doc, { mode: 'play', vars: stage.mode === 'play' ? stage.vars : state.play.vars });
  } else stage.set(clone(state.doc), { mode: state.mode, vars: viewVars(), arrow: state.step ? currentStep()?.person?.point || null : null });
  renderSide();
  if (state.view === 'canvas') renderCanvas();
  $('#docname').textContent = state.doc.app || state.name;
  if (state.name !== 'blank') store.set(`jared-boot:${state.name}`, state.doc);
  if (state.name === SHELL) liveBar(state.doc);
  if (state.name === ROOMS_BAR) roomsDraft();
}

// SOMA Rooms' control bar (boot/rooms-bar.js): when a room opened Jared on it, every change goes back to
// that room as its draft, and a Tell is run by the room's own Change box (same recipe, same checker).
let rooms = null;
let roomsWarned = '';
function roomsDraft() {
  if (!rooms) return;
  const { layout, problems } = docToBar(state.doc);
  const said = problems.join(' ');
  if (said && said !== roomsWarned) status(said, 'bad');
  roomsWarned = said;
  rooms.draft(layout);
}
function swapDoc(next) {
  state.undo.push(state.doc);
  if (state.undo.length > 100) state.undo.shift();
  state.redo = [];
  state.doc = next;
  show();
  queueSave(null);
}
async function roomsAsk(utterance) {
  const cmd = barCommand(utterance);
  if (!rooms) {
    if (!cmd) return false; // not opened by a room: Jared edits the design on its own
    talk('jared', 'Open this from a room ("Edit in Jared" in its Change line) to ship it.');
    return true;
  }
  if (cmd) {
    rooms.command(cmd);
    status({ ship: 'Shipping to every room…', 'put-back': 'Putting back the previous bar…', discard: 'Dropping the draft…' }[cmd], 'busy');
    return true;
  }
  status('The room is on it…', 'busy');
  const t0 = performance.now();
  const r = await rooms.ask(utterance, docToBar(state.doc).layout);
  if (r.error || !r.layout) { status(r.error || 'The room could not make that change.', 'bad'); talk('jared', r.error || 'The room could not make that change.'); return true; }
  swapDoc(barToDoc(r.layout, { live: state.doc.rooms && state.doc.rooms.live }));
  const ms = r.ms || Math.round(performance.now() - t0);
  state.timings.push({ kind: 'rooms', ms, model: r.model, at: new Date().toISOString() });
  talk('jared', `${r.summary || 'Done.'} (${r.model || 'model'}, ${(ms / 1000).toFixed(1)} s; your room shows it as a draft)`);
  status(`Changed in ${(ms / 1000).toFixed(1)} s`);
  return true;
}
function linkRooms() {
  if (rooms || state.name !== ROOMS_BAR) return;
  rooms = roomsLink(window, {
    onBar(d) {
      const next = barToDoc(d.layout, { live: d.live });
      rooms.seen(docToBar(next).layout);
      state.doc = next; state.undo = []; state.redo = [];
      show();
      status('Showing your room\u2019s bar. Changes show in the room as your draft.');
    },
    onSaid(d) { talk('jared', d.text); status(d.text, d.ok === false ? 'bad' : ''); },
  });
}

// Jared in Jared: the real bar follows the jared-live doc (boot/shell.js).
function liveBar(doc) {
  applyShell(doc, { onUnwired: (node) => { status(`"${node.props.label}" is not wired yet. Tell the builder what it should do.`); document.querySelector('#fb-chip')?.click(); } });
}

// Mike, 2026-11-24: land on a chat box in the middle; it moves to the bottom once something exists.
function updateEmpty() {
  const empty = !(state.doc.root.children || []).length && !(state.doc.steps || []).length;
  document.body.classList.toggle('empty', empty);
}

// ---- the side: graph (controller), steps, model ----------------------------
function renderSide() {
  if (!state.doc) return;
  renderSteps();
  renderModel();
  renderFlowOrApp();
}

function currentStateId(graph) {
  const k = JSON.stringify(Object.entries(stage.vars || {}).sort());
  const hit = graph.nodes.find(n => n.vars && JSON.stringify(Object.entries(n.vars).sort()) === k);
  return hit ? hit.id : null;
}

function renderFlowOrApp() {
  const host = $('#graph');
  const width = Math.max(260, $('#side').clientWidth - 28);
  if (state.gkind === 'flow') {
    const g = flowGraph(state.doc);
    if (!g.nodes.length) { host.innerHTML = '<p class="g-empty">No steps yet, so no flow. Try "App states", or tell Jared "add a step: …".</p>'; return; }
    renderGraph(host, g, { width, current: state.play ? state.play.steps[state.play.i]?.id : state.step, onPick: (n) => n.step && pickStep(n.id, true) });
  } else {
    const g = appGraph(state.doc);
    renderGraph(host, g, { width, current: currentStateId(g), onPick: (n) => openState(n.vars) });
  }
}

function openState(vars) {
  if (playing()) return;
  state.preview = { ...vars };
  if (state.view === 'canvas') setView('screen');
  show();
}

function pickStep(id, force = false) {
  state.step = state.step === id && !force ? null : id;
  const step = currentStep();
  state.preview = step && step.computer?.set ? assign(step.computer.set, state.doc.vars || {}) : null;
  show();
}

function renderModel() {
  const table = $('#model');
  const vals = knownValues(state.doc);
  const now = stage.vars || {};
  const start = state.doc.vars || {};
  if (!vals.size) { table.innerHTML = '<tr><td class="g-empty">No variables yet. Behaviour such as "when: dialog=open" creates them.</td></tr>'; return; }
  table.replaceChildren();
  const head = document.createElement('tr');
  head.innerHTML = '<th>Name</th><th>Now</th><th>Start</th><th></th>';
  table.append(head);
  for (const [name, set] of [...vals.entries()].sort()) {
    const row = document.createElement('tr');
    const pick = document.createElement('select');
    const options = new Set([...set, String(now[name] ?? '')]);
    for (const v of options) pick.append(new Option(v === '' ? '(empty)' : v, v));
    pick.value = String(now[name] ?? '');
    pick.disabled = playing();
    pick.onchange = () => { state.preview = { ...now, [name]: pick.value }; show(); };
    const toStart = document.createElement('button');
    toStart.textContent = 'Make start';
    toStart.title = 'Use the value you see now as where Try, Play and Rehearse begin';
    toStart.hidden = String(start[name] ?? '') === String(now[name] ?? '');
    toStart.onclick = () => commit([{ op: 'set_vars', vars: { [name]: String(now[name] ?? '') } }]);
    const cells = [name, pick, String(start[name] ?? ''), toStart].map(c => { const td = document.createElement('td'); typeof c === 'string' ? (td.textContent = c) : td.append(c); return td; });
    row.append(...cells);
    table.append(row);
  }
}

// ---- the canvas: every state of the app, side by side ----------------------
const canvasStages = [];
function renderCanvas() {
  const host = $('#canvas');
  host.replaceChildren();
  canvasStages.length = 0;
  const g = appGraph(state.doc);
  const current = currentStateId(g);
  const into = new Map();
  for (const e of g.edges) if (!into.has(e.to)) into.set(e.to, e);
  for (const n of g.nodes) {
    const frame = document.createElement('figure');
    frame.className = `frame${n.id === current ? ' on' : ''}`;
    const how = into.get(n.id);
    frame.innerHTML = `<figcaption><b>${esc(n.title)}</b>${how && n.id !== g.start ? `<span>click “${esc(how.label)}”</span>` : '<span>start</span>'}</figcaption>`;
    const box = document.createElement('div');
    box.className = 'frame-stage';
    frame.append(box);
    frame.onclick = () => openState(n.vars);
    host.append(frame);
    const mini = createStage(box, { library: LIBRARY });
    mini.set(clone(state.doc), { mode: 'try', vars: n.vars, arrow: null });
    canvasStages.push(mini);
  }
  if (!g.nodes.length) host.innerHTML = '<p class="g-empty">Nothing on the canvas yet.</p>';
}

function setView(view) {
  if (!state.doc) { state.view = view; document.body.dataset.view = view; return; }
  state.view = view;
  document.body.dataset.view = view;
  for (const b of document.querySelectorAll('[data-view-btn]')) b.classList.toggle('on', b.dataset.viewBtn === view);
  if (view === 'canvas') renderCanvas(); else { $('#canvas').replaceChildren(); stage.redraw(); }
}

function setPanel(panel) {
  state.panel = panel;
  document.body.dataset.panel = panel;
  for (const b of document.querySelectorAll('[data-panel-btn]')) b.classList.toggle('on', b.dataset.panelBtn === panel);
  if (!$('#say-side').dataset.shellText) $('#say-side').placeholder = { graph: 'Tell Jared about the flow or the states…', steps: 'Tell Jared about the steps…', model: 'Tell Jared about what the mock remembers…' }[panel];
  renderSide();
}

function commit(ops, { why } = {}) {
  const next = applyOps(state.doc, ops, LIBRARY);
  state.undo.push(state.doc);
  if (state.undo.length > 100) state.undo.shift();
  state.redo = [];
  state.doc = next;
  show();
  queueSave(ops);
  return next;
}

function undo() { if (!state.undo.length) return; state.redo.push(state.doc); state.doc = state.undo.pop(); show(); status('Undone.'); queueSave(null); }
function redo() { if (!state.redo.length) return; state.undo.push(state.doc); state.doc = state.redo.pop(); show(); status('Redone.'); queueSave(null); }

async function load(name, { fresh = false, doc: given = null } = {}) {
  if (sync.timer && sync.name && state.name === sync.name) { clearTimeout(sync.timer); await saveNow(); }
  sync.name = null;
  if (serverDesigns.has(name) && !given) {
    const got = await designsCall('GET', `?name=${encodeURIComponent(name)}`);
    // Offline or refused: the copy in this browser, if there is one, and saving waits for the next change.
    given = got.ok ? got.body : store.get(`jared-boot:${name}`);
    if (!given) return status(`Could not open ${name}: ${got.body.error || got.status}`, 'bad');
    if (!got.ok) status(`Showing the copy in this browser; the server said ${got.body.error || got.status}.`, 'bad');
    sync.name = name; sync.base = got.ok ? (got.body.rev || 0) : 0; sync.pending = []; sync.whole = !got.ok;
  }
  let saved = !fresh && !given && name !== 'blank' && store.get(`jared-boot:${name}`);
  let seed = null;
  // A shipped design carries a version. When it is newer than the one a saved copy started from, the
  // shipped one wins (Mike, 2026-11-30: Seesay v2 shipped, but his browser kept showing its old copy).
  // The old copy is kept under its own key, so nothing typed is lost.
  if (saved && !given && name !== SHELL) {
    // A design made in this browser (a captured page, a new doc) has no shipped file: keep the saved one.
    seed = await fetch(`docs/${name}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (seed && (seed.version || 0) > (saved.version || 0)) {
      store.set(`jared-boot:${name}:before-v${seed.version}`, saved);
      saved = null;
      setTimeout(() => status(`${seed.app || name} was updated to version ${seed.version}, so this shows the new one. Your earlier copy is kept in this browser.`), 0);
    }
  }
  let doc = given || saved || (name === SHELL ? clone(PRISTINE_BAR) : seed || await (await fetch(`docs/${name}.json`)).json());
  if (name === SHELL) doc = upgradeShell(doc, PRISTINE_BAR);
  const problems = validate(doc, LIBRARY);
  if (problems.length) status(`This doc has problems: ${problems.join('; ')}`, 'bad');
  state.name = name; state.doc = doc; state.undo = []; state.redo = []; state.step = null; state.preview = null;
  // A design used as an app rather than a mock (the estate folders) can open with the side panel shut.
  if (doc.side === false) document.body.classList.remove('side-open');
  if (![...$('#doc').options].some((o) => o.value === name)) $('#doc').append(new Option(doc.app || name, name));
  if ($('#doc').value !== name) $('#doc').value = name;
  const url = new URL(location.href);
  url.searchParams.set('doc', name);
  history.replaceState(null, '', url);
  setMode('edit');
}

// ---- tell: the fast path and the think path -------------------------------
async function ask(utterance, { about = null } = {}) {
  if (!utterance.trim()) return;
  talk('you', utterance);
  if (state.name === ROOMS_BAR && !about && await roomsAsk(utterance)) return;
  const copyUrl = !about && yeshie.here && copyAsk(utterance, state.doc);
  if (copyUrl) return copyUrlWithYeshie(copyUrl);
  if (about) utterance = `(Said in the ${about} panel, so it is about ${{ graph: 'the flow and the app states', steps: 'the steps', model: 'the variables' }[about] || about}.) ${utterance}`;
  status('Jared is on it…', 'busy');
  const base = { sid: SID, name: state.name, doc: state.doc, selection: stage.selected, step: state.step, utterance, catalog: catalog(LIBRARY), history: state.history.slice(-10) };
  const t0 = performance.now();
  let out = await post('boot', base);
  if (!out.ok && [502, 504].includes(out.status) && !out.body.model) {
    status('That one is big, so Jared is thinking it through.', 'busy');
    return think(utterance, utterance.slice(0, 80));
  }
  if (!out.ok) return status(out.body.error || 'Jared could not do that.', 'bad');
  let applied = tryApply(out.body.ops);
  if (applied !== true) {
    status('Fixing that…', 'busy');
    out = await post('boot', { ...base, doc: state.doc, error: applied });
    if (!out.ok) return status(out.body.error || 'Jared could not do that.', 'bad');
    applied = tryApply(out.body.ops);
    if (applied !== true) return status(`That didn't work: ${applied}`, 'bad');
  }
  const ms = Math.round(performance.now() - t0);
  state.timings.push({ kind: 'fast', ms, model: out.body.model, at: new Date().toISOString(), ops: out.body.ops.length });
  talk('jared', out.body.reply || (out.body.ops.length ? 'Done.' : 'Nothing to change.'));
  status(`${out.body.ops.length} change${out.body.ops.length === 1 ? '' : 's'} in ${(ms / 1000).toFixed(1)} s`);
  if (out.body.think) think(utterance, out.body.think);
}

function tryApply(ops) {
  if (!ops || !ops.length) return true;
  try { commit(ops, { why: 'jared' }); return true; } catch (error) { return error.message; }
}

async function think(utterance, about) {
  about = about.replace(/[.\s]+$/, '');
  about = about.charAt(0).toLowerCase() + about.slice(1);
  state.thinking++;
  const chip = document.createElement('div');
  chip.className = 'thinking';
  chip.textContent = `Jared is thinking about ${about}`;
  $('#thinking').append(chip);
  talk('jared', `Thinking about ${about}. Keep going; I'll post when it's ready.`);
  const t0 = performance.now();
  const job = `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const out = await thinkJob({ job, sid: SID, name: state.name, doc: state.doc, selection: stage.selected, step: state.step, utterance, think: about, catalog: catalog(LIBRARY), history: state.history.slice(-10) });
  chip.remove();
  state.thinking--;
  const ms = Math.round(performance.now() - t0);
  if (!out.ok) return talk('jared', `I couldn't finish thinking about ${about}: ${out.body.error}`);
  const applied = tryApply(out.body.ops);
  state.timings.push({ kind: 'think', ms, model: out.body.model, at: new Date().toISOString(), ops: (out.body.ops || []).length });
  talk('jared', applied === true ? `${out.body.reply || 'Done thinking.'} (${(ms / 1000).toFixed(0)} s)` : `My thought-out changes didn't fit what you've changed since: ${applied}`);
}

// The think path runs as a background job: start it, then poll until it's done (up to 10 minutes).
async function thinkJob(body) {
  const start = await post('boot-think', body);
  if (!start.ok && start.status !== 202) return start;
  for (let i = 0; i < 300; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const got = await get(`boot-job?id=${encodeURIComponent(body.job)}`);
    if (got.ok && got.body.state === 'done') return { ok: got.body.status === 200, body: got.body.body || {} };
  }
  return { ok: false, body: { error: 'thinking took longer than 10 minutes' } };
}

async function get(path) {
  try {
    const response = await fetch(`${API}/${path}`, { cache: 'no-store' });
    return { ok: response.ok, body: await response.json() };
  } catch (error) {
    return { ok: false, body: { error: error.message } };
  }
}

async function post(path, body) {
  try {
    const response = await fetch(`${API}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const text = await response.text();
    let parsed = {};
    try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = { error: `Jared returned ${response.status}` }; }
    return { ok: response.ok, status: response.status, body: parsed };
  } catch (error) {
    return { ok: false, body: { error: `Jared is unreachable (${error.message}).` } };
  }
}

// ---- steps -----------------------------------------------------------------
const currentStep = () => (state.doc.steps || []).find(s => s.id === state.step);

function renderSteps() {
  const list = $('#steps');
  const steps = state.doc.steps || [];
  list.replaceChildren(...steps.map((step, i) => {
    const item = document.createElement('li');
    item.className = step.id === state.step ? 'on' : '';
    const adv = step.computer?.advance;
    item.innerHTML = `<b>${i + 1}. ${esc(step.title || step.id)}</b>${step.only ? ` <span class="only">${esc(step.only)}</span>` : ''}
      <div class="lane person">${esc(step.person?.say || '')}</div>
      <div class="lane computer">${esc(step.computer?.does || '')}${adv ? ` <i>· waits for ${esc(adv.on)}${adv.node ? ` on ${esc(adv.node)}` : ''}${adv.ms ? ` ${adv.ms / 1000}s` : ''}</i>` : ''}</div>
      ${(step.notes || []).map(n => `<div class="lane note">${esc(n)}</div>`).join('')}`;
    item.onclick = () => pickStep(step.id);
    return item;
  }));
  if (!steps.length) list.innerHTML = '<li class="empty">No steps yet. Say "add a step: …"</li>';
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- play ------------------------------------------------------------------
function branchVars() {
  const vars = {};
  for (const select of document.querySelectorAll('#branches select')) vars[select.name] = select.value;
  return vars;
}

function renderBranches() {
  const box = $('#branches');
  const branches = state.doc.branches || {};
  box.replaceChildren(...Object.entries(branches).map(([name, values]) => {
    const label = document.createElement('label');
    label.textContent = `${name} `;
    const select = document.createElement('select');
    select.name = name;
    for (const v of values) select.append(new Option(v || 'they choose', v));
    label.append(select);
    return label;
  }));
}

function startPlay() {
  const vars = { ...(state.doc.vars || {}), ...branchVars() };
  clearTimeout(state.play?.timer); clearTimeout(state.play?.hintTimer);
  state.play = { doc: clone(state.doc), vars, i: -1, steps: clone(state.doc.steps || []), timer: null, hintTimer: null, started: Date.now(), rehearse: state.mode === 'rehearse', extra: 0, hints: 0, hinted: false };
  stage.set(state.play.doc, { mode: 'play', vars });
  enterStep(0);
}

function enterStep(i) {
  const play = state.play;
  clearTimeout(play.timer);
  play.i = i;
  let vars = stage.mode === 'play' ? stage.vars : play.vars;
  // A step marked only: "knows=no" applies on that branch, decided now, by the clicks so far.
  while (play.steps[i] && !test(play.steps[i].only, vars)) i++;
  play.i = i;
  const step = play.steps[i];
  if (!step && i === 0 && !play.steps.length) return freePlay();
  if (!step) return endPlay();
  if (step.computer?.set) vars = assign(step.computer.set, vars);
  play.vars = vars;
  // Rehearsal: the person does the step on their own; the arrow comes only if they ask, stall or miss.
  play.hinted = false;
  clearTimeout(play.hintTimer);
  stage.set(play.doc, { mode: 'play', vars, arrow: play.rehearse ? null : step.person?.point || null });
  if (play.rehearse && step.person?.point) play.hintTimer = setTimeout(() => hint(), 8000);
  $('#lane-hint').hidden = !(play.rehearse && step.person?.point);
  const adv = step.computer?.advance || {};
  $('#lane-person').textContent = step.person?.say || step.title || '';
  $('#lane-computer').textContent = play.rehearse ? '' : `${step.computer?.does || ''}${adv.on ? ` · waits for ${adv.on}${adv.signal ? ` "${adv.signal}"` : ''}${adv.ms ? ` (${adv.ms / 1000} s)` : ''}` : ''}`;
  $('#lane-notes').textContent = play.rehearse ? '' : (step.notes || []).join(' · ');
  renderFlowOrApp();
  $('#lane-count').textContent = `Step ${i + 1} of ${play.steps.length}`;
  $('#lane-done').hidden = adv.on !== 'confirm';
  $('#lane-signal').hidden = adv.on !== 'signal';
  $('#lane-signal').textContent = `Simulate: ${adv.signal || 'signal'}`;
  if (adv.on === 'timeout') play.timer = setTimeout(() => leaveStep(), Math.min(adv.ms || 3000, Number($('#fast').checked ? 3000 : 1e9)));
}

function leaveStep() {
  const play = state.play;
  if (!play) return;
  const step = play.steps[play.i];
  play.vars = stage.vars;
  if (step?.goto && test(step.goto.when, play.vars)) {
    const j = play.steps.findIndex(s => s.id === step.goto.step);
    if (j >= 0) return enterStep(j);
  }
  enterStep(play.i + 1);
}

function hint() {
  const play = state.play;
  const step = play && play.steps[play.i];
  if (!step || play.hinted) return;
  play.hinted = true;
  play.hints++;
  stage.set(play.doc, { mode: 'play', vars: stage.vars, arrow: step.person?.point || null });
}

function playAct(act) {
  const step = state.play.steps[state.play.i];
  const adv = step?.computer?.advance || {};
  if (act.next || (adv.on === 'click' && adv.node === act.id)) return leaveStep();
  if (state.play.rehearse) { state.play.extra++; if (state.play.extra % 2 === 0) hint(); }
}

function checkReach() {
  const step = state.play?.steps[state.play.i];
  const adv = step?.computer?.advance;
  if (adv?.on === 'reach' && stage.reached(adv.node, adv.target)) leaveStep();
}

// A design with no flow yet plays freely: the app runs and every wired part works, with no steps to walk.
function freePlay() {
  $('#lane-hint').hidden = true;
  $('#lane-person').textContent = state.mode === 'explore' ? 'Jared is clicking through the real app on its own and learning each screen. Press Puppet or Edit to stop.' : state.mode === 'puppet' ? 'Use the app here: the real app beside Jared does the same.' : 'No flow yet, so use the app freely.';
  $('#lane-computer').textContent = 'Parts with no click set do nothing here. Tell Jared what one should do, or use Puppet to run the real app.';
  $('#lane-notes').textContent = '';
  $('#lane-done').hidden = true; $('#lane-signal').hidden = true;
}

function endPlay() {
  const play = state.play;
  const secs = Math.round((Date.now() - play.started) / 1000);
  clearTimeout(play.hintTimer);
  $('#lane-hint').hidden = true;
  $('#lane-person').textContent = play.rehearse ? 'Rehearsal done.' : 'That is the whole flow.';
  $('#lane-computer').textContent = play.rehearse
    ? `${secs} s, ${play.hints} hint${play.hints === 1 ? '' : 's'}, ${play.extra} extra click${play.extra === 1 ? '' : 's'}.`
    : `Done in ${secs} s.`;
  $('#lane-notes').textContent = '';
  $('#lane-done').hidden = true; $('#lane-signal').hidden = true;
  stage.set(state.play.doc, { mode: 'play', arrow: null });
}

// ---- modes -----------------------------------------------------------------
function setMode(mode) {
  if (mode !== state.mode) logHand('mode', { to: mode });
  if (puppeting() && !['puppet', 'explore'].includes(mode)) releasePointer();
  state.mode = mode;
  document.body.dataset.mode = mode;
  for (const b of document.querySelectorAll('[data-mode-btn]')) b.classList.toggle('on', b.dataset.modeBtn === mode);
  renderBranches();
  if (playing()) { if (state.view === 'canvas') setView('screen'); startPlay(); renderSide(); if (mode === 'puppet') startPuppetApp(); if (mode === 'explore') startExplore(); return; }
  if (state.play) { clearTimeout(state.play.timer); clearTimeout(state.play.hintTimer); }
  state.play = null;
  if (mode === 'try') state.preview = null;
  show();
}

// ---- build brief -----------------------------------------------------------
function brief() {
  const d = state.doc;
  const used = new Set();
  (function walk(n) { used.add(n.type); (n.children || []).forEach(walk); })(d.root);
  const steps = (d.steps || []).map((s, i) => {
    const adv = s.computer?.advance;
    return `### ${i + 1}. ${s.title || s.id}${s.only ? ` (only when ${s.only})` : ''}\n- **Person sees:** ${s.person?.say || ''}${s.person?.point ? ` (arrow at \`${s.person.point}\`)` : ''}\n- **Person does:** ${s.person?.action || ''}\n- **Computer does:** ${s.computer?.does || ''}${s.computer?.set ? ` (sets ${s.computer.set})` : ''}\n- **Moves on when:** ${adv ? `${adv.on}${adv.node ? ` on \`${adv.node}\`` : ''}${adv.target ? ` reaches \`${adv.target}\`` : ''}${adv.signal ? ` "${adv.signal}"` : ''}${adv.ms ? ` after ${adv.ms / 1000} s` : ''}` : 'not set'}${s.goto ? `\n- **Then:** go to ${s.goto.step}${s.goto.when ? ` when ${s.goto.when}` : ''}` : ''}${(s.notes || []).map(n => `\n- **Tell:** ${n}`).join('')}`;
  }).join('\n\n');
  const needs = (d.notes || []).filter(n => /^NEEDS CODE/i.test(n));
  return `# Build brief: ${d.app || state.name}\n\n_Designed in Jared boot (show and tell), rev ${d.rev || 0}, ${new Date().toISOString().slice(0, 10)}._\n\n## Components\n${[...used].map(t => `- ${t}`).join('\n')}\n\n## Branches\n${Object.entries(d.branches || {}).map(([k, v]) => `- ${k}: ${v.join(' | ')}`).join('\n') || '- none'}\n\n## Flow\n\n${steps || '_No steps yet._'}\n\n## Notes\n${(d.notes || []).map(n => `- ${n}`).join('\n') || '- none'}\n\n## Needs new code\n${needs.map(n => `- ${n.replace(/^NEEDS CODE:\s*/i, '')}`).join('\n') || '- nothing: every part is in the library'}\n\n## Timings this session\n${state.timings.map(t => `- ${t.kind} ${(t.ms / 1000).toFixed(1)} s, ${t.ops} ops, ${t.model}`).join('\n') || '- none'}\n\n## The doc\n\n\`\`\`json\n${JSON.stringify(d, null, 2)}\n\`\`\`\n`;
}

function download(name, text, type = 'text/markdown') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---- voice -----------------------------------------------------------------
function setupMic() {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('#mic');
  if (!Rec) { mic.hidden = true; return; }
  let rec = null;
  mic.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new Rec();
    rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false;
    mic.classList.add('on');
    rec.onresult = (e) => { $('#say').value = [...e.results].map(r => r[0].transcript).join(' '); };
    rec.onend = () => { mic.classList.remove('on'); const text = $('#say').value; rec = null; if (text.trim()) { $('#say').value = ''; ask(text); } };
    rec.start();
  };
}

// ---- wire up ---------------------------------------------------------------
$('#tell').addEventListener('submit', (e) => { e.preventDefault(); const text = $('#say').value; $('#say').value = ''; ask(text); });
$('#tell-side').addEventListener('submit', (e) => { e.preventDefault(); const text = $('#say-side').value; $('#say-side').value = ''; ask(text, { about: state.panel }); });
for (const b of document.querySelectorAll('[data-mode-btn]')) b.onclick = () => setMode(b.dataset.modeBtn);
for (const b of document.querySelectorAll('[data-view-btn]')) b.onclick = () => setView(b.dataset.viewBtn);
for (const b of document.querySelectorAll('[data-panel-btn]')) b.onclick = () => setPanel(b.dataset.panelBtn);
for (const r of document.querySelectorAll('input[name=gkind]')) r.onchange = () => { state.gkind = r.value; renderFlowOrApp(); };
$('#wide').onclick = () => { document.body.classList.toggle('side-wide'); setTimeout(renderSide, 50); };
$('#lane-hint').onclick = () => hint();
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#brief').onclick = () => download(`${state.name}-brief.md`, brief());
$('#save').onclick = () => download(`${state.name}.json`, JSON.stringify(state.doc, null, 2), 'application/json');
$('#reset').onclick = () => load(state.name, { fresh: true });
$('#lane-done').onclick = () => leaveStep();
$('#lane-signal').onclick = () => leaveStep();
$('#lane-restart').onclick = () => startPlay();
$('#side-toggle').onclick = () => { document.body.classList.toggle('side-open'); setTimeout(renderSide, 50); };
$('#doc').onchange = (e) => load(e.target.value);
document.addEventListener('keydown', (e) => {
  if (e.target.closest && (e.target.closest('input,select,textarea') || e.target.isContentEditable)) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && state.mode === 'edit' && stage.selected.length) {
    e.preventDefault();
    const ids = stage.selected.filter(id => id !== 'root');
    try { commit(ids.map(id => ({ op: 'remove', id }))); stage.select([]); $('#picked').textContent = ''; status(`Removed ${ids.join(', ')}. Undo brings it back.`); logHand('remove', { id: ids.join(',') }); }
    catch (error) { status(`Can't remove that: ${error.message}`, 'bad'); }
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if (e.key === 'Escape') {
    stage.select([]);
    // Many apps close a menu or dialog on Escape; a doc says what Escape does with `escape`.
    if (state.doc.escape && (state.mode === 'try' || playing())) {
      const vars = assign(state.doc.escape, stage.vars);
      if (playing()) { stage.set(state.play.doc, { mode: 'play', vars }); } else { state.preview = vars; show(); }
    }
  }
});
setupMic();

window.jaredBoot = { state, stage, ask, commit, brief, setMode, setView, setPanel, load, openState };

function renderStarts(docs) {
  const box = $('#starts');
  box.replaceChildren();
  for (const d of docs.filter(d => d.name !== 'blank')) {
    const b = document.createElement('button');
    b.className = 'start';
    b.innerHTML = `<b>${esc(d.title)}</b><span>${esc(d.about || '')}</span>`;
    b.onclick = () => load(d.name);
    box.append(b);
  }
  if (yeshie.here) {
    const y = document.createElement('button');
    y.className = 'start mark';
    y.innerHTML = '<b>Copy a tab with Yeshie</b><span>Pick any open tab in Yeshie\'s window. Jared copies it, and in Try your clicks happen in that tab too, so Jared learns its screens.</span>';
    y.onclick = copyTabWithYeshie;
    box.append(y);
  }
  const mark = document.createElement('a');
  mark.className = 'start mark';
  mark.href = bookmarklet(new URL('.', location.href).href);
  mark.innerHTML = '<b>Copy a page to Jared</b><span>Drag this to your bookmarks bar. On any page, click it: Jared opens with a copy of that page to change.</span>';
  mark.onclick = (e) => { e.preventDefault(); status('Drag "Copy a page to Jared" to your bookmarks bar, then click it on the page you want.'); };
  box.append(mark);
}

// The puppet (Mike, 2026-11-28): in Try, a click on a copied part clicks the same part on the real page
// (still open in the tab that ran the bookmarklet). The page settles and sends a fresh copy; a page that
// looks new becomes a new state, and the part you clicked is wired to it. So using the copy captures the
// app's behaviour. capture.js does the page's side.
let puppet = null;
let startDocs = null;

// Yeshie (eldrgeek/yeshie, src/jared-bridge.ts): when the extension is in this browser, Jared copies and
// drives a tab through it, which works on pages that block outside scripts and survives page loads.
// Yeshie's own window picks the tab, so Jared never sees the tab list. The bookmarklet stays the fallback.
const yeshie = { here: false, n: 0, wait: new Map() };
window.addEventListener('message', (e) => {
  const m = e.data;
  if (e.source !== window || !m || m.source !== 'yeshie-jared') return;
  if (m.type === 'here') { if (!yeshie.here) { yeshie.here = true; if (startDocs) renderStarts(startDocs); } return; }
  const done = yeshie.wait.get(m.id);
  if (done) { yeshie.wait.delete(m.id); done(m.reply || { ok: false, why: 'Yeshie gave no answer.' }); }
});
function askYeshie(type, extra = {}, ms = 0) {
  const id = `y${++yeshie.n}`;
  return new Promise((done) => {
    yeshie.wait.set(id, done);
    if (ms) setTimeout(() => { if (yeshie.wait.delete(id)) done({ ok: false, why: 'Yeshie did not answer.' }); }, ms);
    window.postMessage({ source: 'jared', id, type, ...extra }, location.origin);
  });
}
async function copyTabWithYeshie() {
  status('Pick the tab to copy in the Yeshie window…', 'busy');
  const r = await askYeshie('pick');
  if (!r.ok) return status(r.why || 'No tab was copied.', 'bad');
  let host = 'page';
  try { host = new URL(r.capture.url).hostname.replace(/^www\./, ''); } catch {}
  const name = `capture-${host}`;
  await load(name, { doc: docFromCapture(r.capture) });
  puppet = { via: 'yeshie', tabId: r.tabId, name };
  status(`Copied ${r.capture.nodes.length} parts from ${host}, through Yeshie.`);
  setMode('puppet'); // Mike, 2026-12-03: after a capture, the default is Puppet.
}

// A Tell line that names a page to copy (copyAsk) opens it beside Jared through Yeshie, in this signed-in
// Chrome, and copies it. The page keeps loading after the tab opens, so Jared copies until the count of
// parts stops growing. The copy is saved under its own name and the tab stays linked for Try and Puppet.
const COPY_WIDTH = 1280;
async function copyUrlWithYeshie(url) {
  let host = 'page';
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  status(`Opening ${host} beside Jared and copying it through Yeshie…`, 'busy');
  const s = window.screen || {};
  const area = { al: s.availLeft || 0, at: s.availTop || 0, aw: s.availWidth || 0, ah: s.availHeight || 0 };
  // minWidth: the real page is zoomed out to draw as a wide screen does (yeshid's sidebar, 2026-11-29).
  const r = await askYeshie('arrange', { url, area, minWidth: COPY_WIDTH }, 20000);
  if (!r.ok) { logHand('copy', { url, ok: false, why: r.why || '' }); return status(r.why || 'Yeshie could not open that page.', 'bad'); }
  const best = await settledCapture(r.tabId);
  if (!best || !best.nodes.length) { logHand('copy', { url, ok: false, why: 'empty' }); return status(`Yeshie opened ${host} but found nothing to copy yet. Say "copy it" again once the page has loaded.`, 'bad'); }
  const name = `capture-${host}`;
  await load(name, { doc: { ...docFromCapture(best), appUrl: url } });
  puppet = { via: 'yeshie', tabId: r.tabId, name };
  puppetApp = { tabId: r.tabId, name };
  logHand('copy', { url, ok: true, parts: best.nodes.length });
  talk('jared', `Copied ${best.nodes.length} parts from ${host} through Yeshie.`);
  setMode('puppet');
  status(`Copied ${best.nodes.length} parts from ${host}. You're in Puppet: the real page is on the right, and the cursor and clicks here move it too.`);
}

// Copy a tab through Yeshie once its page has finished drawing: copy again until the count of parts stops
// growing. A page that is still loading (a new address after a click) copies as nothing at first.
async function settledCapture(tabId, { first = 2500, prefix = '' } = {}) {
  let best = null;
  for (let i = 0; i < 8; i++) {
    await new Promise((z) => setTimeout(z, i ? 1500 : first));
    const c = await askYeshie('capture', { tabId, prefix }, 15000);
    if (!c.ok || !c.capture) continue;
    const grew = !best || c.capture.nodes.length > best.nodes.length + 2;
    if (!best || c.capture.nodes.length >= best.nodes.length) best = c.capture;
    if (!grew && i >= 2) break;
  }
  return best;
}

// Puppet play (Mike, 2026-11-28): "There should be two play modes. One where the app runs entirely in
// Jared, the other when it acts as puppeteer running the app in another window. We should use the
// arrange windows from SOMA Rooms." Puppet arranges the screen as SOMA Guide does in Rooms (Jared on the
// left half, the real app in its own window on the right) through Yeshie, then every click on the stage
// clicks the control with the same words in the real app.
let puppetApp = null; // { tabId, name }
async function startPuppetApp() {
  if (puppetApp && puppetApp.name === state.name) return status('Puppet: the cursor and clicks here move the real app too.');
  if (puppet && puppet.via !== 'yeshie' && puppet.name === state.name && puppet.win && !puppet.win.closed) return status('Puppet: a click here clicks the real page too. With Yeshie, the cursor would move there as well.');
  if (!yeshie.here) return status('Puppet needs Yeshie in this Chrome. Play still runs here in Jared.', 'bad');
  const s = window.screen || {};
  const area = { al: s.availLeft || 0, at: s.availTop || 0, aw: s.availWidth || 0, ah: s.availHeight || 0 };
  let ask;
  if (puppet && puppet.via === 'yeshie' && puppet.name === state.name) ask = { tabId: puppet.tabId, area };
  else if (state.doc.appUrl || (state.doc.appUrl = await shippedAppUrl())) ask = { url: state.doc.appUrl, area };
  else {
    status('Pick the real app\'s tab in the Yeshie window…', 'busy');
    const r = await askYeshie('pick');
    if (!r.ok) return status(r.why || 'No tab was picked, so Puppet is off.', 'bad');
    ask = { tabId: r.tabId, area };
  }
  status('Arranging your windows…', 'busy');
  if (/^capture-/.test(state.name)) ask.minWidth = COPY_WIDTH;
  const r = await askYeshie('arrange', ask, 20000);
  if (!r.ok) return status(r.why || 'Yeshie could not arrange the windows.', 'bad');
  puppetApp = { tabId: r.tabId, name: state.name };
  status('Puppet: Jared is on the left and the real app on the right. Move and click here and the real app does the same.');
}
// A design saved in this browser before it had an app address takes the shipped design's.
async function shippedAppUrl() {
  try { const r = await fetch(`docs/${encodeURIComponent(state.name)}.json`); return r.ok ? (await r.json()).appUrl || '' : ''; } catch { return ''; }
}
// The words that name a part: an arrow-only label ("←") has none, so its title ("Back") names it.
const partWords = (node) => { const p = node?.props || {}; return [p.label, p.word, p.title, p.text].find((t) => /[\p{L}\p{N}]/u.test(String(t || ''))) || ''; };
$('#stage').addEventListener('click', (e) => {
  if (state.mode !== 'puppet') return;
  const hit = e.target.closest('[data-node]');
  const node = hit && findNode(state.doc.root, hit.dataset.node);
  // The bookmarklet's page (no Yeshie) answers clicks on the copy the same way.
  if (node && node.type === 'shape' && puppet && puppet.via !== 'yeshie' && puppet.name === state.name && puppet.win && !puppet.win.closed) { e.stopPropagation(); return puppetAct(node.id); }
  if (!puppetApp || puppetApp.name !== state.name) return;
  // A copied page (Tell or "Copy a tab with Yeshie"): press the same part by its key, then copy what the
  // real page shows and keep it as a state, as Try does (Mike, 2026-11-28: "Clicking on the Puppeteer
  // changes the Puppet to the right page, but Jared does not capture and display the new page").
  if (node && node.type === 'shape' && puppet && puppet.via === 'yeshie' && puppet.name === state.name && puppet.tabId === puppetApp.tabId) { e.stopPropagation(); return puppetAct(node.id); }
  const text = partWords(node);
  if (!text) return;
  askYeshie('act', { tabId: puppetApp.tabId, text }, 10000).then((r) => {
    // Yeshie reloaded (it updates itself) and forgot the app window: press Puppet again to link it.
    if (!r.ok && /Pick that tab/.test(r.why || '')) { puppetApp = null; return status('Yeshie lost the real app window. Press Puppet again to link it.', 'bad'); }
    status(r.ok ? `Clicked "${text}" in the real app.` : (r.why || `No "${text}" in the real app.`), r.ok ? '' : 'bad');
  });
}, true);

// The mirrored cursor (Mike, 2026-12-03: "Puppet mode should also move the cursor in the puppeted page,
// and that will let us see things like hover and click animations and capture them. The idea is that as
// we use the app, we find out more and more about it."). In Puppet, the pointer's place on the copy is sent
// to the real page through Yeshie, which moves the real mouse there, so the page's hover looks and hover
// menus show. When the pointer rests on a part, Jared copies the real page and learns what the hover did
// (capture-doc.js learnFromHover): a new look for the part, or a new state it reveals.
const cursor = { busy: false, next: null, dwell: null, checked: new Set(), last: '' };
const linkedTab = () => (puppeting() && puppet && puppet.via === 'yeshie' && puppet.name === state.name && puppetApp && puppetApp.tabId === puppet.tabId && puppetApp.name === state.name) ? puppet.tabId : null;
// The page position under the pointer: a copied part maps exactly; anywhere else on a layer maps by scale.
function pageSpot(e) {
  const hit = e.target.closest && e.target.closest('[data-node]');
  const node = hit && findNode(state.play ? state.play.doc.root : state.doc.root, hit.dataset.node);
  if (node && node.type === 'shape') {
    const r = hit.getBoundingClientRect(), p = node.props;
    if (r.width > 0 && r.height > 0) return { x: p.x + (e.clientX - r.left) / r.width * p.w, y: p.y + (e.clientY - r.top) / r.height * p.h, node };
  }
  const layerEl = e.target.closest && e.target.closest('.jb-layer');
  if (!layerEl) return null;
  const r = layerEl.getBoundingClientRect(), s = r.width / (layerEl.offsetWidth || r.width || 1);
  return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s, node: null };
}
function sendPointer() {
  const tabId = linkedTab();
  if (!tabId || cursor.busy || !cursor.next || (puppet && puppet.pending)) return;
  const at = cursor.next; cursor.next = null; cursor.busy = true;
  askYeshie('pointer', { tabId, x: Math.round(at.x), y: Math.round(at.y) }, 4000).then((r) => {
    cursor.busy = false;
    if (r && r.ok && r.trusted === false && r.why && cursor.last !== r.why) { cursor.last = r.why; status(r.why, 'bad'); }
    if (cursor.next) sendPointer();
  });
}
$('#stage').addEventListener('pointermove', (e) => {
  if (!linkedTab() || e.buttons || state.mode === 'explore') return;
  const at = pageSpot(e);
  if (!at || at.x < 0 || at.y < 0) return;
  cursor.next = at;
  sendPointer();
  clearTimeout(cursor.dwell);
  if (at.node && !cursor.checked.has(at.node.id) && !(at.node.on && at.node.on.hover)) cursor.dwell = setTimeout(() => learnHover(at), 700);
});
async function learnHover(at) {
  const tabId = linkedTab();
  if (!tabId || (puppet && puppet.pending)) return;
  if (cursor.busy) { cursor.dwell = setTimeout(() => learnHover(at), 200); return; }
  const id = at.node.id;
  cursor.checked.add(id);
  const view = (state.play && state.play.vars && state.play.vars.view) || (state.doc.vars && state.doc.vars.view);
  const st = captureStates(state.doc).find((x) => x.id === view);
  const hovered = findNode(state.doc.root, id);
  if (!st || !hovered) return;
  const c = await askYeshie('capture', { tabId, prefix: `h${Date.now().toString(36).slice(-4)}-` }, 8000);
  if (!c.ok || !c.capture || linkedTab() !== tabId || (puppet && puppet.pending)) return;
  const learned = learnFromHover(state.doc, st.layer, hovered, c.capture, at);
  if (!learned.ops.length) return;
  commit(learned.ops, { why: 'hover' });
  const what = hovered.props.text || hovered.props.title ? `"${String(hovered.props.text || hovered.props.title).slice(0, 30)}"` : 'that part';
  status(learned.kind === 'reveal' ? `Learned a hover: ${what} shows ${learned.view} (${learned.parts} new parts).` : `Learned how ${what} looks under the pointer.`);
  logHand('hover', { id, kind: learned.kind, view: learned.view || '' });
  if (learned.kind === 'reveal') talk('show', `hovered ${id} on the real page; it showed a new state, ${learned.view}`);
}
function releasePointer() {
  clearTimeout(cursor.dwell); cursor.next = null;
  if (puppet && puppet.via === 'yeshie' && puppet.tabId) askYeshie('release', { tabId: puppet.tabId }, 3000);
}

// Returns a promise of what the real page did: { ok, view, isNew, moved, offsite } (Explore waits on it).
function puppetAct(id) {
  const no = (why) => Promise.resolve({ ok: false, why });
  if (!puppet || puppet.name !== state.name) return no('No real page is linked.');
  if (puppet.via !== 'yeshie' && (!puppet.win || puppet.win.closed)) return no('The real page was closed.');
  let node = findNode(state.doc.root, id);
  // Words or an icon inside a card that was copied as a box: the click belongs to the box.
  if (node && node.type === 'shape' && !['button', 'link', 'input', 'select', 'check'].includes(node.props.role) && !node.on) node = boxAround(node) || node;
  if (!node || node.type !== 'shape' || node.props.role === 'text' && !node.on) return no('Nothing to press there.');
  const req = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  let done;
  const answer = new Promise((z) => { done = z; });
  puppet.pending = { req, id, done };
  status('Clicking it on the real page…', 'busy');
  // In Puppet, Yeshie presses with the real mouse (trusted), so the page plays its own press animation.
  const ask = { key: keyOf(node.props), prefix: `p${req.slice(-4)}-`, trusted: puppeting() };
  clearTimeout(puppet.timer);
  if (puppet.via === 'yeshie') {
    // A click that loads a new address can come back before the new page has drawn (no copy, or a thin
    // one): copy it again once it settles (yeshid's People link, 2026-11-28).
    askYeshie('act', { tabId: puppet.tabId, ...ask }, 30000).then(async (m) => {
      if (m.ok && (m.moved || !m.capture || !m.capture.nodes.length)) {
        status('The real page moved on; copying the new page…', 'busy');
        const c = await settledCapture(puppet.tabId, { first: 1200, prefix: ask.prefix });
        if (c && c.nodes.length >= ((m.capture && m.capture.nodes.length) || 0)) m = { ...m, capture: c };
      }
      if (m.ok && !m.capture) m = { ok: false, why: 'The real page changed, but Yeshie could not copy the new page.' };
      onPuppetState({ ...m, id: req });
    });
    return answer;
  }
  puppet.win.postMessage({ type: 'jared-act', id: req, ...ask }, '*');
  puppet.timer = setTimeout(() => {
    if (puppet.pending && puppet.pending.req === req) { puppet.pending = null; done({ ok: false, why: 'no answer' }); status('No answer from the real page. If it went to a new page, click "Copy a page to Jared" there to carry on.', 'bad'); }
  }, 8000);
  return answer;
}
function onPuppetState(m) {
  if (!puppet || !puppet.pending || m.id !== puppet.pending.req) return;
  clearTimeout(puppet.timer);
  const clicked = findNode(state.doc.root, puppet.pending.id);
  const done = puppet.pending.done || (() => {});
  puppet.pending = null;
  if (!m.ok) { done({ ok: false, why: m.why || '' }); return status(m.why || 'The real page could not do that.', 'bad'); }
  // Explore stays on the app's own site: a click that left it is noted on the part, not learned as a state.
  if (state.mode === 'explore' && explorer && m.capture && m.capture.url && originOf(m.capture.url) !== explorer.origin) {
    done({ ok: true, offsite: true, url: m.capture.url });
    return;
  }
  const { view, ops, isNew } = learnFromPuppet(state.doc, clicked, m.capture);
  state.preview = { ...(state.preview || state.doc.vars || {}), view };
  if (ops.length) commit(ops, { why: 'puppet' }); else show();
  // In Puppet, show() put the learned layers on the play copy; open the learned screen on it too.
  if (playing() && state.play) {
    state.play.vars = { ...(state.play.vars || {}), view };
    stage.set(state.play.doc, { mode: 'play', vars: state.play.vars });
  }
  const what = clicked && (clicked.props.text || clicked.props.title) ? `"${clicked.props.text || clicked.props.title}"` : 'that';
  status(isNew ? `Learned a new state: ${what} opens ${view} (${m.capture.nodes.length} parts).${m.moved ? ' The real page changed address.' : ''}` : `${what} goes to ${view}. Wired.`);
  if (isNew && state.mode !== 'explore') talk('show', `clicked ${clicked ? clicked.id : 'a part'} on the real page; it showed a new state, ${view}`);
  done({ ok: true, view, isNew, moved: !!m.moved });
}
// Explore (Mike, 2026-12-04: "can we make a mode called explore where the AI goes to the next level?").
// Puppet learns from the clicks you make; Explore makes them. explore.js picks the next control (the
// shallowest state with an untried one); the real page is brought to that state by reloading the start
// address and replaying the clicks that reach it, the pointer rests on the control (so its hover is
// learned too), and then it is pressed and whatever the page shows is learned, as in Puppet. It presses
// only controls whose words say they look or move (explore.js WRITES), never a field, a switch, or a link
// to another site. It stops at its budget, when nothing is left, or when you press another mode.
const EXPLORE = { budget: 40, maxDepth: 3, perState: 15 };
let explorer = null;
const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
const wait = (ms) => new Promise((z) => setTimeout(z, ms));
function startUrlOf(doc) {
  const home = captureStates(doc).find((x) => x.id === 'home') || captureStates(doc)[0];
  return (home && home.layer.props && home.layer.props.url) || (doc.source && doc.source.url) || doc.appUrl || '';
}
async function startExplore() {
  if (explorer && explorer.name === state.name && explorer.running) return;
  await startPuppetApp();
  const tabId = linkedTab();
  if (state.mode !== 'explore') return;
  if (!tabId) { status('Explore needs a page copied through Yeshie (Tell "copy <address>" or Copy a tab with Yeshie), so Jared can drive it.', 'bad'); return setMode('puppet'); }
  const start = startUrlOf(state.doc);
  if (!start) { status('Explore needs the address the copy came from.', 'bad'); return setMode('puppet'); }
  const before = frontier(state.doc, { ...EXPLORE, appOrigin: originOf(start) });
  explorer = { name: state.name, tabId, start, origin: originOf(start), tried: (explorer && explorer.name === state.name) ? explorer.tried : new Set(), at: null, n: 0, found: 0, hovers: 0, offsite: [], stuck: 0, running: true, states0: before.states, t0: Date.now() };
  logHand('explore', { start, states: before.states, left: before.left });
  try { await exploreLoop(); }
  catch (e) { status(`Explore stopped: ${e.message}`, 'bad'); }
  finally { explorer.running = false; }
}
const exploring = () => explorer && explorer.running && state.mode === 'explore' && state.name === explorer.name && linkedTab() === explorer.tabId;
function exploreProgress(doing) {
  const f = frontier(state.doc, { ...EXPLORE, tried: explorer.tried, appOrigin: explorer.origin });
  status(`Exploring: ${explorer.n} of up to ${EXPLORE.budget} tried, ${explorer.found} new screens, ${explorer.hovers} hovers learned, ${f.left} left to try. ${doing}`, 'busy');
}
async function exploreLoop() {
  const ex = explorer;
  while (exploring() && ex.n < EXPLORE.budget) {
    const next = nextTry(state.doc, { ...EXPLORE, tried: ex.tried, at: ex.at, appOrigin: ex.origin });
    if (!next) break;
    const name = partName(next.node).slice(0, 40);
    ex.tried.add(next.node.id); ex.tried.add(`key:${sig(next.node)}`);
    // Bring the real page to the state that holds the control: reload the start, then replay the route.
    if (ex.at !== next.view) {
      exploreProgress(`Going back to ${next.view === 'home' ? 'the start' : next.view} to try "${name}"…`);
      let g = await askYeshie('goto', { tabId: ex.tabId, url: ex.start }, 30000);
      // Once more after a pause: Chrome can refuse a reload while the page is still settling.
      if (!g.ok && exploring()) { await wait(1500); g = await askYeshie('goto', { tabId: ex.tabId, url: ex.start }, 30000); }
      if (!exploring()) break;
      if (!g.ok) { ex.halted = `Explore stopped: ${g.why || 'Yeshie could not reload the app'}. (An older Yeshie cannot reload it; updating Yeshie fixes that.)`; break; }
      await wait(600);
      ex.at = 'home';
      showView('home');
      for (const id of next.path) {
        const r = await puppetAct(id);
        if (!exploring()) break;
        ex.at = r && r.ok && !r.offsite ? r.view : null;
        if (!r || !r.ok) break;
      }
      if (!exploring()) break;
      if (ex.at !== next.view) { ex.stuck++; continue; } // the route did not lead back there now (live data); move on
    }
    // Rest the pointer on it first, so its hover look or hover menu is learned too.
    const before = state.doc.rev;
    await hoverFor(next.node);
    if (!exploring()) break;
    if (state.doc.rev !== before) ex.hovers++;
    exploreProgress(`Pressing "${name}" on ${next.view === 'home' ? 'the start' : next.view}…`);
    ex.n++;
    const r = await puppetAct(next.node.id);
    if (!exploring()) break;
    if (!r || !r.ok) { ex.at = null; continue; }
    if (r.offsite) { ex.offsite.push(`${name} → ${r.url}`); ex.at = null; continue; }
    if (r.isNew) ex.found++;
    ex.at = r.view;
  }
  if (state.name !== ex.name) return;
  const secs = Math.round((Date.now() - ex.t0) / 1000);
  const f = frontier(state.doc, { ...EXPLORE, tried: ex.tried, appOrigin: ex.origin });
  const left = f.left ? ` ${f.left} controls are still untried; press Explore again to go on.` : ' Nothing is left to try within 3 clicks of the start.';
  const away = ex.offsite.length ? ` ${ex.offsite.length} led to other sites and were not followed.` : '';
  const summary = `Explored for ${secs} s: pressed ${ex.n} controls, found ${ex.found} new screens and ${ex.hovers} hovers; the app now has ${f.states} screens.${away}${ex.halted ? '' : left} Controls that might save, send, buy, delete or sign out were never pressed.`;
  logHand('explore-done', { n: ex.n, found: ex.found, hovers: ex.hovers, states: f.states, left: f.left, secs });
  if (state.mode === 'explore') { talk('jared', ex.halted ? `${ex.halted} ${summary}` : summary); setMode('puppet'); }
  // Shown after setMode, which writes Puppet's own line, so the result (or why it stopped) stays on screen.
  if (ex.halted) status(ex.halted, 'bad'); else status(summary);
}
// Show a state on the play copy, as Puppet does after a click.
function showView(view) {
  state.preview = { ...(state.preview || state.doc.vars || {}), view };
  if (playing() && state.play) { state.play.vars = { ...(state.play.vars || {}), view }; stage.set(state.play.doc, { mode: 'play', vars: state.play.vars }); }
}
// Move the real pointer onto a part and learn what its hover does.
async function hoverFor(node) {
  const tabId = linkedTab(), p = node.props || {};
  if (!tabId || cursor.checked.has(node.id) || (node.on && node.on.hover)) return;
  const at = { x: p.x + p.w / 2, y: p.y + p.h / 2, node };
  const r = await askYeshie('pointer', { tabId, x: Math.round(at.x), y: Math.round(at.y) }, 4000);
  if (!r || !r.ok) return;
  await wait(500);
  await learnHover(at);
}

function boxAround(node) {
  const p = node.props || {}, cx = (p.x || 0) + (p.w || 0) / 2, cy = (p.y || 0) + (p.h || 0) / 2;
  let home = null;
  (function find(n) { if (home) return; if ((n.children || []).includes(node)) { home = n; return; } (n.children || []).forEach(find); })(state.doc.root);
  let best = null;
  for (const c of (home && home.children) || []) {
    const q = c.props || {};
    if (c !== node && c.type === 'shape' && q.box && cx >= q.x && cx <= q.x + q.w && cy >= q.y && cy <= q.y + q.h && (!best || q.w * q.h < best.props.w * best.props.h)) best = c;
  }
  return best;
}
function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const c of node.children || []) { const hit = findNode(c, id); if (hit) return hit; }
  return null;
}

// "Copy a page to Jared": the bookmarklet opens this page with ?doc=capture and hands over its copy.
function awaitCapture() {
  status('Waiting for the page you copied…', 'busy');
  window.addEventListener('message', (e) => {
    if (e.source !== window.opener || !e.data || e.data.type !== 'jared-capture') return;
    const cap = e.data.capture;
    let host = 'page';
    try { host = new URL(cap.url).hostname.replace(/^www\./, ''); } catch {}
    const name = `capture-${host}`;
    puppet = { win: window.opener, name };
    load(name, { doc: docFromCapture(cap) }).then(() => {
      setMode('puppet');
      status(`Copied ${cap.nodes.length} parts from ${host}, the whole page. You're in Puppet: a click here clicks the real page, and Jared learns each new screen.`);
    });
  });
  window.addEventListener('message', (e) => { if (e.source === window.opener && e.data && e.data.type === 'jared-state') onPuppetState(e.data); });
  window.opener.postMessage({ type: 'jared-ready' }, '*');
}

(async () => {
  let docs = await (await fetch('docs/index.json')).json();
  startDocs = docs;
  askYeshie('hello', {}, 1500).then((r) => { if (r.ok && !yeshie.here) { yeshie.here = true; renderStarts(docs); } });
  const picker = $('#doc');
  for (const d of docs) picker.append(new Option(d.title, d.name));
  renderStarts(docs);
  setPanel('graph');
  setView('screen');
  document.body.classList.add('side-open');
  const savedBar = store.get(`jared-boot:${SHELL}`);
  if (savedBar) liveBar(upgradeShell(savedBar, PRISTINE_BAR));
  const want = new URLSearchParams(location.search).get('doc');
  if (want === 'capture' && window.opener) { await load('blank'); awaitCapture(); return; }
  // Designs saved on the server (with the admin key, or locally): listed first, as they are Mike's own.
  const mine = await designsCall('GET');
  if (mine.ok && Array.isArray(mine.body.designs) && mine.body.designs.length) {
    const own = mine.body.designs.map((d) => ({ name: d.name, title: d.title, about: d.about || 'Saved on the server: the same in any browser with your key.' }));
    for (const d of own) serverDesigns.set(d.name, d);
    for (const d of own.slice().reverse()) picker.prepend(new Option(d.title, d.name));
    docs = [...own, ...docs];
    startDocs = docs;
    renderStarts(docs);
  }
  // A copied page is saved in this browser under its own name, so a reload opens it again too.
  await load(want && (docs.some(d => d.name === want) || store.get(`jared-boot:${want}`)) ? want : 'blank');
  linkRooms();
})();
