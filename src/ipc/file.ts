import { invoke } from '@tauri-apps/api/core'
import type { OpenedSpec, SaveResult } from './types'

// Every wrapper lets the invoke rejection (an AppError object `{code, message}`) propagate unchanged.

/** Shows the native open dialog in Rust. `null` = user cancelled. */
export function openSpecDialog(): Promise<OpenedSpec | null> {
  return invoke<OpenedSpec | null>('open_spec_dialog')
}

/** Reopens a path Rust has already issued (MRU entry / dialog result). */
export function openRecent(path: string): Promise<OpenedSpec> {
  return invoke<OpenedSpec>('open_recent', { path })
}

/** `clean=true` writes the original bytes unchanged. */
export function saveSpec(text: string, clean: boolean): Promise<SaveResult> {
  return invoke<SaveResult>('save_spec', { text, clean })
}

/** Rust shows the save dialog. `null` = user cancelled. */
export function saveSpecAs(text: string, clean: boolean): Promise<SaveResult | null> {
  return invoke<SaveResult | null>('save_spec_as', { text, clean })
}

export function closeDocument(): Promise<void> {
  return invoke<void>('close_document')
}
