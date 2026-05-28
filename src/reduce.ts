export type StreamReducer<Tin, Taccum> = (acc: Taccum, chunk: Tin, index: number) => Taccum | Promise<Taccum>

const NO_SEED: unique symbol = Symbol("reduce.no-seed")
type NoSeed = typeof NO_SEED

/**
 * Reduces a stream to a single value, using the first chunk as the initial accumulator
 * and invoking `fn` from the second chunk onwards. Mirrors `Array.prototype.reduce`
 * without `initialValue`. Rejects with `TypeError` when the stream is empty.
 *
 * @example const max = await reduce(numbers, (a, b) => Math.max(a, b))
 */
export function reduce<T>(
  readable: ReadableStream<T>,
  fn: (acc: T, chunk: T, index: number) => T | Promise<T>,
): Promise<T>
/**
 * Reduces a stream to a single value, using `initialValue` as the seed and invoking
 * `fn` from the first chunk onwards (with `index = 0`). Mirrors `Array.prototype.reduce`
 * with `initialValue`. Resolves to `initialValue` when the stream is empty.
 *
 * @example const sum = await reduce(numbers, (acc, n) => acc + n, 0)
 * @example const concat = await reduce(strings, (acc, s) => acc + s, "")
 */
export function reduce<Tin, Taccum>(
  readable: ReadableStream<Tin>,
  fn: StreamReducer<Tin, Taccum>,
  initialValue: Taccum,
): Promise<Taccum>
export function reduce<Tin, Taccum>(
  readable: ReadableStream<Tin>,
  fn: StreamReducer<Tin, Taccum>,
  initialValue: Taccum | NoSeed = NO_SEED,
): Promise<Taccum> {
  const hasSeed = initialValue !== NO_SEED
  const reader = readable.getReader()
  return new Promise<Taccum>((resolve, reject) => {
    let acc: Taccum
    let index: number
    const next = (): void => {
      reader.read().then(async ({ done, value }) => {
        if (done) return resolve(acc)
        try {
          acc = await fn(acc, value as Tin, index++)
          next()
        } catch (err) {
          reject(err)
        }
      }).catch(reject)
    }
    if (hasSeed) {
      acc = initialValue as Taccum
      index = 0
      next()
      return
    }
    reader.read().then(({ done, value }) => {
      if (done) {
        reject(new TypeError("reduce of empty stream with no initial value"))
        return
      }
      acc = value as unknown as Taccum
      index = 1
      next()
    }).catch(reject)
  })
}
