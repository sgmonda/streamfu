type IKeyFn<T, K> = (chunk: T, i: number) => K | Promise<K>

/**
 * Consumer (eager): reads the entire stream into memory and returns a `Map`
 * where each key (produced by `keyFn`) maps to the array of chunks that
 * produced that key, in insertion order.
 *
 * `keyFn` is invoked exactly once per chunk and may be async. The bucket array
 * is mutated in place (no spread) so the total work is O(n), not O(n²) when
 * many chunks share a key.
 *
 * **Memory is O(n)** — the entire stream is held in RAM. For streams that
 * don't fit in memory but are ordered by key, use `groupConsecutive`.
 *
 * Keys are compared with `===`: two distinct objects with the same shape are
 * considered different keys. Normalize to primitives upstream if you need
 * structural equality.
 *
 * @param readable The input stream
 * @param keyFn Maps each chunk to its group key
 * @returns A promise that resolves with the populated `Map`
 *
 * @example const byCountry = await groupBy(users, (u) => u.country)
 * @example const byCanonical = await groupBy(records, async (r) => canonicalKey(r))
 */
export const groupBy = async <T, K>(
  readable: ReadableStream<T>,
  keyFn: IKeyFn<T, K>,
): Promise<Map<K, T[]>> => {
  const result = new Map<K, T[]>()
  const reader = readable.getReader()
  let i = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return result
      const key = await keyFn(value, i++)
      const bucket = result.get(key)
      if (bucket) bucket.push(value)
      else result.set(key, [value])
    }
  } finally {
    reader.releaseLock()
  }
}
