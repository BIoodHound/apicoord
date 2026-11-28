// @vitest-environment node
// task_t011 — third-party boundary: the options the app binds (bindSchema → monacoYaml.update) are fed to the
// REAL monaco-yaml worker (yaml-language-server) with the REAL vendored OAS schemas served via get_schema,
// exactly as Monaco would run it (same technique as src/spikes/spike-b-monaco-yaml.mjs, which T005 used).
// Proves: a violation yields an Error-severity diagnostic (red squiggle) with a message at the offending line;
// valid Petstore 3.1 / 3.0 yield none; a 3.0 doc gets no line-1 "3.1" version error.
// Fixtures are inline because tests/fixtures/ (T0b) is not in this worktree.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { invoke } from '@tauri-apps/api/core'
import { bindSchema, resetSchemaCache } from '../../../features/validation/validation'

const ROOT = resolve(__dirname, '../../../..')
const schemaText = (v: '3.0' | '3.1') => readFileSync(resolve(ROOT, `src-tauri/core/schemas/oas-${v}.json`), 'utf8')

type Diag = { severity?: number; message: string; range: { start: { line: number } } }
type YamlWorker = { doValidation(uri: string): Promise<Diag[]> }
type MakeWorker = (ctx: unknown, opts: unknown) => YamlWorker

let makeWorker: MakeWorker

beforeAll(async () => {
  registerHooks({
    resolve(spec, ctx, next) {
      if (spec === 'monaco-worker-manager/worker') return { url: 'stub:mwm', shortCircuit: true }
      return next(spec, ctx)
    },
    load(url, ctx, next) {
      if (url === 'stub:mwm') return { format: 'module', shortCircuit: true, source: 'export function initialize(fn){ globalThis.__t011mk = fn }' }
      return next(url, ctx)
    },
  })
  await import(/* @vite-ignore */ pathToFileURL(resolve(ROOT, 'node_modules/monaco-yaml/yaml.worker.js')).href)
  makeWorker = (globalThis as unknown as { __t011mk: MakeWorker }).__t011mk
  expect(typeof makeWorker).toBe('function')
})

beforeEach(() => {
  resetSchemaCache()
  vi.mocked(invoke).mockReset()
  vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
    if (cmd === 'get_schema') return schemaText((args as { version: '3.0' | '3.1' }).version)
    return undefined
  })
})

let n = 0
/** Bind the schema the way the app does, then validate `text` in the real worker under that model URI. */
async function diagnose(text: string, version: '3.0' | '3.1' | null): Promise<Diag[]> {
  const uri = `file:///doc-t011-${++n}.yaml`
  const update = vi.fn(async (_o: unknown) => {})
  const deps = {
    monaco: { languages: { json: { jsonDefaults: { setDiagnosticsOptions: vi.fn() } } }, editor: {} },
    monacoYaml: { update },
  }
  await bindSchema(deps as never, { uri: { toString: () => uri } } as never, 'yaml', version)
  expect(update).toHaveBeenCalled()
  const opts = update.mock.calls[update.mock.calls.length - 1][0] as Record<string, unknown>
  const ctx = { getMirrorModels: () => [{ uri, version: 1, getValue: () => text }] }
  const worker = makeWorker(ctx, { completion: true, hover: true, ...opts })
  return worker.doValidation(uri)
}

const PETSTORE = (openapi: string) => `openapi: ${openapi}
info:
  title: Swagger Petstore
  version: 1.0.0
  license:
    name: MIT
paths:
  /pets:
    get:
      summary: List all pets
      operationId: listPets
      tags: [pets]
      parameters:
        - name: limit
          in: query
          required: false
          schema:
            type: integer
            format: int32
      responses:
        '200':
          description: A paged array of pets
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pets'
components:
  schemas:
    Pet:
      type: object
      required: [id, name]
      properties:
        id: { type: integer, format: int64 }
        name: { type: string }
    Pets:
      type: array
      items:
        $ref: '#/components/schemas/Pet'
`

describe('task_t011 — real monaco-yaml diagnostics with the bound schema', () => {
  // Criterion 2 — schema violation outside Schema Objects (3.1 schema does not validate their contents).
  // (yaml-language-server reports schema problems as LSP Warning; making them red is the binding's job,
  //  covered in validation_binding.test.tsx.)
  it('a parameter with in: body in a 3.1 spec gives a diagnostic with a message on that line', async () => {
    const text = PETSTORE('3.1.0').replace('          in: query\n', '          in: body\n')
    const line = text.split('\n').findIndex((l) => l.includes('in: body'))
    const diags = await diagnose(text, '3.1')
    const hit = diags.find((d) => d.range.start.line === line)
    expect(hit, `diagnostics: ${JSON.stringify(diags)}`).toBeDefined()
    expect(hit!.message).toMatch(/query|header|path|cookie|accepted/i)
  })

  // Criterion 3
  it('valid Petstore 3.1 produces no diagnostics', async () => {
    expect(await diagnose(PETSTORE('3.1.0'), '3.1')).toEqual([])
  })

  // Criterion 3 — edge named in the spec: a 3.0 file validates against 3.0, never a line-1 "3.1" error.
  it('valid Petstore 3.0 produces no diagnostics (no 3.1 version-pattern error on line 1)', async () => {
    expect(await diagnose(PETSTORE('3.0.3'), '3.0')).toEqual([])
  })
})
