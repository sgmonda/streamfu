import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type IPredicate<T> = (chunk: T, i: number) => boolean | Promise<boolean>
type IPartitioned<T> = readonly [ReadableStream<T>, ReadableStream<T>]

/**
 * Curried form: returns a function that partitions a stream when applied later.
 * Useful inside `pipe(stream, …)` or to reuse a predicate across streams. Note
 * that `partition` is 1→2 by design, so it cannot be chained inside `pipe`.
 *
 * @example const splitByPriority = partition<Event>((e) => e.priority > 5)
 */
export function partition<T>(
  fn: IPredicate<T>,
): (readable: ReadableStream<T>) => IPartitioned<T>
/**
 * Direct form: splits a stream into two by a predicate. Each chunk is evaluated
 * **once** and routed to either `matching` (predicate truthy) or `nonMatching`
 * (falsy).
 *
 * Backpressure is shared: if one consumer is slower than the other, the
 * demultiplexer pauses upstream reads — which slows down both sides. If you
 * need fully independent rates at the cost of memory, use `branch(s, 2)` and
 * apply `filter` to each branch.
 *
 * @param readable A readable stream to partition
 * @param fn The predicate, applied once to each chunk with its index
 * @returns A `readonly [matching, nonMatching]` tuple of readable streams
 *
 * @example const [valid, invalid] = partition(records, isValid)
 * @example const [even, odd] = partition(nums, (n) => n % 2 === 0)
 */
export function partition<T>(
  readable: ReadableStream<T>,
  fn: IPredicate<T>,
): IPartitioned<T>
export function partition<T>(
  a: ReadableStream<T> | IPredicate<T>,
  b?: IPredicate<T>,
): IPartitioned<T> | ((readable: ReadableStream<T>) => IPartitioned<T>) {
  if (isReadableStream(a)) return partitionImpl(a as ReadableStream<T>, b!)
  const fn = a as IPredicate<T>
  return (readable: ReadableStream<T>) => partitionImpl(readable, fn)
}

const partitionImpl = <T>(readable: ReadableStream<T>, fn: IPredicate<T>): IPartitioned<T> => {
  const tsM = new TransformStream<T, T>()
  const tsNM = new TransformStream<T, T>()
  const wM = tsM.writable.getWriter()
  const wNM = tsNM.writable.getWriter()

  // Rejects when either output side is errored externally (e.g. a consumer
  // cancels one of the two readables). Used to interrupt a blocked read/write
  // so the demultiplexer can tear down promptly instead of waiting for the
  // next upstream chunk that may never arrive.
  const cancelSignal = new Promise<never>((_, reject) => {
    const onErr = (e: unknown) => reject(e)
    wM.closed.then(() => {}, onErr)
    wNM.closed.then(() => {}, onErr)
  })
  cancelSignal.catch(() => {})
  ;(async () => {
    const reader = readable.getReader()
    let i = 0
    try {
      while (true) {
        const r = await Promise.race([reader.read(), cancelSignal])
        if (r.done) break
        const ok = await fn(r.value, i++)
        if (ok) await Promise.race([wM.write(r.value), cancelSignal])
        else await Promise.race([wNM.write(r.value), cancelSignal])
      }
      await wM.close()
      await wNM.close()
    } catch (e) {
      await reader.cancel(e).catch(() => {})
      await wM.abort(e).catch(() => {})
      await wNM.abort(e).catch(() => {})
    } finally {
      // releaseLock is safe here: any pending reads were resolved by reader.cancel()
      // in the catch block above, and the reader is single-owned within this IIFE.
      reader.releaseLock()
    }
  })()

  return [tsM.readable, tsNM.readable] as const
}
