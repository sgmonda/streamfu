// Stage-overhead benchmark: where the streamfu-vs-streaming-iterables gap comes from.
//
// The throughput bench shows streamfu ~2× slower than streaming-iterables on NDJSON
// ingest. This decomposes that gap and lands on a non-obvious conclusion: it is NOT the
// Web Streams primitive that's slow — a *single* TransformStream beats a chain of async
// generators (which is how streaming-iterables composes). The cost is the NUMBER of
// chained stages: every `pipeThrough` adds an internal queue + per-chunk microtask
// scheduling. After the I.1 fusion of ndjson (split + parse in one TransformStream),
// the idiomatic streamfu pipeline is 3 stages (ndjson → filter → map).
//
// The fused / async-generator variants below are illustrative scaffolding, not streamfu
// APIs — they exist only to attribute the gap.
//
// Run with: deno task bench

import { filter, forEach, map, ndjson, pipe } from "../mod.ts"
import { chunk, generateBytes, type Row, streamFrom } from "./_dataset.ts"

const bytes = generateBytes(200_000)
const chunks = chunk(bytes)
let sink = 0

// Idiomatic streamfu after I.1: ndjson + filter + map = 3 chained TransformStreams.
Deno.bench("streamfu: 3 operators (fused ndjson)", { group: "stage-overhead", baseline: true }, async () => {
  sink = 0
  await forEach(
    pipe(streamFrom(chunks), ndjson<Row>(), filter((r: Row) => r.active), map((r: Row) => r.id)),
    (id) => {
      sink += id
    },
  )
})

// Ceiling: ONE TransformStream doing decode + split + parse + filter + map. Web Streams,
// 1 hop. (Illustrative — not how you'd write streamfu.)
Deno.bench("streamfu primitive: 1 fused TransformStream", { group: "stage-overhead" }, async () => {
  sink = 0
  const dec = new TextDecoder()
  let buf = ""
  const ts = new TransformStream<Uint8Array, number>({
    transform(c, ctrl) {
      buf += dec.decode(c, { stream: true })
      let nl: number
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        if (line.length === 0) continue
        const r = JSON.parse(line) as Row
        if (r.active) ctrl.enqueue(r.id)
      }
    },
  })
  await forEach(streamFrom(chunks).pipeThrough(ts), (id) => {
    sink += id
  })
})

// How streaming-iterables composes: 4 chained async generators (cheap yields, no queues).
async function* gLines(src: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const dec = new TextDecoder()
  let buf = ""
  for await (const c of src) {
    buf += dec.decode(c, { stream: true })
    let nl: number
    while ((nl = buf.indexOf("\n")) !== -1) {
      yield buf.slice(0, nl)
      buf = buf.slice(nl + 1)
    }
  }
  if (buf) yield buf
}
async function* gParse(src: AsyncIterable<string>): AsyncGenerator<Row> {
  for await (const l of src) if (l.length > 0) yield JSON.parse(l) as Row
}
async function* gFilter(src: AsyncIterable<Row>): AsyncGenerator<Row> {
  for await (const r of src) if (r.active) yield r
}
async function* gMap(src: AsyncIterable<Row>): AsyncGenerator<number> {
  for await (const r of src) yield r.id
}
Deno.bench("async generators: 4 stages", { group: "stage-overhead" }, async () => {
  sink = 0
  const source = streamFrom(chunks) as AsyncIterable<Uint8Array>
  for await (const id of gMap(gFilter(gParse(gLines(source))))) sink += id
})
