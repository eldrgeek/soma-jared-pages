# Jared boot

_Mike Wolf's design (thread "SR: Speed up iteration with puppet prototyping", 2026-11-24); built by Claude Opus 5.5 on 2026-11-24. Design doc: https://claude.ai/artifact/UntWW3iJDKYwP9bEghrCAy_

The smallest Jared that can be used to design Jared. You design a flow on a full-screen pretend desktop by **show and tell**: point at things or drag them (show), and type or say what you mean (tell). A fast model turns each request into a few edit ops in about a second. When something needs real design, Jared says it's thinking, and a stronger model works it out in the background while you keep going.

Open `/boot/` (locally `npm start`, then http://localhost:3000/boot/).

_Round 2 (Mike's notes of 2026-11-24, same thread; built by Claude Opus 5.5 the same day): chat-first landing, the flow as a branching graph beside the view, the model panel, a canvas of states, Rehearse, and capturing a real app into Jared._

## View, model, controller

Mike's reading: the **view** is the screen; the **model** is what the mock remembers (its variables); the **controller** is the graph of which action moves the model where. All three sit side by side:

- **Screen / Canvas** (top bar): one screen full size, or every state of the app as frames on one canvas, like Figma. Click a frame to open that state.
- **Graph** (side): *Flow* draws the steps as a graph; a ◆ marks a decision, and each branch keeps its own column. *App states* draws every state reachable by clicking, worked out from `when` and `on.click`. Click a node to open it.
- **Model** (side): each variable, its value now and where Try, Play and Rehearse start. Change *Now* to look at another state; *Make start* saves it.
- Each side has its own chat box. What you say in the side box is about the flow, states or variables; the bottom box is about the screen.

## Starting

`/boot/` opens on a chat box in the middle ("What shall we make?"). Once something exists it moves to the bottom. Or start from a seed, or from a real page:

- **Copy a page to Jared** (bookmarklet on the landing page): on any page, it copies the whole page into Jared as pinned shapes.
- **Puppet** (2026-11-28): keep that page open. In Try, a click on a copied part clicks the same part on the real page; the page settles, Jared copies it again, and a screen it hasn't seen becomes a new state with the clicked part wired to it. Using the copy captures the app's behaviour, signed in, in your own browser. A page whose security policy blocks outside scripts (ChatGPT, for one) can't run the bookmarklet; use Yeshie for those.
- **Copy a tab with Yeshie** (start screen, shown when the Yeshie extension is in this browser): Yeshie's own window lists your tabs, you pick one, and Jared copies and drives it through Yeshie (eldrgeek/yeshie `src/jared-bridge.ts`). It works on pages that block outside scripts and follows real page loads. Jared never sees your tab list.
- **`tools/abstract-app.mjs`** does more: it copies the page, then clicks each control on a fresh copy, and turns whatever opens (a menu, a dialog, a new page) into a state, wired to the control that opened it. Destructive-looking controls (delete, sign out, archive …) are never clicked.

```
SOMA_ROOMS=~/Projects/soma-rooms node tools/soma-rooms-local.mjs 8899        # SOMA Rooms with a stand-in sign-in
node tools/abstract-app.mjs "http://127.0.0.1:8899/room.html?app=soma-rooms" boot/docs/soma-rooms-my-rooms.json \
  --reset http://127.0.0.1:8899/__jared/reset --token tok-jared-capture-mike-0000 --shots /tmp/real-shots
```

**The whole app (2026-11-29):** `--steps` clicks through to a screen behind clicks, `--media` gives it a pretend camera and microphone, and `tools/merge-captures.mjs` joins the captures into one design wired by the real controls. Design `soma-rooms` is made this way (with `livekit-server --dev` running, so calls work):

```
node tools/abstract-app.mjs "$U" home.json $R --max 20 --shots shots
node tools/abstract-app.mjs "$U" join.json $R --media --steps "Second Breakfast Club" --prefix join --max 10 --shots shots
node tools/abstract-app.mjs "$U" room.json $R --media --steps "Second Breakfast Club>>Join room" --prefix room --max 24 --shots shots
node tools/merge-captures.mjs boot/docs/soma-rooms.json --title "SOMA Rooms (copied)" home.json join.json room.json \
  --link "home:Second Breakfast Club=join" --link "join:Join room=room" --link "room:Leave=home"
node tools/compare-copy.mjs soma-rooms /tmp/cmp shots      # real beside copy, and how much of each screen differs
```

The single-screen run below took 62 s: 39 parts on My rooms, 15 states (New room dialog, Invite, the ⋯ menus, bulk-select bar, filters, docked layout). `--reset` puts the app back before each click, so a pin or a filter one click saved can't leak into the next.

## Modes

- **Edit**: everything answers to the hand (Mike, 2026-11-27). Click selects a thing (and points at it for the next tell). Drag moves it: windows, notes and captured shapes go where you drop them; things in a column or row land where the yellow line shows, in the same holder or another. The yellow corner handle resizes it. Double-click words to change them (Enter keeps, Escape drops); that covers text, buttons, captured shapes, notes, dialog titles, tab titles and addresses. Delete removes the selection. Undo covers all of it.
- **Point**: click things to point at them (Shift-click for more than one), then tell Jared what you mean.
- **Try**: click the mock's buttons and watch it react.
- **Rehearse**: the person does each step on their own in the mock. No arrow; it appears after 8 s, after two wrong clicks, or on *Show me*. The end shows time, hints and extra clicks. (Mike: "have the user do the thing in a mock.")
- **Play**: walk the flow as a newcomer. The top band shows the person's lane (yellow), the computer's lane (blue) and the tells (purple). Steps move on by a click, a drag reaching a target, a Done, a simulated signal, or a timeout.
- **Puppet is where a copy starts** (Mike, 2026-12-03: "The default is to go into puppet mode after capturing a web page ... as we use the app, we find out more and more about it"). A copy made by a Tell, by "Copy a tab with Yeshie" or by the bookmarklet opens in Puppet. With Yeshie, the pointer over the copy moves the real mouse in the real tab (Yeshie's `pointer`, through `chrome.debugger`, so CSS `:hover` and hover menus answer), and a yellow cursor shows where it is. A click presses with the real mouse, so the page plays its own press and click animations. When the pointer rests on a part for 0.7 s, Jared copies the real page and learns what the hover did (`learnFromHover` in `capture-doc.js`): a new look for that part (`props.hover`, shown when the pointer is over it in Try, Play and Puppet), or a menu or tooltip it opened, kept as a state wired with `on.hover` and an `area` it stays open over. Leaving Puppet lets go of the mouse. Chrome shows its "being debugged" bar while Puppet holds the mouse. `test-puppet-cursor.mjs` runs all of it with Yeshie loaded (`YESHIE_EXT`); `test-hover-learn.mjs` checks the learning.
- **Explore** (2026-12-04): Puppet on its own. Mike: "can we make a mode called explore where the AI goes to the next level?" Jared clicks through the real app and learns each screen and hover, as Puppet does from your clicks. `explore.js` picks the next control: the shallowest screen with one untried, top to bottom. Yeshie reloads the address the copy came from (its `goto` request, same site only) and replays the clicks that reach that screen, the pointer rests on the control so its hover is learned, then it presses it. It goes 3 clicks deep, tries up to 15 controls a screen and 40 a run, and shows its count as it goes; press Explore again to go on, or any mode to stop. It never presses a field, a switch, a link to another site, or a control whose words say it saves, sends, buys, deletes, joins or signs out (`WRITES` in `explore.js`), because it runs in your signed-in app. `test-explore.mjs` runs it on a three-screen app: 5 screens, 2 hovers, 24 s, Delete never pressed.
- **Edits while playing** (2026-12-02): Play, Rehearse and Puppet draw their own copy of the design, and a change made meanwhile goes onto it at once, keeping the variables and the step: a Tell, an undo, a learned state, or a save from another Jared tab in the same browser (Edit in one window, Puppet in another). Before this, the copy was made only when the mode started, so an edit showed in Edit but not in Puppet. `test-puppet-live-edit.mjs` checks it.
- **Build brief**: downloads the flow (both lanes, branches, tells, what needs new code, timings) and the doc, for a builder session to build from. That is the loop that improves Jared: design the next Jared feature in `docs/jared-self.json`, play it, hand the brief to a builder.

## Files

| File | What it is |
|---|---|
| `ops.js` | The doc model and the edit ops (insert, update, move, remove, set_vars, add/update/move/remove_step). All or nothing, validated. |
| `library.js` | The components. Each is `{ type, kind, about, props, render(node, ctx) }` using only the DOM, so a real app can import the same module. `about` is what the model reads. |
| `stage.js` | Draws a doc and handles the hands: drag, resize, point, click. |
| `app.js` | The show-and-tell loop, landing, side panel, canvas, steps, Play and Rehearse, undo, build brief, voice. |
| `graph.js` | The flow graph and the app-state graph (worked out from the doc, never stored), their layout and drawing, and the model's known values. |
| `library-seesay.js` | Seesay's own parts (talking button, board grid, sentence strip, home cards, v2 home tiles, learner camera, saved photo, fading ladder) for Howard Shane's app; design `seesay`, symbols in `assets/seesay/` (Mulberry, CC BY-SA 4.0). |
| `library-voice.js` | Voice parts for any design: a spoken line (`voiceline`), a person's voice switch (`voiceconsent`), voice settings (`voicepicker`) and a narrated walk-through (`narration`: caption, spoken line, spotlight and screen change per step, the script for a narrated demo). The rule: a line plays in a real person's voice only if they approved it and their switch is on. |
| `soma-signin.js` | The SOMA Auth sign-in flow, DOM only (a port of PlayMaker's `@soma/signin`): Google first, the email link, password, codes, recovery. A real app calls `mountSomaSignin(el, { auth: supabase.auth, config })`; Jared drives it with `mockAuth()`. |
| `library-soma.js` | SOMA's own parts: `somasignin`, the sign-in screen, which acts out the whole flow in Play and sets `auth=in` plus its `then`. Design `soma-signin`. |
| `shell.js` | Jared's own screen as a doc (`jared-live`): top bar, side tabs, Tell boxes. Edit it in Jared and Jared changes live. |
| `feedback.js` | The feedback chip: point at any part of Jared, say what to change, see what the builder did. |
| `extension-install.js` | Adding any browser extension, with a practice run first (Mike, 2026-11-28: the SOMA Guide install from SOMA Rooms, made general). The steps and their done-checks, the practice store and Chrome's boxes, the hello check for our own extensions. A real page calls `mountExtensionInstall(el, { ext: 'soma-guide' })` or passes `{ name, storeUrl }` for any other. |
| `library-install.js` | The `extinstall` part, which acts the whole flow out in Try and Play against a stand-in store. Design `extension-install`. |
| `library-basics.js` | Everyday screen parts under the SOMA component catalog's words: `field` (text, multiline, select, date, with the SOMA mic), `list` (rows that set variables), `table`, `card`, `composer` (message box with mic and Send), `toast`, `badge`, `tabs` (switches a variable). Design `parts`. |
| `library-play.js` | PlayMaker's script parts, mounted from soma-platform's `soma-play` copied unchanged into `vendor/`: `play-view`, `stage-read` and `line-run` (the browser's voices, through Stage Read's own player), `play-print` (PlayMaker's PDF writer). Also `attachMic`, the SOMA mic (`vendor/soma-speech.js`). Design `parts`. |
| `library-appkit.js` | PlayMaker's app chrome redrawn as DOM parts with PlayMaker's rules: `usagechip` (cap tones, says why at the cap), `commandpalette` (PlayMaker's command scoring), `menubar` (Docs-shaped; PlayMaker's nine menus by default), `dropzone` (a real file input that takes drops; a refusal names what works), `rename`, `tooltip`. Design `parts`, App chrome tab. |
| `add-extension.html` | One page to send a newcomer: `?ext=soma-guide`, or `?name=…&store=<Chrome Web Store link>`; `&speak=1` reads each step aloud, `&back=/path` goes there at the end. |
| `capture.js` | Runs inside any page: copies what's on screen into `shape` nodes. |
| `capture-doc.js` | A doc from one capture, and the bookmarklet. |
| `../tools/abstract-app.mjs` | Copies a page and clicks through it to find its states. |
| `../tools/merge-captures.mjs` | Joins several captures into one design, one screen each, wired by the controls that move between them. |
| `../tools/compare-copy.mjs` | The real screen beside the copy for each state, with the differences in red and a score, so a fix round shows its gain. |
| `../tools/soma-rooms-onboarding.mjs` | Design `soma-rooms-onboarding`: walks a newcomer through SOMA Rooms' own setup script (`setupState` in soma-rooms `server/src/setup.js`) and writes each step it gives as a Jared step over the copied onboarding room. Run it again when setup.js changes. |
| `../tools/soma-rooms-local.mjs` | SOMA Rooms run locally with a stand-in sign-in and a reset, for capture. |
| `docs/*.json` | Seed designs: SOMA Rooms My rooms (captured), the SOMA Guide store install (from soma-rooms onboarding v2), Jared itself, and blank. |
| `../netlify/functions/lib/boot-core.js` | The prompt and the model calls. Fast: Sonnet 5.5, low effort. Think: Opus 5.5, as a background function with the result in Blobs. |

## Behaviour is data

Any node may carry `when: "store=caution"` (shown only while the variables match) and `on: { click: "store=adding, next" }` (sets variables; `next` ends the current step). That is how a mock store "behaves like the real store" without code, and it's what the model edits. Behaviour that truly needs code goes into the doc notes as `NEEDS CODE: <component>: <behaviour>` and lands in the build brief.

## Measured on 2026-11-24 (model time, Claude CLI locally)

| Request | Model time | Changes |
|---|---|---|
| Point at the pop-up's heading, "make this say …" | 0.9 s | 1 |
| Room talk ("Eric is going to love this") | 0.6 s | 0 |
| Pop-up wider, start bottom left | 4.6 s | 3 |
| "Nothing happened?" button back to Add to Chrome | 5.2 s | 4 |
| Capture feature for Jared itself (fast path) | about 17 s | 10 |
| Think: the whole ChatGPT connector path | 71 s (Opus) | 21 |

Through the CLI each call also pays about 3.5 s of start-up, which a server calling the API directly does not. Prompt caching for the doc is the next speed-up.

## Not yet

- Capture from real pages (CDP for pages, a native app for Chrome's own boxes): the doc has the design.
- A library drawer to drag components in (designed in `docs/jared-self.json`, marked NEEDS CODE).
- Saving designs on the server (they live in the browser and in Save / Build brief downloads).
- Using it inside a SOMA room, with voice from the room's mic.

## Measured on 2026-11-24, round 2 (end to end in the page, Claude CLI locally, so 2 to 4 s more than the live site)

| Request | Time | Changes |
|---|---|---|
| Landing: "Make a Chrome window with a sign-up card …" | 6.2 s | 1 |
| Captured My rooms (about 600 parts): point at + New, "say + New room and make it green" | 5.5 s | 1 |
| Side chat: "Add the flow: click + New, then type a name and click Create room" | 10.4 s | 2 |

## Estate folders: a design used as an app (2026-11-30)

_Mike Wolf asked (EM thread "Design a dashboard to organize projects"): "Is there a way to organize Claude Projects into Folders? If not, what about a dashboard that lets us organize things the way we want and then link back to projects and Threads? ... let's do it in Jared!" claude.ai has no folders for Projects (checked 2026-11-30: Pin and Reorder only; only plain chats get sections). Built by Claude Opus 5.5._

Open `/boot/?doc=estate-folders` in a browser that has the admin key. Every claude.ai Project is a card in a folder; ↗ opens the Project, ▸ shows its threads, and each thread title opens that thread. Drag cards and threads between folders, double-click a name to rename it, **+ New folder** adds one, the find box filters by words or `#tag`, and telling Jared works as on any design ("put everything about Yeshie in a folder called Yeshie", "tag SOMA Rooms urgent"). Thread dots: blue working, red needs you, green ready for review, hollow resolved.

What it added to Jared:

- **Parts** (`library-estate.js`): `folder`, `projectcard`, `threadlink`, `finder`. A part may now say `holder: true` to take drops in Edit mode (before, only window, popup, dialog, column and row could), and a part may change the design itself through `ctx.commit(ops)` (fold a card, add a folder), with undo.
- **Links out**: a part can carry a real `https://` link that opens in a new tab in any mode; anything else is not drawn as a link.
- **Designs saved on the server** (`/jared/designs`, Blobs store `jared-designs`, admin key only): listed first in the picker, saved a moment after each change, and the same in any browser with the key. If another browser or the feed saved first, this browser's changes are replayed on the newer copy (409 → rebase). Private designs never ship in `docs/`.
- **A feed** (`POST /jared/designs?name=…&feed=1`): new things land in the design's inbox (or inside their parent, when that is already placed); things already there keep their place and the names Mike gave them, and only the fields the feed owns (link, state, date) are refreshed. `tools/estate-folders.mjs` builds the first arrangement and the feed from a scan (Projects from claude.ai, threads from each project's `list_threads`, else the estate's lists) and `--push`es them.
- `side: false` on a design opens it with the side panel shut.

### v2: what waits on Mike, artifacts, nested folders, Finder's columns (2026-11-30 evening)

_Mike: "open a project and then see the threads and artifacts, again, organized in some way ... projects that have open threads that are waiting for something from [me] ... if I hover over a thread that is waiting I can see what it is waiting for ... nested folders ... the way finder does ... Maybe there is some human factors research". Built by Claude Opus 5.5._

Three tabs, from the research on how people find their own things:

- **Board** is the overview (Shneiderman's "overview first"). Folders nest (drag one into another, or **+** on a folder's head) and fold shut. Each folder and card shows a red count of what inside it waits on Mike and a green count of what is ready for his review, so he can see where to go without opening anything (information scent, Pirolli & Card). Only what needs Mike is red, against alarm fatigue.
- **Columns** is Finder's column view (Miller columns): folders, then a folder's inside, then a Project's threads and artifacts, then a thread's artifacts, with a preview of what is picked and a path bar back up. A multi-column browser beat a tree and a list for walking a hierarchy in Microsoft Research's comparison, and real folder trees are about three levels deep (Bergman et al. 2010), which is what fits on screen. Drag a row onto a folder to file it.
- **Needs you** lists everything that waits, oldest first: waiting on you (a decision, or a step only Mike can take), ready for your review, and his own asks the team still owes, each with what it waits for, in words, and the folder it is filed in.

Hover a thread (or tap its dot, since a phone has no hover) for what it waits for, since when, and a link. Inside a card, open threads come first, then artifacts no listed thread claims, then the resolved threads, folded; a thread's ◇ count opens the artifacts it made. Mike's arrangement stays his: people find their things by walking their own folders rather than searching (Bergman et al. 2008) and keep folders when offered alternatives (Jones et al. 2005).

What it added to Jared: a holder can say what it `accepts` (a thread takes its artifacts, so a thread dropped on a thread lands beside it), `ctx.parent(id)`, and `ctx.redraw()` for screen-only state (the open column, a fold that is not saved). Parts: `views`, `artifactlink`, `columns`, `needslist`. The feed now carries `wait`, `need` and `since` on every thread (empty when nothing waits, so an ended wait clears), `needs` on a card for waits no listed thread holds, artifacts under the thread that made them, threads the scan lacks (named by what they shipped until titled), and a **desk** card for a project with a code but no claude.ai Project (its ↗ opens its home in projects-meta). Waits come from the Work Log's Needs you data (`--worklog`); a resolved thread waits for nothing, whatever an older list says. `--loader file.js` writes a script to run in a browser tab on the site: it upgrades a v1 design in place (`upgrade()`, keeping every folder and card where Mike put it), then feeds it.

### Drops that land, and shortcuts (2026-12-01)

Mike, 2026-12-01: the screen jumped back after a drop, a couple of dropped cards vanished, and he wanted to see the thing he was dragging. And: "create a work-in-process folder and move things from the SOMA platform into the work in process, but have them not leave the SOMA platform."

- **Nothing vanishes.** The two lost cards had been dropped on another card and gone inside it, folded. Parts now say where they go (`goesIn`): a Project card lands in a folder or on the board, beside the card it was dropped on. A folded holder opens when something lands in it (`dropOpens`).
- **The view stays put.** A redraw puts every scrolled box back where it was.
- **The dragged thing follows the pointer**, the folder it will land in is outlined, and holding the pointer at the edge of the page scrolls it (after a quarter second, faster nearer the edge).
- **Shortcuts.** Hold Option (Alt) while dropping, and a shortcut (↪) to the card, thread, artifact or folder is filed there; the original stays where it was. A shortcut shows its original live, with a line saying where the original lives. Folding or renaming it changes only the shortcut; deleting it never deletes the original; its red and green counts are the original's, and Needs you lists each thing once, at its own home. Columns opens a shortcut as its original. If the original goes, the shortcut says so instead of disappearing.

Prior art: macOS aliases (Option-Command drag); Google Drive shortcuts, which replaced files that lived in several folders at once in 2020-22 because two real homes confused people ([Drive help](https://support.google.com/drive/answer/10864219)); Trello mirror cards (2025); Asana's multi-homing. Bergman et al. 2013, "Folder versus tag preference" (JASIST 64:1995-2012), found people strongly prefer one folder home to many tags, so the original keeps one home and every second place is a marked shortcut.

### Focus: the board as Mike's priority board (2026-12-11)

_Mike, 2026-12-11 (EM thread "Turn Estate folders into my priority board"): "I think that this is a step in the right direction but i am not using it. I think that what is missing is a way for me to prioritize ... There is some balance I want between focused work on the main goal and work on 'other parts of the canvas' ... let's use that board as your tool to help us manage me." Built by Claude Opus 5.5._

A **Focus** tab, first and open by default. A board saved before it gets the tab the first time it opens (one saved edit, undoable).

- **Main goal**, named at the top, with the project codes that count toward it (default: SOMA Rooms as the future-of-work showcase; @SR and @CE). Every card is marked *main goal* or *canvas* against it. **Change** edits the goal, the codes and the target.
- **Now**, at most 3, ranked. **+ Now** is off while Now is full: one leaves first.
- **Done means used.** A Now card leaves with **✓ I used it** (into Used) or **Park**. A merge alone does not finish it.
- **This week**: threads started and things used, main goal against canvas, with the target (70%) as a line.
- **One to park**: the oldest open canvas thread that waits on nobody. Parking hides it here; it does not touch the thread on claude.ai.
- **Pick from**: open threads not in Now and not parked, main goal first. The find box filters it.

State lives in the `focus` part's props (`goal`, `codes`, `split`, `cap`, `now`, `used`, `parked`), so telling Jared "put the outside-guest thread in Now" works too.

Prior art: Kanban's WIP limit (Anderson 2010, and Little's law: less in progress, each thing finishes sooner); one objective in view (Doerr, *Measure What Matters*, 2018); the estate's own finding that adoption, not discovery, is the bottleneck (EM Practice Scout, 2026-11-07), hence done means used.

## The feedback chip and the builder

**Feedback** in the top bar: click it, click any part of Jared (its bar, its panels, or the design), and say what should change. The note goes to `/jared/boot-feedback`; a trusted note (sent with the admin key) is picked up by Jared's builder, which builds it as a PR and shows the result next to the note in the chip. How the builder works, and how Jared runs in Jared: [BUILDER.md](BUILDER.md).

## The request log

Each request (what was said, what was pointed at, the ops that came back, the time, any error) and each hand edit (drag, resize, words, move, remove) is written to the Blobs store `jared-boot-log`, one small record each, never the whole doc. It is there so the people improving Jared can see how it is really used. Read a day with `GET /jared/boot-log?day=YYYY-MM-DD` and the header `x-jared-log-key` (preferred, so the key stays out of addresses and server logs; `&key=` also works). The key is the site's `JARED_BOOT_LOG_KEY` environment variable on Netlify, set 2026-11-27 with Mike's go; with no key set nobody can read the log. A change to it takes effect on the next deploy. Locally the log is in memory and `GET /jared/boot-log` needs no key.
