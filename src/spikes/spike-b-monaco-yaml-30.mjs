import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const [,, nm, schemaPath] = process.argv
registerHooks({
  resolve(s, c, n) { return s === 'monaco-worker-manager/worker' ? { url: 'stub:mwm', shortCircuit: true } : n(s, c) },
  load(u, c, n) { return u === 'stub:mwm' ? { format: 'module', shortCircuit: true, source: 'export function initialize(fn){ globalThis.__mk = fn }' } : n(u, c) },
})
await import(pathToFileURL(nm + '/monaco-yaml/yaml.worker.js').href)
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'))
const docs = {}
const w = globalThis.__mk({ getMirrorModels: () => Object.entries(docs).map(([uri, t]) => ({ uri, version: 1, getValue: () => t })) },
  { enableSchemaRequest: false, validate: true, schemas: [{ uri: 'apicoord://schemas/oas-3.0.json', fileMatch: ['file:///doc-*.yaml'], schema }] })
const ok = `openapi: 3.0.3
info: { title: P, version: '1' }
paths:
  /pets/{id}:
    get:
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer, nullable: true } }
      responses:
        '200': { description: ok }
`
docs['file:///doc-0.yaml'] = ok
docs['file:///doc-1.yaml'] = ok.replace('in: path', 'in: body')
for (const u of Object.keys(docs)) { const d = await w.doValidation(u); console.log(u, d.length, d.map(x => `L${x.range.start.line+1} ${x.message.slice(0,80)}`)) }
