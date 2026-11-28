import { parseText } from './parseCore'
import type { ParseReply, ParseRequest } from './protocol'

// Dedicated worker: imported as './parse.worker?worker' by parseClient.ts (architecture.md §9.2).
interface WorkerScope {
  onmessage: ((ev: MessageEvent<ParseRequest>) => void) | null
  postMessage(reply: ParseReply): void
}

const scope = self as unknown as WorkerScope
scope.onmessage = (ev) => {
  scope.postMessage(parseText(ev.data))
}
