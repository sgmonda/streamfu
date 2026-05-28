import { ReadableStream } from "./system/stream.ts"

/**
 * A `concat` source: a stream, a promise of a stream, or a factory returning
 * either. Factories are the only form that defers creation — the function is
 * invoked (and any fetch it triggers fired) only when the previous source is
 * drained. A plain promise is consumed in order but created eagerly.
 */
export type ConcatSource<T> =
  | ReadableStream<T>
  | Promise<ReadableStream<T>>
  | (() => ReadableStream<T> | Promise<ReadableStream<T>>)

const resolveSource = <T>(source: ConcatSource<T>): Promise<ReadableStream<T>> =>
  Promise.resolve(typeof source === "function" ? source() : source)

/**
 * Concatenates multiple readable sources into a single stream, in order.
 *
 * Pulls from each source lazily and respects consumer backpressure: a source
 * is only opened when the previous one is fully drained, and never opened at
 * all if the consumer stops early (e.g. via `slice` or `take`).
 *
 * Each source may be a stream, a `Promise<ReadableStream>`, or a factory
 * `() => ReadableStream | Promise<ReadableStream>`. Use a factory to defer
 * creating a source (e.g. fetching the next page of an API) until the consumer
 * actually reaches it.
 *
 * @param sources Streams, promises, or factories to concatenate
 * @returns A new readable stream with all the chunks from the input sources
 *
 * @example const concatenated = concat(readable1, readable2, readable3)
 * @example const pages = concat(() => fetchPage(0), () => fetchPage(1))
 */
export const concat = <T>(...sources: ConcatSource<T>[]): ReadableStream<T> => {
  let cursor = 0
  let reader: ReadableStreamDefaultReader<T> | null = null
  return new ReadableStream<T>({
    async pull(controller) {
      try {
        while (cursor < sources.length) {
          if (!reader) reader = (await resolveSource(sources[cursor])).getReader()
          const { done, value } = await reader.read()
          if (!done) {
            controller.enqueue(value)
            return
          }
          reader.releaseLock()
          reader = null
          cursor++
        }
        controller.close()
      } catch (e) {
        controller.error(e)
      }
    },
    async cancel(reason) {
      if (reader) {
        await reader.cancel(reason)
        reader.releaseLock()
        reader = null
      }
    },
  })
}
