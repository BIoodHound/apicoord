import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { initialState, useStore } from '../../../state/store'
import { bindEditor, fileActions } from '../../../features/file/fileActions'
import { attachMonaco, editorBinding } from '../../../features/editor/editorController'
// Contract for T010 (modules the implementation must provide):
//   src/features/preview/parseCore.ts   → export function parseText(req: ParseRequest): ParseReply
//                                          (the pure logic parse.worker.ts runs; uses `yaml` for both languages)
//   src/features/preview/parseClient.ts → export function requestParse(getText: () => string, language: Language,
//                                          opts?: { immediate?: boolean }): void
//                                          debounced 200ms (each call restarts it) unless immediate; posts
//                                          { seq, text, language } to the worker from './parse.worker?worker'
//                                          and applies replies to the store (previewStatus/spec/specHash/lastSeq).
import { parseText } from '../../../features/preview/parseCore'
import { requestParse } from '../../../features/preview/parseClient'
import {
  FakeWorker, NON_OBJECT, PETSTORE_30_JSON, PETSTORE_30_YAML, PETSTORE_31_JSON, PETSTORE_31_YAML,
  SYNTAX_ERROR_LINE4, allPosts, fakeMonaco, opened, petstoreJson, worker,
} from './helpers'

vi.mock('../../../features/preview/parse.worker?worker', async () => ({
  default: (await import('./helpers')).FakeWorker,
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setTitle: vi.fn(async () => {}), destroy: vi.fn(async () => {}) }),
}))

/** Fire an immediate parse and return the seq the client posted for it. */
async function parseNow(text = PETSTORE_31_YAML): Promise<number> {
  const before = allPosts().length
  requestParse(() => text, 'yaml', { immediate: true })
  // The worker may be created lazily (async import), so wait for the post rather than expecting it synchronously.
  await vi.waitFor(() => expect(allPosts().length).toBe(before + 1), { timeout: 1000 })
  const posts = allPosts()
  return posts[posts.length - 1].seq
}

beforeEach(() => {
  useStore.setState({ ...initialState })
  for (const w of FakeWorker.instances) w.posted.length = 0
})
afterEach(() => {
  vi.useRealTimers()
})

describe('task_t010 — criterion 1: debounced parse', () => {
  it('posts one parse 200ms after the last edit, carrying the latest text', async () => {
    vi.useFakeTimers()
    requestParse(() => 'openapi: 3.1.0\n# a\n', 'yaml')
    await vi.advanceTimersByTimeAsync(150)
    requestParse(() => 'openapi: 3.1.0\n# ab\n', 'yaml') // restarts the debounce
    await vi.advanceTimersByTimeAsync(199)
    expect(allPosts()).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    const posts = allPosts()
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ text: 'openapi: 3.1.0\n# ab\n', language: 'yaml' })
    expect(typeof posts[0].seq).toBe('number')
  })

  it('opening a document parses immediately; a Monaco edit parses 200ms later', async () => {
    vi.useFakeTimers()
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === 'open_spec_dialog') return opened(PETSTORE_31_YAML)
      if (cmd === 'get_schema') return '{}'
      return undefined
    })
    const f = fakeMonaco()
    attachMonaco(f.monaco, f.editor)
    bindEditor(editorBinding)
    await fileActions.open()
    // Immediate: must not need the 200ms debounce to elapse.
    await vi.advanceTimersByTimeAsync(0)
    expect(allPosts().map((p) => p.text)).toContain(PETSTORE_31_YAML)

    for (const w of FakeWorker.instances) w.posted.length = 0
    const edited = PETSTORE_31_YAML.replace('List all pets', 'List every pet')
    f.type(edited)
    await vi.advanceTimersByTimeAsync(199)
    expect(allPosts()).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(allPosts()).toHaveLength(1)
    expect(allPosts()[0]).toMatchObject({ text: edited, language: 'yaml' })
    bindEditor(null)
  })
})

describe('task_t010 — criterion 2: Petstore 3.0 / 3.1, YAML and JSON parse to a spec', () => {
  it('parseText turns all four Petstore variants into the same spec object', () => {
    const cases = [
      { text: PETSTORE_30_YAML, language: 'yaml', version: '3.0.3' },
      { text: PETSTORE_31_YAML, language: 'yaml', version: '3.1.0' },
      { text: PETSTORE_30_JSON, language: 'json', version: '3.0.3' },
      { text: PETSTORE_31_JSON, language: 'json', version: '3.1.0' },
    ] as const
    const hashes: Record<string, string> = {}
    for (const c of cases) {
      const r = parseText({ seq: 1, text: c.text, language: c.language })
      expect(r.ok, `${c.language} ${c.version}`).toBe(true)
      if (!r.ok) continue
      expect(r.json).toMatchObject({ openapi: c.version, paths: { '/pets': { get: { summary: 'List all pets' } } } })
      expect(r.hash).toMatch(/\S/)
      hashes[`${c.language}-${c.version}`] = r.hash
    }
    // Same content in YAML and JSON → same hash (hash of the parsed JSON, not of the text).
    expect(hashes['yaml-3.1.0']).toBe(hashes['json-3.1.0'])
    expect(hashes['yaml-3.0.3']).not.toBe(hashes['yaml-3.1.0'])
  })
})

describe('task_t010 — criterion 4: invalid text keeps the last good preview', () => {
  it('syntax errors and non-object documents are parse errors with a line', () => {
    const bad = parseText({ seq: 1, text: SYNTAX_ERROR_LINE4, language: 'yaml' })
    expect(bad).toMatchObject({ ok: false, line: 4 })
    if (!bad.ok) expect(bad.message).toMatch(/\S/)
    for (const text of [NON_OBJECT, '', 'just a scalar\n']) {
      const r = parseText({ seq: 2, text, language: 'yaml' })
      expect(r.ok, JSON.stringify(text)).toBe(false)
      if (!r.ok) expect(r.line).toBeGreaterThanOrEqual(1)
    }
  })

  it('error with no spec → empty-invalid; good → ok; later error → stale and the spec is kept', async () => {
    const s1 = await parseNow(SYNTAX_ERROR_LINE4)
    worker().reply({ seq: s1, ok: false, line: 4, message: 'All mapping items must start at the same column' })
    expect(useStore.getState().previewStatus).toEqual({
      kind: 'empty-invalid', line: 4, message: 'All mapping items must start at the same column',
    })
    expect(useStore.getState().spec).toBeNull()

    const good = petstoreJson()
    const s2 = await parseNow()
    worker().reply({ seq: s2, ok: true, hash: 'h-good', json: good })
    expect(useStore.getState()).toMatchObject({ previewStatus: { kind: 'ok' }, specHash: 'h-good' })
    expect(useStore.getState().spec).toEqual(good)
    const kept = useStore.getState().spec

    const s3 = await parseNow(SYNTAX_ERROR_LINE4)
    worker().reply({ seq: s3, ok: false, line: 12, message: 'bad indentation' })
    expect(useStore.getState().previewStatus).toEqual({ kind: 'stale', line: 12, message: 'bad indentation' })
    expect(useStore.getState().spec).toBe(kept)
    expect(useStore.getState().specHash).toBe('h-good')
  })
})

describe('task_t010 — criterion 6: no wasted work while typing in big specs', () => {
  it('a reply older than the newest shown one is discarded', async () => {
    const older = await parseNow()
    const newer = await parseNow()
    expect(newer).toBeGreaterThan(older)
    const newest = petstoreJson('Newest')
    worker().reply({ seq: newer, ok: true, hash: 'h-new', json: newest })
    worker().reply({ seq: older, ok: true, hash: 'h-old', json: petstoreJson('Older') })
    expect(useStore.getState().spec).toEqual(newest)
    expect(useStore.getState().specHash).toBe('h-new')
  })

  it('an unchanged parse hash (comment-only edit) does not replace the spec object', async () => {
    const s1 = await parseNow()
    worker().reply({ seq: s1, ok: true, hash: 'h-same', json: petstoreJson() })
    const first = useStore.getState().spec
    // Error in between, then a fix that parses to the same JSON: status recovers, spec reference untouched.
    const s2 = await parseNow(SYNTAX_ERROR_LINE4)
    worker().reply({ seq: s2, ok: false, line: 4, message: 'oops' })
    const s3 = await parseNow(PETSTORE_31_YAML + '# comment only\n')
    worker().reply({ seq: s3, ok: true, hash: 'h-same', json: petstoreJson() })
    expect(useStore.getState().previewStatus).toEqual({ kind: 'ok' })
    expect(useStore.getState().spec).toBe(first)
  })
})
