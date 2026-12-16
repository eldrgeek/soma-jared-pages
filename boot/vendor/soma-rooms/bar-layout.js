// The room's control bar as data (docs/INSTANT-CHANGE.md).
//
// Where each control sits is a layout: plain JSON, not code. The controls themselves stay in
// soma-room.js (renderBar builds each one from the room's state: Mute or Unmute, the unread badge),
// and this file only places them. So a change such as "put Record, Music and Settings in a More
// menu" is an edit to the layout, which the service serves and pushes live (server/src/ui-layout.js),
// with no build and no deploy.
//
// A layout:
//   { "version": 1,
//     "desktop": [ <part>, ... ],
//     "text": { "<control id>": "<short label>" } }      // optional: rename a control's caption
// A part is one of:
//   { "group": [ <item>, ... ] }       a row of buttons
//   { "spacer": true }                 pushes what follows to the far side
//   { "menu": "<label>", "id": "<slug>", "icon": "<icon name>", "items": [ <item>, ... ] }
// An item is a control id ("mic", "chat", ...) or a nested menu (a submenu).
//
// Unknown control ids are dropped (and reported by checkLayout); a control the layout never names
// is not shown, except "leave", which is always on the bar so nobody is ever trapped in a room.

/** Every control renderBar can make. The keys are the ids a layout uses. */
export const CONTROLS = {
  mic: 'Mute or unmute your microphone',
  cam: 'Start or stop your camera',
  share: 'Share your screen',
  hand: 'Raise or lower your hand',
  view: 'Switch between grid and speaker view',
  works: "The room's work panels (one button each)",
  make: 'Make something in this room',
  music: 'Music',
  rec: 'Recording and transcript',
  voiceai: 'Talk to the AIs here by voice',
  chat: 'Chat',
  people: 'People',
  myai: 'Bring my AI',
  guide: 'Guide window (onboarding rooms)',
  settings: 'Room settings (hosts)',
  leave: 'Leave the room',
};

export const MENU_ICONS = ['more', 'gear', 'people', 'chat', 'make', 'ai'];

/** Today's bar, exactly as renderBar drew it before layouts existed. */
export const DEFAULT_LAYOUT = Object.freeze({
  version: 1,
  desktop: [
    { group: ['mic', 'cam', 'share', 'hand'] },
    { spacer: true },
    { group: ['view', 'works', 'make', 'music', 'rec', 'voiceai', 'chat', 'people', 'myai', 'guide', 'settings'] },
    { spacer: true },
    { group: ['leave'] },
  ],
  text: {},
});

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * Check a layout. Returns { ok, layout, problems }: `layout` is a cleaned copy that is always safe to
 * render (unknown ids dropped, "leave" added back if it went missing), and `problems` says in plain
 * words what was dropped or wrong. ok is false only when the input is not a layout at all.
 */
export function checkLayout(input) {
  const problems = [];
  if (!input || typeof input !== 'object' || !Array.isArray(input.desktop)) {
    return { ok: false, layout: DEFAULT_LAYOUT, problems: ['Not a layout: it needs a "desktop" list.'] };
  }
  const seen = new Set();
  const menuIds = new Set();
  const item = (x, depth, where) => {
    if (typeof x === 'string') {
      if (!CONTROLS[x]) { problems.push(`Unknown control "${x}" in ${where}.`); return null; }
      if (seen.has(x)) { problems.push(`"${x}" appears twice; the second is dropped.`); return null; }
      seen.add(x);
      return x;
    }
    if (x && typeof x === 'object' && typeof x.menu === 'string') return menu(x, depth, where);
    problems.push(`Something in ${where} is neither a control id nor a menu.`);
    return null;
  };
  const menu = (m, depth, where) => {
    if (depth > 2) { problems.push(`Menu "${m.menu}" is nested more than two deep and is dropped.`); return null; }
    let id = String(m.id || m.menu).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'menu';
    if (!SLUG.test(id)) id = 'menu';
    while (menuIds.has(id)) id = `${id}-2`;
    menuIds.add(id);
    const icon = MENU_ICONS.includes(m.icon) ? m.icon : 'more';
    const items = (Array.isArray(m.items) ? m.items : []).map((x) => item(x, depth + 1, `menu "${m.menu}"`)).filter(Boolean);
    if (!items.length) { problems.push(`Menu "${m.menu}" is empty and is dropped.`); return null; }
    return { menu: String(m.menu).slice(0, 40), id, icon, items };
  };
  const desktop = [];
  input.desktop.forEach((p, i) => {
    const where = `part ${i + 1}`;
    if (p && p.spacer) { desktop.push({ spacer: true }); return; }
    if (p && Array.isArray(p.group)) {
      const g = p.group.map((x) => item(x, 0, where)).filter(Boolean);
      if (g.length) desktop.push({ group: g });
      return;
    }
    if (p && typeof p.menu === 'string') { const m = menu(p, 0, where); if (m) desktop.push(m); return; }
    problems.push(`${where} is not a group, a spacer or a menu, and is dropped.`);
  });
  if (!seen.has('leave')) {
    problems.push('"leave" was missing, so it was put back at the end: nobody may be trapped in a room.');
    desktop.push({ spacer: true }, { group: ['leave'] });
  }
  const text = {};
  if (input.text && typeof input.text === 'object') {
    for (const [k, v] of Object.entries(input.text)) {
      if (!CONTROLS[k]) { problems.push(`Text for unknown control "${k}" is ignored.`); continue; }
      if (typeof v === 'string' && v.trim()) text[k] = v.trim().slice(0, 24);
    }
  }
  return { ok: true, layout: { version: 1, desktop, text }, problems };
}

/** Which menus hold a control: ['more'] or ['more', 'recording'] for a submenu, [] when on the bar. */
export function menuPath(layout, id) {
  const walk = (items, trail) => {
    for (const x of items) {
      if (x === id) return trail;
      if (x && x.menu) { const r = walk(x.items, [...trail, x.id]); if (r) return r; }
    }
    return null;
  };
  for (const p of layout.desktop) {
    const r = p.group ? walk(p.group, []) : p.menu ? walk([p], []) : null;
    if (r) return r;
  }
  return null;
}

/**
 * Draw the bar from a checked layout.
 *   controls: { id: html } for each control that exists right now ('' or missing = hidden now, such
 *             as Settings for a guest); "works" may hold several buttons.
 *   open:     the ids of the menus that are open, outermost first.
 *   icons:    { more, gear, ... } svg strings for menu buttons.
 * A menu whose items are all hidden right now is not drawn.
 */
export function renderLayout(layout, controls, { open = [], icons = {}, esc = (s) => s } = {}) {
  const has = (x) => (typeof x === 'string' ? !!controls[x] : x && x.menu ? x.items.some(has) : false);
  const one = (x, depth) => {
    if (typeof x === 'string') return controls[x] || '';
    if (!has(x)) return '';
    const isOpen = open[depth] === x.id;
    const btn = depth === 0
      ? `<button class="ctl bar-menu-btn${isOpen ? ' active' : ''}" data-act="bar-menu" data-arg="${esc(x.id)}" data-depth="0" title="${esc(x.menu)}" aria-label="${esc(x.menu)}" aria-haspopup="menu" aria-expanded="${isOpen}"><span class="bub">${icons[x.icon] || icons.more || '⋯'}</span><i>${esc(x.menu)}</i></button>`
      : `<button class="bar-sub-btn${isOpen ? ' active' : ''}" data-act="bar-menu" data-arg="${esc(x.id)}" data-depth="${depth}" aria-haspopup="menu" aria-expanded="${isOpen}">${esc(x.menu)} <span aria-hidden="true">›</span></button>`;
    const list = isOpen ? `<div class="bar-menu" role="menu" data-menu="${esc(x.id)}" data-depth="${depth}">${x.items.map((y) => one(y, depth + 1)).join('')}</div>` : '';
    return `<span class="bar-menu-wrap" data-menu-wrap="${esc(x.id)}">${btn}${list}</span>`;
  };
  return layout.desktop.map((p) => {
    if (p.spacer) return '<span class="grow"></span>';
    if (p.group) { const inner = p.group.map((x) => one(x, 0)).join(''); return inner ? `<div class="grp">${inner}</div>` : ''; }
    if (p.menu) { const inner = one(p, 0); return inner ? `<div class="grp">${inner}</div>` : ''; }
    return '';
  }).join('');
}

export const BAR_LAYOUT_CSS = `
.bar-menu-wrap { position: relative; display: inline-flex; }
.bar-menu { position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); z-index: 30; display: flex; flex-direction: column; align-items: stretch; gap: 2px; min-width: 180px; padding: 6px; background: var(--s1); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.35); }
.bar-menu .bar-menu { bottom: auto; top: 0; left: calc(100% + 6px); transform: none; }
.bar-menu .ctl { flex-direction: row; justify-content: flex-start; gap: 10px; min-width: 0; width: 100%; padding: 4px 8px; border-radius: 8px; }
.bar-menu .ctl:hover, .bar-menu .bar-sub-btn:hover { background: var(--s2, rgba(255,255,255,.06)); }
.bar-menu .ctl .bub { width: 30px; height: 30px; }
.bar-menu .ctl i { font-style: normal; font-size: 13px; color: var(--fg, inherit); }
.bar-menu .ctl .bub em { display: none; }
.bar-sub-btn { display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 8px 10px; background: none; border: none; border-radius: 8px; color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.bar-sub-btn.active { background: var(--s2, rgba(255,255,255,.06)); }
`;
