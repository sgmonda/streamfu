# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.9.3] - 2026-12-18

Maintenance release. No changes to the library's code or API.

### Security

- Bump `json` in the docs site from 2.18.1 to 2.18.5 ([CVE-2026-33210](https://github.com/advisories/GHSA-3m6g-2423-7cp3)), plus `addressable` from 2.8.8 to 2.10.0. Only used for local builds of the documentation; the library does not depend on them. (`docs/Gemfile.lock`)

## [0.9.2] - 2026-12-17

Maintenance release. No changes to the library's code or API.

### Security

- Bump the dev-only `vite` in the Cloudflare Workers example from 6.4.1 to 7.3.8 ([CVE-2026-140097](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)). The published package never included it. (`examples/cloudflare-workers/package-lock.json`)

## [0.9.1] - 2026-05-28

Polish release closing the v0.9.0 code-review tail ([#12](https://github.com/sgmonda/streamfu/issues/12)). All changes are non-breaking.

### Changed

- **`mapAsync` / `mapSettled` cancel semantics** — calling `.cancel()` on the downstream readable **without a reason** now closes the stream cleanly, per WHATWG. Previously it surfaced a synthetic `Error("asyncPool: cancelled")` through `controller.error`, polluting downstream stack traces. Cancel **with** a reason is unchanged. (`src/system/asyncPool.ts`)
- `reduce` no longer uses `arguments.length` to detect the seed — uses a module-local `Symbol` sentinel so refactoring the implementation into an arrow can't silently break overload dispatch. Public overloads unchanged. (`src/reduce.ts`)

### Fixed

- `pipe`'s `isTransformStream` guard could be fooled by a plain object literal `{ readable, writable }`. Now verifies that `readable.getReader` and `writable.getWriter` are functions — cross-realm-safe, no `instanceof`. (`src/pipe.ts`)
- `pipeTo` cast clearly reflects its rest-spread shape (`[head, ...rest]`) instead of the misleading "tuple of one" form. Type-only fix. (`src/pipeTo.ts`)

### Performance

- `ndjson` skips `buffer.slice(0)` when the incoming chunk contains no `\n` — avoids an identical-string allocation per line-poor chunk. (`src/ndjson.ts`)

### Internal

- New type-level test pinning the `map` variadic-fallback contract to `ReadableStream<unknown>`. (`src/map.types.test.ts`)
- CI: bump `actions/checkout`, `actions/setup-node`, `actions/cache` to `@v5` (Node.js 24). (`.github/workflows/`)

## [0.9.0] - 2026-05-28

This release closes the entire post-v0.8.0 meta-plan: it triples the operator surface, freezes the API contract in [`STABILITY.md`](./STABILITY.md), publishes a benchmark suite, and adds a real-browser test suite. The release is non-breaking — every existing import keeps working.

### Added

#### New operators

- **`mapAsync(stream, fn, { concurrency, ordered })`** — async map with bounded concurrency and order preservation (default `concurrency: 10`, `ordered: true`). Backpressure preserved end-to-end. Errors abort the stream.
- **`mapSettled(stream, fn, { concurrency, ordered })`** — like `mapAsync` but each chunk produces a tagged `SettledResult` (`{ status: "fulfilled" | "rejected", … }`). The stream never errors due to a failing `fn`.
- **`catchError(stream, handler)`** — stream-level recovery: `handler(error)` may return a fallback chunk, return `undefined` to close silently, or rethrow.
- **`scan(stream, fn, init)`** — emits the accumulator after each chunk (count-preserving). Companion to `reduce`.
- **`find(stream, fn)`** — first-match consumer (symmetric to `indexOf`).
- **`partition(stream, predicate)`** → `[matching, nonMatching]` — single-evaluation split.
- **`groupBy(stream, keyFn)`** → `Promise<Map<K, T[]>>` — eager grouping (in-memory).
- **`groupConsecutive(stream, keyFn)`** — streaming grouping for run-length data.
- **`unique(stream, keyFn?)`** — Set-based dedup with optional key function.
- **`uniqueConsecutive(stream, keyFn?)`** — O(1) dedup of consecutive runs.
- **`ndjson(stream)`** — fused NDJSON parser (decode + split + BOM-strip + `JSON.parse` in a single `TransformStream`). Reports failures with `NdjsonParseError` carrying the 1-indexed line and raw content.
- **`csv(stream, opts?)`** — RFC 4180 CSV parser: auto-header, explicit `header: [...] as const` (typed keys), or arrays mode. Reports failures with `CsvParseError` (line, column, expected/actual cardinality).
- **`inspect(stream, label?)`** _(experimental)_ — debug operator: logs every chunk with `[label] #N @t.tms value` and forwards untouched. Default sink is `console.error`. Format is not part of the frozen surface.
- **`delay(stream, ms)`**, **`throttle(stream, ms)`** (leading edge), **`debounce(stream, ms)`** (trailing edge), **`bufferTime(stream, ms)`** — time-based operators. Scope approved in `STABILITY.md`: no Subjects, schedulers, hot/cold streams, or multicast.
- **`zipLongest(...streams, { fillValue })`** — variant of `zip` that pads short streams with `fillValue` instead of stopping at the shortest.
- **`pipeTo(readable, ...transforms, writable)`** — terminal consumer with optional intermediate transforms (variadic, up to 9 with full inference + recursive catch-all).
- **`fromEvents(target, eventName, opts?)`** — source from DOM/EventTarget events.
- **`fromPromise(promise)`** — source from a single `Promise<T>`.
- **`fromResponse(response)`** — source from `fetch()` `Response`. Errors with `FromResponseError`.

#### Architecture & policy

- **[`STABILITY.md`](./STABILITY.md)** — versioning policy (stricter than standard pre-1.0: patches **never** break), API stability table, deprecation policy, v1.0 exit criteria.
- **[`RECIPES.md`](./RECIPES.md)** — copy-paste workflows: NDJSON ingest, large-CSV aggregation, SSE, WebSocket, fetch streaming, S3/R2 transfer.
- **In-browser playground** at [`docs/playground.html`](./docs/playground.html) — runs the project's own source (not esm.sh), with syntax highlighting.
- **`benchmarks/`** — throughput (NDJSON vs raw vs `streaming-iterables`), peak memory, concurrency (`mapAsync` vs serial vs `Promise.all`), stage overhead. Methodology documented in [`benchmarks/README.md`](./benchmarks/README.md).

#### Tests

- **`examples/web/`** — real-browser test suite via Astral (headless Chrome on Deno). Verifies `createReadable`/`range`/`ndjson`/`bufferTime` in a real browser, not a simulated DOM.
- **Type-level tests**: `src/*.types.test.ts` for `map`, `pipe`, `pipeTo`, `createReadable`, `createWritable`, and `StreamTuple`/`StreamReducer`/etc.

#### Public types

- Renamed and exported: `StreamTransformer<A, B>`, `StreamPipeFn<A, B>`, `StreamReducer<T, A>`, `StreamTuple<T>`, `CreateWritableOptions<T>`.
- `ConcatSource<T>` for `concat`'s lazy-factory mode.
- `SettledResult<A, B, E>` for `mapSettled`.

### Changed

#### Curried form on every non-consuming operator

Every non-consuming operator now supports both `op(stream, …args)` and the curried `op(…args)` → `(stream) => stream`. Applies to `map`, `mapAsync`, `mapSettled`, `catchError`, `filter`, `flat`, `flatMap`, `slice`, `splice`, `take`, `drop`, `tap`, `batch`, `partition`, `groupConsecutive`, `unique`, `uniqueConsecutive`, `scan`, `ndjson`, `csv`, `delay`, `throttle`, `debounce`, `bufferTime`, `inspect`. Unlocks `pipe(stream, filter(p), map(f))` instead of `pipe(stream, (s) => filter(s, p), (s) => map(s, f))`.

#### Variadic + recursive type inference

`map(…fns)` and `pipe(…fns)` now support up to 9 chained transforms with full per-position inference, plus a recursive catch-all overload (`MapChainEnd`/`PipeChainEnd`) that preserves typing for 10+ transforms.

#### Operator improvements

- **`branch(stream, n, { maxBuffer })`** — bounded-buffer mode closes the latent memory footgun of `tee()`. Without `maxBuffer` the behavior is the previous (unbounded) one.
- **`reduce(stream, fn)`** — overload without `initialValue` (mirrors `Array.prototype.reduce`). Empty stream rejects with `TypeError`.
- **`createReadable`** — typed overloads for `Iterable<T>`, `AsyncIterable<T>` and `string`, plus a feature-detected fallback for runtimes that don't ship `ReadableStream.from()` (see _Fixed_ below).
- **`createWritable({ write, close?, abort?, highWaterMark? })`** — config-object overload exposes `close`/`abort` hooks and `highWaterMark`. The original `createWritable(fn)` keeps working.
- **`concat`** — now accepts `Promise<ReadableStream>` and factories `() => ReadableStream | Promise<ReadableStream>`. Lazy factories are only invoked when the previous source is fully drained.
- **`zip`** — refactored to pull-based: one tuple per `pull` (respects `desiredSize`), readers opened lazily, `cancel(reason)` propagates to every upstream reader and releases the lock.
- **`ndjson`** — line-splitting and `JSON.parse` fused into a single `TransformStream` (one stage removed from the canonical pipeline).

#### Architecture rule

- **Composition cost is per-stage**: documented under README's _Performance_ section and as a design rule in `CLAUDE.md`. Future operators that internally compose 2+ `TransformStream` must justify why they cannot be fused (precedent: `ndjson`).

#### Docs

- README rewritten to lead with the multi-runtime paradigm (Deno/Node/Bun/Web/Cloudflare).
- New sections: _When NOT to use streamfu_, _Composing for throughput_, _How streamfu compares_ (vs `streaming-iterables` and RxJS), _Recipes_.
- Bundle-size badge added.
- `sideEffects: false` declared for tree-shaking.

### Fixed

- **`createReadable`** and **`range`** crashed in every browser. The previous implementation used `ReadableStream.from()` for `PLATFORM.WEB`, but no browser ships that API as of 2026. Feature-detect and fall back to the existing `readableStreamFrom` polyfill. Streams from native browser APIs (`response.body`, `Blob.stream()`, …) already worked; only the _creation_ side from iterables/strings was affected. A real-browser test (`examples/web/web.test.ts`, D.9) prevents regression.

### Notes

- **Backward compatibility**: every existing v0.8.x import keeps working. All changes are either additive (new operators, new overloads, curried alternatives) or internal refactors that preserve observable behavior.
- **Coverage**: 100% branch / function / line across `src/` (excluding `src/system/`).
- **Carry-over polish** for v0.9.1 tracked in [#12](https://github.com/sgmonda/streamfu/issues/12).

## [0.8.0] - 2026-05-19

### Added

- **`tap(stream, fn)`** — run a side-effect per chunk (with `(chunk, i)`) and forward chunks unchanged. Async effects are awaited before the next chunk; thrown errors propagate.
- **`count(stream)`** — consumer that resolves to the number of chunks.
- **`take(stream, n)`** / **`drop(stream, n)`** — array-style aliases for `slice(s, 0, n)` and `slice(s, n)`.
- **`batch(stream, size)`** — group consecutive chunks into arrays of `size` (last batch may be smaller). Validates `size` is a positive integer.
- **`merge(...streams)`** — interleave multiple streams by chunk arrival time, unlike `concat` (sequential) and `zip` (positional).
- **`lines(stream)`** / **`csvLines(stream)`** — split text or byte streams into lines. `csvLines` preserves `\n` inside double-quoted fields per RFC 4180.
- **`toBuffer(stream)`** — consumer that concatenates `Uint8Array | string` chunks into a single `Uint8Array` (UTF-8 for strings). In Node, the result is usable as a `Buffer` directly.
- **`iterate(producer)`** — generator that calls `producer(i)` until it returns `null`. Useful for paginated APIs and dynamic stop conditions.
- **Per-module subpath exports** (`@sgmonda/streamfu/map`, `/filter`, ...) for both JSR and npm. Helps `moduleResolution: node10` consumers import only what they use.
- **README**: documents new operators, adds a "Working with Node streams" section covering `Readable.toWeb()`, the `safeQueryRunner` pattern, and an end-to-end CSV example.
- Property-based equivalence tests against `Array.prototype` for `map`, `filter`, `reduce`, `concat`, `take`, `drop`, `count` via `fast-check`.
- Node integration test that streams a 50k-line NDJSON file through `Readable.toWeb` + `lines` + `map` + `tap` + `filter`.

### Changed

- **`filter(stream, fn)`** now passes the chunk index as the second argument: `(chunk, i) => boolean`. Backwards compatible — predicates that ignore the second argument keep working.
- **`pipe(stream, ...steps)`** now accepts `TransformStream` instances as steps, mixed freely with functions. Lets you drop one-liner wrappers like `(r) => r.pipeThrough(t)`.
- **`slice(stream, start, end)`** rewritten to use absolute indices. Fixes a latent edge case where `slice(s, 0, 0)` returned the first chunk instead of an empty stream; also covers `end === start` mid-stream and `end < start`.

### Removed

- **Node 16 support.** `system/stream.ts` now reads `globalThis.{ReadableStream,WritableStream,TransformStream}` instead of `require("node:stream/web")`. Node 18+ is the minimum (Node 16 has been EOL since September 2023). The change unblocks importing streamfu from a Node ESM consumer; the previous build embedded a literal `require` that the ESM emit could not load.

## [0.7.2] - 2026-05-19

### Fixed

- **map()**: chained transformers now receive the same chunk index for the same chunk. Previously the index was incremented per transformer invocation, so `map(s, fn1, fn2, fn3)` over 5 chunks made `fn1` see indices `[0, 3, 6, 9, 12]` instead of `[0, 1, 2, 3, 4]`.
- **splice()**: insert-only calls (`replaced === 0`) and calls with `start` beyond the stream length now correctly insert the new items, matching `Array.prototype.splice`. Previously the items were silently dropped.
- **concat()**: respects consumer backpressure. Earlier the first `pull()` drained every source stream eagerly, so combining `concat` with `slice()`, `take()`, or any early-terminating operator wastefully read sources the consumer never asked for. Later sources are now opened only when the previous one is drained, and not at all if the consumer stops first.

## [0.7.1] - 2026-05-12

### Changed

- npm package now ships a **dual CJS + ESM** build with classic `main`/`types` fields. Resolves consumption in Node.js projects using `"module": "commonjs"` and `"moduleResolution": "node10"` without requiring any `tsconfig.json` changes.
- npm publishing migrated to **Trusted Publishing (OIDC)** with provenance attestations. No long-lived `NPM_TOKEN` required.

## [0.7.0] - 2026-04-01

### Added

- `join()` consumer function — joins all stream elements into a string with a configurable separator, like `Array.prototype.join`

## [0.6.0] - 2026-04-01

### Fixed

- **range()**: Infinite loop when `step` is 0 now throws `RangeError`
- **list()**: O(n^2) performance caused by spread operator, now uses `push()` for O(n)
- **map(), filter()**: Silent error swallowing via `.catch(() => {})` replaced with `pipeThrough()`

### Changed

- `filter.ts`, `flat.ts`, `slice.ts`, `splice.ts` now import `TransformStream` explicitly from `system/stream.ts` for cross-runtime consistency
- Standardized piping pattern across all transform operations to use `pipeThrough()`

### Added

- Error propagation tests for `concat`, `zip`, `branch`, `pipe`, `every`, `some`
- Input validation test for `range(step=0)`

## [0.5.6] - 2025-12-06

### Added

- Better `branch()` tests

## [0.5.5] - 2025-12-06

### Added

- CONTRIBUTING.md and CODE_OF_CONDUCT.md
- Documentation website with new design and logo animation
- CI pipeline for building and publishing to npm

### Fixed

- Homepage link in package metadata

## [0.5.4] - 2025-12-06

### Added

- Documentation website via GitHub Pages

## [0.5.3] - 2025-12-05

### Added

- `forEach()` function
- Better type inference for `map()` and `pipe()` (up to 9 chained transforms)
- Cloudflare Workers runtime support
- Bun runtime support
- `branch()` function for splitting streams
- Error handling improvements with `controller.error()` propagation
- JSDoc documentation for all public functions
- Auto-release via CI on version bump
