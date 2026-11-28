import ParseWorker from './parse.worker?worker'
import type { ParseReply, ParseRequest } from './protocol'
import { useStore, type Language } from '../../state/store'

// Owns the single parse worker, the seq counter and stale-reply drop (architecture.md §4, §6.2).
// The worker chunk is only fetched when the first parse is requested (first document open).

export const PARSE_DEBOUNCE_MS = 200

let worker: Worker | null = null
let workerFailed = false
let seq = 0
/** Newest seq whose reply has been applied; older replies are dropped (rule 3). */
let lastShownSeq = 0
let timer: ReturnType<typeof setTimeout> | null = null

function applyReply(reply: ParseReply): void {
  if (reply.seq < lastShownSeq) return
  lastShownSeq = reply.seq
  const { spec, specHash } = useStore.getState()
  if (reply.ok) {
    if (reply.hash === specHash && spec) {
      // Same parsed JSON (e.g. comment-only edit): don't hand swagger a new object (rule 4).
      useStore.setState({ previewStatus: { kind: 'ok' } })
    } else {
      useStore.setState({ spec: reply.json, specHash: reply.hash, lastSeq: reply.seq, previewStatus: { kind: 'ok' } })
    }
  } else {
    const { line, message } = reply
    useStore.setState({
      previewStatus: spec ? { kind: 'stale', line, message } : { kind: 'empty-invalid', line, message },
    })
  }
}

function getWorker(): Worker | null {
  if (worker || workerFailed) return worker
  try {
    const w = new ParseWorker()
    w.onmessage = (ev: MessageEvent<ParseReply>) => applyReply(ev.data)
    w.onerror = (ev) => console.error('[apicoord:preview] parse worker error', ev)
    worker = w
  } catch (e) {
    // No Worker support (should not happen in WebView2): parse on the main thread instead.
    console.warn('[apicoord:preview] parse worker unavailable, parsing in-thread', e)
    workerFailed = true
  }
  return worker
}

function post(text: string, language: Language): void {
  seq += 1
  const req: ParseRequest = { seq, text, language }
  const w = getWorker()
  if (w) {
    w.postMessage(req)
    return
  }
  void import('./parseCore').then(({ parseText }) => applyReply(parseText(req)))
}

/**
 * Ask for a parse of the current buffer. Debounced: every call restarts the 200ms timer and the text is
 * read when it fires. `immediate` (new document, language override) cancels any pending timer and posts now.
 */
export function requestParse(getText: () => string, language: Language, opts?: { immediate?: boolean }): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
  if (opts?.immediate) {
    post(getText(), language)
    return
  }
  timer = setTimeout(() => {
    timer = null
    post(getText(), language)
  }, PARSE_DEBOUNCE_MS)
}

/**
 * Forget the current preview (new document or close): pending debounce is cancelled and replies for
 * requests already in flight are ignored, so the previous file can never flash into the preview.
 */
export function resetPreview(): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
  lastShownSeq = seq + 1
  useStore.setState({ spec: null, specHash: null, previewStatus: { kind: 'none' } })
}
