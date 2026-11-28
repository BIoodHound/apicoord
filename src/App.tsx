import { useEffect } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { UnlistenFn } from '@tauri-apps/api/event'
import { SplitPane } from './components/SplitPane'
import { StatusBar } from './components/StatusBar'
import { EditorPane } from './features/editor/EditorPane'
import { editorBinding } from './features/editor/editorController'
import { DirtyPrompt } from './features/file/DirtyPrompt'
import { bindEditor, dispatchMenuAction, fileActions } from './features/file/fileActions'
import { installWindowShortcuts } from './features/file/shortcuts'
import { onMenuAction, onRecentChanged } from './ipc/events'
import { listRecent } from './ipc/recent'
import { useStore } from './state/store'

const APP_NAME = 'APICoord'

export function windowTitle(fileName: string | null, dirty: boolean): string {
  if (!fileName) return APP_NAME
  return `${dirty ? '• ' : ''}${fileName} — ${APP_NAME}`
}

/** Bootstrap (architecture §4): menu events → recent events → close guard → initial recent list. */
function useBootstrap(): void {
  useEffect(() => {
    bindEditor(editorBinding)
    let disposed = false
    const unlisteners: UnlistenFn[] = []
    // listen() resolves asynchronously; if the effect was cleaned up meanwhile (StrictMode double-mount),
    // unlisten immediately instead of leaking a second handler.
    const keep = (p: Promise<UnlistenFn>) =>
      p.then(
        (un) => (disposed ? un() : unlisteners.push(un)),
        (e: unknown) => console.error('[apicoord:app] listener setup failed', e),
      )

    void (async () => {
      await keep(onMenuAction((e) => void dispatchMenuAction(e)))
      await keep(onRecentChanged((entries) => useStore.setState({ recent: entries })))
      await keep(
        getCurrentWindow().onCloseRequested(async (e) => {
          e.preventDefault()
          await fileActions.windowClose()
        }),
      )
      if (disposed) return
      try {
        const recent = await listRecent()
        if (!disposed && Array.isArray(recent)) useStore.setState({ recent })
      } catch (e) {
        console.error('[apicoord:app] list_recent failed', e)
      }
    })()

    const removeShortcuts = installWindowShortcuts()
    return () => {
      disposed = true
      removeShortcuts()
      while (unlisteners.length) unlisteners.pop()?.()
      bindEditor(null)
    }
  }, [])
}

/** Keeps the native title in sync: "<name> — APICoord", "• " prefix when dirty (§6.5). */
function useWindowTitle(): void {
  const fileName = useStore((s) => s.doc?.fileName ?? null)
  const dirty = useStore((s) => s.dirty)
  useEffect(() => {
    getCurrentWindow()
      .setTitle(windowTitle(fileName, dirty))
      .catch((e: unknown) => console.error('[apicoord:app] setTitle failed', e))
  }, [fileName, dirty])
}

export function App() {
  useBootstrap()
  useWindowTitle()
  return (
    <div className="app">
      <h1 className="visually-hidden">APICoord</h1>
      <main className="app-main">
        <SplitPane
          left={<EditorPane />}
          right={
            <section className="pane preview-pane" aria-label="Preview">
              <div className="pane-placeholder">Open a spec to see its preview.</div>
            </section>
          }
        />
      </main>
      <StatusBar />
      <DirtyPrompt />
    </div>
  )
}
