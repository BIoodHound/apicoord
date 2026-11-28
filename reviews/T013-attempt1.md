# Review T013 attempt 1: PASS

All 4 criteria met and verified by reading StatusBar.tsx, fileActions.ts and status_bar.test.tsx. The tests are behavioural: they drive the real fileActions with a mocked invoke, include negative and edge cases (LF majority, one-time note, override reset on open), and assert the exact IPC call list to prove there is no prompt. One-file change, inside the frontend lane, minimal. Minor cosmetic gap: the mixed flag is cleared on clean saves.

## Issues
- Non-blocking follow-up: fileActions.applySaved always sets mixedEol=false, so after a clean (unedited) save of a mixed-EOL file the '(mixed)' label disappears although the bytes on disk are unchanged; architecture §5.1 clears mixed_eol only on an edited save. Keep the flag when the save was clean.
- Non-blocking: QA reported tests_added: [] although src/__tests__/tasks/task_t013/status_bar.test.tsx is the task's test-first file; list it.
- Non-blocking: no vitest output was pasted by the gate or QA; the 56/56 count is reported only. Manual Windows check carried forward: eol-mixed.yaml edit + Ctrl+S shows the note with no dialog.

## Tests
not run
