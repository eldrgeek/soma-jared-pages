// SOMA's own parts, in Jared's library. First: the SOMA sign-in (Mike, 2026-11-28: "create a
// component that handles SOMA auth flow"). The flow itself lives in soma-signin.js, which a real app
// imports with its Supabase client; here it is driven by mockAuth(), so Play and Try act it out with
// no network and no email sent.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-28.

import { mockAuth, renderSignin, signinState } from './soma-signin.js';

// One flow per sign-in node, kept across redraws (the stage redraws on every click).
const flows = new Map();
const flowFor = (node, start) => {
  const key = `${node.id}:${start}`;
  if (!flows.has(key)) flows.set(key, { state: signinState({ screen: start, email: start === 'start' ? '' : 'you@example.com', user: start === 'signed-in' ? { email: 'you@example.com' } : null }), auth: mockAuth() });
  return flows.get(key);
};
const list = (v, fallback) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(',').map(s => s.trim()).filter(Boolean) : fallback);

export const SOMA = {
  somasignin: {
    type: 'somasignin', kind: 'block',
    about: "SOMA's sign-in screen (SOMA Auth, as in PlayMaker): Sign in with Google (and any other provider listed), Email me a sign-in link, and Other ways in (password with sign-up and forgot password, 6-digit email code, phone code), with the \"We never ask for\" panel. props: app (name shown at the top), providers (google, github, microsoft, apple, facebook; default google), magicLink, password, emailOtp, phone (true or false; default link and password on), screen (start | magic-sent | signup-confirm | recovery | signed-in: the state it opens in), then (variables set once signed in, such as \"view=home\"; auth=in is always set), theme (dark | light), side (false hides the panel). In Play and Try it acts the whole flow out with no email sent.",
    props: { app: 'SOMA', providers: ['google'], magicLink: true, password: true, emailOtp: false, phone: false, screen: 'start', theme: 'dark' },
    render(node, ctx) {
      const p = node.props || {};
      const start = p.screen || 'start';
      const playing = ctx.mode === 'play' || ctx.mode === 'try';
      // A new Play starts with fresh variables: a flow left signed in from the last one starts over.
      if (playing && start !== 'signed-in' && ctx.vars?.auth !== 'in' && flows.get(`${node.id}:${start}`)?.state.screen === 'signed-in') flows.delete(`${node.id}:${start}`);
      const { state, auth } = playing ? flowFor(node, start) : { state: signinState({ screen: start, email: start === 'start' ? '' : 'you@example.com', user: { email: 'you@example.com' } }), auth: mockAuth() };
      const box = document.createElement('div');
      box.className = 'jb-somasignin';
      Object.assign(box.style, { display: 'flex', justifyContent: 'center', flex: '1 1 0', minWidth: '0', alignSelf: 'stretch' });
      const config = { methods: {
        magicLink: p.magicLink !== false, password: p.password !== false, emailOtp: Boolean(p.emailOtp), phone: Boolean(p.phone),
        oauth: list(p.providers, ['google'])
      } };
      const draw = () => box.replaceChildren(renderSignin({
        auth, config, state, update: draw, appName: p.app || 'SOMA', theme: p.theme, side: p.side !== false,
        location: { origin: '', search: '' },
        onSignedIn: () => { if (ctx.act) ctx.act(node, ['auth=in', p.then].filter(Boolean).join(',')); }
      }));
      draw();
      if (playing) {
        // The form is the part's own: keep its clicks and keys away from the stage's hands.
        box.addEventListener('click', (e) => e.stopPropagation());
        box.addEventListener('pointerdown', (e) => e.stopPropagation());
      } else {
        box.inert = true; // in Edit it is a picture of the screen: select and move it as one part
      }
      return box;
    }
  }
};

/** Forget played flows, so a new Play starts at the first screen. */
export function resetSomaFlows() { flows.clear(); }
