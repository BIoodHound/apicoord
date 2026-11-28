// task_t005 — spikes (a) accelerator vs Monaco focus, (b) monaco-yaml + 3.1 $dynamicRef, (c) strict CSP.
// The deliverable is a document: src/spikes/RESULTS.md. These tests check its required structure
// (the contract below), its internal consistency with architecture §7, and that the spike did not
// loosen the CSP ad hoc (§9.3: "nobody loosens the CSP ad hoc").
//
// RESULTS.md format contract:
//   ## Spike (a) ...            ## Spike (b) ...            ## Spike (c) ...
//   each section contains  `Result: PASS` or `Result: FAIL`  and  `Evidence: <text>`
//   (markdown bold around the label is allowed, e.g. **Result:** PASS)
//   ## Shortcut ownership — a markdown table with rows  | Open | Ctrl+O | menu |  (owner = `menu` or `monaco`)
//   Spike (b) section mentions `$dynamicRef`, `schema-invalid.yaml`, and has a `Known limitations:` line.
//   Spike (c) section contains `CSP: confirmed` or `CSP: change required`; if change required, it lists
//   at least one bullet naming a CSP directive (e.g. `- script-src: ...`).
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(__dirname, '../../../..')
const RESULTS = resolve(ROOT, 'src/spikes/RESULTS.md')

function results(): string {
  expect(existsSync(RESULTS), `missing ${RESULTS}`).toBe(true)
  return readFileSync(RESULTS, 'utf8').replace(/\r\n/g, '\n')
}

function section(md: string, heading: RegExp): string {
  const lines = md.split('\n')
  const start = lines.findIndex((l) => /^##\s/.test(l) && heading.test(l))
  expect(start, `section ${heading} not found`).toBeGreaterThanOrEqual(0)
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l))
  if (end < 0) end = lines.length
  return lines.slice(start + 1, end).join('\n')
}

const verdict = (s: string) => s.match(/Result:\**\s*\**(PASS|FAIL)\b/i)?.[1]?.toUpperCase()

function owners(md: string): Record<string, string> {
  const sec = section(md, /shortcut ownership/i)
  const out: Record<string, string> = {}
  for (const row of sec.split('\n').filter((l) => l.trim().startsWith('|'))) {
    const cells = row.split('|').slice(1, -1).map((c) => c.trim().replace(/[`*]/g, ''))
    const action = cells[0]
    if (['Open', 'Save', 'Save As', 'Close'].includes(action)) {
      expect(out[action], `duplicate row for ${action}`).toBeUndefined()
      out[action] = cells[cells.length - 1].toLowerCase()
    }
  }
  return out
}

describe('task_t005 spike results', () => {
  it('each spike (a), (b), (c) records PASS or FAIL with non-trivial evidence', () => {
    const md = results()
    for (const id of ['a', 'b', 'c']) {
      const s = section(md, new RegExp(`spike\\s*\\(${id}\\)`, 'i'))
      expect(verdict(s), `spike (${id}) verdict`).toMatch(/^(PASS|FAIL)$/)
      const ev = s.match(/Evidence:\**\s*([\s\S]*)/i)?.[1]?.trim() ?? ''
      expect(ev.length, `spike (${id}) evidence`).toBeGreaterThanOrEqual(40)
    }
  })

  it('Open/Save/Save As/Close each have exactly one owner, menu or monaco, the same for all four (§7)', () => {
    const o = owners(results())
    expect(Object.keys(o).sort()).toEqual(['Close', 'Open', 'Save', 'Save As'])
    for (const [k, v] of Object.entries(o)) expect(v, `owner of ${k}`).toMatch(/^(menu|monaco)$/)
    expect(new Set(Object.values(o)).size, '§7 rule applies to all four together').toBe(1)
  })

  it('shortcut owner follows the spike (a) outcome rule: PASS → menu, FAIL → monaco', () => {
    const md = results()
    const a = verdict(section(md, /spike\s*\(a\)/i))
    const owner = owners(md).Save
    expect(owner).toBe(a === 'PASS' ? 'menu' : 'monaco')
  })

  it('spike (b) documents monaco-yaml behaviour on 3.1 $dynamicRef against schema-invalid.yaml with known limitations', () => {
    const s = section(results(), /spike\s*\(b\)/i)
    expect(s).toContain('$dynamicRef')
    expect(s).toContain('schema-invalid.yaml')
    expect(s).toMatch(/monaco-yaml/i)
    expect(s).toMatch(/Known limitations:\**\s*\S+/i)
  })

  it('spike (c) states CSP confirmed, or lists each required change by directive', () => {
    const s = section(results(), /spike\s*\(c\)/i)
    const m = s.match(/CSP:\**\s*\**(confirmed|change required)/i)
    expect(m, 'CSP: confirmed | CSP: change required').not.toBeNull()
    if (m![1].toLowerCase() === 'change required') {
      expect(s).toMatch(/^\s*[-*]\s*`?(default|script|style|img|font|worker|connect|object|frame|base-uri|form-action)[-a-z]*`?/m)
    }
  })

  it('spike did not loosen the production CSP: tauri.conf.json still equals architecture §9.3', () => {
    const conf = JSON.parse(readFileSync(resolve(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'))
    expect(conf.app.security.csp).toEqual({
      'default-src': "'self'",
      'script-src': "'self'",
      'style-src': "'self' 'unsafe-inline'",
      'img-src': "'self' data:",
      'font-src': "'self' data:",
      'worker-src': "'self' blob:",
      'connect-src': 'ipc: http://ipc.localhost',
      'object-src': "'none'",
      'frame-src': "'none'",
      'base-uri': "'none'",
      'form-action': "'none'",
    })
  })
})
