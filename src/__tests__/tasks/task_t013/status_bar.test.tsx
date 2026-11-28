import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { invoke } from '@tauri-apps/api/core'
import type { OpenedSpec, SaveResult } from '../../../ipc/types'
import { initialState, useStore } from '../../../state/store'
import { bindEditor, fileActions, type EditorBinding } from '../../../features/file/fileActions'
import { StatusBar } from '../../../components/StatusBar'

// task_t013 — status bar: encoding, EOL, language + override, mixed-EOL save note.
// Contract (architecture §3 StatusBar, §5.3 OpenedSpec/SaveResult, §6.1 store, §6.5 save):
//   src/components/StatusBar.tsx → export function StatusBar(), rendered as a <footer> (role "contentinfo").
//   Visible text shows the encoding ("UTF-8" / "UTF-16 LE" / "UTF-16 BE"), "BOM" when hasBom, and "LF" / "CRLF".
//   Values follow store.doc, which fileActions fills from OpenedSpec (open) and SaveResult (save / Save As).
//   A <select> labelled "Language" shows YAML / JSON; when store.languageOverridden is true the bar shows
//   VISIBLE text containing "override" (a title/tooltip alone is not enough: the criterion says "shows").
//   After a save whose SaveResult.eolNormalised is true, a role="status" region shows a note containing
//   "Mixed line endings" and the majority EOL ("CRLF"/"LF"). No dialog (role="dialog") and no extra IPC.
//   The note is one-time: the next save that didn't normalise clears it.

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setTitle: vi.fn(async () => {}), destroy: vi.fn(async () => {}) }),
}))

function opened(fileName: string, over: Partial<OpenedSpec> = {}): OpenedSpec {
  return {
    path: `C:\\specs\\${fileName}`, fileName, text: 'openapi: 3.1.0\n',
    encoding: 'utf-8', hasBom: false, eol: 'lf', mixedEol: false, openapiVersion: '3.1',
    ...over,
  }
}

function saved(fileName: string, over: Partial<SaveResult> = {}): SaveResult {
  return {
    path: `C:\\specs\\${fileName}`, fileName,
    encoding: 'utf-8', hasBom: false, eol: 'lf', wrote: true, eolNormalised: false,
    ...over,
  }
}

interface Backend { opens?: OpenedSpec[]; saves?: SaveResult[]; saveAs?: SaveResult[] }

function mockBackend(b: Backend) {
  vi.mocked(invoke).mockImplementation(async (cmd: string) => {
    if (cmd === 'open_spec_dialog') return b.opens?.shift() ?? null
    if (cmd === 'save_spec') return b.saves?.shift() ?? null
    if (cmd === 'save_spec_as') return b.saveAs?.shift() ?? null
    if (cmd === 'get_schema') return '{}'
    return undefined
  })
}

function bar() {
  return screen.getByRole('contentinfo')
}

/** Visible text of each status-bar item (excluding the language <select>), joined with " | ". */
function barText() {
  return Array.from(bar().children)
    .filter((el) => el.tagName !== 'SELECT')
    .map((el) => (el.textContent ?? '').trim())
    .join(' | ')
}

async function run(fn: () => Promise<unknown>) {
  await act(async () => {
    await fn()
  })
}

/** Simulates an edit: Monaco would flip `dirty` on content change (§6.2). */
function edit() {
  act(() => useStore.setState({ dirty: true }))
}

describe('task_t013 — status bar encoding / EOL / language / mixed-EOL note', () => {
  beforeEach(() => {
    useStore.setState({ ...initialState })
    vi.mocked(invoke).mockReset()
    bindEditor({ getText: () => 'openapi: 3.1.0\n', load: () => 1, currentVersionId: () => 2, clear: () => {} } as EditorBinding)
    render(<StatusBar />)
  })
  afterEach(() => {
    cleanup()
    bindEditor(null)
  })

  // Criterion 1
  it('shows UTF-8 and LF without BOM for a plain UTF-8 LF file', async () => {
    mockBackend({ opens: [opened('eol-lf.yaml')] })
    await run(() => fileActions.open())
    const text = barText()
    expect(text).toMatch(/UTF-8/)
    expect(text).toMatch(/\bLF\b/)
    expect(text).not.toMatch(/CRLF/)
    expect(text).not.toMatch(/BOM/)
  })

  // Criterion 1 — edge named in the spec: BOM shown when present (UTF-16LE fixture)
  it('shows UTF-16 LE with BOM and CRLF for a UTF-16LE CRLF file', async () => {
    mockBackend({ opens: [opened('utf16le.yaml', { encoding: 'utf-16le', hasBom: true, eol: 'crlf' })] })
    await run(() => fileActions.open())
    const text = barText()
    expect(text).toMatch(/UTF-16\s?LE/i)
    expect(text).toMatch(/BOM/)
    expect(text).toMatch(/CRLF/)
  })

  // Criterion 2
  it('updates encoding and EOL after opening another file and after Save As', async () => {
    mockBackend({
      opens: [opened('eol-lf.yaml'), opened('utf8-bom.yaml', { hasBom: true, eol: 'crlf' })],
      saveAs: [saved('copy.yaml', { encoding: 'utf-16be', hasBom: true, eol: 'lf' })],
    })
    await run(() => fileActions.open())
    expect(barText()).not.toMatch(/BOM/)

    await run(() => fileActions.open())
    expect(barText()).toMatch(/UTF-8/)
    expect(barText()).toMatch(/BOM/)
    expect(barText()).toMatch(/CRLF/)

    await run(() => fileActions.saveAs())
    expect(useStore.getState().doc?.fileName).toBe('copy.yaml')
    expect(barText()).toMatch(/UTF-16\s?BE/i)
    expect(barText()).not.toMatch(/CRLF/)
    expect(barText()).toMatch(/\bLF\b/)
  })

  // Criterion 3
  it('an edited save of a mixed-EOL file shows a note naming CRLF, with no prompt', async () => {
    mockBackend({
      opens: [opened('eol-mixed.yaml', { eol: 'crlf', mixedEol: true })],
      saves: [saved('eol-mixed.yaml', { eol: 'crlf', eolNormalised: true })],
    })
    await run(() => fileActions.open())
    edit()
    let ok = false
    await run(async () => {
      ok = await fileActions.save()
    })
    expect(ok).toBe(true)
    const note = within(bar()).getByRole('status')
    expect(note).toHaveTextContent(/mixed line endings/i)
    expect(note).toHaveTextContent(/CRLF/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(vi.mocked(invoke).mock.calls.map((c) => c[0])).toEqual(['open_spec_dialog', 'save_spec'])
  })

  // Criterion 3 — edge: the note names the majority actually used (LF), and it's one-time
  it('names LF when LF was the majority, and the next save clears the note', async () => {
    mockBackend({
      opens: [opened('mostly-lf.yaml', { eol: 'lf', mixedEol: true })],
      saves: [saved('mostly-lf.yaml', { eol: 'lf', eolNormalised: true }), saved('mostly-lf.yaml')],
    })
    await run(() => fileActions.open())
    edit()
    await run(() => fileActions.save())
    const note = within(bar()).getByRole('status')
    expect(note).toHaveTextContent(/mixed line endings/i)
    expect(note).toHaveTextContent(/\bLF\b/)
    expect(note).not.toHaveTextContent(/CRLF/)

    edit()
    await run(() => fileActions.save())
    expect(within(bar()).getByRole('status')).not.toHaveTextContent(/mixed line endings/i)
  })

  // Criterion 4
  it('shows the language and a visible override indicator only while an override is active', async () => {
    mockBackend({ opens: [opened('petstore.yaml'), opened('other.yaml')] })
    await run(() => fileActions.open())
    const select = within(bar()).getByRole('combobox', { name: /language/i }) as HTMLSelectElement
    expect(select.selectedOptions[0]).toHaveTextContent('YAML')
    expect(within(bar()).queryByText(/overrid/i)).toBeNull()

    const json = within(select).getByRole('option', { name: 'JSON' }) as HTMLOptionElement
    act(() => {
      fireEvent.change(select, { target: { value: json.value } })
    })
    expect(select.selectedOptions[0]).toHaveTextContent('JSON')
    expect(within(bar()).getByText(/overrid/i)).toBeVisible()

    // Opening another file resets the override (Q5), so the indicator goes away.
    await run(() => fileActions.open())
    expect(within(bar()).queryByText(/overrid/i)).toBeNull()
  })
})
