import { getCurrentWindow } from '@tauri-apps/api/window'
import { exitApp } from '../../ipc/app'
import { closeDocument, openRecent as ipcOpenRecent, openSpecDialog, saveSpec, saveSpecAs } from '../../ipc/file'
import { isAppError, type MenuEvent, type OpenedSpec, type SaveResult } from '../../ipc/types'
import { useStore } from '../../state/store'
import { detectLanguage } from '../editor/language'
import { resetPreview } from '../preview/parseClient'

// The single dispatcher for file actions (architecture.md §4, §7). Every input source
// (native menu event, shortcut, window close) calls into here, and only this module calls the file IPC.
// Skeleton: the editor and the three-way prompt plug in through the bind* hooks below
// once their feature tasks land.

export interface FileActions {
  open(): Promise<void>
  openRecent(path: string): Promise<void>
  save(): Promise<boolean>
  saveAs(): Promise<boolean>
  close(): Promise<void>
  exit(): Promise<void>
  windowClose(): Promise<void>
  confirmDiscardIfDirty(): Promise<boolean>
}

/** What fileActions needs from the editor (Monaco owns the buffer). */
export interface EditorBinding {
  getText(): string
  /** Replace the model with a freshly opened document; returns the new saved version id. */
  load(spec: OpenedSpec): number
  /** Current alternative version id, recorded as the saved point after a save. */
  currentVersionId(): number
  clear(): void
}

export type PromptChoice = 'save' | 'discard' | 'cancel'
export type DirtyPrompt = (fileName: string) => Promise<PromptChoice>

let editor: EditorBinding | null = null
// Until the DirtyPrompt modal is mounted, refuse to discard edits silently.
const refuse: DirtyPrompt = async () => 'cancel'
let prompt: DirtyPrompt = refuse

export function bindEditor(binding: EditorBinding | null): void {
  editor = binding
}

export function bindDirtyPrompt(p: DirtyPrompt | null): void {
  prompt = p ?? refuse
}

function errorMessage(e: unknown): string {
  return isAppError(e) ? e.message : e instanceof Error ? e.message : 'Something went wrong.'
}

function applyOpened(spec: OpenedSpec): void {
  // Language comes from the new file; any session override is reset (Q5). Set before load() so the
  // editor creates the model in the right mode.
  useStore.setState({ language: detectLanguage(spec.fileName, spec.text), languageOverridden: false })
  // The previous file's preview is not a "last good" render for this one. load() triggers the immediate parse.
  resetPreview()
  const savedVersionId = editor ? editor.load(spec) : 0
  useStore.setState({
    doc: {
      path: spec.path,
      fileName: spec.fileName,
      encoding: spec.encoding,
      hasBom: spec.hasBom,
      eol: spec.eol,
      mixedEol: spec.mixedEol,
      openapiVersion: spec.openapiVersion,
    },
    languageOverridden: false,
    savedVersionId,
    dirty: false,
    notice: null,
  })
}

function applySaved(res: SaveResult): void {
  const { doc } = useStore.getState()
  useStore.setState({
    doc: doc
      ? { ...doc, path: res.path, fileName: res.fileName, encoding: res.encoding, hasBom: res.hasBom, eol: res.eol, mixedEol: false }
      : doc,
    savedVersionId: editor ? editor.currentVersionId() : useStore.getState().savedVersionId,
    dirty: false,
    notice: res.eolNormalised ? `Mixed line endings: saved as ${res.eol.toUpperCase()}` : null,
  })
}

async function doSave(asNew: boolean): Promise<boolean> {
  const { doc, dirty } = useStore.getState()
  if (!doc || !editor) return false
  try {
    const text = editor.getText()
    const res = asNew ? await saveSpecAs(text, !dirty) : await saveSpec(text, !dirty)
    if (!res) return false
    applySaved(res)
    return true
  } catch (e) {
    useStore.setState({ notice: errorMessage(e) })
    return false
  }
}

async function confirmDiscardIfDirty(): Promise<boolean> {
  const { dirty, doc } = useStore.getState()
  if (!dirty || !doc) return true
  const choice = await prompt(doc.fileName)
  if (choice === 'discard') return true
  if (choice === 'save') return doSave(false)
  return false
}

export const fileActions: FileActions = {
  async open() {
    if (!(await confirmDiscardIfDirty())) return
    try {
      const spec = await openSpecDialog()
      if (spec) applyOpened(spec)
    } catch (e) {
      useStore.setState({ notice: errorMessage(e) })
    }
  },
  async openRecent(path: string) {
    if (!(await confirmDiscardIfDirty())) return
    try {
      applyOpened(await ipcOpenRecent(path))
    } catch (e) {
      if (isAppError(e) && e.code === 'not_found') {
        const name = path.split(/[\\/]/).pop() ?? path
        useStore.setState({ notice: `${name} no longer exists` })
      } else {
        useStore.setState({ notice: errorMessage(e) })
      }
    }
  },
  save: () => doSave(false),
  saveAs: () => doSave(true),
  async close() {
    if (!(await confirmDiscardIfDirty())) return
    try {
      await closeDocument()
    } catch (e) {
      useStore.setState({ notice: errorMessage(e) })
      return
    }
    editor?.clear()
    resetPreview()
    useStore.setState({
      doc: null,
      dirty: false,
      savedVersionId: 0,
      languageOverridden: false,
      spec: null,
      specHash: null,
      previewStatus: { kind: 'none' },
      markerCount: 0,
      cursor: { line: 1, col: 1 },
    })
  },
  async exit() {
    if (await confirmDiscardIfDirty()) await exitApp()
  },
  async windowClose() {
    if (await confirmDiscardIfDirty()) await getCurrentWindow().destroy()
  },
  confirmDiscardIfDirty,
}

/** Routes a native-menu activation (§5.2 `menu://action`) to the matching action. */
export function dispatchMenuAction(e: MenuEvent): Promise<unknown> {
  switch (e.action) {
    case 'open':
      return fileActions.open()
    case 'save':
      return fileActions.save()
    case 'save-as':
      return fileActions.saveAs()
    case 'close':
      return fileActions.close()
    case 'recent':
      return e.path ? fileActions.openRecent(e.path) : Promise.resolve()
    case 'exit':
      return fileActions.exit()
  }
}
