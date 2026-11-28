# M1 spikes — results (T005)

Run 2026-11-28 on the dev box: Windows 11 Pro 10.0.26300, WebView2 (Evergreen), Node 25.2.1,
Rust stable with tauri 2.12.7 / tauri-runtime-wry 2.12.5 / wry 0.57.4 / muda 0.20.0, monaco-editor 0.54.x,
monaco-yaml 5.5.1 (bundles yaml-language-server 1.23.0), swagger-ui-react 5.36.x.

Harnesses (committed next to this file so anyone can re-run them):
- `spike-b-monaco-yaml.mjs` / `spike-b-monaco-yaml-30.mjs`: load monaco-yaml's real `yaml.worker.js` in Node, with
  `monaco-worker-manager/worker` stubbed, and call `doValidation` exactly as Monaco would.
  Run: `node src/spikes/spike-b-monaco-yaml.mjs <abs path to node_modules> <abs path to src-tauri/core/schemas/oas-3.1.json>`.
- `menu-csp-app/`: a minimal Tauri 2 app. It has a native File menu (Open = Ctrl+O, Save = Ctrl+S accelerators) and
  Monaco (AMD `min/` build) + swagger-ui (`swagger-ui-bundle.js`), and serves the **production §9.3 CSP copied verbatim**
  through the custom protocol (built with `--features custom-protocol`). Before building, copy
  `node_modules/monaco-editor/min/vs`, `swagger-ui-react/swagger-ui-bundle.js` and `swagger-ui.css` into `dist/`.
  It logs menu events, JS key events and CSP violations to `$SPIKE_LOG`.

## Spike (a) — native-menu accelerator vs Monaco focus in WebView2

Result: FAIL (meaning: we could not show that the menu accelerator fires while Monaco has focus, so §7's FAIL branch applies)

Evidence: Tauri 2.12.7 handles menu accelerators on Windows in one place only: a message hook that runs
`TranslateAcceleratorW` on messages pumped by the **host** UI thread (`tauri-2.12.7/src/app.rs`, the `msg_hook` block near line 2463).
When WebView2 has focus, keyboard input goes to WebView2's input window, which belongs to the `msedgewebview2.exe` browser process.
wry 0.57.4 does not turn on WebView2's host input processing and does not handle `AcceleratorKeyPressed`. The only related setting
it touches is `SetAreBrowserAcceleratorKeysEnabled`. So nothing guarantees that the keystroke ever reaches the host hook.
I then tried to observe it with `menu-csp-app`. Monaco loaded and had focus (`MONACO-READY focus=true active=native-edit-context`),
but this unattended session can't make the window foreground (`FOREGROUND_IS_SPIKE=False`), so no injected Ctrl+S/Ctrl+O
reached the app: no `KEYDOWN` and no `MENU` lines were logged. The positive case ("the accelerator fires") is not demonstrated.
The Monaco-owned design is correct either way, because the menu items carry **no** accelerator under it, so a key can never fire twice.
Manual re-check (optional, attended Windows box): build `menu-csp-app`, click into Monaco, press Ctrl+S, and look for a
`MENU file.save` line. Only a confirmed PASS would justify switching all four shortcuts to `menu`.

## Shortcut ownership

Per architecture §7 (spike (a) FAIL branch): native menu items have **no accelerator**, and their labels show the key text
(`Save\tCtrl+S`). `editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, …)` is the binding while Monaco has text focus.
A `window` keydown listener that runs only when `!editor.hasTextFocus()` covers focus outside Monaco. Every path calls
`fileActions.*`. Each key event has one owner.

| Action  | Keys         | Owner  |
|---------|--------------|--------|
| Open    | Ctrl+O       | monaco |
| Save    | Ctrl+S       | monaco |
| Save As | Ctrl+Shift+S | monaco |
| Close   | Ctrl+W       | monaco |

Notes for the implementer:
- WebView2's own browser accelerators stay enabled (wry default). Ctrl+S / Ctrl+O / Ctrl+W do nothing harmful in a Tauri
  webview, but the handlers should `preventDefault()` anyway.
- Ctrl+W must be caught by the window keydown listener as well, so it never reaches anything that could close the webview.

## Spike (b) — monaco-yaml with OpenAPI 3.1 `$dynamicRef`

Result: PASS

Evidence: monaco-yaml 5.5.1 bundles yaml-language-server 1.23.0, whose schema resolver handles `$dynamicRef` /
`$dynamicAnchor` (see `yaml.worker.js` around lines 5477–5550). I ran the real worker in Node against the vendored `oas-3.1.json`, with the
schema passed inline, `enableSchemaRequest: false`, and `fileMatch` on `file:///doc-*.yaml`. Diagnostics per case (all ≤ 18 ms; the first call
includes schema compilation, later calls take 1–3 ms):

| Case (3.1 document) | Diagnostics |
|---|---|
| valid Petstore-style doc | 0 |
| `info` missing `version` (plain `$ref`) | 1: L2 `Missing property "version".` |
| parameter `in: body` (enum through `$ref`) | 1: L11 `Value is not accepted. Valid values: "query", "header", "path", "cookie".` |
| `components.schemas.Pet: 42` (**`$dynamicRef: "#meta"`**) | 1: L18 `Incorrect type. Expected one of object, boolean.` |
| media-type `schema: notAnObject` (**`$dynamicRef: "#meta"`**) | 1: L14 `Incorrect type. Expected one of object, boolean.` |
| `type: 42` inside a Schema Object | 0 (see limitations) |
| `openapi: 3.0.3` validated as 3.1 | 1: L1 `String does not match the pattern of "^3\.1\.\d+(-.+)?$".` |

So `$dynamicRef: "#meta"` resolves to the schema's default `meta` anchor, and violations at those locations squiggle.
3.0 check (`spike-b-monaco-yaml-30.mjs`, draft-04 `oas-3.0.json`): a valid 3.0.3 doc gives 0 markers, so there is no "3.1" line-1 error, and `in: body` gives 1 marker.
The `schema-invalid.yaml` fixture is not in this worktree yet (T0b), so I used equivalent inline cases above (a spec that parses but
violates the schema). QA should repeat the check on `tests/fixtures/schema-invalid.yaml` once it lands. If the violation is a plain-`$ref` or `$dynamicRef`-slot
error like the ones above, expect ≥1 marker on the offending line.

Known limitations: the contents of Schema Objects are **not** validated under 3.1. The published 3.1 schema
(`2022-10-07`, "without schema validation") only constrains a `$dynamicRef: "#meta"` slot to object/boolean. So
`type: 42`, unknown keywords and similar errors inside `components.schemas.*` or a media-type `schema` produce no squiggle. Fixing this would mean bundling the
`schema-base` dialect schema (which redefines `#meta` as the 2020-12 meta-schema), and that is out of scope for M1.
Also, the oneOf messages on parameters can be terse: for a 3.0 `in: body` the message lists only `"path"`. In-browser (WebView2) confirmation
of the same markers is part of the T-editor/validation acceptance ("schema squiggle appears in packaged build").

## Spike (c) — strict §9.3 CSP vs swagger-ui and Monaco

Result: PASS

Evidence: `menu-csp-app` was built with the production custom protocol, so Tauri injects the CSP. Its `tauri.conf.json` `csp` is
byte-for-byte the §9.3 object. Log from the WebView2 run:
`EVAL blocked` (a deliberate `new Function` probe, which proves the CSP is enforced),
`CSPVIOLATION script-src eval …app.js:5` (that probe),
`CSPVIOLATION img-src https://example.com/x.png` (a remote image in the spec's Markdown description, blocked as intended),
`MONACO-READY focus=true`, and
`REPORT opblocks=2 tryout=0 monacoLines=4 tokens=9 violations=2`. So swagger-ui rendered both operations with no Try-it-out button,
Monaco rendered and tokenised YAML, and there were **no** violations from Monaco or swagger-ui themselves. A static scan of
`swagger-ui-es-bundle-core.js` (the ESM entry `swagger-ui-react` resolves to in the browser) found one `new Function("return this")`, and it is
only reached if `globalThis` is missing, inside a try/catch. Monaco's ESM editor code has no `eval`/`new Function` (only `ts.worker.js`, which we don't load).

CSP: confirmed. No directive needs to change. `'unsafe-inline'` for styles only remains sufficient; `script-src 'self'` with no
`'unsafe-eval'` works; `worker-src 'self' blob:` and `font-src 'self' data:` cover Monaco's workers and codicon font.

Caveats:
- The spike loaded Monaco's AMD `min/` build, not the Vite `?worker` ESM build. Vite emits workers as same-origin files, which
  `worker-src 'self'` already allows. The monaco-yaml worker in the real app still needs an in-app check (`tauri dev` and packaged build).
- Expected behaviour, not a CSP change: remote images and external `$ref`s in user specs won't load. swagger-ui's online validator badge
  (`validator.swagger.io`) only appears for URL-loaded specs in the Standalone layout. We pass `spec` objects with the Base layout, and `img-src` would block it anyway.
- `devCsp` was not exercised. If `tauri dev` injects it into Vite-served HTML, `@vitejs/plugin-react`'s inline Fast Refresh preamble
  would be blocked by `script-src 'self'`. That is dev-only; if it happens, report it to the architect rather than loosening the CSP.
