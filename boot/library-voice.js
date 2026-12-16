// Voice parts, in Jared's library (Mike, 2026-11-29: "We will need some new components for voice").
// They come from Seesay, where voice carries the app: words spoken aloud, a guide who speaks in Howard
// Shane's voice only the lines he approved in the SOMA Voice Booth, and a guided tour he narrates.
// They are SOMA parts, not Seesay's alone, so any design can use them:
//   voiceline     one line a named speaker says, with whose voice it plays in and why
//   voiceconsent  the speaker's voice switch as the booth reports it (on, off, couldn't check)
//   voicepicker   the listener's choice: natural or device voice, speed, a test line
//   narration     a narrated walk through the design: each step a caption, a spoken line, a spotlight on
//                 a part and, if it says so, a change of screen. It is the script that drives Jared for a
//                 narrated demo (seesay docs: Jared reviews a change by a demo with captions and voiceover).
//
// The voice rule, as Seesay keeps it (seesay docs/VIRTUAL-HOWARD.md): a line plays in a real person's
// voice only if that person approved that line and their switch is on right now. Otherwise it is a
// caption. Jared has no booth audio, so an approved line plays in the device voice and says it is a
// stand-in; an unapproved line is never voiced as the person, it shows as a caption.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-30, Jared Forge thread "Take Seesay from prototype to product".

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'style' && typeof value === 'object') { for (const [k, v] of Object.entries(value)) if (v != null) node.style[k] = v; }
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) if (kid != null) node.append(kid);
  return node;
};
const live = (ctx) => ctx.mode === 'play' || ctx.mode === 'try';

// The listener's voice settings, shared by every voice part on the stage (set by a voicepicker).
export const voicePrefs = { voice: 'natural', rate: 1 };
const LOCALE = { en: 'en-US', es: 'es-US' };

/** Say text in the device voice. Resolves when it ends (or at once when there is no voice). */
export function speakLine(text, { lang = 'en', rate = voicePrefs.rate } = {}) {
  return new Promise((resolve) => {
    try {
      if (typeof speechSynthesis === 'undefined' || !text) return resolve(false);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = LOCALE[lang] || lang;
      u.rate = Math.max(0.5, Math.min(2, Number(rate) || 1));
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { resolve(false); }
  });
}
export function stopSpeaking() { try { speechSynthesis.cancel(); } catch { /* none */ } }

/**
 * Who a line plays as. Pure, so a real app and the tests use the same rule.
 * voice: device | natural | approved. approved: the speaker approved this line. consent: on | off | unknown.
 */
export function voiceFor({ voice = 'device', approved = false, consent = 'on', speaker = '', fallback = 'device' } = {}) {
  if (voice === 'approved') {
    const whose = speaker ? `${speaker}’s` : 'their';
    if (approved && consent === 'on') return { plays: true, as: 'person', label: `${speaker ? `${speaker}’s` : 'Their'} approved voice (stand-in in Jared)` };
    const why = !approved ? `${speaker || 'The speaker'} hasn’t approved this line in ${whose} voice yet` : consent === 'off' ? `${speaker ? `${speaker}’s` : 'Their'} voice is switched off` : `Couldn’t check ${whose} consent`;
    // Never voiced as the person. The device voice may read it (it is plainly not them), or it stays a caption.
    return fallback === 'caption' ? { plays: false, as: 'caption', label: `Caption: ${why}` } : { plays: true, as: 'device', label: `Device voice: ${why}` };
  }
  return { plays: true, as: voice, label: voice === 'natural' ? 'Natural voice' : 'Device voice' };
}

/** How long a caption stays up when nothing is spoken: reading time, at least 2.5 s. */
export const readingMs = (text) => Math.max(2500, Math.round(String(text || '').length * 55));

const varName = (id) => `${String(id).replace(/[^\w]/g, '_')}_step`;

// One narration run per node, kept across redraws (the stage redraws on every click).
const runs = new Map();
const runFor = (id) => { if (!runs.has(id)) runs.set(id, { spoken: -1, timer: null, paused: false }); return runs.get(id); };

export const VOICE = {
  voiceline: {
    type: 'voiceline', kind: 'block',
    about: "One line a named speaker says, as a card with the words and a Read aloud button. props: text, speaker (name shown, such as Howard), title (a short heading, optional), voice (device | natural | approved: approved means the speaker's own voice, allowed only for a line they approved), approved (true when they approved this line in the SOMA Voice Booth), consent (on | off | unknown: their voice switch now), fallback (device | caption: what an approved-voice line does when it may not play as the person; default device), lang (en | es). An approved line whose speaker's switch is on plays (in Jared, in the device voice as a stand-in); any other approved-voice line is never voiced as the person: the device voice reads it, or it stays a caption.",
    props: { text: 'Hello.', speaker: 'Howard', voice: 'approved', approved: false, consent: 'on', fallback: 'device', lang: 'en' },
    render(node, ctx) {
      const p = node.props || {};
      const v = voiceFor(p);
      const btn = el('button', { class: 'vx-read', type: 'button', disabled: v.plays ? null : true, text: v.plays ? `🔊 Read aloud (${v.as === 'person' ? `${p.speaker || 'their'} voice` : v.as === 'natural' ? 'natural voice' : 'device voice'})` : 'Caption only' });
      if (live(ctx) && v.plays) btn.addEventListener('click', (e) => { e.stopPropagation(); speakLine(p.text, { lang: p.lang }); });
      return el('div', { class: `vx-line${v.plays ? '' : ' vx-caption'}` },
        el('div', { class: 'vx-line-head' }, el('div', { class: 'vx-line-title', text: p.title || p.speaker || '' }), btn),
        el('div', { class: 'vx-line-text', text: p.text || '' }),
        el('div', { class: 'vx-line-why', text: v.label }));
    }
  },

  voiceconsent: {
    type: 'voiceconsent', kind: 'block',
    about: "A person's voice switch as the SOMA Voice Booth reports it, as a small pill. props: speaker (name), state (on | off | unknown), approved (lines they approved), total (lines in the set). On: \"Howard's voice is on: 5 of 7 lines approved.\" Off: \"Howard switched his voice off.\" Unknown: \"Couldn't check Howard's consent, so his voice isn't played.\"",
    props: { speaker: 'Howard', state: 'unknown', approved: 0, total: 0 },
    render(node) {
      const p = node.props || {};
      const who = p.speaker || 'Their';
      const text = p.state === 'on' ? `${who}’s voice is on: ${p.approved ?? 0} of ${p.total ?? 0} lines approved.`
        : p.state === 'off' ? `${who} switched the voice off, so it isn’t played.`
        : `Couldn’t check ${who}’s consent, so the voice isn’t played.`;
      return el('div', { class: `vx-consent vx-${p.state || 'unknown'}` }, el('span', { class: 'vx-dot' }), el('span', { text }));
    }
  },

  voicepicker: {
    type: 'voicepicker', kind: 'block',
    about: "The listener's voice settings, as on a Settings screen: Natural voice or Device voice, a speed slider, and Test. props: voice (natural | device), rate (0.5 to 1.5), sample (the test line), lang. In Play the choice and speed apply to every voice part on the stage.",
    props: { voice: 'natural', rate: 1, sample: 'I want the apple.', lang: 'en' },
    render(node, ctx) {
      const p = node.props || {};
      if (!live(ctx)) { voicePrefs.voice = p.voice || 'natural'; voicePrefs.rate = Number(p.rate) || 1; }
      const opt = (value, label) => {
        const b = el('button', { class: `vx-seg${voicePrefs.voice === value ? ' on' : ''}`, type: 'button', 'aria-pressed': String(voicePrefs.voice === value), text: label });
        if (live(ctx)) b.addEventListener('click', (e) => { e.stopPropagation(); voicePrefs.voice = value; b.parentElement.querySelectorAll('.vx-seg').forEach(s => { s.classList.toggle('on', s === b); s.setAttribute('aria-pressed', String(s === b)); }); });
        return b;
      };
      const rate = el('input', { class: 'vx-rate', type: 'range', min: '0.5', max: '1.5', step: '0.05', value: String(voicePrefs.rate), 'aria-label': 'Speed' });
      const shown = el('span', { class: 'vx-rate-n', text: `${Number(voicePrefs.rate).toFixed(2)}×` });
      if (live(ctx)) rate.addEventListener('input', () => { voicePrefs.rate = Number(rate.value); shown.textContent = `${voicePrefs.rate.toFixed(2)}×`; });
      else rate.disabled = true;
      const test = el('button', { class: 'vx-read', type: 'button', text: '🔊 Test' });
      if (live(ctx)) test.addEventListener('click', (e) => { e.stopPropagation(); speakLine(p.sample || 'Hello.', { lang: p.lang }); });
      return el('div', { class: 'vx-picker' },
        el('div', { class: 'vx-picker-row' }, el('span', { class: 'vx-picker-label', text: 'Voice' }), el('div', { class: 'vx-segs' }, opt('natural', 'Natural voice'), opt('device', 'Device voice'))),
        el('div', { class: 'vx-picker-row' }, el('span', { class: 'vx-picker-label', text: 'Speed' }), rate, shown),
        el('div', { class: 'vx-picker-row' }, el('span', { class: 'vx-picker-help', text: 'Natural voice comes from the app’s server; with no network the device voice is used.' }), test));
    }
  },

  narration: {
    type: 'narration', kind: 'block',
    about: "A narrated walk through the design, shown as a caption bar at the bottom of its window with Next, Pause and Exit. props: steps (a list of { say: the words, spot: the id of the part to spotlight, set: variables to set first such as \"view=board\", voice: device | approved, approved: true when the speaker approved this line }), speaker (name over the caption), consent (on | off | unknown), fallback (caption | device: what a line does when it may not play in the speaker's voice; default caption, as Seesay's tour), label (shown before it starts), exit (variables set by Exit, default \"tour=off\"). Give it when (such as \"tour=on\") and a button that sets it. In Play each step sets its variables, spotlights its part, says its line (or holds the caption for reading time) and moves on by itself. It is the script for a narrated demo.",
    props: { speaker: 'Howard', consent: 'unknown', steps: [{ say: 'Hello. Let me show you around.', spot: '' }], exit: 'tour=off' },
    render(node, ctx) {
      const p = node.props || {};
      const steps = Array.isArray(p.steps) ? p.steps.filter(s => s && s.say) : [];
      const key = varName(node.id);
      const i = Math.max(0, Math.min(steps.length - 1, Number(ctx.vars?.[key]) || 0));
      const step = steps[i] || { say: '' };
      const v = voiceFor({ voice: step.voice || 'device', approved: step.approved, consent: p.consent, speaker: p.speaker, fallback: p.fallback || 'caption' });
      const bar = el('div', { class: 'vx-narr', role: 'status' },
        el('div', { class: 'vx-narr-why', text: `${live(ctx) ? 'WATCH' : `NARRATION · ${steps.length} steps`} · ${v.label} · ${i + 1} of ${steps.length}` }),
        el('div', { class: 'vx-narr-text', text: step.say }));
      const run = runFor(node.id);
      const go = (n) => {
        clearTimeout(run.timer); stopSpeaking();
        if (n >= steps.length) { run.spoken = -1; ctx.act(node, `${p.exit || 'tour=off'}, ${key}=0`); return; }
        ctx.act(node, [steps[n].set, `${key}=${n}`].filter(Boolean).join(', '));
      };
      const btns = el('div', { class: 'vx-narr-btns' });
      const b = (text, fn, cls = '') => { const x = el('button', { class: `vx-btn ${cls}`, type: 'button', text }); if (live(ctx)) x.addEventListener('click', (e) => { e.stopPropagation(); fn(x); }); btns.append(x); return x; };
      b('Next ›', () => go(i + 1), 'vx-primary');
      b(run.paused ? 'Resume' : 'Pause', (x) => {
        run.paused = !run.paused; x.textContent = run.paused ? 'Resume' : 'Pause';
        if (run.paused) { clearTimeout(run.timer); stopSpeaking(); } else { run.spoken = -1; go(i); }
      });
      b('Exit tour', () => { clearTimeout(run.timer); stopSpeaking(); run.spoken = -1; run.paused = false; ctx.act(node, `${p.exit || 'tour=off'}, ${key}=0`); });
      bar.append(btns);
      // Spotlight the step's part once the stage has drawn, and run the step once per index.
      requestAnimationFrame(() => {
        const scope = bar.closest('.jb-desktop') || bar.ownerDocument;
        scope.querySelectorAll('.vx-spot').forEach(x => x.classList.remove('vx-spot'));
        const target = step.spot && scope.querySelector(`[data-node="${CSS.escape(step.spot)}"]`);
        if (target) { target.classList.add('vx-spot'); target.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }
      });
      if (live(ctx) && !run.paused && run.spoken !== i) {
        run.spoken = i;
        clearTimeout(run.timer);
        const next = () => { if (!run.paused && run.spoken === i) run.timer = setTimeout(() => go(i + 1), 700); };
        const hold = () => { if (!run.paused && run.spoken === i) run.timer = setTimeout(() => go(i + 1), readingMs(step.say)); };
        if (v.plays) speakLine(step.say).then((spoke) => (spoke ? next() : hold()));
        else hold();
      }
      if (!live(ctx)) run.spoken = -1;
      return bar;
    }
  }
};
