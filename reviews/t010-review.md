# T010 review: Debounced parse worker + swagger-ui-react preview (attempt 1, merge reconciliation)

**Verdict: accept.** Criteria 5 and 6 are carried forward to the Windows acceptance run. A p95 miss there holds the increment (D3, K008).

## What I checked
- No conflict markers remain anywhere under `src/`.
- `App.tsx` keeps both sides of the merge: main's DirtyPrompt, window shortcuts and listener bootstrap with the StrictMode-safe unlisten, plus T010's `PreviewPane` in the right split.
- `fileActions.close()` keeps main's full state reset and adds `resetPreview()`. `applyOpened()` also calls `resetPreview()` before `load()`. Together these stop the previous file's spec from becoming the new file's "last good" render (m1-preview, S012).
- The `registerShortcuts` guard in `editorController.ts` is a production guard that exists only because of a test fake. I checked whether it masks other coverage: T012's `shortcuts.test.tsx` and `editorController.test.ts` both supply `KeyMod`/`KeyCode`/`addCommand` and press real key codes, so the guarded path is still tested. It does no harm, but the better fix was to add those members to T010's `helpers.ts` fake (see the follow-up below).

## Criteria
| # | Status | Evidence |
|---|---|---|
| 1 | pass | Fake-timer tests: nothing is posted before 200ms, then one post with the latest text; opening a document parses immediately. |
| 2 | pass | All four Petstore variants (3.0/3.1 × YAML/JSON) parse to the same object; swagger render is tested. |
| 3 | pass (props) | `supportedSubmitMethods=[]` and `docExpansion='list'` are asserted on a faked swagger. The real-DOM check that "Try it out" is absent belongs in the manual recipe. |
| 4 | pass | Tests cover all three transitions: empty-invalid (no swagger mounted), stale (last render kept, badge shows line and message), and back to ok. |
| 5 | carried | Only mark emission is tested. The p95 numbers for Petstore and big-10k come from the release-build harness on Windows. |
| 6 | carried | The worker, seq-drop and hash-skip are unit-tested; responsiveness itself is manual on Windows. |

## Gaps / follow-ups (non-blocking)
- QA: add `KeyMod`/`KeyCode`/`addCommand` to the T010 `helpers.ts` Monaco fake. frontend-dev can then remove the fake-only guard, or keep it as a documented no-op.
- `cargo test` has not run on this host (B3). T010 changes no Rust, so this doesn't affect the verdict.
- The manual acceptance recipe must include: "Try it out" absent in the real DOM; Close after a stale state leaves the preview empty with no late reply bringing it back; one Ctrl+S → one `save_spec`.
