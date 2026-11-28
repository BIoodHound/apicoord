# Review T011 attempt 1: PASS

Accepted on attempt 1. Validation is on by default; the schema comes only from get_schema and is cached per version with no network access. YAML is bound via monacoYaml.update and JSON via jsonDefaults with schemaValidation:'error'. Warnings are re-published as Error so squiggles are red. Criteria 2/3 have automated evidence from a test that runs the real monaco-yaml worker with the real vendored schemas (violation on line; Petstore 3.0/3.1 give no diagnostics), though QA marked them manual. I couldn't run any tests (cargo missing; frontend pass counts are unverified reports). The on-screen colour, the JSON squiggle and Windows perf carry forward to the acceptance run.

## Issues
- Non-blocking: no test that a failed get_schema retries on the next bind (cache must not stay poisoned)
- Non-blocking: no test for the stale-bind token (slow 3.1 load overtaken by a 3.0 open must not win)
- Non-blocking: JSON-mode squiggle has only a binding-level test, no real-worker test
- Carry forward to acceptance (manual, Windows): red (not yellow) squiggle with hover on schema-invalid.yaml; red squiggle in a JSON spec; no network request with network blocked (dev + packaged); harness p95 <250ms with validation active for Petstore and big-10k
- Process: QA reported '51 pass' without pasting output, and listed tests_added: [] although task_t011 tests exist; QA should attribute authored tests and paste real output

## Tests
not run
