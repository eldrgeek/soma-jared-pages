// Jared in Jared, live. Mike, 2026-11-27: "It would be cool if we could run Jared in Jared and modify on the fly."
// Mike, 2026-11-28: the whole interface should run in Jared, so changing the app changes the live interface.
//
// Jared's own screen is a doc. Open "Jared's own screen (live)" in the design picker and it is on the stage
// like any design, laid out like Jared: the top bar, the side panel's tabs and Tell box, the main Tell box.
// Point at a part and tell Jared, drag it into another order or group, double-click its words to re-word
// it, delete it to hide it. Every change is applied to the real screen at once, with undo, and kept in this
// browser, so Jared keeps your screen on every load.
//
// Each node carries `act`, the real control it stands for: "#undo" (an element id), "mode:edit",
// "view:canvas", "panel:graph" (the mode, view and side-panel buttons), "submit:tell" (a form's Tell
// button). A group (row) carries "nav:mode" or "nav:view". A text node with act "#say" is a typing box:
// its text is the box's hint. A button with no act is new: the live screen shows it, marked "not wired
// yet", and clicking it opens the Feedback chip so the builder can wire it. Making a screen everyone's
// default is a Feedback note too.
export const SHELL = 'jared-live';

// The parts of Jared's screen that are in the doc: the region's row id, where it lives, and what stays put.
const REGIONS = [
  { id: 'bar', title: "Jared's top bar", el: () => document.querySelector('#top'),
    fixed: (el) => el.tagName === 'B' || el.tagName === 'SELECT' || el.id === 'docname',
    box: { x: 10, y: 10, right: 10, h: 190 } },
  { id: 'side-tabs', title: 'Side panel tabs', el: () => document.querySelector('#side nav.tabs'),
    box: { y: 210, w: 430, h: 150, right: 10 } },
  { id: 'side-tell', title: 'Side panel Tell box', el: () => document.querySelector('#tell-side'),
    box: { y: 370, w: 430, right: 10, bottom: 10 } },
  { id: 'tell', title: 'Tell box', el: () => document.querySelector('#tell'),
    box: { x: 10, h: 190, right: 450, bottom: 10 } },
];
const notFixed = () => false;

function actOf(el) {
  if (el.dataset.modeBtn) return `mode:${el.dataset.modeBtn}`;
  if (el.dataset.viewBtn) return `view:${el.dataset.viewBtn}`;
  if (el.dataset.panelBtn) return `panel:${el.dataset.panelBtn}`;
  if (el.matches('nav.modes') && el.querySelector('[data-mode-btn]')) return 'nav:mode';
  if (el.matches('nav.modes') && el.querySelector('[data-view-btn]')) return 'nav:view';
  if (el.matches('button[type=submit]') && el.form?.id) return `submit:${el.form.id}`;
  return el.id ? `#${el.id}` : null;
}
const isBox = (el) => el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'radio';
const label = (el) => isBox(el) ? el.placeholder : el.textContent.replace(/\s+/g, ' ').trim();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'b';

// One region of the page as a row of nodes.
function regionFromDom(region, used) {
  const host = region.el();
  if (!host) return null;
  const fixed = region.fixed || notFixed;
  const id = (base) => { let i = `${region.id}-${slug(base)}`, n = 2; const b = i; while (used.has(i)) i = `${b}-${n++}`; used.add(i); return i; };
  const part = (el) => isBox(el)
    ? { id: id(actOf(el)), type: 'text', props: { text: label(el), style: 'muted', act: actOf(el), shipped: label(el) } }
    : { id: id(actOf(el) || label(el)), type: 'button', props: { label: label(el), variant: 'secondary', act: actOf(el), title: el.title || '' } };
  const children = [];
  for (const el of host.children) {
    if (fixed(el)) continue;
    const act = actOf(el);
    if (!act) continue;
    if (act.startsWith('nav:')) children.push({ id: id(act), type: 'row', props: { gap: 4, act }, children: [...el.children].filter(actOf).map(part) });
    else children.push(part(el));
  }
  return { id: `${region.id}-window`, type: 'window', props: { ...region.box, title: region.title, url: 'soma-jared.netlify.app/boot/' }, children: [
    { id: region.id, type: 'row', props: { gap: 8, pad: 8 }, children }
  ] };
}

// Jared's screen as it is in the page now, as a doc.
export function shellFromDom() {
  const used = new Set();
  return {
    app: "Jared's own screen (live)", rev: 0, vars: {}, branches: {}, steps: [], states: [],
    notes: ["This is Jared's real screen. Change it here and Jared changes too: point and tell, drag to reorder or regroup, double-click words, Delete to hide. A button with no act is new and needs wiring: send it with Feedback."],
    root: { id: 'root', type: 'desktop', props: { w: 1440, h: 800, fill: true, menubar: false, wallpaper: '#0b1020' },
      children: REGIONS.map(r => regionFromDom(r, used)).filter(Boolean) }
  };
}

const pickBox = ({ x, y, w, h, bottom, right }) => Object.fromEntries(Object.entries({ x, y, w, h, bottom, right }).filter(([, v]) => v != null));

function find(node, pred) {
  if (pred(node)) return node;
  for (const c of node.children || []) { const hit = find(c, pred); if (hit) return hit; }
  return null;
}

// A screen saved before a region existed gets that region from the shipped screen.
export function upgradeShell(doc, pristine) {
  if (!doc?.root) return doc;
  // Mike, 2026-11-28: "We should be using the whole space." A screen saved with the first layout (small
  // windows on a fixed 1440 x 700 screen) moves to the layout that fills the stage. Windows moved by hand
  // after this keep their places.
  if (!doc.root.props?.fill) {
    doc.root.props = { ...(doc.root.props || {}), ...pristine.root.props };
    for (const w of pristine.root.children) {
      const mine = find(doc.root, n => n.id === w.id);
      if (mine) { const { x, y, w: ww, h, bottom, right, ...rest } = mine.props || {}; mine.props = { ...rest, ...pickBox(w.props) }; }
    }
  }
  for (const w of pristine.root.children) {
    const rowId = w.children?.[0]?.id;
    if (rowId && !find(doc.root, n => n.id === rowId)) doc.root.children.push(JSON.parse(JSON.stringify(w)));
  }
  addNewControls(doc, pristine);
  return doc;
}

// Controls Jared gained after the first live screen shipped. A saved screen that never saw one gets it,
// next to where it ships, instead of having it hidden as if you had removed it (Mike, 2026-11-28: "I
// don't see a puppet option"). Once seen, a control you remove stays removed.
const ADDED_LATER = new Set(['mode:puppet']);
function addNewControls(doc, pristine) {
  const acts = [];
  (function walk(n) { if (n.props?.act) acts.push(n.props.act); (n.children || []).forEach(walk); })(pristine.root);
  const props = doc.root.props || (doc.root.props = {});
  const seen = new Set(props.seenActs || acts.filter(a => !ADDED_LATER.has(a)));
  const has = (act) => !!find(doc.root, n => n.props?.act === act);
  (function walk(parent) {
    (parent.children || []).forEach((n, i) => {
      const act = n.props?.act;
      if (act && !seen.has(act) && !has(act)) {
        const myParent = parent.props?.act ? find(doc.root, x => x.props?.act === parent.props.act) : find(doc.root, x => x.id === parent.id);
        if (myParent) {
          const before = (parent.children[i - 1] || {}).props?.act;
          const at = before ? myParent.children.findIndex(c => c.props?.act === before) : -1;
          myParent.children.splice(at + 1, 0, JSON.parse(JSON.stringify(n)));
        }
      }
      walk(n);
    });
  })(pristine.root);
  props.seenActs = acts;
}

function applyRegion(region, row, onUnwired) {
  const host = region.el();
  if (!host) return 0;
  const fixed = region.fixed || notFixed;
  const els = new Map();
  for (const el of host.querySelectorAll('button, nav.modes, input, [id]')) { const a = actOf(el); if (a && !els.has(a)) els.set(a, el); }
  for (const el of host.querySelectorAll('[data-shell-new]')) el.remove();
  const seen = new Set();
  let applied = 0;
  const place = (node, parent) => {
    const p = node.props || {};
    let el = p.act && els.get(p.act);
    if (!el && node.type === 'row') { el = document.createElement('nav'); el.className = 'modes'; el.dataset.shellNew = '1'; }
    if (!el && node.type === 'button') {
      el = document.createElement('button'); el.type = 'button'; el.dataset.shellNew = '1'; el.className = 'shell-unwired';
      el.title = 'Not wired yet: click to ask the builder to wire it';
      el.onclick = () => onUnwired(node);
    }
    if (!el) return;
    seen.add(el);
    // A typing box keeps Jared's own hint (some change with the panel) until the doc re-words it.
    if (isBox(el)) {
      const changed = p.text != null && p.text !== p.shipped;
      if (changed) { el.placeholder = p.text; el.dataset.shellText = '1'; } else delete el.dataset.shellText;
    }
    else if (node.type === 'button' && p.label != null && label(el) !== p.label) el.textContent = p.label;
    if (node.type === 'button' && p.title && el.title !== p.title && !el.dataset.shellNew) el.title = p.title;
    el.hidden = false;
    parent.append(el); applied++;
    if (node.type === 'row') for (const c of node.children || []) place(c, el);
  };
  for (const c of row.children || []) place(c, host);
  // Left out of the doc: hidden, not removed, so a Reset brings it back.
  for (const [, el] of els) if (!seen.has(el) && !fixed(el) && el.parentElement && (el.parentElement === host || el.parentElement.matches('nav.modes'))) el.hidden = true;
  for (const nav of host.querySelectorAll('nav.modes')) nav.hidden = !nav.querySelector('button:not([hidden])');
  return applied;
}

// Apply a shell doc to the real screen. A region the doc does not have is left as it is.
export function applyShell(doc, { onUnwired = () => {} } = {}) {
  let applied = 0;
  if (!doc?.root) return { applied };
  for (const region of REGIONS) {
    const row = find(doc.root, n => n.id === region.id);
    if (row) applied += applyRegion(region, row, onUnwired);
  }
  return { applied };
}
