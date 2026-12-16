// SOMA sign-in, DOM only: the SOMA Auth flow as one module a plain page, a Vite app or Jared can use.
//
// It follows the estate's SOMA Auth contract (SOMA/standards/SOMA-AUTH.md) and is a DOM port of
// PlayMaker's sign-in screen as extracted to @soma/signin (soma-platform packages/soma-signin:
// SomaAuth.tsx, somaAuthConfig.js, safeNext.js, authRoundTrip.js). Same methods, same order, same copy:
//   - "Sign in with <provider>" buttons, Google first, only for providers Supabase reports enabled
//   - "Email me a sign-in link" (magic link), the main path
//   - "Other ways in": email + password (sign up, forgot password), 6-digit email code, phone code
//   - the recovery hop (?recovery=1 or PASSWORD_RECOVERY) asks for a new password
//   - every redirect comes back to the login path, carrying a safe ?next=
// It never makes a Supabase client itself. A real app passes `auth` = its one client's `supabase.auth`
// (shared project omfwcodoimjmbrhssvfl, anon key only). Jared passes mockAuth(), which acts out the
// same answers with no network, so a design can be played end to end.
//
// Before a real site uses it: add the site to the shared redirect allow-list
// (python3 ~/Projects/SOMA/tools/auth/soma-auth-allow.py https://<site>.netlify.app), or sign-in lands
// on Legends. A sign-in widget is not access control: gate private content with site-access-gate.
//
// Written by Claude (Opus 5.5) for Mike Wolf, 2026-11-28, Jared Forge thread "Build SOMA sign-in component".

// ---- pure helpers, the same rules as @soma/signin ----

export const SOMA_OAUTH_PROVIDERS = Object.freeze(['google', 'github', 'azure', 'apple', 'facebook']);
export const FALLBACK_ENABLED_PROVIDERS = Object.freeze(['google']);
const PROVIDER_ALIASES = { microsoft: 'azure', linkedin: 'linkedin_oidc', x: 'twitter' };

export const DEFAULT_SOMA_AUTH_METHODS = Object.freeze({
  magicLink: true, emailOtp: false, password: true, phone: false, oauth: [...SOMA_OAUTH_PROVIDERS]
});

export function normalizeProvider(provider) {
  const id = String(provider ?? '').trim().toLowerCase();
  return PROVIDER_ALIASES[id] ?? id;
}

export function orderProviders(providers) {
  const seen = new Set(), ids = [];
  for (const raw of providers ?? []) {
    const id = normalizeProvider(raw);
    if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
  }
  const rank = (id) => { const i = SOMA_OAUTH_PROVIDERS.indexOf(id); return i === -1 ? SOMA_OAUTH_PROVIDERS.length : i; };
  return ids.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map(x => x.id);
}

/** Keep the wanted providers that Supabase's GET /auth/v1/settings reports on; with no settings, Google only. */
export function enabledProviders(wanted, settings) {
  const ordered = orderProviders(wanted);
  const external = settings && typeof settings === 'object' ? settings.external : null;
  if (!external || typeof external !== 'object') return ordered.filter(id => FALLBACK_ENABLED_PROVIDERS.includes(id));
  return ordered.filter(id => external[id] === true);
}

/** Ask the project which providers are on. Public endpoint, anon key only. Never throws: null on failure. */
export async function fetchAuthSettings({ url, anonKey, fetchImpl, timeoutMs = 4000 } = {}) {
  const f = fetchImpl ?? globalThis.fetch;
  if (!url || !anonKey || typeof f !== 'function') return null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await f(`${url.replace(/\/+$/, '')}/auth/v1/settings`, { headers: { apikey: anonKey }, signal: ctrl?.signal });
    return res.ok ? await res.json() : null;
  } catch { return null; } finally { if (timer) clearTimeout(timer); }
}

/** Microsoft only sends the email when asked, and without it the sign-in can't link to the same somaId. */
export function providerOAuthOptions(provider) {
  return normalizeProvider(provider) === 'azure' ? { scopes: 'email' } : {};
}

export function createSomaAuthConfig(options = {}) {
  const methods = { ...DEFAULT_SOMA_AUTH_METHODS, ...(options.methods ?? {}) };
  methods.oauth = orderProviders(options.methods?.oauth ?? methods.oauth);
  return { url: options.url ?? '', anonKey: options.anonKey ?? '', methods };
}

// Colours from each provider's published button guidance (as in @soma/signin).
const PROVIDER_META = {
  google: { label: 'Google', color: '#ffffff', text: '#1f1f1f', border: '#747775' },
  apple: { label: 'Apple', color: '#000000', text: '#ffffff', border: '#000000' },
  github: { label: 'GitHub', color: '#24292f', text: '#ffffff', border: '#24292f' },
  facebook: { label: 'Facebook', color: '#1877f2', text: '#ffffff', border: '#1877f2' },
  azure: { label: 'Microsoft', color: '#ffffff', text: '#5e5e5e', border: '#8c8c8c' },
  twitter: { label: 'X / Twitter', color: '#000000', text: '#ffffff', border: '#000000' },
  discord: { label: 'Discord', color: '#5865f2', text: '#ffffff', border: '#5865f2' },
  linkedin_oidc: { label: 'LinkedIn', color: '#0a66c2', text: '#ffffff', border: '#0a66c2' }
};
export function providerMeta(provider) {
  return PROVIDER_META[normalizeProvider(provider)] ?? {
    label: provider.charAt(0).toUpperCase() + provider.slice(1).replace(/_/g, ' '), color: '#ffffff', text: '#3c4043', border: '#dadce0'
  };
}

/** A same-site path from ?next=, or null. Refuses //host, backslashes and control characters. */
export function safeNext(search) {
  let raw = null;
  try { raw = new URLSearchParams(search).get('next'); } catch { return null; }
  if (!raw) return null;
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}
export const loginHref = (path, loginPath = '/login') => `${loginPath}?next=${encodeURIComponent(path)}`;

/** True while Supabase is mid-hop (OAuth or magic-link return, password recovery): don't redirect yet. */
export function inAuthRoundTrip(search, hash) {
  const params = new URLSearchParams(search);
  return params.get('recovery') === '1' || params.has('code') || String(hash || '').includes('access_token');
}

export const DEFAULT_SOMA_AUTH_COPY = Object.freeze({
  wordmark: 'SOMA', guideCue: 'Sign in', aiDisclosure: 'AI-assisted',
  signInTitle: 'Sign in', signUpTitle: 'Create account', subtitle: 'Choose how you want to continue.',
  noMethods: 'No sign-in methods are enabled.', oauthSignIn: 'Sign in with {provider}',
  magicLinkCta: 'Email me a sign-in link', magicSentTitle: 'Check your email',
  magicSentBody: 'We sent a sign-in link to {email}.', magicSentBack: 'Use a different email',
  signupConfirmTitle: 'Confirm your email', signupConfirmBody: 'We sent a confirmation link to {email}.',
  signupConfirmCta: 'Back to sign in', recoveryTitle: 'Set a new password', newPasswordLabel: 'New password',
  savePassword: 'Save password', otherWaysIn: 'Other ways in',
  finePrintLead: 'By continuing you agree to the terms of this app.', invitationOnly: '',
  notAskedTitle: 'We never ask for', notAsked: ['Your password over chat', 'Payment details in a link'],
  notAskedFooter: 'If something feels off, stop and ask your host.',
  signedInTitle: 'You are signed in', signOut: 'Sign out'
});

// ---- the stand-in for supabase.auth that Jared plays with ----

/** Answers like supabase.auth, with no network. A link "arrives" when you press the demo button. */
export function mockAuth({ delay = 350, fail = '' } = {}) {
  let session = null;
  const subs = new Set();
  const wait = () => new Promise(r => setTimeout(r, delay));
  const emit = (event) => { for (const fn of subs) fn(event, session); };
  const signIn = (email, provider = 'email') => { session = { user: { id: 'demo', email: email || 'you@example.com', app_metadata: { provider } } }; emit('SIGNED_IN'); return { data: { session }, error: null }; };
  const err = (what) => (fail && fail === what ? { error: { message: `Demo: ${what} is switched off in this project.` } } : null);
  return {
    demo: true,
    async signInWithOtp({ email, phone }) { await wait(); return err(email ? 'email' : 'phone') || { data: {}, error: null }; },
    async verifyOtp({ email, phone, token }) { await wait(); if (!/^\d{6}$/.test(String(token || '').trim())) return { error: { message: 'Token has expired or is invalid' } }; return signIn(email || phone, email ? 'email' : 'phone'); },
    async signInWithPassword({ email, password }) { await wait(); if (!password) return { error: { message: 'Invalid login credentials' } }; return signIn(email); },
    async signUp({ email }) { await wait(); return err('signup') || { data: { session: null, user: { email } }, error: null }; },
    async resetPasswordForEmail() { await wait(); return { data: {}, error: null }; },
    async updateUser() { await wait(); return { data: {}, error: null }; },
    async signInWithOAuth({ provider }) { await wait(); return err(provider) || signIn(`you@${provider}.example`, provider); },
    async signOut() { session = null; emit('SIGNED_OUT'); return { error: null }; },
    async getSession() { return { data: { session } }; },
    onAuthStateChange(fn) { subs.add(fn); return { data: { subscription: { unsubscribe: () => subs.delete(fn) } } }; },
    openLink(email) { return signIn(email); }
  };
}

// ---- the screen ----

const MARKS = {
  google: '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  azure: '<svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#F25022"/><rect x="11" y="1" width="9" height="9" fill="#7FBA00"/><rect x="1" y="11" width="9" height="9" fill="#00A4EF"/><rect x="11" y="11" width="9" height="9" fill="#FFB900"/></svg>',
  apple: '<svg width="18" height="18" viewBox="0 0 814 1000" aria-hidden="true"><path fill="currentColor" d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/></svg>',
  github: '<svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
  facebook: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07"/></svg>'
};

const CSS = `
.somasi{display:flex;gap:28px;align-items:flex-start;width:100%;max-width:56rem;color:var(--somasi-ink,#e8eaed);font:14px/1.45 Inter,system-ui,sans-serif;text-align:left}
.somasi-ground{display:flex;align-items:center;justify-content:center;padding:24px;background:var(--somasi-bg,#0f1419);min-height:100%;box-sizing:border-box}
.somasi *{box-sizing:border-box}
.somasi-stack{flex:1;min-width:0;max-width:26rem}
.somasi-brand{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.somasi-mark{display:inline-flex;width:34px;height:34px;align-items:center;justify-content:center;border-radius:8px;background:rgba(255,255,255,.12);font-weight:600}
.somasi-wordmark{font-size:18px;font-weight:600}
.somasi-card{border-radius:16px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:24px}
.somasi-head{display:flex;gap:12px;margin-bottom:6px}
.somasi-avatar{width:40px;height:40px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.1);font-size:12px;font-weight:600}
.somasi-cue{font-size:12px;opacity:.6;margin:0}
.somasi-ai{margin-left:6px;font-size:10px;text-transform:uppercase;letter-spacing:.04em;opacity:.8}
.somasi-title{font-size:20px;font-weight:600;margin:0}
.somasi-sub{font-size:14px;opacity:.68;margin:4px 0 0}
.somasi-actions{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.somasi-btn{width:100%;min-height:44px;border-radius:8px;font:500 14px Inter,system-ui,sans-serif;cursor:pointer;border:1px solid transparent;padding:0 12px}
.somasi-btn:disabled{opacity:.5;cursor:not-allowed}
.somasi-gold{background:#c9a227;color:#1a1a1a}
.somasi-plain{background:rgba(255,255,255,.92);color:#0f1419}
.somasi-outline{background:transparent;border-color:rgba(255,255,255,.22);color:inherit}
.somasi-provider{display:inline-flex;align-items:center;justify-content:center;gap:10px;border-radius:4px;min-height:40px;font-family:Roboto,'Segoe UI',-apple-system,Arial,sans-serif}
.somasi-provider svg{flex:none}
.somasi-field{display:block;margin-top:10px}
.somasi-field span{display:block;font-size:13px;opacity:.65;margin-bottom:4px}
.somasi-field input{width:100%;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:inherit;padding:9px 12px;font:inherit;outline:none}
.somasi-field input:focus{border-color:#c9a227}
.somasi-link{background:none;border:0;padding:0;color:#e3c457;font:inherit;font-size:13px;cursor:pointer}
.somasi-link.muted{color:inherit;opacity:.6}
.somasi-links{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:10px}
.somasi-status{font-size:13px;margin:6px 0 0}
.somasi-status.error{color:#f28b82}.somasi-status.success{color:#6ee7b7}
.somasi-fine{margin:16px 0 0;font-size:12px;opacity:.45}
.somasi-more{margin-top:14px}
.somasi-more summary{cursor:pointer;font-size:14px;opacity:.75}
.somasi-or{display:flex;align-items:center;gap:10px;font-size:12px;opacity:.6;margin:14px 0 4px}
.somasi-or:before,.somasi-or:after{content:"";height:1px;flex:1;background:rgba(255,255,255,.15)}
.somasi-side{width:14rem;flex:none;font-size:13px;opacity:.6}
.somasi-side b{display:block;margin-bottom:10px;opacity:.9}
.somasi-side div{display:flex;gap:8px;margin-bottom:8px}
.somasi-side p{margin-top:14px;font-size:12px}
.somasi-demo{margin-top:12px;padding:10px 12px;border-radius:8px;border:1px dashed rgba(227,196,87,.6);font-size:12px}
.somasi-light{--somasi-ink:#1b2220;--somasi-bg:#f4f6f2}
.somasi-light .somasi-card{border-color:#d9ded6;background:#fff}
.somasi-light .somasi-mark,.somasi-light .somasi-avatar{background:#e9ece6}
.somasi-light .somasi-field input{background:#fff;border-color:#cfd5cc}
.somasi-light .somasi-outline{border-color:#cfd5cc}
.somasi-light .somasi-link{color:#8a6d0b}
.somasi-light .somasi-or:before,.somasi-light .somasi-or:after{background:#d9ded6}
`;
function addStyle(doc = globalThis.document) {
  if (!doc || doc.getElementById('somasi-style')) return;
  const s = doc.createElement('style');
  s.id = 'somasi-style';
  s.textContent = CSS;
  doc.head.append(s);
}

const h = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid);
  return node;
};

/** A fresh flow state. `screen` is start | magic-sent | signup-confirm | recovery | signed-in. */
export function signinState(start = {}) {
  return { screen: 'start', mode: 'signin', email: '', password: '', name: '', phone: '', code: '', emailCodeSent: false, phoneCodeSent: false, busy: false, status: null, providers: null, user: null, ...start };
}

/**
 * Draw the sign-in screen for one flow state and wire it to `auth`. Returns an element.
 * opts: { auth, config, state, update(), appName, copy, loginPath, location, side, theme,
 *         onSignedIn(user, next), navigate(path), demoLinks }
 * `update` is called after every change of `state`; it should redraw (mountSomaSignin does this for you).
 */
export function renderSignin(opts) {
  addStyle();
  const { auth, state: st, update } = opts;
  const config = opts.config?.methods ? opts.config : createSomaAuthConfig(opts.config || {});
  const m = config.methods;
  const ci = { ...DEFAULT_SOMA_AUTH_COPY, ...(opts.copy || {}) };
  const loc = opts.location || globalThis.location || { origin: '', search: '' };
  const loginPath = opts.loginPath || '/login';
  const next = safeNext(loc.search || '');
  const back = `${loc.origin || ''}${loginPath}${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  const set = (patch) => { Object.assign(st, patch); update(); };
  const fail = (error, fallback = 'Something went wrong.') => set({ busy: false, status: { kind: 'error', msg: error?.message || fallback } });
  const done = (user) => {
    set({ busy: false, screen: 'signed-in', user: user || st.user, status: null });
    if (opts.onSignedIn) opts.onSignedIn(user || st.user, next);
    else if (opts.navigate) opts.navigate(next || '/');
  };
  const run = async (fn) => {
    set({ busy: true, status: null });
    try { await fn(); } catch (e) { fail(e); }
  };

  // Which provider buttons: the ones asked for that the project has on (asked once per flow).
  if (st.providers == null) {
    st.providers = enabledProviders(m.oauth, auth?.demo ? { external: Object.fromEntries((opts.demoProviders || m.oauth).map(p => [normalizeProvider(p), true])) } : null);
    if (!auth?.demo && m.oauth.length) fetchAuthSettings({ url: config.url, anonKey: config.anonKey }).then(s => { if (s) set({ providers: enabledProviders(m.oauth, s) }); });
  }

  const input = (label, key, type = 'text', extra = {}) => h('label', { class: 'somasi-field' }, h('span', { text: label }),
    h('input', { type, value: st[key] || '', oninput: (e) => { st[key] = e.target.value; }, ...extra }));
  const status = st.status ? h('p', { class: `somasi-status ${st.status.kind}`, role: st.status.kind === 'error' ? 'alert' : 'status', text: st.status.msg }) : null;
  const side = opts.side === false ? null : h('aside', { class: 'somasi-side' }, h('b', { text: ci.notAskedTitle }),
    ...ci.notAsked.map(t => h('div', {}, h('span', { text: '✕' }), h('span', { text: t }))), h('p', { text: ci.notAskedFooter }));
  const brand = h('header', { class: 'somasi-brand' }, h('span', { class: 'somasi-mark', text: (opts.appName || ci.wordmark).charAt(0) }), h('span', { class: 'somasi-wordmark', text: opts.appName || ci.wordmark }));
  const page = (...card) => h('div', { class: `somasi${opts.theme === 'light' ? ' somasi-light' : ''}` }, h('div', { class: 'somasi-stack' }, brand, h('div', { class: 'somasi-card' }, ...card)), side);
  const linkBtn = (text, fn, muted) => h('button', { type: 'button', class: `somasi-link${muted ? ' muted' : ''}`, text, onclick: fn });

  if (st.screen === 'signed-in') {
    return page(h('h1', { class: 'somasi-title', text: ci.signedInTitle }),
      h('p', { class: 'somasi-sub', text: st.user?.email ? `As ${st.user.email}.` : '' }),
      h('div', { class: 'somasi-actions' }, h('button', { type: 'button', class: 'somasi-btn somasi-outline', text: ci.signOut, onclick: () => run(async () => { await auth.signOut(); set({ busy: false, screen: 'start', user: null, password: '' }); }) })));
  }

  if (st.screen === 'recovery') {
    return page(h('h1', { class: 'somasi-title', text: ci.recoveryTitle }),
      h('form', { onsubmit: (e) => { e.preventDefault(); run(async () => { const { error } = await auth.updateUser({ password: st.password }); if (error) return fail(error); done(); }); } },
        input(ci.newPasswordLabel, 'password', 'password', { required: true, minlength: 8, autocomplete: 'new-password' }), status,
        h('div', { class: 'somasi-actions' }, h('button', { type: 'submit', class: 'somasi-btn somasi-gold', disabled: st.busy, text: st.busy ? 'Saving…' : ci.savePassword }))));
  }

  if (st.screen === 'magic-sent' || st.screen === 'signup-confirm') {
    const magic = st.screen === 'magic-sent';
    return page(h('h1', { class: 'somasi-title', text: magic ? ci.magicSentTitle : ci.signupConfirmTitle }),
      h('p', { class: 'somasi-sub', text: (magic ? ci.magicSentBody : ci.signupConfirmBody).replace('{email}', st.email || 'you@example.com') }),
      h('div', { class: 'somasi-links' }, linkBtn(magic ? ci.magicSentBack : ci.signupConfirmCta, () => set({ screen: 'start', mode: 'signin', status: null }))),
      auth?.demo && auth.openLink ? h('div', { class: 'somasi-demo' }, 'Demo: no email is sent. ',
        linkBtn('Open the link as if it came', () => { const r = auth.openLink(st.email); done(r.data.session.user); })) : null);
  }

  // The start screen.
  const providers = st.providers || [];
  const any = m.magicLink || m.emailOtp || m.password || m.phone || providers.length;
  const signup = st.mode === 'signup';
  const kids = [
    h('div', { class: 'somasi-head' }, h('span', { class: 'somasi-avatar', 'aria-hidden': 'true', text: 'VE' }),
      h('div', {}, h('p', { class: 'somasi-cue' }, ci.guideCue, h('span', { class: 'somasi-ai', text: ci.aiDisclosure })),
        h('h1', { class: 'somasi-title', text: signup ? ci.signUpTitle : ci.signInTitle }), h('p', { class: 'somasi-sub', text: ci.subtitle }))),
    any ? null : h('p', { class: 'somasi-sub', text: ci.noMethods })
  ];
  const actions = h('div', { class: 'somasi-actions' });
  for (const p of providers) {
    const meta = providerMeta(p);
    actions.append(h('button', { type: 'button', class: 'somasi-btn somasi-provider', 'data-provider': p, disabled: st.busy,
      style: { background: meta.color, color: meta.text, borderColor: meta.border },
      onclick: () => run(async () => {
        const r = await auth.signInWithOAuth({ provider: p, options: { redirectTo: back, ...providerOAuthOptions(p) } });
        if (r?.error) return fail(r.error);
        if (r?.data?.session) return done(r.data.session.user); // the mock; the real one leaves the page
      }) }, h('span', { html: MARKS[p] || '' }), h('span', { text: ci.oauthSignIn.replace('{provider}', meta.label) })));
  }
  if (m.magicLink) {
    actions.append(h('form', { onsubmit: (e) => {
      e.preventDefault();
      const email = (st.email || '').trim();
      if (!email) return set({ status: { kind: 'error', msg: 'Enter your email first.' } });
      run(async () => { const { error } = await auth.signInWithOtp({ email, options: { emailRedirectTo: back } }); if (error) return fail(error); set({ busy: false, screen: 'magic-sent' }); });
    } }, input('Email', 'email', 'email', { autocomplete: 'email', placeholder: 'you@example.com' }),
    h('div', { class: 'somasi-actions' }, h('button', { type: 'submit', class: 'somasi-btn somasi-gold', disabled: st.busy, text: st.busy ? 'Sending…' : ci.magicLinkCta }))));
  }
  actions.append(status || '');
  kids.push(actions, h('p', { class: 'somasi-fine', text: `${ci.finePrintLead} ${ci.invitationOnly}`.trim() }));

  if (m.password || m.emailOtp || m.phone) {
    const body = [];
    if (m.password) {
      body.push(h('form', { onsubmit: (e) => {
        e.preventDefault();
        run(async () => {
          if (signup) {
            const { data, error } = await auth.signUp({ email: st.email, password: st.password, options: { emailRedirectTo: back, data: { display_name: (st.name || '').trim() } } });
            if (error) return fail(error);
            if (!data?.session) return set({ busy: false, screen: 'signup-confirm' });
            return done(data.session.user);
          }
          const { data, error } = await auth.signInWithPassword({ email: st.email, password: st.password });
          if (error) return fail(error);
          done(data?.session?.user || data?.user);
        });
      } },
      signup ? input('Your name', 'name', 'text', { autocomplete: 'name' }) : null,
      m.magicLink ? null : input('Email', 'email', 'email', { required: true, autocomplete: 'email' }),
      input('Password', 'password', 'password', { required: true, minlength: signup ? 8 : null, autocomplete: signup ? 'new-password' : 'current-password' }),
      h('div', { class: 'somasi-actions' }, h('button', { type: 'submit', class: 'somasi-btn somasi-plain', disabled: st.busy, text: st.busy ? (signup ? 'Creating…' : 'Signing in…') : (signup ? 'Create account' : 'Sign in') })),
      h('div', { class: 'somasi-links' },
        linkBtn(signup ? 'Already have an account? Sign in' : 'New here? Create an account', () => set({ mode: signup ? 'signin' : 'signup', status: null })),
        signup ? null : linkBtn('Forgot password?', () => {
          if (!st.email) return fail(null, 'Enter your email above first.');
          run(async () => { const { error } = await auth.resetPasswordForEmail(st.email, { redirectTo: `${loc.origin || ''}${loginPath}?recovery=1` }); if (error) return fail(error); set({ busy: false, status: { kind: 'success', msg: `Password-reset link sent to ${st.email}.` } }); });
        }, true))));
    }
    const codeForm = (kind) => {
      const sent = kind === 'email' ? st.emailCodeSent : st.phoneCodeSent;
      const who = () => (kind === 'email' ? { email: st.email } : { phone: st.phone });
      if (!sent) {
        return h('form', { onsubmit: (e) => { e.preventDefault(); run(async () => { const { error } = await auth.signInWithOtp(who()); if (error) return fail(error); set({ busy: false, [kind === 'email' ? 'emailCodeSent' : 'phoneCodeSent']: true }); }); } },
          kind === 'phone' ? input('Phone (E.164, e.g. +15551234567)', 'phone', 'tel', { required: true, autocomplete: 'tel' }) : (m.magicLink || m.password ? null : input('Email', 'email', 'email', { required: true })),
          h('div', { class: 'somasi-actions' }, h('button', { type: 'submit', class: 'somasi-btn somasi-outline', disabled: st.busy, text: st.busy ? 'Sending…' : kind === 'email' ? 'Email me a 6-digit code' : 'Text me a code' })));
      }
      return h('form', { onsubmit: (e) => { e.preventDefault(); run(async () => { const { data, error } = await auth.verifyOtp({ ...who(), token: st.code, type: kind === 'email' ? 'email' : 'sms' }); if (error) return fail(error); done(data?.session?.user || data?.user); }); } },
        input('6-digit code', 'code', 'text', { inputmode: 'numeric', autocomplete: 'one-time-code' }),
        h('div', { class: 'somasi-actions' }, h('button', { type: 'submit', class: 'somasi-btn somasi-plain', disabled: st.busy, text: st.busy ? 'Verifying…' : 'Verify code' })));
    };
    if (m.emailOtp) { if (body.length) body.push(h('div', { class: 'somasi-or', text: 'or' })); body.push(codeForm('email')); }
    if (m.phone) { if (body.length) body.push(h('div', { class: 'somasi-or', text: 'or' })); body.push(codeForm('phone')); }
    const more = h('details', { class: 'somasi-more', ontoggle: (e) => { st.moreOpen = e.target.open; } }, h('summary', { text: ci.otherWaysIn }), ...body);
    if (st.moreOpen) more.open = true;
    kids.push(more);
  }
  return page(...kids);
}

/**
 * Put a live SOMA sign-in into `host` and keep it drawn. For a real app:
 *   const sb = supabase.createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true } });
 *   mountSomaSignin(document.getElementById('login'), { auth: sb.auth, config: cfg, appName: 'My App' });
 * Returns { state, redraw, destroy }.
 */
export function mountSomaSignin(host, opts = {}) {
  const state = signinState(opts.start);
  const loc = opts.location || globalThis.location || { search: '' };
  if (new URLSearchParams(loc.search || '').get('recovery') === '1') state.screen = 'recovery';
  const redraw = () => {
    const keep = host.ownerDocument?.activeElement;
    const which = keep && host.contains(keep) && keep.tagName === 'INPUT' ? [...host.querySelectorAll('input')].indexOf(keep) : -1;
    host.replaceChildren(h('div', { class: 'somasi-ground' }, renderSignin({ ...opts, state, update: redraw })));
    if (which >= 0) host.querySelectorAll('input')[which]?.focus();
  };
  const sub = opts.auth?.onAuthStateChange?.((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { state.screen = 'recovery'; redraw(); }
    else if (event === 'SIGNED_IN' && session && state.screen !== 'signed-in' && state.screen !== 'recovery' && !opts.auth.demo) {
      state.screen = 'signed-in'; state.user = session.user; redraw();
      if (opts.onSignedIn) opts.onSignedIn(session.user, safeNext(loc.search || ''));
    }
  });
  redraw();
  return { state, redraw, destroy() { sub?.data?.subscription?.unsubscribe?.(); host.replaceChildren(); } };
}
