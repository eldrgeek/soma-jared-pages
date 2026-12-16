// Jared boot: the component library.
//
// Each component is plain data plus one render function that uses only the DOM, so a real app can
// import the same module (Mike, 2026-11-24: code built so Jared can make a mock react properly
// becomes code the final app can use). The contract:
//   { type, kind: 'desktop'|'window'|'container'|'block', holder?, accepts?, goesIn?, dropOpens?, about, props: {defaults}, render(node, ctx) }
// holder: true lets things be dragged into it in Edit mode, as into a column (a folder, a card).
// accepts: a list of types, when a holder takes only those (a thread takes its artifacts, not other threads).
// goesIn: a list of holder types a part may be dropped into (a Project card goes in a folder or on the board,
//   never inside another card or loose on the page); a drop over anything else lands in the nearest one that fits.
// dropOpens(holder, dragged): ops to commit with a drop into this holder, so a folded holder opens and the
//   dropped thing is seen to land.
// A library with a `shortcut` part ({ of: [types], make(original) -> props }) lets Option (Alt) at the drop file a
//   shortcut to the dragged thing there instead of moving it; the original stays where it is.
// render returns an element. Containers put their children into the element with ctx.children(node, el).
// A part may also use ctx.commit(ops) to change the design (a fold, a new folder), ctx.find(id) and
// ctx.parent(id) to read it, and ctx.redraw() to draw again after a change only it keeps (which column is open).
// Behaviour is data, not code: any node may carry
//   when: "store=caution"            shown only while the variables match
//   on:   { click: "store=caution" } sets variables when clicked (Play and Try modes)
// The `about` lines are what the fast model reads to know what it can build.

import { SEESAY } from './library-seesay.js';
import { SOMA } from './library-soma.js';
import { INSTALL } from './library-install.js';
import { VOICE } from './library-voice.js';
import { ESTATE } from './library-estate.js';
import { BASICS } from './library-basics.js';
import { PLAY } from './library-play.js';
import { APPKIT } from './library-appkit.js';

// A copied page's font (yeshid uses Hanken Grotesk): load it from Google Fonts when it is one, so words take
// the same room as on the real page. A family Google does not have just fails to load.
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|segoe ui|roboto|helvetica( neue)?|arial|inherit|initial)$/i;
const fontsAsked = new Set();
export function webFont(family) {
  if (typeof document === 'undefined') return;
  const name = String(family || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  if (!name || GENERIC.test(name) || !/^[\w \-]{2,40}$/.test(name) || fontsAsked.has(name)) return;
  fontsAsked.add(name);
  const q = encodeURIComponent(name).replace(/%20/g, '+');
  for (const href of [`https://fonts.googleapis.com/css2?family=${q}&display=swap`, `https://fonts.googleapis.com/css2?family=${q}:wght@300;400;500;600;700&display=swap`]) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; document.head.append(link);
  }
}
const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    // Unset entries are skipped: assigning null to a longhand (borderStyle) clears what a shorthand (border) set.
    else if (key === 'style' && typeof value === 'object') { for (const [k, v] of Object.entries(value)) if (v != null) node.style[k] = v; }
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) if (kid != null) node.append(kid);
  return node;
};

const frame = (node, extra = {}) => {
  const p = node.props || {};
  const box = { left: `${p.x ?? 40}px`, top: `${p.y ?? 40}px`, width: `${p.w ?? 600}px`, height: `${p.h ?? 400}px` };
  // bottom: the gap to the desktop's bottom edge. With y it stretches the window down to there; without y it sits on it.
  if (p.bottom != null) { box.bottom = `${p.bottom}px`; if (p.y != null) box.height = 'auto'; else box.top = 'auto'; }
  // right: the same for the right edge, so a window can hug or stretch to it on a screen that fills the stage.
  if (p.right != null) { box.right = `${p.right}px`; if (p.x != null) box.width = 'auto'; else box.left = 'auto'; }
  return { ...box, ...extra };
};

export const LIBRARY = {
  desktop: {
    type: 'desktop', kind: 'desktop',
    about: 'The whole screen. props: w, h (the screen size), fill (true: the screen takes the shape of the stage and size, so it uses the whole space; place windows with right and bottom to hug its edges), wallpaper (a CSS colour or gradient), menubar (true shows a Mac menu bar). Its children are windows.',
    props: { w: 1440, h: 900, wallpaper: 'linear-gradient(160deg,#2b3a67,#18213d)', menubar: true },
    render(node, ctx) {
      const p = node.props || {};
      const root = el('div', { class: 'jb-desktop', style: { width: `${p.w || 1440}px`, height: `${p.h || 900}px`, background: p.wallpaper || this.props.wallpaper } });
      if (p.menubar !== false) root.append(el('div', { class: 'jb-menubar' }, el('b', { text: '' }), el('span', { text: p.app || 'Chrome' }), el('span', { text: 'File  Edit  View  History  Window  Help' })));
      ctx.children(node, root);
      return root;
    }
  },

  window: {
    type: 'window', kind: 'window',
    about: 'A Chrome window with a tab and an address bar. props: x, y, w, h, bottom (gap to the bottom of the screen: with y the window stretches down to it, without y it sits on it), title (tab title), url, focused (true raises it), bg, color, font (page look), free (true: no padding, for captured pages). The person can drag it by its top bar and resize it from the corner. Children are its page content.',
    props: { x: 40, y: 60, w: 900, h: 640, title: 'New Tab', url: 'https://' },
    render(node, ctx) {
      const p = node.props || {};
      const win = el('div', { class: `jb-window${p.focused ? ' focused' : ''}`, style: frame(node) });
      // A copied app shows the title and address of the state on screen (a learned page has its own).
      const at = (node.children || []).find((c) => c.type === 'layer' && c.when && c.props && c.props.url && ctx.visible(c));
      const title = (at && at.props.pageTitle) || p.title, url = (at && at.props.url) || p.url;
      win.append(
        el('div', { class: 'jb-titlebar', 'data-drag': node.id },
          el('span', { class: 'jb-lights' }, el('i'), el('i'), el('i')),
          el('span', { class: 'jb-tab', 'data-edit': 'title', text: title || 'New Tab' })),
        el('div', { class: 'jb-urlbar' }, el('span', { class: 'jb-url', 'data-edit': 'url', text: url || '' }), el('span', { class: 'jb-puzzle', title: 'Extensions', text: '🧩' })));
      if (p.font) webFont(p.font);
      const body = el('div', { class: `jb-page${p.free ? ' jb-free' : ''}`, style: { background: p.bg || null, color: p.color || null, fontFamily: p.font || null } });
      ctx.children(node, body);
      win.append(body, el('div', { class: 'jb-resize', 'data-resize': node.id }));
      return win;
    }
  },

  layer: {
    type: 'layer', kind: 'container',
    about: 'A see-through sheet over a whole window page, for pinned (absolutely placed) parts such as shapes from a captured page. Give it when ("view=new-room") to make it a state of the app: a menu, a dialog, or a whole new page. props: scrim (a CSS colour to dim what is under it), h (the page height when it is taller than the window), title (a name for this state).',
    props: {},
    render(node, ctx) {
      const p = node.props || {};
      const style = {};
      if (p.scrim) style.background = p.scrim;
      if (p.h) { style.height = `${p.h}px`; style.bottom = 'auto'; } // a whole page, taller than the window: it scrolls
      const sheet = el('div', { class: 'jb-layer', style });
      ctx.children(node, sheet);
      return sheet;
    }
  },

  shape: {
    type: 'shape', kind: 'block',
    about: 'One pinned part copied from a real page, placed by x, y, w, h inside a layer. props: role (panel | text | button | link | input | check | select | image | icon), text, x, y, w, h, bg, color, border (CSS colour), borderW (CSS border-width, per side), nowrap, ellipsis, radius, size (font px), weight, align, font, placeholder, phColor (placeholder colour), pad (input padding), multi (text area: words from the top), native (a browser-drawn checkbox), checked, src, opacity, dash (dashed | dotted border), italic, turn (a CSS matrix: a mirrored or quarter-turned icon). Give buttons on.click to wire them to a state.',
    props: { role: 'panel', x: 0, y: 0, w: 120, h: 40 },
    render(node) {
      const p = node.props || {};
      const role = p.role || 'panel';
      if (p.font) webFont(p.font); // a part's own font (Seesay's Lexend), not only the page's
      const tag = role === 'button' ? 'button' : 'div';
      const style = {
        left: `${p.x || 0}px`, top: `${p.y || 0}px`, width: `${p.w || 0}px`, height: `${p.h || 0}px`,
        background: p.bg || null, color: p.color || null, borderRadius: p.radius ? `${p.radius}px` : null,
        border: p.border && !p.borderW ? `1px ${p.dash || 'solid'} ${p.border}` : null,
        borderStyle: p.borderW ? (p.dash || 'solid') : null, fontStyle: p.italic ? 'italic' : null, borderWidth: p.borderW || null, borderColor: p.borderW ? p.border : null, fontSize: p.size ? `${p.size}px` : null,
        fontWeight: p.weight || null, lineHeight: p.lh ? `${p.lh}px` : null, letterSpacing: p.ls ? `${p.ls}px` : null, textAlign: p.align || null, fontFamily: p.font || null, boxShadow: p.shadow === true ? '0 8px 30px #0006' : p.shadow || null,
        padding: role === 'input' && p.pad ? p.pad : null,
        opacity: p.opacity != null ? p.opacity : null,
        transform: /^matrix\([-\d., ]+\)$/.test(p.turn || '') ? p.turn : null, // a mirrored or quarter-turned icon
        justifyContent: p.justify === 'start' ? 'flex-start' : p.justify === 'end' ? 'flex-end' : p.justify === 'center' ? 'center' : null
      };
      const oneLine = role === 'text' && (p.h || 0) < (p.size || 14) * 1.9;
      const shape = el(tag, { class: `jb-shape jb-shape-${role}${oneLine ? ' jb-one-line' : ''}${p.underline ? ' jb-underline' : ''}${p.box ? ' jb-box' : ''}${p.nowrap ? ' jb-nowrap' : ''}${p.wrap ? ' jb-wrap' : ''}${p.ellipsis ? ' jb-ellipsis' : ''}${p.native ? ' jb-native' : ''}${p.bare ? ' jb-bare' : ''}${p.multi ? ' jb-multi' : ''}`, style, type: tag === 'button' ? 'button' : null, title: p.title || null });
      if (role === 'icon' && p.svg) { const svg = safeSvg(p.svg); if (svg) shape.append(svg); }
      else if (role === 'image' && p.src) shape.append(el('img', { src: p.src, alt: p.text || '', style: p.fit ? { objectFit: p.fit } : {} }));
      else if (role === 'input') shape.append(p.text ? el('span', { class: 'jb-val', text: p.text }) : el('span', { class: 'jb-ph', text: p.placeholder || '', style: p.phColor ? { color: p.phColor, opacity: 1 } : {} }));
      else if (role === 'check') shape.classList.toggle('on', Boolean(p.checked));
      else if (role === 'select') shape.append(el('span', { text: p.text || '' }), el('span', { class: 'jb-caret', text: '⌄' }));
      else if (p.text) shape.textContent = p.text;
      return shape;
    }
  },

  popup: {
    type: 'popup', kind: 'window',
    about: 'The always-on-top Guide pop-up (Chrome picture-in-picture). It floats above every window. A page cannot move it: only the person can drag it, but the page can read where it is and resize it right after a click. props: x, y, w, h, title, grab (true shows a yellow "drag me" bar). Children are its content.',
    props: { x: 1040, y: 520, w: 380, h: 340, title: 'SOMA Guide', grab: false },
    render(node, ctx) {
      const p = node.props || {};
      const win = el('div', { class: 'jb-window jb-popup', style: frame(node) });
      win.append(el('div', { class: 'jb-titlebar', 'data-drag': node.id }, el('span', { class: 'jb-tab', 'data-edit': 'title', text: p.title || 'SOMA Guide' }), el('span', { class: 'jb-pin', text: 'always on top' })));
      if (p.grab) win.append(el('div', { class: 'jb-grab', 'data-drag': node.id, text: '✥ Drag me by this bar' }));
      const body = el('div', { class: 'jb-page jb-pad' });
      ctx.children(node, body);
      win.append(body, el('div', { class: 'jb-resize', 'data-resize': node.id }));
      return win;
    }
  },

  dialog: {
    type: 'dialog', kind: 'block',
    about: "A Chrome box drawn over a window's page, such as \"Add SOMA Guide?\" or the store's safety box. props: title, text, anchor (center | top, where it sits in its window), w. Children are its buttons. Use when to show it only in some states.",
    props: { title: 'Add "SOMA Guide"?', text: 'It can: Read and change your data on sites you choose', anchor: 'center', w: 420 },
    render(node, ctx) {
      const p = node.props || {};
      const box = el('div', { class: `jb-dialog jb-anchor-${p.anchor || 'center'}`, style: { width: `${p.w || 420}px` } },
        el('div', { class: 'jb-dialog-title', 'data-edit': 'title', text: p.title || '' }),
        p.text ? el('div', { class: 'jb-dialog-text', 'data-edit': 'text', text: p.text }) : null);
      const row = el('div', { class: 'jb-dialog-buttons' });
      ctx.children(node, row);
      box.append(row);
      return el('div', { class: 'jb-scrim' }, box);
    }
  },

  column: {
    type: 'column', kind: 'container',
    about: 'Stacks its children top to bottom. props: gap, align (start | center | end), pad.',
    props: { gap: 10, align: 'start', pad: 0 },
    render(node, ctx) {
      const p = node.props || {};
      const box = el('div', { class: 'jb-col', style: { gap: `${p.gap ?? 10}px`, alignItems: p.align === 'center' ? 'center' : p.align === 'end' ? 'flex-end' : 'stretch', padding: `${p.pad || 0}px` } });
      ctx.children(node, box);
      return box;
    }
  },

  row: {
    type: 'row', kind: 'container',
    about: 'Puts its children side by side. props: gap, align (start | center | end | between), pad.',
    props: { gap: 10, align: 'start', pad: 0 },
    render(node, ctx) {
      const p = node.props || {};
      const justify = { center: 'center', end: 'flex-end', between: 'space-between' }[p.align] || 'flex-start';
      const box = el('div', { class: 'jb-row', style: { gap: `${p.gap ?? 10}px`, justifyContent: justify, padding: `${p.pad || 0}px` } });
      ctx.children(node, box);
      return box;
    }
  },

  text: {
    type: 'text', kind: 'block',
    about: 'Words. props: text, style (h1 | h2 | body | small | muted), w, h (optional size in px).',
    props: { text: 'Text', style: 'body' },
    render(node) {
      const p = node.props || {};
      return el('div', { class: `jb-text jb-${p.style || 'body'}`, text: p.text || '' });
    }
  },

  button: {
    type: 'button', kind: 'block',
    about: 'A button. props: label, title (its name when the label is an icon), variant (primary | secondary | chrome | ghost | seesay | seesay-white | seesay-outline | seesay-icon), big (true), w, h (optional size in px). Give it on.click to make the mock react.',
    props: { label: 'Button', variant: 'primary' },
    render(node) {
      const p = node.props || {};
      const b = el('button', { class: `jb-btn jb-${p.variant || 'primary'}${p.big ? ' jb-big' : ''}`, type: 'button', text: p.label || 'Button' });
      if (p.title) { b.title = p.title; b.setAttribute('aria-label', p.title); } // an icon button ("←") is named by its title ("Back")
      return b;
    }
  },

  image: {
    type: 'image', kind: 'block',
    about: 'A picture: a captured screenshot or an icon. props: src, alt, h (height in px).',
    props: { src: '', alt: '', h: 120 },
    render(node) {
      const p = node.props || {};
      return p.src ? el('img', { class: 'jb-img', src: p.src, alt: p.alt || '', style: { height: `${p.h || 120}px` } })
        : el('div', { class: 'jb-img jb-img-empty', style: { height: `${p.h || 120}px` }, text: p.alt || 'picture' });
    }
  },

  target: {
    type: 'target', kind: 'window',
    about: 'A dashed spot on the screen where the person should drag a window (usually the pop-up). props: x, y, w, h, label. A step can wait until a window reaches it (advance on reach).',
    props: { x: 40, y: 560, w: 380, h: 300, label: 'Move it here' },
    render(node) {
      const p = node.props || {};
      return el('div', { class: 'jb-target', style: frame(node) }, el('span', { text: p.label || 'Move it here' }));
    }
  },

  screenmap: {
    type: 'screenmap', kind: 'block',
    about: 'A small live picture of the whole screen: every window as a box, the pop-up in purple, targets in yellow. Use it inside the pop-up to show where things are. props: h (height in px), highlight (a node id to mark).',
    props: { h: 150, highlight: '' },
    render(node, ctx) {
      const p = node.props || {};
      const screen = ctx.doc.root.props || {};
      const sw = screen.w || 1440, sh = screen.h || 900;
      const height = p.h || 150, scale = height / sh;
      const map = el('div', { class: 'jb-map', style: { height: `${height}px`, width: `${Math.round(sw * scale)}px` } });
      for (const win of ctx.doc.root.children || []) {
        if (!ctx.visible(win)) continue;
        const q = win.props || {};
        const kind = win.type === 'popup' ? 'pop' : win.type === 'target' ? 'tgt' : 'win';
        map.append(el('div', { class: `jb-map-${kind}${p.highlight === win.id ? ' hl' : ''}`, style: { left: `${(q.x || 0) * scale}px`, top: `${(q.y || 0) * scale}px`, width: `${(q.w || 0) * scale}px`, height: `${(q.h || 0) * scale}px` }, title: q.title || win.id }));
      }
      return map;
    }
  },

  note: {
    type: 'note', kind: 'window',
    about: "A sticky note on the screen for something the mock can't show (a \"tell\"). props: x, y, w, text. Shown in Edit mode only.",
    props: { x: 40, y: 40, w: 240, text: 'Note' },
    render(node) {
      const p = node.props || {};
      return el('div', { class: 'jb-note', style: { left: `${p.x ?? 40}px`, top: `${p.y ?? 40}px`, width: `${p.w || 240}px` }, text: p.text || '' });
    }
  },

  // Seesay (Howard Shane's AAC app): its own parts, so a Seesay design is built from them.
  ...SEESAY,

  // SOMA's own parts (the SOMA Auth sign-in), shared by every SOMA app.
  ...SOMA,
  // Adding any browser extension, with a practice run first (extension-install.js).
  ...INSTALL,
  // Voice: a spoken line, a person's voice switch, the listener's voice settings, a narrated walk-through.
  ...VOICE,
  // The estate's parts: folders Mike arranges, Project cards and threads that link back to claude.ai.
  ...ESTATE,
  // Everyday screen parts under the SOMA catalog's names: field, list, table, card, composer, toast, badge, tabs.
  ...BASICS,
  // PlayMaker's script parts (soma-play, copied unchanged): play-view, stage-read, line-run, play-print.
  ...PLAY,
  // PlayMaker's app chrome as DOM parts: usagechip, commandpalette, menubar, dropzone, rename, tooltip.
  ...APPKIT
};

// The catalog the model reads: one line per component.
export function catalog(library = LIBRARY) {
  return Object.values(library).map(c => `- ${c.type} (${c.kind}): ${c.about}`).join('\n');
}

// A captured SVG, cleaned before it is drawn: only drawing elements and plain attributes survive, so
// a copied page cannot run script or load anything through it.
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'title', 'symbol']);
export function safeSvg(markup) {
  try {
    const doc = new DOMParser().parseFromString(String(markup), 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null;
    for (const n of [root, ...root.querySelectorAll('*')]) {
      if (!SVG_TAGS.has(n.nodeName.toLowerCase())) { n.remove(); continue; }
      for (const a of [...n.attributes]) {
        const name = a.name.toLowerCase(), v = a.value;
        if (name.startsWith('on') || name === 'href' || name === 'xlink:href' || /url\(\s*['"]?\s*(?!#)/i.test(v) || /javascript:/i.test(v)) n.removeAttribute(a.name);
      }
    }
    root.setAttribute('width', '100%'); root.setAttribute('height', '100%');
    return document.importNode(root, true);
  } catch { return null; }
}
