// Minimal stand-in for the Monaco namespace + editor + monaco-yaml handle, just enough for
// editorController.attachMonaco() and the validation binding (architecture §6.4) to run in jsdom.
// Every call the validation layer makes into Monaco/monaco-yaml is recorded so tests can assert on it.
import { vi } from 'vitest'

type Listener<T> = (e: T) => void

export interface FakeModel {
  uri: { toString(): string }
  text: string
  lang: string
  version: number
  disposed: boolean
  getValue(): string
  getLanguageId(): string
  getAlternativeVersionId(): number
  setEOL(_eol: unknown): void
  dispose(): void
  isDisposed(): boolean
}

export function makeFakes() {
  const models: FakeModel[] = []
  const contentListeners: Listener<unknown>[] = []
  const markerListeners: Listener<readonly { toString(): string }[]>[] = []
  // owner → markers, for the single open model (enough for these tests)
  const markersByOwner = new Map<string, Record<string, unknown>[]>()
  let depth = 0
  const publish = (uri: { toString(): string }, owner: string, list: Record<string, unknown>[]) => {
    if (++depth > 20) throw new Error('marker update loop (setModelMarkers keeps re-triggering onDidChangeMarkers)')
    try {
      markersByOwner.set(owner, list.map((m) => ({ ...m, owner, resource: uri })))
      for (const cb of [...markerListeners]) cb([uri])
    } finally {
      depth--
    }
  }

  const monaco = {
    Uri: { parse: (s: string) => ({ toString: () => s }) },
    MarkerSeverity: { Hint: 1, Info: 2, Warning: 4, Error: 8 },
    editor: {
      EndOfLineSequence: { LF: 0, CRLF: 1 },
      createModel: vi.fn((text: string, lang: string, uri: { toString(): string }) => {
        const m: FakeModel = {
          uri, text, lang, version: 1, disposed: false,
          getValue() { return this.text },
          getLanguageId() { return this.lang },
          getAlternativeVersionId() { return this.version },
          setEOL() {},
          dispose() { this.disposed = true },
          isDisposed() { return this.disposed },
        }
        models.push(m)
        return m
      }),
      setModelLanguage: vi.fn((m: FakeModel, lang: string) => { m.lang = lang }),
      getModelMarkers: vi.fn((filter?: { owner?: string }) =>
        filter?.owner ? [...(markersByOwner.get(filter.owner) ?? [])] : [...markersByOwner.values()].flat()),
      setModelMarkers: vi.fn((m: FakeModel, owner: string, list: Record<string, unknown>[]) => publish(m.uri, owner, list)),
      onDidChangeMarkers: vi.fn((cb: Listener<readonly { toString(): string }[]>) => {
        markerListeners.push(cb)
        return { dispose: () => { markerListeners.splice(markerListeners.indexOf(cb), 1) } }
      }),
    },
    languages: {
      json: { jsonDefaults: { setDiagnosticsOptions: vi.fn((_o: unknown) => {}) } },
    },
  }

  const editor = {
    setModel: vi.fn(),
    setPosition: vi.fn(),
    revealLine: vi.fn(),
    hasTextFocus: () => true,
    addCommand: vi.fn(),
    onDidChangeModelContent: (cb: Listener<unknown>) => {
      contentListeners.push(cb)
      return { dispose: () => { contentListeners.splice(contentListeners.indexOf(cb), 1) } }
    },
    onDidChangeCursorPosition: (_cb: Listener<unknown>) => ({ dispose: () => {} }),
  }

  const monacoYaml = { update: vi.fn(async (_o: unknown) => {}), dispose: vi.fn() }

  return {
    monaco,
    editor,
    monacoYaml,
    models,
    lastModel: () => models[models.length - 1],
    /** Simulate one keystroke in the current model. */
    type(text: string) {
      const m = models[models.length - 1]
      m.text += text
      m.version += 1
      for (const cb of [...contentListeners]) cb({ changes: [] })
    },
    /** Simulate a language service (owner 'yaml' = monaco-yaml, 'json' = Monaco JSON) publishing markers. */
    setMarkers(uri: { toString(): string }, owner: string, list: Record<string, unknown>[]) {
      publish(uri, owner, list)
    },
    markersFor: (owner?: string) =>
      (owner ? markersByOwner.get(owner) ?? [] : [...markersByOwner.values()].flat()) as Record<string, unknown>[],
  }
}
