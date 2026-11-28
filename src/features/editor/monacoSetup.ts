import * as monaco from 'monaco-editor'
import { loader } from '@monaco-editor/react'
import { configureMonacoYaml, type MonacoYaml } from 'monaco-yaml'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import YamlWorker from 'monaco-yaml/yaml.worker?worker'

// Loaded only inside the lazy editor chunk (architecture.md §4). Everything is bundled: workers come from
// Vite `?worker` imports (same-origin, allowed by the CSP's `worker-src 'self' blob:`), and
// `loader.config({ monaco })` stops @monaco-editor/react from fetching Monaco from jsDelivr.

declare global {
  interface Window {
    MonacoEnvironment?: monaco.Environment
  }
}

window.MonacoEnvironment = {
  getWorker(_workerId: string, label: string): Worker {
    if (label === 'json') return new JsonWorker()
    if (label === 'yaml') return new YamlWorker()
    return new EditorWorker()
  },
}

loader.config({ monaco })

/** monaco-yaml handle; validation binds the OpenAPI schema with `monacoYaml.update(...)` (§6.4). */
export const monacoYaml: MonacoYaml = configureMonacoYaml(monaco, {
  enableSchemaRequest: false,
  validate: true,
  schemas: [],
})

export { monaco }
