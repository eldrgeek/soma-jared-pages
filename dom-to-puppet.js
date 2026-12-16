/* dom-to-puppet.js — deterministic live-page → Puppet Script v0.1 abstraction.
 *
 * Runs IN the rendered page (the soma-feedback chip's context), not server-side:
 * a VPS refetch of the URL would get a logged-out, un-hydrated shell. This walks
 * what the reader is actually looking at.
 *
 * Deliberately rule-based, no LLM. The value of Puppet Script is its small closed
 * vocabulary (25 element kinds); mapping HTML onto it is classification, not
 * generation. An LLM pass belongs AFTER this, for judgment calls only
 * (is this region a card? which action is @primary?), never for structure.
 *
 * Returns { script, stats, losses } — `losses` is the honest list of what the
 * abstraction dropped, so the round-trip never silently pretends to be lossless.
 *
 * Authorship: Mike Wolf + Claude (Opus 4.8, CCc), 2026-07-23.
 */
(function (global) {
  const MAX_LABEL = 110;

  const clean = (s) =>
    (s || '').replace(/\s+/g, ' ').trim().replace(/"/g, '’');
  const lab = (s) => clean(s).slice(0, MAX_LABEL);

  const SKIP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|SVG|TEMPLATE|LINK|META|BR|HR|PATH|IFRAME)$/;

  // Site instrumentation must never become part of the sketch. Missing `smgr`
  // here once let the SomaManager FAB ("✦") be abstracted as the screen's
  // @primary action — the widget that exists to request redesigns became the
  // subject of one.
  const CHROME_SELECTOR = [
    '[class*="soma-feedback"]',
    '[id*="soma-feedback"]',
    '[class^="smgr"]',
    '[id^="smgr"]',
    '[class*="jared"]',
    '[data-soma-widget]',
  ].join(',');

  function isChrome(el) {
    return !!el.closest(CHROME_SELECTOR);
  }

  // Deliberately NOT checking opacity. Scroll-reveal animations park content at
  // opacity:0 until an IntersectionObserver fires, and treating that as "hidden"
  // silently drops whole components (it ate mike-wolf.com's 8-card universe
  // grid). Genuinely hidden content uses display:none / visibility:hidden.
  function visible(el) {
    const cs = global.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  }

  // A run of siblings sharing a class is a collection, not N loose elements.
  // This is what turns a card grid into `list ... from <stub>` — the shape an
  // admin can actually redesign.
  function repeatedGroup(el) {
    const kids = [...el.children].filter((c) => !SKIP_TAGS.test(c.tagName));
    if (kids.length < 3) return null;
    const cls = kids[0].className;
    if (!cls || typeof cls !== 'string') return null;
    if (!kids.every((k) => k.className === cls)) return null;
    return kids;
  }

  // Fallback label from a class name, minus animation/layout noise, so a grid
  // doesn't end up labelled "universe-grid reveal".
  const NOISE = /^(reveal|grid|row|col|wrap|wrapper|container|inner|list|items?|flex|stack|is-[\w-]+|js-[\w-]+)$/;
  function classLabel(el) {
    const cls = typeof el.className === 'string' ? el.className : '';
    const token = cls.split(/\s+/).filter((t) => t && !NOISE.test(t))[0];
    if (!token) return 'Items';
    return lab(
      token
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
    );
  }

  // Text sitting directly in a container (not wrapped in <p>) is invisible to an
  // element-only walk. Footers are the usual casualty.
  function ownText(el) {
    return clean(
      [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join(' ')
    );
  }

  function textOf(el) {
    return lab(el.textContent);
  }

  function buildApp(doc, losses) {
    const nav = doc.querySelector('nav, [role="navigation"]');
    if (!nav) {
      losses.push('No <nav>/role=navigation found — no app block emitted.');
      return null;
    }
    const links = [...nav.querySelectorAll('a')]
      .filter((a) => clean(a.textContent))
      .map((a) => clean(a.textContent));
    const brand =
      clean((nav.querySelector('[class*="logo"],[class*="brand"]') || {}).textContent) ||
      clean(doc.title.split(/[—|–\-]/)[0]);
    return { brand: brand || 'App', items: [...new Set(links)].slice(0, 8) };
  }

  function classify(el) {
    const tag = el.tagName;
    const role = el.getAttribute('role');

    if (tag === 'BUTTON' || role === 'button' || (tag === 'INPUT' && /^(submit|button)$/i.test(el.type)))
      return 'button';
    if (tag === 'TEXTAREA') return 'field-multiline';
    if (tag === 'INPUT' && !/^(hidden|submit|button)$/i.test(el.type)) return 'field';
    if (tag === 'SELECT') return 'field-select';
    if (tag === 'IMG') return 'image';
    if (tag === 'A') return 'link';
    if (/^H[1-6]$/.test(tag)) return 'heading';
    if (tag === 'P' || tag === 'BLOCKQUOTE') return 'text';
    if (tag === 'UL' || tag === 'OL') return 'list';
    if (tag === 'TABLE') return 'table';
    if (tag === 'FORM') return 'form';
    if (tag === 'SECTION' || tag === 'ARTICLE') return 'region';
    if (tag === 'FOOTER') return 'region';
    return null;
  }

  function fieldLabel(el, doc) {
    if (el.id) {
      const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) return lab(l.textContent);
    }
    const wrap = el.closest('label');
    if (wrap) return lab(wrap.textContent);
    return lab(el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.name || 'Field');
  }

  function domToPuppet(opts) {
    opts = opts || {};
    const doc = opts.document || global.document;
    // `rootElement` (2026-08-02) is for callers that already HOLD the element —
    // Live Edit hands over the region under the admin's cursor, and asking it to
    // synthesise a selector just so we can look the element back up would be a
    // round trip through exactly the brittle thing this file refuses to use as a
    // key elsewhere. `root` (a selector) still works unchanged.
    const rootEl = opts.rootElement || (opts.root ? doc.querySelector(opts.root) : doc.body);
    if (!rootEl) throw new Error(`root selector not found: ${opts.root}`);
    const MAX_ELEMENTS = opts.max || 70;

    const losses = [];
    const stubs = [];
    const body = [];
    let emitted = 0;
    let heroDone = false;
    let primaryAssigned = false;
    let stubSeq = 0;

    const scope =
      opts.root || opts.rootElement
        ? rootEl
        : doc.querySelector('main, [role="main"]') || rootEl;
    const app = buildApp(doc, losses);

    function emit(line, depth) {
      body.push('  '.repeat(depth + 1) + line);
      emitted++;
    }

    function walk(el, depth) {
      if (emitted >= MAX_ELEMENTS) return;
      for (const child of el.children) {
        if (emitted >= MAX_ELEMENTS) {
          losses.push(`Truncated at ${MAX_ELEMENTS} elements — page is larger than one sketch.`);
          return;
        }
        if (SKIP_TAGS.test(child.tagName)) continue;
        if (isChrome(child)) continue;
        if (child.closest('nav, [role="navigation"]')) continue;
        if (!visible(child)) {
          losses.push(`Skipped hidden element <${child.tagName.toLowerCase()}>.`);
          continue;
        }

        const kind = classify(child);

        // --- hero: first H1 plus its following paragraph ---
        if (kind === 'heading' && child.tagName === 'H1' && !heroDone) {
          heroDone = true;
          const sub = child.nextElementSibling;
          const subtitle =
            sub && sub.tagName === 'P' ? lab(sub.textContent) : '';
          emit(
            `hero { title: "${textOf(child)}"${subtitle ? `, subtitle: "${subtitle}"` : ''} }`,
            depth
          );
          if (subtitle) sub.dataset.__puppetConsumed = '1';
          continue;
        }

        if (child.dataset && child.dataset.__puppetConsumed) continue;

        // A repeated-sibling collection (card grid, tile row) is one `list`,
        // not N loose elements. Checked before the per-tag switch so a grid of
        // <a> cards doesn't degrade into a pile of links.
        if (kind !== 'list' && kind !== 'table' && child.tagName !== 'NAV') {
          const group = repeatedGroup(child);
          if (group) {
            const name = `set${++stubSeq}`;
            stubs.push({
              name,
              rows: group.slice(0, 5).map((g, i) => ({
                id: `i${i + 1}`,
                title:
                  lab((g.querySelector('h1,h2,h3,h4,strong') || g).textContent) ||
                  `Item ${i + 1}`,
              })),
            });
            if (group.length > 5)
              losses.push(`Collection "${name}" had ${group.length} items; stub keeps 5.`);
            const prev = child.previousElementSibling;
            const glabel =
              prev && /^H[1-6]$/.test(prev.tagName) ? textOf(prev) : classLabel(child);
            emit(`list "${glabel}" from ${name}`, depth);
            continue;
          }
        }

        switch (kind) {
          case 'heading':
            emit(`label "${textOf(child)}"`, depth);
            break;

          case 'text': {
            const t = textOf(child);
            if (!t) break;
            if (clean(child.textContent).length > MAX_LABEL)
              losses.push(`Prose truncated to ${MAX_LABEL} chars: "${t.slice(0, 40)}…"`);
            emit(`text "${t}"`, depth);
            break;
          }

          case 'button': {
            const role = !primaryAssigned ? ' @primary' : '';
            primaryAssigned = true;
            emit(`button "${textOf(child) || 'Button'}"${role}`, depth);
            break;
          }

          case 'link':
            emit(`link "${textOf(child) || child.getAttribute('href') || 'Link'}"`, depth);
            if (child.getAttribute('href'))
              losses.push(
                `Link destination "${child.getAttribute('href')}" dropped — Puppet v0.1 has no cross-page nav action.`
              );
            break;

          case 'field':
            emit(`field "${fieldLabel(child, doc)}"${child.required ? ' @required' : ''}`, depth);
            break;
          case 'field-multiline':
            emit(`field "${fieldLabel(child, doc)}" @multiline`, depth);
            break;
          case 'field-select':
            emit(`field "${fieldLabel(child, doc)}" @select`, depth);
            break;

          case 'image':
            emit(`image "${lab(child.getAttribute('alt') || 'Image')}"`, depth);
            break;

          case 'list': {
            const items = [...child.querySelectorAll(':scope > li')];
            if (items.length < 2) {
              walk(child, depth);
              break;
            }
            const name = `list${++stubSeq}`;
            stubs.push({
              name,
              rows: items.slice(0, 5).map((li, i) => ({
                id: `i${i + 1}`,
                title: lab(li.textContent) || `Item ${i + 1}`,
              })),
            });
            if (items.length > 5)
              losses.push(`List "${name}" had ${items.length} rows; stub keeps 5.`);
            const heading = child.previousElementSibling;
            const listLabel =
              heading && /^H[1-6]$/.test(heading.tagName) ? textOf(heading) : 'Items';
            emit(`list "${listLabel}" from ${name}`, depth);
            break;
          }

          case 'table':
            emit(`table "${lab((child.querySelector('caption') || {}).textContent) || 'Table'}"`, depth);
            losses.push('Table abstracted to a bare `table` element — columns dropped.');
            break;

          case 'form':
          case 'region': {
            const before = emitted;
            const held = body.length;
            emit(`region {`, depth);
            const own = ownText(child);
            if (own) emit(`text "${own.slice(0, MAX_LABEL)}"`, depth + 1);
            walk(child, depth + 1);
            if (emitted === before + 1) {
              // Nothing inside survived — drop the empty shell rather than
              // emitting `region { }`, which reads like a deliberate blank.
              body.length = held;
              emitted = before;
              losses.push(`Empty <${child.tagName.toLowerCase()}> dropped — no abstractable content.`);
            } else {
              body.push('  '.repeat(depth + 1) + '}');
            }
            break;
          }

          default: {
            const own = ownText(child);
            if (own && !child.children.length) {
              emit(`text "${own.slice(0, MAX_LABEL)}"`, depth);
              break;
            }
            walk(child, depth);
          }
        }
      }
    }

    walk(scope, 0);

    const title = lab(doc.title) || 'Page';
    const regionHeading =
      (opts.root || opts.rootElement) && rootEl.querySelector('h1,h2,h3');
    const screenName =
      lab((regionHeading || doc.querySelector('h1') || {}).textContent) || title;

    const lines = [`puppet "${title}" version "0.1"`, 'theme: soma-sketch', ''];
    if (app) {
      lines.push(`app "${app.brand}" {`);
      lines.push(`  logo: "${app.brand}"`);
      lines.push(`  items: [${app.items.map((i) => `"${i}"`).join(', ')}]`);
      lines.push('}', '');
    }
    for (const s of stubs) {
      lines.push(`stub ${s.name} {`);
      for (const r of s.rows) lines.push(`  { id: "${r.id}", title: "${r.title}" }`);
      lines.push('}', '');
    }
    lines.push(`screen "${screenName}" {`);
    if (app)
      lines.push(
        `  navbar top { logo: "${app.brand}", items: [${app.items.map((i) => `"${i}"`).join(', ')}] }`
      );
    lines.push(...body);
    lines.push('}');

    if (!primaryAssigned)
      losses.push('No button found — sketch has no primary action to redesign around.');

    return {
      script: lines.join('\n'),
      stats: { elements: emitted, stubs: stubs.length, url: doc.location && doc.location.href },
      losses: [...new Set(losses)],
    };
  }

  global.domToPuppet = domToPuppet;
  if (typeof module !== 'undefined' && module.exports) module.exports = { domToPuppet };
})(typeof window !== 'undefined' ? window : globalThis);
