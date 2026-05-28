# Benchmarks

Honest, reproducible measurements for streamfu. Four things are measured, because
they pull in different directions:

- **Throughput** — how fast a pipeline chews through data (`ndjson-ingest.bench.ts`).
- **Peak memory** — how much RAM the pipeline holds at once (`memory.ts`).
- **Concurrency** — I/O-bound work in flight, where `mapAsync` shines (`concurrency.bench.ts`).
- **Stage overhead** — where the gap vs streaming-iterables comes from (`stage-overhead.bench.ts`).

> These are **indicative**, not authoritative. Numbers depend on hardware, runtime
> version and the synthetic dataset. Reproduce them yourself; read the _shape_ of the
> result, not the third decimal.

## The workload

A synthetic [NDJSON](https://github.com/ndjson/ndjson-spec) ingest pipeline — the
canonical streamfu use case: **parse → filter (~50%) → map → sink**. Each row is a
realistic record (`id`, `active`, `name`, `score`, `tags[]`, ~90 bytes). The dataset
generator lives in `_dataset.ts`; all contenders parse the exact same bytes.

Three contenders:

1. **streamfu** — `pipe(source, ndjson(), filter(...), map(...))`, consumed with `forEach`.
2. **raw Web Streams** — a hand-written reader with manual line splitting. The baseline:
   what the abstraction costs versus writing it by hand.
3. **streaming-iterables** — the async-iterable toolkit a reader likely already knows
   (NDJSON parsing hand-rolled, since it ships no parser).

RxJS is **not** measured: its domain is event orchestration, not data ingest — comparing
it here would be the same strawman the README's positioning avoids.

## Running them

```bash
deno task bench          # throughput + concurrency (Deno.bench)
deno task bench:memory   # peak RSS per variant
```

### Throughput

`deno task bench` runs `Deno.bench` over the three contenders on 200k rows (~16 MB) held
in memory, so dataset generation stays out of the measured loop. MB/s = dataset MB ÷ avg
time/iter (the dataset size is printed at the top of the run).

### Peak memory

`deno task bench:memory` runs each variant in **its own subprocess** under
`/usr/bin/time -l` and reads "maximum resident set size". In-process sampling is
unreliable: without a forced GC, RSS reflects allocation churn, not the live working set.
A fourth variant — **load everything into an array, then `filter`/`map`** — stands in for
"the data fits in RAM, just use `Array.prototype`" and shows the O(n) growth a streaming
pipeline avoids.

> macOS only as written (`/usr/bin/time -l`, bytes). On Linux use `/usr/bin/time -v`
> ("Maximum resident set size", in KB).

### Concurrency

`deno task bench` also runs `concurrency.bench.ts`: enrich 2000 items with an I/O-bound
call (1 ms simulated latency each). Three contenders:

1. **streamfu `mapAsync({ concurrency: 20 })`** — bounded tasks in flight, with backpressure.
2. **serial loop** — the naive hand-written baseline (`for await … await work(n)`), one at a time.
3. **`Promise.all(items.map(work))`** — unbounded: fires everything at once.

`Promise.all` is the fastest here only because nothing limits it — with 2000 real sockets or
DB connections it exhausts the pool. The honest comparison is streamfu **vs the serial loop a
developer would actually write**, which it beats by ~18×, while keeping concurrency bounded.

### Stage overhead

`stage-overhead.bench.ts` decomposes the throughput gap vs streaming-iterables. It runs the
idiomatic streamfu pipeline (3 operators after the I.1 fusion of `ndjson`) against two
illustrative variants (not streamfu APIs): a **single fused `TransformStream`** doing everything
in one hop, and the **chained async generators** that mirror how streaming-iterables composes.

The conclusion is the opposite of the intuitive one: it is **not** the Web Streams primitive
that's slow. A single `TransformStream` _beats_ the async-generator chain. The cost is the
**number of chained stages** — every `pipeThrough` adds an internal queue and per-chunk
microtask scheduling. So the gap is a function of how many operators you compose, and shrinks
as you use fewer (or fuse them); `ndjson` was the first internal fusion (I.1).

## A snapshot

Apple M4 Max · Deno 2.7.12 (aarch64-apple-darwin) · 2026-05-28.

**Throughput** — 200k rows, 16.23 MB:

| Contender           | time/iter | throughput | vs streamfu |
| ------------------- | --------- | ---------- | ----------- |
| raw Web Streams     | 54.0 ms   | ~300 MB/s  | 4.4× faster |
| streaming-iterables | 117.0 ms  | ~139 MB/s  | 2.0× faster |
| streamfu            | 237.0 ms  | ~68 MB/s   | 1×          |

**Peak memory** — 2,000,000 rows:

| Variant                     | peak RSS | shape      |
| --------------------------- | -------- | ---------- |
| raw Web Streams (streaming) | 141 MiB  | bounded    |
| streamfu (streaming)        | 180 MiB  | bounded    |
| load all into array         | 595 MiB  | grows O(n) |

**Concurrency** — 2000 items, 1 ms I/O latency each:

| Contender                             | time/iter | vs serial loop   | note                      |
| ------------------------------------- | --------- | ---------------- | ------------------------- |
| Promise.all (unbounded)               | 6.5 ms    | ~710× faster     | no limit — melts real I/O |
| streamfu `mapAsync({concurrency:20})` | 266.3 ms  | **17.4× faster** | bounded + backpressure    |
| serial loop (naive baseline)          | 4.6 s     | 1×               | one task at a time        |

**Stage overhead** — 200k rows, attributing the throughput gap:

| Variant                                     | time/iter | note                                      |
| ------------------------------------------- | --------- | ----------------------------------------- |
| streamfu primitive: 1 fused TransformStream | 71.1 ms   | Web Streams, 1 hop — **beats generators** |
| async generators: 4 stages                  | 108.2 ms  | how streaming-iterables composes          |
| streamfu: 3 operators (fused ndjson)        | 240.1 ms  | idiomatic — 3 `pipeThrough` hops          |

The gap is **per-stage scheduling**, not the primitive: 1 fused hop (71 ms) is faster than the
async-generator chain (108 ms); the 3-operator pipeline (240 ms) pays ~3.4× for its 3 hops
(~80 ms per hop). The I.1 fusion of `ndjson` (split + parse in one `TransformStream` instead of
two) brings the canonical pipeline from 4 hops down to 3 — a ~30 % speedup on this workload
without changing the user's code.

## How to read this

streamfu is **not** the throughput winner. Chaining `TransformStream` stages
(`ndjson → filter → map`) adds a real per-stage cost, and an in-memory
micro-ingest like this maximizes that overhead — there's no I/O latency to hide it
behind. With genuinely I/O-bound work (a `fetch()` body over the network, a file or DB
cursor), that constant per-stage cost is amortized against the wait.

What streamfu buys you is **bounded memory** (like the hand-written reader, unlike the
array) plus composability, native backpressure and the same code on every runtime — at a
constant overhead over the raw loop, not the O(n) blow-up of materializing everything.
Pick it when the dataset is large, infinite, or arriving over time; if it fits in RAM and
you just want speed, an array (or the raw loop) wins. See the README's
"When NOT to use streamfu".

And the moment work goes **I/O-bound**, the calculus flips: `mapAsync` runs tasks
concurrently with a bounded pool, beating the serial loop a developer reaches for first by
~18×. `Promise.all` is faster still, but unbounded — the kind of "fast" that exhausts a
connection pool in production. That's the trade streamfu is actually built to make.
