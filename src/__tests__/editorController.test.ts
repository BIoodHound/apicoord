import { describe, expect, it, vi } from 'vitest'
import type * as MonacoNs from 'monaco-editor'
import type { OpenedSpec } from '../ipc/types'
import { initialState, useStore } from '../state/store'
import { applyLanguage, attachMonaco, editorBinding } from '../features/editor/editorController'

// A minimal fake of the Monaco surface the controller touches.
function fakeMonaco() {
  let version = 1
  const models: { lang: string; text: string; disposed: boolean; uri: string }[] = []
  const setModelLanguage = vi.fn((m: { lang: string }, l: string) => { m.lang = l })
  const contentListeners: (() => void)[] = []
  const monaco = {
    KeyMod: { CtrlCmd: 2048, Shift: 1024 },
    KeyCode: { KeyO: 35, KeyS: 49, KeyW: 53 },
    Uri: { parse: (s: string) => s },
    editor: {
      EndOfLineSequence: { LF: 0, CRLF: 1 },
      setModelLanguage,
      createModel: (text: string, lang: string, uri: string) => {
        const m = {
          lang, text, disposed: false, uri,
          setEOL: vi.fn(),
          getValue: () => m.text,
          getLanguageId: () => m.lang,
          getAlternativeVersionId: () => version,
          dispose: () => { m.disposed = true },
          isDisposed: () => m.disposed,
        }
        models.push(m)
        return m
      },
    },
  }
  const editor = {
    addCommand: vi.fn(),
    hasTextFocus: () => false,
    setModel: vi.fn(),
    setPosition: vi.fn(),
    revealLine: vi.fn(),
    onDidChangeModelContent: (cb: () => void) => { contentListeners.push(cb); return { dispose: () => {} } },
    onDidChangeCursorPosition: () => ({ dispose: () => {} }),
  }
  return {
    monaco: monaco as unknown as typeof MonacoNs,
    editor: editor as unknown as MonacoNs.editor.IStandaloneCodeEditor,
    models, setModelLanguage,
    type: (v: number) => { version = v; contentListeners.forEach((cb) => cb()) },
  }
}

const spec: OpenedSpec = {
  path: 'C:\\s\\a.yaml', fileName: 'a.yaml', text: 'openapi: 3.1.0\n',
  encoding: 'utf-8', hasBom: false, eol: 'crlf', mixedEol: false, openapiVersion: '3.1',
}

describe('editorController', () => {
  it('keeps a document opened before Monaco loads and creates the model on attach; override keeps the model', () => {
    useStore.setState({ ...initialState, language: 'yaml' })
    expect(editorBinding.load(spec)).toBe(0)
    expect(editorBinding.getText()).toBe(spec.text)

    const f = fakeMonaco()
    attachMonaco(f.monaco, f.editor)
    expect(f.models).toHaveLength(1)
    expect(f.models[0].lang).toBe('yaml')
    expect(f.models[0].uri).toMatch(/^file:\/\/\/doc-\d+\.yaml$/)
    expect(useStore.getState().savedVersionId).toBe(1)

    applyLanguage('json')
    expect(f.setModelLanguage).toHaveBeenCalledTimes(1)
    expect(f.models).toHaveLength(1) // same model, undo stack intact
    expect(f.models[0].disposed).toBe(false)
    expect(useStore.getState()).toMatchObject({ language: 'json', languageOverridden: true })

    f.type(2)
    expect(useStore.getState().dirty).toBe(true)
    f.type(1) // undo back to saved text
    expect(useStore.getState().dirty).toBe(false)
  })
})
