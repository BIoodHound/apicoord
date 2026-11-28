import { useEffect, useRef, useState } from 'react'
import { bindDirtyPrompt, type PromptChoice } from './fileActions'

// The three-way "unsaved changes" prompt (architecture §3, D8). An in-webview modal, not a native dialog,
// so the webview needs no dialog capability. fileActions.confirmDiscardIfDirty() awaits it via bindDirtyPrompt.

interface Pending {
  fileName: string
  resolve: (c: PromptChoice) => void
}

export function DirtyPrompt() {
  const [pending, setPending] = useState<Pending | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    bindDirtyPrompt(
      (fileName) =>
        new Promise<PromptChoice>((resolve) => {
          // Only one prompt at a time: a second request cancels the first.
          pendingRef.current?.resolve('cancel')
          const p = { fileName, resolve }
          pendingRef.current = p
          setPending(p)
        }),
    )
    return () => {
      pendingRef.current?.resolve('cancel')
      pendingRef.current = null
      bindDirtyPrompt(null)
    }
  }, [])

  useEffect(() => {
    if (pending) saveRef.current?.focus()
  }, [pending])

  if (!pending) return null

  const choose = (c: PromptChoice) => {
    if (pendingRef.current === pending) pendingRef.current = null
    setPending(null)
    pending.resolve(c)
  }

  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dirty-prompt-title"
        aria-describedby="dirty-prompt-body"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            choose('cancel')
          }
        }}
      >
        <h2 id="dirty-prompt-title" className="modal-title">
          Unsaved changes
        </h2>
        <p id="dirty-prompt-body">Do you want to save the changes you made to {pending.fileName}?</p>
        <div className="modal-actions">
          <button ref={saveRef} type="button" onClick={() => choose('save')}>
            Save
          </button>
          <button type="button" onClick={() => choose('discard')}>
            Don't Save
          </button>
          <button type="button" onClick={() => choose('cancel')}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
