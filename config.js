// Leave empty for same-origin development. Since 2026-12-11 the page lives on GitHub Pages and the
// functions run on the VPS (host/server.js behind vps.mike-wolf.com/jared/), so a Pages host calls there.
window.JARED_API_BASE = window.JARED_API_BASE || (/(\.pages\.mike-wolf\.com|\.github\.io)$/.test(location.hostname) ? 'https://vps.mike-wolf.com' : '');

// Which origins may seed Jared with a captured region (SOMA App Standard §17a
// escalation: Live Edit → "Redesign this region" → here).
//
// `*` matches one run of [a-z0-9-] and nothing else — no dots, no slashes. Note
// the shape: a Netlify preview is `branch--site.netlify.app`, a sibling of the
// production host rather than a subdomain of it, which is why the pattern is
// `*--playmaker-mw.netlify.app` and NOT `*.playmaker-mw.netlify.app`. (Same
// shape the Supabase auth allow-list uses for this app.) A dot-wildcard here
// would fail open on every preview and fail closed on nothing.
//
// This is a real trust boundary: a seed sets the script Jared works on, and the
// accepted result becomes a build item. Add an origin only if you would let it
// file build work.
window.JARED_SEED_ORIGINS = window.JARED_SEED_ORIGINS || [
  'https://playmaker-mw.netlify.app',
  'https://*--playmaker-mw.netlify.app',
  'http://localhost:5173',
  'http://localhost:8888',
];
