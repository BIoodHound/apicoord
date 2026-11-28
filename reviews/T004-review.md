# T004 review: T0 TS skeletons (attempt 2/3)

**Verdict: accept**

## Correctness vs criteria
1. typecheck: QA ran `tsc -b` with a temporary junction to the main project's node_modules. That is the same scratch setup the dev used, and QA reproduced it independently (S018). This is accepted because the worktree has no node_modules (B4).
2. IPC types: I checked `src/ipc/types.ts` line by line against §5.3 and `design/ipc-contract.md`. All 7 error codes and the `MenuAction` literals match, and `majorityEol` is absent. The wrappers use the §5.1 command names and argument names (`{path}`, `{text, clean}`, `{version}`). The events use `menu://action` and `recent://changed`. `protocol.ts` and the store match §12 and §6.1 verbatim.
3. Perf marks: the names and `{detail:{seq}}` match §6.3, and a test asserts both.
4. Vitest: 27 tests pass, including the 5 in `src/__tests__/tasks/task_t004/` (the documented path, K012).

## Test quality
The tests are adequate for a skeleton task and assert the contract: mark names and detail, invoke argument shape, store initial state. Gap: the `fileActions` behaviour has **no tests**, including the dirty guard, `not_found` → notice, and save failure → stays dirty. That is fine here because the criteria don't require it, but the menu-lifecycle and file-io tasks must cover it. The test literal `'C:\a.yaml'` contains an accidental escape. It's harmless, but it should be `'C:\\a.yaml'`.

## Scope / lane
Lane is clean. Scope over-reach: `fileActions` is a working dispatcher (§6.5), not a `throw` skeleton. It is consistent with §6.5, and the default prompt answers `cancel` (safe, so edits are never discarded silently). Minor points for later tasks:
- `close()` doesn't catch a `closeDocument` rejection.
- `doSave` returns `false` silently when no editor is bound.
- The window title isn't set yet (left to menu-lifecycle).
- `useStore.setState({notice})` overwrites any previous notice.

## Environment
`cargo` is missing (B3). This task has no Rust, so the gate's cargo half doesn't apply.
