import { invoke } from '@tauri-apps/api/core'
import type { RecentEntry } from './types'

/** Most recent first, ≤5. */
export function listRecent(): Promise<RecentEntry[]> {
  return invoke<RecentEntry[]>('list_recent')
}
