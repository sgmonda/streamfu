---
layout: default
title: API Reference
---

# API Reference

streamfu provides **53 functions** organized in three categories. The canonical, versioned list lives in [`STABILITY.md`](https://github.com/sgmonda/streamfu/blob/main/STABILITY.md#api-stability--v090).

> **Rule of thumb:** If it returns a `ReadableStream`, it's non-consuming. If it returns a `Promise`, it consumes the stream.

---

## Creation

Functions that create new streams from various data sources.

| Function                                        | Description                     |
| ----------------------------------------------- | ------------------------------- |
| [`createReadable(iterable)`]({{ '/api/creation' | relative_url }}#createreadable) |
| [`createWritable(fn)`]({{ '/api/creation'       | relative_url }}#createwritable) |
| [`range(min, max, step?)`]({{ '/api/creation'   | relative_url }}#range)          |
| [`words(chars, length)`]({{ '/api/creation'     | relative_url }}#words)          |
| `iterate(producer)`                             | producer-driven stream until `null` |
| `lines(stream)` / `csvLines(stream)`            | line splitting (RFC 4180-aware variant) |
| `fromEvents(target, name, opts?)`               | source from DOM/EventTarget events |
| `fromPromise(p)`                                | source from a single `Promise<T>`  |
| `fromResponse(r)`                               | source from a `fetch()` `Response` |

## Transformations (non-consuming)

These return a **new `ReadableStream`** — the original is not consumed.

| Function                                                             | Description              |
| -------------------------------------------------------------------- | ------------------------ |
| [`map(stream, ...fns)`]({{ '/api/transformations'                    | relative_url }}#map)     |
| `mapAsync(stream, fn, { concurrency, ordered })`                     | bounded-concurrency async map |
| `mapSettled(stream, fn, opts?)`                                      | per-chunk `SettledResult` tagging |
| `catchError(stream, handler)`                                        | stream-level recovery |
| [`filter(stream, fn)`]({{ '/api/transformations'                     | relative_url }}#filter)  |
| [`flat(stream, depth?)`]({{ '/api/transformations'                   | relative_url }}#flat)    |
| [`flatMap(stream, fn)`]({{ '/api/transformations'                    | relative_url }}#flatmap) |
| [`slice(stream, start, end?)`]({{ '/api/transformations'             | relative_url }}#slice)   |
| [`splice(stream, start, count, ...items)`]({{ '/api/transformations' | relative_url }}#splice)  |
| `take(stream, n)` / `drop(stream, n)`                                | array-style aliases of slice |
| `tap(stream, fn)`                                                    | side-effect mid-pipe (chunks unchanged) |
| `batch(stream, size)`                                                | group consecutive chunks into arrays |
| `scan(stream, fn, init)`                                             | reduce with intermediate emissions |
| `unique(stream, keyFn?)` / `uniqueConsecutive(stream, keyFn?)`       | Set-based vs O(1) consecutive dedup |
| `partition(stream, predicate)`                                       | split into `[matching, nonMatching]` |
| `groupConsecutive(stream, keyFn)`                                    | streaming grouping by key |
| `ndjson(stream)` / `csv(stream, opts?)`                              | parsers (NDJSON, RFC 4180) |
| `delay/throttle/debounce/bufferTime(stream, ms)`                     | time-based operators |
| `inspect(stream, label?)` *(experimental)*                           | debug-only logger passthrough |
| [`concat(...streams \| factories \| promises)`]({{ '/api/transformations' | relative_url }}#concat)  |
| [`zip(...streams)`]({{ '/api/transformations'                        | relative_url }}#zip)     |
| `zipLongest(...streams, { fillValue })`                              | zip padding short streams |
| `merge(...streams)`                                                  | interleave by arrival time |
| [`pipe(stream, ...fns)`]({{ '/api/transformations'                   | relative_url }}#pipe)    |
| [`branch(stream, n, { maxBuffer? })`]({{ '/api/transformations'      | relative_url }}#branch)  |

## Consumers (consuming)

These **consume the stream** and return a `Promise` — it cannot be reused afterward. Use [`branch()`]({{ '/api/transformations' | relative_url }}#branch) first if you need to consume a stream multiple times.

| Function                                         | Description               |
| ------------------------------------------------ | ------------------------- |
| [`reduce(stream, fn[, init])`]({{ '/api/consumers' | relative_url }}#reduce)   |
| [`list(stream)`]({{ '/api/consumers'             | relative_url }}#list)     |
| [`at(stream, index)`]({{ '/api/consumers'        | relative_url }}#at)       |
| [`some(stream, fn)`]({{ '/api/consumers'         | relative_url }}#some)     |
| [`every(stream, fn)`]({{ '/api/consumers'        | relative_url }}#every)    |
| `find(stream, fn)`                               | first chunk matching the predicate |
| `count(stream)`                                  | number of chunks |
| `toBuffer(stream)`                               | concatenate to a single `Uint8Array` |
| `groupBy(stream, keyFn)`                         | eager grouping → `Map<K, T[]>` |
| [`forEach(stream, fn)`]({{ '/api/consumers'      | relative_url }}#foreach)  |
| [`includes(stream, value)`]({{ '/api/consumers'  | relative_url }}#includes) |
| [`indexOf(stream, value)`]({{ '/api/consumers'   | relative_url }}#indexof)  |
| [`join(stream, separator?)`]({{ '/api/consumers' | relative_url }}#join)    |
| [`pipeTo(stream, ...fns, sink)`]({{ '/api/consumers' | relative_url }}#pipeto) |
