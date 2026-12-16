# boot/vendor

Copied unchanged from other repos, so Jared's library mounts the real parts instead of rebuilding them.
Do not edit these files here: change them at the source and copy them again.

| Here | Source | Commit |
|---|---|---|
| `soma-play/*.js` | eldrgeek/soma-platform `packages/soma-play/src/` (PlayMaker's script parts) | `2d70f81` |
| `soma-play/playmaker/print.js` | the same, `src/playmaker/print.js` (PlayMaker's PDF writer, bundled from eldrgeek/playmaker `84f7888`) | `2d70f81` |
| `soma-rooms/bar-layout.js` | eldrgeek/soma-rooms `packages/client/src/bar-layout.js` (the room's control bar as data; used by `boot/rooms-bar.js`) | `6e3a346` |
| `soma-speech.js` | eldrgeek/soma-platform `packages/soma-speech/src/soma-speech.js` (the SOMA mic) | `2d70f81` |

`test-rooms-bar.mjs` compares `soma-rooms/bar-layout.js` with a soma-rooms checkout when there is one. `test-library-parts.mjs` checks each other file's SHA-256 against the list in that test, so an edit here fails CI.

Copied 2026-11-30 by Claude (Opus 5.5) for Mike Wolf.
