// Jared boot: the feedback chip. Mike, 2026-11-27: "If I use the feedback chip it should take action."
// Click the chip, click any part of Jared (its bar, its panels, or the design on the stage), and say
// what should change. The note goes to /jared/boot-feedback. Notes sent with the admin key are trusted,
// and a builder session picks them up, builds the change as a PR, and the chip shows the result.
// Promote (Mike, 2026-12-02, "Go on the rest" of the gap list): ticking "Approved: build it in the real app"
// sends promote: true, and the builder then changes the real app the design belongs to (SOMA Rooms, Seesay,
// the AIholics site), not only the design. Without it a note changes the Jared design first, for review.
// The admin key is set once by opening Jared with #jared-admin=<key>; it is kept in this browser only.
const KEY = 'jared-boot:admin', MINE = 'jared-boot:my-notes';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// Short, stable description of an element: its id, else tag.class chain up to an id.
export function describe(el, stageEl) {
  const parts = [];
  for (let n = el; n && n.nodeType === 1 && parts.length < 5; n = n.parentElement) {
    if (n.id) { parts.unshift(`#${n.id}`); break; }
    const cls = [...n.classList].slice(0, 2).map(c => `.${c}`).join('');
    parts.unshift(`${n.tagName.toLowerCase()}${cls}`);
  }
  const node = el.closest && el.closest('[data-node]');
  const where = stageEl && stageEl.contains(el) ? 'stage' : 'jared';
  const text = (el.getAttribute('aria-label') || el.title || el.innerText || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return { where, path: parts.join(' > '), text, ids: node && where === 'stage' ? [node.dataset.node] : [] };
}

// How long ago a note was sent, in words: "just now", "3 min ago", "2 h ago", "4 d ago".
export function ago(at, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(at).getTime()) / 1000));
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function setupFeedback({ api, context, stageEl }) {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('jared-admin')) {
    write(KEY, hash.get('jared-admin'));
    hash.delete('jared-admin');
    history.replaceState(null, '', location.pathname + location.search + (hash.toString() ? `#${hash}` : ''));
  }
  const chip = document.createElement('button');
  chip.id = 'fb-chip'; chip.type = 'button'; chip.textContent = 'Feedback';
  chip.title = 'Point at any part of Jared and say what should change';
  const pop = document.createElement('div');
  pop.id = 'fb-pop'; pop.hidden = true;
  pop.innerHTML = `<div class="fb-head"><b>Change Jared</b><button type="button" class="fb-x" title="Close">×</button></div>
    <div class="fb-target"></div>
    <textarea rows="4" placeholder="What should change? Jared's builder takes it from here."></textarea>
    <label class="fb-promote" title="Only after you have tried the design (or watched its demo) and want it in the real app"><input type="checkbox"> Approved: build it in the real app too</label>
    <div class="fb-row"><button type="button" class="fb-aim" title="Point at another part">Point again</button><button type="button" class="fb-send">Send</button></div>
    <div class="fb-status"></div><ul class="fb-mine"></ul>`;
  const box = document.createElement('div'); box.id = 'fb-box';
  const top = document.querySelector('#top');
  if (top) top.insertBefore(chip, document.querySelector('#save')); else document.body.append(chip);
  document.body.append(pop, box);
  const $ = (s) => pop.querySelector(s);
  let aiming = false, target = null;

  function aim() {
    aiming = true; pop.hidden = true; document.body.classList.add('fb-aiming');
    chip.textContent = 'Click the part to change · Esc';
  }
  function stopAim() { aiming = false; document.body.classList.remove('fb-aiming'); chip.textContent = 'Feedback'; box.style.display = 'none'; }
  function open() {
    pop.hidden = false;
    $('.fb-target').textContent = target ? `About: ${target.text || target.path}${target.where === 'stage' ? ' (in the design)' : ' (part of Jared)'}` : 'About Jared in general';
    $('.fb-status').textContent = read(KEY, '') ? '' : 'Not signed in as Mike: the note is kept, but the builder acts only on Mike\'s notes.';
    renderMine(); $('textarea').focus();
  }
  const skip = (el) => el.closest('#fb-chip, #fb-pop, #fb-box');
  document.addEventListener('mousemove', (e) => {
    if (!aiming || skip(e.target)) return;
    const r = e.target.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  }, true);
  document.addEventListener('click', (e) => {
    if (!aiming || skip(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    target = describe(e.target, stageEl); stopAim(); open();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aiming) { stopAim(); open(); } });
  chip.onclick = () => (aiming ? (stopAim(), open()) : aim());
  $('.fb-x').onclick = () => { pop.hidden = true; };
  $('.fb-aim').onclick = aim;
  $('.fb-send').onclick = async () => {
    const note = $('textarea').value.trim();
    if (note.length < 3) { $('.fb-status').textContent = 'Say what should change.'; return; }
    const ctx = context();
    const headers = { 'content-type': 'application/json' };
    const key = read(KEY, ''); if (key) headers['x-jared-admin'] = key;
    $('.fb-status').textContent = 'Sending…';
    try {
      const res = await fetch(`${api}/boot-feedback`, { method: 'POST', headers, body: JSON.stringify({ note, target, ...ctx, promote: $('.fb-promote input').checked, page: location.pathname + location.search }) });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || res.status);
      write(MINE, [{ id: out.id, note, at: out.at }, ...read(MINE, [])].slice(0, 20));
      $('textarea').value = ''; target = null; $('.fb-promote input').checked = false;
      $('.fb-status').textContent = out.trusted ? 'Sent. Jared\'s builder will pick it up and show the result here.' : 'Sent and kept.';
      renderMine();
    } catch (error) { $('.fb-status').textContent = `Not sent: ${error.message}`; }
  };

  async function renderMine() {
    const mine = read(MINE, []).slice(0, 6), list = $('.fb-mine');
    list.replaceChildren(...mine.map(m => { const li = document.createElement('li'); li.dataset.id = m.id;
      const when = document.createElement('span'); when.className = 'fb-ago'; when.textContent = ago(m.at); when.title = m.at ? new Date(m.at).toLocaleString() : '';
      li.append(when, m.note.slice(0, 80)); return li; }));
    for (const m of mine) {
      try {
        const e = await (await fetch(`${api}/boot-feedback?id=${encodeURIComponent(m.id)}`)).json();
        const li = list.querySelector(`[data-id="${CSS.escape(m.id)}"]`); if (!li || !e.status) continue;
        const tag = document.createElement('span'); tag.className = `fb-st fb-${e.status}`; tag.textContent = e.status;
        li.prepend(tag);
        if (e.result && e.result.pr) { const a = document.createElement('a'); a.href = e.result.pr; a.target = '_blank'; a.textContent = ' PR'; li.append(a); }
        if (e.result && e.result.say) li.title = e.result.say;
      } catch {}
    }
  }
  return { aim };
}
