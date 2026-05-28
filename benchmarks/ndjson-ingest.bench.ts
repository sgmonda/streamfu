// Throughput benchmark: NDJSON ingest → filter (~50%) → map → sink.
//
// Three contenders parse the *same* pre-materialized bytes:
//   1. streamfu           — pipe(ndjson, filter, map)
//   2. raw Web Streams    — hand-written reader + manual line splitting (the
//                           baseline: what the abstraction costs vs by hand)
//   3. streaming-iterables — the async-iterable toolkit a reader likely knows
//
// Run with: deno task bench
// MB/s is derived from the reported avg time and the dataset size logged below.

import { filter, forEach, map, ndjson, pipe } from "../mod.ts"
import { filter as siFilter, map as siMap } from "streaming-iterables"
import { chunk, generateBytes, type Row, streamFrom } from "./_dataset.ts"

const ROWS = 200_000
const bytes = generateBytes(ROWS)
const chunks = chunk(bytes)
const MB = bytes.length / 1024 / 1024

// Surfaces the dataset size so MB/s can be computed from each bench's avg time.
console.error(`[dataset] ${ROWS} rows, ${MB.toFixed(2)} MB, ${chunks.length} chunks of 16 KiB`)

// Module-level sink: keeps the optimizer from eliminating the pipeline's work.
let sink = 0

Deno.bench("streamfu", { group: "ndjson-ingest", baseline: true }, async () => {
  sink = 0
  await forEach(
    pipe(streamFrom(chunks), ndjson<Row>(), filter((r: Row) => r.active), map((r: Row) => r.id)),
    (id) => {
      sink += id
    },
  )
})

Deno.bench("raw Web Streams", { group: "ndjson-ingest" }, async () => {
  sink = 0
  const reader = streamFrom(chunks).pipeThrough(new TextDecoderStream()).getReader()
  let buf = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    let nl: number
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      if (line.length === 0) continue
      const row = JSON.parse(line) as Row
      if (row.active) sink += row.id
    }
  }
  if (buf.trim().length > 0) {
    const row = JSON.parse(buf) as Row
    if (row.active) sink += row.id
  }
})

async function* siLines(source: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let buf = ""
  for await (const c of source) {
    buf += decoder.decode(c, { stream: true })
    let nl: number
    while ((nl = buf.indexOf("\n")) !== -1) {
      yield buf.slice(0, nl)
      buf = buf.slice(nl + 1)
    }
  }
  if (buf.length > 0) yield buf
}

async function* siParse(source: AsyncIterable<string>): AsyncGenerator<Row> {
  for await (const line of source) {
    if (line.length > 0) yield JSON.parse(line) as Row
  }
}

Deno.bench("streaming-iterables", { group: "ndjson-ingest" }, async () => {
  sink = 0
  const rows = siParse(siLines(streamFrom(chunks) as AsyncIterable<Uint8Array>))
  for await (const id of siMap((r: Row) => r.id, siFilter((r: Row) => r.active, rows))) {
    sink += id
  }
})
