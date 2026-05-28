import { ReadableStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

const validateMs = (ms: number): void => {
  if (!Number.isInteger(ms) || ms < 1) {
    throw new RangeError(`throttle ms must be a positive integer, got ${ms}`)
  }
}

/**
 * Curried form: returns a function that throttles a stream when applied later.
 * `ms` is validated at curry time, so callers see `RangeError` immediately.
 *
 * @throws RangeError if `ms` is not a positive integer
 * @example pipe(stream, throttle(200))
 */
export function throttle<T>(ms: number): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: rate-limits a stream using a leading-edge window. The first
 * chunk is emitted immediately; any chunk arriving within the next `ms`
 * milliseconds is dropped; once the window closes, the next chunk is emitted
 * and opens a fresh window.
 *
 * Unlike `delay`, this operator **drains the upstream eagerly** (it must read
 * chunks to drop them in real time), so it does not apply backpressure. It is
 * leading-edge only: the last chunk of a window is not emitted on close.
 *
 * @param readable The readable stream to throttle
 * @param ms The silence window after each emitted chunk, in milliseconds (> 0)
 * @returns A new readable stream emitting at most one chunk per `ms` window
 * @throws RangeError if `ms` is not a positive integer
 *
 * @example throttle(scrollEvents, 100) // at most one event every 100ms
 */
export function throttle<T>(readable: ReadableStream<T>, ms: number): ReadableStream<T>
export function throttle<T>(
  a: ReadableStream<T> | number,
  b?: number,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return throttleImpl(a as ReadableStream<T>, b!)
  const ms = a as number
  validateMs(ms)
  return (readable: ReadableStream<T>) => throttleImpl(readable, ms)
}

const throttleImpl = <T>(readable: ReadableStream<T>, ms: number): ReadableStream<T> => {
  validateMs(ms)
  const reader = readable.getReader()
  let timer: ReturnType<typeof setTimeout> | undefined
  let windowOpen = false
  let stopped = false
  return new ReadableStream<T>({
    start: async (controller) => {
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          if (!windowOpen) {
            controller.enqueue(value)
            windowOpen = true
            timer = setTimeout(() => (windowOpen = false), ms)
          }
        }
        if (!stopped) controller.close()
      } catch (e) {
        controller.error(e)
      } finally {
        if (timer !== undefined) clearTimeout(timer)
      }
    },
    cancel: (reason) => {
      stopped = true
      if (timer !== undefined) clearTimeout(timer)
      return reader.cancel(reason)
    },
  })
}
