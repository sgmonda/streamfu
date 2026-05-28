export type StreamTuple<T> = { [K in keyof T]: T[K] extends ReadableStream<infer U> ? U : never }

/**
 * Combines many readables into a new one whose chunks are tuples
 * containing one item from each input readable.
 * Shortest stream will determine the output stream length.
 *
 * @param readables Readable streams to get chunks from
 * @returns A new ReadableStream of tuples
 *
 * @example const tuples = zip(readable1, readable2, readable3)
 */
export function zip<T extends readonly ReadableStream<unknown>[]>(
  ...readables: T
): ReadableStream<StreamTuple<T>> {
  let readers: ReadableStreamDefaultReader[] | null = null
  return new ReadableStream<StreamTuple<T>>({
    async pull(controller) {
      if (!readers) readers = readables.map((s) => s.getReader())
      const results = await Promise.all(readers.map((r) => r.read()))
      if (!results.length || results.some(({ done }) => done)) {
        controller.close()
        return
      }
      controller.enqueue(results.map(({ value }) => value) as StreamTuple<T>)
    },
    async cancel(reason) {
      if (!readers) return
      await Promise.all(readers.map(async (r) => {
        await r.cancel(reason).catch(() => {})
        r.releaseLock()
      }))
    },
  })
}
