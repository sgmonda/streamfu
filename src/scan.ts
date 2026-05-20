import { TransformStream } from "./system/stream.ts"

type IReducer<Tin, Taccum> = (acc: Taccum, chunk: Tin, index: number) => Taccum | Promise<Taccum>

/**
 * Reduces a stream emitting the accumulator after each chunk. Like `reduce`,
 * but instead of consuming the stream and returning the final value, `scan`
 * returns a new stream where chunk `i` is the accumulator state right after
 * processing the input's `i`-th chunk.
 *
 * The seed `init` is **not** emitted. For N input chunks, exactly N chunks
 * are emitted (count-preserving). Empty input produces 0 emissions.
 *
 * The reducer may be sync or async. If it throws or rejects, the resulting
 * stream errors with that error. Upstream errors propagate.
 *
 * **Mutation caveat**: the reducer may mutate `acc` and return the same
 * reference, but every emitted chunk then shares that reference — a consumer
 * that collects them (e.g. `list`) sees the final value in every position.
 * Return a new value per iteration unless you measured this matters.
 *
 * @param readable Stream to scan
 * @param fn Reducer applied as `(acc, chunk, index)`, returning the next acc
 * @param init Initial accumulator (never emitted)
 * @returns A stream of accumulators, one per input chunk
 *
 * @example const totals = scan(numbers, (acc, n) => acc + n, 0)
 * @example const stats = scan(events, (a, e) => ({ count: a.count + 1, sum: a.sum + e.value }), { count: 0, sum: 0 })
 */
export const scan = <Tin = unknown, Taccum = unknown>(
  readable: ReadableStream<Tin>,
  fn: IReducer<Tin, Taccum>,
  init: Taccum,
): ReadableStream<Taccum> => {
  let acc: Taccum = init
  let i = 0
  const ts = new TransformStream<Tin, Taccum>({
    transform: async (chunk, controller) => {
      try {
        acc = await fn(acc, chunk, i++)
        controller.enqueue(acc)
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return readable.pipeThrough(ts)
}
