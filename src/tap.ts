import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type ITapFn<T> = (chunk: T, i: number) => void | Promise<void>

/**
 * Curried form: returns a function that taps a stream when applied later.
 *
 * @example pipe(stream, tap((c, i) => log(`#${i}: ${c}`)))
 */
export function tap<T>(fn: ITapFn<T>): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: invokes a side-effect function for every chunk of a stream
 * without altering the chunks themselves. Useful for logging, metrics, or
 * accumulating into an external collector while keeping the stream available
 * for further transformations.
 *
 * The side-effect is awaited before the next chunk is forwarded, so async
 * effects keep their ordering. Errors thrown by the side-effect are
 * propagated to consumers.
 *
 * @param readable The readable stream to tap
 * @param fn The side-effect, called with each chunk and its index
 * @returns A new readable stream with the same chunks as the input
 *
 * @example tap(stream, (chunk, i) => log(`#${i}: ${chunk}`))
 * @example const collected: number[] = []; tap(stream, (n) => collected.push(n))
 */
export function tap<T>(readable: ReadableStream<T>, fn: ITapFn<T>): ReadableStream<T>
export function tap<T>(
  a: ReadableStream<T> | ITapFn<T>,
  b?: ITapFn<T>,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return tapImpl(a as ReadableStream<T>, b!)
  const fn = a as ITapFn<T>
  return (readable: ReadableStream<T>) => tapImpl(readable, fn)
}

const tapImpl = <T>(readable: ReadableStream<T>, fn: ITapFn<T>): ReadableStream<T> => {
  let i = 0
  const ts = new TransformStream<T, T>({
    transform: async (chunk, controller) => {
      try {
        await fn(chunk, i++)
        controller.enqueue(chunk)
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return readable.pipeThrough(ts)
}
