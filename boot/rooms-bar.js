// SOMA Rooms' control bar, edited in Jared (Mike's Now deliverable "Jared instant change running on the
// soma-rooms pilot", 2026-12-15; design: https://claude.ai/artifact/Au5qFtBjQbqVCtvhrskbXx).
//
// The bar is the Rooms layout (boot/vendor/soma-rooms/bar-layout.js, copied from soma-rooms): groups,
// spacers, menus and one level of submenus, placing a closed set of controls. Here it becomes a Jared
// design, so it can be moved and renamed by hand or by a Tell, and every change goes back as a layout,
// checked by the same checkLayout the room uses.
//
// The live link is the room itself. An app admin presses "Edit in Jared" in the room's Change line; the
// room opens Jared on this design and talks to it with postMessage:
//   room → Jared  { type: 'rooms-bar', layout, live }            the bar to edit (draft or the live one)
//   Jared → room  { type: 'jared-rooms-hello' }                  Jared is ready
//   Jared → room  { type: 'jared-rooms-draft', layout }          every change: the room shows it as the draft
//   Jared → room  { type: 'jared-rooms-ask', id, words, current } a Tell, run by the room's own Change box
//   room → Jared  { type: 'rooms-ask-result', id, layout?, summary, model, ms, error? }
//   Jared → room  { type: 'jared-rooms-ship' | 'jared-rooms-discard' | 'jared-rooms-put-back' }
//   room → Jared  { type: 'rooms-said', text, ok }                what happened, in a sentence
// So Jared needs no sign-in and no access to the Rooms service: the room calls its own endpoints with
// the admin's own sign-in, the same recipe (docs/recipes/bar-layout.md) and the same validator.
import { CONTROLS, DEFAULT_LAYOUT, MENU_ICONS, checkLayout } from './vendor/soma-rooms/bar-layout.js';

export const ROOMS_BAR = 'soma-rooms-bar';
export { checkLayout, CONTROLS, DEFAULT_LAYOUT };

// The words each control shows under its button in the room.
export const CAPTION = {
  mic: 'Mic', cam: 'Camera', share: 'Share', hand: 'Hand', view: 'View', works: 'Works', make: 'Make',
  music: 'Music', rec: 'Record', voiceai: 'Voice AI', chat: 'Chat', people: 'People', myai: 'My AI',
  guide: 'Guide', settings: 'Settings', leave: 'Leave',
};

const HINT = 'The room’s control bar. Drag a button into another group or menu, double-click to rename it, delete it to hide it, or tell Jared. Say “ship it” to show everyone, “put back” to undo the last ship.';

function buttonNode(id, text) {
  return { id: `ctl-${id}`, type: 'button', act: id, props: { label: (text && text[id]) || CAPTION[id] || id, title: CONTROLS[id], variant: id === 'leave' ? 'primary' : 'secondary' } };
}

function menuNode(m, text) {
  return {
    id: `menu-${m.id}`, type: 'column', act: 'menu', menuId: m.id, icon: m.icon || 'more',
    props: { gap: 4, pad: 6 },
    children: [
      { id: `menu-${m.id}-label`, type: 'text', act: 'menu-label', props: { text: `▾ ${m.menu}`, style: 'small' } },
      ...m.items.map((x) => (typeof x === 'string' ? buttonNode(x, text) : menuNode(x, text))),
    ],
  };
}

/** A Rooms layout as a Jared design. The layout is checked first, so the design is always drawable. */
export function barToDoc(layout, { live = null } = {}) {
  const { layout: l } = checkLayout(layout || DEFAULT_LAYOUT);
  let g = 0, s = 0;
  const parts = l.desktop.map((p) => {
    if (p.spacer) return { id: `spacer-${++s}`, type: 'text', act: 'spacer', props: { text: '↔', style: 'muted' } };
    if (p.group) return { id: `group-${++g}`, type: 'row', act: 'group', props: { gap: 6 }, children: p.group.map((x) => (typeof x === 'string' ? buttonNode(x, l.text) : menuNode(x, l.text))) };
    return menuNode(p, l.text);
  });
  return {
    app: 'SOMA Rooms: control bar',
    rooms: { live: live ? checkLayout(live).layout : null },
    vars: {},
    steps: [],
    root: {
      id: 'root', type: 'desktop', props: { w: 1440, h: 900, menubar: false, wallpaper: '#120d1c' },
      children: [{
        id: 'room', type: 'window', props: { x: 40, y: 60, w: 1360, h: 520, title: 'SOMA Room', url: 'SOMA Rooms · control bar' },
        children: [{
          id: 'page', type: 'column', props: { gap: 18, pad: 24 },
          children: [
            { id: 'hint', type: 'text', props: { text: HINT, style: 'muted' } },
            { id: 'bar', type: 'row', act: 'bar', props: { gap: 14, pad: 12, align: 'start' }, children: parts },
          ],
        }],
      }],
    },
  };
}

const findBar = (node) => {
  if (!node) return null;
  if (node.act === 'bar' || node.id === 'bar') return node;
  for (const c of node.children || []) { const f = findBar(c); if (f) return f; }
  return null;
};

/**
 * The design back as a Rooms layout: { layout, problems } with layout already checked. Hand edits land
 * wherever the person dropped them, so this is forgiving: a button left loose on the bar becomes its own
 * group (next to loose ones it joins), a new button that is not a Rooms control is reported and left
 * out, and a renamed button becomes a caption.
 */
export function docToBar(doc) {
  const problems = [];
  const bar = findBar(doc && doc.root);
  if (!bar) return { layout: checkLayout(DEFAULT_LAYOUT).layout, problems: ['There is no bar in this design.'] };
  const text = {};
  const control = (n) => {
    const id = n.act && CONTROLS[n.act] ? n.act : null;
    if (!id) { problems.push(`"${(n.props && (n.props.label || n.props.text)) || n.id}" is not a SOMA Rooms control, so the room leaves it out.`); return null; }
    const label = String((n.props && n.props.label) || '').trim();
    if (label && label !== CAPTION[id]) text[id] = label;
    return id;
  };
  const items = (children) => (children || []).flatMap((n) => {
    if (n.act === 'menu-label' || n.act === 'spacer') return [];
    if (n.act === 'menu') { const m = menu(n); return m ? [m] : []; }
    if (n.act === 'group') return items(n.children); // a group dropped into a menu: its buttons
    if (n.type === 'button' || n.act) { const id = control(n); return id ? [id] : []; }
    return [];
  });
  const menu = (n) => {
    const label = (n.children || []).find((c) => c.act === 'menu-label');
    const name = String((label && label.props && label.props.text) || n.menuId || 'More').replace(/^\s*[▾▸>]\s*/, '').trim() || 'More';
    return { menu: name, id: n.menuId || name.toLowerCase(), icon: MENU_ICONS.includes(n.icon) ? n.icon : 'more', items: items(n.children) };
  };
  const desktop = [];
  for (const n of bar.children || []) {
    if (n.act === 'spacer') { desktop.push({ spacer: true }); continue; }
    if (n.act === 'menu') { desktop.push(menu(n)); continue; }
    const got = n.act === 'group' || n.type === 'row' ? items(n.children) : items([n]);
    if (!got.length) continue;
    const last = desktop[desktop.length - 1];
    if (n.act !== 'group' && last && last.group && last.loose) last.group.push(...got);
    else desktop.push(n.act === 'group' || n.type === 'row' ? { group: got } : { group: got, loose: true });
  }
  for (const p of desktop) delete p.loose;
  const checked = checkLayout({ version: 1, desktop, text });
  return { layout: checked.layout, problems: [...problems, ...checked.problems] };
}

/** What a Tell on this design means without a model: ship, put back or drop the draft. Null otherwise. */
export function barCommand(words) {
  const w = String(words || '').trim().toLowerCase().replace(/[.!]+$/, '');
  if (/^(ship( it)?( to everyone)?|show everyone|make it live|go live)$/.test(w)) return 'ship';
  if (/^(put (it )?back|put back the (previous|last|old) bar|undo (the )?(last )?ship)$/.test(w)) return 'put-back';
  if (/^(discard|drop|throw away|forget) (the |my |this )?(draft|changes?)$/.test(w)) return 'discard';
  return null;
}

/**
 * The link to the room that opened Jared. win: this window; send(msg) posts to the room. Returns null
 * when Jared was not opened by a room (the design still works, on its own, without a room to update).
 */
export function roomsLink(win, { onBar, onSaid } = {}) {
  const room = win.opener;
  if (!room) return null;
  const waiting = new Map();
  let lastSent = null;
  let n = 0;
  win.addEventListener('message', (e) => {
    if (e.source !== room || !e.data || typeof e.data.type !== 'string') return;
    const d = e.data;
    if (d.type === 'rooms-bar' && onBar) onBar(d);
    if (d.type === 'rooms-said' && onSaid) onSaid(d);
    if (d.type === 'rooms-ask-result' && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
  });
  const post = (msg) => room.postMessage(msg, '*');
  post({ type: 'jared-rooms-hello' });
  return {
    draft(layout) {
      const s = JSON.stringify(layout);
      if (s === lastSent) return false;
      lastSent = s;
      post({ type: 'jared-rooms-draft', layout });
      return true;
    },
    seen(layout) { lastSent = JSON.stringify(layout); },
    ask(words, current, { timeout = 30000 } = {}) {
      const id = `a${++n}`;
      post({ type: 'jared-rooms-ask', id, words, current });
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); resolve({ error: 'The room did not answer in 30 s.' }); } }, timeout);
      });
    },
    command(kind) { post({ type: `jared-rooms-${kind}` }); },
  };
}
