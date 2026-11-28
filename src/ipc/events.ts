import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import type { MenuEvent, RecentEntry } from './types'

/** Native menu activations (§5.2). Returns the unlisten function — call it in effect cleanup. */
export function onMenuAction(cb: (e: MenuEvent) => void): Promise<UnlistenFn> {
  return listen<MenuEvent>('menu://action', (ev) => cb(ev.payload))
}

/** Fires after any MRU mutation with the full new list. */
export function onRecentChanged(cb: (entries: RecentEntry[]) => void): Promise<UnlistenFn> {
  return listen<RecentEntry[]>('recent://changed', (ev) => cb(ev.payload))
}
