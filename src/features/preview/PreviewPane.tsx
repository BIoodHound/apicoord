import { lazy, Suspense } from 'react'
import { useStore } from '../../state/store'

const SwaggerView = lazy(() => import('./SwaggerView'))

/**
 * Right pane (spec m1-preview). Renders only from store.previewStatus / store.spec.
 * The swagger tree stays mounted across parse errors: "keep last good" means `spec` simply doesn't change.
 */
export function PreviewPane() {
  const status = useStore((s) => s.previewStatus)
  const spec = useStore((s) => s.spec)
  const hasDoc = useStore((s) => s.doc !== null)

  return (
    <section className="pane preview-pane" aria-label="Preview">
      {status.kind === 'stale' && (
        <div className="preview-badge" role="status">
          Preview is out of date — line {status.line}: {status.message}
        </div>
      )}
      {status.kind === 'empty-invalid' ? (
        <div className="pane-placeholder preview-invalid" role="status">
          <p>Fix the syntax error to see a preview</p>
          <p>
            line {status.line}: {status.message}
          </p>
        </div>
      ) : spec ? (
        <div className="preview-scroll">
          <Suspense fallback={<div className="pane-placeholder">Loading preview…</div>}>
            <SwaggerView spec={spec} />
          </Suspense>
        </div>
      ) : (
        <div className="pane-placeholder">{hasDoc ? 'Parsing…' : 'Open a spec to see its preview.'}</div>
      )}
    </section>
  )
}
