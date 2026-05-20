import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type IKeyFn<T, K> = (chunk: T, i: number) => K | Promise<K>

/**
 * Curried form without `keyFn`: dedups consecutive identical chunks.
 *
 * @example pipe(values, uniqueConsecutive())
 */
export function uniqueConsecutive<T>(): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Curried form with `keyFn`: dedups consecutive chunks with the same key.
 *
 * @example pipe(sse, uniqueConsecutive((m) => m.signal))
 */
export function uniqueConsecutive<T, K>(
  keyFn: IKeyFn<T, K>,
): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: drops chunks whose key matches the previous chunk's key.
 * Memory is O(1) — only the last seen key is held.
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
 * @example const dedup = await list(uniqueConsecutive(stream))
 * @example const dedup = await list(uniqueConsecutive(stream, (e) => e.signal))
 */
export function uniqueConsecutive<T, K = T>(
  readable: ReadableStream<T>,
  keyFn?: IKeyFn<T, K>,
): ReadableStream<T>
export function uniqueConsecutive<T, K = T>(
  a?: ReadableStream<T> | IKeyFn<T, K>,
  b?: IKeyFn<T, K>,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (a === undefined) {
    return (readable: ReadableStream<T>) => uniqueConsecutiveImpl(readable, undefined)
  }
  if (isReadableStream(a)) return uniqueConsecutiveImpl(a as ReadableStream<T>, b)
  const keyFn = a as IKeyFn<T, K>
  return (readable: ReadableStream<T>) => uniqueConsecutiveImpl(readable, keyFn)
}

const uniqueConsecutiveImpl = <T, K>(
  readable: ReadableStream<T>,
  keyFn: IKeyFn<T, K> | undefined,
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
