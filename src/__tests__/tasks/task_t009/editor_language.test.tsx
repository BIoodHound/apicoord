import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { invoke } from '@tauri-apps/api/core'
import type { OpenedSpec, SaveResult } from '../../../ipc/types'
import { initialState, useStore } from '../../../state/store'
import { bindEditor, fileActions, type EditorBinding } from '../../../features/file/fileActions'
// Contract for T009 (new modules the implementation must provide):
//   src/features/editor/language.ts   → export function detectLanguage(fileName: string, text: string): 'yaml' | 'json'
//   src/components/StatusBar.tsx      → export function StatusBar(): a <select> labelled "Language" with options YAML / JSON
import { detectLanguage } from '../../../features/editor/language'
import { StatusBar } from '../../../components/StatusBar'

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setTitle: vi.fn(async () => {}), destroy: vi.fn(async () => {}) }),
}))

function opened(fileName: string, text = 'openapi: 3.1.0\n'): OpenedSpec {
  return {
    path: `C:\\specs\\${fileName}`, fileName, text,
    encoding: 'utf-8', hasBom: false, eol: 'lf', mixedEol: false, openapiVersion: '3.1',
  }
}

function saved(fileName: string): SaveResult {
  return {
    path: `C:\\specs\\${fileName}`, fileName,
    encoding: 'utf-8', hasBom: false, eol: 'lf', wrote: true, eolNormalised: false,
  }
}

/** Routes invoke by command name; `open_spec_dialog` returns the next queued spec. */
function mockBackend(opens: OpenedSpec[], saveAs?: SaveResult) {
  vi.mocked(invoke).mockImplementation(async (cmd: string) => {
    if (cmd === 'open_spec_dialog') return opens.shift() ?? null
    if (cmd === 'save_spec_as') return saveAs ?? null
    if (cmd === 'save_spec') return saveAs ?? null
    if (cmd === 'get_schema') return '{}'
    return undefined
  })
}

function chooseLanguage(label: 'YAML' | 'JSON') {
  render(<StatusBar />)
  const select = screen.getByRole('combobox', { name: /language/i }) as HTMLSelectElement
  const option = screen.getByRole('option', { name: label }) as HTMLOptionElement
  fireEvent.change(select, { target: { value: option.value } })
}

describe('task_t009 — language auto-detect and session-only override', () => {
  beforeEach(() => {
    useStore.setState({ ...initialState })
    vi.mocked(invoke).mockReset()
    // Stand-in for Monaco through the existing fileActions hook (fileActions skips saves with no editor bound).
    bindEditor({ getText: () => 'openapi: 3.1.0\n', load: () => 1, currentVersionId: () => 1, clear: () => {} } as EditorBinding)
  })

  // Criterion 1
  it('opening .yaml/.yml selects YAML and .json selects JSON', async () => {
    mockBackend([opened('a.json', '{"openapi":"3.1.0"}'), opened('b.yml'), opened('c.json', '{}'), opened('d.yaml')])
    await fileActions.open()
    expect(useStore.getState().language).toBe('json')
    await fileActions.open()
    expect(useStore.getState().language).toBe('yaml')
    await fileActions.open()
    expect(useStore.getState().language).toBe('json')
    await fileActions.open()
    expect(useStore.getState().language).toBe('yaml')
  })

  // Criterion 1 — edge cases named in the spec's detection table
  it('detectLanguage: extension wins; otherwise first non-blank char { → JSON, else YAML', () => {
    expect(detectLanguage('spec.YAML', '{"a":1}')).toBe('yaml')
    expect(detectLanguage('spec.yml', '')).toBe('yaml')
    expect(detectLanguage('spec.Json', 'openapi: 3.1.0')).toBe('json')
    expect(detectLanguage('spec', '  \n\t{"openapi":"3.1.0"}')).toBe('json')
    expect(detectLanguage('spec', 'openapi: 3.1.0\n')).toBe('yaml')
    expect(detectLanguage('spec.txt', '\n\n{')).toBe('json')
  })

  // Criterion 2
  it('status-bar language selector changes the language and marks it overridden', async () => {
    mockBackend([opened('petstore.yaml')])
    await fileActions.open()
    chooseLanguage('JSON')
    expect(useStore.getState().language).toBe('json')
    expect(useStore.getState().languageOverridden).toBe(true)
    const select = screen.getByRole('combobox', { name: /language/i }) as HTMLSelectElement
    expect(select.selectedOptions[0]).toHaveTextContent('JSON')
  })

  // Criterion 3
  it('override persists across Save As', async () => {
    mockBackend([opened('petstore.yaml')], saved('copy.yaml'))
    await fileActions.open()
    chooseLanguage('JSON')
    await fileActions.saveAs()
    const s = useStore.getState()
    expect(s.doc?.fileName).toBe('copy.yaml')
    expect(s.language).toBe('json')
    expect(s.languageOverridden).toBe(true)
  })

  // Criterion 4
  it('override resets when another file is opened', async () => {
    mockBackend([opened('first.yaml'), opened('second.yaml')])
    await fileActions.open()
    chooseLanguage('JSON')
    expect(useStore.getState().language).toBe('json')
    await fileActions.open()
    const s = useStore.getState()
    expect(s.doc?.fileName).toBe('second.yaml')
    expect(s.language).toBe('yaml')
    expect(s.languageOverridden).toBe(false)
  })

  // Criterion 4 — the reset uses the new file's detection, not a fixed default
  it('override to YAML resets to JSON when a .json file is opened next', async () => {
    mockBackend([opened('first.json', '{}'), opened('second.json', '{}')])
    await fileActions.open()
    chooseLanguage('YAML')
    expect(useStore.getState().language).toBe('yaml')
    await fileActions.open()
    expect(useStore.getState().language).toBe('json')
    expect(useStore.getState().languageOverridden).toBe(false)
  })
})
