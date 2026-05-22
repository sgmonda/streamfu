type BranchOpts = {
  /**
   * Maximum number of chunks any one branch may buffer before the upstream
   * read pauses. Integer ≥ 1. When omitted, branches are unbounded — the
   * default `ReadableStream.tee()` behaviour, where a slow branch silently
   * accumulates memory in chunks while the others keep advancing.
   *
   * With `maxBuffer` set, a slow branch throttles the others: the demultiplexer
   * waits to pull upstream until every active branch has room. No chunks are
   * dropped and no errors are thrown — the slowest active branch sets the pace.
   */
  maxBuffer?: number
}

/**
 * Branches a stream into `n` independent streams. Each branch can be consumed
 * at its own rate; the original stream is locked and should not be used after.
 *
 * Two execution paths:
 *
 * - **Without `maxBuffer`** (default): chains `ReadableStream#tee()` to produce
 *   the branches. Lowest overhead, but inherits `tee()`'s memory footgun: a
 *   slow branch buffers every chunk the others see until it consumes.
 * - **With `maxBuffer`**: a custom demultiplexer caps each branch's queue at
 *   `maxBuffer` chunks. When any active branch fills up, the demultiplexer
 *   stops pulling upstream until the slow branch makes room — cross-branch
 *   backpressure with no chunk loss.
 *
 * @example const [forSum, forMax] = branch(numbers, 2)
 * @example const [a, b] = branch(events, 2, { maxBuffer: 1024 })
 */
export const branch = <T>(
  readable: ReadableStream<T>,
  n: number,
  opts?: BranchOpts,
): ReadableStream<T>[] => {
  if (n < 1) {
    throw new RangeError("n must be >= 1")
  }
  if (readable.locked) {
    throw new TypeError("Cannot tee a locked ReadableStream.")
  }
  const maxBuffer = opts?.maxBuffer
  if (maxBuffer === undefined) {
    const out: ReadableStream<T>[] = []
    let s = readable
    for (let i = 0; i < n - 1; i++) {
      const [a, b] = s.tee()
      out.push(a)
      s = b
    }
    out.push(s)
    return out
  }
  if (!Number.isInteger(maxBuffer) || maxBuffer < 1) {
    throw new RangeError("maxBuffer must be an integer >= 1")
  }
  return boundedBranch(readable, n, maxBuffer)
}

const boundedBranch = <T>(
  readable: ReadableStream<T>,
  n: number,
  maxBuffer: number,
): ReadableStream<T>[] => {
  const reader = readable.getReader()
  const queues: T[][] = Array.from({ length: n }, () => [])
  const cancelled: boolean[] = Array.from({ length: n }, () => false)

  let upstreamDone = false
  let upstreamError: { reason: unknown } | undefined
  let upstreamReadPending = false
  let waiters: Array<() => void> = []

  const notify = () => {
    const w = waiters
    waiters = []
    for (const fn of w) fn()
  }
  const wait = () => new Promise<void>((resolve) => waiters.push(resolve))

  const anyActiveSaturated = (): boolean => {
    for (let i = 0; i < n; i++) {
      if (!cancelled[i] && queues[i].length >= maxBuffer) return true
    }
    return false
  }

  const noneActive = (): boolean => {
    for (let i = 0; i < n; i++) if (!cancelled[i]) return false
    return true
  }

  const masterRead = async (): Promise<void> => {
    if (upstreamReadPending) {
      await wait()
      return
    }
    while (anyActiveSaturated()) {
      await wait()
    }
    upstreamReadPending = true
    try {
      const { done, value } = await reader.read()
      if (done) {
        upstreamDone = true
      } else {
        for (let i = 0; i < n; i++) {
          if (!cancelled[i]) queues[i].push(value as T)
        }
      }
    } catch (e) {
      upstreamError = { reason: e }
    } finally {
      upstreamReadPending = false
      notify()
    }
  }

  return queues.map((_, i) => {
    return new ReadableStream<T>({
      async pull(controller) {
        while (queues[i].length === 0 && !upstreamDone && upstreamError === undefined) {
          await masterRead()
        }
        if (upstreamError !== undefined) {
          controller.error(upstreamError.reason)
          return
        }
        if (queues[i].length > 0) {
          controller.enqueue(queues[i].shift()!)
          notify()
          return
        }
        controller.close()
      },
      cancel() {
        cancelled[i] = true
        queues[i] = []
        if (noneActive() && !upstreamDone && upstreamError === undefined) {
          reader.cancel().catch(() => {})
        }
        notify()
      },
    })
  })
}
