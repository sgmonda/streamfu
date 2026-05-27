/**
 * Recipe: consume a Server-Sent Events (SSE) endpoint.
 *
 * Streams an `text/event-stream` body, splits it into lines, keeps only `data:`
 * lines, and parses each payload as JSON — no `EventSource` needed, so it works
 * the same on the server (Deno/Node/Bun/Workers) as in the browser.
 *
 * `sseMessages` is a pure stream transform (type-checked here); `run` is the
 * network entrypoint, exported but never auto-invoked.
 */
import { filter, forEach, fromResponse, lines, map, pipe } from "../../mod.ts"

/** Parses an SSE byte/text stream into a stream of typed `data:` payloads. */
export function sseMessages<T>(source: ReadableStream<Uint8Array | string>): ReadableStream<T> {
  return pipe(
    source,
    lines,
    filter((line: string) => line.startsWith("data:")),
    map((line: string) => JSON.parse(line.slice("data:".length).trim()) as T),
  )
}

/** Real network entrypoint. Not auto-run; here for copy-paste + type-check. */
export async function run<T>(url: string, onMessage: (message: T) => void): Promise<void> {
  const response = await fetch(url, { headers: { Accept: "text/event-stream" } })
  await forEach(sseMessages<T>(fromResponse(response)), onMessage)
}
