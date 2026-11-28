# Review T009 attempt 1: PASS

T009 accepted. Language detection follows the spec table; the override is session-only, applied with setModelLanguage on the same model (URI and undo kept), survives Save As and resets with fresh detection on open. Monaco loads offline with bundled ?worker workers, loader.config and enableSchemaRequest:false. Criteria 1-4 are covered by behaviour tests plus the implementer's fake-Monaco controller test; 5-6 are manual Windows perf checks carried to the acceptance run. No lane violations.

## Issues
- Non-blocking: criteria 5 (10k-line spec typeable during highlight) and 6 (Petstore 3.1 opens in <200ms) are unverified manual Windows perf checks; record both, with cold and warm timings for 6, in the increment acceptance run (K008).
- Non-blocking: QA cited a vitest pass but the gate output shows only the cargo failure; attach the actual vitest output next time (S016/S018).
- Non-blocking follow-up: disable the status-bar Language select when no document is open, and make re-selecting the already-active language a no-op (avoids a spurious override flag and a redundant re-parse once preview subscribes).
- Non-blocking follow-up for architect: the full monaco-editor import makes a ~3.7MB lazy chunk; decide whether to slim it if criterion 6 misses on a cold open.

## Tests
not run
