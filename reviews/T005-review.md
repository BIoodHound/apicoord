# T005 review — spikes (a) accelerator, (b) monaco-yaml 3.1, (c) strict CSP — attempt 2

**Verdict: accept.**

## Correctness vs criteria
1. **Each spike has pass/fail plus evidence:** met. (a) is FAIL because the result was not demonstrated: the Tauri `msg_hook`/`TranslateAcceleratorW` path was traced to source, and the live run was blocked because the window couldn't be brought to the foreground. The write-up says plainly that this is absence of evidence. (b) PASS, with a per-case diagnostics table from the real yaml-language-server 1.23.0 worker. (c) PASS, with a CSP violation log. That log includes a deliberate eval probe, which proves the CSP was actually enforced.
2. **One owner per shortcut:** met. All four are `monaco`, following the §7 FAIL branch. That branch is safe whichever way spike (a) would have come out, because the menu items have no accelerator.
3. **monaco-yaml 3.1 documented:** met. `$dynamicRef "#meta"` slots squiggle, there's no false 3.0 version error, and the known limitation is stated: Schema Object contents aren't validated under the 2022-10-07 3.1 schema.
4. **CSP confirmed:** met. I checked `menu-csp-app/tauri.conf.json` myself: its `csp` equals §9.3 key for key. The production `tauri.conf.json` is untouched (asserted by a test).

## Test quality
The task_t005 tests check the document contract, that the owner follows the spike (a) rule, and that the production CSP wasn't loosened. That is reasonable for a document deliverable. They can't check facts, so I verified the CSP-verbatim claim by hand. The gate did not run (no cargo or node_modules in the worktree, B3/B4). QA did not reproduce the reported 6/6 vitest pass; QA reviewed the document itself against §7/§9.3.

## Open items (not blocking; carried to later tasks)
- Spike (b) ran in Node, not WebView2. The monaco-yaml worker still needs an in-app squiggle check in `tauri dev` and in the packaged build (validation/editor tasks).
- Re-run on `tests/fixtures/schema-invalid.yaml` once T0b lands. **The fixture's violation must sit outside a Schema Object**, otherwise 3.1 gives 0 markers (documented limitation).
- `devCsp` versus the inline Fast Refresh preamble from `@vitejs/plugin-react` is untested. If it breaks, it goes to the architect; nobody loosens it ad hoc.
- An attended Windows re-check of spike (a) is optional. Only a confirmed PASS justifies switching the owners to menu.
- `drive.ps1` injects global input. It is documented "attended only"; consider deleting it once M1 closes.

## Lane / scope
Harness files sit under `src/spikes/`. tsc has no `allowJs`, so it ignores them; vitest doesn't collect them; and the spike `Cargo.toml` is outside the `src-tauri` workspace. No ownership violations. Committing the re-runnable harnesses goes slightly beyond the task, but it's a useful addition.
