import { TransformStream } from "./system/stream.ts"

type IPredicate<T> = (chunk: T, i: number) => boolean | Promise<boolean>

/**
 * Splits a stream into two by a predicate. Each chunk is evaluated **once** and
 * routed to either `matching` (predicate truthy) or `nonMatching` (falsy).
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
): readonly [ReadableStream<T>, ReadableStream<T>] {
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
      try {
        reader.releaseLock()
      } catch {
        // reader may be released already or have a pending read; nothing to do.
      }
    }
  })()

  return [tsM.readable, tsNM.readable] as const
}
