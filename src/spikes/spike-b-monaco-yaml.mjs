import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const [,, nm, schemaPath, only] = process.argv
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'monaco-worker-manager/worker') return { url: 'stub:mwm', shortCircuit: true }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url === 'stub:mwm') return { format: 'module', shortCircuit: true,
      source: 'export function initialize(fn){ globalThis.__mk = fn }' }
    return next(url, ctx)
  },
})
await import(pathToFileURL(nm + '/monaco-yaml/yaml.worker.js').href)
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'))
const docs = {}
const ctx = { getMirrorModels: () => Object.entries(docs).map(([uri, t]) => ({ uri, version: 1, getValue: () => t })) }
const w = globalThis.__mk(ctx, { enableSchemaRequest: false, validate: true, completion: true, hover: true,
  schemas: [{ uri: 'apicoord://schemas/oas-3.1.json', fileMatch: ['file:///doc-*.yaml'], schema }] })
const base = `openapi: 3.1.0
info:
  title: Spike
  version: 1.0.0
paths:
  /pets:
    get:
      summary: List pets
      responses:
        '200':
          description: ok
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
components:
  schemas:
    Pet:
      type: object
      properties:
        id: { type: integer }
`
const cases = {
  'valid-3.1': base,
  'info-missing-version (plain $ref)': base.replace('  version: 1.0.0\n', ''),
  'param in: body (plain $ref enum)': base.replace("      summary: List pets\n", "      summary: List pets\n      parameters:\n        - name: x\n          in: body\n          schema: { type: string }\n"),
  'components.schemas.Pet = 42 ($dynamicRef #meta)': base.replace(/    Pet:\n[\s\S]*$/, '    Pet: 42\n'),
  'media schema = "string" ($dynamicRef #meta)': base.replace("              schema:\n                $ref: '#/components/schemas/Pet'\n", "              schema: notAnObject\n"),
  'schema keyword type: 42 inside Pet (needs 2020-12 meta-schema)': base.replace('      type: object\n', '      type: 42\n'),
  'unknown openapi 3.0.3 against 3.1': base.replace('3.1.0', '3.0.3'),
}
let n = 0
for (const [name, text] of Object.entries(cases)) {
  const uri = `file:///doc-${n++}.yaml`; docs[uri] = text
  const t0 = performance.now()
  const diags = await w.doValidation(uri)
  const ms = (performance.now() - t0).toFixed(1)
  console.log(`\n== ${name}: ${diags.length} diagnostic(s) in ${ms}ms`)
  for (const d of diags) console.log(`  L${d.range.start.line + 1}: ${d.message.replace(/\s+/g, ' ').slice(0, 140)}`)
}
