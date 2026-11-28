import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { invoke } from '@tauri-apps/api/core'
import { initialState, useStore } from '../../../state/store'
import { App } from '../../../App'
import { attachMonaco, detachMonaco } from '../../../features/editor/editorController'
import { calls, listenerCount, mockBackend, resetHarness } from './tauriHarness'

// task_t012 — shortcuts. Spike (a) = FAIL (src/spikes/RESULTS.md), so architecture §7's FAIL branch applies:
//   * Monaco owns Ctrl+O / Ctrl+S / Ctrl+Shift+S / Ctrl+W through editor.addCommand(KeyMod.CtrlCmd|KeyCode.X, …)
//     (editor.addAction({ keybindings, run }) is accepted too), registered when attachMonaco(monaco, editor) runs.
//   * A window keydown listener handles the same keys ONLY when !editor.hasTextFocus().
//   * Every path calls fileActions.*; one key press → exactly one backend command.

vi.mock('@tauri-apps/api/event', async () => (await import('./tauriHarness')).eventModule)
vi.mock('@tauri-apps/api/window', async () => (await import('./tauriHarness')).windowModule)
vi.mock('../../../features/editor/EditorPane', () => ({
  EditorPane: () => <section aria-label="Editor">editor</section>,
}))

// Real Monaco enum values (monaco-editor 0.54: KeyMod.CtrlCmd=2048, Shift=1024; KeyCode.KeyO=35, KeyS=49, KeyW=53).
const KeyMod = { CtrlCmd: 2048, Shift: 1024, Alt: 512, WinCtrl: 256 }
const KeyCode = { KeyO: 35, KeyS: 49, KeyW: 53 }

function makeFakeMonaco(focused: { value: boolean }) {
  const commands = new Map<number, () => void>()
  const disposable = { dispose: () => {} }
  const editor = {
    addCommand: vi.fn((kb: number, handler: () => void) => {
      commands.set(kb, handler)
      return `cmd-${kb}`
    }),
    addAction: vi.fn((a: { keybindings?: number[]; run: () => void }) => {
      for (const kb of a.keybindings ?? []) commands.set(kb, a.run)
      return disposable
    }),
    hasTextFocus: vi.fn(() => focused.value),
    onDidChangeModelContent: vi.fn(() => disposable),
    onDidChangeCursorPosition: vi.fn(() => disposable),
    setModel: vi.fn(),
    setPosition: vi.fn(),
    revealLine: vi.fn(),
    getModel: vi.fn(() => null),
  }
  const monaco = {
    KeyMod,
    KeyCode,
    Uri: { parse: (s: string) => ({ toString: () => s }) },
    editor: {
      EndOfLineSequence: { LF: 0, CRLF: 1 },
      createModel: vi.fn(),
      setModelLanguage: vi.fn(),
      getModelMarkers: vi.fn(() => []),
      onDidChangeMarkers: vi.fn(() => disposable),
    },
  }
  /** Simulates Monaco dispatching a keybinding to the registered command (what happens while it has focus). */
  const press = (kb: number) => {
    const h = commands.get(kb)
    if (!h) throw new Error(`no Monaco command registered for keybinding ${kb}`)
    h()
  }
  return { editor, monaco, commands, press }
}

const DOC = {
  path: 'C:\\specs\\petstore.yaml', fileName: 'petstore.yaml', encoding: 'utf-8' as const,
  hasBom: false, eol: 'lf' as const, mixedEol: false, openapiVersion: '3.1' as const,
}

async function setup(focused: { value: boolean }) {
  mockBackend({ opens: [], recent: [] })
  render(<App />)
  await waitFor(() => expect(listenerCount('menu://action')).toBe(1))
  const fake = makeFakeMonaco(focused)
  act(() => {
    attachMonaco(fake.monaco as never, fake.editor as never)
    useStore.setState({ doc: { ...DOC } })
  })
  return fake
}

describe('task_t012 — shortcuts (Monaco owner, single owner per key)', () => {
  beforeEach(() => {
    resetHarness()
    useStore.setState({ ...initialState })
    vi.mocked(invoke).mockReset()
  })
  afterEach(() => {
    detachMonaco()
    cleanup()
  })

  // Criterion 2
  it('with Monaco focused, Ctrl+S / Ctrl+Shift+S / Ctrl+O / Ctrl+W each fire their command exactly once', async () => {
    const focused = { value: true }
    const fake = await setup(focused)

    await act(async () => {
      fake.press(KeyMod.CtrlCmd | KeyCode.KeyS)
      // Monaco handled the key, but the DOM keydown still bubbles to window: it must NOT fire a second save.
      fireEvent.keyDown(document.body, { key: 's', code: 'KeyS', ctrlKey: true })
    })
    await waitFor(() => expect(calls('save_spec')).toHaveLength(1))

    await act(async () => fake.press(KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyS))
    await waitFor(() => expect(calls('save_spec_as')).toHaveLength(1))

    await act(async () => fake.press(KeyMod.CtrlCmd | KeyCode.KeyO))
    await waitFor(() => expect(calls('open_spec_dialog')).toHaveLength(1))

    await act(async () => fake.press(KeyMod.CtrlCmd | KeyCode.KeyW))
    await waitFor(() => expect(calls('close_document')).toHaveLength(1))

    expect(calls('save_spec')).toHaveLength(1)
  })

  // Criterion 2 — edge case: focus outside Monaco is covered by the window listener, still one call per press
  it('with focus outside Monaco, one Ctrl+S keydown causes exactly one save_spec and is preventDefault-ed', async () => {
    const focused = { value: false }
    await setup(focused)

    let notCancelled = true
    await act(async () => {
      notCancelled = fireEvent.keyDown(document.body, { key: 's', code: 'KeyS', ctrlKey: true })
    })
    await waitFor(() => expect(calls('save_spec')).toHaveLength(1))
    expect(notCancelled).toBe(false)

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true })
    })
    await waitFor(() => expect(calls('save_spec_as')).toHaveLength(1))
    expect(calls('save_spec')).toHaveLength(1)
  })
})
