# T009 review: Monaco editor, language auto-detect, session-only override

**Verdict: accept (attempt 1).** Criteria 5 and 6 are manual Windows perf checks. They are carried into the increment acceptance run (K008) and are not verified here.

## Correctness vs spec (m1-editor, arch §4, §6.4, §6.5)
| # | Criterion | Evidence (read by auditor) |
|---|---|---|
| 1 | .yaml/.yml → YAML, .json → JSON | `language.ts` matches the extension case-insensitively, then falls back to "first non-blank `{`" as the spec says. `fileActions.applyOpened` sets the language before `load()`, so the model is created in the right mode. |
| 2 | Override changes language | `applyLanguage` calls `setModelLanguage` on the same model (URI fixed, undo stack kept) and notifies `onLanguageApplied` once. This matches §6.4 and rule 5. |
| 3 | Persists across Save As | `applySaved` doesn't touch `language` or `languageOverridden`. |
| 4 | Resets on another open | `applyOpened` re-detects the language and clears `languageOverridden`. |
| 5 | 10k typeable during highlight | **Manual, pending.** Monaco is lazy-loaded and workers come from `?worker` imports, so highlighting runs off the main thread. |
| 6 | Petstore 3.1 < 200ms | **Manual, pending.** The first open also pays for the lazy load of the ~3.7MB Monaco chunk. Record both cold and warm timings. |

Architecture conformance: `loader.config({ monaco })` is present (no jsDelivr fetch), `configureMonacoYaml` has `enableSchemaRequest:false`, and worker labels map to the bundled workers. Dirty tracking uses `getAlternativeVersionId`, so dirty clears when undo returns to the saved text. Encoding/BOM/EOL are shown in the status bar (D6).

## Test quality
- `task_t009` (6 tests) asserts the behaviour behind each criterion at the store/fileActions level, including the case where the reset uses the new file's detection. These are not shape-only tests.
- `editorController.test.ts` uses a fake Monaco to cover model identity, a single `setModelLanguage` call, the pending-open-before-Monaco path, and dirty clearing on undo. This is the only check that criterion 2 reaches Monaco and not just the store. QA added nothing and leaned on this implementer test, which is acceptable here.
- Gap: QA reports that vitest passed, but the gate output shown contains only the cargo failure. The vitest pass is reported, not reproduced (S016/S018).

## Non-blocking notes (follow-ups)
- The Language select is enabled with no document open. Picking a language then sets `languageOverridden=true` on nothing (harmless, because the next open resets it). Consider disabling it when `doc == null`.
- Re-selecting the language that is already active still marks the override and fires listeners, which causes a redundant re-parse once preview subscribes.
- The full `monaco-editor` import is kept (3.7MB chunk). The architect should decide on slimming it if criterion 6 misses cold.

## Lane / scope
No ownership violations. `App.test.tsx` was stubbed for jsdom (frontend lane). Shortcuts, schema binding and preview were deliberately left to their owning tasks, which fits the single-owner rule (D10).
