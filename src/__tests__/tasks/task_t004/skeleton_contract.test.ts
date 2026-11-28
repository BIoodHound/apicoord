import { describe, expect, it, vi, beforeEach } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { markCommit, markKeystroke } from '../../../perf/marks'
import { openRecent } from '../../../ipc/file'
import { isAppError } from '../../../ipc/types'
import type { MenuAction, OpenedSpec, AppErrorCode } from '../../../ipc/types'
import { useStore } from '../../../state/store'

describe('task_t004 skeleton contract', () => {
  beforeEach(() => {
    performance.clearMarks()
    vi.mocked(invoke).mockReset()
  })

  it('markKeystroke emits apicoord:ks and markCommit emits apicoord:commit with seq detail', () => {
    markKeystroke()
    markCommit(3)
    expect(performance.getEntriesByName('apicoord:ks')).toHaveLength(1)
    const c = performance.getEntriesByName('apicoord:commit')[0] as PerformanceMark
    expect(c.detail).toEqual({ seq: 3 })
  })

  it('openRecent invokes open_recent with {path}', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({})
    await openRecent('C:\a.yaml')
    expect(invoke).toHaveBeenCalledWith('open_recent', { path: 'C:\a.yaml' })
  })

  it('isAppError accepts {code,message} only', () => {
    expect(isAppError({ code: 'locked', message: 'x' })).toBe(true)
    expect(isAppError('locked')).toBe(false)
    expect(isAppError(null)).toBe(false)
  })

  it('types compile with contract shapes (no majorityEol)', () => {
    const a: MenuAction = 'save-as'
    const c: AppErrorCode = 'not_issued'
    const o: OpenedSpec = { path: 'p', fileName: 'f', text: '', encoding: 'utf-16le', hasBom: true, eol: 'crlf', mixedEol: false, openapiVersion: null }
    expect([a, c, o.eol]).toEqual(['save-as', 'not_issued', 'crlf'])
  })

  it('store initial state matches §6.1', () => {
    const s = useStore.getState()
    expect(s.doc).toBeNull()
    expect(s.language).toBe('yaml')
    expect(s.languageOverridden).toBe(false)
    expect(s.spec).toBeNull()
    expect(s.specHash).toBeNull()
    expect(s.markerCount).toBe(0)
    expect(s.notice).toBeNull()
  })
})
