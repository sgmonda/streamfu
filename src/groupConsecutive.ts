import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

type IKeyFn<T, K> = (chunk: T, i: number) => K | Promise<K>

/**
 * Curried form: returns a function that applies `groupConsecutive` when given
 * a stream. Useful inside `pipe(stream, …)` or to reuse a keyFn across streams.
 *
 * @example pipe(csvRows, groupConsecutive((r) => r.country))
 */
export function groupConsecutive<T, K>(
  keyFn: IKeyFn<T, K>,
): (readable: ReadableStream<T>) => ReadableStream<readonly [K, T[]]>
/**
 * Direct form: groups consecutive chunks that share the same key into runs.
 * Each time `keyFn` produces a key different from the previous one, the
 * current run is emitted as `readonly [key, chunks]` and a new run starts.
 * The last run is emitted when the upstream closes.
 *
 * Memory is O(largest run): only the run currently being built is held.
 *
 * If the input is **not** ordered by key, the same `K` may appear in multiple
 * emissions (one per non-contiguous run). The operator is honest about this —
 * it groups *consecutive* runs, not unique keys. For an eager grouping that
 * collapses non-contiguous occurrences into a single bucket, use `groupBy`.
 *
 * Keys are compared with `===`. Normalize to primitives upstream if you need
 * structural equality.
 *
 * If the upstream or `keyFn` errors, the resulting stream errors and the run
 * currently in progress is **not** emitted.
 *
 * @param readable The input stream
 * @param keyFn Maps each chunk to its run key
 * @returns A readable stream of `readonly [key, chunks]` tuples
 *
 * @example
 * // CSV rows pre-sorted by country → one [country, rows] emission per country.
 * for await (const [country, rows] of groupConsecutive(csvRows, (r) => r.country)) {
 *   await processCountry(country, rows)
 * }
 */
export function groupConsecutive<T, K>(
  readable: ReadableStream<T>,
  keyFn: IKeyFn<T, K>,
): ReadableStream<readonly [K, T[]]>
export function groupConsecutive<T, K>(
  a: ReadableStream<T> | IKeyFn<T, K>,
  b?: IKeyFn<T, K>,
): ReadableStream<readonly [K, T[]]> | ((readable: ReadableStream<T>) => ReadableStream<readonly [K, T[]]>) {
  if (isReadableStream(a)) return groupConsecutiveImpl(a as ReadableStream<T>, b!)
  const keyFn = a as IKeyFn<T, K>
  return (readable: ReadableStream<T>) => groupConsecutiveImpl(readable, keyFn)
}

const groupConsecutiveImpl = <T, K>(
  readable: ReadableStream<T>,
  keyFn: IKeyFn<T, K>,
): ReadableStream<readonly [K, T[]]> => {
  let i = 0
  let hasRun = false
  let currentKey!: K
  let currentRun: T[] = []
  const ts = new TransformStream<T, readonly [K, T[]]>({
    transform: async (chunk, controller) => {
      try {
        const key = await keyFn(chunk, i++)
        if (!hasRun) {
          currentKey = key
          currentRun = [chunk]
          hasRun = true
        } else if (key === currentKey) {
          currentRun.push(chunk)
        } else {
          controller.enqueue([currentKey, currentRun] as const)
          currentKey = key
          currentRun = [chunk]
        }
      } catch (e) {
        controller.error(e)
      }
    },
    flush: (controller) => {
      if (hasRun) controller.enqueue([currentKey, currentRun] as const)
    },
  })
  return readable.pipeThrough(ts)
}
