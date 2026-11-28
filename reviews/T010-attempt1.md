# Review T010 attempt 1: PASS

This was a merge reconciliation of a comment-only conflict in editorController.ts. I checked it directly: no conflict markers in src; the T010 parse and marker wiring and main's shortcut binding both survived; resetPreview runs before editor.load() on open (required, because lastShownSeq = seq+1) and after clear() on close; parseClient matches the §6.2 debounce, stale-drop and hash-skip rules; the stand-in guards hide no coverage (the t011 and t012 fakes implement addCommand and setModelMarkers). Accepted, with the Windows release-build perf criteria 5 and 6 carried forward to the acceptance run. The test evidence comes from reports only (no cargo, no pasted vitest output).

## Issues
- Criteria 5 and 6 are carried forward: record keystroke-to-preview p50/p95 for Petstore and big-10k (cold and warm) on a Windows release build, plus big-10k typing responsiveness, in the increment report. A miss holds the increment (K008).
- The manual recipe must open all four Petstore variants (3.0/3.1, YAML/JSON) in the real swagger-ui-react DOM and confirm there is no 'Try it out' button, because jsdom fakes swagger.
- QA should list its test-first task_t010 files (parse_pipeline.test.ts, preview_pane.test.tsx, helpers.ts) in tests_added and paste real vitest output when the gate can't run.
- Optional cleanup: the stand-in guards in editorController (typeof addCommand / setModelMarkers) are only needed because of task_t010 helpers. Extend those helpers and drop the guards in a future tech-debt pass.

## Tests
not run
