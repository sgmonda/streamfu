/**
 * Lazy overload: defers invoking the factory until the stream's `start()` runs.
 * Useful with `concat` to skip work when the consumer never reaches this segment.
 *
 * @example concat(fromPromise(() => fetchCached()), liveStream)
 */
export function fromPromise<T>(promiseFactory: () => Promise<T>): ReadableStream<T>
/**
 * Eager overload: turns an existing promise into a one-emission stream.
 *
 * Semantics: the resolved value becomes a single chunk and the stream closes;
 * rejection errors the stream with the same reason (no wrapping). Cancelling
 * before the promise settles is safe — the underlying promise cannot be
 * cancelled, so it still runs to completion, but its result is silently dropped.
 *
 * @example const user = fromPromise(fetchUser(id))
 * @example for await (const cfg of fromPromise(loadConfig())) { … }
 */
export function fromPromise<T>(promise: Promise<T>): ReadableStream<T>
export function fromPromise<T>(arg: Promise<T> | (() => Promise<T>)): ReadableStream<T> {
  let cancelled = false
  return new ReadableStream<T>({
    start(controller) {
      const ok = (value: T) => {
        if (cancelled) return
        controller.enqueue(value)
        controller.close()
      }
      const fail = (reason: unknown) => {
        if (cancelled) return
        controller.error(reason)
      }
      let promise: Promise<T>
      if (typeof arg === "function") {
        try {
          promise = arg()
        } catch (e) {
          fail(e)
          return
        }
      } else {
        promise = arg
      }
      promise.then(ok, fail)
    },
    cancel() {
      cancelled = true
    },
  })
}
