import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

interface Props {
  left: ReactNode
  right: ReactNode
  /** initial left width in percent */
  initial?: number
}

const MIN = 15
const MAX = 85
const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v))

/** Two panes with a draggable, keyboard-operable splitter (default 50/50). */
export function SplitPane({ left, right, initial = 50 }: Props) {
  const [pct, setPct] = useState(initial)
  const root = useRef<HTMLDivElement>(null)

  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [])
  const onPointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !root.current) return
    const r = root.current.getBoundingClientRect()
    if (r.width > 0) setPct(clamp(((e.clientX - r.left) / r.width) * 100))
  }, [])
  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setPct((p) => clamp(p - 2))
    else if (e.key === 'ArrowRight') setPct((p) => clamp(p + 2))
    else return
    e.preventDefault()
  }, [])

  return (
    <div className="split" ref={root}>
      <div className="split-side" style={{ flexBasis: `${pct}%` }}>
        {left}
      </div>
      <div
        className="split-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize editor and preview"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={Math.round(pct)}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
      />
      <div className="split-side split-right">{right}</div>
    </div>
  )
}
