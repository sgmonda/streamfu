import { slice } from "./slice.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * Curried form: returns a function that takes the first `n` chunks of a stream.
 *
 * @example pipe(stream, take(5))
 */
export function take<T>(n: number): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: returns a new stream with the first `n` chunks of the input.
 * Equivalent to `slice(stream, 0, n)`.
 *
 * @param readable A readable stream
 * @param n The number of chunks to keep from the start
 * @returns A new readable stream with at most `n` chunks
 *
 * @example const first5 = take(stream, 5)
 * @example const head = take(infiniteStream, 100) // safely terminates
 */
export function take<T>(readable: ReadableStream<T>, n: number): ReadableStream<T>
export function take<T>(
  a: ReadableStream<T> | number,
  b?: number,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return slice(a as ReadableStream<T>, 0, b!)
  const n = a as number
  return (readable: ReadableStream<T>) => slice(readable, 0, n)
}
