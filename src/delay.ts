import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

const validateMs = (ms: number): void => {
  if (!Number.isInteger(ms) || ms < 0) {
    throw new RangeError(`delay ms must be a non-negative integer, got ${ms}`)
  }
}

/**
 * Curried form: returns a function that delays a stream when applied later.
 * `ms` is validated at curry time, so callers see `RangeError` immediately.
 *
 * @throws RangeError if `ms` is not a non-negative integer
 * @example pipe(stream, delay(200))
 */
export function delay<T>(ms: number): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: time-shifts a stream, emitting each chunk `ms` milliseconds
 * after it was received. Order is preserved and backpressure is respected —
 * the next chunk is not pulled until the current one has been emitted.
 *
 * Useful for spacing out retries, rate-limiting a producer, or simulating
 * latency. Cancelling the result clears any pending timer.
 *
 * @param readable The readable stream to delay
 * @param ms The delay applied to each chunk, in milliseconds (>= 0)
 * @returns A new readable stream that emits the same chunks, each delayed by `ms`
 * @throws RangeError if `ms` is not a non-negative integer
 *
 * @example delay(stream, 1000) // each chunk emitted one second after arrival
 */
export function delay<T>(readable: ReadableStream<T>, ms: number): ReadableStream<T>
export function delay<T>(
  a: ReadableStream<T> | number,
  b?: number,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return delayImpl(a as ReadableStream<T>, b!)
  const ms = a as number
  validateMs(ms)
  return (readable: ReadableStream<T>) => delayImpl(readable, ms)
}

const delayImpl = <T>(readable: ReadableStream<T>, ms: number): ReadableStream<T> => {
  validateMs(ms)
  let timer: ReturnType<typeof setTimeout> | undefined
  const ts = new TransformStream<T, T>({
    transform: (chunk, controller) =>
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          controller.enqueue(chunk)
          timer = undefined
          resolve()
        }, ms)
      }),
    cancel: () => {
      if (timer !== undefined) clearTimeout(timer)
    },
  })
  return readable.pipeThrough(ts)
}
