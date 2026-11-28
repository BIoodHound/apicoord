import { create } from 'zustand'
import type { Eol, OpenApiVersion, RecentEntry, TextEncoding } from '../ipc/types'

// The only UI state (architecture.md §6.1). Buffer text lives in Monaco, never here.

export type Language = 'yaml' | 'json'

export type PreviewStatus =
  | { kind: 'none' }
  | { kind: 'ok' }
  | { kind: 'stale'; line: number; message: string }
  | { kind: 'empty-invalid'; line: number; message: string }

export interface DocMeta {
  path: string
  fileName: string
  encoding: TextEncoding
  hasBom: boolean
  eol: Eol
  mixedEol: boolean
  openapiVersion: OpenApiVersion | null
}

export interface DocumentSlice {
  doc: DocMeta | null
  language: Language
  /** session-only (Q5) */
  languageOverridden: boolean
  savedVersionId: number
  dirty: boolean
}

export interface PreviewSlice {
  previewStatus: PreviewStatus
  spec: object | null
  specHash: string | null
  lastSeq: number
}

export interface ValidationSlice {
  markerCount: number
}

export interface UiSlice {
  recent: RecentEntry[]
  notice: string | null
  cursor: { line: number; col: number }
}

export type StoreState = DocumentSlice & PreviewSlice & ValidationSlice & UiSlice

export const initialState: StoreState = {
  doc: null,
  language: 'yaml',
  languageOverridden: false,
  savedVersionId: 0,
  dirty: false,
  previewStatus: { kind: 'none' },
  spec: null,
  specHash: null,
  lastSeq: 0,
  markerCount: 0,
  recent: [],
  notice: null,
  cursor: { line: 1, col: 1 },
}

export const useStore = create<StoreState>()(() => ({ ...initialState }))
