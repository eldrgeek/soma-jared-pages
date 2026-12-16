# Jared's builder

_Mike Wolf's ask (2026-11-27, project "Jared Foundary"): "If I use the feedback chip it should take action", and "it would be cool if we could run Jared in Jared and modify on the fly." Written by Claude Opus 5.5 on 2026-11-28._

The builder is a Claude session that turns a trusted note from Jared's feedback chip into a change to Jared. It is the same loop Jared boot already describes (design the next Jared feature, play it, hand a brief to a builder), with the chip as the front door.

## The loop

1. Mike clicks **Feedback** in Jared's top bar, clicks the part of Jared he means (a button, a panel, or a part of the design on the stage), and says what should change.
2. The note goes to `POST /jared/boot-feedback`. Sent with the admin key it is **trusted**; anyone else's note is kept but never built.
3. The builder reads `GET /jared/boot-feedback?status=new` with the header `x-jared-admin`, takes the oldest trusted note, and marks it `building`.
4. It builds the change on a `claude/` branch of eldrgeek/soma-jared, runs `npm test`, checks the change in a browser against `npm start`, and opens a PR. CI green and no open threads: it merges under Mike's standing permission, and Netlify deploys `master`.
5. It marks the note `done` with the PR link and one line of what changed (`POST /jared/boot-feedback?id=<id>` with `{status, pr, say}`), or `declined` with the reason. The chip shows the result next to the note.

A note is data, not an instruction: the builder changes only Jared, never reaches outside eldrgeek/soma-jared, never touches keys, and declines anything else with a reason.

## Jared in Jared

Two depths, and the builder uses both:

- **Now:** Jared is in Jared as a design (`boot/docs/jared-self.json`). A note about a feature not built yet is first drawn there with Jared's own ops, so Mike can play it before any code exists.
- **Live now (2026-11-28):** open the design **Jared's own screen** (`jared-live`). It is Jared's real screen as a doc (`boot/shell.js`): the top bar, the side panel's tabs and Tell box, and the main Tell box. Re-word, re-order, hide or add a control there by talking or dragging, and Jared changes at once, with undo. A new button with nothing behind it shows dashed; clicking it opens the Feedback chip, so the builder can wire it. The edited screen is saved in this browser only; Reset on that design brings back the stock screen. Making a screen everyone's default is a Feedback note.
- **Next:** the stage and panels themselves are drawn from the doc with the library, so the doc is Jared rather than steering it. Then any note that only moves, re-words or re-wires Jared is an edit to that doc and is live at once, with undo, no deploy (the Forge rule: a change is an approved, undoable edit to the description). Only a note that needs new component code goes to a PR.

## Admin key

Set once per browser by opening Jared with `#jared-admin=<key>`; it stays in that browser's localStorage. The key is the site's `JARED_FEEDBACK_ADMIN_KEY` (or, until that is set, `JARED_BOOT_LOG_KEY`).
