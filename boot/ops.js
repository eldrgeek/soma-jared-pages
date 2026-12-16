// Jared boot: the doc model and the edit ops the fast model writes.
//
// A doc is plain JSON: a tree of nodes (a pretend desktop, its windows, and what is in them), a few
// variables that give the mock its behaviour (store=caution), and a flow of steps with two lanes:
// what the person sees and does, and what the computer does and waits for.
// The model never rewrites the doc. It returns a short list of ops, applied here and checked.
// Measured 2026-11-10 (bench/schema-ops): id-based ops on Sonnet 5.5 at low effort, p50 1.0 s, 100% right.

export const NODE_OPS = ['insert', 'update', 'move', 'remove'];
export const STEP_OPS = ['add_step', 'update_step', 'remove_step', 'move_step'];
export const OTHER_OPS = ['set_vars', 'set_doc'];
export const ALL_OPS = [...NODE_OPS, ...STEP_OPS, ...OTHER_OPS];

export const clone = (value) => JSON.parse(JSON.stringify(value));

export function walk(node, fn, parent = null) {
  if (!node) return;
  fn(node, parent);
  for (const child of node.children || []) walk(child, fn, node);
}

export function index(doc) {
  const byId = new Map();
  const parentOf = new Map();
  walk(doc.root, (node, parent) => { byId.set(node.id, node); if (parent) parentOf.set(node.id, parent); });
  return { byId, parentOf };
}

export function findNode(doc, id) { return index(doc).byId.get(id) || null; }

// Every problem with a doc, as plain sentences. Empty means the doc is good.
export function validate(doc, library = null) {
  const problems = [];
  if (!doc || typeof doc !== 'object') return ['the doc is not an object'];
  if (!doc.root || doc.root.type !== 'desktop') problems.push('the root must be a desktop node');
  const seen = new Set();
  walk(doc.root, (node) => {
    if (!node.id || typeof node.id !== 'string') problems.push(`a ${node.type || 'node'} has no id`);
    else if (seen.has(node.id)) problems.push(`the id ${node.id} is used twice`);
    seen.add(node.id);
    if (library && !library[node.type]) problems.push(`${node.id} has an unknown type ${node.type}`);
    if (node.children && !Array.isArray(node.children)) problems.push(`${node.id} children is not a list`);
  });
  const stepIds = new Set();
  for (const step of doc.steps || []) {
    if (!step.id) problems.push('a step has no id');
    else if (stepIds.has(step.id)) problems.push(`the step id ${step.id} is used twice`);
    stepIds.add(step.id);
    const point = step.person && step.person.point;
    if (point && !seen.has(point)) problems.push(`step ${step.id} points at ${point}, which does not exist`);
    const adv = step.computer && step.computer.advance;
    if (adv && adv.node && !seen.has(adv.node)) problems.push(`step ${step.id} waits on ${adv.node}, which does not exist`);
    if (adv && adv.target && !seen.has(adv.target)) problems.push(`step ${step.id} targets ${adv.target}, which does not exist`);
    if (step.goto && !(doc.steps || []).some(s => s.id === step.goto.step)) problems.push(`step ${step.id} goes to ${step.goto.step}, which does not exist`);
  }
  return problems;
}

function newId(doc, base) {
  const { byId } = index(doc);
  let id = String(base || 'node').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'node';
  if (!byId.has(id)) return id;
  let n = 2;
  while (byId.has(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}

function place(list, index, item) {
  const i = Number.isInteger(index) && index >= 0 && index <= list.length ? index : list.length;
  list.splice(i, 0, item);
}

function applyOne(doc, op) {
  const { byId, parentOf } = index(doc);
  const need = (id, what = 'node') => {
    const node = byId.get(id);
    if (!node) throw new Error(`no ${what} with id ${id}`);
    return node;
  };
  switch (op.op) {
    case 'insert': {
      const parent = need(op.parent, 'parent');
      if (!op.node || !op.node.type) throw new Error('insert needs a node with a type');
      const node = clone(op.node);
      walk(node, (n) => { if (!n.id || byId.has(n.id)) n.id = newId(doc, n.id || n.type); byId.set(n.id, n); });
      parent.children = parent.children || [];
      place(parent.children, op.index, node);
      return;
    }
    case 'update': {
      const node = need(op.id);
      const set = op.set || {};
      for (const [key, value] of Object.entries(set)) {
        if (key === 'id' || key === 'children') throw new Error(`update cannot change ${key}`);
        if (key === 'props' && value && typeof value === 'object') node.props = { ...(node.props || {}), ...value };
        else if (value === null) delete node[key];
        else node[key] = value;
      }
      return;
    }
    case 'move': {
      const node = need(op.id);
      if (op.id === 'root') throw new Error('the desktop cannot move');
      const parent = need(op.parent, 'parent');
      let p = parent;
      while (p) { if (p.id === node.id) throw new Error('cannot move a node inside itself'); p = parentOf.get(p.id); }
      const old = parentOf.get(node.id);
      old.children.splice(old.children.indexOf(node), 1);
      parent.children = parent.children || [];
      place(parent.children, op.index, node);
      return;
    }
    case 'remove': {
      if (op.id === 'root') throw new Error('the desktop cannot be removed');
      const node = need(op.id);
      const parent = parentOf.get(node.id);
      parent.children.splice(parent.children.indexOf(node), 1);
      return;
    }
    case 'set_vars': {
      doc.vars = { ...(doc.vars || {}), ...(op.vars || {}) };
      return;
    }
    case 'set_doc': {
      for (const key of ['app', 'notes', 'branches']) if (key in (op.set || {})) doc[key] = op.set[key];
      return;
    }
    case 'add_step': {
      doc.steps = doc.steps || [];
      const step = clone(op.step || {});
      step.id = step.id && !doc.steps.some(s => s.id === step.id) ? step.id : `step-${doc.steps.length + 1}-${Math.random().toString(36).slice(2, 5)}`;
      const after = op.after ? doc.steps.findIndex(s => s.id === op.after) : -2;
      place(doc.steps, after >= 0 ? after + 1 : op.index, step);
      return;
    }
    case 'update_step': {
      const step = (doc.steps || []).find(s => s.id === op.id);
      if (!step) throw new Error(`no step with id ${op.id}`);
      for (const [key, value] of Object.entries(op.set || {})) {
        if (key === 'id') continue;
        if (value && typeof value === 'object' && !Array.isArray(value) && step[key] && typeof step[key] === 'object' && !Array.isArray(step[key])) step[key] = { ...step[key], ...value };
        else if (value === null) delete step[key];
        else step[key] = value;
      }
      return;
    }
    case 'remove_step': {
      const i = (doc.steps || []).findIndex(s => s.id === op.id);
      if (i < 0) throw new Error(`no step with id ${op.id}`);
      doc.steps.splice(i, 1);
      return;
    }
    case 'move_step': {
      const i = (doc.steps || []).findIndex(s => s.id === op.id);
      if (i < 0) throw new Error(`no step with id ${op.id}`);
      const [step] = doc.steps.splice(i, 1);
      const after = op.after ? doc.steps.findIndex(s => s.id === op.after) : -2;
      place(doc.steps, after >= 0 ? after + 1 : op.index, step);
      return;
    }
    default:
      throw new Error(`unknown op ${op && op.op}`);
  }
}

// Apply ops to a copy. All or nothing: any bad op, or a doc that no longer validates, throws.
export function applyOps(doc, ops, library = null) {
  if (!Array.isArray(ops)) throw new Error('ops is not a list');
  const next = clone(doc);
  ops.forEach((op, i) => {
    try { applyOne(next, op); } catch (error) { throw new Error(`op ${i + 1} (${op && op.op}): ${error.message}`); }
  });
  const problems = validate(next, library);
  if (problems.length) throw new Error(problems.join('; '));
  next.rev = (doc.rev || 0) + 1;
  return next;
}

// "store=caution" or "store=caution & knows=no". Empty or missing means true.
export function test(expr, vars = {}) {
  if (!expr) return true;
  return String(expr).split('&').every(part => {
    const m = part.trim().match(/^([\w-]+)\s*(!?=)\s*(.*)$/);
    if (!m) return Boolean(vars[part.trim()]);
    const [, key, eq, value] = m;
    const same = String(vars[key] ?? '') === value.trim();
    return eq === '=' ? same : !same;
  });
}

// "store=caution, guide=open" sets variables. "next" is left for the player.
export function assign(expr, vars = {}) {
  const out = { ...vars };
  for (const part of String(expr || '').split(',')) {
    const m = part.trim().match(/^([\w-]+)\s*=\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

// Steps that apply under the current branch choices.
export function activeSteps(doc, vars = doc.vars || {}) {
  return (doc.steps || []).filter(step => test(step.only, vars));
}
