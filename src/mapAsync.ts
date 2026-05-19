import { ReadableStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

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

  const reader = readable.getReader()
  let nextInputIndex = 0
  let nextEmitIndex = 0
  let feedDone = false
  let firstError: { reason: unknown } | null = null
  // A "slot" is occupied from the moment a task launches until its result is
  // emitted downstream (or it errors). This bounds in-memory state — including
  // results buffered for head-of-line ordering — to at most `concurrency`.
  let inflightTasks = 0
  let bufferedResults = 0
  const occupied = (): number => inflightTasks + bufferedResults
  const pendingResults = new Map<number, B>()
  const unorderedQueue: B[] = []

  // Simple notify/wait: any coroutine awaiting `waiter` wakes up when notify() fires.
  let signal: () => void = () => {}
  let waiter: Promise<void> = new Promise((r) => {
    signal = r
  })
  const notify = (): void => {
    const s = signal
    waiter = new Promise<void>((r) => {
      signal = r
    })
    s()
  }

  const launchTask = (chunk: A): void => {
    const i = nextInputIndex++
    inflightTasks++
    ;(async () => {
      try {
        const result = await fn(chunk, i)
        if (firstError) return
        if (ordered) pendingResults.set(i, result)
        else unorderedQueue.push(result)
        bufferedResults++
      } catch (e) {
        if (!firstError) firstError = { reason: e }
      } finally {
        inflightTasks--
        notify()
      }
    })()
  }

  const feed = async (): Promise<void> => {
    while (!firstError && !feedDone) {
      while (!firstError && occupied() >= concurrency) {
        await waiter
      }
      if (firstError) return
      let chunk: A
      try {
        const r = await reader.read()
        if (r.done) {
          feedDone = true
          notify()
          return
        }
        chunk = r.value
      } catch (e) {
        if (!firstError) firstError = { reason: e }
        feedDone = true
        notify()
        return
      }
      launchTask(chunk)
      notify()
    }
  }

  feed()

  return new ReadableStream<B>({
    pull: async (controller) => {
      while (true) {
        if (firstError) {
          const reason = firstError.reason
          await reader.cancel(reason).catch(() => {})
          controller.error(reason)
          return
        }
        if (ordered) {
          if (pendingResults.has(nextEmitIndex)) {
            const v = pendingResults.get(nextEmitIndex)!
            pendingResults.delete(nextEmitIndex)
            nextEmitIndex++
            bufferedResults--
            controller.enqueue(v)
            notify()
            return
          }
        } else {
          if (unorderedQueue.length > 0) {
            const v = unorderedQueue.shift()!
            bufferedResults--
            controller.enqueue(v)
            notify()
            return
          }
        }
        if (feedDone && inflightTasks === 0 && bufferedResults === 0) {
          controller.close()
          return
        }
        await waiter
      }
    },
    cancel: async (reason) => {
      if (!firstError) firstError = { reason: reason ?? new Error("mapAsync: cancelled") }
      feedDone = true
      notify()
      await reader.cancel(reason).catch(() => {})
    },
  })
}
