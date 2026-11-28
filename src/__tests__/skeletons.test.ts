import { describe, expect, it, vi, beforeEach } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { markCommit, markKeystroke } from '../perf/marks'
import { useStore } from '../state/store'
import { getSchema } from '../ipc/schema'
import { saveSpec } from '../ipc/file'
import { fileActions } from '../features/file/fileActions'

describe('T0 skeletons', () => {
  beforeEach(() => {
    performance.clearMarks()
    vi.mocked(invoke).mockReset()
  })

  it('perf helpers emit one mark each with the contract names', () => {
    markKeystroke()
    markCommit(7)
    expect(performance.getEntriesByName('apicoord:ks')).toHaveLength(1)
    const commits = performance.getEntriesByName('apicoord:commit') as PerformanceMark[]
    expect(commits).toHaveLength(1)
    expect(commits[0].detail).toEqual({ seq: 7 })
  })

  it('store starts empty', () => {
    const s = useStore.getState()
    expect(s.doc).toBeNull()
    expect(s.previewStatus).toEqual({ kind: 'none' })
    expect(s.dirty).toBe(false)
    expect(s.recent).toEqual([])
  })

  it('wrappers pass args and rethrow the AppError object unchanged', async () => {
    vi.mocked(invoke).mockResolvedValueOnce('{}')
    await expect(getSchema('3.0')).resolves.toBe('{}')
    expect(invoke).toHaveBeenCalledWith('get_schema', { version: '3.0' })

    const err = { code: 'locked', message: 'File is locked.' }
    vi.mocked(invoke).mockRejectedValueOnce(err)
    await expect(saveSpec('x', false)).rejects.toBe(err)
  })

  it('confirmDiscardIfDirty is true with a clean buffer', async () => {
    await expect(fileActions.confirmDiscardIfDirty()).resolves.toBe(true)
  })
})
