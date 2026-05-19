import { flat } from "./flat.ts"
import { map } from "./map.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type IMapper<T, U> = (chunk: T) => U[]

/**
 * Curried form: returns a function that flat-maps a stream when applied later.
 *
 * @example pipe(stream, flatMap((c) => [c, c]))
 */
export function flatMap<T, U>(mapper: IMapper<T, U>): (readable: ReadableStream<T>) => ReadableStream<U>
/**
 * Direct form: creates a new stream by applying a function to each chunk and flattening one level.
 * Identical to a `map()` followed by a `flat()`.
 *
 * @param readable A readable stream
 * @param mapper A function that, given a chunk, returns an array.
 * @returns A new readable stream with concatenated results.
 *
 * @example const readable = flatMap(readable1, (chunk) => [chunk, chunk])
 */
export function flatMap<T, U>(readable: ReadableStream<T>, mapper: IMapper<T, U>): ReadableStream<U>
export function flatMap<T, U>(
  a: ReadableStream<T> | IMapper<T, U>,
  b?: IMapper<T, U>,
): ReadableStream<U> | ((readable: ReadableStream<T>) => ReadableStream<U>) {
  if (isReadableStream(a)) return flatMapImpl(a as ReadableStream<T>, b!)
  const mapper = a as IMapper<T, U>
  return (readable: ReadableStream<T>) => flatMapImpl(readable, mapper)
}

const flatMapImpl = <T, U>(readable: ReadableStream<T>, mapper: IMapper<T, U>): ReadableStream<U> => {
  const mapped = map(readable, mapper)
  return flat<U>(mapped)
}
