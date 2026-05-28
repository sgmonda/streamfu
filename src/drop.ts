import { slice } from "./slice.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * Curried form: returns a function that drops the first `n` chunks of a stream.
 *
 * @example pipe(stream, drop(1)) // skip CSV header
 */
export function drop<T>(n: number): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: returns a new stream that skips the first `n` chunks of the input.
 * Equivalent to `slice(stream, n)`.
 *
 * @param readable A readable stream
 * @param n The number of chunks to skip from the start
 * @returns A new readable stream with the remaining chunks
 *
 * @example const tail = drop(stream, 1)
 * @example const afterHeader = drop(stream, 1) // skip CSV header
 */
export function drop<T>(readable: ReadableStream<T>, n: number): ReadableStream<T>
export function drop<T>(
  a: ReadableStream<T> | number,
  b?: number,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return slice(a as ReadableStream<T>, b!)
  const n = a as number
  return (readable: ReadableStream<T>) => slice(readable, n)
}
