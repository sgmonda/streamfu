import { isReadableStream } from "./system/isReadableStream.ts"
import { runAsyncPool } from "./system/asyncPool.ts"

type IAsyncTransformer<A, B> = (chunk: A, i: number) => B | Promise<B>

export interface IMapAsyncOpts {
  concurrency?: number
  ordered?: boolean
}

const DEFAULT_CONCURRENCY = 10
const DEFAULT_ORDERED = true

/**
 * Curried form: returns a function that applies `mapAsync` when given a stream.
 * `opts.concurrency` is validated when `mapAsync(fn, opts)` is called (eagerly),
 * not when the resulting function is applied to a stream.
 *
 * @example pipe(ids, mapAsync(fetchUser, { concurrency: 10 }))
 * @throws RangeError if `concurrency` is not a positive integer
 */
export function mapAsync<A, B>(
  fn: IAsyncTransformer<A, B>,
  opts?: IMapAsyncOpts,
): (readable: ReadableStream<A>) => ReadableStream<B>
/**
 * Direct form: transforms each chunk with `fn`, running up to `concurrency`
 * async tasks in flight. With `ordered: true` (default) output preserves input
 * order; with `ordered: false` chunks are emitted as their task completes.
 *
 * Backpressure is preserved end-to-end: the upstream is only read when a pool
 * slot is free, and the downstream's `desiredSize` gates emission.
 *
 * On the first task error, the resulting stream errors with that reason and
 * the upstream reader is cancelled. Tasks already in flight keep running but
 * their results are discarded.
 *
 * @param readable The input stream
 * @param fn Async transform from A to B
 * @param opts.concurrency Max tasks in flight (default 10). Must be a positive integer.
 * @param opts.ordered Preserve input order (default true). When false, chunks are emitted as completed.
 * @returns A readable stream of transformed chunks
 * @throws RangeError if `concurrency` is not a positive integer
 *
 * @example const users = mapAsync(ids, (id) => fetch(`/users/${id}`).then((r) => r.json()))
 * @example const enriched = mapAsync(rows, enrich, { concurrency: 5, ordered: false })
 */
export function mapAsync<A, B>(
  readable: ReadableStream<A>,
  fn: IAsyncTransformer<A, B>,
  opts?: IMapAsyncOpts,
): ReadableStream<B>
export function mapAsync<A, B>(
  a: ReadableStream<A> | IAsyncTransformer<A, B>,
  b?: IAsyncTransformer<A, B> | IMapAsyncOpts,
  c?: IMapAsyncOpts,
): ReadableStream<B> | ((readable: ReadableStream<A>) => ReadableStream<B>) {
  if (isReadableStream(a)) {
    const fn = b as IAsyncTransformer<A, B>
    const opts = c
    return mapAsyncImpl(a as ReadableStream<A>, fn, opts)
  }
  const fn = a as IAsyncTransformer<A, B>
  const opts = b as IMapAsyncOpts | undefined
  validateOpts(opts)
  return (readable: ReadableStream<A>) => mapAsyncImpl(readable, fn, opts)
}

const validateOpts = (opts: IMapAsyncOpts | undefined): void => {
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`mapAsync concurrency must be a positive integer, got ${concurrency}`)
  }
}

const mapAsyncImpl = <A, B>(
  readable: ReadableStream<A>,
  fn: IAsyncTransformer<A, B>,
  opts: IMapAsyncOpts | undefined,
): ReadableStream<B> => {
  validateOpts(opts)
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY
  const ordered = opts?.ordered ?? DEFAULT_ORDERED
  return runAsyncPool<A, B>(
    readable,
    async (chunk, i) => {
      try {
        const value = await fn(chunk, i)
        return { kind: "emit", value }
      } catch (e) {
        return { kind: "error", error: e }
      }
    },
    { concurrency, ordered },
  )
}
