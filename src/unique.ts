import { TransformStream } from "./system/stream.ts"

type IKeyFn<T, K> = (chunk: T, i: number) => K | Promise<K>

/**
 * Removes duplicates from a stream. When `keyFn` is omitted, chunks are
 * compared by identity. When `keyFn` is provided, two chunks count as the
 * same when they produce the same key. The **first** occurrence of each key
 * is forwarded; subsequent matches are dropped.
 *
 * Comparison uses `Set` semantics (SameValueZero) — `NaN` is considered equal
 * to itself, so two `NaN` chunks (or two chunks with `NaN` keys) collapse to
 * one. For strict `===` equality across consecutive runs, use
 * `uniqueConsecutive` instead.
 *
 * **Memory is O(unique keys seen)** — in the worst case where every chunk has
 * a distinct key, this is O(n). For O(1) memory dedup of consecutive runs,
 * use `uniqueConsecutive`.
 *
 * @param readable The input stream
 * @param keyFn Optional. Maps each chunk to the key used for deduplication
 * @returns A stream of unique chunks, in first-seen order
 *
 * @example pipe(events, unique((e) => e.id))   // dedup by id
 * @example pipe(ids, unique())                 // dedup primitives
 */
export const unique = <T, K = T>(
  readable: ReadableStream<T>,
  keyFn?: IKeyFn<T, K>,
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
