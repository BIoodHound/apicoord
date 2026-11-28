import { useEffect, useState } from 'react'
import Editor from '@monaco-editor/react'
import type * as monaco from 'monaco-editor'
import { monaco as monacoNs, monacoYaml } from './monacoSetup'
import { attachMonaco, detachMonaco } from './editorController'
import { installValidation } from '../validation/validation'

// Default export so <EditorPane> can React.lazy() it: Monaco, monaco-yaml and the workers stay out of
// the initial bundle.

function systemTheme(): 'vs' | 'vs-dark' {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'vs-dark' : 'vs'
}

function useSystemTheme(): 'vs' | 'vs-dark' {
  const [theme, setTheme] = useState(systemTheme)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const onChange = () => setTheme(systemTheme())
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return theme
}

const OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
  automaticLayout: true,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  tabSize: 2,
  insertSpaces: true,
  detectIndentation: true,
  renderWhitespace: 'selection',
  fixedOverflowWidgets: true,
  // Keep large specs responsive: tokenization runs in idle slices; bail out of expensive features on huge lines.
  largeFileOptimizations: true,
  maxTokenizationLineLength: 5000,
  stopRenderingLineAfter: 10000,
}

export default function MonacoEditor() {
  const theme = useSystemTheme()
  // Validation is on by default (spec m1-validation). Installed before Monaco mounts so the first
  // document's language-applied notification already binds the schema.
  useEffect(() => installValidation({ monaco: monacoNs, monacoYaml }), [])
  useEffect(() => () => detachMonaco(), [])
  return (
    <Editor
      theme={theme}
      options={OPTIONS}
      keepCurrentModel
      loading={<div className="pane-placeholder">Loading editor…</div>}
      onMount={(ed, m) => attachMonaco(m, ed)}
    />
  )
}
