import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type IPredicate<T> = (chunk: T, i: number) => boolean | Promise<boolean>

/**
 * Curried form: returns a function that filters a stream when applied later.
 * Useful inside `pipe(stream, filter(fn), …)`.
 *
 * @example pipe(numbers, filter((n) => n % 2 === 0))
 */
export function filter<T>(fn: IPredicate<T>): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: filters stream chunks based on a predicate function.
 *
 * @param readable A readable stream to filter
 * @param fn The predicate, applied to each chunk with its index. When it returns `true`, the chunk is forwarded.
 * @returns A readable stream whose chunks are the ones that passed the predicate function
 *
 * @example const onlyEven = filter(stream, (n) => n % 2 === 0)
 * @example const dropFirstThree = filter(stream, (_, i) => i >= 3)
 * @example const evenIndexed = filter(stream, (_, i) => i % 2 === 0)
 */
export function filter<T>(readable: ReadableStream<T>, fn: IPredicate<T>): ReadableStream<T>
export function filter<T>(
  a: ReadableStream<T> | IPredicate<T>,
  b?: IPredicate<T>,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return filterImpl(a as ReadableStream<T>, b!)
  const fn = a as IPredicate<T>
  return (readable: ReadableStream<T>) => filterImpl(readable, fn)
}

const filterImpl = <T>(readable: ReadableStream<T>, fn: IPredicate<T>): ReadableStream<T> => {
  let i = 0
  const ts = new TransformStream<T, T>({
    transform: async (chunk, controller) => {
      try {
        if (await fn(chunk, i++)) controller.enqueue(chunk)
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return readable.pipeThrough(ts)
}
