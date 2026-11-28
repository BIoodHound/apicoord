// TS mirrors of the Rust boundary types — architecture.md §5.3 / design/ipc-contract.md.
// Keep field names, optionality and union literals identical to the contract.

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be'
export type Eol = 'lf' | 'crlf'
export type OpenApiVersion = '3.0' | '3.1'

export interface OpenedSpec {
  path: string
  fileName: string
  /** decoded, BOM stripped, EOLs exactly as on disk */
  text: string
  encoding: TextEncoding
  hasBom: boolean
  /** majority EOL (ties → lf; no line breaks → lf); also what an edited save writes */
  eol: Eol
  mixedEol: boolean
  /** sniffed from top-level `openapi:`; null → frontend uses 3.1 */
  openapiVersion: OpenApiVersion | null
}

export interface SaveResult {
  path: string
  fileName: string
  encoding: TextEncoding
  hasBom: boolean
  eol: Eol
  /** false when a clean save found identical bytes and skipped */
  wrote: boolean
  /** true when this save converted a mixed-EOL file → status-bar note */
  eolNormalised: boolean
}

export interface RecentEntry {
  path: string
  fileName: string
  /** unix ms */
  lastOpened: number
}

export type MenuAction = 'open' | 'save' | 'save-as' | 'close' | 'recent' | 'exit'

export interface MenuEvent {
  action: MenuAction
  /** set only for "recent" */
  path?: string
}

export interface AppError {
  code: AppErrorCode
  message: string
}

export type AppErrorCode =
  | 'unsupported_encoding'
  | 'not_issued'
  | 'not_found'
  | 'no_document'
  | 'locked'
  | 'io_error'
  | 'internal'

/** Narrowing helper for the `{code, message}` rejection object Tauri gives us. */
export function isAppError(e: unknown): e is AppError {
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof (e as { code?: unknown }).code === 'string' &&
    typeof (e as { message?: unknown }).message === 'string'
  )
}
