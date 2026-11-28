import type { Language } from '../../state/store'

/**
 * Language mode for a freshly opened document (spec m1-editor):
 * `.yaml`/`.yml` → YAML, `.json` → JSON (case-insensitive). Any other extension:
 * first non-blank character `{` → JSON, else YAML.
 */
export function detectLanguage(fileName: string, text: string): Language {
  const dot = fileName.lastIndexOf('.')
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : ''
  if (ext === 'yaml' || ext === 'yml') return 'yaml'
  if (ext === 'json') return 'json'
  const first = /\S/.exec(text)
  return first && first[0] === '{' ? 'json' : 'yaml'
}

export const LANGUAGE_LABELS: Record<Language, string> = { yaml: 'YAML', json: 'JSON' }
