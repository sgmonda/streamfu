import { ReadableStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type ICatchHandler<T> = (error: unknown) => T | Promise<T> | void | Promise<void>

/**
 * Curried form: returns a function that wraps a stream with error recovery.
 *
 * @example pipe(stream, catchError((e) => fallback))
 */
export function catchError<T>(
  handler: ICatchHandler<T>,
): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: stream-level error recovery. If the upstream completes normally
 * the result is identical to the input. If the upstream errors, `handler` is
 * called with the error and may:
 *   - return a value of type `T` → that value is emitted as a final chunk, then
 *     the stream closes ordenadamente;
 *   - return `undefined` or `void` → the stream closes silently;
 *   - throw (or reject) → the new error replaces the original and is emitted
 *     on the resulting stream.
 *
 * Note: this is a **stream-level** recovery — it catches the upstream's error
 * after it has already aborted that stream. It cannot recover individual
 * failing chunks (use `mapSettled` for per-chunk recovery).
 *
 * @param readable The input stream
 * @param handler Called with the upstream error; returns fallback value, void, or rethrows
 * @returns A stream that yields the upstream chunks (if any) followed by a
 *          fallback chunk (if `handler` returns one), then closes
 *
 * @example
 * const safe = catchError(flakyStream, (e) => {
 *   console.error("pipeline failed", e)
 *   return { fallback: true }
 * })
 */
export function catchError<T>(
  readable: ReadableStream<T>,
  handler: ICatchHandler<T>,
): ReadableStream<T>
export function catchError<T>(
  a: ReadableStream<T> | ICatchHandler<T>,
  b?: ICatchHandler<T>,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return catchErrorImpl(a as ReadableStream<T>, b!)
  const handler = a as ICatchHandler<T>
  return (readable: ReadableStream<T>) => catchErrorImpl(readable, handler)
}

const catchErrorImpl = <T>(source: ReadableStream<T>, handler: ICatchHandler<T>): ReadableStream<T> => {
  const reader = source.getReader()
  return new ReadableStream<T>({
    pull: async (controller) => {
      try {
        const { done, value } = await reader.read()
        if (done) {
          controller.close()
          return
        }
        controller.enqueue(value)
      } catch (e) {
        try {
          const fallback = await handler(e)
          if (fallback !== undefined) controller.enqueue(fallback as T)
          controller.close()
        } catch (handlerError) {
          controller.error(handlerError)
        }
      }
    },
    cancel: (reason) => reader.cancel(reason).catch(() => {}),
  })
}
