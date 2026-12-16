// Seesay's own parts, in Jared's library (Mike, 2026-11-28: "There are some customized components in
// Howard's app, and they would have to be made part of the library so we could pull them in").
// Each one is a DOM version of a Seesay React Native component (eldrgeek/seesay components/ and screens/),
// with its look taken from lib/theme.ts: the Modified Fitzgerald Key colours, the sea-green brand.
// In Play and Try the board talks: a tap adds the word to the sentence strip and says it aloud.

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

// Modified Fitzgerald Key, as in seesay lib/theme.ts.
export const FITZGERALD = {
  people: '#F6D447', verbs: '#7BC67E', describing: '#7DB3EC', nouns: '#F7A457',
  social: '#F29AC6', misc: '#FFFFFF', phrases: '#B9A3E3'
};
const inkFor = (bg) => {
  const m = /^#([0-9a-f]{6})$/i.exec(bg || '');
  if (!m) return '#1B2220';
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.5 ? '#FFFFFF' : '#1B2220';
};
const picture = (symbol, size, extra = {}) => {
  if (!symbol) return null;
  if (symbol.startsWith('<svg')) return el('img', { class: 'ss-pic', alt: '', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(symbol)}`, style: { width: `${size}px`, height: `${size}px`, ...extra } });
  if (/^(data:|https?:|\/)|\.(svg|png|jpe?g|webp)$/i.test(symbol)) return el('img', { class: 'ss-pic', alt: '', src: symbol, style: { width: `${size}px`, height: `${size}px`, objectFit: 'contain', ...extra } });
  return el('span', { class: 'ss-emoji', text: symbol, style: { fontSize: `${size * 0.8}px`, lineHeight: `${size}px`, ...extra } });
};

// The sentence the learner is building, shared by every board and strip on the stage.
const sentence = [];
const live = (ctx) => ctx.mode === 'play' || ctx.mode === 'try';
function speak(text) {
  try { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice here */ }
}
function redrawStrips() {
  for (const box of document.querySelectorAll('.ss-strip-words')) fillStrip(box);
}
function fillStrip(box) {
  box.replaceChildren(...(sentence.length ? sentence.map(w => el('span', { class: 'ss-chip', style: { background: w.color, color: inkFor(w.color) }, text: w.word }))
    : [el('span', { class: 'ss-strip-hint', text: box.dataset.hint || 'Tap words to make a sentence' })]));
}
export function say(word, color = '#FFFFFF') { sentence.push({ word, color }); speak(word); redrawStrips(); }

export const SEESAY = {
  aaccell: {
    type: 'aaccell', kind: 'block',
    about: "A Seesay talking button. props: word (what it says), label (what it shows, if different), category (people | verbs | describing | nouns | social | misc | phrases: sets the Fitzgerald colour), color (overrides it), symbol (an SVG, a picture URL or an emoji; none shows the word big), size (px, default 96), hidden (true keeps its slot empty). In Play it adds its word to the sentence strip and says it.",
    props: { word: 'word', category: 'nouns', size: 96 },
    render(node, ctx) {
      const p = node.props || {};
      const size = p.size || 96;
      if (p.hidden && ctx.mode !== 'edit') return el('div', { class: 'ss-slot', style: { width: `${size}px`, height: `${size}px` } });
      const bg = p.color || FITZGERALD[p.category] || '#D9D9D9';
      const label = p.label || p.word || '';
      const cell = el('button', { class: 'ss-cell', type: 'button', 'aria-label': label, style: { width: `${size}px`, height: `${size}px`, background: bg, color: inkFor(bg), borderRadius: `${Math.max(10, size * 0.1)}px`, opacity: p.hidden ? 0.35 : 1 } });
      if (p.symbol) cell.append(picture(p.symbol, size * 0.6), el('span', { class: 'ss-label', text: label, style: { fontSize: `${Math.max(12, Math.min(20, size * 0.15))}px` } }));
      else cell.append(el('span', { class: 'ss-word', text: label, style: { fontSize: `${Math.min(size * 0.24, (size * 1.5) / Math.max(3, label.length))}px` } }));
      if (live(ctx)) cell.addEventListener('click', () => say(p.word || label, bg));
      return cell;
    }
  },

  aacgrid: {
    type: 'aacgrid', kind: 'container',
    about: "Seesay's fixed board grid: its aaccell children in rows. props: columns (default 6), gap (px, default 8). Removing a word should hide it (hidden: true) so no other button moves.",
    props: { columns: 6, gap: 8 },
    render(node, ctx) {
      const p = node.props || {};
      const box = el('div', { class: 'ss-grid', style: { gridTemplateColumns: `repeat(${p.columns || 6}, max-content)`, gap: `${p.gap ?? 8}px` } });
      ctx.children(node, box);
      return box;
    }
  },

  sentencestrip: {
    type: 'sentencestrip', kind: 'block',
    about: "Seesay's sentence strip: the words tapped so far, with Speak, Back and Clear. props: hint (shown while empty). In Play it is live.",
    props: { hint: 'Tap words to make a sentence' },
    render(node, ctx) {
      const p = node.props || {};
      const words = el('div', { class: 'ss-strip-words', 'data-hint': p.hint || '' });
      fillStrip(words);
      const btn = (text, title, fn) => { const b = el('button', { class: 'ss-strip-btn', type: 'button', title, text }); if (live(ctx)) b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
      return el('div', { class: 'ss-strip' }, words,
        btn('⌫', 'Back', () => { sentence.pop(); redrawStrips(); }),
        btn('✕', 'Clear', () => { sentence.length = 0; redrawStrips(); }),
        btn('🔊 Speak', 'Say the sentence', () => speak(sentence.map(w => w.word).join(' '))));
    }
  },

  sshero: {
    type: 'sshero', kind: 'container',
    about: "Seesay's green welcome panel. props: title, text. Children (usually buttons) sit in a row under the words.",
    props: { title: 'Photo to talk, in seconds.', text: '' },
    render(node, ctx) {
      const p = node.props || {};
      const row = el('div', { class: 'ss-hero-row' });
      ctx.children(node, row);
      return el('div', { class: 'ss-hero' },
        el('div', { class: 'ss-hero-stripes' }, ...['#F6D447', '#7BC67E', '#7DB3EC', '#F7A457', '#F29AC6'].map(c => el('i', { style: { background: c } }))),
        el('div', { class: 'ss-hero-title', text: p.title || '' }),
        p.text ? el('div', { class: 'ss-hero-text', text: p.text }) : null, row);
    }
  },

  sscard: {
    type: 'sscard', kind: 'container',
    about: "Seesay's white rounded card. props: title, text, badge (a short mark in the round icon, like V'H or 📷). Children (buttons, a row of things) go under the words.",
    props: { title: 'Card', text: '' },
    render(node, ctx) {
      const p = node.props || {};
      const kids = el('div', { class: 'ss-card-kids' });
      ctx.children(node, kids);
      return el('div', { class: 'ss-card' },
        el('div', { class: 'ss-card-head' },
          p.badge ? el('div', { class: 'ss-badge', text: p.badge }) : null,
          el('div', {}, el('div', { class: 'ss-card-title', text: p.title || '' }), p.text ? el('div', { class: 'ss-card-text', text: p.text }) : null)),
        kids.childElementCount ? kids : null);
    }
  },

  boardcard: {
    type: 'boardcard', kind: 'block',
    about: "A board on Seesay's home screen: a preview of its button colours, its title and word count. props: title, words (count), colors (list of button colours for the preview), lang (shown when not English). Give it on.click to open the board.",
    props: { title: 'Board', words: 24, colors: [] },
    render(node) {
      const p = node.props || {};
      const colors = (p.colors && p.colors.length ? p.colors : Object.values(FITZGERALD)).slice(0, 12);
      return el('div', { class: 'ss-board' },
        el('div', { class: 'ss-board-prev' }, ...colors.map(c => el('i', { style: { background: c } }))),
        el('div', { class: 'ss-board-foot' }, el('div', { class: 'ss-card-title', text: p.title || '' }), el('div', { class: 'ss-card-text', text: `${p.words ?? 0} words${p.lang && p.lang !== 'en' ? ` · ${p.lang.toUpperCase()}` : ''}` })));
    }
  },

  psfladder: {
    type: 'psfladder', kind: 'block',
    about: "Howard Shane's Progressive Symbol Fading for one word: the stages side by side, the learner's stage marked. Five by default (photo, background removed, realistic, flat colour, simple symbol), as Seesay v2; levels: 6 adds the line drawing. props: word, symbol (the simple symbol), photo (a picture or emoji for the early stages), stage (photo | cutout | realistic | flat | symbol | line), levels (5 | 6). In Play a tap on a stage moves the learner there and says the word.",
    props: { word: 'apple', stage: 'flat', levels: 5 },
    render(node, ctx) {
      const p = node.props || {};
      const all = [['photo', 'Photo'], ['cutout', 'Background removed'], ['realistic', 'Realistic'], ['flat', 'Flat colour'], ['symbol', 'Simple symbol'], ['line', 'Line drawing']];
      const stages = Number(p.levels) === 6 ? all : all.slice(0, 5);
      const look = { photo: { background: '#cfd8c6' }, cutout: {}, realistic: { filter: 'saturate(1.2)' }, flat: { filter: 'saturate(1.6) contrast(1.2)' }, symbol: {}, line: { filter: 'grayscale(1) contrast(3) brightness(1.15)' } };
      const box = el('div', { class: 'ss-psf' });
      stages.forEach(([id, name], i) => {
        const pic = id === 'symbol' || id === 'line' ? (p.symbol || p.photo) : (p.photo || p.symbol);
        const tile = el('button', { class: `ss-psf-tile${p.stage === id ? ' on' : ''}`, type: 'button' },
          el('div', { class: 'ss-psf-pic', style: id === 'photo' ? look.photo : {} }, picture(pic, 84, id === 'photo' ? {} : look[id])),
          el('div', { class: 'ss-psf-n', text: `${i + 1}. ${name}` }));
        if (live(ctx)) tile.addEventListener('click', () => { box.querySelectorAll('.on').forEach(t => t.classList.remove('on')); tile.classList.add('on'); speak(p.word || ''); });
        box.append(tile);
      });
      return box;
    }
  },
  ssmode: {
    type: 'ssmode', kind: 'block',
    about: "One of Seesay's four big home buttons (v2, Howard Shane 11-27): a light colour tile with a round icon, a big title and a short help line. props: title, help, icon (an emoji or picture), color (the tile colour; Seesay uses #F7A457 I want that, #7DB3EC That's a, #7BC67E fading, #F6D447 saved photos), dim (true fades it out, as while choosing how saved photos speak), w, h. Give it on.click to open its screen.",
    props: { title: 'I want that', help: 'Camera: ask for it', icon: '📷', color: '#F7A457', w: 460, h: 300 },
    render(node) {
      const p = node.props || {};
      return el('div', { class: 'ss-mode', role: 'button', 'aria-label': p.title || '', style: { background: p.color || '#F7A457', opacity: p.dim ? 0.25 : 1, width: `${p.w || 460}px`, height: `${p.h || 290}px` } },
        el('div', { class: 'ss-mode-icon' }, picture(p.icon || '📷', 30)),
        el('div', {}, el('div', { class: 'ss-mode-title', text: p.title || '' }), el('div', { class: 'ss-mode-help', text: p.help || '' })));
    }
  },

  livecamera: {
    type: 'livecamera', kind: 'block',
    about: "Seesay's learner camera (v2): the live camera fills the screen, a plain back arrow sits top left, and what the app recognised shows small in the bottom-right corner so it does not distract the learner. props: mode (want | thats), word (what it sees, such as cup), symbol (its picture), shown (true shows the corner confirmation), hold (true: hold-still mode, the camera answers after holding still), h. In Play a tap on the camera stands for pointing it at the thing: the corner appears and it says \"I want the cup\" or \"That's a cup\". Give the back arrow's part on.click via a separate button.",
    props: { mode: 'want', word: 'cup', symbol: '', shown: false, hold: true, h: 640 },
    render(node, ctx) {
      const p = node.props || {};
      const phrase = p.mode === 'thats' ? `That’s a ${p.word || ''}` : `I want the ${p.word || ''}`;
      const corner = el('div', { class: 'ss-cam-corner', style: { display: p.shown ? 'flex' : 'none' } }, picture(p.symbol || '🥤', 56), el('div', { class: 'ss-cam-word', text: p.word || '' }));
      const cam = el('div', { class: 'ss-cam', style: { height: `${p.h || 640}px` } },
        el('div', { class: 'ss-cam-aim' }),
        el('div', { class: 'ss-cam-hint', text: p.hold ? 'Hold the camera still on it' : 'Touch what you want' }),
        corner);
      if (live(ctx)) cam.addEventListener('click', () => { corner.style.display = 'flex'; speak(phrase); });
      return cam;
    }
  },

  savedphoto: {
    type: 'savedphoto', kind: 'block',
    about: "One thing on Seesay's Saved photos board: the learner's own photo of it, faded to the board's level, with its word under it. props: word, photo (a picture or emoji), mode (want | thats: what a tap says), size (px, default 150), editing (true shows the drag handle and the delete mark). In Play a tap says \"I want the apple\" or \"That's an apple\".",
    props: { word: 'apple', photo: '🍎', mode: 'want', size: 150 },
    render(node, ctx) {
      const p = node.props || {};
      const size = p.size || 150;
      const word = p.word || '';
      const art = /^[aeiou]/i.test(word) ? 'an' : 'a';
      const phrase = p.mode === 'thats' ? `That’s ${art} ${word}` : `I want the ${word}`;
      const tile = el('button', { class: 'ss-saved', type: 'button', 'aria-label': word, style: { width: `${size}px` } },
        el('div', { class: 'ss-saved-pic', style: { height: `${size - 10}px` } }, picture(p.photo || '🍎', size * 0.62)),
        el('div', { class: 'ss-saved-word', text: word }),
        p.editing ? el('span', { class: 'ss-saved-del', text: '✕' }) : null,
        p.editing ? el('span', { class: 'ss-saved-drag', text: '⠿' }) : null);
      if (live(ctx) && !p.editing) tile.addEventListener('click', () => say(phrase, '#F6D447'));
      return tile;
    }
  }
};
