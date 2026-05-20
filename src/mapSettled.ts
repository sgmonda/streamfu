import { isReadableStream } from "./system/isReadableStream.ts"
import { runAsyncPool } from "./system/asyncPool.ts"

type IAsyncTransformer<A, B> = (chunk: A, i: number) => B | Promise<B>

export type SettledFulfilled<A, B> = {
  status: "fulfilled"
  value: B
  chunk: A
  index: number
}

export type SettledRejected<A, E = unknown> = {
  status: "rejected"
  reason: E
  chunk: A
  index: number
}

export type SettledResult<A, B, E = unknown> = SettledFulfilled<A, B> | SettledRejected<A, E>

export interface IMapSettledOpts {
  concurrency?: number
  ordered?: boolean
}

const DEFAULT_CONCURRENCY = 10
const DEFAULT_ORDERED = true

/**
 * Curried form: returns a function that applies `mapSettled` when given a stream.
 * `opts.concurrency` is validated eagerly when `mapSettled(fn, opts)` is called.
 *
 * @example pipe(lines, mapSettled(JSON.parse))
 * @throws RangeError if `concurrency` is not a positive integer
 */
export function mapSettled<A, B>(
  fn: IAsyncTransformer<A, B>,
  opts?: IMapSettledOpts,
): (readable: ReadableStream<A>) => ReadableStream<SettledResult<A, B>>
/**
 * Direct form: like `mapAsync`, but instead of aborting the stream on the first
 * error, every chunk produces a tagged `SettledResult` — either
 * `{ status: "fulfilled", value, chunk, index }` or
 * `{ status: "rejected", reason, chunk, index }`. The stream **never** errors
 * because of a failing `fn` (errors from the upstream itself still propagate).
 *
 * Useful for per-chunk error recovery in I/O pipelines (flaky fetches, parsing
 * inputs that may contain malformed records) where you want to keep the good
 * results and observe the bad ones rather than failing the whole job.
 *
 * Defaults match `mapAsync`: `concurrency: 10`, `ordered: true`. Backpressure
 * is preserved the same way — total in-memory state is bounded by `concurrency`.
 *
 * @param readable The input stream
 * @param fn Async transform from A to B; may throw or reject
 * @param opts.concurrency Max tasks in flight (default 10). Must be a positive integer.
 * @param opts.ordered Preserve input order (default true). When false, results are emitted as completed.
 * @returns A readable stream of `SettledResult<A, B>`
 * @throws RangeError if `concurrency` is not a positive integer
 *
 * @example
 * const tagged = mapSettled(lines, (line) => JSON.parse(line))
 * for await (const r of tagged) {
 *   if (r.status === "fulfilled") use(r.value)
 *   else log(`line ${r.index} failed: ${r.reason}`, r.chunk)
 * }
 */
export function mapSettled<A, B>(
  readable: ReadableStream<A>,
  fn: IAsyncTransformer<A, B>,
  opts?: IMapSettledOpts,
): ReadableStream<SettledResult<A, B>>
export function mapSettled<A, B>(
  a: ReadableStream<A> | IAsyncTransformer<A, B>,
  b?: IAsyncTransformer<A, B> | IMapSettledOpts,
  c?: IMapSettledOpts,
):
  | ReadableStream<SettledResult<A, B>>
  | ((readable: ReadableStream<A>) => ReadableStream<SettledResult<A, B>>) {
  if (isReadableStream(a)) {
    const fn = b as IAsyncTransformer<A, B>
    const opts = c
    return mapSettledImpl(a as ReadableStream<A>, fn, opts)
  }
  const fn = a as IAsyncTransformer<A, B>
  const opts = b as IMapSettledOpts | undefined
  validateOpts(opts)
  return (readable: ReadableStream<A>) => mapSettledImpl(readable, fn, opts)
}

const validateOpts = (opts: IMapSettledOpts | undefined): void => {
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`mapSettled concurrency must be a positive integer, got ${concurrency}`)
  }
}

const mapSettledImpl = <A, B>(
  readable: ReadableStream<A>,
  fn: IAsyncTransformer<A, B>,
  opts: IMapSettledOpts | undefined,
): ReadableStream<SettledResult<A, B>> => {
  validateOpts(opts)
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY
  const ordered = opts?.ordered ?? DEFAULT_ORDERED
  return runAsyncPool<A, SettledResult<A, B>>(
    readable,
    async (chunk, index) => {
      try {
        const value = await fn(chunk, index)
        return { kind: "emit", value: { status: "fulfilled", value, chunk, index } }
      } catch (e) {
        return { kind: "emit", value: { status: "rejected", reason: e, chunk, index } }
      }
    },
    { concurrency, ordered },
  )
}
