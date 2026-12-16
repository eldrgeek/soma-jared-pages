// Jared boot: a doc from one capture (boot/capture.js), for "Copy this page to Jared".
// The click-through version, which also finds menus and dialogs, is tools/abstract-app.mjs; the live
// version is the puppet below: the copy drives the real page and learns each new state as you click.

// The diff key of a part: same formula as keyOf in capture.js.
export function keyOf(p) {
  const t = String(p.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return `${p.role}|${t}|${Math.round(p.x / 8)}|${Math.round(p.y / 8)}|${Math.round(p.w / 8)}|${Math.round(p.h / 8)}`;
}

export function docFromCapture(cap, { title } = {}) {
  const W = Math.max(800, Math.min(1920, cap.w || 1440)); // the page as wide as it was copied
  const pageH = Math.max(600, cap.h || 832);
  const H = Math.min(1200, pageH + 68); // the whole screen the page drew, browser bars included
  return {
    app: title || `Captured: ${cap.title || cap.url}`,
    rev: 0,
    source: { url: cap.url, at: new Date().toISOString() },
    vars: { view: 'home' },
    escape: 'view=home',
    branches: {},
    states: [{ id: 'home', title: 'Home', vars: { view: 'home' } }],
    notes: [`Copied from ${cap.url}: ${cap.nodes.length} parts, the whole page. In Try, a click here clicks the real page too, and each new screen it shows is learned as a state.`],
    steps: [],
    root: {
      id: 'root', type: 'desktop', props: { w: W, h: H, menubar: false, wallpaper: '#000' },
      children: [{ id: 'page', type: 'window', props: { x: 0, y: 0, w: W, h: H, title: cap.title || 'Page', url: cap.url, bg: cap.bg, color: cap.color, font: cap.font, free: true }, children: [{ id: 'layer-home', type: 'layer', when: 'view=home', props: { h: pageH, url: cap.url, pageTitle: cap.title || '' }, children: cap.nodes }] }]
    }
  };
}

const keysOf = (layer) => new Set((layer.children || []).filter(n => n.type === 'shape').map(n => keyOf(n.props || {})));
function likeness(a, b) {
  if (!a.size && !b.size) return 1;
  let both = 0;
  for (const k of a) if (b.has(k)) both++;
  return both / (a.size + b.size - both);
}

// The state layers of a captured doc: { id (the view), layer }.
export function captureStates(doc) {
  const page = (doc.root.children || []).find(n => n.id === 'page');
  if (!page) return [];
  return (page.children || []).filter(n => n.type === 'layer' && /^view=/.test(n.when || '')).map(layer => ({ id: layer.when.slice(5), layer }));
}

// The real page answered a click on `clicked` with a new copy. Returns the view to show and the ops that
// teach the doc: a new state layer if the page looks new, and on.click on the part that was clicked.
export function learnFromPuppet(doc, clicked, cap) {
  const states = captureStates(doc);
  const now = new Set(cap.nodes.map(n => keyOf(n.props || {})));
  let best = null;
  for (const s of states) { const l = likeness(keysOf(s.layer), now); if (!best || l > best.l) best = { ...s, l }; }
  const ops = [];
  let view;
  if (best && best.l >= 0.9) view = best.id;
  else {
    let n = states.length + 1;
    while (states.some(s => s.id === `s${n}`)) n++;
    view = `s${n}`;
    const page = (doc.root.children || []).find(x => x.id === 'page');
    ops.push({ op: 'insert', parent: page.id, index: -1, node: { id: `layer-${view}`, type: 'layer', when: `view=${view}`, props: { h: Math.max(600, cap.h || 832), url: cap.url, pageTitle: cap.title || '' }, children: cap.nodes } });
    const label = clicked && clicked.props && (clicked.props.text || clicked.props.title);
    const seen = (doc.branches && doc.branches.view) || states.map(s => s.id);
    ops.push({ op: 'set_doc', set: { branches: { ...(doc.branches || {}), view: [...new Set([...seen, view])] } } });
    if (label) ops.push({ op: 'update', id: `layer-${view}`, set: { props: { h: Math.max(600, cap.h || 832), url: cap.url, pageTitle: cap.title || '', title: `After "${String(label).slice(0, 30)}"` } } });
  }
  if (clicked) {
    const cur = clicked.on && clicked.on.click;
    if (cur !== `view=${view}`) ops.push({ op: 'update', id: clicked.id, set: { on: { click: `view=${view}` } } });
  }
  return { view, ops, isNew: !(best && best.l >= 0.9) };
}

// What a part looks like, for spotting what a hover changed: the props a page's :hover rules change.
export const LOOK = ['bg', 'color', 'border', 'borderW', 'shadow', 'opacity', 'underline', 'radius', 'weight', 'dash'];

// Puppet's mirrored cursor rested on a part of the real page (Mike, 2026-12-03: "as we use the app, we
// find out more and more about it"), and the page was copied again while the cursor was there. `layer` is
// the state layer on screen, `hovered` the copied part under the cursor, `spot` the cursor's page position.
// Two things can be learned:
// - a look: parts under the cursor that changed colour, border, shadow… keep it as props.hover, which
//   Jared shows when the pointer is over that part;
// - a reveal: new parts appeared (a hover menu, a tooltip). That screen becomes a state (or an existing
//   one, if it looks like one), wired with on.hover on the part, and the layer keeps props.area, the place
//   the pointer can be without the reveal closing (the part plus what appeared).
// Returns { ops, kind: 'look' | 'reveal' | null, view, parts }.
export function learnFromHover(doc, layer, hovered, cap, spot) {
  const none = { ops: [], kind: null, view: null, parts: 0 };
  if (!layer || !cap || !Array.isArray(cap.nodes)) return none;
  const shapes = (layer.children || []).filter(n => n.type === 'shape');
  const had = new Map(shapes.map(n => [keyOf(n.props || {}), n]));
  const now = new Map(cap.nodes.map(n => [keyOf(n.props || {}), n]));
  const added = [...now.keys()].filter(k => !had.has(k)).map(k => now.get(k));
  const inside = (p) => spot && spot.x >= p.x - 1 && spot.x <= p.x + p.w + 1 && spot.y >= p.y - 1 && spot.y <= p.y + p.h + 1;
  // A reveal: at least two new parts, most of them not under the cursor (a menu opens beside its button).
  if (hovered && added.length >= 2 && added.filter(n => !inside(n.props)).length >= 2) {
    if (hovered.on && hovered.on.hover) return none;
    const states = captureStates(doc);
    const nowKeys = new Set(now.keys());
    let best = null;
    for (const s of states) { if (s.layer === layer) continue; const l = likeness(keysOf(s.layer), nowKeys); if (!best || l > best.l) best = { ...s, l }; }
    const ops = [];
    let view;
    const box = (list) => { const xs = list.map(n => n.props); const x = Math.min(...xs.map(p => p.x)), y = Math.min(...xs.map(p => p.y)); return { x, y, w: Math.max(...xs.map(p => p.x + p.w)) - x, h: Math.max(...xs.map(p => p.y + p.h)) - y }; };
    const area = [box([hovered]), box(added)];
    if (best && best.l >= 0.9) view = best.id;
    else {
      let n = states.length + 1;
      while (states.some(s => s.id === `s${n}`)) n++;
      view = `s${n}`;
      const page = (doc.root.children || []).find(x => x.id === 'page');
      if (!page) return none;
      const label = hovered.props && (hovered.props.text || hovered.props.title);
      const back = (layer.when || '').replace(/^view=/, '');
      ops.push({ op: 'insert', parent: page.id, index: -1, node: { id: `layer-${view}`, type: 'layer', when: `view=${view}`, props: { h: Math.max(600, cap.h || 832), url: cap.url, pageTitle: cap.title || '', title: `Hover on "${String(label || hovered.id).slice(0, 30)}"`, hoverOf: hovered.id, back, area }, children: cap.nodes } });
      const seen = (doc.branches && doc.branches.view) || states.map(s => s.id);
      ops.push({ op: 'set_doc', set: { branches: { ...(doc.branches || {}), view: [...new Set([...seen, view])] } } });
    }
    ops.push({ op: 'update', id: hovered.id, set: { on: { ...(hovered.on || {}), hover: `view=${view}` } } });
    return { ops, kind: 'reveal', view, parts: added.length };
  }
  // A look: the same parts, drawn differently under the cursor. Parts keep their key (role, words, place)
  // when only their colours change, so each is matched by key.
  const ops = [];
  for (const [k, before] of had) {
    const after = now.get(k);
    if (!after || !inside(before.props)) continue;
    const hover = {};
    for (const f of LOOK) {
      const a = before.props[f] ?? null, b = after.props[f] ?? null;
      if (JSON.stringify(a) !== JSON.stringify(b)) hover[f] = b === null ? (f === 'bg' || f === 'border' ? 'transparent' : f === 'shadow' ? 'none' : f === 'opacity' ? 1 : null) : b;
    }
    if (!Object.keys(hover).length || JSON.stringify(hover) === JSON.stringify(before.props.hover || null)) continue;
    ops.push({ op: 'update', id: before.id, set: { props: { hover } } });
  }
  return { ops, kind: ops.length ? 'look' : null, view: null, parts: ops.length };
}

// A bookmarklet: on any page, copy it and open it in Jared. Jared asks for the copy once it loads.
// capture.js stays loaded in the page and answers Jared's clicks (the puppet).
export function bookmarklet(jaredUrl) {
  const src = `${jaredUrl.replace(/\/?$/, '/')}capture.js`;
  const code = `(function(){var s=document.createElement('script');s.src=${JSON.stringify(src)};s.onload=function(){var c=window.jaredCapture();var w=window.open(${JSON.stringify(`${jaredUrl.replace(/\/?$/, '/')}?doc=capture`)});window.addEventListener('message',function(e){if(e.source===w&&e.data&&e.data.type==='jared-ready')w.postMessage({type:'jared-capture',capture:c},'*');});};document.head.appendChild(s);})();`;
  return `javascript:${encodeURIComponent(code)}`;
}

// Mike, 2026-11-27/28 in the request log: "let's remake this site https://app.yeshid.com/overview",
// a bare address, "can you populate it by copying", "You should be able to use Yeshie to do that".
// A Tell line that asks for a copy of a page gives that page's address; anything else gives ''.
// Without an address in the line, a copy word takes the address of a browser window already in the design.
const COPY_WORDS = /\b(copy|copying|remake|recreate|clone|capture|populate|mirror|duplicate|use yeshie)\b/i;
export function copyAsk(utterance, doc) {
  const said = String(utterance || '').trim();
  const m = said.match(/https?:\/\/[^\s<>"'`)\]]+/i);
  const url = m ? m[0].replace(/[.,;:!?]+$/, '') : '';
  if (url) return (said === url || said === m[0] || COPY_WORDS.test(said.replace(m[0], ''))) ? url : '';
  if (!COPY_WORDS.test(said)) return '';
  let found = '';
  (function walk(n) { if (!n || found) return; const u = n.props && n.props.url; if (n.type === 'window' && /^https?:\/\/[^/]+\.[^/]+/i.test(u || '')) found = u; (n.children || []).forEach(walk); })(doc && doc.root);
  return found;
}
