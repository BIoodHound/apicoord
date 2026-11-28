# T013 review: status bar encoding / EOL / language / mixed-EOL note

**Verdict: accept** (attempt 1 of 3)

## Correctness vs spec
| # | Criterion | Result | Evidence (read by the auditor) |
|---|---|---|---|
| 1 | Encoding and EOL shown | met | `StatusBar.tsx` renders `ENCODING_LABELS`, ` BOM`, `LF`/`CRLF` (+ `(mixed)`). Tests cover UTF-8/LF and UTF-16 LE+BOM/CRLF, and negative assertions (no BOM, no CRLF) |
| 2 | Updates after open and Save As | met | Test opens twice and runs Save As to UTF-16 BE/LF; asserts that the bar changes each time. Driven through the real `fileActions` with a mocked `invoke` |
| 3 | Mixed-EOL note, no prompt | met | `fileActions.ts:84` builds `Mixed line endings: saved as ${eol}` from `SaveResult.eol`. Tests cover CRLF and LF majorities, `role="dialog"` absent, IPC call list exactly `[open_spec_dialog, save_spec]`, and the note clears on the next save |
| 4 | Language + override shown | met | A visible "Overridden" span appears only while `languageOverridden` is true. The test checks that it appears on change and disappears after opening another file (Q5) |

## Test quality
Good. The tests assert behaviour through the real dispatcher, not store shape. They include negative and edge cases (LF majority, one-time note, override reset) and an exact IPC call list for "no extra prompt or IPC". The header comment records why tooltip-only text does not count.

## Minor observations (not blocking)
- `applySaved` always sets `mixedEol: false`. After a **clean** save of a mixed file (original bytes written, still mixed on disk), the "(mixed)" label disappears even though the file is unchanged. Architecture §5.1 clears `mixed_eol` only on an edited save. This is cosmetic and outside T013's criteria. Candidate follow-up: set `mixedEol: doc.mixedEol && !res.eolNormalised && !res.wrote ...`, or more simply, keep the flag when `clean`.
- The note wording follows architecture §6.5 ("saved as") rather than the spec's "saving as". That is the correct authority.
- QA wrote `tests_added: []` although `status_bar.test.tsx` is the task's test-first file. Attribution has to be inferred.
- The gate ran neither cargo (missing) nor visibly vitest. The 56/56 count is reported, not pasted. This is acceptable for a frontend-only task whose test file the auditor read, but the evidence is weaker than it should be.

## Lane / scope
One file changed (`src/components/StatusBar.tsx`), inside the frontend lane. The change was minimal. No over-reach.

## Carried forward
Manual Windows check: open `eol-mixed.yaml`, edit, Ctrl+S → note, no dialog.
