// PlayMaker's app chrome, in Jared's library (Mike, 2026-11-30, JF thread "Find components for Jared's
// library": items 4 to 6). PlayMaker draws these in React (eldrgeek/playmaker src/components/); here each is
// a DOM part with the same look and rules, so any SOMA app design can use them, and a real app can import
// this module as it is:
//   usagechip       UsageChip.tsx: month-to-date cost against the cap, amber near it, red at it, a breakdown
//   commandpalette  CommandPalette.tsx + lib/commands.ts: a searchable list of everything the app does
//   menubar         MenuBar.tsx + lib/menuBar.ts: a Google-Docs-shaped menu bar (File, Edit, View ...)
//   dropzone        DocumentDropZone.tsx: a real file input that also takes drops; a refusal names what works
//   rename          InlineRename.tsx: a name with a pencil; Enter or leaving saves, Escape cancels
//   tooltip         Tooltip.tsx: a label on hover and keyboard focus, quicker and larger than title=
// The rules each one keeps are PlayMaker's, quoted where they matter. Behaviour stays data: a part that
// does something sets variables through ctx.act (Play and Try only).
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-30.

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
const stop = (e) => e.stopPropagation();

// ---------- usage chip: the cap math, kept pure so it can be tested ----------

const money = (n) => Number(n || 0).toFixed(2);
// UsageChip.tsx: neutral under 80%, amber near the cap, red at or over it; BYOK shows "own key", no cap.
// "Explain why and what resets it, never a silent failure."
export function usageState({ mtd = 0, cap = 0, mode = 'plan', blocked = false } = {}) {
  const byok = mode === 'byok';
  const frac = cap > 0 ? Math.min(1, mtd / cap) : 1;
  const atCap = !byok && (blocked || frac >= 1);
  const nearCap = !byok && !atCap && frac >= 0.8;
  const tone = atCap ? 'bad' : nearCap ? 'warn' : 'calm';
  const title = byok
    ? 'Your studio runs on its own provider keys: usage is metered for the record, not capped in dollars.'
    : atCap
      ? `Monthly usage cap reached ($${money(mtd)} of $${money(cap)}). Paid generation is paused until the cap resets at the start of next month.`
      : `Month-to-date usage: $${money(mtd)} of your $${money(cap)} plan cap. Click for the breakdown.`;
  return { byok, frac, atCap, nearCap, tone, title };
}
const modeLabel = (m) => (m === 'byok' ? 'Own keys' : m === 'metered' ? 'Pay-as-you-go' : 'Plan allowance');

// ---------- command palette: PlayMaker's scoring (lib/commands.ts scoreCommand), trimmed ----------

const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'and', 'or', 'i', 'me', 'my', 'please', 'want', 'can', 'you', 'it', 'this', 'that', 'for', 'in', 'on', 'with']);
const clean = (s) => String(s || '').toLowerCase().replace(/['’]/g, '');
const tokens = (s) => clean(s).split(/[^a-z0-9]+/).filter(Boolean);
export function scoreCommand(cmd, query) {
  const q = clean(query).trim();
  if (!q) return 0;
  const label = clean(cmd.label), hint = clean(cmd.hint), aliases = (cmd.aliases || []).map(clean);
  let score = 0;
  if (label === q) score += 1000; else if (label.startsWith(q)) score += 600; else if (label.includes(q)) score += 400;
  // The best alias hit, not the sum: summing rewards whoever wrote more synonyms.
  let best = 0;
  for (const a of aliases) best = Math.max(best, a === q ? 900 : a.startsWith(q) ? 500 : a.includes(q) ? 320 : (q.includes(a) && a.length >= 4) ? 300 : 0);
  score += best;
  const qt = tokens(q).filter((t) => !STOP.has(t));
  if (!qt.length) return score;
  const lt = new Set(tokens(label)), at = new Set(aliases.flatMap(tokens)), ht = new Set(tokens(hint));
  let matched = 0;
  for (const t of qt) {
    const s = lt.has(t) ? 60 : at.has(t) ? 45 : ht.has(t) ? 12 : [...lt].some((x) => x.startsWith(t) && t.length >= 3) ? 30 : [...at].some((x) => x.startsWith(t) && t.length >= 3) ? 22 : 0;
    if (s) { matched++; score += s; }
  }
  if (!matched && !score) return 0;
  return score + Math.round((matched / qt.length) * 80);
}
export function searchCommands(commands, query, limit = 40) {
  if (!String(query || '').trim()) return commands.slice(0, limit);
  return commands.map((c, i) => ({ c, s: scoreCommand(c, query) - i * 0.001 })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.c);
}

// ---------- drop zone: the refusal names what is supported (DocumentDropZone.tsx) ----------

export const DOC_FORMATS = ['.docx', '.pdf', '.txt', '.fountain', '.rtf', '.md'];
export const DOC_SENTENCE = 'Word (.docx), PDF (.pdf), plain text (.txt), Fountain (.fountain), rich text (.rtf) and Markdown (.md)';
const NOT_YET = { '.fdx': 'Final Draft files are not supported yet.', '.pages': 'Pages files are not supported yet: export to Word first.', '.doc': 'Old Word (.doc) files are not supported: save as .docx.' };
// "A refusal must name what IS supported. 'Unsupported file type' tells a writer holding a PDF nothing."
export function refusal(name, formats = DOC_FORMATS, sentence = DOC_SENTENCE, app = 'This app') {
  const m = /(\.[a-z0-9]+)$/i.exec(String(name));
  const ext = m ? m[1].toLowerCase() : '';
  if (!ext) return `“${name}” has no file extension, so we can't tell what it is. ${app} can read ${sentence}.`;
  if (formats.includes(ext)) return null;
  return `“${name}”: ${NOT_YET[ext] || `${ext} files can't be read.`} ${app} can read ${sentence}.`;
}

// ---------- the menu bar's default: PlayMaker's nine titles (MENU-PLACEMENT-ARGUMENT 2026-08-24) ----------

const MENUS = [
  { label: 'File', items: [{ label: 'New play', shortcut: '⌘N' }, { label: 'Import a document…' }, '-', { label: 'Print & export', shortcut: '⌘P' }] },
  { label: 'Edit', items: [{ label: 'Undo', shortcut: '⌘Z' }, { label: 'Redo', shortcut: '⌘⇧Z' }, '-', { label: 'Find', shortcut: '⌘F' }] },
  { label: 'View', items: [{ label: 'Script', checked: true }, { label: 'Cast' }, { label: 'Scenes' }] },
  { label: 'Insert', items: [{ label: 'Character' }, { label: 'Direction' }, { label: 'Scene heading' }] },
  { label: 'Format', items: [{ label: 'Bold', shortcut: '⌘B' }, { label: 'Italic', shortcut: '⌘I' }, { label: 'Underline', shortcut: '⌘U' }] },
  { label: 'Play', items: [{ label: 'Acts and scenes' }, { label: 'The method' }] },
  { label: 'Hear', items: [{ label: 'Stage Read this scene' }, { label: 'Run lines' }] },
  { label: 'Tools', items: [{ label: 'Notes' }, { label: 'Voices' }] },
  { label: 'Help', items: [{ label: 'Search the menus', shortcut: '⌘K' }, { label: 'Keyboard shortcuts' }] }
];

const COMMANDS = [
  { label: 'Stage Read this scene', group: 'Hear', hint: 'Hear every character in their own voice', aliases: ['read aloud', 'hear it', 'listen'], shortcut: 'G R' },
  { label: 'Run lines', group: 'Hear', hint: 'Practise your part; the others are read to you', aliases: ['rehearse', 'learn lines'] },
  { label: 'Note to self', group: 'Write', hint: 'Save a thought against this scene', aliases: ['note', 'remember', 'thought'], shortcut: 'G N' },
  { label: 'Open the cast', group: 'Go to', hint: 'Characters and who plays them', aliases: ['characters', 'roles'] },
  { label: 'Print & export', group: 'File', hint: 'PDF in Diana’s format, Fountain, Google Doc', aliases: ['pdf', 'download', 'export'] },
  { label: 'Ask V’Eric', group: 'Coach', hint: 'Talk the scene through with the coach', aliases: ['coach', 'help me'] }
];

export const APPKIT = {
  usagechip: {
    type: 'usagechip', kind: 'block',
    about: "PlayMaker's usage chip: month-to-date cost against the plan cap with a thin bar, amber from 80%, red at the cap (and it says why and when it resets); a click opens the breakdown. props: mtd, cap (dollars), mode (plan | metered | byok: own keys, no cap), blocked (true), plan (a plan name), tts (voice characters), tokens (AI tokens).",
    props: { mtd: 3.2, cap: 10, mode: 'plan', plan: 'writer', tts: 41200, tokens: 182000 },
    render(node, ctx) {
      const p = node.props || {};
      const s = usageState(p);
      const chip = el('button', { class: `jb-usage jb-usage-${s.tone}`, type: 'button', title: s.title, 'aria-label': s.title, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' },
        s.byok ? el('span', { text: 'BYOK · own key' }) : [
          el('span', {}, `$${money(p.mtd)} / $${money(p.cap)}`, s.atCap ? el('b', { text: ' · cap reached' }) : null),
          el('span', { class: 'jb-usage-track' }, el('span', { class: 'jb-usage-bar', style: { width: `${Math.round(s.frac * 100)}%` } }))]);
      const pop = el('div', { class: 'jb-usage-pop', role: 'dialog', 'aria-label': 'Usage this month', hidden: true },
        el('div', { class: 'jb-usage-head' }, el('div', { class: 'jb-usage-small', text: 'Usage this month' }),
          el('div', {}, s.byok ? 'Metered on your own keys' : `$${money(p.mtd)} of $${money(p.cap)}`, !s.byok && p.plan ? el('span', { class: 'jb-usage-plan', text: p.plan }) : null)),
        el('dl', { class: 'jb-usage-dl' },
          el('div', {}, el('dt', { text: 'Voice synthesis' }), el('dd', { text: `${Number(p.tts || 0).toLocaleString('en-US')} chars` })),
          el('div', {}, el('dt', { text: 'AI notes & chat' }), el('dd', { text: `${Number(p.tokens || 0).toLocaleString('en-US')} tokens` })),
          el('div', {}, el('dt', { text: 'Billing mode' }), el('dd', { text: modeLabel(p.mode) }))),
        el('div', { class: 'jb-usage-foot', text: s.atCap ? 'Cap reached: Stage Reads, notes and images are paused until the cap resets at the start of next month.' : 'Every Stage Read line, note and image draws on this. The cap resets monthly.' }));
      const root = el('div', { class: 'jb-usage-wrap' }, chip, pop);
      if (live(ctx)) {
        const toggle = (open) => { pop.hidden = !open; chip.setAttribute('aria-expanded', String(open)); };
        chip.addEventListener('click', (e) => { stop(e); toggle(pop.hidden); });
        root.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
        pop.addEventListener('click', stop);
      }
      return root;
    }
  },

  commandpalette: {
    type: 'commandpalette', kind: 'block',
    about: "PlayMaker's command palette: one key opens a searchable list of everything the app does, grouped, with shortcuts; typing ranks by label, aliases and hint (PlayMaker's own scoring). props: placeholder, key (the shortcut shown, e.g. ⌘K), commands (each { label, group, hint, aliases, shortcut, set }; set is what choosing it sets), close (what Escape sets, e.g. palette=off). Show it with when (\"palette=on\").",
    props: { placeholder: 'What do you want to do?', key: '⌘K', close: 'palette=off', commands: COMMANDS },
    render(node, ctx) {
      const p = node.props || {};
      const commands = p.commands && p.commands.length ? p.commands : COMMANDS;
      const input = el('input', { class: 'jb-pal-input', type: 'text', placeholder: p.placeholder || 'What do you want to do?', 'aria-label': 'Search commands' });
      const list = el('div', { class: 'jb-pal-list', role: 'listbox' });
      let shown = [], at = 0;
      const choose = (c) => { if (c && c.set && live(ctx)) ctx.act(node, c.set); };
      const paint = () => {
        shown = searchCommands(commands, input.value);
        at = Math.min(at, Math.max(0, shown.length - 1));
        list.replaceChildren();
        if (!shown.length) { list.append(el('div', { class: 'jb-pal-none', text: `Nothing matches “${input.value}”.` })); return; }
        let group = null;
        shown.forEach((c, i) => {
          if (!input.value.trim() && c.group !== group) { group = c.group; if (group) list.append(el('div', { class: 'jb-pal-group', text: group })); }
          const row = el('div', { class: `jb-pal-row${i === at ? ' on' : ''}`, role: 'option', 'aria-selected': i === at ? 'true' : 'false' },
            el('div', { class: 'jb-pal-words' }, el('div', { class: 'jb-pal-label', text: c.label }), c.hint ? el('div', { class: 'jb-pal-hint', text: c.hint }) : null),
            c.shortcut ? el('kbd', { class: 'jb-kbd', text: c.shortcut }) : null);
          if (live(ctx)) row.addEventListener('click', (e) => { stop(e); choose(c); });
          list.append(row);
        });
      };
      paint();
      if (live(ctx)) {
        input.addEventListener('input', () => { at = 0; paint(); });
        input.addEventListener('click', stop);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(at + 1, shown.length - 1); paint(); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(at - 1, 0); paint(); }
          else if (e.key === 'Enter') { e.preventDefault(); choose(shown[at]); }
          else if (e.key === 'Escape' && p.close) { e.preventDefault(); ctx.act(node, p.close); }
        });
        requestAnimationFrame(() => { if (input.isConnected) input.focus({ preventScroll: true }); });
      } else { input.readOnly = true; input.tabIndex = -1; }
      return el('div', { class: 'jb-pal', role: 'dialog', 'aria-label': 'Commands' },
        el('div', { class: 'jb-pal-top' }, input, p.key ? el('kbd', { class: 'jb-kbd', text: p.key }) : null), list,
        el('div', { class: 'jb-pal-foot', text: '↑↓ to move · Enter to run · Esc to close' }));
    }
  },

  menubar: {
    type: 'menubar', kind: 'block',
    about: "PlayMaker's menu bar, shaped like Google Docs: menu titles that drop down rows with shortcuts, ticks and separators. Click a title to open; with one open, hovering another switches; Escape or a click elsewhere closes. props: menus (each { label, items: [ { label, shortcut, checked, disabled, set } or \"-\" for a line ] }); empty gives PlayMaker's nine: File, Edit, View, Insert, Format, Play, Hear, Tools, Help.",
    props: { menus: [] },
    render(node, ctx) {
      const p = node.props || {};
      const menus = p.menus && p.menus.length ? p.menus : MENUS;
      const bar = el('div', { class: 'jb-menus', role: 'menubar' });
      let openIx = -1;
      const titles = [], drops = [];
      const show = (ix) => { openIx = ix; titles.forEach((t, i) => { t.classList.toggle('on', i === ix); t.setAttribute('aria-expanded', String(i === ix)); }); drops.forEach((d, i) => { d.hidden = i !== ix; }); };
      menus.forEach((m, ix) => {
        const title = el('button', { class: 'jb-menu-title', type: 'button', role: 'menuitem', 'aria-haspopup': 'true', 'aria-expanded': 'false', text: m.label });
        const drop = el('div', { class: 'jb-menu-drop', role: 'menu', hidden: true });
        for (const it of m.items || []) {
          if (it === '-' || (it && it.kind === 'separator')) { drop.append(el('div', { class: 'jb-menu-sep', role: 'separator' })); continue; }
          const row = el('button', { class: 'jb-menu-row', type: 'button', role: it.checked != null ? 'menuitemcheckbox' : 'menuitem', disabled: it.disabled || null, title: it.hint || null },
            el('span', { class: 'jb-menu-tick', text: it.checked ? '✓' : '' }), el('span', { class: 'jb-menu-label', text: it.label }), it.shortcut ? el('span', { class: 'jb-menu-key', text: it.shortcut }) : null);
          if (live(ctx)) row.addEventListener('click', (e) => { stop(e); show(-1); if (it.set) ctx.act(node, it.set); });
          drop.append(row);
        }
        if (live(ctx)) {
          title.addEventListener('click', (e) => { stop(e); show(openIx === ix ? -1 : ix); });
          title.addEventListener('mouseenter', () => { if (openIx !== -1 && openIx !== ix) show(ix); });
        }
        titles.push(title); drops.push(drop);
        bar.append(el('div', { class: 'jb-menu' }, title, drop));
      });
      if (live(ctx)) {
        bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(-1); });
        // A click anywhere else closes the open menu, as Docs does.
        const away = (e) => { if (!bar.isConnected) return document.removeEventListener('mousedown', away, true); if (!bar.contains(e.target)) show(-1); };
        document.addEventListener('mousedown', away, true);
      }
      return bar;
    }
  },

  dropzone: {
    type: 'dropzone', kind: 'block',
    about: "PlayMaker's document drop zone: a dashed box that is a real file input (Tab reaches it, Enter opens the picker) and also takes a dropped file. A refused file is named with what is supported. props: label, hint (default names every format), formats (e.g. [\".docx\", \".pdf\"]), sentence (the formats in words), app (who reads them, e.g. PlayMaker), set (what an accepted file sets, e.g. view=importing).",
    props: { label: 'Bring your play', app: 'PlayMaker', set: '' },
    render(node, ctx) {
      const p = node.props || {};
      const formats = p.formats && p.formats.length ? p.formats.map((f) => f.toLowerCase()) : DOC_FORMATS;
      const sentence = p.sentence || (p.formats && p.formats.length ? formats.join(', ') : DOC_SENTENCE);
      const id = `jb-dz-${node.id}`;
      const input = el('input', { id, class: 'jb-dz-input', type: 'file', accept: formats.join(','), multiple: true, disabled: live(ctx) ? null : true });
      const said = el('div', { class: 'jb-dz-said', role: 'status' });
      const box = el('label', { for: id, class: 'jb-dz' },
        el('div', { class: 'jb-dz-icon', text: '⇪' }),
        el('div', { class: 'jb-dz-label', text: p.label || 'Bring your play' }),
        el('div', { class: 'jb-dz-hint', text: p.hint || `Drop it here or choose a file. ${p.app || 'This app'} reads ${sentence}.` }));
      const take = (files) => {
        if (!files.length) return;
        const refused = [], ok = [];
        for (const f of files) { const why = refusal(f.name, formats, sentence, p.app || 'This app'); why ? refused.push(why) : ok.push(f.name); }
        said.replaceChildren(...ok.map((n) => el('div', { class: 'jb-dz-ok', text: `Got “${n}”.` })), ...refused.map((r) => el('div', { class: 'jb-dz-no', text: r })));
        if (ok.length && p.set) ctx.act(node, p.set);
      };
      if (live(ctx)) {
        input.addEventListener('change', () => { take([...(input.files || [])]); input.value = ''; });
        box.addEventListener('click', stop);
        let depth = 0;
        const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
        box.addEventListener('dragenter', (e) => { if (!files(e)) return; e.preventDefault(); depth++; box.classList.add('on'); });
        box.addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; });
        box.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) box.classList.remove('on'); });
        box.addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); depth = 0; box.classList.remove('on'); take([...e.dataTransfer.files]); });
      }
      return el('div', { class: 'jb-dz-wrap' }, input, box, said);
    }
  },

  rename: {
    type: 'rename', kind: 'block',
    about: "PlayMaker's inline rename: a name with a pencil; click either to edit it in place. Enter or clicking away saves, Escape cancels, an empty name keeps the old one. props: value (the name), style (h1 | h2 | body), label (for screen readers, e.g. Rename play).",
    props: { value: 'Untitled play', style: 'h2', label: 'Rename' },
    render(node, ctx) {
      const p = node.props || {};
      let value = p.value || 'Untitled';
      const text = el('span', { class: 'jb-rename-text', text: value });
      const pencil = el('button', { class: 'jb-rename-pencil', type: 'button', 'aria-label': p.label || 'Rename', title: p.label || 'Rename', text: '✎' });
      const root = el('div', { class: `jb-rename jb-${p.style || 'h2'}` }, text, pencil);
      if (!live(ctx)) return root;
      const start = (e) => {
        stop(e); e.preventDefault();
        const input = el('input', { class: 'jb-rename-input', 'aria-label': p.label || 'Rename' });
        input.value = value;
        let done = false;
        const finish = (save) => {
          if (done) return; done = true;
          const next = input.value.trim();
          if (save && next) value = next;
          text.textContent = value;
          root.replaceChildren(text, pencil);
        };
        input.addEventListener('click', stop);
        input.addEventListener('blur', () => finish(true));
        input.addEventListener('keydown', (k) => { if (k.key === 'Enter') { k.preventDefault(); finish(true); } else if (k.key === 'Escape') { k.preventDefault(); finish(false); } });
        root.replaceChildren(input);
        input.focus(); input.select();
      };
      text.addEventListener('click', start);
      pencil.addEventListener('click', start);
      return root;
    }
  },

  tooltip: {
    type: 'tooltip', kind: 'container',
    about: "PlayMaker's tooltip: wraps one part and shows its label on hover and on keyboard focus after 120 ms, larger than the browser's title=, above the part (or below). Escape hides it. It adds to a visible label, never replaces one. props: label, placement (top | bottom). Its child is the part it labels.",
    props: { label: 'What this does', placement: 'top' },
    render(node, ctx) {
      const p = node.props || {};
      const tipId = `jb-tip-${node.id}`;
      const tip = el('span', { class: `jb-tip jb-tip-${p.placement === 'bottom' ? 'bottom' : 'top'}`, role: 'tooltip', id: tipId, text: p.label || '' });
      const wrap = el('span', { class: 'jb-tip-wrap' });
      ctx.children(node, wrap);
      const target = wrap.firstElementChild;
      if (target) target.setAttribute('aria-describedby', tipId);
      wrap.append(tip);
      let timer = null;
      const open = () => { clearTimeout(timer); timer = setTimeout(() => tip.classList.add('on'), 120); };
      const shut = () => { clearTimeout(timer); timer = setTimeout(() => tip.classList.remove('on'), 60); };
      wrap.addEventListener('mouseenter', open);
      wrap.addEventListener('mouseleave', shut);
      wrap.addEventListener('focusin', open);
      wrap.addEventListener('focusout', shut);
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') tip.classList.remove('on'); });
      return wrap;
    }
  }
};
