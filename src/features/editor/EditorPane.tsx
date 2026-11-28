import { lazy, Suspense } from 'react'

const MonacoEditor = lazy(() => import('./MonacoEditor'))

/** Left pane. Monaco is lazy-loaded; a placeholder shows until its chunk is ready (spec m1-editor). */
export function EditorPane() {
  return (
    <section className="pane editor-pane" aria-label="Editor">
      <Suspense fallback={<div className="pane-placeholder">Loading editor…</div>}>
        <MonacoEditor />
      </Suspense>
    </section>
  )
}
