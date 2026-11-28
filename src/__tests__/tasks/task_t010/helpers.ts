import { vi } from 'vitest'
import type * as MonacoNs from 'monaco-editor'
import type { OpenedSpec } from '../../../ipc/types'
import type { ParseReply, ParseRequest } from '../../../features/preview/protocol'

// Inline fixtures for T010. tests/fixtures/ (T0b) does not exist in this worktree yet, so the
// Petstore variants are kept small and inline. Each has exactly one operation: GET /pets "List all pets".

export const PETSTORE_30_YAML = `openapi: 3.0.3
info:
  title: Petstore
  version: 1.0.0
paths:
  /pets:
    get:
      summary: List all pets
      operationId: listPets
      responses:
        '200':
          description: A list of pets
`

export const PETSTORE_31_YAML = PETSTORE_30_YAML.replace('openapi: 3.0.3', 'openapi: 3.1.0')

const petstoreObject = (version: string) => ({
  openapi: version,
  info: { title: 'Petstore', version: '1.0.0' },
  paths: {
    '/pets': {
      get: {
        summary: 'List all pets',
        operationId: 'listPets',
        responses: { '200': { description: 'A list of pets' } },
      },
    },
  },
})

export const PETSTORE_30_JSON = JSON.stringify(petstoreObject('3.0.3'), null, 2) + '\n'
export const PETSTORE_31_JSON = JSON.stringify(petstoreObject('3.1.0'), null, 2) + '\n'
export const petstoreJson = (summary = 'List all pets') => {
  const o = petstoreObject('3.1.0')
  o.paths['/pets'].get.summary = summary
  return o
}

/** YAML syntax error on line 4 (mis-indented mapping key). `yaml` reports line 4. */
export const SYNTAX_ERROR_LINE4 = `openapi: 3.1.0
info:
  title: Petstore
 version: 1.0.0
paths: {}
`

/** Parses fine but the root is a list — must count as a parse error (spec: non-object document). */
export const NON_OBJECT = `- openapi: 3.1.0
- paths: {}
`

/** Fake for `./parse.worker?worker` (architecture §9.2). Supports both onmessage and addEventListener. */
export class FakeWorker {
  static instances: FakeWorker[] = []
  posted: ParseRequest[] = []
  onmessage: ((ev: MessageEvent<ParseReply>) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  private listeners: ((ev: MessageEvent<ParseReply>) => void)[] = []
  terminated = false
  constructor() {
    FakeWorker.instances.push(this)
  }
  postMessage(req: ParseRequest) {
    this.posted.push(req)
  }
  addEventListener(type: string, cb: (ev: MessageEvent<ParseReply>) => void) {
    if (type === 'message') this.listeners.push(cb)
  }
  removeEventListener(type: string, cb: (ev: MessageEvent<ParseReply>) => void) {
    if (type === 'message') this.listeners = this.listeners.filter((l) => l !== cb)
  }
  terminate() {
    this.terminated = true
  }
  /** Deliver a reply as the real worker would. */
  reply(data: ParseReply) {
    const ev = { data } as MessageEvent<ParseReply>
    this.onmessage?.(ev)
    for (const l of this.listeners) l(ev)
  }
}

export function allPosts(): ParseRequest[] {
  return FakeWorker.instances.flatMap((w) => w.posted)
}

export function worker(): FakeWorker {
  const w = FakeWorker.instances[FakeWorker.instances.length - 1]
  if (!w) throw new Error('no parse worker was created')
  return w
}

export function opened(text: string, fileName = 'petstore.yaml'): OpenedSpec {
  return {
    path: `C:\\specs\\${fileName}`, fileName, text,
    encoding: 'utf-8', hasBom: false, eol: 'lf', mixedEol: false, openapiVersion: '3.1',
  }
}

/** Minimal fake of the Monaco surface the editor controller / parse marker code touches. */
export function fakeMonaco() {
  let version = 1
  const contentListeners: (() => void)[] = []
  const models: { text: string; lang: string }[] = []
  const noop = () => ({ dispose: () => {} })
  const monaco = {
    Uri: { parse: (s: string) => ({ toString: () => s, path: s }) },
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2, Hint: 1 },
    editor: {
      EndOfLineSequence: { LF: 0, CRLF: 1 },
      setModelLanguage: vi.fn((m: { lang: string }, l: string) => { m.lang = l }),
      setModelMarkers: vi.fn(),
      getModelMarkers: vi.fn(() => []),
      onDidChangeMarkers: vi.fn(noop),
      createModel: (text: string, lang: string, uri: unknown) => {
        const m = {
          text, lang, uri, disposed: false,
          setEOL: vi.fn(),
          getValue: () => m.text,
          getLanguageId: () => m.lang,
          getAlternativeVersionId: () => version,
          getLineCount: () => m.text.split('\n').length,
          getLineMaxColumn: () => 1,
          dispose: () => { m.disposed = true },
          isDisposed: () => m.disposed,
          onDidChangeContent: vi.fn(noop),
        }
        models.push(m)
        return m
      },
    },
  }
  const editor = {
    setModel: vi.fn(),
    setPosition: vi.fn(),
    revealLine: vi.fn(),
    getModel: () => models[models.length - 1] ?? null,
    onDidChangeModelContent: (cb: () => void) => { contentListeners.push(cb); return { dispose: () => {} } },
    onDidChangeCursorPosition: noop,
  }
  return {
    monaco: monaco as unknown as typeof MonacoNs,
    editor: editor as unknown as MonacoNs.editor.IStandaloneCodeEditor,
    /** Replace the current model's text and fire a content change, like a keystroke. */
    type(text: string) {
      const m = models[models.length - 1]
      m.text = text
      version += 1
      contentListeners.forEach((cb) => cb())
    },
  }
}
