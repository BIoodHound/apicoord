import type * as MonacoNs from 'monaco-editor'
import { fileActions, type EditorBinding } from '../file/fileActions'
import type { OpenApiVersion, OpenedSpec } from '../../ipc/types'
import { markKeystroke } from '../../perf/marks'
import { requestParse } from '../preview/parseClient'
import { useStore, type Language, type PreviewStatus } from '../../state/store'

// Owns the Monaco model for the open document (architecture.md §6.2, §6.4, §6.5).
// This module has NO runtime import of monaco-editor: Monaco is handed in by <EditorPane> once its lazy
// chunk has loaded, so this file is safe in the initial bundle and in jsdom tests.
// A document opened before Monaco is ready is kept as `pending` and loaded on attach.

type Monaco = typeof MonacoNs
type Editor = MonacoNs.editor.IStandaloneCodeEditor
type Model = MonacoNs.editor.ITextModel

let monaco: Monaco | null = null
let editor: Editor | null = null
let model: Model | null = null
let pending: OpenedSpec | null = null
// openapiVersion of the document in `model`. Kept here (not read from the store) because language
// listeners fire inside load(), before fileActions has stored the new doc's metadata.
let modelVersion: OpenApiVersion | null = null
let docCounter = 0
const disposables: MonacoNs.IDisposable[] = []

type LanguageListener = (model: Model, language: Language) => void
const languageListeners = new Set<LanguageListener>()

/**
 * Subscribe to "language applied to the model" (new document or override). Validation (schema rebind)
 * and preview (immediate re-parse) hook in here so a language switch is one step (rule 5).
 */
export function onLanguageApplied(cb: LanguageListener): () => void {
  languageListeners.add(cb)
  return () => languageListeners.delete(cb)
}

function notifyLanguage(lang: Language): void {
  if (!model) return
  const m = model
  // New document or language override: re-parse right away, no debounce (§6.2 step 5).
  requestParse(() => m.getValue(), lang, { immediate: true })
  for (const cb of languageListeners) cb(m, lang)
}

const PARSE_MARKER_OWNER = 'apicoord-parse'

/** Mirror the preview's parse error as a Monaco marker at the error line (§6.2 step 4). */
function syncParseMarker(status: PreviewStatus): void {
  if (!monaco || !model || model.isDisposed() || typeof monaco.editor.setModelMarkers !== 'function') return
  if (status.kind === 'stale' || status.kind === 'empty-invalid') {
    const line = Math.min(Math.max(1, status.line), model.getLineCount())
    monaco.editor.setModelMarkers(model, PARSE_MARKER_OWNER, [
      {
        severity: monaco.MarkerSeverity.Error,
        message: status.message,
        startLineNumber: line,
        startColumn: 1,
        endLineNumber: line,
        endColumn: model.getLineMaxColumn(line),
      },
    ])
  } else {
    monaco.editor.setModelMarkers(model, PARSE_MARKER_OWNER, [])
  }
}

function createModel(spec: OpenedSpec): number {
  if (!monaco || !editor) throw new Error('Monaco not attached')
  model?.dispose()
  const lang = useStore.getState().language
  docCounter += 1
  // The URI stays fixed for the document's lifetime; a language override never changes it (§6.4).
  const uri = monaco.Uri.parse(`file:///doc-${docCounter}.${lang}`)
  model = monaco.editor.createModel(spec.text, lang, uri)
  modelVersion = spec.openapiVersion
  model.setEOL(spec.eol === 'crlf' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF)
  editor.setModel(model)
  editor.setPosition({ lineNumber: 1, column: 1 })
  editor.revealLine(1)
  notifyLanguage(lang)
  return model.getAlternativeVersionId()
}

/** The EditorBinding fileActions uses (bound at app start, see App.tsx). */
export const editorBinding: EditorBinding = {
  getText: () => (model ? model.getValue() : pending ? pending.text : ''),
  load(spec) {
    if (!monaco || !editor) {
      pending = spec
      return 0
    }
    pending = null
    return createModel(spec)
  },
  currentVersionId: () => (model ? model.getAlternativeVersionId() : 0),
  clear() {
    pending = null
    editor?.setModel(null)
    model?.dispose()
    model = null
    modelVersion = null
  },
}

/**
 * Switch the language of the current buffer (status-bar override). Session-only: store state only,
 * saved bytes are untouched. Keeps the same model (undo stack and URI preserved). Works with no Monaco bound.
 */
export function applyLanguage(lang: Language): void {
  useStore.setState({ language: lang, languageOverridden: true })
  if (monaco && model && model.getLanguageId() !== lang) {
    monaco.editor.setModelLanguage(model, lang)
  }
  notifyLanguage(lang)
}

/** Called by <EditorPane> when Monaco has mounted. */
export function attachMonaco(m: Monaco, ed: Editor): void {
  detachMonaco()
  monaco = m
  editor = ed
  registerShortcuts(m, ed)
  disposables.push(
    ed.onDidChangeModelContent(() => {
      markKeystroke()
      if (!model) return
      const m = model
      requestParse(() => m.getValue(), useStore.getState().language)
      const { savedVersionId, dirty } = useStore.getState()
      const nowDirty = model.getAlternativeVersionId() !== savedVersionId
      if (nowDirty !== dirty) useStore.setState({ dirty: nowDirty })
    }),
    ed.onDidChangeCursorPosition((e) => {
      useStore.setState({ cursor: { line: e.position.lineNumber, col: e.position.column } })
    }),
  )
  const unsubscribe = useStore.subscribe((s, prev) => {
    if (s.previewStatus !== prev.previewStatus) syncParseMarker(s.previewStatus)
  })
  disposables.push({ dispose: unsubscribe })
  if (pending) {
    const spec = pending
    pending = null
    const savedVersionId = createModel(spec)
    useStore.setState({ savedVersionId, dirty: false })
  } else if (model && !model.isDisposed()) {
    ed.setModel(model)
  }
}

/**
 * Monaco owns the file shortcuts while it has text focus (architecture §7, spike (a) FAIL branch). The window
 * listener in features/file/shortcuts.ts stands down in that case, so one key press → one action.
 */
function registerShortcuts(m: Monaco, ed: Editor): void {
  const { KeyMod, KeyCode } = m
  // Partial Monaco stand-ins (unit-test fakes) may lack the keybinding API; shortcuts are then skipped.
  if (!KeyMod || !KeyCode || typeof ed.addCommand !== 'function') return
  ed.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => void fileActions.save())
  ed.addCommand(KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyS, () => void fileActions.saveAs())
  ed.addCommand(KeyMod.CtrlCmd | KeyCode.KeyO, () => void fileActions.open())
  ed.addCommand(KeyMod.CtrlCmd | KeyCode.KeyW, () => void fileActions.close())
}

/** True when the Monaco editor has keyboard focus (it then owns the file shortcuts). */
export function editorHasTextFocus(): boolean {
  return editor ? editor.hasTextFocus() : false
}

export function detachMonaco(): void {
  while (disposables.length) disposables.pop()?.dispose()
  editor = null
  // The model survives an editor remount only while Monaco itself is loaded; keep the reference.
}

/** Current model, for sibling features (validation markers, parse client). */
export function currentModel(): Model | null {
  return model
}

/** `openapiVersion` sniffed for the document in the current model (null → validate as 3.1). */
export function currentOpenApiVersion(): OpenApiVersion | null {
  return model ? modelVersion : null
}

export function currentMonaco(): Monaco | null {
  return monaco
}
