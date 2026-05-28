import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type IKeyFn<T, K> = (chunk: T, i: number) => K | Promise<K>

/**
 * Curried form without `keyFn`: returns a function that dedups by identity
 * when applied to a stream.
 *
 * @example pipe(ids, unique())
 */
export function unique<T>(): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Curried form with `keyFn`: returns a function that dedups by derived key
 * when applied to a stream.
 *
 * @example pipe(events, unique((e) => e.id))
 */
export function unique<T, K>(
  keyFn: IKeyFn<T, K>,
): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: removes duplicates from a stream. When `keyFn` is omitted,
 * chunks are compared by identity. When `keyFn` is provided, two chunks
 * count as the same when they produce the same key. The **first**
 * occurrence of each key is forwarded; subsequent matches are dropped.
 *
 * Comparison uses `Set` semantics (SameValueZero) — `NaN` is considered
 * equal to itself, so two `NaN` chunks (or two chunks with `NaN` keys)
 * collapse to one. For strict `===` equality across consecutive runs,
 * use `uniqueConsecutive` instead.
 *
 * **Memory is O(unique keys seen)** — in the worst case where every chunk
 * has a distinct key, this is O(n). For O(1) memory dedup of consecutive
 * runs, use `uniqueConsecutive`.
 *
 * @param readable The input stream
 * @param keyFn Optional. Maps each chunk to the key used for deduplication
 * @returns A stream of unique chunks, in first-seen order
 *
 * @example const ids = await list(unique(idStream))
 * @example const users = await list(unique(userStream, (u) => u.id))
 */
export function unique<T, K = T>(
  readable: ReadableStream<T>,
  keyFn?: IKeyFn<T, K>,
): ReadableStream<T>
export function unique<T, K = T>(
  a?: ReadableStream<T> | IKeyFn<T, K>,
  b?: IKeyFn<T, K>,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (a === undefined) {
    return (readable: ReadableStream<T>) => uniqueImpl(readable, undefined)
  }
  if (isReadableStream(a)) return uniqueImpl(a as ReadableStream<T>, b)
  const keyFn = a as IKeyFn<T, K>
  return (readable: ReadableStream<T>) => uniqueImpl(readable, keyFn)
}

const uniqueImpl = <T, K>(
  readable: ReadableStream<T>,
  keyFn: IKeyFn<T, K> | undefined,
): ReadableStream<T> => {
  const seen = new Set<K | T>()
  let i = 0
  const ts = new TransformStream<T, T>({
    transform: async (chunk, controller) => {
      try {
        const key = keyFn ? await keyFn(chunk, i++) : chunk
        if (!seen.has(key)) {
          seen.add(key)
          controller.enqueue(chunk)
        }
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return readable.pipeThrough(ts)
}
