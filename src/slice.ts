import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * Curried form: returns a function that slices a stream when applied later.
 * Mirrors `Array.prototype.slice` semantics: `start` inclusive, `end` exclusive.
 *
 * @example pipe(stream, slice(2, 5))
 * @example pipe(stream, slice(1))
 */
export function slice<T>(start: number, end?: number): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: creates a new ReadableStream containing chunks at indices
 * `[start, end)` of the original stream. Mirrors `Array.prototype.slice`
 * semantics: `start` is inclusive, `end` is exclusive. If `end <= start`, the
 * result is empty.
 *
 * @param readable A readable stream to slice
 * @param start The inclusive start index
 * @param end The exclusive end index (defaults to Infinity)
 * @returns A readable stream of the same type as the input stream
 *
 * @example const sliced = slice(stream, 2, 5)       // indices 2, 3, 4
 * @example const withoutFirst = slice(stream, 1)    // skip first chunk
 * @example const empty = slice(stream, 0, 0)        // empty window
 */
export function slice<T>(readable: ReadableStream<T>, start: number, end?: number): ReadableStream<T>
export function slice<T>(
  a: ReadableStream<T> | number,
  b?: number,
  c?: number,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return sliceImpl(a as ReadableStream<T>, b!, c ?? Infinity)
  const start = a as number
  const end = b ?? Infinity
  return (readable: ReadableStream<T>) => sliceImpl(readable, start, end)
}

const sliceImpl = <T>(readable: ReadableStream<T>, start: number, end: number): ReadableStream<T> => {
  let index = 0
  const transform = new TransformStream<T, T>({
    start: (controller) => {
      if (end <= start) controller.terminate()
    },
    transform: (chunk, controller) => {
      if (index >= start && index < end) controller.enqueue(chunk)
      index++
      if (index >= end) controller.terminate()
    },
  })
  return readable.pipeThrough(transform)
}
