// Add a browser extension, any extension, with a practice run first. DOM only, no build step: a plain
// page, a SOMA app or Jared can import it.
//
// Mike, 2026-11-28: "generalize the flow that we use to install SOMA Guide as part of SOMA Rooms so
// that we can use it for any extension. Of course, we can only tell that one of our extensions is
// installed. But we can use the practice flow to help people." The top goal is helping people who
// are new to computers and AI make good use of both, so every screen asks for one thing, in plain
// words, with big buttons.
//
// Prior art, followed here:
//   - soma-rooms server/src/setup.js: the setup script. Each step has a done-check made of signals the
//     page can really test, and a step whose check already passes is skipped. Same shape here.
//   - soma-rooms packages/guide-extension/src/room-bridge.js: how a page sees one of our extensions.
//     The page posts { source: 'soma-room', type: 'ping' }; the Guide answers { source: 'soma-guide',
//     type: 'hello', version }. The bridge runs only on the sites in its origins.json.
//   - soma-jared boot/docs/store-install.json: the Jared design of the SOMA Guide install (ask if they
//     know how, show me, the store's safety box, Add extension), and Jared's Rehearse rules: no arrow
//     at first; it appears after 8 s, after two wrong clicks, or on Show me.
//
// What a page can and cannot know:
//   - Our own extensions answer a hello, so the page sees them arrive and moves on by itself.
//   - Any other extension is invisible to a web page (Chrome hides the list on purpose). The person
//     tells us, and a check step makes that answer reliable: "click the puzzle piece; is it there?"
//     A "no" goes back to the store with the practice offered again.
//   - Nobody can see the Web Store page or Chrome's own Add box, so practice is how we teach those:
//     a pretend store and pretend boxes, drawn here, where nothing is installed and mistakes are free.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-28, Jared Forge thread "Generalize extension install flow".

// ---- the extensions we know ----

const SOMA_GUIDE_ORIGINS = [
  'https://vps.mike-wolf.com', 'https://vpsmikewolf.duckdns.org', 'https://somastudios.ai', 'https://*.somastudios.ai',
  'https://community-seed.netlify.app', 'https://playmaker-mw.netlify.app', 'https://frontrowtheater.netlify.app'
];

export const KNOWN_EXTENSIONS = Object.freeze({
  'soma-guide': {
    id: 'soma-guide', name: 'SOMA Guide', maker: 'somastudios.ai', ours: true,
    storeUrl: 'https://chromewebstore.google.com/detail/odllmfmcgajeofmfjjbffodhaljfdmbk',
    can: 'Read and change your data on vps.mike-wolf.com', caution: true,
    what: 'a small helper that shows you where to click',
    // room-bridge.js: answers a ping on the sites in soma-rooms packages/guide-extension/origins.json.
    detect: { kind: 'bridge', ping: { source: 'soma-room', type: 'ping' }, answer: 'soma-guide', origins: SOMA_GUIDE_ORIGINS }
  },
  yeshie: {
    id: 'yeshie', name: 'Yeshie', maker: 'mike-wolf.com', ours: true,
    // Not in the store yet (yeshie packages/extension/store/README.md); the store link goes here once it is.
    storeUrl: null,
    can: 'Read and change all your data on all websites', caution: true,
    what: 'a helper that can do steps on websites for you',
    // NEEDS CODE (yeshie): a hello that answers a page, either a bridge like SOMA Guide's or
    // externally_connectable + onMessageExternal. The 2026-11-17 store review removed the old page
    // bridge (it let any page drive Yeshie); a hello must answer with its version and do nothing else.
    detect: null
  }
});

/** One extension's description, from a known id or from fields: name, storeUrl, maker, can, caution, ours, detect, pin. */
export function extensionSpec(input) {
  const given = Object.fromEntries(Object.entries(typeof input === 'object' && input ? input : {}).filter(([, v]) => v !== undefined && v !== ''));
  const base = typeof input === 'string' ? KNOWN_EXTENSIONS[input] || { name: input } : { ...(KNOWN_EXTENSIONS[given.id] || {}), ...given };
  const name = String(base.name || 'the extension').slice(0, 60);
  return {
    id: base.id || slug(name), name, maker: base.maker || '', what: base.what || '',
    storeUrl: safeStoreUrl(base.storeUrl), can: base.can || 'Read and change your data on some websites',
    caution: Boolean(base.caution), ours: Boolean(base.ours), pin: base.pin !== false,
    detect: base.ours && base.detect ? base.detect : null
  };
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'extension';

/** Only a Chrome Web Store address may be opened as "the store", so a typo or a pasted link can't send someone elsewhere. */
export function safeStoreUrl(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && (u.hostname === 'chromewebstore.google.com' || u.hostname === 'chrome.google.com') ? u.href : null;
  } catch { return null; }
}

/** Can this page see the extension arrive? Only our own, only where its hello runs. */
export function canDetect(spec, origin = globalThis.location?.origin || '') {
  const d = spec.detect;
  if (!spec.ours || !d) return false;
  if (!d.origins) return true;
  return d.origins.some((o) => o.includes('*.') ? origin.startsWith('https://') && origin.endsWith(o.split('*')[1]) : o === origin);
}

/**
 * Ask whether our extension is in. Resolves { installed: true, version } when it answers,
 * { installed: false } when it doesn't, and null when this page can't tell.
 */
export function detectExtension(spec, { win = globalThis.window, timeoutMs = 1200 } = {}) {
  if (!win || !canDetect(spec, win.location?.origin)) return Promise.resolve(null);
  const d = spec.detect;
  return new Promise((resolve) => {
    const done = (v) => { win.removeEventListener('message', hear); clearTimeout(t); resolve(v); };
    const hear = (e) => {
      const m = e.data;
      if (e.source === win && m && m.source === d.answer && (m.type === 'hello' || m.type === 'status')) done({ installed: true, version: String(m.version || '') });
    };
    const t = setTimeout(() => done({ installed: false }), timeoutMs);
    win.addEventListener('message', hear);
    win.postMessage(d.ping, win.location.origin);
  });
}

/** Keep asking until our extension answers (a just-added extension starts on pages loaded after it). */
export function watchExtension(spec, onFound, { win = globalThis.window, everyMs = 2000 } = {}) {
  let stopped = false; let timer = null;
  const tick = async () => {
    if (stopped) return;
    const r = await detectExtension(spec, { win });
    if (stopped) return;
    if (r?.installed) return onFound(r);
    if (r === null) return; // this page can't tell: the person says
    timer = setTimeout(tick, everyMs);
  };
  tick();
  return () => { stopped = true; clearTimeout(timer); };
}

// ---- the steps ----

// Signals, as the page knows them:
//   chromium   the browser takes Chrome Web Store extensions (Chrome, Edge, Brave ...)
//   mobile     a phone or tablet: extensions don't work there
//   knows      '' (not asked), 'yes' (has added one before), 'no' (wants to practice)
//   practiced  finished the practice run;   skipPractice  chose to go straight on
//   storeOpen  pressed Open the store
//   detected   our extension answered (only ours, only where its hello runs)
//   saidIn     the person pressed "It's in"
//   seesIt     the person found it under the puzzle piece
//   pinned     the person pinned it
//   waited     seconds on the current step (for the offer of help)

export const INSTALL_STEPS = [
  { id: 'browser', title: 'Open this in Chrome',
    do: () => 'Open this page in Google Chrome.',
    why: 'Extensions come from the Chrome Web Store, and this browser can\'t use them.',
    needs: (s) => !s.chromium, done: (s) => s.chromium },
  { id: 'ask', title: 'Ask if they know how',
    do: (x) => `Have you added an extension to Chrome before?`,
    why: (x) => `${x.name} is ${x.what || 'an extension'}: a small add-on for Chrome.`,
    needs: (s, x) => !installed(s, x), done: (s) => s.knows !== '' },
  { id: 'practice', title: 'Practice in a pretend store',
    do: () => 'Let\'s practice first. This store is pretend, so nothing gets installed.',
    why: 'Click the way you will in the real store. If you get stuck, a yellow arrow shows you.',
    needs: (s, x) => s.knows === 'no' && !installed(s, x), done: (s) => s.practiced || s.skipPractice },
  { id: 'open', title: 'Open the store',
    do: (x) => `Press Open the store. It opens ${x.name}'s page in a new tab.`,
    needs: (s, x) => !!x.storeUrl && !installed(s, x), done: (s, x) => s.storeOpen || installed(s, x) },
  { id: 'add', title: 'Add it to Chrome',
    do: (x) => `In the store, press Add to Chrome${x.caution ? ', then Continue to install' : ''}, then Add extension.`,
    why: (x, s, o) => o.detectable ? 'I\'ll notice as soon as it\'s in.' : 'When it\'s in, come back here and press It\'s in.',
    needs: (s, x) => !!x.storeUrl, done: (s, x) => installed(s, x) },
  { id: 'check', title: 'Find it under the puzzle piece',
    do: (x) => `Click the puzzle piece at the top right of Chrome. Is ${x.name} in the list?`,
    why: 'This page can\'t see your extensions, so we check together.',
    needs: (s, x, o) => !o.detectable && !!x.storeUrl, done: (s, x, o) => s.seesIt || (o.detectable && s.detected) },
  { id: 'pin', title: 'Pin it',
    do: (x) => `In that list, click the pin next to ${x.name}. Now it stays at the top right, where you can find it.`,
    needs: (s, x) => x.pin && !!x.storeUrl, done: (s) => s.pinned },
  { id: 'nostore', title: 'Not in the store yet',
    do: (x) => `${x.name} isn't in the Chrome Web Store yet.`,
    why: 'You know the clicks now. The person who invited you will send it when it is ready.',
    needs: (s, x) => !x.storeUrl && !installed(s, x), done: (s) => s.finished },
  { id: 'done', title: 'It\'s in',
    do: (x) => `${x.name} is in. Nice work.`,
    needs: (s, x) => !!x.storeUrl || installed(s, x), done: (s) => s.finished }
];

const installed = (s, x, o = {}) => (x.ours && s.detected) || s.saidIn;

/** Only the signals the steps know, with the types they expect. */
export function cleanSignals(raw = {}) {
  const s = {};
  for (const k of ['chromium', 'mobile', 'practiced', 'skipPractice', 'storeOpen', 'detected', 'saidIn', 'seesIt', 'pinned', 'finished']) s[k] = Boolean(raw[k]);
  s.knows = raw.knows === 'yes' || raw.knows === 'no' ? raw.knows : '';
  s.waited = Math.max(0, Number(raw.waited) || 0);
  return s;
}

/** Each step's state ('done', 'now', 'next' or 'skip'), and the current one with its words. */
export function installState(specIn, raw, opts = {}) {
  const x = extensionSpec(specIn);
  const s = cleanSignals(raw);
  if (s.mobile) return { active: false, current: null, steps: [], complete: false, reason: 'Extensions work on a computer, not on a phone or tablet.' };
  const o = { detectable: opts.detectable ?? false };
  let current = null;
  const steps = INSTALL_STEPS.map((st) => {
    if (!st.needs(s, x, o)) return { id: st.id, title: st.title, state: 'skip' };
    if (!current && !st.done(s, x, o)) { current = st; return { id: st.id, title: st.title, state: 'now' }; }
    return { id: st.id, title: st.title, state: current ? 'next' : 'done' };
  });
  const val = (v) => (typeof v === 'function' ? v(x, s, o) : v || '');
  // Waiting on the store too long: offer the practice (Mike's onboarding v2: help after 90 s).
  const offerPractice = current?.id === 'add' && !s.practiced && s.waited >= 90;
  return {
    active: true, spec: x, signals: s, detectable: o.detectable,
    current: current ? { id: current.id, title: current.title, do: val(current.do), why: val(current.why), offerPractice } : null,
    steps, complete: !current
  };
}

/** Move the signals on from a press on one of the flow's buttons. */
export function press(raw, what) {
  const s = { ...cleanSignals(raw), waited: 0 };
  switch (what) {
    case 'knows-yes': s.knows = 'yes'; break;
    case 'knows-no': s.knows = 'no'; break;
    case 'skip-practice': s.skipPractice = true; break;
    case 'practiced': s.practiced = true; break;
    case 'practice-again': s.knows = 'no'; s.practiced = false; s.skipPractice = false; break;
    case 'open-store': s.storeOpen = true; break;
    case 'said-in': s.saidIn = true; break;
    case 'sees-it': s.seesIt = true; break;
    // Not under the puzzle piece: it didn't go in. Back to the store, with the practice offered.
    case 'not-there': s.saidIn = false; s.seesIt = false; s.storeOpen = false; s.knows = 'no'; s.practiced = false; s.skipPractice = false; break;
    case 'pinned': s.pinned = true; break;
    case 'finish': s.finished = true; break;
    default: break;
  }
  return s;
}

// ---- the practice run: a pretend store and Chrome's boxes ----

// Each screen waits for one click. The arrow shows after 8 s, after two wrong clicks, or on Show me.
export const HINT_AFTER_MS = 8000;
const PRACTICE_SCREENS = [
  { id: 'listing', want: 'add', say: (x) => `This is ${x.name}'s page in the store. Press the blue Add to Chrome button.` },
  { id: 'caution', want: 'continue', only: (x) => x.caution, say: () => 'Chrome asks if you are sure. Press Continue to install.' },
  { id: 'adding', want: 'add-ext', say: (x) => `A box drops down from the top: Add "${x.name}"? Press Add extension.` },
  { id: 'puzzle', want: 'puzzle', say: () => 'It\'s in. Now find it: click the puzzle piece at the top right.' },
  { id: 'menu', want: 'pin', say: (x) => `Here are your extensions. Click the pin next to ${x.name}.` },
  { id: 'done', want: null, say: (x) => `That's it. ${x.name}'s button now stays at the top right.` }
];

export function practiceState(specIn, now = Date.now()) {
  const x = extensionSpec(specIn);
  return { spec: x, screens: PRACTICE_SCREENS.filter((p) => !p.only || p.only(x)).map((p) => p.id), at: 0, since: now, started: now, wrong: 0, wrongHere: 0, hints: 0, hinting: false, ended: null };
}

export const practiceScreen = (p) => PRACTICE_SCREENS.find((s) => s.id === p.screens[p.at]);

/** A click on a pretend control (or 'show-me', or 'tick' to let time pass). Returns a new state. */
export function practiceClick(p, target, now = Date.now()) {
  if (p.ended) return p;
  const scr = practiceScreen(p);
  const q = { ...p };
  if (target === 'show-me') { if (!q.hinting) q.hints++; q.hinting = true; return q; }
  if (target === 'tick') { if (!q.hinting && now - q.since >= HINT_AFTER_MS) { q.hinting = true; q.hints++; } return q; }
  if (target === scr.want) {
    q.at++; q.since = now; q.wrongHere = 0; q.hinting = false;
    if (practiceScreen(q).id === 'done') q.ended = { seconds: Math.round((now - q.started) / 1000), hints: q.hints, extra: q.wrong };
    return q;
  }
  q.wrong++; q.wrongHere++;
  if (q.wrongHere >= 2 && !q.hinting) { q.hinting = true; q.hints++; }
  return q;
}

// ---- drawing ----

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

const CSS = `
.xi{font:17px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f2330;display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap}
.xi-card{box-sizing:border-box;background:#fff;border:2px solid #7c5cff;border-radius:16px;padding:20px 22px;width:360px;max-width:100%;box-shadow:0 6px 24px #0002}
.xi-card h2{font-size:22px;line-height:1.3;margin:0 0 8px}.xi-why{color:#4a5060;margin:0 0 14px}
.xi-btns{display:flex;flex-wrap:wrap;gap:10px}.xi-btn{font:inherit;font-weight:650;border-radius:12px;border:2px solid #7c5cff;padding:12px 18px;cursor:pointer;background:#7c5cff;color:#fff}
.xi-btn.xi-2{background:#fff;color:#5b3fd6}.xi-btn:focus-visible{outline:3px solid #f5c400;outline-offset:2px}
.xi-steps{display:flex;gap:6px;margin:0 0 12px;padding:0;list-style:none}.xi-steps li{height:6px;flex:1;border-radius:3px;background:#e3e0f5}
.xi-steps li.done{background:#7c5cff}.xi-steps li.now{background:#f5c400}
.xi-store{position:relative;width:560px;max-width:100%;min-height:380px;background:#fff;border:1px solid #c9cdd6;border-radius:12px;overflow:hidden;box-shadow:0 6px 24px #0002}
.xi-chrome{display:flex;align-items:center;gap:8px;background:#dee1e6;padding:8px 10px;font-size:13px;color:#3c4043}
.xi-addr{flex:1;background:#fff;border-radius:14px;padding:4px 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xi-puzzle{font-size:18px;background:none;border:0;cursor:pointer;padding:2px 6px;border-radius:6px}.xi-pinned{font-size:12px;background:#7c5cff;color:#fff;border-radius:6px;padding:2px 6px}
.xi-practice{position:absolute;top:44px;right:10px;background:#fff4c2;color:#5a4a00;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:650}
.xi-listing{display:flex;justify-content:space-between;align-items:center;padding:22px}.xi-name{font-size:24px;font-weight:700}.xi-by{color:#5f6368;font-size:14px}
.xi-add{font:inherit;font-weight:650;background:#1a73e8;color:#fff;border:0;border-radius:20px;padding:10px 20px;cursor:pointer}
.xi-shots{margin:0 22px;height:150px;border-radius:8px;background:repeating-linear-gradient(45deg,#eef0f4 0 12px,#e5e8ee 12px 24px)}
.xi-scrim{position:absolute;inset:36px 0 0;background:#0004;display:flex;justify-content:center}
.xi-box{background:#fff;border-radius:12px;box-shadow:0 8px 30px #0006;padding:18px 20px;width:380px;height:max-content;margin-top:60px}.xi-box.xi-top{margin-top:4px}
.xi-box b{display:block;font-size:17px}.xi-box p{color:#5f6368;margin:8px 0 14px;font-size:14px}.xi-row{display:flex;gap:8px;justify-content:flex-end}
.xi-plain{font:inherit;font-size:14px;border:1px solid #dadce0;background:#fff;color:#1a73e8;border-radius:16px;padding:6px 14px;cursor:pointer}.xi-blue{font:inherit;font-size:14px;border:0;background:#1a73e8;color:#fff;border-radius:16px;padding:6px 14px;cursor:pointer}
.xi-menu{position:absolute;top:40px;right:8px;background:#fff;border-radius:10px;box-shadow:0 6px 22px #0005;width:260px;padding:8px 0;font-size:14px}
.xi-menu div{display:flex;justify-content:space-between;align-items:center;padding:8px 14px}.xi-pin{background:none;border:0;font-size:16px;cursor:pointer;border-radius:6px;padding:2px 6px}
.xi-hint{outline:4px solid #f5c400!important;outline-offset:3px;animation:xi-pulse 1s ease-in-out infinite}
@keyframes xi-pulse{50%{outline-color:#ffe680}}
.xi-say{width:536px;max-width:100%;box-sizing:border-box;margin:0 0 10px;font-weight:600;padding:10px 12px;background:#f3f0ff;border-radius:10px;color:#2c2550}
.xi-score{padding:28px 22px;font-size:18px}
`;
let styled = false;
function style(doc = globalThis.document) {
  if (styled || !doc) return;
  styled = true;
  doc.head.append(h('style', { 'data-xi': '' }, CSS));
}

/** The pretend store and Chrome's boxes. `real` draws the same store without the practice tag or hints (Jared's stand-in for the real one). */
export function renderPractice({ practice: p, update, real = false, onDone }) {
  const x = p.spec; const scr = practiceScreen(p); const hint = (id) => (!real && p.hinting && scr.want === id ? 'xi-hint' : null);
  const click = (id) => (e) => { e.stopPropagation(); const q = practiceClick(p, id); Object.assign(p, q); update(); if (q.ended && onDone) onDone(q.ended); };
  const past = (id) => p.screens.indexOf(id) !== -1 && p.at > p.screens.indexOf(id);
  const isIn = past('adding');
  const top = h('div', { class: 'xi-chrome' },
    h('span', { class: 'xi-addr', text: x.storeUrl ? x.storeUrl.replace('https://', '') : `chromewebstore.google.com/detail/${x.id}` }),
    isIn && p.screens[p.at] === 'done' ? h('span', { class: 'xi-pinned', text: x.name }) : null,
    h('button', { class: ['xi-puzzle', hint('puzzle')].filter(Boolean).join(' '), title: 'Extensions', 'aria-label': 'Extensions (the puzzle piece)', onclick: click('puzzle'), text: '🧩' }));
  const page = h('div', { class: 'xi-store', onclick: click('miss') }, top,
    h('div', { class: 'xi-listing' },
      h('div', {}, h('div', { class: 'xi-name', text: x.name }), h('div', { class: 'xi-by', text: [x.maker, 'Extension'].filter(Boolean).join(' · ') })),
      isIn ? h('button', { class: 'xi-plain', text: 'Remove from Chrome' }) : h('button', { class: ['xi-add', hint('add')].filter(Boolean).join(' '), onclick: click('add'), text: 'Add to Chrome' })),
    h('div', { class: 'xi-shots', 'aria-hidden': 'true' }));
  if (!real) page.append(h('span', { class: 'xi-practice', text: 'Practice: nothing is installed' }));
  if (scr.id === 'caution') page.append(h('div', { class: 'xi-scrim' }, h('div', { class: 'xi-box' },
    h('b', { text: 'Proceed with caution' }), h('p', { text: 'This extension is not trusted by Enhanced Safe Browsing.' }),
    h('div', { class: 'xi-row' }, h('button', { class: 'xi-plain', onclick: click('cancel'), text: 'Cancel' }), h('button', { class: ['xi-blue', hint('continue')].filter(Boolean).join(' '), onclick: click('continue'), text: 'Continue to install' })))));
  if (scr.id === 'adding') page.append(h('div', { class: 'xi-scrim' }, h('div', { class: 'xi-box xi-top' },
    h('b', { text: `Add "${x.name}"?` }), h('p', { text: `It can: ${x.can}` }),
    h('div', { class: 'xi-row' }, h('button', { class: 'xi-plain', onclick: click('cancel'), text: 'Cancel' }), h('button', { class: ['xi-blue', hint('add-ext')].filter(Boolean).join(' '), onclick: click('add-ext'), text: 'Add extension' })))));
  if (scr.id === 'menu') page.append(h('div', { class: 'xi-menu' },
    h('div', {}, h('span', { text: x.name }), h('button', { class: ['xi-pin', hint('pin')].filter(Boolean).join(' '), 'aria-label': `Pin ${x.name}`, onclick: click('pin'), text: '📌' }))));
  if (scr.id === 'done' && !real) page.append(h('div', { class: 'xi-score', text: `Done in ${p.ended?.seconds ?? 0} seconds${p.ended?.hints ? `, with ${p.ended.hints} hint${p.ended.hints > 1 ? 's' : ''}` : ''}. You're ready for the real store.` }));
  // What to press, said under the store, where Chrome's pretend boxes can't cover it.
  const wrap = h('div', {}, !real && scr.id !== 'done' ? h('div', { class: 'xi-say', role: 'status', text: scr.say(x) }) : null, page);
  if (!real && scr.id !== 'done') wrap.append(h('div', { class: 'xi-btns', style: 'margin-top:10px' }, h('button', { class: 'xi-btn xi-2', onclick: click('show-me'), text: 'Show me' })));
  return wrap;
}

/** The helper card for the current step. `on(what)` gets one of press()'s names. */
export function renderCard({ state, on, practice = null }) {
  if (!state.active) return h('div', { class: 'xi-card' }, h('h2', { text: state.reason || '' }));
  const c = state.current; const x = state.spec;
  const shown = state.steps.filter((s) => s.state !== 'skip');
  const bar = h('ol', { class: 'xi-steps', 'aria-label': 'Steps' }, shown.map((s) => h('li', { class: s.state, title: s.title })));
  const btn = (label, what, second) => h('button', { class: `xi-btn${second ? ' xi-2' : ''}`, onclick: () => on(what), text: label });
  const buttons = {
    browser: [],
    ask: [btn('Yes, I know how', 'knows-yes'), btn('No, let me practice', 'knows-no', true)],
    practice: [practice?.ended ? btn('On to the real store', 'practiced') : btn('Skip the practice', 'skip-practice', true)],
    open: [btn('Open the store', 'open-store')],
    add: [state.detectable ? null : btn('It\'s in', 'said-in'), c?.offerPractice ? btn('Practice first', 'practice-again', true) : null, btn('Open the store again', 'open-store', true)],
    check: [btn(`Yes, I see ${x.name}`, 'sees-it'), btn('No, it isn\'t there', 'not-there', true)],
    pin: [btn('I pinned it', 'pinned'), btn('Skip', 'pinned', true)],
    nostore: [btn('Practice again', 'practice-again', true)],
    done: [btn('Next', 'finish')]
  }[c?.id] || [];
  return h('div', { class: 'xi-card', role: 'region', 'aria-label': `Add ${x.name}` }, bar,
    h('h2', { text: c ? c.do : `${x.name} is in.` }), c?.why ? h('p', { class: 'xi-why', text: c.why }) : null,
    h('div', { class: 'xi-btns' }, buttons));
}

/**
 * Put the whole flow into `host` for a real page:
 *   mountExtensionInstall(el, { ext: 'soma-guide', onDone: () => go('next') })
 *   mountExtensionInstall(el, { ext: { name: 'Dark Reader', storeUrl: 'https://chromewebstore.google.com/detail/...' } })
 * It watches for our own extensions where it can, opens the store in a new tab, and runs the practice
 * in place. Options: open(url), speak(text) (read each step aloud), onDone(signals), browser (signal overrides).
 * Returns { signals, redraw, destroy }.
 */
export function mountExtensionInstall(host, opts = {}) {
  style(host.ownerDocument);
  const spec = extensionSpec(opts.ext);
  const win = host.ownerDocument?.defaultView || globalThis.window;
  const ua = win?.navigator?.userAgent || '';
  const detectable = canDetect(spec, win?.location?.origin);
  let signals = cleanSignals({ chromium: /Chrome\//.test(ua) && !/Firefox|FxiOS/.test(ua), mobile: /Mobi|Android|iPhone|iPad/.test(ua), ...(opts.browser || {}) });
  let practice = null; let spokenFor = '';
  const open = opts.open || ((url) => win.open(url, '_blank', 'noopener'));
  const stopWatch = detectable ? watchExtension(spec, () => { signals = { ...signals, detected: true }; redraw(); }, { win }) : () => {};
  const tick = setInterval(() => {
    // Redraw only when something shows: the arrow appearing, or the offer of help (a redraw every
    // second would take the keyboard focus away from someone tabbing through the buttons).
    signals = { ...signals, waited: signals.waited + 1 };
    const was = practice?.hinting;
    if (practice) Object.assign(practice, practiceClick(practice, 'tick'));
    if ((practice && practice.hinting !== was) || signals.waited === 90) redraw();
  }, 1000);
  const on = (what) => {
    signals = press(signals, what);
    if (what === 'open-store' && spec.storeUrl) open(spec.storeUrl);
    if (what === 'finish' && opts.onDone) opts.onDone(signals);
    redraw();
  };
  function redraw() {
    const state = installState(spec, signals, { detectable });
    const now = state.current?.id;
    if (now === 'practice' && !practice) practice = practiceState(spec);
    if (now !== 'practice') practice = null;
    if (opts.speak && state.current && spokenFor !== now) { spokenFor = now; opts.speak(`${state.current.do} ${state.current.why || ''}`.trim()); }
    const kids = [renderCard({ state, on, practice })];
    if (practice) kids.push(renderPractice({ practice, update: redraw }));
    host.replaceChildren(h('div', { class: 'xi' }, kids));
  }
  redraw();
  return { get signals() { return signals; }, redraw, destroy() { stopWatch(); clearInterval(tick); host.replaceChildren(); } };
}

export { style as addInstallStyles };
