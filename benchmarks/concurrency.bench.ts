// Concurrency benchmark: the case streamfu is built to win.
//
// Enriching a stream with an I/O-bound call per item (think: a DB lookup or a
// `fetch()` per record) is where a naive hand-written loop falls apart — it goes
// one item at a time. `mapAsync(fn, { concurrency })` runs N tasks in flight with
// backpressure, for a large speed-up over the serial baseline.
//
// The third contender — `Promise.all(items.map(fn))` — is faster still, but only
// because it's *unbounded*: it fires every task at once. With 2000 `setTimeout`s
// that's fine; with 2000 real sockets or DB connections it exhausts the pool and
// melts the downstream. `mapAsync` trades that last bit of speed for a bounded,
// safe number of tasks in flight — the comparison the serial loop loses outright.
//
// Run with: deno task bench

import { forEach, mapAsync } from "../mod.ts"
import { range } from "../src/generators/range.ts"

const TASKS = 2000
const LATENCY_MS = 1
const CONCURRENCY = 20

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** One I/O-bound unit of work: wait, then return a derived value. */
const work = async (n: number): Promise<number> => {
  await sleep(LATENCY_MS)
  return n * 2
}

console.error(`[concurrency] ${TASKS} tasks, ${LATENCY_MS}ms latency each, mapAsync concurrency=${CONCURRENCY}`)

let sink = 0

Deno.bench(`streamfu mapAsync (concurrency ${CONCURRENCY})`, { group: "concurrency", baseline: true }, async () => {
  sink = 0
  await forEach(mapAsync(range(0, TASKS), work, { concurrency: CONCURRENCY }), (v) => {
    sink += v
  })
})

Deno.bench("serial loop (naive baseline)", { group: "concurrency" }, async () => {
  sink = 0
  for await (const n of range(0, TASKS)) sink += await work(n)
})

Deno.bench("Promise.all (unbounded, no backpressure)", { group: "concurrency" }, async () => {
  const items = Array.from({ length: TASKS }, (_, i) => i)
  const results = await Promise.all(items.map(work))
  sink = 0
  for (const v of results) sink += v
})
