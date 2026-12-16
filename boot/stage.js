// Jared boot: the stage. It draws a doc as a full-screen pretend desktop and handles the person's
// hands: drag a window by its top bar, resize it from the corner, click to point at something, and
// (in Play) click a button to make the mock react.
import { LIBRARY } from './library.js';
import { test, assign } from './ops.js';

export function createStage(host, { library = LIBRARY, onCommit, onPick, onAct } = {}) {
  let doc = null, mode = 'edit', vars = {}, selected = new Set(), arrowTo = null, scale = 1;
  const viewport = document.createElement('div');
  viewport.className = 'jb-viewport';
  host.append(viewport);
  const overlay = document.createElement('div');
  overlay.className = 'jb-overlay';

  const visible = (node) => test(node.when, vars) && !(node.type === 'note' && mode !== 'edit');

  function renderNode(node, ctx) {
    const component = library[node.type];
    if (!component) {
      const missing = document.createElement('div');
      missing.className = 'jb-missing';
      missing.textContent = `No component "${node.type}" yet`;
      return missing;
    }
    const element = component.render(node, ctx);
    element.dataset.node = node.id;
    // Any element in the flow can be given a size by hand (pinned ones size themselves).
    const np = node.props || {};
    if (['text', 'button', 'image', 'column', 'row'].includes(node.type)) {
      if (np.w) { element.style.width = `${np.w}px`; element.style.flex = 'none'; element.style.alignSelf = 'flex-start'; }
      if (np.h && node.type !== 'image') element.style.height = `${np.h}px`;
    }
    if (selected.has(node.id)) element.classList.add('jb-selected');
    if (node.on && node.on.click) element.classList.add('jb-live');
    return element;
  }

  function draw() {
    if (!doc) return;
    lit = [];
    const ctx = {
      doc, vars, mode, visible,
      // A part that runs its own flow (the SOMA sign-in) reports its end as a click would: set variables.
      act(node, expr) {
        if (!expr || (mode !== 'play' && mode !== 'try')) return;
        vars = assign(expr, vars);
        draw();
        if (onAct) onAct({ id: node.id, next: expr.split(',').map(s => s.trim()).includes('next'), vars });
      },
      children(node, into) {
        for (const child of node.children || []) if (visible(child)) into.append(renderNode(child, ctx));
      },
      // A part that changes the design itself (folds a card, adds a folder) commits ops as a hand edit would.
      commit(ops, why = 'part') { if (onCommit) onCommit(ops, { local: true, why }); },
      find(id) { return findIn(doc.root, id); },
      parent(id) { return parentIn(id); },
      // A part that changes only how it looks (which column is open, a fold that is not saved) draws again
      // without touching the design, so it is not saved and not undone.
      redraw() { queueMicrotask(draw); }
    };
    const desktop = renderNode(doc.root, ctx);
    // Windows stack in document order; the pop-up always floats on top, as Chrome keeps it.
    [...desktop.children].forEach((child, i) => { child.style.zIndex = String(child.classList.contains('jb-popup') ? 1000 + i : i + 1); });
    desktop.append(overlay);
    const scrolled = scrollState();
    viewport.replaceChildren(desktop);
    restoreScroll(scrolled);
    fit();
    drawArrow();
  }

  // A redraw replaces every element, which would throw each scrolled box back to its top (Mike, 2026-12-01:
  // "The screen moves back to the drag point instead of staying where dropped"). Remember where each box
  // was scrolled, by the node it belongs to, its class and its place among its like, and put it back.
  // A box's class without the marks that come and go (picked, lifted), so it is found again after a redraw.
  const clsOf = (e) => String(e.className || '').split(/\s+/).filter((c) => c && !/^jb-(selected|lifting|live)$/.test(c)).sort().join(' ');
  const likeIn = (owner, cls) => (clsOf(owner) === cls ? [owner] : [...owner.querySelectorAll('*')].filter((x) => clsOf(x) === cls && x.closest('[data-node]') === owner));
  function scrollState() {
    const out = [];
    for (const e of viewport.querySelectorAll('*')) {
      if (!e.scrollTop && !e.scrollLeft) continue;
      const owner = e.closest('[data-node]');
      if (!owner) continue;
      const cls = clsOf(e);
      out.push({ id: owner.dataset.node, cls, at: likeIn(owner, cls).indexOf(e), top: e.scrollTop, left: e.scrollLeft });
    }
    return out;
  }
  function restoreScroll(list) {
    for (const k of list) {
      const owner = elOf(k.id);
      if (!owner) continue;
      const e = likeIn(owner, k.cls)[k.at];
      if (e) { e.scrollTop = k.top; e.scrollLeft = k.left; }
    }
  }

  function fit() {
    const p = (doc && doc.root.props) || {};
    const box = host.getBoundingClientRect();
    let w = p.w || 1440, h = p.h || 900;
    if (p.fill) {
      // Fill the stage: the screen takes the stage's shape, at a size that keeps words readable,
      // so nothing is cut off or left empty. Windows placed with right and bottom follow its edges.
      scale = Math.min(1, Math.max(0.7, box.width / 1200)) || 1;
      w = Math.max(400, Math.round(box.width / scale));
      h = Math.max(200, Math.round(box.height / scale));
      const desk = viewport.firstElementChild;
      if (desk) { desk.style.width = `${w}px`; desk.style.height = `${h}px`; }
    } else scale = Math.min(box.width / w, box.height / h) || 1;
    viewport.style.width = `${w}px`;
    viewport.style.height = `${h}px`;
    viewport.style.transform = `scale(${scale})`;
    viewport.style.left = `${Math.max(0, (box.width - w * scale) / 2)}px`;
    viewport.style.top = `${Math.max(0, (box.height - h * scale) / 2)}px`;
  }

  function nodeBox(id) {
    const element = elOf(id);
    if (!element) return null;
    const desk = viewport.firstElementChild.getBoundingClientRect();
    const r = element.getBoundingClientRect();
    return { x: (r.left - desk.left) / scale, y: (r.top - desk.top) / scale, w: r.width / scale, h: r.height / scale };
  }

  function drawArrow() {
    overlay.replaceChildren();
    // The corner handle of the one selected element (windows have their own corner).
    if (mode === 'edit' && selected.size === 1 && doc) {
      const id = [...selected][0], node = findIn(doc.root, id);
      const sb = node && !['desktop', 'window', 'popup', 'layer'].includes(node.type) && !(editing && editing.id === id) ? nodeBox(id) : null;
      if (sb) {
        const grip = document.createElement('div');
        grip.className = 'jb-grip';
        grip.dataset.grip = id;
        grip.title = 'Drag to resize';
        Object.assign(grip.style, { left: `${sb.x + sb.w - 6}px`, top: `${sb.y + sb.h - 6}px` });
        overlay.append(grip);
      }
    }
    if (!arrowTo) return;
    const b = nodeBox(arrowTo);
    if (!b) return;
    const ring = document.createElement('div');
    ring.className = 'jb-ring';
    Object.assign(ring.style, { left: `${b.x - 6}px`, top: `${b.y - 6}px`, width: `${b.w + 12}px`, height: `${b.h + 12}px` });
    const arrow = document.createElement('div');
    arrow.className = 'jb-arrow';
    arrow.textContent = '➜';
    const left = b.x > 120;
    Object.assign(arrow.style, { left: `${left ? b.x - 70 : b.x + b.w + 12}px`, top: `${b.y + b.h / 2 - 28}px`, transform: left ? 'none' : 'scaleX(-1)' });
    overlay.append(ring, arrow);
  }

  const windowOf = (id) => (doc.root.children || []).find(n => n.id === id);

  // Hands: drag, resize, edit text, point, act.
  // In Edit mode every element answers to the hand (Mike, 2026-11-27): click selects it, drag moves
  // it, the corner handle resizes it, double-click edits its words. Pinned things (windows, notes,
  // captured shapes) move by x and y; things in a column or row move to a new place in the flow.
  const HOLDERS = new Set(['window', 'popup', 'dialog', 'column', 'row']);
  const kindOf = (node) => (library[node.type] || {}).kind;
  const parentIn = (id, node = doc.root) => {
    for (const child of node.children || []) { if (child.id === id) return node; const deeper = parentIn(id, child); if (deeper) return deeper; }
    return null;
  };
  const pinned = (node) => node.type === 'shape' || parentIn(node.id) === doc.root;
  // A shortcut draws its original a second time, so an id can show twice: the one not inside a shortcut is it.
  const inAlias = (e) => !!(e.parentElement && e.parentElement.closest('[data-alias]'));
  const elOf = (id) => {
    const all = viewport.querySelectorAll(`[data-node="${CSS.escape(id)}"]`);
    for (const e of all) if (!inAlias(e)) return e;
    return all[0] || null;
  };
  // Anything inside a shortcut answers as the shortcut: a drag takes the shortcut, a drop lands beside it.
  const outerAlias = (e) => {
    let a = e && e.closest('[data-alias]');
    if (!a || !viewport.contains(a)) return null;
    for (let up = a.parentElement && a.parentElement.closest('[data-alias]'); up && viewport.contains(up); up = up.parentElement && up.parentElement.closest('[data-alias]')) a = up;
    return a;
  };
  const hitOf = (e) => { const h = e && e.closest('[data-node]'); return (h && outerAlias(h)) || h; };
  // Can this be filed a second time, as a shortcut? The library's shortcut part says what it points at.
  const aliasable = (id) => { const sc = library.shortcut, n = findIn(doc.root, id); return !!(sc && n && (sc.of || []).includes(n.type)); };
  const TEXT_PROP = { text: 'text', shape: 'text', note: 'text', button: 'label', target: 'label' };

  function markSelected() {
    for (const e of viewport.querySelectorAll('.jb-selected')) e.classList.remove('jb-selected');
    for (const id of selected) { const e = elOf(id); if (e) e.classList.add('jb-selected'); }
    drawArrow();
  }

  // Where would a flow element land if dropped here? { parent, index, line: {x,y,w,h} }
  // asType: drop it as this type instead (a shortcut to it, when Option is held); the original then stays put.
  function dropSpot(event, dragId, asType) {
    const dragged = elOf(dragId);
    if (dragged) dragged.style.pointerEvents = 'none';
    const under = document.elementFromPoint(event.clientX, event.clientY);
    if (dragged) dragged.style.pointerEvents = '';
    const hit = hitOf(under);
    if (!hit || !viewport.contains(hit)) return null;
    let holder = findIn(doc.root, hit.dataset.node);
    // A holder can say what it takes (a thread takes only its artifacts), so a thread dropped on a
    // thread lands beside it, in the card, rather than inside it.
    const draggedType = asType || (findIn(doc.root, dragId) || {}).type;
    // And a part can say where it goes (a Project card goes in a folder or the board, never loose in the page,
    // where it would draw below everything and look lost: Mike, 2026-12-01, "the dropped item has
    // disappeared from old location and not shown up at new").
    const goesIn = (library[draggedType] || {}).goesIn;
    const takes = (h) => { const part = library[h.type] || {}; return (HOLDERS.has(h.type) || (part.holder && (!part.accepts || part.accepts.includes(draggedType)))) && (!goesIn || goesIn.includes(h.type)); };
    while (holder && !takes(holder)) holder = parentIn(holder.id);
    if (!holder || findIn(findIn(doc.root, dragId), holder.id)) return null;
    const across = holder.type === 'row' || holder.type === 'dialog';
    const skip = asType ? null : dragId;
    const kids = (holder.children || []).filter(c => c.id !== skip && c.type !== 'layer' && visible(c));
    const boxes = kids.map(c => ({ c, b: nodeBox(c.id) })).filter(k => k.b);
    const desk = viewport.firstElementChild.getBoundingClientRect();
    const px = (event.clientX - desk.left) / scale, py = (event.clientY - desk.top) / scale;
    let at = boxes.findIndex(k => across ? px < k.b.x + k.b.w / 2 : py < k.b.y + k.b.h / 2);
    if (at < 0) at = boxes.length;
    const all = (holder.children || []).filter(c => c.id !== skip);
    const index = at < boxes.length ? all.indexOf(boxes[at].c) : all.length;
    const hb = nodeBox(holder.id);
    const ref = boxes[at] ? boxes[at].b : boxes.length ? boxes[boxes.length - 1].b : null;
    const after = !boxes[at] && ref;
    const line = !ref ? { x: hb.x + 8, y: hb.y + hb.h / 2, w: hb.w - 16, h: 3 }
      : across ? { x: (after ? ref.x + ref.w + 3 : ref.x - 5), y: ref.y, w: 3, h: ref.h }
      : { x: ref.x, y: (after ? ref.y + ref.h + 3 : ref.y - 5), w: Math.max(ref.w, 40), h: 3 };
    return { parent: holder.id, index, line, box: hb };
  }

  let drag = null, justDragged = false, editing = null;
  viewport.addEventListener('pointerdown', (event) => {
    if (editing || event.button !== 0) return;
    const grip = event.target.closest('[data-grip]');
    const handle = event.target.closest('[data-drag],[data-resize]');
    if (grip && mode === 'edit') {
      const node = findIn(doc.root, grip.dataset.grip);
      const b = nodeBox(node.id);
      drag = { id: node.id, kind: 'size', x0: event.clientX, y0: event.clientY, p0: { w: b.w, h: b.h }, moved: false, min: 16 };
    } else if (handle && mode !== 'point') {
      const id = handle.dataset.drag || handle.dataset.resize;
      const win = windowOf(id);
      if (!win) return;
      const p = win.props || (win.props = {});
      const b = p.bottom != null || p.right != null ? nodeBox(id) : null;
      drag = { id, kind: handle.dataset.resize ? 'size' : 'pos', x0: event.clientX, y0: event.clientY, p0: b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) } : { x: p.x || 0, y: p.y || 0, w: p.w || 400, h: p.h || 300 }, moved: false, min: 100, anchored: !!b };
    } else if (mode === 'edit') {
      const hit = hitOf(event.target);
      const node = hit && findIn(doc.root, hit.dataset.node);
      if (!node || node.id === 'root' || node.type === 'layer' || node.type === 'window' || node.type === 'popup') return;
      const p = node.props || {};
      drag = pinned(node)
        ? { id: node.id, kind: 'pos', x0: event.clientX, y0: event.clientY, p0: { x: p.x || 0, y: p.y || 0 }, moved: false, free: node.type === 'shape' }
        : { id: node.id, kind: 'flow', x0: event.clientX, y0: event.clientY, moved: false, spot: null };
    }
    if (!drag) return;
    drag.pointer = event.pointerId;
    event.preventDefault();
  });
  viewport.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dxs = event.clientX - drag.x0, dys = event.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dxs, dys) < 4) return;
    if (!drag.moved) { drag.moved = true; try { viewport.setPointerCapture(drag.pointer); } catch {} }
    const dx = dxs / scale, dy = dys / scale;
    if (drag.kind === 'flow') {
      track(event);
      if (!drag.scroller) drag.scroller = requestAnimationFrame(function edge() { if (autoScroll(drag)) track({ clientX: drag.cx, clientY: drag.cy, altKey: drag.altKey }); if (drag && drag.kind === 'flow') drag.scroller = requestAnimationFrame(edge); });
      return;
    }
    const node = findIn(doc.root, drag.id);
    const p = node.props || (node.props = {});
    if (drag.anchored === true) { delete p.bottom; delete p.right; p.x = drag.p0.x; p.y = drag.p0.y; p.w = drag.p0.w; p.h = drag.p0.h; drag.anchored = 'cleared'; }
    if (drag.kind === 'size') { p.w = Math.max(drag.min, Math.round(drag.p0.w + dx)); p.h = Math.max(Math.min(drag.min, 100), Math.round(drag.p0.h + dy)); }
    else { p.x = Math.round(drag.p0.x + dx); p.y = drag.free ? Math.round(drag.p0.y + dy) : Math.max(0, Math.round(drag.p0.y + dy)); }
    draw();
  });
  // A flow drag at this point: where it would land, shown as the holder outlined and a line in it.
  function track(point) {
    if (!drag) return;
    drag.altKey = point.altKey;
    // Option (Alt) held: file a shortcut there, and leave the original where it is (as Finder makes an alias).
    drag.alias = point.altKey && aliasable(drag.id);
    drag.spot = dropSpot(point, drag.id, drag.alias ? 'shortcut' : null);
    const e = elOf(drag.id);
    if (e) e.classList.toggle('jb-lifting', !drag.alias);
    // The thing being dragged follows the hand, so it is plain what is moving (Mike, 2026-12-01).
    if (!drag.ghost && e) drag.ghost = makeGhost(e, point);
    if (drag.ghost) {
      Object.assign(drag.ghost.style, { left: `${point.clientX - drag.ghost.dx}px`, top: `${point.clientY - drag.ghost.dy}px` });
      drag.ghost.classList.toggle('jb-ghost-alias', drag.alias);
    }
    drag.cx = point.clientX; drag.cy = point.clientY;
    drawArrow();
    if (!drag.spot) return;
    const b = drag.spot.box, into = document.createElement('div');
    into.className = 'jb-drop-into';
    if (b) Object.assign(into.style, { left: `${b.x - 3}px`, top: `${b.y - 3}px`, width: `${b.w + 6}px`, height: `${b.h + 6}px` });
    const l = drag.spot.line, bar = document.createElement('div');
    bar.className = 'jb-drop';
    Object.assign(bar.style, { left: `${l.x}px`, top: `${l.y}px`, width: `${l.w}px`, height: `${l.h}px` });
    overlay.append(into, bar);
  }
  // A copy of the dragged element, at the stage's scale, that follows the pointer.
  function makeGhost(e, event) {
    const r = e.getBoundingClientRect();
    const ghost = e.cloneNode(true);
    ghost.classList.remove('jb-lifting', 'jb-selected');
    ghost.classList.add('jb-ghost');
    ghost.removeAttribute('data-node');
    for (const x of ghost.querySelectorAll('[data-node]')) x.removeAttribute('data-node');
    Object.assign(ghost.style, { width: `${r.width / scale}px`, transform: `scale(${scale}) rotate(1.2deg)` });
    ghost.dx = event.clientX - r.left; ghost.dy = event.clientY - r.top;
    document.body.append(ghost);
    return ghost;
  }
  // Near the edge of a box that scrolls, it scrolls, faster the nearer the edge, so a far folder can be reached
  // while dragging. It waits until the hand has been in the edge a moment, so passing through does not scroll.
  // Says whether it scrolled.
  function autoScroll(d) {
    if (!d || d.cx == null) return false;
    let e = document.elementFromPoint(d.cx, d.cy);
    while (e && e !== viewport && !(e.classList && e.classList.contains('jb-viewport'))) {
      const cs = getComputedStyle(e);
      const can = (v) => v === 'auto' || v === 'scroll';
      if ((can(cs.overflowY) && e.scrollHeight > e.clientHeight) || (can(cs.overflowX) && e.scrollWidth > e.clientWidth)) {
        const r = e.getBoundingClientRect(), edge = 56;
        const pull = (from, to) => (from < edge ? -Math.ceil(((edge - from) / edge) * 18) : to < edge ? Math.ceil(((edge - to) / edge) * 18) : 0);
        const dy = pull(d.cy - r.top, r.bottom - d.cy), dx = pull(d.cx - r.left, r.right - d.cx);
        if (!dy && !dx) { d.edgeSince = 0; return false; }
        if (!d.edgeSince) { d.edgeSince = performance.now(); return false; }
        if (performance.now() - d.edgeSince < 250) return false;
        const top = e.scrollTop, left = e.scrollLeft;
        e.scrollTop += dy; e.scrollLeft += dx;
        return e.scrollTop !== top || e.scrollLeft !== left;
      }
      e = e.parentElement;
    }
    return false;
  }
  const endDrag = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.ghost) d.ghost.remove();
    if (d.scroller) cancelAnimationFrame(d.scroller);
    if (!d.moved) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 0);
    if (d.kind === 'flow') {
      draw();
      if (d.spot && onCommit) {
        const src = findIn(doc.root, d.id);
        // A shortcut of a shortcut points at the same original.
        const original = d.alias && src.type === 'shortcut' ? findIn(doc.root, (src.props || {}).target) || src : src;
        const sc = library.shortcut;
        const made = d.alias ? { id: `sc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, type: 'shortcut', props: sc.make ? sc.make(original) : { target: original.id } } : null;
        // A holder that is folded shut opens to show what was dropped in it, so nothing seems to vanish.
        const into = findIn(doc.root, d.spot.parent);
        const part = into && library[into.type];
        const opening = part && part.dropOpens ? part.dropOpens(into, made || src) || [] : [];
        const put = made ? { op: 'insert', parent: d.spot.parent, index: d.spot.index, node: made } : { op: 'move', id: d.id, parent: d.spot.parent, index: d.spot.index };
        onCommit([put, ...opening], { local: true, why: made ? 'shortcut' : 'move' });
      }
      return;
    }
    const p = findIn(doc.root, d.id).props;
    // A window that was held to an edge is now placed by hand: all four numbers, and no bottom.
    const props = d.anchored === 'cleared' ? { x: p.x, y: p.y, w: p.w, h: p.h, bottom: undefined, right: undefined } : d.kind === 'size' ? { w: p.w, h: p.h } : { x: p.x, y: p.y };
    if (onCommit) onCommit([{ op: 'update', id: d.id, set: { props } }], { local: true, why: d.kind === 'size' ? 'resize' : 'drag' });
  };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);

  // Double-click words to change them, in place. Enter keeps the change, Escape drops it.
  viewport.addEventListener('dblclick', (event) => {
    if (mode !== 'edit' || editing) return;
    const marked = event.target.closest('[data-edit]');
    const hit = event.target.closest('[data-node]');
    if (!hit) return;
    const node = findIn(doc.root, (marked ? marked.closest('[data-node]') : hit).dataset.node);
    const prop = marked ? marked.dataset.edit : node && TEXT_PROP[node.type];
    if (!node || !prop) return;
    if (node.type === 'shape' && ['image', 'icon', 'check', 'panel'].includes((node.props || {}).role)) return;
    const target = marked || hit.querySelector('.jb-ph') || (node.type === 'target' ? hit.querySelector('span') : hit);
    const before = String((node.props || {})[prop] ?? '');
    if (target.classList.contains('jb-ph') || !target.textContent) target.textContent = before;
    editing = { id: node.id, prop, target, before };
    target.contentEditable = 'plaintext-only';
    if (target.contentEditable !== 'plaintext-only') target.contentEditable = 'true';
    target.classList.add('jb-editing');
    target.focus();
    const range = document.createRange();
    range.selectNodeContents(target);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const finish = (keep) => {
      if (!editing) return;
      const e = editing;
      editing = null;
      const text = target.textContent.replace(/\s+/g, ' ').trim();
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
      target.removeEventListener('keydown', onKey);
      if (keep && text !== e.before && onCommit) onCommit([{ op: 'update', id: e.id, set: { props: { [e.prop]: text } } }], { local: true, why: 'text' });
      else draw();
    };
    const onBlur = () => finish(true);
    const onKey = (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finish(true); }
      if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      // A button takes Space as a press, so type the space for it.
      if (ev.key === ' ' && target.closest('button')) { ev.preventDefault(); document.execCommand('insertText', false, ' '); }
    };
    const onUp = (ev) => { if (ev.key === ' ') ev.preventDefault(); };
    target.addEventListener('blur', onBlur);
    target.addEventListener('keydown', onKey);
    target.addEventListener('keyup', onUp);
  });
  viewport.addEventListener('click', (event) => {
    if (justDragged || editing || event.target.closest('[data-grip]')) return;
    const hit = hitOf(event.target);
    if (!hit) return;
    const id = hit.dataset.node;
    if (mode === 'point' || mode === 'edit') {
      // A plain click selects (and points at) one thing; Shift adds; the empty desktop clears.
      if (id === 'root' && mode === 'edit') { if (!selected.size) return; selected.clear(); }
      else if (event.shiftKey) selected.has(id) ? selected.delete(id) : selected.add(id);
      else { if (selected.size === 1 && selected.has(id)) return; selected.clear(); selected.add(id); }
      markSelected();
      if (onPick) onPick([...selected]);
      return;
    }
    if (mode === 'play' || mode === 'try') {
      hoverOn = null; // a click in a hover menu leaves its state as the screen
      // A click on the empty part of a menu or dialog layer closes it, as most apps do.
      // A layer may name its own way back (props.escape), as the screens of a merged capture do: closing a
      // panel in the call goes back to the call, not to the first screen. A click that lands on a control
      // under the layer also does that control's click, as a side panel lets the rest of the app work
      // (2026-11-29, SOMA Rooms in Jared: Leave with Settings open).
      if (event.target.classList.contains('jb-layer')) {
        const layer = findIn(doc.root, event.target.dataset.node);
        const back = layer && (layer.props?.escape || doc.escape);
        if (layer && layer.when && back) {
          vars = assign(back, vars);
          const under = document.elementsFromPoint(event.clientX, event.clientY).map(e => e.closest('.jb-live')).find(e => e && !event.target.contains(e));
          const below = under && findIn(doc.root, under.dataset.node);
          if (below && below.on && below.on.click && !layer.props?.scrim) vars = assign(below.on.click, vars);
          draw(); if (onAct) onAct({ id: below?.id || layer.id, next: false, vars }); return;
        }
      }
      const live = event.target.closest('.jb-live');
      const node = live && findIn(doc.root, live.dataset.node);
      if (node && node.on && node.on.click) {
        const next = node.on.click.split(',').map(s => s.trim()).includes('next');
        vars = assign(node.on.click, vars);
        draw();
        if (onAct) onAct({ id: node.id, next, vars });
      } else if (onAct) onAct({ id, next: false, vars });
    }
  });
  // Hover, as learned by Puppet's mirrored cursor (capture-doc.js learnFromHover), in Try, Play and Puppet:
  // a part with props.hover takes that look while the pointer is over it, and a part with on.hover shows
  // its state (a hover menu) until the pointer leaves the area the state's layer names (props.area: the
  // part and what appeared), as the real page does.
  const HOVER_CSS = { bg: 'background', color: 'color', border: 'borderColor', borderW: 'borderWidth', shadow: 'boxShadow', opacity: 'opacity', underline: 'textDecoration', radius: 'borderRadius', weight: 'fontWeight', dash: 'borderStyle' };
  let lit = [], hoverOn = null;
  const nodesUp = (target) => { const out = []; for (let e = target && target.closest && target.closest('[data-node]'); e; e = e.parentElement && e.parentElement.closest('[data-node]')) { const n = findIn(doc.root, e.dataset.node); if (n) out.push([e, n]); } return out; };
  function hoverLook(target) {
    const want = nodesUp(target).filter(([, n]) => n.props && n.props.hover);
    for (const e of lit) if (!want.some(([w]) => w === e)) { e.style.cssText = e.dataset.jbRest || ''; delete e.dataset.jbRest; }
    lit = lit.filter((e) => want.some(([w]) => w === e));
    for (const [e, n] of want) {
      if (lit.includes(e)) continue;
      e.dataset.jbRest = e.style.cssText;
      const d = /([\d.]+m?s)/.exec(String(n.props.transition || ''));
      e.style.transition = `all ${d && parseFloat(d[1]) > 0 ? d[1] : '120ms'}`;
      for (const [k, v] of Object.entries(n.props.hover)) {
        const css = HOVER_CSS[k]; if (!css) continue;
        let val = v == null || v === false ? '' : v;
        if (k === 'radius' && typeof v === 'number') val = `${v}px`;
        if (k === 'underline') val = v ? 'underline' : 'none';
        if (k === 'shadow' && v === true) val = '0 8px 30px #0006';
        if (k === 'border' && v && !n.props.border && !n.props.borderW) { e.style.border = `1px solid ${v}`; continue; }
        e.style[css] = String(val);
      }
      lit.push(e);
    }
  }
  // Where the pointer is on a layer's page, in page pixels (the stage is drawn scaled).
  function pageAt(layerEl, event) {
    const r = layerEl.getBoundingClientRect(), s = r.width / (layerEl.offsetWidth || r.width || 1);
    return { x: (event.clientX - r.left) / s, y: (event.clientY - r.top) / s };
  }
  function hoverState(event) {
    if (hoverOn) {
      const layerEl = [...viewport.querySelectorAll('.jb-layer')].find((e) => findIn(doc.root, e.dataset.node)?.props?.area);
      const area = layerEl && findIn(doc.root, layerEl.dataset.node).props.area;
      if (!area) return; // no area to leave: it stays open until the pointer leaves the stage
      const at = pageAt(layerEl, event);
      if (area.some((b) => at.x >= b.x - 6 && at.x <= b.x + b.w + 6 && at.y >= b.y - 6 && at.y <= b.y + b.h + 6)) return;
      endHover();
      return;
    }
    const hit = nodesUp(event.target).find(([, n]) => n.on && n.on.hover);
    if (!hit) return;
    const next = assign(hit[1].on.hover, vars);
    const restore = {};
    for (const k of Object.keys(next)) if (next[k] !== vars[k]) restore[k] = vars[k];
    if (!Object.keys(restore).length) return;
    hoverOn = { id: hit[1].id, restore };
    vars = next;
    draw();
  }
  function endHover() {
    if (!hoverOn) return;
    vars = { ...vars, ...hoverOn.restore };
    hoverOn = null;
    draw();
  }
  viewport.addEventListener('pointermove', (event) => {
    if (!doc || (mode !== 'play' && mode !== 'try') || event.buttons) return;
    hoverState(event);
    hoverLook(event.target);
  });
  viewport.addEventListener('pointerleave', () => { hoverLook(null); endHover(); });

  new ResizeObserver(() => { if (doc) { fit(); drawArrow(); } }).observe(host);

  function findIn(node, id) {
    if (node.id === id) return node;
    for (const child of node.children || []) { const found = findIn(child, id); if (found) return found; }
    return null;
  }

  // Does a window overlap a target by more than half of the target?
  function reached(winId, targetId) {
    const a = windowOf(winId), t = windowOf(targetId);
    if (!a || !t) return false;
    const p = a.props || {}, q = t.props || {};
    const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
    const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
    return ix * iy >= 0.5 * q.w * q.h;
  }

  return {
    set(nextDoc, opts = {}) {
      doc = nextDoc;
      if (opts.mode) mode = opts.mode;
      if (opts.vars) { vars = opts.vars; hoverOn = null; }
      if ('arrow' in opts) arrowTo = opts.arrow;
      draw();
    },
    get vars() { return vars; },
    get hovering() { return hoverOn ? hoverOn.id : null; },
    get mode() { return mode; },
    select(ids) { selected = new Set(ids || []); draw(); },
    get editing() { return Boolean(editing); },
    get selected() { return [...selected]; },
    reached,
    box: nodeBox,
    redraw: draw
  };
}
