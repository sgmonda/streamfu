import { ReadableStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

const validateMs = (ms: number): void => {
  if (!Number.isInteger(ms) || ms < 1) {
    throw new RangeError(`debounce ms must be a positive integer, got ${ms}`)
  }
}

/**
 * Curried form: returns a function that debounces a stream when applied later.
 * `ms` is validated at curry time, so callers see `RangeError` immediately.
 *
 * @throws RangeError if `ms` is not a positive integer
 * @example pipe(stream, debounce(300))
 */
export function debounce<T>(ms: number): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: emits a chunk only once `ms` milliseconds have passed without a
 * newer chunk arriving (trailing edge). Each incoming chunk resets the timer,
 * so bursts collapse to their last value. When the upstream closes with a
 * chunk still pending, that chunk is emitted immediately.
 *
 * Like `throttle`, this operator **drains the upstream eagerly** (it must read
 * chunks to reset the timer), so it does not apply backpressure.
 *
 * @param readable The readable stream to debounce
 * @param ms The quiet period required before emitting, in milliseconds (> 0)
 * @returns A new readable stream emitting the trailing chunk of each burst
 * @throws RangeError if `ms` is not a positive integer
 *
 * @example debounce(searchInput, 300) // emit only after the user stops typing
 */
export function debounce<T>(readable: ReadableStream<T>, ms: number): ReadableStream<T>
export function debounce<T>(
  a: ReadableStream<T> | number,
  b?: number,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return debounceImpl(a as ReadableStream<T>, b!)
  const ms = a as number
  validateMs(ms)
  return (readable: ReadableStream<T>) => debounceImpl(readable, ms)
}

const debounceImpl = <T>(readable: ReadableStream<T>, ms: number): ReadableStream<T> => {
  validateMs(ms)
  const reader = readable.getReader()
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: { value: T } | undefined
  let stopped = false
  return new ReadableStream<T>({
    start: async (controller) => {
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          pending = { value }
          if (timer !== undefined) clearTimeout(timer)
          timer = setTimeout(() => {
            controller.enqueue(pending!.value)
            pending = undefined
            timer = undefined
          }, ms)
        }
        // No await below before the finally clears the timer, so the pending
        // timer cannot fire here — safe to flush the trailing chunk directly.
        if (pending !== undefined && !stopped) controller.enqueue(pending.value)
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
