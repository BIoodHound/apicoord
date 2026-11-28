import { vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import type { OpenedSpec, RecentEntry, SaveResult } from '../../../ipc/types'

// Shared fakes for task_t012. Test files wire them in with:
//   vi.mock('@tauri-apps/api/event', async () => (await import('./tauriHarness')).eventModule)
//   vi.mock('@tauri-apps/api/window', async () => (await import('./tauriHarness')).windowModule)

type Handler = (ev: { event: string; id: number; payload: unknown }) => void
const listeners = new Map<string, Set<Handler>>()

export const eventModule = {
  listen: vi.fn(async (name: string, handler: Handler) => {
    if (!listeners.has(name)) listeners.set(name, new Set())
    listeners.get(name)!.add(handler)
    return () => listeners.get(name)?.delete(handler)
  }),
}

/** Simulates Rust emitting an event to the webview. */
export function emit(name: string, payload: unknown): void {
  for (const h of [...(listeners.get(name) ?? [])]) h({ event: name, id: 1, payload })
}

export function listenerCount(name: string): number {
  return listeners.get(name)?.size ?? 0
}

type CloseHandler = (e: { preventDefault: () => void; isPreventDefault?: () => boolean }) => unknown
const closeHandlers = new Set<CloseHandler>()

export const fakeWindow = {
  setTitle: vi.fn(async (_t: string) => {}),
  destroy: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
  onCloseRequested: vi.fn(async (h: CloseHandler) => {
    closeHandlers.add(h)
    return () => closeHandlers.delete(h)
  }),
}

export const windowModule = { getCurrentWindow: () => fakeWindow }

/** Simulates the user clicking X / Alt+F4. Returns the preventDefault spy. */
export async function requestWindowClose() {
  const preventDefault = vi.fn()
  for (const h of [...closeHandlers]) await h({ preventDefault, isPreventDefault: () => preventDefault.mock.calls.length > 0 })
  return preventDefault
}

export function lastTitle(): string | undefined {
  const calls = fakeWindow.setTitle.mock.calls
  return calls.length ? calls[calls.length - 1][0] : undefined
}

export function resetHarness(): void {
  listeners.clear()
  closeHandlers.clear()
  fakeWindow.setTitle.mockClear()
  fakeWindow.destroy.mockClear()
  fakeWindow.close.mockClear()
  fakeWindow.onCloseRequested.mockClear()
  eventModule.listen.mockClear()
}

export function opened(fileName: string, text = 'openapi: 3.1.0\ninfo: {title: t, version: "1"}\npaths: {}\n'): OpenedSpec {
  return {
    path: `C:\\specs\\${fileName}`, fileName, text,
    encoding: 'utf-8', hasBom: false, eol: 'lf', mixedEol: false, openapiVersion: '3.1',
  }
}

export function saved(fileName: string): SaveResult {
  return {
    path: `C:\\specs\\${fileName}`, fileName,
    encoding: 'utf-8', hasBom: false, eol: 'lf', wrote: true, eolNormalised: false,
  }
}

export function recentEntry(fileName: string, lastOpened = 1732460000000): RecentEntry {
  return { path: `C:\\specs\\${fileName}`, fileName, lastOpened }
}

export interface Backend {
  opens: OpenedSpec[]
  recent: RecentEntry[]
  saveAs?: SaveResult | null
}

/** Routes invoke by command name. */
export function mockBackend(b: Backend): void {
  vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
    switch (cmd) {
      case 'open_spec_dialog':
        return b.opens.shift() ?? null
      case 'open_recent': {
        const p = (args as { path: string }).path
        return opened(p.split('\\').pop() ?? p)
      }
      case 'save_spec':
        return saved('petstore.yaml')
      case 'save_spec_as':
        return b.saveAs === undefined ? saved('copy.yaml') : b.saveAs
      case 'list_recent':
        return b.recent
      case 'get_schema':
        return '{}'
      default:
        return undefined
    }
  })
}

export function calls(cmd: string): unknown[][] {
  return vi.mocked(invoke).mock.calls.filter((c) => c[0] === cmd)
}
