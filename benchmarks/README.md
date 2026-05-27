# Benchmarks

Honest, reproducible measurements for streamfu. Two things are measured, because
they pull in opposite directions:

- **Throughput** — how fast a pipeline chews through data (`ndjson-ingest.bench.ts`).
- **Peak memory** — how much RAM the pipeline holds at once (`memory.ts`).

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
deno task bench          # throughput (Deno.bench)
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

## A snapshot

Apple M4 Max · Deno 2.7.12 (aarch64-apple-darwin) · 2026-05-27.

**Throughput** — 200k rows, 16.23 MB:

| Contender           | time/iter | throughput | vs streamfu |
| ------------------- | --------- | ---------- | ----------- |
| raw Web Streams     | 54.6 ms   | ~297 MB/s  | 6.3× faster |
| streaming-iterables | 121.3 ms  | ~134 MB/s  | 2.8× faster |
| streamfu            | 342.3 ms  | ~47 MB/s   | 1×          |

**Peak memory** — 2,000,000 rows:

| Variant                     | peak RSS | shape      |
| --------------------------- | -------- | ---------- |
| raw Web Streams (streaming) | 141 MiB  | bounded    |
| streamfu (streaming)        | 195 MiB  | bounded    |
| load all into array         | 595 MiB  | grows O(n) |

## How to read this

streamfu is **not** the throughput winner. Chaining `TransformStream` stages
(`lines → ndjson → filter → map`) adds a real per-stage cost, and an in-memory
micro-ingest like this maximizes that overhead — there's no I/O latency to hide it
behind. With genuinely I/O-bound work (a `fetch()` body over the network, a file or DB
cursor), that constant per-stage cost is amortized against the wait.

What streamfu buys you is **bounded memory** (like the hand-written reader, unlike the
array) plus composability, native backpressure and the same code on every runtime — at a
constant overhead over the raw loop, not the O(n) blow-up of materializing everything.
Pick it when the dataset is large, infinite, or arriving over time; if it fits in RAM and
you just want speed, an array (or the raw loop) wins. See the README's
"When NOT to use streamfu".
