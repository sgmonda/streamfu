// Peak-memory benchmark: the argument streams actually win on.
//
// Throughput favors a hand-written loop (see ndjson-ingest.bench.ts) — chaining
// TransformStreams has a real per-stage cost. The trade you get back is *memory*:
// a streaming pipeline processes an arbitrarily large (or infinite) source in
// bounded memory, while "load it all into an array first" grows with the dataset.
//
// Measuring peak memory in-process is unreliable (RSS without a forced GC reflects
// allocation churn, not the live set). So each variant runs in its *own* subprocess
// and we read the OS peak RSS via `/usr/bin/time -l` (macOS; "maximum resident set
// size", in bytes). Indicative, not a microbenchmark — reproduce on your machine
// with `deno task bench:memory` and read the *shape* (bounded vs growing).
//
// Run with: deno task bench:memory

import { filter, forEach, map, ndjson, pipe } from "../mod.ts"
import { type Row, syntheticStream } from "./_dataset.ts"

const ROWS = 2_000_000

// streamfu: ndjson → filter → map, consumed chunk-by-chunk. Bounded memory.
const streamfuPipeline = async (): Promise<number> => {
  let sink = 0
  await forEach(
    pipe(syntheticStream(ROWS), ndjson<Row>(), filter((r: Row) => r.active), map((r: Row) => r.id)),
    (id) => {
      sink += id
    },
  )
  return sink
}

// raw Web Streams: hand-written reader + line splitting. Bounded memory.
const rawPipeline = async (): Promise<number> => {
  let sink = 0
  const reader = syntheticStream(ROWS).pipeThrough(new TextDecoderStream()).getReader()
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
  return sink
}

// "fits in memory, just use arrays": materialize every parsed row, then filter+map.
// Grows with the dataset.
const loadAllThenArray = async (): Promise<number> => {
  const all: Row[] = []
  const reader = syntheticStream(ROWS).pipeThrough(new TextDecoderStream()).getReader()
  let buf = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    let nl: number
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      if (line.length > 0) all.push(JSON.parse(line) as Row)
    }
  }
  let sink = 0
  for (const id of all.filter((r) => r.active).map((r) => r.id)) sink += id
  return sink
}

const VARIANTS: Record<string, () => Promise<number>> = {
  streamfu: streamfuPipeline,
  raw: rawPipeline,
  array: loadAllThenArray,
}

const LABELS: Record<string, string> = {
  streamfu: "streamfu (streaming)",
  raw: "raw Web Streams (streaming)",
  array: "load all into array",
}

// --- Child mode: run a single variant, then exit (parent measures its peak RSS) ---
const variantArg = Deno.args.find((a) => a.startsWith("--variant="))?.slice("--variant=".length)
if (variantArg) {
  const run = VARIANTS[variantArg]
  if (!run) {
    console.error(`unknown variant: ${variantArg}`)
    Deno.exit(2)
  }
  await run()
  Deno.exit(0)
}

// --- Parent mode: spawn each variant under `/usr/bin/time -l`, parse peak RSS ---

/** Parses the "maximum resident set size" (bytes) from macOS `/usr/bin/time -l` stderr. */
const parsePeakRssBytes = (timeStderr: string): number | null => {
  const match = timeStderr.match(/(\d+)\s+maximum resident set size/)
  return match ? Number(match[1]) : null
}

const measurePeakRss = async (variant: string): Promise<number | null> => {
  const command = new Deno.Command("/usr/bin/time", {
    args: ["-l", Deno.execPath(), "run", "--allow-all", import.meta.filename!, `--variant=${variant}`],
    stdout: "null",
    stderr: "piped",
  })
  const { stderr } = await command.output()
  return parsePeakRssBytes(new TextDecoder().decode(stderr))
}

const mib = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(0)} MiB`

console.log(`[memory] ${ROWS.toLocaleString("en-US")} rows, lazily generated (never fully materialized)`)
console.log(`[memory] peak RSS per variant, each in its own process (/usr/bin/time -l)\n`)

if (Deno.build.os !== "darwin") {
  console.error("This runner parses macOS `/usr/bin/time -l`. On Linux, use `/usr/bin/time -v` (KB) instead.")
  Deno.exit(1)
}

const results: Array<[string, number | null]> = []
for (const variant of Object.keys(VARIANTS)) {
  results.push([variant, await measurePeakRss(variant)])
}

for (const [variant, bytes] of results) {
  const peak = bytes === null ? "n/a" : mib(bytes)
  console.log(`${LABELS[variant].padEnd(30)} peak RSS ${peak.padStart(10)}`)
}
