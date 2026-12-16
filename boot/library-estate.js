// Estate parts, in Jared's library (Mike, 2026-11-30, EM thread "Design a dashboard to organize projects":
// "Is there a way to organize Claude Projects into Folders? If not, what about a dashboard that lets us
// organize things the way we want and then link back to projects and Threads? ... let's do it in Jared!").
// claude.ai has no folders for Projects (checked 2026-11-30: Pin and Reorder only), so the arrangement
// lives here, as a Jared design, and every card links back to the real Project or thread.
//
// v2, the same evening (Mike: "open a project and then see the threads and artifacts, again, organized
// ... projects that have open threads that are waiting for something from [me] ... if I hover over a
// thread that is waiting I can see what it is waiting for ... nested folders ... the way finder does").
// What the research says, and what each part does about it:
//   - People find their things by walking their own folders, not by searching (Bergman et al. 2008), and
//     they keep folders when offered alternatives (Jones et al. 2005). So the arrangement stays Mike's.
//   - Real folder trees are shallow and broad: about 3 levels deep (Bergman et al. 2010), and medium
//     breadth with little depth is fastest (Larson & Czerwinski 1998). Folders nest, but the views are
//     tuned for 2 to 4 levels.
//   - A multi-column browser beat a tree and a list for walking a hierarchy (Microsoft Research), which is
//     Finder's column view (Miller columns). That is the Columns view.
//   - Overview first, zoom and filter, then details on demand (Shneiderman 1996): the Board is the
//     overview, Columns and the find box zoom, and the hover card and preview give the details.
//   - Information scent (Pirolli & Card 1999): a folder shows how many things inside it wait on Mike, so
//     he can tell where to go without opening it.
//   - Alarm fatigue: only what needs Mike is red. Review is green; everything else stays quiet.
//
//   views        the tabs over the design: Board, Columns and Needs you; the find box sits in its bar
//   folder       a named holder Mike makes; folders go inside folders and cards; it folds shut
//   projectcard  one claude.ai Project: its code, name, a link to it, its threads and artifacts
//   threadlink   one thread: its state, title, link, start day, what it waits for, and its artifacts
//   artifactlink one thing a thread made (a page, a video, a site) with a link to it
//   columns      Finder's column view over the same folders, with a preview of what is picked
//   needslist    everything that waits on Mike, oldest first, each with where he filed it
//   finder       the find box (words, or #tag) and the New folder button
//
// Cards, threads and artifacts are filled from the estate's own lists by tools/estate-folders.mjs and
// kept fresh by a feed (netlify/functions/lib/designs.js mergeFeed): new things land in the Inbox folder
// or under their card or thread, and nothing Mike has placed moves.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-30.

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'style' && typeof value === 'object') { for (const [k, v] of Object.entries(value)) if (v != null) { if (k.startsWith('--')) node.style.setProperty(k, v); else node.style[k] = v; } }
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) if (kid != null) node.append(kid);
  return node;
};

// Only real web addresses become links: a design is data, and data must not run script.
export const safeHref = (href) => (/^https:\/\/[^\s"'<>]+$/i.test(String(href || '')) ? String(href) : null);

// Controls inside a part answer to the hand themselves and never start a drag or a selection on the stage.
const own = (node) => {
  for (const type of ['pointerdown', 'click', 'dblclick']) node.addEventListener(type, (e) => e.stopPropagation());
  return node;
};
// A link opens in a new tab.
function link(href, attrs, ...kids) {
  const url = safeHref(href);
  if (!url) return el('span', { class: attrs.class }, ...kids);
  return own(el('a', { ...attrs, href: url, target: '_blank', rel: 'noopener noreferrer' }, ...kids));
}
function button(attrs, onClick) {
  const b = el('button', { type: 'button', ...attrs });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('dblclick', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
  return b;
}

const tagsOf = (p) => (Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',')).map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
const when = (iso) => {
  const d = new Date(iso || '');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
// How long something has waited, short: 5h, 3d.
const ago = (iso) => {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const h = Math.max(0, (Date.now() - t) / 36e5);
  return h < 24 ? `${Math.max(1, Math.round(h))}h` : `${Math.floor(h / 24)}d`;
};
const daysSince = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? (Date.now() - t) / 864e5 : 0; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What a thread or a Project waits for, as the estate's Needs you list names it (the Work Log), in Mike's words.
// tone: need (waits on Mike: red), review (ready for him to look: green), ask (his own ask, waiting on the team).
export const WAITS = {
  decision: { tone: 'need', label: 'Waiting on your decision' },
  hand: { tone: 'need', label: 'Waiting on a step only you can do' },
  blocked: { tone: 'need', label: 'Waiting on you' },
  review: { tone: 'review', label: 'Ready for your review' },
  ask: { tone: 'ask', label: 'Your ask, still open: the team owes this one' },
  stale: { tone: 'ask', label: 'Gone quiet: the team owes a next step' }
};
// A thread's state as claude.ai reports it (list_threads), in Mike's words.
const STATES = { working: 'working', blocked: 'needs you', review_ready: 'ready for review', done: 'done', resolved: 'resolved', open: 'open', unknown: 'of unknown state: no list has reported it in the last day' };
const closedState = (p) => ['resolved', 'done'].includes((p || {}).state);
// Live states count as open only while fresh (Mike, 2026-12-15, mail #964): the feed sends when a state was
// last seen, and a live state older than a day, or one with no time at all, reads as unknown here too, so a
// board whose feed has stopped does not go on showing old states as current. Resolved and done hold.
const FRESH_MS = 24 * 36e5;
const LIVE_STATES = ['working', 'blocked', 'review_ready', 'open'];
export const stateOf = (p, now = Date.now()) => {
  const st = (p || {}).state || '';
  if (closedState(p)) return st;
  const seen = Date.parse((p || {}).seen || '');
  return LIVE_STATES.includes(st) && Number.isFinite(seen) && now - seen < FRESH_MS ? st : 'unknown';
};
export const liveState = (p, now) => LIVE_STATES.includes(stateOf(p, now));
const addingFocus = new Set();
const RECENT_DAYS = 3;
const recent = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) && Date.now() - t < RECENT_DAYS * 864e5; };

// A thread's tone: what it waits for, or else what its state says. A closed thread waits for nothing.
// When the wait and the state disagree, the one that asks more of Mike wins (an old ask on a thread that is
// now ready for review is a review).
const RANK = { need: 3, review: 2, ask: 1 };
const fromState = (p) => { const st = stateOf(p); return st === 'blocked' ? 'blocked' : st === 'review_ready' ? 'review' : ''; };
const waitKind = (p) => {
  if (closedState(p)) return '';
  const a = WAITS[p.wait] ? p.wait : '', b = fromState(p);
  if (!a || !b) return a || b;
  return RANK[WAITS[b].tone] > RANK[WAITS[a].tone] ? b : a;
};
export function toneOf(node) {
  const kind = waitKind((node && node.props) || {});
  return kind ? WAITS[kind].tone : null;
}

// Everything under a node that waits, each with the folders and card it sits in. A shortcut counts what its
// original holds, but each thing is listed once, at its own home when that is in reach.
export function waitsIn(node, path = [], find = ui.find) {
  const out = [];
  walkWaits(node, path, out, find, new Set(), false);
  const best = new Map();
  for (const w of out) { const had = best.get(w.id); if (!had || (had.alias && !w.alias)) best.set(w.id, w); }
  return [...best.values()];
}
function walkWaits(node, path, out, find, seen, alias) {
  if (!node) return;
  if (node.type === 'shortcut') {
    const t = resolve(node, find);
    if (!t || seen.has(t.id)) return;
    seen.add(t.id);
    walkWaits(t, path, out, find, seen, true);
    seen.delete(t.id);
    return;
  }
  const p = node.props || {};
  if (node.type === 'threadlink') {
    const tone = toneOf(node);
    if (tone) out.push({ id: node.id, tone, kind: waitKind(p), title: p.title || 'Thread', href: p.href, need: p.need || '', since: p.since || '', code: p.code || '', path, alias });
  }
  const here = node.type === 'folder' || node.type === 'projectcard' ? [...path, p.name || ''] : path;
  if (node.type === 'projectcard') {
    (Array.isArray(p.needs) ? p.needs : []).forEach((n, i) => {
      const w = WAITS[n && n.wait];
      if (w) out.push({ id: `${node.id}#${i}`, tone: w.tone, kind: n.wait, title: n.title || p.name || 'Project', href: n.href || p.href, need: n.need || '', since: n.since || '', code: p.code || '', path: here, project: true, alias });
    });
  }
  for (const kid of node.children || []) walkWaits(kid, here, out, find, seen, alias);
}
const tally = (list) => ({ need: list.filter((w) => w.tone === 'need'), review: list.filter((w) => w.tone === 'review'), ask: list.filter((w) => w.tone === 'ask') });

// What the finder matches: a card's code, name and tags, its threads' titles, artifacts and what they wait for.
const words = (node, seen = new Set()) => {
  if (node && node.type === 'shortcut') {
    const t = resolve(node);
    if (!t || seen.has(t.id)) return String((node.props || {}).name || (node.props || {}).title || '').toLowerCase();
    seen.add(t.id);
    return `${String((node.props || {}).name || '').toLowerCase()} ${words(t, seen)}`;
  }
  const p = node.props || {};
  return [p.code, p.name, p.title, p.need, ...tagsOf(p), ...(Array.isArray(p.needs) ? p.needs.map((n) => n && n.need) : []), ...(node.children || []).map((k) => words(k, seen))].filter(Boolean).join(' ').toLowerCase();
};

// State only the screen keeps, shared by every part, so a redraw keeps it: the find words, which column
// is open, which artifact lists and resolved threads are showing.
const ui = { q: '', path: [], arts: new Set(), shut: new Set(), find: null };
// Each part's render hands over the stage's find, so a shortcut can be followed from anywhere.
const bind = (ctx) => { if (ctx && ctx.find) ui.find = ctx.find; };

// ---- Shortcuts (Mike, 2026-12-01: "move things from the SOMA platform into the work in process, but have
// them not leave the SOMA platform"). The proven answer is the alias: a second, live pointer to the one
// original (macOS aliases, Google Drive shortcuts, which replaced Drive's own items-in-two-folders in 2020-22
// because two real homes confused people, Trello mirror cards). Bergman et al. 2013 (JASIST 64:1995) found
// people strongly prefer one folder home to many tags, so the original keeps one home and a shortcut is marked.
const resolve = (n, find = ui.find) => (n && n.type === 'shortcut' ? (find ? find((n.props || {}).target) : null) : n);
const contains = (n, id) => !!n && (n.id === id || (n.children || []).some((k) => contains(k, id)));
const drawing = new Set(); // the originals being drawn through a shortcut right now, so a loop stops
// Where an original lives, in words, for a shortcut's tooltip and chip.
const homeOf = (t, ctx) => {
  const up = t && ctx && ctx.parent ? ctx.parent(t.id) : null;
  const name = up && up.props && (up.props.name || up.props.title || up.props.label);
  return name ? `“${name}”` : 'the board';
};
const matches = (node) => {
  const q = ui.q.trim().toLowerCase();
  if (!q) return true;
  const hay = words(node);
  return q.split(/\s+/).every((w) => hay.includes(w.replace(/^#/, '')));
};

// ---- The hover card: what a thread waits for, without opening it. A tap opens it too (a phone has no hover).
const pop = { el: null, show: 0, hide: 0, anchor: null, pinned: false };
function popEl() {
  if (pop.el) return pop.el;
  pop.el = el('div', { class: 'je-pop', role: 'tooltip', hidden: true });
  pop.el.addEventListener('pointerenter', () => clearTimeout(pop.hide));
  pop.el.addEventListener('pointerleave', () => { if (!pop.pinned) hideSoon(); });
  document.body.append(pop.el);
  document.addEventListener('pointerdown', (e) => { if (pop.pinned && !pop.el.contains(e.target) && !(pop.anchor && pop.anchor.contains(e.target))) hidePop(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePop(); });
  return pop.el;
}
export function hidePop() {
  clearTimeout(pop.show); clearTimeout(pop.hide);
  pop.pinned = false; pop.anchor = null;
  if (pop.el) pop.el.hidden = true;
}
const hideSoon = () => { clearTimeout(pop.hide); pop.hide = setTimeout(hidePop, 220); };
function showPop(anchor, build) {
  if (!anchor.isConnected) return;
  const box = popEl();
  box.replaceChildren(...[].concat(build()).filter(Boolean));
  box.hidden = false;
  pop.anchor = anchor;
  const r = anchor.getBoundingClientRect(), b = box.getBoundingClientRect();
  const below = r.bottom + 6 + b.height < innerHeight || r.top - 6 - b.height < 0;
  box.style.top = `${Math.round(below ? r.bottom + 6 : r.top - 6 - b.height)}px`;
  box.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - b.width - 8, r.left)))}px`;
}
function hoverCard(anchor, build) {
  anchor.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || pop.pinned) return;
    clearTimeout(pop.hide); clearTimeout(pop.show);
    pop.show = setTimeout(() => showPop(anchor, build), 280);
  });
  anchor.addEventListener('pointerleave', () => { clearTimeout(pop.show); if (!pop.pinned) hideSoon(); });
  return anchor;
}
// A mark (a dot, a badge) that opens the card on a tap and keeps it open until a tap elsewhere.
function tapCard(mark, build) {
  mark.classList.add('je-tap');
  mark.addEventListener('pointerdown', (e) => e.stopPropagation());
  mark.addEventListener('click', (e) => {
    e.stopPropagation();
    if (pop.pinned && pop.anchor === mark) return hidePop();
    showPop(mark, build);
    pop.pinned = true;
  });
  return mark;
}

const waitLine = (w) => {
  const days = daysSince(w.since);
  return el('div', { class: `je-pop-tone ${w.tone}` },
    el('b', { text: (WAITS[w.kind] || {}).label || 'Waiting' }),
    w.since ? el('span', { text: ` · ${ago(w.since)}${days >= 1 ? `, since ${when(w.since)}` : ''}` }) : null);
};
function threadCard(node, ctx) {
  const p = node.props || {};
  const tone = toneOf(node);
  const kids = (node.children || []).filter((k) => k.type === 'artifactlink');
  const card = ctx && ctx.parent ? ctx.parent(node.id) : null;
  return [
    el('div', { class: 'je-pop-title', text: p.title || 'Thread' }),
    tone ? waitLine({ tone, kind: waitKind(p), since: p.since }) : el('div', { class: 'je-pop-tone', text: `This thread is ${STATES[stateOf(p)]}.` }),
    p.need ? el('div', { class: 'je-pop-need', text: p.need }) : null,
    el('div', { class: 'je-pop-meta', text: [p.code, card && card.type === 'projectcard' && card.props.name, p.started && `started ${when(p.started)}`, kids.length && plural(kids.length, 'artifact')].filter(Boolean).join(' · ') }),
    kids.length ? el('div', { class: 'je-pop-list' }, kids.slice(0, 6).map((k) => link(k.props.href, { class: 'je-pop-row' }, `${ICONS[k.props.kind] || ICONS.other} ${k.props.title || 'Artifact'}`))) : null,
    link(p.href, { class: 'je-pop-open' }, 'Open the thread ↗')
  ];
}
function listCard(title, list) {
  return [
    el('div', { class: 'je-pop-title', text: title }),
    el('div', { class: 'je-pop-list' }, list.slice(0, 10).map((w) => link(w.href, { class: 'je-pop-row' },
      el('span', { class: `je-dot ${w.tone === 'need' ? 'blocked' : w.tone === 'review' ? 'review_ready' : ''}` }),
      el('span', { class: 'je-pop-row-t' }, el('b', { text: w.title }), w.need ? el('span', { text: ` · ${w.need}` }) : null),
      el('span', { class: 'je-pop-age', text: ago(w.since) })))),
    list.length > 10 ? el('div', { class: 'je-pop-meta', text: `and ${list.length - 10} more: the Needs you tab lists them all.` }) : null
  ];
}
// The red and green counts on a folder or card: hover or tap to see what they are.
function badges(list) {
  const t = tally(list);
  const badge = (items, tone, title) => {
    const build = () => listCard(title, items);
    return tapCard(hoverCard(el('span', { class: `je-badge ${tone}`, text: String(items.length) }), build), build);
  };
  return [
    t.need.length ? badge(t.need, 'need', `${plural(t.need.length, 'thing')} waiting on you`) : null,
    t.review.length ? badge(t.review, 'review', `${plural(t.review.length, 'thing')} ready for your review`) : null
  ].filter(Boolean);
}

const ICONS = { page: '▤', site: '◎', video: '▶', audio: '♪', doc: '¶', image: '▣', deck: '▦', other: '◇' };

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  document.head.append(el('style', { text: `
.je-views{display:flex;flex-direction:column;gap:10px;min-height:0}
.je-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.je-tabs{display:flex;gap:2px;background:#e6eaf2;border-radius:9px;padding:3px}
.je-tabs button{font:inherit;font-size:13px;border:0;background:none;color:#3d4a66;padding:5px 12px;border-radius:7px;cursor:pointer;display:flex;gap:6px;align-items:center}
.je-tabs button[aria-selected="true"]{background:#fff;color:#1d2433;box-shadow:0 1px 2px #0002;font-weight:600}
.je-finder{display:flex;gap:8px;align-items:center;flex:1;min-width:260px}
.je-finder input{flex:1;max-width:380px;font:inherit;font-size:14px;padding:7px 10px;border:1px solid #c9cfdb;border-radius:8px;background:#fff;color:#1d2433}
.je-finder button,.je-colbar button{font:inherit;font-size:13px;padding:7px 12px;border-radius:8px;border:1px solid #c9cfdb;background:#fff;color:#1d2433;cursor:pointer}
.je-finder .je-hint{font-size:12px;color:#6b7385}
.je-folder{align-self:flex-start;width:300px;background:#f4f6fa;border:1px solid #dde2ec;border-top:4px solid var(--je-hue,#7c8aa8);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:8px;min-height:80px}
.je-folder.je-sub{width:auto;align-self:stretch;min-height:0;background:#eef1f7;border-top-width:3px;padding:6px}
.je-folder.je-shut{min-height:0}
.je-folder-head{display:flex;align-items:center;gap:6px;padding:2px 4px}
.je-folder-name{font-weight:700;font-size:15px;color:#1d2433;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-sub>.je-folder-head .je-folder-name{font-size:13.5px}
.je-count{font-size:12px;color:#6b7385}
.je-caret,.je-plus{border:0;background:none;color:#6b7385;font-size:12px;cursor:pointer;padding:2px 4px;border-radius:5px;line-height:1}
.je-caret:hover,.je-plus:hover,.je-fold:hover,.je-more:hover{background:#e3e8f1}
.je-plus{opacity:0;font-size:14px}.je-folder-head:hover .je-plus{opacity:1}
.je-folder-body{display:flex;flex-direction:column;gap:6px;min-height:28px}
.je-empty{font-size:12px;color:#8a91a3;padding:6px 4px;border:1px dashed #c9cfdb;border-radius:8px;text-align:center}
.je-card{background:#fff;border:1px solid #dde2ec;border-radius:8px;padding:7px 8px;display:flex;flex-direction:column;gap:5px}
.je-card-head{display:flex;align-items:center;gap:6px}
.je-code{font:600 11px/1 ui-monospace,Menlo,monospace;color:#fff;background:var(--je-hue,#4b5b7e);border-radius:5px;padding:3px 5px}
.je-from{font-size:11px;color:#6b7385;white-space:nowrap}
.je-name{font-weight:600;font-size:13.5px;color:#1d2433;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-open{font-size:14px;text-decoration:none;color:#3a5bd9;padding:0 3px}
.je-fold,.je-more{border:0;background:none;color:#6b7385;font-size:12px;cursor:pointer;padding:2px 4px;border-radius:5px;text-align:left}
.je-badge{font:600 11px/1 system-ui,sans-serif;border-radius:9px;padding:3px 6px;cursor:default}
.je-badge.need{background:#d64545;color:#fff}.je-badge.review{background:#2e9d6a;color:#fff}
.je-tags{display:flex;gap:4px;flex-wrap:wrap}
.je-tag{font-size:11px;color:#3d4a66;background:#e8ecf5;border-radius:10px;padding:1px 7px}
.je-threads{display:flex;flex-direction:column;gap:2px;border-top:1px solid #eef1f6;padding-top:4px}
.je-pneed{display:flex;align-items:center;gap:6px;font-size:12.5px;padding:3px 4px;border-radius:5px;background:#fdf1f1;color:#7a2424}
.je-pneed.review{background:#eef8f2;color:#1f5e40}
.je-pneed a,.je-pneed span.je-t{flex:1;min-width:0;color:inherit;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-thread{display:flex;flex-direction:column;border-radius:5px;background:#fff}
.je-thread-row{display:flex;align-items:center;gap:6px;font-size:12.5px;padding:2px 2px;border-radius:5px}
.je-thread-row:hover{background:#f3f5fa}
.je-thread a.je-t,.je-thread span.je-t{flex:1;min-width:0;color:#24314f;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-thread a.je-t:hover{text-decoration:underline}
.je-date{font-size:11px;color:#8a91a3;white-space:nowrap}
.je-age{font:600 11px/1 system-ui,sans-serif;white-space:nowrap}
.je-age.need{color:#c03a3a}.je-age.review{color:#24845a}.je-age.ask{color:#7a5aa8}
.je-dot{width:7px;height:7px;border-radius:50%;background:#b9c0cf;flex:none}
.je-dot.recent{background:#e8833a}.je-dot.unknown{background:transparent;border:1.5px dashed #9aa3b5;width:5px;height:5px}
.je-dot.working{background:#3a5bd9}.je-dot.blocked{background:#d64545}.je-dot.review_ready{background:#2e9d6a}
.je-dot.resolved,.je-dot.done{background:transparent;border:1.5px solid #b9c0cf;width:5px;height:5px}
.je-tap{cursor:pointer}
.je-alias-mark{color:#3a5bd9;font-weight:700;font-size:13px;line-height:1;flex:none}
.je-aliased.je-card,.je-aliased.je-folder{border-style:dashed}
.je-aliased.je-thread.je-loose{border-style:dashed}
.je-alias-home{font-size:11px;color:#3a5bd9;padding:0 2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-alias.je-gone{display:flex;gap:6px;align-items:center;font-size:12.5px;color:#8a91a3;border:1px dashed #c9cfdb;border-radius:8px;padding:5px 8px;background:#fff}
.je-row.je-alias-row .je-row-t{font-style:italic}
.je-row.on .je-alias-mark{color:#fff}
.je-thread.je-closed a.je-t,.je-thread.je-closed span.je-t{color:#8a91a3}
.je-thread.je-loose{border:1px solid #dde2ec;padding:3px 4px}
.je-artn{border:0;background:#eef1f6;color:#4b5671;font-size:11px;border-radius:8px;padding:1px 6px;cursor:pointer;white-space:nowrap}
.je-arts{display:flex;flex-direction:column;gap:1px;margin:1px 0 3px 13px;border-left:2px solid #e6eaf2;padding-left:6px}
.je-art{display:flex;align-items:center;gap:6px;font-size:12px;padding:1px 2px;border-radius:4px;color:#4b5671}
.je-art .je-icon{width:12px;text-align:center;color:#8a6a2c;flex:none}
.je-art a,.je-art span.je-t{flex:1;min-width:0;color:#4b5671;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-art a:hover{text-decoration:underline}
.je-became{font-size:11px;color:#3a5bd9;white-space:nowrap}
.je-pop{position:fixed;z-index:100000;max-width:380px;min-width:220px;background:#fff;color:#1d2433;border:1px solid #d5dbe6;border-radius:10px;box-shadow:0 8px 28px #1d243333;padding:10px 12px;font:13px/1.4 system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;gap:6px}
.je-pop[hidden]{display:none}
.je-pop-title{font-weight:700;font-size:13.5px}
.je-pop-tone{font-size:12.5px;color:#4b5671}
.je-pop-tone.need b{color:#c03a3a}.je-pop-tone.review b{color:#24845a}.je-pop-tone.ask b{color:#6a4a98}
.je-pop-need{font-size:13px;background:#f6f7fb;border-left:3px solid #d64545;padding:6px 8px;border-radius:4px;white-space:pre-wrap}
.je-pop-meta{font-size:12px;color:#6b7385}
.je-pop-list{display:flex;flex-direction:column;gap:3px}
.je-pop-row{display:flex;gap:6px;align-items:center;font-size:12.5px;color:#24314f;text-decoration:none}
.je-pop-row:hover{text-decoration:underline}
.je-pop-row-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-pop-age{font-size:11px;color:#8a91a3}
.je-pop-open{align-self:flex-start;font-size:12.5px;font-weight:600;color:#fff;background:#3a5bd9;border-radius:7px;padding:5px 10px;text-decoration:none}
.je-cols-wrap{display:flex;flex-direction:column;gap:6px}
.je-crumbs{font-size:12.5px;color:#6b7385;display:flex;gap:4px;flex-wrap:wrap;align-items:center}
.je-crumbs button{border:0;background:none;font:inherit;color:#3a5bd9;cursor:pointer;padding:1px 3px;border-radius:4px}
.je-cols{display:flex;height:calc(100vh - 210px);min-height:380px;border:1px solid #dde2ec;border-radius:10px;background:#fff;overflow-x:auto;overflow-y:hidden}
.je-col{flex:none;width:250px;border-right:1px solid #e6eaf2;overflow-y:auto;padding:4px;display:flex;flex-direction:column;gap:1px}
.je-col-head{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#8a91a3;padding:6px 8px 4px}
.je-row{display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:6px;font-size:13px;color:#1d2433;cursor:default;min-height:22px}
.je-row:hover{background:#f1f4f9}
.je-row.on{background:#3a5bd9;color:#fff}
.je-row.on .je-row-sub,.je-row.on .je-chev{color:#dfe6ff}
.je-row.je-closed{color:#8a91a3}
.je-row .je-icon{width:16px;text-align:center;flex:none;color:#6b7385}
.je-row.on .je-icon{color:#fff}
.je-row-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-row-sub{font-size:11px;color:#8a91a3;white-space:nowrap}
.je-chev{color:#9aa3b5;font-size:12px}
.je-col-more{font-size:12px;color:#6b7385;border:0;background:none;text-align:left;padding:6px 8px;cursor:pointer}
.je-preview{flex:1;min-width:300px;padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;background:#fbfcfe}
.je-preview h3{margin:0;font-size:17px;line-height:1.3}
.je-preview .je-pop-need{font-size:13.5px}
.je-pv-meta{font-size:12.5px;color:#6b7385}
.je-pv-sec{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#8a91a3;margin-top:4px}
.je-needs{display:flex;flex-direction:column;gap:18px;max-width:980px}
.je-needs-group h3{margin:0 0 2px;font-size:15px;display:flex;gap:8px;align-items:center}
.je-needs-why{font-size:12.5px;color:#6b7385;margin:0 0 6px}
.je-need{display:grid;grid-template-columns:48px 1fr;gap:4px 10px;padding:8px 6px;border-bottom:1px solid #eef1f6;align-items:baseline}
.je-need .je-age{font-size:12px;text-align:right}
.je-need-what{display:flex;gap:6px;align-items:center;flex-wrap:wrap;min-width:0}
.je-need-what a{font-weight:600;color:#1d2433;text-decoration:none}
.je-need-what a:hover{text-decoration:underline}
.je-need-where{font-size:11.5px;color:#8a91a3}
.je-need-text{grid-column:2;font-size:13px;color:#3d4a66}
[data-je-hidden]{display:none!important}
` }));
}

// The children of a card or folder, in Mike's order, sorted into what a reader wants first:
// folders, threads that are still open, threads of unknown state, artifacts no thread claims, then the resolved threads.
function sortKids(node) {
  const kids = node.children || [];
  // A shortcut sorts with what it points at; one whose original is gone sorts last.
  const as = (k) => resolve(k) || { type: 'gone', props: {} };
  const folders = kids.filter((k) => ['folder', 'projectcard'].includes(as(k).type));
  const threads = kids.filter((k) => as(k).type === 'threadlink');
  return {
    folders,
    open: threads.filter((k) => liveState(as(k).props)),
    unknown: threads.filter((k) => !liveState(as(k).props) && !closedState(as(k).props)),
    closed: threads.filter((k) => closedState(as(k).props)),
    arts: kids.filter((k) => as(k).type === 'artifactlink'),
    other: kids.filter((k) => !['folder', 'projectcard', 'threadlink', 'artifactlink'].includes(as(k).type))
  };
}
const toggleUi = (set, id, ctx) => { if (set.has(id)) set.delete(id); else set.add(id); hidePop(); if (ctx.redraw) ctx.redraw(); };

// ---- Columns: Finder's column view over the same folders.
const isBox = (n) => { const t = resolve(n); return !!t && (['folder', 'projectcard', 'row', 'column'].includes(t.type) || (t.type === 'threadlink' && (t.children || []).length > 0)); };
const nameOf = (n) => {
  const p = n.props || {};
  if (n.type === 'shortcut') { const t = resolve(n); return p.name || (t ? nameOf(t) : `${p.title || 'Something'} (gone)`); }
  return p.name || p.title || n.id;
};
const iconOf = (n) => n.type === 'shortcut' ? '↪' : n.type === 'folder' ? '▢' : n.type === 'projectcard' ? '◆' : n.type === 'artifactlink' ? (ICONS[(n.props || {}).kind] || ICONS.other) : n.type === 'threadlink' ? '' : '·';
function colKids(n) {
  const s = sortKids(n);
  return [...s.folders, ...s.open, ...s.unknown, ...s.arts, ...s.closed, ...s.other];
}
function preview(node, ctx) {
  const p = node.props || {};
  const box = el('div', { class: 'je-preview' });
  if (node.type === 'threadlink') {
    box.append(...threadCard(node, ctx).filter(Boolean));
    box.firstChild.replaceWith(el('h3', { text: p.title || 'Thread' }));
    return box;
  }
  if (node.type === 'artifactlink') {
    const from = ctx.parent ? ctx.parent(node.id) : null;
    box.append(el('h3', { text: p.title || 'Artifact' }),
      el('div', { class: 'je-pv-meta', text: [p.kind, p.made && `made ${when(p.made)}`, from && from.type === 'threadlink' && `in “${from.props.title}”`].filter(Boolean).join(' · ') }),
      p.became ? el('div', { class: 'je-pv-meta', text: `Became its own project: ${p.became}` }) : null,
      link(p.href, { class: 'je-pop-open' }, 'Open it ↗'));
    return box;
  }
  const waits = waitsIn(node);
  const t = tally(waits);
  const s = sortKids(node);
  box.append(el('h3', { text: nameOf(node) }));
  if (node.type === 'projectcard') {
    box.append(el('div', { class: 'je-pv-meta', text: [p.code, p.from && `spun off from ${p.from}`, plural(s.open.length, 'open thread'), s.unknown.length && `${s.unknown.length} of unknown state`, plural(s.closed.length, 'resolved thread'), s.arts.length && plural(s.arts.length, 'artifact')].filter(Boolean).join(' · ') }));
  } else {
    box.append(el('div', { class: 'je-pv-meta', text: `${plural((node.children || []).length, 'thing')} inside` }));
  }
  for (const [list, title] of [[t.need, 'Waiting on you'], [t.review, 'Ready for your review'], [t.ask, 'Your asks the team still owes']]) {
    if (!list.length) continue;
    box.append(el('div', { class: 'je-pv-sec', text: `${title} · ${list.length}` }),
      el('div', { class: 'je-pop-list' }, list.map((w) => hoverCard(link(w.href, { class: 'je-pop-row' },
        el('span', { class: `je-dot ${w.tone === 'need' ? 'blocked' : w.tone === 'review' ? 'review_ready' : ''}` }),
        el('span', { class: 'je-pop-row-t' }, el('b', { text: w.title }), w.need ? el('span', { text: ` · ${w.need}` }) : null),
        el('span', { class: 'je-pop-age', text: ago(w.since) })), () => [el('div', { class: 'je-pop-title', text: w.title }), waitLine(w), w.need ? el('div', { class: 'je-pop-need', text: w.need }) : null]))));
  }
  if (!waits.length) box.append(el('div', { class: 'je-pv-meta', text: 'Nothing in here waits on you.' }));
  if (p.href) box.append(link(p.href, { class: 'je-pop-open' }, 'Open the Project ↗'));
  return box;
}

// ---- Focus: the board as Mike's priority board (Mike, 2026-12-11, EM thread "Turn Estate folders into my
// priority board": "I think that what is missing is a way for me to prioritize ... There is some balance I
// want between focused work on the main goal and work on 'other parts of the canvas' ... the main
// dysfunctional pattern you see is too many parts and not enough finish").
// What it does, and the practice behind each piece:
//   - One named main goal, and every card is marked main or canvas against it (OKRs keep one objective in
//     view; Doerr 2018).
//   - A Now lane capped at 3. A new card waits until one of the three is used or parked (Kanban's WIP limit:
//     Anderson 2010; Little's law, less in progress means each thing finishes sooner).
//   - Done means used: a card leaves Now when someone used it, not when it merged (the estate's own finding
//     that adoption, not discovery, is the bottleneck: EM Practice Scout, 2026-11-07).
//   - A canvas budget: the target share for the main goal (70% by default) against what this week did.
//   - The editor's pick: one open canvas thread to park, the oldest that waits on nobody.
// Parking a card here hides it from the pick list; it does not touch the thread on claude.ai.
const FOCUS = {
  goal: 'SOMA Rooms as the future-of-work showcase: Eric, Mike, Izzy and an AI working together in a room',
  codes: ['@SR', '@CE'],
  split: 70,
  cap: 3
};
const WEEK = 7 * 864e5;
const codeKey = (c) => String(c || '').trim().replace(/^@?/, '@').toUpperCase();
// Every open thread under the board, once (a shortcut is not a second thread): open means a live state
// reported in the last day, never just "not resolved".
export function openThreads(root) {
  const out = [];
  const walk = (n) => {
    if (!n || n.type === 'shortcut') return;
    if (n.type === 'threadlink' && liveState(n.props)) out.push(n);
    for (const k of n.children || []) walk(k);
  };
  walk(root);
  return out;
}
export function focusOf(props) {
  const p = props || {};
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string') : []);
  return {
    goal: String(p.goal || FOCUS.goal),
    codes: (Array.isArray(p.codes) && p.codes.length ? p.codes : FOCUS.codes).map(codeKey),
    split: Number.isFinite(+p.split) && +p.split > 0 && +p.split < 100 ? Math.round(+p.split) : FOCUS.split,
    cap: Number.isFinite(+p.cap) && +p.cap >= 1 ? Math.min(7, Math.round(+p.cap)) : FOCUS.cap,
    now: list(p.now),
    used: list(p.used),
    parked: list(p.parked)
  };
}
const isMain = (f, code) => f.codes.includes(codeKey(code));
// This week's split: what was started and what was used, main goal against canvas.
export function weekSplit(f, threads, now = Date.now()) {
  const inWeek = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) && now - t < WEEK && t <= now + 864e5; };
  const started = threads.filter((t) => inWeek(t.props.started));
  const used = f.used.filter((u) => inWeek(u.at));
  const share = (list, code) => ({ main: list.filter((x) => isMain(f, code(x))).length, all: list.length });
  return { started: share(started, (t) => t.props.code), used: share(used, (u) => u.code) };
}
// The one card the editor suggests parking: an open canvas thread not in Now, not parked, that waits on
// nobody, the longest since it started.
export function parkPick(f, threads) {
  const skip = new Set([...f.now, ...f.parked].map((x) => x.id));
  return threads
    .filter((t) => !skip.has(t.id) && !isMain(f, t.props.code) && !toneOf(t) && Date.parse(t.props.started || ''))
    .sort((a, b) => Date.parse(a.props.started) - Date.parse(b.props.started))[0] || null;
}
// What the pick list offers: open threads not in Now and not parked; the main goal first, then what waits
// on Mike, then the newest.
export function pickList(f, threads) {
  const skip = new Set([...f.now, ...f.parked].map((x) => x.id));
  const rank = (t) => (isMain(f, t.props.code) ? 0 : 2) + (toneOf(t) === 'need' ? 0 : 1);
  return threads.filter((t) => !skip.has(t.id))
    .sort((a, b) => rank(a) - rank(b) || (Date.parse(b.props.started || '') || 0) - (Date.parse(a.props.started || '') || 0));
}
const FOCUS_CSS = `
.je-focus{display:flex;flex-direction:column;gap:16px;max-width:1040px}
.je-goal{background:#1d2433;color:#fff;border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}
.je-goal-k{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#aeb9d6}
.je-goal-t{font-size:17px;font-weight:600;line-height:1.35}
.je-goal-m{font-size:12.5px;color:#c8d0e4;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.je-goal input{font:inherit;font-size:15px;padding:6px 8px;border-radius:7px;border:0;width:100%}
.je-goal button,.je-slot button,.je-pick button,.je-park button{font:inherit;font-size:12px;border:1px solid #c9cfdb;background:#fff;color:#1d2433;border-radius:7px;padding:4px 9px;cursor:pointer}
.je-goal button{background:#2c3650;color:#fff;border-color:#46527a}
.je-sec{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6b7385;display:flex;gap:8px;align-items:center}
.je-now{display:grid;grid-template-columns:repeat(var(--je-cap,3),minmax(0,1fr));gap:10px}
.je-slot{background:#fff;border:1px solid #dde2ec;border-left:5px solid #b9c0cf;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-height:110px}
.je-slot.main{border-left-color:#3a5bd9}.je-slot.canvas{border-left-color:#c08a2c}
.je-slot.empty{border-style:dashed;border-left-width:1px;color:#8a91a3;font-size:13px;justify-content:center;align-items:center;text-align:center}
.je-slot-top{display:flex;gap:6px;align-items:center;font-size:12px;color:#6b7385}
.je-rank{font:700 15px/1 system-ui,sans-serif;color:#1d2433}
.je-slot-t{font-weight:600;font-size:14px;color:#1d2433;text-decoration:none;line-height:1.3}
.je-slot-t:hover{text-decoration:underline}
.je-slot-w{font-size:12.5px;color:#7a2424;background:#fdf1f1;border-radius:6px;padding:4px 6px}
.je-slot-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto}
.je-slot-acts .je-used{background:#2e9d6a;color:#fff;border-color:#2e9d6a;font-weight:600}
.je-kind{font-size:10.5px;font-weight:700;border-radius:8px;padding:1px 6px;text-transform:uppercase;letter-spacing:.04em}
.je-kind.main{background:#e3e9ff;color:#2a45b0}.je-kind.canvas{background:#f7ecd8;color:#86601b}
.je-full{font-size:12.5px;color:#7a5a1a;background:#fbf3e2;border-radius:8px;padding:6px 10px}
.je-split{display:grid;grid-template-columns:130px 1fr 150px;gap:6px 10px;align-items:center;font-size:12.5px;color:#3d4a66}
.je-bar2{height:12px;border-radius:6px;background:#f0e3c8;position:relative;overflow:hidden}
.je-bar2 i{position:absolute;left:0;top:0;bottom:0;background:#3a5bd9}
.je-bar2 b{position:absolute;top:-2px;bottom:-2px;width:2px;background:#1d2433}
.je-park{background:#fff;border:1px solid #dde2ec;border-radius:10px;padding:10px 12px;display:flex;gap:10px;align-items:center;font-size:13px;flex-wrap:wrap}
.je-park a{font-weight:600;color:#1d2433;text-decoration:none;flex:1;min-width:200px}
.je-picks{display:flex;flex-direction:column;border:1px solid #dde2ec;border-radius:10px;background:#fff}
.je-pick{display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid #eef1f6;font-size:13px}
.je-pick:last-child{border-bottom:0}
.je-pick a{flex:1;min-width:0;color:#1d2433;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.je-pick a:hover{text-decoration:underline}
.je-pick button[disabled]{opacity:.4;cursor:default}
.je-done-list{font-size:12.5px;color:#4b5671;display:flex;flex-direction:column;gap:3px}
.je-done-list button{border:0;background:none;color:#3a5bd9;font:inherit;font-size:12px;cursor:pointer;padding:0 4px}
`;

// ---- Needs you: everything that waits on Mike, oldest first, with where he filed it.
const GROUPS = [
  { tone: 'need', title: 'Waiting on you', why: 'A decision, or a step only you can take (a sign-in, a click, a merge). Oldest first.' },
  { tone: 'review', title: 'Ready for your review', why: 'The thread has done its part and is showing you the result.' },
  { tone: 'ask', title: 'Your asks the team still owes', why: 'Things you asked for that are not done yet. These wait on the team, not on you.' }
];

export const ESTATE = {
  views: {
    type: 'views', kind: 'container',
    about: 'Tabs over the estate folders: shows one child at a time (a row of folders as Board, a columns part as Columns, a needslist as Needs you), with the finder in the same bar. props: at (the id of the child shown). Children: one finder, then the views; a child\'s props.label names its tab.',
    props: { at: '' },
    render(node, ctx) {
      style();
      bind(ctx);
      hidePop();
      const p = node.props || {};
      const kids = (node.children || []).filter((k) => ctx.visible(k));
      const bar = kids.filter((k) => k.type === 'finder');
      const tabs = kids.filter((k) => k.type !== 'finder');
      const at = tabs.find((k) => k.id === p.at) || tabs[0];
      const all = waitsIn(ctx.find ? ctx.find('board') || node : node);
      const needN = all.filter((w) => w.tone === 'need').length;
      const label = (k) => (k.props && k.props.label) || (k.type === 'columns' ? 'Columns' : k.type === 'needslist' ? 'Needs you' : k.type === 'focus' ? 'Focus' : 'Board');
      // A board made before Focus (2026-12-11) gets it, once, as the first tab, opened: an edit like any
      // other, saved and undoable, so every browser and the feed see the same design.
      if (!(node.children || []).some((k) => k.type === 'focus') && ctx.commit && !addingFocus.has(node.id)) {
        addingFocus.add(node.id);
        const at = Math.max(0, (node.children || []).findIndex((k) => k.type !== 'finder'));
        setTimeout(() => ctx.commit([
          { op: 'insert', parent: node.id, index: at, node: { id: 'focus', type: 'focus', props: { label: 'Focus', board: 'board' } } },
          { op: 'update', id: node.id, set: { props: { at: 'focus' } } }
        ], 'add'), 0);
      }
      const strip = el('div', { class: 'je-tabs', role: 'tablist' }, tabs.map((k) => button({ role: 'tab', 'aria-selected': String(k === at) }, () => {
        if (k !== at && ctx.commit) ctx.commit([{ op: 'update', id: node.id, set: { props: { at: k.id } } }], 'view');
      })).map((b, i) => { b.append(label(tabs[i])); if (tabs[i].type === 'needslist' && needN) b.append(el('span', { class: 'je-badge need', text: String(needN) })); return b; }));
      const head = el('div', { class: 'je-bar' }, strip);
      ctx.children({ children: bar }, head);
      const body = el('div', { class: 'je-view' });
      if (at) ctx.children({ children: [at] }, body);
      return el('div', { class: 'je-views' }, head, body);
    }
  },

  finder: {
    type: 'finder', kind: 'block',
    about: 'The find box over a folder board: words, or #tag, hide cards, threads and artifacts that do not match, in every view; and a New folder button. props: board (the id of the row of folders that New folder adds to), placeholder.',
    props: { board: 'board', placeholder: 'Find a project, thread or artifact, or #tag' },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const input = el('input', { type: 'search', placeholder: p.placeholder || this.props.placeholder, 'aria-label': 'Find' });
      input.value = ui.q;
      const apply = () => {
        const page = input.closest('.jb-page') || input.closest('.je-views') || document;
        for (const e of page.querySelectorAll('[data-je-search]')) {
          const n = ctx.find ? ctx.find(e.dataset.node || e.dataset.jeId) : null;
          if (n && !matches(n)) e.setAttribute('data-je-hidden', ''); else e.removeAttribute('data-je-hidden');
        }
      };
      own(input);
      input.addEventListener('keydown', (e) => e.stopPropagation());
      input.addEventListener('input', () => { ui.q = input.value; apply(); });
      const add = button({ text: '+ New folder' }, () => {
        if (ctx.commit) ctx.commit([{ op: 'insert', parent: p.board || 'board', index: 0, node: { id: `f-${Date.now().toString(36)}`, type: 'folder', props: { name: 'New folder' }, children: [] } }], 'add');
      });
      const bar = el('div', { class: 'je-finder' }, input, add, el('span', { class: 'je-hint', text: 'Drag to file. Hold Option (Alt) as you drop to file a shortcut and leave the original where it is. Double-click a name to rename. Hover a dot to see what it waits for.' }));
      if (ui.q) queueMicrotask(apply);
      return bar;
    }
  },

  folder: {
    type: 'folder', kind: 'container', holder: true,
    // Folders go in folders and on the board, never inside a Project card or loose on the page.
    goesIn: ['folder', 'row'],
    // A folded folder opens when something is dropped in it, so the drop is seen to land.
    dropOpens: (n) => ((n.props || {}).shut ? [{ op: 'update', id: n.id, set: { props: { shut: false } } }] : []),
    about: 'A folder Mike makes to group projects, threads and other folders his own way; folders nest. Shows a red count of what inside it waits on Mike and a green count of what is ready for review. props: name, hue (a CSS colour for its top edge), note (one line under the name), shut (true folds it). Put top-level folders side by side in a row.',
    props: { name: 'Folder', hue: '#7c8aa8' },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const kids = node.children || [];
      const parent = ctx.parent ? ctx.parent(node.id) : null;
      const sub = parent && (parent.type === 'folder' || parent.type === 'projectcard');
      const caret = button({ class: 'je-caret', title: p.shut ? 'Open the folder' : 'Fold the folder', text: p.shut ? '▸' : '▾' }, () => {
        if (ctx.commit) ctx.commit([{ op: 'update', id: node.id, set: { props: { shut: !p.shut } } }], 'fold');
      });
      const plus = button({ class: 'je-plus', title: 'New folder inside this one', text: '+' }, () => {
        if (ctx.commit) ctx.commit([{ op: 'insert', parent: node.id, index: 0, node: { id: `f-${Date.now().toString(36)}`, type: 'folder', props: { name: 'New folder' }, children: [] } }, ...(p.shut ? [{ op: 'update', id: node.id, set: { props: { shut: false } } }] : [])], 'add');
      });
      const box = el('div', { class: `je-folder${sub ? ' je-sub' : ''}${p.shut ? ' je-shut' : ''}`, 'data-je-search': '', style: { '--je-hue': p.hue || null } },
        el('div', { class: 'je-folder-head' },
          caret,
          el('span', { class: 'je-folder-name', 'data-edit': 'name', text: p.name || 'Folder' }),
          ...badges(waitsIn(node)),
          el('span', { class: 'je-count', text: String(kids.length) }),
          ctx.alias ? null : plus),
        p.note && !p.shut ? el('div', { class: 'je-count', 'data-edit': 'note', text: p.note }) : null);
      if (!p.shut) {
        const body = el('div', { class: 'je-folder-body' });
        ctx.children(node, body);
        if (!kids.length) body.append(el('div', { class: 'je-empty', text: ctx.alias ? 'Empty' : 'Drag cards or folders here' }));
        box.append(body);
      }
      return box;
    }
  },

  projectcard: {
    type: 'projectcard', kind: 'container', holder: true, accepts: ['threadlink', 'artifactlink'],
    // A card dropped on a card lands beside it, in the folder: a card inside a folded card looked lost
    // (Mike, 2026-12-01: "the dropped item has disappeared from old location and not shown up at new").
    goesIn: ['folder', 'row'],
    dropOpens(n, dragged) {
      const t = resolve(dragged) || dragged || {};
      if (t.type === 'artifactlink') ui.arts.add(n.id);
      if (t.type === 'threadlink' && closedState(t.props)) ui.shut.add(n.id);
      return (n.props || {}).open ? [] : [{ op: 'update', id: n.id, set: { props: { open: true } } }];
    },
    about: 'One claude.ai Project as a card: its code chip, name, a ↗ link to the Project, red and green counts of what waits on Mike, and, when open, its threads (threadlink), artifacts no thread claims (artifactlink) and any folders Mike made inside it; resolved threads fold away. props: code (@EM), name, href, hue, tags, open (true shows the inside), from (the code of the project it was spun off from), desk (true when it has no claude.ai Project), needs (a list of { need, wait, since, href } for what the Project waits on that no listed thread holds).',
    props: { code: '', name: 'Project', href: '', open: false, tags: [] },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const s = sortKids(node);
      const threads = s.open.length + s.unknown.length + s.closed.length;
      const fold = button({ class: 'je-fold', title: `${p.open ? 'Fold' : 'Show'} the inside: ${plural(s.open.length, 'open thread')}, ${s.unknown.length} of unknown state, ${plural(s.closed.length, 'resolved thread')}${s.arts.length ? `, ${plural(s.arts.length, 'artifact')}` : ''}`, text: `${p.open ? '▾' : '▸'} ${threads + s.arts.length}` }, () => {
        if (ctx.commit) ctx.commit([{ op: 'update', id: node.id, set: { props: { open: !p.open } } }], 'fold');
      });
      const tags = tagsOf(p);
      const card = el('div', { class: 'je-card', 'data-je-search': '', style: { '--je-hue': p.hue || null } },
        el('div', { class: 'je-card-head' },
          p.code ? el('span', { class: 'je-code', text: String(p.code).replace(/^@/, '') }) : null,
          el('span', { class: 'je-name', 'data-edit': 'name', title: p.name || '', text: p.name || 'Project' }),
          p.from ? el('span', { class: 'je-from', title: `Spun off from ${p.from}`, text: `from ${String(p.from).replace(/^@/, '')}` }) : null,
          p.desk ? el('span', { class: 'je-from', title: 'No claude.ai Project: it runs from the Mac or the desk, and ↗ opens its home in projects-meta', text: 'desk' }) : null,
          ...badges(waitsIn(node)),
          link(p.href, { class: 'je-open', title: 'Open the Project in claude.ai' }, '↗'),
          (node.children || []).length ? fold : null),
        tags.length ? el('div', { class: 'je-tags' }, tags.map((t) => el('span', { class: 'je-tag', text: `#${t}` }))) : null);
      if (!p.open) return card;
      const list = el('div', { class: 'je-threads' });
      // What the Project waits on that no listed thread holds (an ask in its project chat, a session).
      (Array.isArray(p.needs) ? p.needs : []).forEach((n) => {
        const w = WAITS[n && n.wait];
        if (!w || w.tone === 'ask') return;
        const item = { tone: w.tone, kind: n.wait, since: n.since };
        list.append(hoverCard(el('div', { class: `je-pneed ${w.tone}` },
          el('span', { class: `je-dot ${w.tone === 'need' ? 'blocked' : 'review_ready'}` }),
          link(n.href || p.href, { class: 'je-t' }, n.title ? el('b', { text: `${n.title}: ` }) : null, n.need || w.label),
          el('span', { class: `je-age ${w.tone}`, text: ago(n.since) })), () => [el('div', { class: 'je-pop-title', text: n.title || p.name || 'Project' }), waitLine(item), n.need ? el('div', { class: 'je-pop-need', text: n.need }) : null, link(n.href || p.href, { class: 'je-pop-open' }, 'Open it ↗')]));
      });
      ctx.children({ children: [...s.folders, ...s.open, ...s.other] }, list);
      if (s.arts.length) {
        const showing = ui.arts.has(node.id);
        list.append(button({ class: 'je-more', text: `${showing ? '▾' : '▸'} ${plural(s.arts.length, 'artifact')} not from a listed thread` }, () => toggleUi(ui.arts, node.id, ctx)));
        if (showing) { const arts = el('div', { class: 'je-arts' }); ctx.children({ children: s.arts }, arts); list.append(arts); }
      }
      if (s.unknown.length) {
        const key = `${node.id}:unknown`;
        const showing = ui.shut.has(key);
        list.append(button({ class: 'je-more', title: 'No list has reported these threads in the last day', text: `${showing ? '▾' : '▸'} ${plural(s.unknown.length, 'thread')} of unknown state` }, () => toggleUi(ui.shut, key, ctx)));
        if (showing) ctx.children({ children: s.unknown }, list);
      }
      if (s.closed.length) {
        const showing = ui.shut.has(node.id);
        list.append(button({ class: 'je-more', text: `${showing ? '▾' : '▸'} ${plural(s.closed.length, 'resolved thread')}` }, () => toggleUi(ui.shut, node.id, ctx)));
        if (showing) ctx.children({ children: s.closed }, list);
      }
      card.append(list);
      return card;
    }
  },

  threadlink: {
    type: 'threadlink', kind: 'container', holder: true, accepts: ['artifactlink'],
    goesIn: ['projectcard', 'folder'],
    dropOpens(n) { ui.arts.add(n.id); return []; },
    about: 'One claude.ai thread: a dot for its state (red waits on Mike, green ready for his review, blue working, hollow resolved or done; dashed grey when its state is unknown, orange when unknown and it started in the last 3 days; a live state older than a day reads as unknown), its title as a link, how long it has waited or the day it started, and a count of its artifacts that opens them. Hover (or tap the dot) shows what it waits for. props: title, href, started, state (working | blocked | review_ready | done | resolved | open | unknown), seen (when the list that gave the state was made), wait (decision | hand | review | ask | stale), need (what it waits for, in words), since (when it started waiting), code. Children: the artifactlink parts it made.',
    props: { title: 'Thread', href: '', started: '' },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const tags = tagsOf(p);
      const st = stateOf(p);
      const closed = closedState(p);
      const tone = toneOf(node);
      const arts = (node.children || []).filter((k) => k.type === 'artifactlink');
      const parent = ctx.parent ? ctx.parent(node.id) : null;
      const dotClass = tone === 'need' ? 'blocked' : tone === 'review' ? 'review_ready' : st === 'unknown' ? (recent(p.started) ? 'recent' : 'unknown') : st;
      const dot = tapCard(el('span', { class: `je-dot ${dotClass}` }), () => threadCard(node, ctx));
      const showing = ui.arts.has(node.id);
      const row = hoverCard(el('div', { class: 'je-thread-row' },
        dot,
        link(p.href, { class: 'je-t' }, p.title || 'Thread'),
        tags.length ? el('span', { class: 'je-tag', text: `#${tags[0]}` }) : null,
        arts.length ? button({ class: 'je-artn', title: `${showing ? 'Hide' : 'Show'} the ${plural(arts.length, 'artifact')} this thread made`, text: `${ICONS.other} ${arts.length}` }, () => toggleUi(ui.arts, node.id, ctx)) : null,
        tone && p.since ? el('span', { class: `je-age ${tone}`, text: ago(p.since) }) : el('span', { class: 'je-date', text: when(p.started) })), () => threadCard(node, ctx));
      const box = el('div', { class: `je-thread${closed ? ' je-closed' : ''}${parent && parent.type === 'folder' ? ' je-loose' : ''}`, 'data-je-search': '' }, row);
      if (showing && arts.length) { const list = el('div', { class: 'je-arts' }); ctx.children(node, list); box.append(list); }
      return box;
    }
  },

  artifactlink: {
    type: 'artifactlink', kind: 'block',
    goesIn: ['threadlink', 'projectcard', 'folder'],
    about: 'One thing a thread made: a page, site, video, audio, doc, image or deck, with a link to it and the day it was made. It sits in its threadlink, or in a projectcard when no listed thread claims it. props: title, href, kind (page | site | video | audio | doc | image | deck | other), made (an ISO date), became (the code of a project it grew into).',
    props: { title: 'Artifact', href: '', kind: 'page', made: '' },
    render(node) {
      style();
      const p = node.props || {};
      return el('div', { class: 'je-art', 'data-je-search': '', title: [p.title, p.kind, p.made && `made ${when(p.made)}`].filter(Boolean).join(' · ') },
        el('span', { class: 'je-icon', text: ICONS[p.kind] || ICONS.other }),
        link(p.href, { class: 'je-t' }, p.title || 'Artifact'),
        p.became ? el('span', { class: 'je-became', text: `→ ${p.became}` }) : null,
        el('span', { class: 'je-date', text: when(p.made) }));
    }
  },

  shortcut: {
    type: 'shortcut', kind: 'block',
    goesIn: ['folder', 'row'],
    of: ['projectcard', 'threadlink', 'artifactlink', 'folder', 'shortcut'],
    // What a new shortcut keeps: the original's id, and its name, to say what is gone if it ever goes.
    make: (t) => ({ target: t.id, title: (t.props || {}).name || (t.props || {}).title || '' }),
    about: 'A shortcut (an alias) to a Project card, thread, artifact or folder: the original shown live in a second place, marked ↪ with where the original lives, while the original stays filed where it is. Hold Option (Alt) while dropping to make one. Folding or renaming a shortcut changes only the shortcut; removing it never removes the original; its counts are the original\'s, and Needs you lists each thing once. props: target (the original\'s id), name (its own name, when renamed), title (the original\'s name when it was made, shown if the original goes), open, shut.',
    props: { target: '' },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const t = resolve(node, ctx.find);
      const part = t && ESTATE[t.type];
      const mark = (where) => el('span', { class: 'je-alias-mark', title: where ? `Shortcut. The original is in ${where}.` : 'Shortcut', text: '↪' });
      // The original is gone, or drawing it here would go round a loop (a folder holding a shortcut to itself).
      if (!part || t.type === 'shortcut' || drawing.has(t.id) || contains(t, node.id)) {
        return el('div', { class: 'je-alias je-gone', 'data-alias': '', 'data-je-search': '', title: t ? 'A shortcut to a folder that holds it' : 'The original of this shortcut is gone: delete the shortcut, or leave it as a note' },
          mark(''), el('span', { class: 'je-t', 'data-edit': 'name', text: t ? nameOf(node) : `${p.name || p.title || 'Something'} (the original is gone)` }));
      }
      const where = homeOf(t, ctx);
      // Draw the original's own part, as if it stood here under the shortcut's id: so a fold or a rename on
      // this copy changes the shortcut, and the original stays as Mike left it.
      const copy = { ...t, id: node.id, props: { ...t.props, open: !!p.open, shut: !!p.shut, ...(p.name ? { name: p.name, title: p.name } : {}) } };
      drawing.add(t.id);
      let out;
      try { out = part.render.call(part, copy, { ...ctx, alias: true }); } finally { drawing.delete(t.id); }
      out.classList.add('je-aliased');
      out.setAttribute('data-alias', '');
      out.setAttribute('data-alias-of', t.id);
      const head = out.querySelector('.je-card-head, .je-folder-head, .je-thread-row') || out;
      head.prepend(mark(where));
      // A card or folder says where its original lives on a line of its own, so the name keeps its room.
      if (head !== out && !head.classList.contains('je-thread-row')) head.after(el('div', { class: 'je-alias-home', text: `Shortcut · the original is in ${where.replace(/[“”]/g, '')}` }));
      return out;
    }
  },

  columns: {
    type: 'columns', kind: 'block',
    about: 'Finder\'s column view over a folder board: the first column lists the board\'s folders, and picking one opens its inside in the next column (folders, Projects, threads, artifacts), with a preview of what is picked at the end. Drag a row onto a folder to file it there. props: board (the id of the row of folders to browse), label.',
    props: { board: 'board', label: 'Columns' },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const root = ctx.find ? ctx.find(p.board || 'board') : null;
      const wrap = el('div', { class: 'je-cols-wrap' });
      if (!root) return wrap;
      const cols = el('div', { class: 'je-cols' });
      const path = [];
      let parent = root, picked = null;
      for (let depth = 0; depth < 12; depth++) {
        const kids = colKids(parent).filter((k) => ctx.visible(k));
        const sel = kids.find((k) => k.id === ui.path[depth]) || null;
        const col = el('div', { class: 'je-col' }, el('div', { class: 'je-col-head', text: depth ? nameOf(parent) : 'Folders' }));
        for (const k of kids) {
          // A shortcut's row shows its original, live, with ↪; the row itself is the shortcut, so dragging it
          // moves the shortcut and the original stays home.
          const t = resolve(k) || k;
          const kp = t.props || {};
          const waits = waitsIn(k);
          const tone = t.type === 'threadlink' ? toneOf(t) : null;
          const open = isBox(k) && (t.children || []).length;
          const row = el('div', { class: `je-row${k === sel ? ' on' : ''}${closedState(kp) ? ' je-closed' : ''}${k !== t ? ' je-alias-row' : ''}`, 'data-node': k.id, 'data-je-search': '', title: k !== t ? `Shortcut. The original is in ${homeOf(t, ctx)}.` : null },
            k.type === 'shortcut' ? el('span', { class: 'je-icon je-alias-mark', text: '↪' }) : null,
            t.type === 'threadlink' ? el('span', { class: 'je-icon' }, el('span', { class: `je-dot ${tone === 'need' ? 'blocked' : tone === 'review' ? 'review_ready' : stateOf(kp) !== 'unknown' ? stateOf(kp) : recent(kp.started) ? 'recent' : 'unknown'}`, style: { display: 'inline-block' } })) : el('span', { class: 'je-icon', text: k === t && k.type === 'shortcut' ? '' : iconOf(t) }),
            t.type === 'projectcard' && kp.code ? el('span', { class: 'je-code', style: { '--je-hue': kp.hue || null }, text: String(kp.code).replace(/^@/, '') }) : null,
            el('span', { class: 'je-row-t', 'data-edit': ['folder', 'projectcard', 'shortcut'].includes(k.type) ? 'name' : null, text: nameOf(k) }),
            ...(t.type === 'threadlink' ? [] : badges(waits)),
            tone && kp.since ? el('span', { class: `je-age ${tone}`, text: ago(kp.since) }) : t.type === 'threadlink' || t.type === 'artifactlink' ? el('span', { class: 'je-row-sub', text: when(kp.started || kp.made) }) : el('span', { class: 'je-row-sub', text: String((t.children || []).length || '') }),
            open ? el('span', { class: 'je-chev', text: '›' }) : null);
          // The picked thread shows in the preview, so only the others get a hover card.
          if (t.type === 'threadlink' && k !== sel) hoverCard(row, () => threadCard(t, ctx));
          row.addEventListener('click', () => { ui.path = [...path, k.id]; hidePop(); if (ctx.redraw) ctx.redraw(); });
          col.append(row);
        }
        if (!kids.length) col.append(el('div', { class: 'je-empty', text: 'Empty' }));
        if (parent.type === 'folder' || parent === root) {
          col.append(button({ class: 'je-col-more', text: '+ New folder here' }, () => {
            if (ctx.commit) ctx.commit([{ op: 'insert', parent: parent.id, index: 0, node: { id: `f-${Date.now().toString(36)}`, type: 'folder', props: { name: 'New folder' }, children: [] } }], 'add');
          }));
        }
        cols.append(col);
        if (!sel) break;
        path.push(sel.id);
        picked = resolve(sel) || sel;
        if (!isBox(sel) || !(picked.children || []).length) break;
        parent = picked;
      }
      ui.path = path;
      cols.append(picked ? preview(picked, ctx) : preview(root, ctx));
      if (!picked) cols.lastChild.firstChild.textContent = 'Everything';
      // The way back up, as Finder's path bar.
      const crumbs = el('div', { class: 'je-crumbs' }, button({ text: 'Everything' }, () => { ui.path = []; if (ctx.redraw) ctx.redraw(); }));
      path.forEach((id, i) => { const n = ctx.find(id); if (n) crumbs.append(el('span', { text: '›' }), button({ text: nameOf(n) }, () => { ui.path = path.slice(0, i + 1); if (ctx.redraw) ctx.redraw(); })); });
      wrap.append(crumbs, cols);
      queueMicrotask(() => { cols.scrollLeft = cols.scrollWidth; });
      return wrap;
    }
  },

  focus: {
    type: 'focus', kind: 'block',
    about: 'Mike\'s priority board over the folders: the main goal, a Now lane of at most cap things ranked 1..cap (a new one waits until one is used or parked), this week\'s split between the main goal and the rest of the canvas against the target, one open canvas thread the editor suggests parking, and the open threads to pick from (main goal first). "Done" means used: a Now card leaves when Mike marks it used. props: label, goal (the main goal in words), codes (the project codes that count as the main goal, like ["@SR","@CE"]), split (target percent for the main goal, 70), cap (3), now ([{id, at, title, code}] in rank order, ids of threadlinks on the board), used ([{id, at, title, code}]), parked ([{id, at, title, code}]), board (the id of the row of folders). To put something in Now, add its threadlink id to now; to change the goal, set goal and codes.',
    props: { label: 'Focus', board: 'board' },
    render(node, ctx) {
      style();
      bind(ctx);
      if (!document.getElementById('je-focus-css')) document.head.append(el('style', { id: 'je-focus-css', text: FOCUS_CSS }));
      const p = node.props || {};
      const f = focusOf(p);
      const root = ctx.find ? ctx.find(p.board || 'board') : null;
      const threads = openThreads(root);
      const find = (id) => (ctx.find ? ctx.find(id) : null);
      const snap = (t, at = new Date().toISOString()) => ({ id: t.id, at, title: (t.props || {}).title || 'Thread', code: (t.props || {}).code || '' });
      const save = (set, why = 'focus') => { hidePop(); if (ctx.commit) ctx.commit([{ op: 'update', id: node.id, set: { props: set } }], why); };
      const kind = (code) => el('span', { class: `je-kind ${isMain(f, code) ? 'main' : 'canvas'}`, text: isMain(f, code) ? 'main goal' : 'canvas' });
      const box = el('div', { class: 'je-focus' });

      // The main goal, which every card is judged against. Click Change to edit it in place.
      const goal = el('div', { class: 'je-goal' });
      const drawGoal = (editing) => {
        if (editing) {
          const t = el('input', { value: f.goal, 'aria-label': 'Main goal' });
          const c = el('input', { value: f.codes.join(' '), 'aria-label': 'Project codes that count as the main goal' });
          const s = el('input', { value: String(f.split), type: 'number', min: '10', max: '95', 'aria-label': 'Target percent for the main goal', style: { width: '90px' } });
          for (const i of [t, c, s]) own(i);
          goal.replaceChildren(el('div', { class: 'je-goal-k', text: 'Main goal' }), t,
            el('div', { class: 'je-goal-m' }, el('span', { text: 'Counts as main goal:' }), c, el('span', { text: 'Target %' }), s),
            el('div', { class: 'je-goal-m' }, button({ text: 'Save' }, () => save({ goal: t.value.trim() || FOCUS.goal, codes: c.value.split(/[\s,]+/).filter(Boolean).map(codeKey), split: Math.max(10, Math.min(95, +s.value || FOCUS.split)) })), button({ text: 'Cancel' }, () => drawGoal(false))));
          t.focus();
          return;
        }
        goal.replaceChildren(el('div', { class: 'je-goal-k', text: 'Main goal' }), el('div', { class: 'je-goal-t', text: f.goal }),
          el('div', { class: 'je-goal-m' }, el('span', { text: `Counts as main goal: ${f.codes.join(', ')} · target ${f.split}% main, ${100 - f.split}% canvas` }), button({ text: 'Change' }, () => drawGoal(true))));
      };
      drawGoal(false);
      box.append(goal);

      // Now: at most cap things, ranked.
      const full = f.now.length >= f.cap;
      box.append(el('div', { class: 'je-sec', text: `Now · ${f.now.length} of ${f.cap}` }));
      const lane = el('div', { class: 'je-now', style: { '--je-cap': String(f.cap) } });
      f.now.slice(0, f.cap).forEach((item, i) => {
        const t = find(item.id);
        const tp = (t && t.props) || {};
        const code = tp.code || item.code;
        const tone = t ? toneOf(t) : null;
        const days = Math.floor(daysSince(item.at));
        const rest = f.now.filter((x) => x.id !== item.id);
        const up = i > 0 ? button({ text: '↑', title: 'Rank higher' }, () => { const n = f.now.slice(); [n[i - 1], n[i]] = [n[i], n[i - 1]]; save({ now: n }); }) : null;
        lane.append(el('div', { class: `je-slot ${isMain(f, code) ? 'main' : 'canvas'}`, 'data-je-id': item.id },
          el('div', { class: 'je-slot-top' }, el('span', { class: 'je-rank', text: String(i + 1) }), code ? el('span', { class: 'je-code', text: String(code).replace(/^@/, '') }) : null, kind(code), el('span', { text: days >= 1 ? `in Now ${days}d` : 'new today' })),
          link(tp.href, { class: 'je-slot-t' }, tp.title || item.title || 'Thread'),
          !t ? el('div', { class: 'je-pop-meta', text: 'This thread is no longer on the board.' }) : closedState(tp) ? el('div', { class: 'je-pop-meta', text: 'The thread is resolved. Did you use what it made?' }) : null,
          tone === 'need' ? el('div', { class: 'je-slot-w', text: tp.need || 'Waiting on you' }) : null,
          el('div', { class: 'je-slot-acts' },
            button({ class: 'je-used', text: '✓ I used it', title: 'Done means used: move it out of Now into Used' }, () => save({ now: rest, used: [{ ...snap(t || { id: item.id, props: item }), at: new Date().toISOString() }, ...f.used].slice(0, 200) }, 'used')),
            button({ text: 'Park', title: 'Take it out of Now and off the pick list, for now' }, () => save({ now: rest, parked: [snap(t || { id: item.id, props: item }), ...f.parked].slice(0, 300) }, 'park')),
            up)));
      });
      for (let i = f.now.length; i < f.cap; i++) lane.append(el('div', { class: 'je-slot empty', text: i === f.now.length ? 'Empty. Pick one below with + Now.' : 'Empty' }));
      box.append(lane);
      if (full) box.append(el('div', { class: 'je-full', text: `Now is full. Mark one used, or park one, before anything new goes in.` }));

      // This week's split against the target.
      // Started this week counts every thread that has not ended, whatever its state says.
      const begun = []; (function walk(x) { if (!x || x.type === 'shortcut') return; if (x.type === 'threadlink' && !closedState(x.props)) begun.push(x); for (const k of x.children || []) walk(k); })(root);
      const w = weekSplit(f, begun);
      const bar = (s) => {
        const pct = s.all ? Math.round((100 * s.main) / s.all) : 0;
        return [el('div', { class: 'je-bar2', title: `${s.main} of ${s.all} main goal` }, el('i', { style: { width: `${pct}%` } }), el('b', { style: { left: `${f.split}%` } })),
          el('span', { text: s.all ? `${pct}% main · ${s.main} of ${s.all}` : 'nothing yet' })];
      };
      box.append(el('div', { class: 'je-sec', text: `This week · target ${f.split}% main goal (the line)` }),
        el('div', { class: 'je-split' }, el('span', { text: 'Threads started' }), ...bar(w.started), el('span', { text: 'Things used' }), ...bar(w.used)));

      // The editor's pick: one to park.
      const pk = parkPick(f, threads);
      if (pk) {
        box.append(el('div', { class: 'je-sec', text: 'One to park' }),
          el('div', { class: 'je-park' }, pk.props.code ? el('span', { class: 'je-code', text: String(pk.props.code).replace(/^@/, '') }) : null,
            link(pk.props.href, {}, pk.props.title || 'Thread'),
            el('span', { class: 'je-pop-meta', text: `canvas · open since ${when(pk.props.started)} · waits on nobody` }),
            button({ text: 'Park it' }, () => save({ parked: [snap(pk), ...f.parked].slice(0, 300) }, 'park'))));
      }

      // What to pick from: open threads, main goal first. The find box filters this list too.
      const picks = pickList(f, threads);
      const more = ui.arts.has(`${node.id}:more`);
      const unknownN = (() => { let n = 0; const walk = (x) => { if (!x || x.type === 'shortcut') return; if (x.type === 'threadlink' && !liveState(x.props) && !closedState(x.props)) n++; for (const k of x.children || []) walk(k); }; walk(root); return n; })();
      box.append(el('div', { class: 'je-sec' }, el('span', { text: `Pick from · ${picks.length} open threads` }),
        unknownN ? el('span', { class: 'je-pop-meta', title: 'Threads no list has reported in the last day are not counted as open', text: `${unknownN} more of unknown state` }) : null));
      const plist = el('div', { class: 'je-picks' });
      for (const t of (more || ui.q ? picks : picks.slice(0, 12))) {
        const tp = t.props || {};
        const tone = toneOf(t);
        plist.append(el('div', { class: 'je-pick', 'data-je-search': '', 'data-je-id': t.id },
          el('span', { class: `je-dot ${tone === 'need' ? 'blocked' : tone === 'review' ? 'review_ready' : stateOf(tp)}` }),
          tp.code ? el('span', { class: 'je-code', text: String(tp.code).replace(/^@/, '') }) : null,
          link(tp.href, {}, tp.title || 'Thread'),
          kind(tp.code),
          el('span', { class: 'je-date', text: when(tp.started) }),
          button({ text: '+ Now', title: full ? 'Now is full: mark one used or park one first' : 'Put it in Now', disabled: full }, () => { if (!full) save({ now: [...f.now, snap(t)] }, 'now'); }),
          button({ text: 'Park' }, () => save({ parked: [snap(t), ...f.parked].slice(0, 300) }, 'park'))));
      }
      if (!picks.length) plist.append(el('div', { class: 'je-empty', text: 'No open threads to pick from.' }));
      box.append(plist);
      if (picks.length > 12 && !ui.q) box.append(button({ class: 'je-more', text: more ? 'Show fewer' : `Show all ${picks.length}` }, () => toggleUi(ui.arts, `${node.id}:more`, ctx)));

      // Used and parked, the record: newest first, each can come back.
      const recordList = (title, items, key) => {
        if (!items.length) return null;
        return [el('div', { class: 'je-sec', text: `${title} · ${items.length}` }),
          el('div', { class: 'je-done-list' }, items.slice(0, 8).map((x) => el('div', {},
            el('span', { text: `${when(x.at)} · ${x.code ? `${String(x.code).replace(/^@/, '')} · ` : ''}${x.title}` }),
            button({ text: 'undo' }, () => save({ [key]: items.filter((y) => y !== x) }, key)))))];
      };
      box.append(...[].concat(recordList('Used', f.used, 'used') || [], recordList('Parked', f.parked, 'parked') || []));
      return box;
    }
  },

  needslist: {
    type: 'needslist', kind: 'block',
    about: 'Everything in a folder board that waits on Mike, in three groups (waiting on you, ready for your review, your asks the team still owes), oldest first, each with its project, what it waits for, how long, and the folder it is filed in. props: board (the id of the row of folders), label.',
    props: { board: 'board', label: 'Needs you' },
    render(node, ctx) {
      style();
      bind(ctx);
      const p = node.props || {};
      const root = ctx.find ? ctx.find(p.board || 'board') : null;
      const all = waitsIn(root);
      const box = el('div', { class: 'je-needs' });
      for (const g of GROUPS) {
        const list = all.filter((w) => w.tone === g.tone).sort((a, b) => (Date.parse(a.since) || 9e15) - (Date.parse(b.since) || 9e15));
        if (!list.length) continue;
        box.append(el('div', { class: 'je-needs-group' },
          el('h3', {}, el('span', { text: g.title }), el('span', { class: `je-badge ${g.tone === 'ask' ? 'review' : g.tone}`, style: g.tone === 'ask' ? { background: '#7a5aa8' } : null, text: String(list.length) })),
          el('p', { class: 'je-needs-why', text: g.why }),
          list.map((w) => el('div', { class: 'je-need', 'data-je-search': '', 'data-je-id': w.id.split('#')[0] },
            el('span', { class: `je-age ${w.tone}`, title: w.since ? `since ${when(w.since)}` : '', text: ago(w.since) || '·' }),
            el('div', { class: 'je-need-what' },
              w.code ? el('span', { class: 'je-code', text: String(w.code).replace(/^@/, '') }) : null,
              link(w.href, {}, w.title),
              el('span', { class: 'je-need-where', text: w.path.filter(Boolean).length ? `in ${w.path.filter(Boolean).join(' › ')}` : '' })),
            w.need ? el('div', { class: 'je-need-text', text: w.need }) : null))));
      }
      if (!all.length) box.append(el('div', { class: 'je-empty', text: 'Nothing waits on you. The next refresh will bring anything new.' }));
      return box;
    }
  }
};
