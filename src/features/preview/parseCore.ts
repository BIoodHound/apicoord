import { isMap, parseDocument } from 'yaml'
import type { ParseReply, ParseRequest } from './protocol'

// Pure parse logic run by parse.worker.ts (architecture.md §6.2). `yaml` handles both languages:
// JSON is YAML 1.2, so one parser gives line numbers for both.

/** 1-based line of a character offset. */
function lineAt(text: string, offset: number): number {
  let line = 1
  const end = Math.min(Math.max(offset, 0), text.length)
  for (let i = 0; i < end; i++) if (text.charCodeAt(i) === 10) line++
  return line
}

/** First line of a `yaml` error message (prettyErrors appends a code excerpt). */
function firstLine(message: string): string {
  const i = message.indexOf('\n')
  return (i === -1 ? message : message.slice(0, i)).trim()
}

/**
 * Fast non-cryptographic 64-bit-ish hash: two FNV-1a 32-bit passes with different offset bases.
 * Only used to skip re-rendering swagger when the parsed JSON didn't change (rule 4).
 */
export function hashString(s: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193 ^ 0x9e3779b9
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ c, 0x01000193) ^ (h2 >>> 15)
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

export function parseText(req: ParseRequest): ParseReply {
  const { seq, text } = req
  try {
    const doc = parseDocument(text, { prettyErrors: true })
    if (doc.errors.length > 0) {
      const err = doc.errors[0]
      const line = err.linePos?.[0]?.line ?? lineAt(text, err.pos[0])
      return { seq, ok: false, line: Math.max(1, line), message: firstLine(err.message) || 'Syntax error' }
    }
    const root = doc.contents
    if (!isMap(root)) {
      const line = root?.range ? lineAt(text, root.range[0]) : 1
      const what = root == null ? 'The document is empty' : 'The document root is not an object'
      return { seq, ok: false, line, message: `${what}; an OpenAPI document must be a mapping.` }
    }
    const json = doc.toJS({ maxAliasCount: 100 }) as Record<string, unknown>
    return { seq, ok: true, hash: hashString(JSON.stringify(json)), json }
  } catch (e) {
    // e.g. alias expansion limit exceeded
    return { seq, ok: false, line: 1, message: e instanceof Error ? firstLine(e.message) : 'Could not parse the document' }
  }
}
