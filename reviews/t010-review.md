# T010 review: debounced parse worker + swagger preview (attempt 1, merge reconciliation)

**Verdict: accept.** Criteria 5 (p95 < 250ms, release build) and 6 (big-10k responsiveness) are carried
forward to the Windows acceptance run (K008). A miss on either one holds the increment.

## What I checked myself
- No conflict markers anywhere in `src/` (I grepped for `<<<<<<<|=======|>>>>>>>`).
- `editorController.ts`: the T010 wiring survived the merge. `markKeystroke` and the debounced `requestParse` run on every
  content change. New docs and language switches parse immediately through `notifyLanguage`. `syncParseMarker` mirrors
  the `stale`/`empty-invalid` status as an `apicoord-parse` marker. Main's `registerShortcuts` and `editorHasTextFocus` are intact.
- Both branches' reset logic survived. `fileActions.applyOpened` calls `resetPreview()` **before** `editor.load()`.
  This order matters: `lastShownSeq = seq + 1`, so calling it after load would drop the new file's immediate parse.
  `close()` calls `clear()`, then `resetPreview()`, which also cancels a pending debounce.
- `parseClient.ts`: `PARSE_DEBOUNCE_MS = 200`, stale-reply drop (`seq < lastShownSeq`), and hash skip with no `setSpec`. All match §6.2.
- Stand-in guards (`typeof ed.addCommand`, `typeof setModelMarkers`): the guarded paths are still exercised.
  The task_t012 shortcuts fake and the task_t011 fakeMonaco implement `addCommand`, and the task_t010 helpers and t011 implement
  `setModelMarkers`. These guards exist only for stand-ins, which is mild production noise (S013/S030), but they hide no coverage.

## Issues (none block the task)
- The test evidence comes from reports only. The gate shows `cargo not found`, and neither the implementer nor QA pasted real
  vitest output. I'm accepting because the change touched one comment and the code paths I read are correct.
- QA's `tests_added` is empty, although the task_t010 tests were QA-authored test-first (S025).
- QA's criterion 2 and 3 evidence correctly says swagger-ui-react is faked in jsdom. The manual recipe must check
  the real swagger DOM for all four Petstore variants and confirm there is no "Try it out" button.
