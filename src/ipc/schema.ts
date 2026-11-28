import { invoke } from '@tauri-apps/api/core'
import type { OpenApiVersion } from './types'

/** Returns the bundled/cached OpenAPI JSON schema as text. */
export function getSchema(version: OpenApiVersion): Promise<string> {
  return invoke<string>('get_schema', { version })
}
