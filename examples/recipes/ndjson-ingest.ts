/**
 * Recipe: NDJSON ingest from an HTTP endpoint with bounded concurrency.
 *
 * Streams a Newline-Delimited JSON endpoint, drops heartbeat events, enriches
 * each surviving event with up to 10 concurrent async calls (order preserved),
 * and drains the result into a sink — all with backpressure end-to-end and no
 * intermediate array in memory.
 *
 * `ingestEvents` is the runtime-agnostic core (it operates on a stream + sink,
 * so it is unit-tested offline). `run` is the real network entrypoint; it is
 * exported but never auto-invoked, so type-checking validates it without
 * opening a connection in CI.
 */
import { filter, fromResponse, mapAsync, ndjson, pipeTo } from "../../mod.ts"

export type RawEvent = { id: number; type: string }
export type EnrichedEvent = RawEvent & { receivedAt: number }

/**
 * Core pipeline: parse NDJSON → drop heartbeats → enrich with bounded
 * concurrency → write to sink. Resolves when the source is fully drained.
 */
export function ingestEvents(
  source: ReadableStream<Uint8Array | string>,
  enrich: (event: RawEvent) => Promise<EnrichedEvent>,
  sink: WritableStream<EnrichedEvent>,
): Promise<void> {
  return pipeTo(
    ndjson<RawEvent>(source),
    filter((event: RawEvent) => event.type !== "heartbeat"),
    mapAsync(enrich, { concurrency: 10 }),
    sink,
  )
}

/** Real network entrypoint. Not auto-run; here for copy-paste + type-check. */
export async function run(url: string, sink: WritableStream<EnrichedEvent>): Promise<void> {
  const response = await fetch(url)
  await ingestEvents(
    fromResponse(response),
    async (event) => ({ ...event, receivedAt: Date.now() }),
    sink,
  )
}
