import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * Maps a tuple of `ReadableStream`s to the tuple of their chunk types, with `F`
 * unioned into each position (the value used to pad streams that end early).
 */
export type StreamTupleLongest<T, F> = {
  [K in keyof T]: (T[K] extends ReadableStream<infer U> ? U : never) | F
}

type ZipLongestOpts<F> = { fillValue: F }

/**
 * Combines many readables into a new one whose chunks are tuples containing one
 * item from each input. Unlike {@link zip} (which stops at the shortest input),
 * `zipLongest` runs until **every** stream is exhausted, padding the positions
 * of streams that already ended with `fillValue` (`undefined` by default).
 *
 * @param streams Readable streams to combine
 * @returns A new ReadableStream of tuples, padded with `undefined`
 *
 * @example zipLongest(a, b) // exhausted positions filled with undefined
 */
export function zipLongest<T extends readonly ReadableStream<unknown>[]>(
  ...streams: T
): ReadableStream<StreamTupleLongest<T, undefined>>
/**
 * @param args Readable streams followed by `{ fillValue }` used for padding
 * @returns A new ReadableStream of tuples, padded with `fillValue`
 *
 * @example zipLongest(a, b, { fillValue: 0 }) // exhausted positions filled with 0
 */
export function zipLongest<T extends readonly ReadableStream<unknown>[], F>(
  ...args: [...T, ZipLongestOpts<F>]
): ReadableStream<StreamTupleLongest<T, F>>
export function zipLongest(...args: unknown[]): ReadableStream<unknown> {
  const last = args[args.length - 1]
  const hasOpts = args.length > 0 && !isReadableStream(last)
  const fillValue = hasOpts ? (last as ZipLongestOpts<unknown>).fillValue : undefined
  const streams = (hasOpts ? args.slice(0, -1) : args) as ReadableStream<unknown>[]
  return zipLongestImpl(streams, fillValue)
}

const zipLongestImpl = (streams: ReadableStream<unknown>[], fillValue: unknown): ReadableStream<unknown[]> =>
  new ReadableStream<unknown[]>({
    async pull(controller) {
      const readers = streams.map((stream) => stream.getReader())
      const done = new Array(readers.length).fill(false)
      try {
        while (!done.every(Boolean)) {
          const results = await Promise.all(
            readers.map((reader, i) => (done[i] ? Promise.resolve({ done: true, value: undefined }) : reader.read())),
          )
          results.forEach((result, i) => {
            if (result.done) done[i] = true
          })
          if (done.every(Boolean)) break
          controller.enqueue(results.map((result) => (result.done ? fillValue : result.value)))
        }
        controller.close()
      } catch (e) {
        controller.error(e)
      }
    },
  })
