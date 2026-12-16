// The everyday parts every app screen needs, in Jared's library (Mike, 2026-11-30, JF thread "Find
// components for Jared's library": items 1 to 6 chosen). Before these Jared had no input box and no list,
// so it could not mock most app screens.
//
// The names are the SOMA component catalog's words (soma-platform packages/soma-catalog/components/*.json):
// field, list, table, card, composer, toast, badge, tabs. A Jared design that uses them speaks the same
// words the Puppet runtime builds from, so the step from a mock to a built app is a translation, not a
// redesign. The looks are Jared's own; behaviour stays data (when, on.click, and the props below that
// name a variable to set).
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-30.

import { attachMic } from './library-play.js';

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) if (kid != null) node.append(kid);
  return node;
};

const live = (ctx) => ctx.mode === 'play' || ctx.mode === 'try';
// Items may be plain words or { label, value } / { title, text, set } objects.
export const itemLabel = (item) => (typeof item === 'string' ? item : item?.label ?? item?.title ?? '');
export const itemValue = (item) => (typeof item === 'string' ? item.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : item?.value ?? itemLabel(item).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
const TONES = new Set(['info', 'ok', 'warn', 'bad']);
const tone = (t) => (TONES.has(t) ? t : 'info');

export const BASICS = {
  field: {
    type: 'field', kind: 'block',
    about: 'A labelled input box. props: label, kind (text | multiline | select | date), placeholder, value, items (the choices of a select), required (true marks it), mic (true adds the SOMA voice-typing mic, multiline or text). Typing works in Play and Try.',
    props: { label: 'Name', kind: 'text', placeholder: '' },
    render(node, ctx) {
      const p = node.props || {};
      const kind = p.kind || 'text';
      let input;
      if (kind === 'multiline') input = el('textarea', { class: 'jb-input', rows: p.rows || 3, placeholder: p.placeholder || null });
      else if (kind === 'select') {
        input = el('select', { class: 'jb-input' }, ...(p.items || []).map((it) => el('option', { value: itemValue(it), text: itemLabel(it) })));
      } else input = el('input', { class: 'jb-input', type: kind === 'date' ? 'date' : 'text', placeholder: p.placeholder || null });
      if (p.value != null) input.value = p.value;
      if (!live(ctx)) { input.tabIndex = -1; input.readOnly = true; if (kind === 'select') input.disabled = true; }
      const label = p.label ? el('span', { class: 'jb-field-label', text: p.label }, p.required ? el('b', { class: 'jb-req', text: ' *' }) : null) : null;
      const box = el('div', { class: 'jb-field-box' }, input);
      if (p.mic && kind !== 'select' && kind !== 'date') attachMic(input, box, live(ctx));
      return el('label', { class: 'jb-field' }, label, box);
    }
  },

  list: {
    type: 'list', kind: 'block',
    about: 'Rows of things, one per line. props: items (each a word, or { title, text, badge, set }; set is what a tap on that row sets, like "view=detail,pick=2"), empty (the words shown when there are none), divided (true draws lines between rows).',
    props: { items: ['First', 'Second', 'Third'], empty: 'Nothing here yet', divided: true },
    render(node, ctx) {
      const p = node.props || {};
      const items = p.items || [];
      if (!items.length) return el('div', { class: 'jb-list jb-list-empty', text: p.empty || 'Nothing here yet' });
      const box = el('div', { class: `jb-list${p.divided === false ? '' : ' jb-divided'}` });
      for (const item of items) {
        const obj = typeof item === 'string' ? { title: item } : item || {};
        const row = el('div', { class: `jb-list-row${obj.set ? ' jb-list-live' : ''}` },
          el('div', { class: 'jb-list-words' }, el('div', { class: 'jb-list-title', text: obj.title || '' }), obj.text ? el('div', { class: 'jb-list-text', text: obj.text }) : null),
          obj.badge != null ? el('span', { class: 'jb-badge jb-tone-info', text: String(obj.badge) }) : null,
          obj.set ? el('span', { class: 'jb-list-go', text: '›' }) : null);
        if (obj.set && live(ctx)) row.addEventListener('click', (e) => { e.stopPropagation(); ctx.act(node, obj.set); });
        box.append(row);
      }
      return box;
    }
  },

  table: {
    type: 'table', kind: 'block',
    about: 'A table. props: columns (the headings), rows (each a list of cells in column order), empty (shown when there are no rows).',
    props: { columns: ['Name', 'Status'], rows: [['Ada', 'Active'], ['Grace', 'Invited']], empty: 'No rows yet' },
    render(node) {
      const p = node.props || {};
      const cols = p.columns || [];
      const rows = p.rows || [];
      const table = el('table', { class: 'jb-table' },
        el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', { text: String(c) })))),
        el('tbody', {}, ...(rows.length ? rows.map((r) => el('tr', {}, ...cols.map((_, i) => el('td', { text: r[i] == null ? '' : String(r[i]) }))))
          : [el('tr', {}, el('td', { class: 'jb-table-empty', colspan: Math.max(1, cols.length), text: p.empty || 'No rows yet' }))])));
      return el('div', { class: 'jb-table-wrap' }, table);
    }
  },

  card: {
    type: 'card', kind: 'container',
    about: 'A titled white card holding other parts. props: title, text (a line under the title), pad. Give it on.click to make the whole card pressable.',
    props: { title: 'Card', text: '' },
    render(node, ctx) {
      const p = node.props || {};
      const body = el('div', { class: 'jb-card-body' });
      ctx.children(node, body);
      return el('div', { class: 'jb-card', style: p.pad != null ? { padding: `${p.pad}px` } : null },
        p.title ? el('div', { class: 'jb-card-title', text: p.title }) : null,
        p.text ? el('div', { class: 'jb-card-text', text: p.text }) : null,
        body.childElementCount ? body : null);
    }
  },

  composer: {
    type: 'composer', kind: 'block',
    about: 'A message box with the SOMA voice-typing mic and Send, like a chat or Tell box. props: placeholder, send (what Send sets in Play, like "sent=yes"), mic (false hides the mic), label (Send button words). Typing and the mic work in Play and Try.',
    props: { placeholder: 'Type or talk…', send: 'sent=yes', mic: true, label: 'Send' },
    render(node, ctx) {
      const p = node.props || {};
      const box = el('textarea', { class: 'jb-input jb-composer-box', rows: 2, placeholder: p.placeholder || 'Type or talk…' });
      const actions = el('div', { class: 'jb-composer-actions' });
      const send = el('button', { class: 'jb-btn jb-primary', type: 'button', text: p.label || 'Send' });
      if (!live(ctx)) { box.readOnly = true; box.tabIndex = -1; }
      else {
        const go = () => { if (!box.value.trim()) return; box.value = ''; if (p.send) ctx.act(node, p.send); };
        send.addEventListener('click', (e) => { e.stopPropagation(); go(); });
        box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
      }
      const wrap = el('div', { class: 'jb-composer' }, box, actions);
      if (p.mic !== false) attachMic(box, actions, live(ctx));
      actions.append(send);
      return wrap;
    }
  },

  toast: {
    type: 'toast', kind: 'block',
    about: 'A status line, such as "Saved" or "Could not send". props: text, tone (info | ok | warn | bad). Give it when to show it only after something happens.',
    props: { text: 'Saved', tone: 'ok' },
    render(node) {
      const p = node.props || {};
      return el('div', { class: `jb-toast jb-tone-${tone(p.tone)}`, role: 'status', text: p.text || '' });
    }
  },

  badge: {
    type: 'badge', kind: 'block',
    about: 'A small count or status chip, like "3" or "Draft". props: text, tone (info | ok | warn | bad).',
    props: { text: 'New', tone: 'info' },
    render(node) {
      const p = node.props || {};
      return el('span', { class: `jb-badge jb-tone-${tone(p.tone)}`, text: p.text == null ? '' : String(p.text) });
    }
  },

  tabs: {
    type: 'tabs', kind: 'block',
    about: 'A row of tabs that switches a variable. props: var (the variable, default "tab"), items (each a word, or { label, value }). In Play a tab sets var=value; give the parts each tab shows when ("tab=notes"). The first tab is on when the variable is unset.',
    props: { var: 'tab', items: ['Overview', 'Notes', 'Settings'] },
    render(node, ctx) {
      const p = node.props || {};
      const name = p.var || 'tab';
      const items = p.items || [];
      const current = ctx.vars?.[name] ?? (items.length ? itemValue(items[0]) : '');
      const bar = el('div', { class: 'jb-tabs', role: 'tablist' });
      for (const it of items) {
        const value = itemValue(it);
        const b = el('button', { class: `jb-tabs-tab${value === String(current) ? ' on' : ''}`, type: 'button', role: 'tab', 'aria-selected': value === String(current) ? 'true' : 'false', text: itemLabel(it) });
        if (live(ctx)) b.addEventListener('click', (e) => { e.stopPropagation(); ctx.act(node, `${name}=${value}`); });
        bar.append(b);
      }
      return bar;
    }
  }
};
