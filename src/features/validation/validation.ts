import type * as MonacoNs from 'monaco-editor'
import { getSchema } from '../../ipc/schema'
import type { OpenApiVersion } from '../../ipc/types'
import { useStore, type Language } from '../../state/store'
import { currentModel, currentOpenApiVersion, onLanguageApplied } from '../editor/editorController'

// Schema validation binding (spec m1-validation, architecture.md §6.4).
// - The OpenAPI JSON schema comes only from the `get_schema` IPC command (bundled in Rust), parsed once
//   per version and passed inline. No network: `enableSchemaRequest: false` for both language services.
// - Binding happens when a language is applied to the model (document open or status-bar override), never
//   per keystroke: the YAML/JSON workers revalidate off the main thread by themselves.
// - yaml-language-server publishes schema problems as Warning; they are re-published as Error (red squiggle).
//   For JSON, `schemaValidation: 'error'` does the same.
// No runtime import of monaco-editor here: Monaco and monaco-yaml are handed in (safe for jsdom tests).

type Monaco = typeof MonacoNs

export interface ValidationDeps {
  monaco: Monaco
  monacoYaml: { update(opts: YamlBindOptions): unknown }
}

interface SchemaEntry {
  uri: string
  fileMatch: string[]
  schema: MonacoNs.languages.json.JSONSchema
}

export interface YamlBindOptions {
  validate: true
  enableSchemaRequest: false
  schemas: SchemaEntry[]
}

interface ModelRef {
  uri: { toString(): string }
}

const YAML_OWNER = 'yaml'

const schemaCache = new Map<OpenApiVersion, Promise<MonacoNs.languages.json.JSONSchema>>()
let bindToken = 0

/** Test hook: forget the parsed schemas. */
export function resetSchemaCache(): void {
  schemaCache.clear()
}

function loadSchema(version: OpenApiVersion): Promise<MonacoNs.languages.json.JSONSchema> {
  let p = schemaCache.get(version)
  if (!p) {
    p = getSchema(version).then((text) => JSON.parse(text) as MonacoNs.languages.json.JSONSchema)
    // A failed load must not poison the cache; the next bind retries.
    p.catch(() => schemaCache.delete(version))
    schemaCache.set(version, p)
  }
  return p
}

/**
 * Bind the OpenAPI schema for `version` (null → 3.1) to `model` in the language service for `language`.
 * When several binds overlap, only the most recent one is applied.
 */
export async function bindSchema(
  deps: ValidationDeps,
  model: ModelRef,
  language: Language,
  version: OpenApiVersion | null,
): Promise<void> {
  const token = ++bindToken
  const v: OpenApiVersion = version ?? '3.1'
  const schema = await loadSchema(v)
  if (token !== bindToken) return
  const schemas: SchemaEntry[] = [
    { uri: `apicoord://schemas/oas-${v}.json`, fileMatch: [model.uri.toString()], schema },
  ]
  if (language === 'yaml') {
    await deps.monacoYaml.update({ validate: true, enableSchemaRequest: false, schemas })
  } else {
    deps.monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      enableSchemaRequest: false,
      schemaValidation: 'error',
      schemas,
    })
  }
}

function toMarkerData(m: MonacoNs.editor.IMarker, severity: MonacoNs.MarkerSeverity): MonacoNs.editor.IMarkerData {
  return {
    severity,
    message: m.message,
    startLineNumber: m.startLineNumber,
    startColumn: m.startColumn,
    endLineNumber: m.endLineNumber,
    endColumn: m.endColumn,
    ...(m.code !== undefined ? { code: m.code } : {}),
    ...(m.source !== undefined ? { source: m.source } : {}),
    ...(m.tags !== undefined ? { tags: m.tags } : {}),
    ...(m.relatedInformation !== undefined ? { relatedInformation: m.relatedInformation } : {}),
  }
}

function onMarkersChanged(monaco: Monaco, uris: readonly { toString(): string }[]): void {
  const model = currentModel()
  if (!model) {
    if (useStore.getState().markerCount !== 0) useStore.setState({ markerCount: 0 })
    return
  }
  const key = model.uri.toString()
  if (!uris.some((u) => u.toString() === key)) return

  const Error = monaco.MarkerSeverity.Error
  const yamlMarkers = monaco.editor.getModelMarkers({ resource: model.uri, owner: YAML_OWNER })
  if (yamlMarkers.some((m) => m.severity !== Error)) {
    // Re-publishing fires onDidChangeMarkers again; that pass finds only Errors and just counts.
    monaco.editor.setModelMarkers(model, YAML_OWNER, yamlMarkers.map((m) => toMarkerData(m, Error)))
    return
  }
  const count = monaco.editor.getModelMarkers({ resource: model.uri }).length
  if (useStore.getState().markerCount !== count) useStore.setState({ markerCount: count })
}

/** Turn validation on (by default) for every document opened in the editor. Returns an uninstall function. */
export function installValidation(deps: ValidationDeps): () => void {
  const offLanguage = onLanguageApplied((model, language) => {
    bindSchema(deps, model, language, currentOpenApiVersion()).catch((e: unknown) => {
      console.error('[apicoord:validation] schema bind failed', e)
    })
  })
  const markerSub = deps.monaco.editor.onDidChangeMarkers((uris) => onMarkersChanged(deps.monaco, uris))
  return () => {
    offLanguage()
    markerSub.dispose()
  }
}
