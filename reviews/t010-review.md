# T010 review: debounced parse worker + swagger-ui-react preview

**Verdict: accept** (attempt 1/3). Criteria 5 and 6 are carried forward to the Windows acceptance run (K008).

## Correctness vs spec (m1-preview, architecture §6.2)
| # | Criterion | Result | Evidence I checked |
|---|---|---|---|
| 1 | Parse 200ms after last edit | met | `parseClient.requestParse` restarts the timer on every call; test shows 0 posts at 199ms and 1 post at 200ms with the latest text; open/override parse immediately |
| 2 | Petstore 3.0/3.1, YAML/JSON | met (parse side) | `parseText` on all 4 variants; YAML and JSON give the same hash. Swagger rendering is tested through a fake, because the real swagger-ui-react can't run in jsdom (documented) |
| 3 | Try it out disabled | met | `supportedSubmitMethods=[]`, `tryItOutEnabled=false`, `docExpansion="list"`. Asserted on props at the library boundary. The DOM-absence assertion only runs against the fake, so it proves nothing about the real library |
| 4 | Keep last good + indicator | met | empty-invalid → ok → stale; spec reference kept; badge text has the line; non-object/empty/scalar roots are errors |
| 5 | p95 < 250ms release | **manual, carried** | `apicoord:ks` (editorController:121) and `apicoord:commit` with seq are emitted |
| 6 | 10k responsive | **manual, carried** | worker off the main thread; stale-reply drop and hash skip are unit-tested |

Also verified against the spec: `maxAliasCount: 100`; the alias-bomb exception becomes a parse error; swagger and the worker are lazy (build chunks per the implementer); the preview is reset on open/close, so the old file never shows up as the "last good" render of a new one.

## Issues to carry (not blocking)
1. **Commit-mark validity (criterion 5).** `markCommit` fires in `useLayoutEffect` when React commits the new spec prop. swagger-ui-react pushes the spec into its own redux system and re-renders after that, so the mark can **under-measure** the real latency. Before the harness numbers count as gate evidence, QA must compare it with a `requestAnimationFrame`-after-commit mark (or a MutationObserver on `.swagger-host`). A gate that passes on an optimistic mark proves nothing.
2. **Double-counted syntax errors.** For YAML syntax errors, monaco-yaml and the `apicoord-parse` marker (required by §6.2) both raise a marker, so "N problems" overcounts. This is the architect's call: either drop the parse marker or exclude that owner from `markerCount`.
3. No test asserts that a content change emits `apicoord:ks`; the harness depends on it. Small gap.

## Test quality
Good. The tests assert behaviour (timer boundaries, the dropped seq, spec reference identity on a hash match), not shape. Mocking the worker at the `?worker` import is the right seam. QA listed `tests_added: []` although the task_t010 tests exist; they were most likely written test-first. That's the attribution gap S023/S025 already describe.

## Lane / scope
Only frontend files were touched. Changes to editorController, fileActions and App are wiring the spec needs. Nothing outside scope.
