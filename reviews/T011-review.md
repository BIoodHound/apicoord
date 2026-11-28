# T011 review: schema validation (monaco-yaml + JSON), attempt 1

**Verdict: accept**

This attempt was a merge reconciliation with main (T012 shortcuts). The implementer changed one file, `editorController.ts`.

## Correctness vs spec
| # | Criterion | Evidence (auditor-verified) |
|---|---|---|
| 1 | On by default | `validation_binding.test.tsx`: binds on open with `validate: true` |
| 2 | Red squiggle + message | `worker_diagnostics.test.ts` runs the **real** monaco-yaml worker against the real vendored 3.1 schema. `in: body` gives a diagnostic on that line, and the binding test raises yaml warnings to Error severity |
| 3 | Petstore 3.1 → 0 markers | `worker_diagnostics.test.ts`: `diagnose(PETSTORE('3.1.0'))` returns `[]`, and the 3.0 case also returns `[]` (no line-1 version error). I read this test; QA did not |
| 4 | get_schema only, no network | binding test: per-version cache, `enableSchemaRequest: false` |
| 5 | JSON validated | binding test: `jsonDefaults.setDiagnosticsOptions`, plus a rebind on YAML→JSON override |
| 6 | Preview budget | No rebind per keystroke (tested). The 250ms p95 needs the Windows release-build harness and is **carried forward to the acceptance run** (K008) |

## Merge fix
- Imports: keeps both `fileActions` and `OpenApiVersion`. Correct.
- `registerShortcuts` guard (`!KeyMod || !KeyCode || !addCommand` → return): T012's `shortcuts.test.tsx` uses a full fake with `KeyMod`, `KeyCode` and `addCommand`, so shortcut coverage is not masked. Real Monaco always has these. **Non-blocking:** production code now has a branch that exists only for test fakes. The cleaner fix is to add `KeyMod`, `KeyCode` and `addCommand` stubs to the T011 fake. Leave it as is or fold it into tech debt.

## Test quality
Good. The boundary test drives the real third-party engine with the real schemas. Gap: the Petstore fixtures are inline because `tests/fixtures/` isn't in this worktree. Re-point them to the fixture files once T0b has merged.

QA weakness: QA cited `worker_diagnostics.test.ts` for criteria 2 and 3 with "content not read". The criterion was in fact proven, but only because the auditor read the test.

## Lane / scope
Lane clean (frontend file only). No scope creep. cargo isn't available on this host (B3); no Rust was touched.
