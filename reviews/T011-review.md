# T011 review: schema validation (monaco-yaml + JSON), attempt 1

**Verdict: accept.** The two manual checks below carry forward to the acceptance run.

## Correctness vs spec (m1-validation, arch §6.4)
| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | On by default | met | `MonacoEditor.tsx` calls `installValidation` with no toggle. `validation_binding` "opening a YAML 3.1 spec…" checks this. |
| 2 | Violation → red squiggle + message | met (auto) + manual visual | `worker_diagnostics.test.ts` runs the **real** monaco-yaml worker with the **real** vendored 3.1 schema. `in: body` produces a diagnostic with a message on that line. The binding test shows Warning markers get re-published as Error. |
| 3 | Petstore 3.1 → 0 markers | met (auto) | Real worker: Petstore 3.1 → `[]`. Petstore 3.0 against the 3.0 schema → `[]` (no line-1 version error). |
| 4 | Schema via get_schema, no network | met | The schema is loaded only through `getSchema`, cached per version, and failures are not cached. `enableSchemaRequest:false` is set everywhere. The test stubs fetch/XHR and asserts `get_schema` calls are `['3.1','3.0']`. |
| 5 | JSON validated | met (binding) + manual squiggle | `jsonDefaults.setDiagnosticsOptions` gets `schemaValidation:'error'`. A YAML→JSON override rebinds the same URI and does not recreate the model. |
| 6 | 200ms preview budget unaffected | met structurally; perf carried forward | 50 keystrokes trigger no rebind or refetch. The Windows harness run belongs to the acceptance run (K008). |

QA marked 2 and 3 as "manual". The real-worker test already gives automated evidence for both. Only the on-screen colour and the JSON-mode squiggle remain manual.

## Test quality
Strong. Tests reach the third-party boundary (the real yaml-language-server and the real schemas), cover the version edge cases (3.0, 3.1, null→3.1), and the violation sits outside Schema Objects (per K013). Gaps, none of them blocking:
- No test for a failed `get_schema` retrying on the next bind (cache-poison path).
- No test for the stale-bind token, i.e. a slow 3.1 load followed by a fast 3.0 open.
- No real-worker test for JSON mode.

## Process notes
- The gate didn't run: cargo is missing (B3). No Rust changed. QA cited "51 pass" without pasting output (S018).
- QA's `tests_added: []` contradicts the task_t011 test files in the worktree, which are written as a contract ahead of the implementation. Attribution is unclear; QA should list the tests it authored.

## Risks for follow-up (non-blocking)
- Re-publishing `yaml` markers as Error fires `onDidChangeMarkers` twice per validation and may flash yellow briefly. Check this during the manual run.
- Lane: all three files are frontend-dev's. Scope: adding `currentOpenApiVersion()` to editorController is justified, because listeners fire before fileActions stores the doc.

## Carry forward to acceptance (manual, Windows)
1. `schema-invalid.yaml` shows a red (not yellow) squiggle with a hover message.
2. A JSON spec with a violation shows a red squiggle.
3. With network blocked, no request is made (dev and packaged builds).
4. Harness p95 under 250ms with validation active, for Petstore and big-10k.
