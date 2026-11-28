import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react'
import { invoke } from '@tauri-apps/api/core'
import { initialState, useStore } from '../../../state/store'
import { App } from '../../../App'
import {
  calls, emit, fakeWindow, lastTitle, listenerCount, mockBackend, opened, recentEntry,
  requestWindowClose, resetHarness,
} from './tauriHarness'

// task_t012 — the App wires menu://action, recent://changed, onCloseRequested and the title.
// Contract exercised (architecture §4 bootstrap, §5.2 events, §6.5 title/guard):
//   <App/> on mount: listen('menu://action'), listen('recent://changed'),
//   getCurrentWindow().onCloseRequested(...), invoke('list_recent') → store.recent.
//   menu://action {action} → fileActions.* → the matching §5.1 command.
//   Title via getCurrentWindow().setTitle: "<fileName> — APICoord", "• " prefix when dirty, "APICoord" with no doc.
//   Dirty guard: an in-webview role="dialog" with buttons Save / Don't Save / Cancel.

vi.mock('@tauri-apps/api/event', async () => (await import('./tauriHarness')).eventModule)
vi.mock('@tauri-apps/api/window', async () => (await import('./tauriHarness')).windowModule)
// Monaco can't run in jsdom; the lazy editor chunk is replaced by a stub (same as src/__tests__/App.test.tsx).
vi.mock('../../../features/editor/EditorPane', () => ({
  EditorPane: () => <section aria-label="Editor">editor</section>,
}))

async function mountApp() {
  render(<App />)
  await waitFor(() => {
    expect(listenerCount('menu://action')).toBe(1)
    expect(listenerCount('recent://changed')).toBe(1)
  })
}

async function menu(action: string, path?: string) {
  await act(async () => {
    emit('menu://action', path === undefined ? { action } : { action, path })
  })
}

async function openViaMenu(fileName = 'petstore.yaml') {
  await menu('open')
  await waitFor(() => expect(useStore.getState().doc?.fileName).toBe(fileName))
}

describe('task_t012 — menu events, recent list, title, close', () => {
  beforeEach(() => {
    resetHarness()
    useStore.setState({ ...initialState })
    vi.mocked(invoke).mockReset()
  })
  afterEach(() => cleanup())

  // Criterion 1
  it('each menu action triggers the matching backend command', async () => {
    mockBackend({ opens: [opened('petstore.yaml')], recent: [recentEntry('old.yaml')] })
    await mountApp()

    await openViaMenu()
    expect(calls('open_spec_dialog')).toHaveLength(1)

    await menu('save')
    await waitFor(() => expect(calls('save_spec')).toHaveLength(1))

    await menu('save-as')
    await waitFor(() => expect(calls('save_spec_as')).toHaveLength(1))
    await waitFor(() => expect(useStore.getState().doc?.fileName).toBe('copy.yaml'))

    await menu('recent', 'C:\\specs\\old.yaml')
    await waitFor(() => expect(calls('open_recent')).toEqual([['open_recent', { path: 'C:\\specs\\old.yaml' }]]))

    await menu('close')
    await waitFor(() => expect(calls('close_document')).toHaveLength(1))

    await menu('exit')
    await waitFor(() => expect(calls('exit_app')).toHaveLength(1))
  })

  // Criterion 1 — the guard named in the spec: a dirty buffer prompts, Cancel aborts
  it('menu Close with a dirty buffer shows Save / Don\'t Save / Cancel; Cancel keeps the document', async () => {
    mockBackend({ opens: [opened('petstore.yaml')], recent: [] })
    await mountApp()
    await openViaMenu()
    act(() => useStore.setState({ dirty: true }))

    await menu('close')
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/petstore\.yaml/)
    expect(screen.getByRole('button', { name: /^save$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /don.?t save/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(calls('close_document')).toHaveLength(0)
    expect(calls('save_spec')).toHaveLength(0)
    expect(useStore.getState().doc?.fileName).toBe('petstore.yaml')
    expect(useStore.getState().dirty).toBe(true)
  })

  // Criterion 1 — window close (X / Alt+F4): clean destroys, dirty + Don't Save destroys without saving
  it('window close is guarded: dirty → prompt → Don\'t Save destroys the window without saving', async () => {
    mockBackend({ opens: [opened('petstore.yaml')], recent: [] })
    await mountApp()
    await waitFor(() => expect(fakeWindow.onCloseRequested).toHaveBeenCalled())
    await openViaMenu()
    act(() => useStore.setState({ dirty: true }))

    let preventDefault!: ReturnType<typeof vi.fn>
    await act(async () => {
      void requestWindowClose().then((p) => (preventDefault = p))
    })
    await screen.findByRole('dialog')
    expect(fakeWindow.destroy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /don.?t save/i }))

    await waitFor(() => expect(fakeWindow.destroy).toHaveBeenCalledTimes(1))
    expect(preventDefault).toHaveBeenCalled()
    expect(calls('save_spec')).toHaveLength(0)
  })

  // Criterion 3
  it('recent list loads from list_recent on start and follows recent://changed', async () => {
    mockBackend({ opens: [], recent: [recentEntry('a.yaml'), recentEntry('b.yaml')] })
    await mountApp()
    await waitFor(() => expect(useStore.getState().recent.map((r) => r.fileName)).toEqual(['a.yaml', 'b.yaml']))

    const next = ['c.yaml', 'a.yaml', 'b.yaml', 'd.yaml', 'e.yaml'].map((n) => recentEntry(n))
    await act(async () => emit('recent://changed', next))
    expect(useStore.getState().recent).toEqual(next)
  })

  // Criterion 3 — spec edge case: a missing Recent file is removed (Rust emits) and a notice shown
  it('missing recent file: notice "<name> no longer exists" and the list follows the event', async () => {
    mockBackend({ opens: [], recent: [recentEntry('gone.yaml'), recentEntry('kept.yaml')] })
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === 'list_recent') return [recentEntry('gone.yaml'), recentEntry('kept.yaml')]
      if (cmd === 'open_recent') {
        emit('recent://changed', [recentEntry('kept.yaml')])
        throw { code: 'not_found', message: 'File not found.' }
      }
      return undefined
    })
    await mountApp()
    await menu('recent', 'C:\\specs\\gone.yaml')
    await waitFor(() => expect(screen.getByText(/gone\.yaml no longer exists/)).toBeInTheDocument())
    expect(useStore.getState().recent.map((r) => r.fileName)).toEqual(['kept.yaml'])
    expect(useStore.getState().doc).toBeNull()
  })

  // Criterion 4
  it('title shows "<name> — APICoord", gains "• " when dirty and drops it after save', async () => {
    mockBackend({ opens: [opened('petstore.yaml')], recent: [] })
    await mountApp()
    await waitFor(() => expect(lastTitle()).toBe('APICoord'))

    await openViaMenu()
    await waitFor(() => expect(lastTitle()).toBe('petstore.yaml — APICoord'))

    act(() => useStore.setState({ dirty: true }))
    await waitFor(() => expect(lastTitle()).toBe('• petstore.yaml — APICoord'))

    await menu('save')
    await waitFor(() => expect(lastTitle()).toBe('petstore.yaml — APICoord'))

    await menu('save-as')
    await waitFor(() => expect(lastTitle()).toBe('copy.yaml — APICoord'))
  })

  // Criterion 5
  it('menu Close resets the document, editor state and preview, and the title', async () => {
    mockBackend({ opens: [opened('petstore.yaml')], recent: [] })
    await mountApp()
    await openViaMenu()
    act(() =>
      useStore.setState({ previewStatus: { kind: 'ok' }, spec: { openapi: '3.1.0' }, specHash: 'abc', markerCount: 2 }),
    )

    await menu('close')
    await waitFor(() => expect(calls('close_document')).toHaveLength(1))
    const s = useStore.getState()
    expect(s.doc).toBeNull()
    expect(s.dirty).toBe(false)
    expect(s.spec).toBeNull()
    expect(s.specHash).toBeNull()
    expect(s.previewStatus).toEqual({ kind: 'none' })
    expect(s.markerCount).toBe(0)
    await waitFor(() => expect(lastTitle()).toBe('APICoord'))
  })

  // Criterion 6
  it('only open_recent ever sends a path to the backend', async () => {
    mockBackend({ opens: [opened('petstore.yaml')], recent: [recentEntry('old.yaml')] })
    await mountApp()
    await openViaMenu()
    act(() => useStore.setState({ dirty: true }))
    await menu('save')
    await waitFor(() => expect(calls('save_spec')).toHaveLength(1))
    await menu('save-as')
    await waitFor(() => expect(calls('save_spec_as')).toHaveLength(1))
    await menu('recent', 'C:\\specs\\old.yaml')
    await waitFor(() => expect(calls('open_recent')).toHaveLength(1))
    await menu('close')
    await waitFor(() => expect(calls('close_document')).toHaveLength(1))

    const offenders = vi.mocked(invoke).mock.calls.filter(([cmd, args]) => {
      if (cmd === 'open_recent') return false
      const json = JSON.stringify(args ?? {})
      return /"path"\s*:/.test(json) || /C:\\\\specs/.test(json)
    })
    expect(offenders).toEqual([])
    expect(calls('open_recent')).toEqual([['open_recent', { path: 'C:\\specs\\old.yaml' }]])
  })
})
