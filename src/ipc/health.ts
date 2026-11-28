import { invoke } from '@tauri-apps/api/core'

/** Proves the Rust side is reachable. */
export function ping(): Promise<string> {
  return invoke<string>('ping')
}
