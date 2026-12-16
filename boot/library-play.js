// PlayMaker's own parts and the SOMA mic, in Jared's library (Mike, 2026-11-30, JF thread "Find
// components for Jared's library": items 1 to 6 chosen).
//
// Nothing here is rebuilt. soma-platform's packages/soma-play are PlayMaker's script parts as plain DOM
// modules, and packages/soma-speech is the SOMA voice-typing mic; both are copied unchanged into
// boot/vendor/ (see boot/vendor/README.md for the source commit) and mounted here:
//   play-view   a scene drawn in Diana's script format, as PlayMaker's read-only editor draws it
//   stage-read  the scene read aloud, a voice per character, with the line lit in its play-view
//   line-run    run lines: the actor picks a part, every other line is read, theirs waits for Next
//   play-print  PlayMaker's own PDF writer, a scene as US Letter script pages
// The names are the SOMA component catalog's words, so a Jared design that uses them is the same design
// the Puppet runtime builds. In a real app stage-read speaks through PlayMaker's paid voice route; in
// Jared it speaks with the browser's own voices, through the same player, so nothing is spent.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-30.

import { parseScript, spokenLines } from './vendor/soma-play/script.js';
import { mountPlayView } from './vendor/soma-play/play-view.js';
import { mountStageRead } from './vendor/soma-play/stage-read.js';
import { mountLineRun } from './vendor/soma-play/line-run.js';
import { mountPlayPrint } from './vendor/soma-play/play-print.js';

const live = (ctx) => ctx.mode === 'play' || ctx.mode === 'try';

export const SAMPLE_SCENE = `## Scene 1

Lights up on a bare stage. A bench.

MAYA
You came back.

THEO
(quietly)
I said I would.

MAYA
You said a lot of things.

Blackout.`;

// ---------- the SOMA mic (soma-speech), loaded once, on first use ----------

let speechLoad = null;
function loadSpeech() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.SomaSpeech) return Promise.resolve(window.SomaSpeech);
  speechLoad ||= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = new URL('./vendor/soma-speech.js', import.meta.url).href;
    s.onload = () => resolve(window.SomaSpeech || null);
    s.onerror = () => resolve(null);
    document.head.append(s);
  });
  return speechLoad;
}

// Put the SOMA mic beside a text box. Outside Play and Try it is drawn but does nothing.
export function attachMic(input, mount, isLive) {
  if (!isLive) {
    mount.append(Object.assign(document.createElement('span'), { className: 'jb-mic-still', textContent: '🎤', title: 'Voice typing (works in Play)' }));
    return;
  }
  loadSpeech().then((api) => {
    if (!api || !input.isConnected) return;
    try { api.attach(input, { mount }); } catch { /* the mic is extra: the box still works */ }
  });
}

// ---------- the browser's voices, behind Stage Read's own player ----------

// Stage Read asks speak(n) for a Response with line n's audio, then plays it with createAudio(url).
// Here the "audio" is the line itself, spoken by speechSynthesis, one voice per character. say() is
// passed in so a test can stand in for the browser.
export function browserVoice(lines, say = speakLine) {
  return {
    speak: (index) => Promise.resolve({ ok: index >= 0 && index < lines.length, status: 404, blob: () => Promise.resolve(index) }),
    createUrl: (index) => index,
    createAudio: (index) => {
      const audio = {
        onended: null, onerror: null,
        play() {
          const line = lines[index];
          return say(line ? line.text : '', line ? line.character : '').then(() => audio.onended && audio.onended());
        },
        pause() { try { speechSynthesis.cancel(); } catch { /* none */ } }
      };
      return audio;
    }
  };
}

// The same character keeps the same voice and pitch from one reading to the next.
export function voiceSlot(character, count) {
  let h = 2166136261;
  for (const c of String(character).toUpperCase()) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return count ? h % count : 0;
}

function speakLine(text, character) {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === 'undefined' || !text) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
    if (voices.length) u.voice = voices[voiceSlot(character, voices.length)];
    u.pitch = [1, 0.8, 1.2, 0.9, 1.1][voiceSlot(character, 5)];
    u.rate = 1;
    u.onend = resolve;
    u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}

// ---------- play-view handles, so stage-read and line-run can light lines ----------

const views = new Map();
const sceneOf = (node, ctx) => {
  const p = node.props || {};
  if (p.view) { const v = ctx.find(p.view); if (v && v.props && v.props.text) return v.props.text; }
  return p.text || SAMPLE_SCENE;
};
const lightIn = (node) => (index) => {
  const id = (node.props || {}).view;
  const handle = id ? views.get(id) : [...views.values()].find((v) => v.isConnected());
  handle?.highlight(index);
};
// A mounted part's controls answer only in Play and Try; in Edit the click selects the part.
const shell = (cls, ctx) => {
  const outer = document.createElement('div');
  outer.className = cls;
  const inner = document.createElement('div');
  if (!live(ctx)) inner.style.pointerEvents = 'none';
  outer.append(inner);
  return [outer, inner];
};

export const PLAY = {
  'play-view': {
    type: 'play-view', kind: 'block',
    about: "PlayMaker's script view: a scene drawn read-only in Diana's format (cues in capitals, directions in italics two inches in, US Letter pages scaled to fit). props: text (the scene: a ## heading, CHARACTER on its own line with the speech under it, (parentheticals), blank lines between). A stage-read or line-run lights its lines.",
    props: { text: SAMPLE_SCENE },
    render(node, ctx) {
      const [outer, inner] = shell('jb-play-view', ctx);
      const text = (node.props || {}).text || SAMPLE_SCENE;
      const handle = mountPlayView(inner, text);
      views.set(node.id, { highlight: handle.highlight, isConnected: () => outer.isConnected });
      // The module fits its pages to the width it sees; it sees none until the stage is drawn.
      requestAnimationFrame(() => {
        const root = inner.querySelector('.soma-play');
        const pages = root && root.querySelector('.soma-play-pages');
        const page = pages && pages.firstChild && pages.firstChild.offsetWidth;
        if (!root || !page || !root.clientWidth) return;
        const scale = Math.min(1, root.clientWidth / page);
        pages.style.transform = scale < 1 ? `scale(${scale})` : '';
        root.style.height = scale < 1 ? `${pages.offsetHeight * scale}px` : '';
      });
      return outer;
    }
  },

  'stage-read': {
    type: 'stage-read', kind: 'block',
    about: "PlayMaker's Stage Read: a Hear this scene button that reads the scene aloud, a voice per character, lighting each line in the play-view. props: view (the id of the play-view to read; else text), text, label (the button's words). In Jared it uses the browser's voices.",
    props: { view: '', label: 'Hear this scene' },
    render(node, ctx) {
      const [outer, inner] = shell('jb-stage-read', ctx);
      const text = sceneOf(node, ctx);
      const lines = spokenLines(parseScript(text));
      mountStageRead(inner, { text, lines, label: (node.props || {}).label || 'Hear this scene', onActive: lightIn(node), ...browserVoice(lines) });
      return outer;
    }
  },

  'line-run': {
    type: 'line-run', kind: 'block',
    about: "PlayMaker's run-lines: the actor picks their part; every other character's line is read aloud, and on each of theirs the run waits, line hidden, for Show line or Next. props: view (the play-view to run; else text), text, hint (none | initials: what of the actor's line shows).",
    props: { view: '', hint: 'none' },
    render(node, ctx) {
      const [outer, inner] = shell('jb-line-run', ctx);
      const text = sceneOf(node, ctx);
      const lines = spokenLines(parseScript(text));
      mountLineRun(inner, { text, hint: (node.props || {}).hint || 'none', onActive: lightIn(node), ...browserVoice(lines) });
      return outer;
    }
  },

  'play-print': {
    type: 'play-print', kind: 'block',
    about: "PlayMaker's Print (PDF) button: its own PDF writer makes the scene as US Letter pages in Diana's format, with a title page and the cast. props: view (the play-view to print; else text), text, title.",
    props: { view: '', title: 'Play' },
    render(node, ctx) {
      const [outer, inner] = shell('jb-play-print', ctx);
      mountPlayPrint(inner, { getText: () => sceneOf(node, ctx), title: (node.props || {}).title || 'Play' });
      return outer;
    }
  }
};
