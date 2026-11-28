import { invoke } from '@tauri-apps/api/core'

/** Exits the app. Call only after the dirty guard passed. */
export function exitApp(): Promise<void> {
  return invoke<void>('exit_app')
}
