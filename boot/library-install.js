// Adding an extension, as one part in Jared's library: `extinstall`. The flow itself lives in
// extension-install.js, which a real page imports; here it plays against a stand-in store, so Play
// and Try act out the whole thing (practice, the store, Chrome's boxes, the puzzle piece, the pin)
// with nothing installed.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-28, Jared Forge thread "Generalize extension install flow".

import { addInstallStyles, extensionSpec, installState, practiceScreen, practiceState, press, renderCard, renderPractice } from './extension-install.js';

const flows = new Map();
const spec = (p) => (p.name
  ? extensionSpec({ id: p.ext || undefined, name: p.name, storeUrl: p.storeUrl, maker: p.maker, can: p.can, caution: p.caution, ours: p.ours, pin: p.pin, what: p.what })
  : extensionSpec(p.ext || 'soma-guide'));
const bool = (v, d) => (v === undefined || v === '' ? d : v === true || v === 'true' || v === 'yes');

function flowFor(node, x) {
  const key = `${node.id}:${x.id}`;
  if (!flows.has(key)) flows.set(key, { signals: { chromium: bool(node.props?.chromium, true) }, practice: null, store: null });
  return flows.get(key);
}

export const INSTALL = {
  extinstall: {
    type: 'extinstall', kind: 'block',
    about: "Adding a browser extension, with a practice run: the helper card (one plain step at a time, big buttons) beside a store. Asks if they have added an extension before; No runs a practice in a pretend store (Add to Chrome, the safety box, Add extension, the puzzle piece, the pin) where the arrow appears after two wrong clicks or on Show me. Then the real store, then for our own extensions it notices the hello by itself; for any other it asks them to check under the puzzle piece, and No goes back to the store with the practice. props: ext (soma-guide | yeshie, or leave empty and give name), name, storeUrl (a Chrome Web Store link), maker, can (the line in Chrome's Add box), caution (true shows Chrome's Proceed with caution box), ours (true: it says hello, so no check step), detectable (false: ours, but on a site where its hello can't run), chromium (false starts at Open this in Chrome), then (variables set at the end, such as \"view=next\"; ext=in is always set).",
    props: { ext: 'soma-guide', then: '' },
    render(node, ctx) {
      const p = node.props || {};
      const x = spec(p);
      const playing = ctx.mode === 'play' || ctx.mode === 'try';
      if (playing && ctx.vars?.ext !== 'in' && flows.get(`${node.id}:${x.id}`)?.signals.finished) flows.delete(`${node.id}:${x.id}`);
      const f = playing ? flowFor(node, x) : { signals: { chromium: bool(p.chromium, true) }, practice: null, store: null };
      const detectable = x.ours && bool(p.detectable, true);
      addInstallStyles(document);
      const box = document.createElement('div');
      box.className = 'xi jb-extinstall';
      const draw = () => {
        // The stand-in store tells the flow what a real one can't: our extension says hello once
        // Add extension is pressed; the pin press shows up as pinned.
        if (f.store) {
          const at = practiceScreen(f.store).id;
          if (detectable && ['puzzle', 'menu', 'done'].includes(at)) f.signals = { ...f.signals, detected: true };
          if (at === 'done') f.signals = { ...f.signals, pinned: true };
        }
        const state = installState(x, f.signals, { detectable });
        const now = state.current?.id;
        if (now === 'practice' && !f.practice) f.practice = practiceState(x);
        if (now !== 'practice') f.practice = null;
        const on = (what) => {
          f.signals = press(f.signals, what);
          if (what === 'open-store') f.store = practiceState(x);
          if (what === 'not-there') f.store = null;
          if (what === 'finish' && ctx.act) { ctx.act(node, ['ext=in', p.then].filter(Boolean).join(',')); return; }
          draw();
        };
        const kids = [renderCard({ state, on, practice: f.practice })];
        if (f.practice) kids.push(renderPractice({ practice: f.practice, update: draw }));
        else if (f.store && ['add', 'check', 'pin'].includes(now)) kids.push(renderPractice({ practice: f.store, update: draw, real: true }));
        box.replaceChildren(...kids);
      };
      draw();
      if (playing) {
        box.addEventListener('click', (e) => e.stopPropagation());
        box.addEventListener('pointerdown', (e) => e.stopPropagation());
      } else {
        box.inert = true; // in Edit it is a picture: select and move it as one part
      }
      return box;
    }
  }
};

/** Forget played flows, so a new Play starts at the first step. */
export function resetInstallFlows() { flows.clear(); }
