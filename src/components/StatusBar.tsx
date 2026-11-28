import type { ChangeEvent } from 'react'
import { applyLanguage } from '../features/editor/editorController'
import { LANGUAGE_LABELS } from '../features/editor/language'
import { useStore, type Language, type PreviewStatus } from '../state/store'
import type { TextEncoding } from '../ipc/types'

const ENCODING_LABELS: Record<TextEncoding, string> = {
  'utf-8': 'UTF-8',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE',
}

function previewLabel(s: PreviewStatus): string | null {
  switch (s.kind) {
    case 'none':
      return null
    case 'ok':
      return 'Preview up to date'
    case 'stale':
      return `Preview out of date (line ${s.line})`
    case 'empty-invalid':
      return `No preview (line ${s.line})`
  }
}

function isLanguage(v: string): v is Language {
  return v === 'yaml' || v === 'json'
}

const LANGUAGES = Object.keys(LANGUAGE_LABELS) as Language[]

/** Bottom status bar (spec m1-editor): language ▾ · encoding (+BOM) · EOL · preview · problems · Ln, Col · notice. */
export function StatusBar() {
  const language = useStore((s) => s.language)
  const overridden = useStore((s) => s.languageOverridden)
  const doc = useStore((s) => s.doc)
  const previewStatus = useStore((s) => s.previewStatus)
  const markerCount = useStore((s) => s.markerCount)
  const cursor = useStore((s) => s.cursor)
  const notice = useStore((s) => s.notice)

  const onLanguage = (e: ChangeEvent<HTMLSelectElement>) => {
    if (isLanguage(e.target.value)) applyLanguage(e.target.value)
  }
  const preview = previewLabel(previewStatus)

  return (
    <footer className="status-bar">
      <select
        className="status-item"
        aria-label="Language"
        title={overridden ? 'Language (overridden for this session)' : 'Language (detected from the file)'}
        value={language}
        onChange={onLanguage}
      >
        {LANGUAGES.map((l) => (
          <option key={l} value={l}>
            {LANGUAGE_LABELS[l]}
          </option>
        ))}
      </select>
      {overridden && (
        <span className="status-item status-override" title="Language overridden for this session; saved bytes are unchanged">
          Overridden
        </span>
      )}
      {doc && (
        <>
          <span className="status-item">
            {ENCODING_LABELS[doc.encoding]}
            {doc.hasBom ? ' BOM' : ''}
          </span>
          <span className="status-item">
            {doc.eol === 'crlf' ? 'CRLF' : 'LF'}
            {doc.mixedEol ? ' (mixed)' : ''}
          </span>
        </>
      )}
      {preview && <span className="status-item">{preview}</span>}
      {doc && <span className="status-item">{markerCount === 1 ? '1 problem' : `${markerCount} problems`}</span>}
      {doc && (
        <span className="status-item">
          Ln {cursor.line}, Col {cursor.col}
        </span>
      )}
      <span className="status-item status-notice" role="status" aria-live="polite">
        {notice ?? ''}
      </span>
    </footer>
  )
}
