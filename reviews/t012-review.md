# T012 review: file actions, menu events, shortcuts, recent list, dirty handling

**Verdict: accept** (attempt 1 of 3)

## Correctness vs criteria
1. Menu action → command: `dispatchMenuAction` maps all six `MenuAction`s. A `recent` event without a path does nothing. Tested end to end through `menu://action`.
2. Shortcuts: this follows the spike (a) FAIL branch exactly. `editorController.registerShortcuts` uses `addCommand` for Ctrl+S, Ctrl+Shift+S, Ctrl+O and Ctrl+W. The window listener stands down when `editorHasTextFocus()` is true. `src-tauri/src/menu.rs` already has **no accelerators**, only the shortcut text in the labels, so the implementer's "Rust still has to remove accelerators" follow-up is already done. The tests cover both focus cases, and one Ctrl+S produces exactly one `save_spec`.
3. Recent: `list_recent` on mount and `recent://changed` both feed `store.recent`. Rust rebuilds the native submenu. The missing-file notice is tested.
4. Title: `windowTitle()` follows §6.5. The `•` marker and the Save As rename are both tested.
5. Close clears the editor model and resets doc, spec, specHash, previewStatus, markerCount and cursor. If `close_document` fails, the document is kept.
6. Only `open_recent` sends a path. Tested by scanning every `invoke` arg for `path` or the path prefix.

The listeners handle StrictMode correctly: a late `listen()` that resolves after the component is disposed unlistens straight away.

## Test quality
The tests assert behaviour, not just shape: they drive the real App against a fake Tauri harness and fake Monaco keybinding values. Gaps, none of them blocking because the single `confirmDiscardIfDirty` path was checked by reading the code:
- The prompt's **Save** branch is untested: "Save writes then proceeds" and "a failed or cancelled save aborts the action".
- The dirty prompt is tested only for Close and window-close. **Open** and **Recent** are not tested.
- Nothing tests the case where a window shortcut arrives while the prompt is open.

## Minor observations (not blocking)
- DirtyPrompt has no focus trap. Ctrl+S pressed while the modal is open reaches the window listener and starts a save in parallel with the prompt.
- QA reported `tests_added: []`, but the task_t012 tests exist (written test-first). The report should name them.
- cargo is missing on the gate host (B3). No Rust changed, so this doesn't affect the verdict.

## Carried forward (manual, Windows, acceptance run)
Check that WebView2 doesn't also act on Ctrl+S, Ctrl+O or Ctrl+W, using the recipe in the implementer's notes_for_qa.

## Lane / scope
Within the frontend lane. Small extra scope: Escape cancels the prompt and auto-repeat keys are ignored. Both are reasonable.
