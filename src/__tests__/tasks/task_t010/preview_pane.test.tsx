import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import { initialState, useStore, type StoreState } from '../../../state/store'
// Contract for T010:
//   src/features/preview/PreviewPane.tsx → export function PreviewPane(): <section aria-label="Preview"> that
//   renders only from store.previewStatus / store.spec; swagger-ui-react is loaded lazily (SwaggerView) and
//   receives supportedSubmitMethods=[] and docExpansion="list". SwaggerView marks 'apicoord:commit' with
//   detail.seq = store.lastSeq after each commit of a new spec.
import { PreviewPane } from '../../../features/preview/PreviewPane'
import { petstoreJson } from './helpers'

// swagger-ui-react's node entry ships its own React copy, so the real component throws "reading 'useMemo'"
// under vitest/jsdom (verified 2026-11-28). The fake records the props our code passes (the boundary that
// decides "Try it out") and renders operation summaries so DOM assertions stay user-facing.
const swagger = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }))
vi.mock('swagger-ui-react', () => ({
  default: (props: Record<string, unknown>) => {
    swagger.props.push(props)
    const spec = props.spec as { paths?: Record<string, Record<string, { summary?: string }>> } | undefined
    const ops = Object.entries(spec?.paths ?? {}).flatMap(([p, methods]) =>
      Object.entries(methods).map(([m, op]) => ({ key: `${m} ${p}`, summary: op.summary ?? '' })),
    )
    return (
      <div data-testid="swagger-ui">
        {ops.map((o) => (
          <div key={o.key} className="opblock">
            <span>{o.key}</span> <span>{o.summary}</span>
          </div>
        ))}
      </div>
    )
  },
}))

const docMeta: NonNullable<StoreState['doc']> = {
  path: 'C:\\specs\\petstore.yaml', fileName: 'petstore.yaml',
  encoding: 'utf-8', hasBom: false, eol: 'lf', mixedEol: false, openapiVersion: '3.1',
}

function withSpec(extra: Partial<StoreState> = {}) {
  useStore.setState({
    ...initialState, doc: docMeta, spec: petstoreJson(), specHash: 'h1', lastSeq: 1,
    previewStatus: { kind: 'ok' }, ...extra,
  })
}

const preview = () => screen.getByRole('region', { name: /preview/i })

beforeEach(() => {
  swagger.props.length = 0
  useStore.setState({ ...initialState })
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('task_t010 — preview pane', () => {
  // Criterion 2
  it('renders the parsed Petstore spec through swagger-ui-react', async () => {
    withSpec()
    render(<PreviewPane />)
    expect(await within(preview()).findByText('List all pets')).toBeInTheDocument()
    expect(swagger.props.at(-1)?.spec).toEqual(petstoreJson())
  })

  // Criterion 3
  it('passes supportedSubmitMethods=[] and docExpansion="list" so Try it out is disabled', async () => {
    withSpec()
    render(<PreviewPane />)
    await screen.findByTestId('swagger-ui')
    const props = swagger.props.at(-1)!
    expect(props.supportedSubmitMethods).toEqual([])
    expect(props.docExpansion).toBe('list')
    expect(props.tryItOutEnabled).not.toBe(true)
    expect(screen.queryByRole('button', { name: /try it out/i })).not.toBeInTheDocument()
  })

  // Criterion 4
  it('stale: last render stays in the DOM and the badge shows line and message until fixed', async () => {
    withSpec()
    render(<PreviewPane />)
    await screen.findByText('List all pets')
    act(() => useStore.setState({ previewStatus: { kind: 'stale', line: 12, message: 'bad indentation' } }))
    expect(await screen.findByText(/Preview is out of date — line 12: bad indentation/)).toBeInTheDocument()
    expect(screen.getByText('List all pets')).toBeInTheDocument()
    act(() => useStore.setState({ previewStatus: { kind: 'ok' } }))
    expect(screen.queryByText(/Preview is out of date/)).not.toBeInTheDocument()
    expect(screen.getByText('List all pets')).toBeInTheDocument()
  })

  // Criterion 4 — spec edge case: invalid on first open (no last-good)
  it('empty-invalid: shows the fix-the-syntax message with the line and mounts no swagger', async () => {
    useStore.setState({
      ...initialState, doc: docMeta, spec: null,
      previewStatus: { kind: 'empty-invalid', line: 4, message: 'All mapping items must start at the same column' },
    })
    render(<PreviewPane />)
    expect(await within(preview()).findByText(/Fix the syntax error to see a preview/)).toBeInTheDocument()
    expect(within(preview()).getByText(/line 4/)).toBeInTheDocument()
    expect(screen.queryByTestId('swagger-ui')).not.toBeInTheDocument()
    expect(swagger.props).toHaveLength(0)
  })

  // Criterion 5 (automatable part: the harness's marks)
  it('marks apicoord:commit with the seq of the spec that was just committed', async () => {
    const mark = vi.spyOn(performance, 'mark')
    withSpec()
    render(<PreviewPane />)
    await screen.findByText('List all pets')
    mark.mockClear()
    act(() => useStore.setState({ spec: petstoreJson('List every pet'), specHash: 'h2', lastSeq: 7 }))
    await screen.findByText('List every pet')
    const commits = mark.mock.calls.filter(([name]) => name === 'apicoord:commit')
    expect(commits).toHaveLength(1)
    expect(commits[0][1]).toMatchObject({ detail: { seq: 7 } })
  })
})
