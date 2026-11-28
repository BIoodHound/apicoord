// task_t011 — schema validation binding (spec m1-validation, architecture §6.4).
//
// CONTRACT (new module the implementation must provide): src/features/validation/validation.ts
//   export interface ValidationDeps { monaco: <Monaco namespace>; monacoYaml: { update(opts): unknown } }
//   export function installValidation(deps: ValidationDeps): () => void
//       Wires validation on by default: whenever editorController applies a language to the model
//       (document open, or status-bar override), it binds the OpenAPI schema for the open document's
//       `openapiVersion` (null → 3.1) to that model, for YAML via monacoYaml.update and for JSON via
//       monaco.languages.json.jsonDefaults.setDiagnosticsOptions. It also keeps store.markerCount equal to
//       monaco.editor.getModelMarkers({ resource: model.uri }).length on onDidChangeMarkers.
//       Schema problems must be visible as MarkerSeverity.Error (red): monaco-yaml publishes them as Warning
//       (owner 'yaml'), so the binding re-publishes them as Error (message/range unchanged); for JSON it passes
//       schemaValidation: 'error' to jsonDefaults.setDiagnosticsOptions.
//       Returns an uninstall function.
//   export function bindSchema(deps, model, language: 'yaml'|'json', version: '3.0'|'3.1'|null): Promise<void>
//   export function resetSchemaCache(): void        (test hook: forget parsed schemas)
// Options shape bound (both languages): { validate: true, enableSchemaRequest: false,
//   schemas: [{ uri: 'apicoord://schemas/oas-<v>.json', fileMatch: [model.uri.toString()], schema: <parsed get_schema text> }] }
// Schema text comes only from invoke('get_schema', { version }), parsed once and cached per version.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import type { OpenedSpec } from '../../../ipc/types'
import { initialState, useStore } from '../../../state/store'
import { bindEditor, fileActions } from '../../../features/file/fileActions'
import { applyLanguage, attachMonaco, detachMonaco, editorBinding } from '../../../features/editor/editorController'
import { installValidation, resetSchemaCache } from '../../../features/validation/validation'
import { makeFakes } from './fakeMonaco'

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setTitle: vi.fn(async () => {}), destroy: vi.fn(async () => {}) }),
}))

// Distinguishable stand-ins for the two schemas; the real files are exercised in worker_diagnostics.test.ts.
const SCHEMA_30 = { id: 'oas-3.0-marker', type: 'object' }
const SCHEMA_31 = { $id: 'oas-3.1-marker', type: 'object' }

function opened(fileName: string, text: string, openapiVersion: '3.0' | '3.1' | null): OpenedSpec {
  return {
    path: `C:\\specs\\${fileName}`, fileName, text,
    encoding: 'utf-8', hasBom: false, eol: 'lf', mixedEol: false, openapiVersion,
  }
}

function mockBackend(opens: OpenedSpec[]) {
  vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
    if (cmd === 'open_spec_dialog') return opens.shift() ?? null
    if (cmd === 'get_schema') {
      const v = (args as { version: string }).version
      return JSON.stringify(v === '3.0' ? SCHEMA_30 : SCHEMA_31)
    }
    return undefined
  })
}

interface BoundOptions {
  validate?: boolean
  enableSchemaRequest?: boolean
  schemas?: { uri: string; fileMatch: string[]; schema: unknown }[]
}

function lastArg(fn: { mock: { calls: unknown[][] } }): BoundOptions {
  const calls = fn.mock.calls
  expect(calls.length, 'expected a schema binding call').toBeGreaterThan(0)
  return calls[calls.length - 1][0] as BoundOptions
}

function schemaCalls(): string[] {
  return vi.mocked(invoke).mock.calls
    .filter(([cmd]) => cmd === 'get_schema')
    .map(([, a]) => (a as { version: string }).version)
}

let fakes: ReturnType<typeof makeFakes>
let uninstall: (() => void) | undefined

describe('task_t011 — validation binding', () => {
  beforeEach(() => {
    useStore.setState({ ...initialState })
    vi.mocked(invoke).mockReset()
    resetSchemaCache()
    fakes = makeFakes()
    uninstall = installValidation({ monaco: fakes.monaco, monacoYaml: fakes.monacoYaml } as never)
    attachMonaco(fakes.monaco as never, fakes.editor as never)
    bindEditor(editorBinding)
  })

  afterEach(() => {
    uninstall?.()
    detachMonaco()
    bindEditor(null)
  })

  // Criterion 1 — on by default: opening a document binds validation with no user action.
  it('opening a YAML 3.1 spec binds the 3.1 schema to the model with validate on and no schema requests', async () => {
    mockBackend([opened('petstore.yaml', 'openapi: 3.1.0\n', '3.1')])
    await fileActions.open()
    const uri = fakes.lastModel().uri.toString()
    await vi.waitFor(() => expect(fakes.monacoYaml.update).toHaveBeenCalled())
    const opts = lastArg(fakes.monacoYaml.update)
    expect(opts.validate).toBe(true)
    expect(opts.enableSchemaRequest).toBe(false)
    expect(opts.schemas).toHaveLength(1)
    expect(opts.schemas![0].uri).toBe('apicoord://schemas/oas-3.1.json')
    expect(opts.schemas![0].fileMatch).toContain(uri)
    expect(opts.schemas![0].schema).toEqual(SCHEMA_31)
  })

  // Criterion 1 — version edge cases named in the spec: 3.0 doc → 3.0 schema; unknown/missing → 3.1.
  it('a 3.0 document binds the 3.0 schema, and a document with no openapi version falls back to 3.1', async () => {
    mockBackend([
      opened('a.yaml', 'openapi: 3.1.0\n', '3.1'),
      opened('old.yaml', 'openapi: 3.0.3\n', '3.0'),
      opened('bare.yaml', 'info: {}\n', null),
    ])
    await fileActions.open()
    await fileActions.open()
    const uri30 = fakes.lastModel().uri.toString()
    await vi.waitFor(() => {
      const s = lastArg(fakes.monacoYaml.update).schemas![0]
      expect(s.uri).toBe('apicoord://schemas/oas-3.0.json')
      expect(s.schema).toEqual(SCHEMA_30)
      expect(s.fileMatch).toContain(uri30)
    })
    await fileActions.open()
    const uriBare = fakes.lastModel().uri.toString()
    await vi.waitFor(() => {
      const s = lastArg(fakes.monacoYaml.update).schemas![0]
      expect(s.uri).toBe('apicoord://schemas/oas-3.1.json')
      expect(s.fileMatch).toContain(uriBare)
    })
  })

  // Criterion 2 — the status bar's problem count follows Monaco's markers for the open model.
  it('store.markerCount follows the markers Monaco publishes for the open model', async () => {
    mockBackend([opened('bad.yaml', 'openapi: 3.1.0\ninfo:\n  title: x\n', '3.1')])
    await fileActions.open()
    const m = fakes.lastModel()
    const marker = (line: number) => ({ severity: 8, message: 'Missing property "version".', startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 5 })
    fakes.setMarkers(m.uri, 'yaml', [marker(2), marker(3)])
    await vi.waitFor(() => expect(useStore.getState().markerCount).toBe(2))
    fakes.setMarkers(m.uri, 'yaml', [])
    await vi.waitFor(() => expect(useStore.getState().markerCount).toBe(0))
  })

  // Criterion 2 — "red squiggle": yaml-language-server publishes schema problems as Warning (yellow);
  // the user must see them as Error (red), with the message and position kept.
  it('schema problems published by monaco-yaml as warnings end up as Error-severity markers with their message', async () => {
    mockBackend([opened('bad.yaml', 'openapi: 3.1.0\ninfo:\n  title: x\n', '3.1')])
    await fileActions.open()
    const m = fakes.lastModel()
    const W = fakes.monaco.MarkerSeverity.Warning
    fakes.setMarkers(m.uri, 'yaml', [
      { severity: W, message: 'Missing property "version".', startLineNumber: 2, startColumn: 1, endLineNumber: 2, endColumn: 5 },
    ])
    await vi.waitFor(() => {
      const shown = fakes.markersFor()
      expect(shown.length).toBeGreaterThan(0)
      expect(shown.every((x) => x.severity === fakes.monaco.MarkerSeverity.Error)).toBe(true)
      expect(shown.some((x) => x.message === 'Missing property "version".' && x.startLineNumber === 2)).toBe(true)
    })
    expect(useStore.getState().markerCount).toBe(1)
  })

  // Criterion 4 — schema comes from get_schema (IPC), parsed once per version, no network.
  it('schemas come only from get_schema, are cached per version, and nothing is fetched over the network', async () => {
    const fetchSpy = vi.fn(async () => { throw new Error('network is forbidden') })
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, 'open')
    vi.stubGlobal('fetch', fetchSpy)
    try {
      mockBackend([
        opened('a.yaml', 'openapi: 3.1.0\n', '3.1'),
        opened('b.yaml', 'openapi: 3.1.1\n', '3.1'),
        opened('c.yaml', 'openapi: 3.0.0\n', '3.0'),
      ])
      await fileActions.open()
      await vi.waitFor(() => expect(fakes.monacoYaml.update).toHaveBeenCalled())
      await fileActions.open()
      await fileActions.open()
      await vi.waitFor(() => expect(lastArg(fakes.monacoYaml.update).schemas![0].uri).toBe('apicoord://schemas/oas-3.0.json'))
      expect(schemaCalls()).toEqual(['3.1', '3.0'])
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(xhrOpen).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
      xhrOpen.mockRestore()
    }
  })

  // Criterion 5 — JSON files are validated through Monaco's JSON language service.
  it('opening a JSON spec binds the schema through jsonDefaults.setDiagnosticsOptions', async () => {
    mockBackend([opened('petstore.json', '{"openapi":"3.0.3"}', '3.0')])
    await fileActions.open()
    const uri = fakes.lastModel().uri.toString()
    const setOpts = fakes.monaco.languages.json.jsonDefaults.setDiagnosticsOptions
    await vi.waitFor(() => expect(setOpts).toHaveBeenCalled())
    const opts = lastArg(setOpts)
    expect(opts.validate).toBe(true)
    expect(opts.enableSchemaRequest).toBe(false)
    expect((opts as { schemaValidation?: string }).schemaValidation).toBe('error') // Monaco default is 'warning' (yellow)
    const s = opts.schemas!.find((x) => x.fileMatch.includes(uri))
    expect(s, 'a schema entry matching the JSON model').toBeDefined()
    expect(s!.uri).toBe('apicoord://schemas/oas-3.0.json')
    expect(s!.schema).toEqual(SCHEMA_30)
  })

  // Criterion 5 — edge named in the spec: switching the language override rebinds the schema.
  it('overriding YAML → JSON rebinds the same model URI through the JSON service', async () => {
    mockBackend([opened('spec.yaml', 'openapi: 3.1.0\n', '3.1')])
    await fileActions.open()
    const uri = fakes.lastModel().uri.toString()
    await vi.waitFor(() => expect(fakes.monacoYaml.update).toHaveBeenCalled())
    const setOpts = fakes.monaco.languages.json.jsonDefaults.setDiagnosticsOptions
    setOpts.mockClear()
    applyLanguage('json')
    await vi.waitFor(() => expect(setOpts).toHaveBeenCalled())
    const s = lastArg(setOpts).schemas!.find((x) => x.fileMatch.includes(uri))
    expect(s?.uri).toBe('apicoord://schemas/oas-3.1.json')
    expect(fakes.models).toHaveLength(1) // model not recreated
  })

  // Criterion 6 — validation adds no work to the keystroke → preview path: typing never rebinds
  // or re-fetches the schema (monaco-yaml/JSON workers revalidate off the main thread on their own).
  it('typing does not rebind the schema or call get_schema again', async () => {
    mockBackend([opened('petstore.yaml', 'openapi: 3.1.0\n', '3.1')])
    await fileActions.open()
    await vi.waitFor(() => expect(fakes.monacoYaml.update).toHaveBeenCalled())
    const updates = fakes.monacoYaml.update.mock.calls.length
    const jsonBinds = fakes.monaco.languages.json.jsonDefaults.setDiagnosticsOptions.mock.calls.length
    const fetched = schemaCalls().length
    for (let i = 0; i < 50; i++) fakes.type('x')
    await new Promise((r) => setTimeout(r, 0))
    expect(fakes.monacoYaml.update.mock.calls.length).toBe(updates)
    expect(fakes.monaco.languages.json.jsonDefaults.setDiagnosticsOptions.mock.calls.length).toBe(jsonBinds)
    expect(schemaCalls().length).toBe(fetched)
  })
})
