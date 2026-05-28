/**
 * Recipe: consume a WebSocket feed as a stream.
 *
 * Bridges a `WebSocket`'s `message` events into a stream with `fromEvents`,
 * parses each frame as JSON, drops the ones that fail a domain check, and runs
 * a side effect per surviving message. Cancelling/closing the pipeline removes
 * the listener (see `fromEvents` cleanup semantics).
 *
 * `run` is the network entrypoint, exported but never auto-invoked.
 */
import { filter, forEach, fromEvents, map, pipe } from "../../mod.ts"

export type Quote = { symbol: string; price: number }

/** Real network entrypoint. Not auto-run; here for copy-paste + type-check. */
export async function run(url: string, onQuote: (quote: Quote) => void): Promise<void> {
  const socket = new WebSocket(url)
  const messages = fromEvents<MessageEvent<string>>(socket, "message")
  await forEach(
    pipe(
      messages,
      map((event: MessageEvent<string>) => JSON.parse(event.data) as Quote),
      filter((quote: Quote) => quote.price > 0),
    ),
    onQuote,
  )
}
