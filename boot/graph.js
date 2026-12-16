// Jared boot: the graphs beside the view.
//
// Mike, 2026-11-24: "The flow view should be a graph, not a list, with decision points branching",
// and the MVC reading: the view is the screen, the model is the variables, and the graph explains
// which action moves the model where. Two graphs, both worked out from the doc, never stored:
//   flowGraph: the steps a person walks, with branches where `only` and `goto` split the path.
//   appGraph:  the states of the mock (its model), and the clicks that move between them.
import { test, assign, walk } from './ops.js';

const key = (vars) => JSON.stringify(Object.keys(vars).sort().map(k => [k, vars[k]]));
const label = (node) => { const p = node.props || {}; return String(p.label || p.text || p.title || node.id).slice(0, 28); };

// Every node a person can see in a state, honouring parents' `when` too.
export function visibleNodes(doc, vars) {
  const out = [];
  (function visit(node) {
    if (!test(node.when, vars)) return;
    out.push(node);
    for (const child of node.children || []) visit(child);
  })(doc.root);
  return out;
}

// What a person can click in a state. A layer covers its whole window, so while a layer that
// comes and goes (it has `when`) is showing, only its own controls and the windows above can be used.
export function reachableNodes(doc, vars) {
  const out = [];
  (function visit(node) {
    if (!test(node.when, vars)) return;
    out.push(node);
    const kids = (node.children || []).filter(c => test(c.when, vars));
    let top = -1;
    kids.forEach((c, i) => { if (c.type === 'layer' && c.when) top = i; });
    kids.forEach((c, i) => { if (top < 0 || c.type !== 'layer' || i >= top) visit(c); });
  })(doc.root);
  return out;
}

const clickAssign = (expr) => String(expr || '').split(',').map(s => s.trim()).filter(s => s && s !== 'next').join(', ');

// The model's states, found by clicking every live control from the start, breadth first.
export function appGraph(doc, { max = 40 } = {}) {
  const named = new Map((doc.states || []).map(s => [key({ ...(doc.vars || {}), ...s.vars }), s]));
  const start = { ...(doc.vars || {}) };
  const nodes = [], edges = [], seen = new Map();
  const diff = (vars, from) => Object.entries(vars).filter(([n, v]) => from[n] !== v).map(([n, v]) => `${n}=${v}`).join(', ');
  const add = (vars, parent = null) => {
    const k = key(vars);
    if (seen.has(k)) return seen.get(k);
    const s = named.get(k);
    const id = s ? s.id : nodes.length ? `s${nodes.length}` : 'start';
    const changed = diff(vars, start);
    const step = parent ? diff(vars, parent) : '';
    const node = { id, vars, title: s ? s.title : nodes.length ? step || changed : 'Start', sub: s ? (changed || 'start') : nodes.length ? changed : Object.entries(vars).map(([n, v]) => `${n}=${v || '·'}`).join(', '), kind: 'state' };
    nodes.push(node);
    seen.set(k, node);
    return node;
  };
  const queue = [add(start)];
  while (queue.length && nodes.length < max) {
    const from = queue.shift();
    const byTarget = new Map();
    for (const n of reachableNodes(doc, from.vars)) {
      const expr = clickAssign(n.on && n.on.click);
      if (!expr) continue;
      const vars = assign(expr, from.vars);
      if (key(vars) === key(from.vars)) continue;
      const known = seen.has(key(vars));
      const to = add(vars, from.vars);
      if (!known) queue.push(to);
      const prev = byTarget.get(to.id);
      if (prev) { prev.count++; continue; }
      const edge = { from: from.id, to: to.id, label: label(n), node: n.id, count: 1 };
      byTarget.set(to.id, edge);
      edges.push(edge);
    }
  }
  for (const e of edges) if (e.count > 1) e.label += ` (+${e.count - 1})`;
  // A state named after the control that opens it needs no label on that edge.
  const titles = new Map(nodes.map(n => [n.id, n.title]));
  for (const e of edges) if (e.label === titles.get(e.to)) e.label = '';
  return { nodes, edges, start: nodes[0].id };
}

// The flow: walk the steps once for every branch choice and merge the paths.
export function flowGraph(doc) {
  const steps = doc.steps || [];
  if (!steps.length) return { nodes: [], edges: [] };
  const branches = Object.entries(doc.branches || {}).map(([name, values]) => [name, values.filter(v => v !== '').length ? values.filter(v => v !== '') : ['']]);
  let combos = [{}];
  for (const [name, values] of branches) combos = combos.flatMap(c => values.map(v => ({ ...c, [name]: v })));
  const nodes = steps.map((s, i) => ({ id: s.id, step: s, title: `${i + 1}. ${s.title || s.id}`, sub: (s.person && s.person.say) || '', kind: 'step', only: s.only || '' }));
  nodes.push({ id: '__end', title: 'Done', sub: '', kind: 'end' });
  const edges = new Map();
  for (const combo of combos) {
    let vars = { ...(doc.vars || {}), ...combo };
    let i = 0, prev = null, guard = 0;
    const tag = Object.entries(combo).filter(([, v]) => v !== '').map(([k, v]) => `${k}=${v}`).join(', ');
    while (guard++ < 200) {
      while (steps[i] && !test(steps[i].only, vars)) i++;
      const step = steps[i];
      const id = step ? step.id : '__end';
      if (prev) {
        const k = `${prev}>${id}`;
        const e = edges.get(k) || { from: prev, to: id, tags: new Set() };
        e.tags.add(tag);
        edges.set(k, e);
      }
      if (!step) break;
      if (step.computer && step.computer.set) vars = assign(step.computer.set, vars);
      prev = id;
      if (step.goto && test(step.goto.when, vars)) { const j = steps.findIndex(s => s.id === step.goto.step); if (j >= 0) { i = j; continue; } }
      i++;
    }
  }
  const all = combos.length;
  const tagsOf = new Map();
  for (const e of edges.values()) { const t = tagsOf.get(e.to) || new Set(); e.tags.forEach(x => t.add(x)); tagsOf.set(e.to, t); }
  const out = new Map();
  for (const e of edges.values()) out.set(e.from, (out.get(e.from) || 0) + 1);
  // Label only the edges that leave a decision; inside a branch the path speaks for itself.
  const list = [...edges.values()].map(e => ({ from: e.from, to: e.to, label: (out.get(e.from) || 0) > 1 && e.tags.size < all ? [...e.tags].filter(Boolean).join(' / ') : '' }));
  for (const n of nodes) if ((out.get(n.id) || 0) > 1) { n.decision = true; n.decides = [...new Set(list.filter(e => e.from === n.id).map(e => e.label.split('=')[0]))].filter(Boolean).join(', '); }
  // A step on every path sits in the middle; a step on some paths sits in its branch's column.
  const order = combos.map(c => Object.entries(c).filter(([, v]) => v !== '').map(([k, v]) => `${k}=${v}`).join(', '));
  for (const n of nodes) {
    const t = n.id === steps[0].id ? null : tagsOf.get(n.id);
    if (t && t.size < all) n.col = Math.min(...[...t].map(x => order.indexOf(x)));
  }
  const reached = new Set([steps[0].id, ...list.map(e => e.to)]);
  return { nodes: nodes.filter(n => reached.has(n.id)), edges: list, start: steps[0].id, cols: all };
}

// Layered layout, top to bottom: rank = shortest hop count from the start; wide ranks wrap.
export function layout(graph, { width = 380, nodeW = 168, nodeH = 52, gapX = 16, gapY = 44 } = {}) {
  const rank = new Map([[graph.start, 0]]);
  if (graph.cols) {
    // The flow: rank = longest path from the start, so joins and Done sit below every branch.
    const seen = new Set(), stack = new Set(), order = [];
    (function dfs(id) { if (seen.has(id)) return; seen.add(id); stack.add(id); for (const e of graph.edges) if (e.from === id && !stack.has(e.to)) dfs(e.to); stack.delete(id); order.unshift(id); })(graph.start);
    const before = new Map(order.map((id, i) => [id, i]));
    for (const id of order) for (const e of graph.edges) if (e.from === id && before.get(e.to) > before.get(id)) rank.set(e.to, Math.max(rank.get(e.to) || 0, rank.get(id) + 1));
    const cols = graph.cols, colW = Math.min(nodeW + gapX, (width - 8) / cols);
    const w = Math.min(nodeW, colW - 8);
    const pos = new Map();
    let height = 0;
    for (const n of graph.nodes) {
      const r = rank.get(n.id) || 0, y = 10 + r * (nodeH + gapY);
      const x = n.col == null ? (width - w) / 2 : (width - cols * colW) / 2 + n.col * colW + (colW - w) / 2;
      pos.set(n.id, { x, y, w, h: nodeH });
      height = Math.max(height, y + nodeH + 20);
    }
    return { pos, height };
  }
  const queue = [graph.start];
  while (queue.length) {
    const id = queue.shift();
    for (const e of graph.edges) if (e.from === id && !rank.has(e.to)) { rank.set(e.to, rank.get(id) + 1); queue.push(e.to); }
  }
  for (const n of graph.nodes) if (!rank.has(n.id)) rank.set(n.id, Math.max(0, ...rank.values()) + 1);
  const perRow = Math.max(1, Math.floor((width + gapX) / (nodeW + gapX)));
  const byRank = new Map();
  for (const n of graph.nodes) { const r = rank.get(n.id); if (!byRank.has(r)) byRank.set(r, []); byRank.get(r).push(n); }
  let y = 10;
  const pos = new Map();
  for (const r of [...byRank.keys()].sort((a, b) => a - b)) {
    const row = byRank.get(r);
    for (let i = 0; i < row.length; i += perRow) {
      const chunk = row.slice(i, i + perRow);
      const total = chunk.length * nodeW + (chunk.length - 1) * gapX;
      let x = Math.max(4, (width - total) / 2);
      for (const n of chunk) { pos.set(n.id, { x, y, w: nodeW, h: nodeH }); x += nodeW + gapX; }
      y += nodeH + (i + perRow < row.length ? 14 : gapY);
    }
  }
  return { pos, height: y };
}

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function renderGraph(host, graph, { current = null, onPick = null, width = 380 } = {}) {
  host.replaceChildren();
  if (!graph.nodes.length) { host.innerHTML = '<p class="g-empty">Nothing to draw yet.</p>'; return; }
  const { pos, height } = layout(graph, { width });
  const svg = svgEl('svg', { width, height, viewBox: `0 0 ${width} ${height}`, class: 'g-svg' });
  const defs = svgEl('defs'), marker = svgEl('marker', { id: 'g-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
  marker.append(svgEl('path', { d: 'M0,0 L10,5 L0,10 z', class: 'g-head' }));
  defs.append(marker);
  svg.append(defs);
  const edgeLayer = svgEl('g'), nodeLayer = svgEl('g');
  svg.append(edgeLayer, nodeLayer);
  let backs = 0;
  for (const e of graph.edges) {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) continue;
    const back = b.y <= a.y && e.from !== e.to;
    const bend = back ? 30 + 18 * backs++ : 0;
    const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = back ? b.y + b.h / 2 : b.y;
    const d = back
      ? `M${a.x + a.w},${a.y + a.h / 2} C${a.x + a.w + bend},${a.y + a.h / 2} ${b.x + b.w + bend},${y2} ${b.x + b.w},${y2}`
      : `M${x1},${y1} C${x1},${y1 + 24} ${x2},${y2 - 24} ${x2},${y2}`;
    edgeLayer.append(svgEl('path', { d, class: `g-edge${e.label ? ' g-branch' : ''}`, 'marker-end': 'url(#g-arrow)' }));
    if (e.label) {
      const mx = back ? Math.max(a.x + a.w, b.x + b.w) + bend * 0.75 : (x1 + x2) / 2, my = back ? (a.y + b.y) / 2 + a.h / 2 : (y1 + y2) / 2;
      const t = svgEl('text', { x: mx, y: my + 4, class: 'g-label', 'text-anchor': 'middle' }, clip(e.label, 26));
      edgeLayer.append(t);
    }
  }
  for (const n of graph.nodes) {
    const p = pos.get(n.id);
    const g = svgEl('g', { class: `g-node g-${n.kind}${n.decision ? ' g-decision' : ''}${n.id === current ? ' g-on' : ''}`, transform: `translate(${p.x},${p.y})`, tabindex: 0, 'data-id': n.id });
    g.append(svgEl('rect', { width: p.w, height: p.h, rx: n.kind === 'state' ? 6 : 12 }));
    if (n.decision) g.append(svgEl('path', { d: `M${p.w - 18},4 l7,7 l-7,7 l-7,-7 z`, class: 'g-diamond' }));
    const chars = Math.floor((p.w - 20) / 7);
    g.append(svgEl('text', { x: 10, y: 20, class: 'g-title' }, clip(n.title, chars)));
    if (n.sub || n.decides) g.append(svgEl('text', { x: 10, y: 38, class: 'g-sub' }, clip(n.decision && n.decides ? `decides ${n.decides}` : n.sub, Math.floor((p.w - 20) / 6))));
    const tip = svgEl('title', {}, `${n.title}${n.sub ? `\n${n.sub}` : ''}`);
    g.append(tip);
    if (onPick) { g.addEventListener('click', () => onPick(n)); g.addEventListener('keydown', ev => { if (ev.key === 'Enter') onPick(n); }); }
    nodeLayer.append(g);
  }
  host.append(svg);
}

export function knownValues(doc) {
  const vals = new Map();
  const note = (expr) => String(expr || '').split(/[,&]/).forEach(part => { const m = part.trim().match(/^([\w-]+)\s*!?=\s*(.*)$/); if (m) { if (!vals.has(m[1])) vals.set(m[1], new Set()); vals.get(m[1]).add(m[2].trim()); } });
  walk(doc.root, n => { note(n.when); note(n.on && n.on.click); });
  for (const s of doc.steps || []) { note(s.only); note(s.computer && s.computer.set); note(s.goto && s.goto.when); }
  for (const [k, v] of Object.entries(doc.vars || {})) { if (!vals.has(k)) vals.set(k, new Set()); vals.get(k).add(String(v)); }
  for (const [k, vs] of Object.entries(doc.branches || {})) { if (!vals.has(k)) vals.set(k, new Set()); vs.forEach(v => vals.get(k).add(v)); }
  return vals;
}
