import { ReadableStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

const validateMs = (ms: number): void => {
  if (!Number.isInteger(ms) || ms < 1) {
    throw new RangeError(`bufferTime ms must be a positive integer, got ${ms}`)
  }
}

/**
 * Curried form: returns a function that buffers a stream by time when applied
 * later. `ms` is validated at curry time, so callers see `RangeError` immediately.
 *
 * @throws RangeError if `ms` is not a positive integer
 * @example pipe(stream, bufferTime(1000))
 */
export function bufferTime<T>(ms: number): (readable: ReadableStream<T>) => ReadableStream<T[]>
/**
 * Direct form: groups chunks into arrays, emitting one array per `ms`-long
 * window. Empty windows are skipped (no `[]` is emitted while the stream is
 * idle). When the upstream closes, any buffered chunks are emitted as a final
 * (possibly smaller) array.
 *
 * Like `throttle` and `debounce`, this operator **drains the upstream eagerly**
 * to fill the time window, so it does not apply backpressure.
 *
 * @param readable The readable stream to buffer
 * @param ms The window length, in milliseconds (> 0)
 * @returns A new readable stream of arrays, one per non-empty window
 * @throws RangeError if `ms` is not a positive integer
 *
 * @example bufferTime(logLines, 1000) // emit the lines collected each second
 */
export function bufferTime<T>(readable: ReadableStream<T>, ms: number): ReadableStream<T[]>
export function bufferTime<T>(
  a: ReadableStream<T> | number,
  b?: number,
): ReadableStream<T[]> | ((readable: ReadableStream<T>) => ReadableStream<T[]>) {
  if (isReadableStream(a)) return bufferTimeImpl(a as ReadableStream<T>, b!)
  const ms = a as number
  validateMs(ms)
  return (readable: ReadableStream<T>) => bufferTimeImpl(readable, ms)
}

const bufferTimeImpl = <T>(readable: ReadableStream<T>, ms: number): ReadableStream<T[]> => {
  validateMs(ms)
  const reader = readable.getReader()
  let buffer: T[] = []
  let stopped = false
  return new ReadableStream<T[]>({
    start: async (controller) => {
      const timer = setInterval(() => {
        if (buffer.length > 0) {
          controller.enqueue(buffer)
          buffer = []
        }
      }, ms)
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer.push(value)
        }
        if (buffer.length > 0 && !stopped) controller.enqueue(buffer)
        if (!stopped) controller.close()
      } catch (e) {
        controller.error(e)
      } finally {
        clearInterval(timer)
      }
    },
    cancel: (reason) => {
      stopped = true
      return reader.cancel(reason)
    },
  })
}
