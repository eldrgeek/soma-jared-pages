// Explore (Mike, 2026-12-04: "can we make a mode called explore where the AI goes to the next level?").
// Puppet learns the app from the clicks a person makes; Explore makes the clicks itself. It walks the copy
// as a frontier: the shallowest state that still has untried controls goes first, the real page is brought
// to that state (reload the start address, then replay the clicks that reached it), one control is tried,
// and whatever the real page shows is learned as Puppet learns it (capture-doc.js learnFromPuppet). The
// planning here is pure, so it is tested without a browser (test-explore-plan.mjs); app.js does the clicks
// through Yeshie.
//
// Explore runs in a real, signed-in app, so it only presses controls whose words say they look or move:
// never one that saves, sends, buys, deletes, joins or signs out (WRITES), never a field (no typing yet),
// never a checkbox or switch (a setting), and never a link to another site.
import { captureStates } from './capture-doc.js';

export const WRITES = /\b(?:delete|remove|sign ?out|log ?out|archive|leave|end|clear|trash|revoke|unsubscribe|subscribe|send|submit|pay|buy|purchase|checkout|check out|order|place order|publish|post|save|create|confirm|invite|share|upgrade|transfer|approve|accept|decline|reject|block|report|disconnect|deactivate|reset|install|uninstall|grant|allow|join|call|start|upload|import|apply|book|reserve|donate|add|connect|merge|deploy|restore|empty|mute|kick|ban|ok|yes|continue|finish|done|update|rename|duplicate|discard|enable|disable|turn on|turn off)\b/i;

const PRESS = new Set(['button', 'link']);
export const partName = (n) => { const p = (n && n.props) || {}; return String([p.text, p.label, p.title].find((t) => /[\p{L}\p{N}]/u.test(String(t || ''))) || '').replace(/\s+/g, ' ').trim(); };

// Why a part is not pressed, or '' when it may be.
export function skipWhy(node, appOrigin) {
  const p = node.props || {};
  if (node.type !== 'shape' || !PRESS.has(p.role)) return 'not a button or link';
  const words = `${partName(node)} ${p.title || ''} ${p.label || ''}`;
  if (!partName(node)) return 'no words';
  if (WRITES.test(words)) return 'might change something';
  if (p.href) {
    let u = null; try { u = new URL(p.href); } catch {}
    if (!u || !/^https?:$/.test(u.protocol)) return /^javascript:/i.test(p.href) ? '' : 'not a page link';
    if (appOrigin && u.origin !== appOrigin) return 'another site';
    if (/\.(pdf|zip|dmg|exe|csv|xlsx?|docx?)(\?|$)/i.test(u.pathname)) return 'a download';
  }
  if (p.w * p.h < 16) return 'too small';
  return '';
}

// Each state's depth and the clicks that reach it from home: a breadth-first walk over the on.click wires
// the copy already has (the person's Puppet clicks and earlier Explore runs both count).
export function routes(doc) {
  const states = captureStates(doc);
  const byId = new Map(states.map((s) => [s.id, s]));
  const home = byId.has('home') ? 'home' : (states[0] && states[0].id);
  const out = new Map();
  if (!home) return out;
  out.set(home, { depth: 0, path: [] });
  const queue = [home];
  while (queue.length) {
    const at = queue.shift(), here = out.get(at);
    for (const n of byId.get(at).layer.children || []) {
      const m = /^view=([\w-]+)$/.exec((n.on && n.on.click) || '');
      if (!m || out.has(m[1]) || !byId.has(m[1])) continue;
      out.set(m[1], { depth: here.depth + 1, path: [...here.path, n.id] });
      queue.push(m[1]);
    }
  }
  return out;
}

// The next control to try: { view, path, node } or null when the frontier is empty.
// tried: ids already pressed by Explore. at: the state the real page is in now (no replay needed then).
export function nextTry(doc, { tried = new Set(), at = null, maxDepth = 3, perState = 15, appOrigin = '' } = {}) {
  const all = routes(doc);
  const order = [...all.entries()].filter(([, r]) => r.depth < maxDepth)
    // Shallow first; at the same depth, the state the page is in now first (no reload to get there).
    .sort((a, b) => a[1].depth - b[1].depth || (b[0] === at) - (a[0] === at));
  const states = new Map(captureStates(doc).map((s) => [s.id, s.layer]));
  for (const [view, r] of order) {
    const parts = (states.get(view).children || []).filter((n) => !skipWhy(n, appOrigin));
    // The same control in several states (a top bar on every page) is tried once, in the shallowest.
    const fresh = parts.filter((n) => !(n.on && n.on.click) && !tried.has(n.id) && !tried.has(`key:${sig(n)}`));
    const used = parts.filter((n) => tried.has(n.id)).length;
    if (!fresh.length || used >= perState) continue;
    // Top to bottom, left to right, as a person reads.
    fresh.sort((a, b) => (a.props.y - b.props.y) || (a.props.x - b.props.x));
    return { view, path: r.path, node: fresh[0], depth: r.depth };
  }
  return null;
}
// A control's signature across states: its words and where it sits.
export const sig = (n) => `${n.props.role}|${partName(n).toLowerCase()}|${Math.round(n.props.x / 16)}|${Math.round(n.props.y / 16)}`;

// What the frontier holds now, for the progress line.
export function frontier(doc, opts = {}) {
  const all = routes(doc), states = new Map(captureStates(doc).map((s) => [s.id, s.layer]));
  let left = 0, deepest = 0;
  const tried = opts.tried || new Set();
  for (const [view, r] of all) {
    deepest = Math.max(deepest, r.depth);
    if (r.depth >= (opts.maxDepth || 3)) continue;
    left += (states.get(view).children || []).filter((n) => !skipWhy(n, opts.appOrigin) && !(n.on && n.on.click) && !tried.has(n.id) && !tried.has(`key:${sig(n)}`)).length;
  }
  return { states: all.size, left, deepest };
}
