import { ReadableStream } from "./stream.ts"

/**
 * Internal pool primitive shared by `mapAsync` and `mapSettled`. Each operator
 * wraps the user's `fn` in a `process` callback that returns an `Outcome`:
 *   - `mapAsync` reports user-fn rejections as `{ kind: "error" }` so the pool
 *     aborts the stream.
 *   - `mapSettled` always reports `{ kind: "emit" }` (wrapping rejections in
 *     a tagged `SettledResult`), so the stream never errors due to fn rejects.
 */
export type PoolOutcome<B> =
  | { kind: "emit"; value: B }
  | { kind: "error"; error: unknown }

export interface PoolOpts {
  concurrency: number
  ordered: boolean
}

export const runAsyncPool = <A, B>(
  source: ReadableStream<A>,
  process: (chunk: A, index: number) => Promise<PoolOutcome<B>>,
  opts: PoolOpts,
): ReadableStream<B> => {
  const { concurrency, ordered } = opts
  const reader = source.getReader()
  let nextInputIndex = 0
  let nextEmitIndex = 0
  let feedDone = false
  let firstError: { reason: unknown } | null = null
  // A "slot" is occupied from the moment a task launches until its result is
  // emitted downstream (or it errors). This bounds in-memory state — including
  // results buffered for head-of-line ordering — to at most `concurrency`.
  let inflightTasks = 0
  let bufferedResults = 0
  const occupied = (): number => inflightTasks + bufferedResults
  const pendingResults = new Map<number, B>()
  const unorderedQueue: B[] = []

  let signal: () => void = () => {}
  let waiter: Promise<void> = new Promise((r) => {
    signal = r
  })
  const notify = (): void => {
    const s = signal
    waiter = new Promise<void>((r) => {
      signal = r
    })
    s()
  }

  const launchTask = (chunk: A): void => {
    const i = nextInputIndex++
    inflightTasks++
    ;(async () => {
      try {
        const outcome = await process(chunk, i)
        if (firstError) return
        if (outcome.kind === "error") {
          firstError = { reason: outcome.error }
        } else {
          if (ordered) pendingResults.set(i, outcome.value)
          else unorderedQueue.push(outcome.value)
          bufferedResults++
        }
      } catch (e) {
        if (!firstError) firstError = { reason: e }
      } finally {
        inflightTasks--
        notify()
      }
    })()
  }

  const feed = async (): Promise<void> => {
    while (!firstError && !feedDone) {
      while (!firstError && occupied() >= concurrency) {
        await waiter
      }
      if (firstError) return
      let chunk: A
      try {
        const r = await reader.read()
        if (r.done) {
          feedDone = true
          notify()
          return
        }
        chunk = r.value
      } catch (e) {
        if (!firstError) firstError = { reason: e }
        feedDone = true
        notify()
        return
      }
      launchTask(chunk)
      notify()
    }
  }

  feed()

  return new ReadableStream<B>({
    pull: async (controller) => {
      while (true) {
        if (firstError) {
          const reason = firstError.reason
          await reader.cancel(reason).catch(() => {})
          controller.error(reason)
          return
        }
        if (ordered) {
          if (pendingResults.has(nextEmitIndex)) {
            const v = pendingResults.get(nextEmitIndex)!
            pendingResults.delete(nextEmitIndex)
            nextEmitIndex++
            bufferedResults--
            controller.enqueue(v)
            notify()
            return
          }
        } else {
          if (unorderedQueue.length > 0) {
            const v = unorderedQueue.shift()!
            bufferedResults--
            controller.enqueue(v)
            notify()
            return
          }
        }
        if (feedDone && inflightTasks === 0 && bufferedResults === 0) {
          controller.close()
          return
        }
        await waiter
      }
    },
    cancel: async (reason) => {
      // A cancel without a reason is a clean shutdown signal, not an error:
      // leave `firstError` null so the pull loop closes via the
      // `feedDone && inflightTasks === 0 && bufferedResults === 0` branch
      // instead of surfacing a synthetic `Error("asyncPool: cancelled")`.
      if (reason !== undefined && !firstError) firstError = { reason }
      feedDone = true
      notify()
      await reader.cancel(reason).catch(() => {})
    },
  })
}
