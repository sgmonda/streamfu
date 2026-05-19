import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * Curried form: returns a function that flattens a stream when applied later.
 * Default depth is 1.
 *
 * @example pipe(stream, flat())
 * @example pipe(stream, flat(2))
 */
export function flat<T = unknown>(depth?: number): (readable: ReadableStream<unknown>) => ReadableStream<T>
/**
 * Direct form: flattens a stream of arrays.
 *
 * @param readable The readable stream to flatten
 * @param depth The depth level specifying how deep a nested array structure should be flattened
 * @returns A readable stream whose chunks are the flattened arrays
 *
 * @example const flatStream = flat(readable)
 * @example const flatStream = flat(readable, 2)
 */
export function flat<T = unknown>(readable: ReadableStream<unknown>, depth?: number): ReadableStream<T>
export function flat<T = unknown>(
  a?: ReadableStream<unknown> | number,
  b?: number,
): ReadableStream<T> | ((readable: ReadableStream<unknown>) => ReadableStream<T>) {
  if (isReadableStream(a)) return flatImpl<T>(a as ReadableStream<unknown>, b ?? 1)
  const depth = (a as number | undefined) ?? 1
  return (readable: ReadableStream<unknown>) => flatImpl<T>(readable, depth)
}

const flatImpl = <T>(readable: ReadableStream<unknown>, depth: number): ReadableStream<T> => {
  const transform = new TransformStream({
    transform: (chunk, controller) => {
      if (depth === 0) {
        controller.enqueue(chunk)
      } else {
        const flatChunk = Array.isArray(chunk) ? chunk.flat(depth - 1) : chunk
        for (const item of Array.isArray(flatChunk) ? flatChunk : [flatChunk]) {
          controller.enqueue(item)
        }
      }
    },
  })

  return readable.pipeThrough(transform)
}
