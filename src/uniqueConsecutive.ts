import { TransformStream } from "./system/stream.ts"

type IKeyFn<T, K> = (chunk: T, i: number) => K | Promise<K>

/**
 * Drops chunks whose key matches the previous chunk's key. Memory is O(1) —
 * only the last seen key is held.
 *
 * Comparison is `===` (strict). `NaN === NaN` is `false`, so two consecutive
 * `NaN` chunks (or two consecutive chunks with `NaN` keys) both pass through.
 * For Set-equality dedup that collapses `NaN`, use `unique` instead.
 *
 * On unordered input the same key may pass through multiple times — once per
 * non-contiguous run. That is intentional; use `unique` if you need global
 * deduplication.
 *
 * @param readable The input stream
 * @param keyFn Optional. Maps each chunk to the key used for comparison
 * @returns A stream that suppresses consecutive same-key duplicates
 *
 * @example pipe(sse, uniqueConsecutive((m) => m.signal))
 * @example pipe(values, uniqueConsecutive())
 */
export const uniqueConsecutive = <T, K = T>(
  readable: ReadableStream<T>,
  keyFn?: IKeyFn<T, K>,
): ReadableStream<T> => {
  let hasLast = false
  let lastKey!: K | T
  let i = 0
  const ts = new TransformStream<T, T>({
    transform: async (chunk, controller) => {
      try {
        const key = keyFn ? await keyFn(chunk, i++) : chunk
        if (!hasLast || key !== lastKey) {
          lastKey = key
          hasLast = true
          controller.enqueue(chunk)
        }
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return readable.pipeThrough(ts)
}
