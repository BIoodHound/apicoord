# Review T010 attempt 1: PASS

T010 meets criteria 1-4 with behaviour-level tests: the debounce timer boundary, all four Petstore variants, Try-it-out props at the library boundary, empty-invalid/stale with the spec reference kept, stale-reply drop and hash skip. Only frontend files were touched and nothing is out of scope. Criteria 5 and 6 are manual Windows release-build checks carried to the acceptance run. Before the harness's p95 can count, the commit mark must be checked for under-measuring swagger's async DOM update.

## Issues
- Carry to acceptance: criteria 5 (p95 <250ms keystroke→preview, release build) and 6 (big-10k typing stays responsive) need the manual Windows run; a p95 miss holds the increment
- apicoord:commit fires in useLayoutEffect when React commits the spec prop; swagger-ui-react re-renders its own DOM after that, so the mark may under-measure. QA's harness must compare it with a rAF-after-commit (or MutationObserver on .swagger-host) mark before the p95 counts as gate evidence
- YAML syntax errors are double-counted in markerCount (monaco-yaml plus the 'apicoord-parse' marker required by architecture §6.2). Architect to decide: drop the parse marker or exclude its owner from the count
- No test asserts that a Monaco content change emits apicoord:ks, which the perf harness depends on; add one
- QA reported tests_added: [] although the task_t010 tests exist; list them for attribution

## Tests
not run
