type FromEventsTarget = EventTarget
type FromEventsType = string | readonly string[]

type FromEventsOpts = {
  /**
   * Closes the stream and removes listeners when the signal aborts. A pre-aborted
   * signal closes the stream immediately without attaching any listener.
   */
  signal?: AbortSignal
  /** Forwarded to `addEventListener`. */
  capture?: boolean
  /** Forwarded to `addEventListener`. */
  passive?: boolean
  /** When `true`, closes the stream and removes listeners after the first event. */
  once?: boolean
}

/**
 * Bridges any `EventTarget` (DOM elements, `WebSocket`, `EventSource`, `MessagePort`,
 * `AbortSignal`, `BroadcastChannel`, …) into a `ReadableStream<E>`. Each dispatched
 * event becomes one chunk.
 *
 * Cleanup: cancelling the stream, aborting `opts.signal`, or matching `opts.once`
 * removes every registered listener, so there are no leaks regardless of which
 * path closes the pipeline.
 *
 * Buffering: the queue is unbounded. High-frequency sources (e.g. `mousemove`,
 * `scroll`) should be throttled, debounced, or sampled downstream to bound memory.
 *
 * @example const clicks = fromEvents<MouseEvent>(button, "click", { signal: ac.signal })
 * @example const messages = fromEvents<MessageEvent<string>>(ws, "message")
 * @example const closes = fromEvents(window, ["pagehide", "beforeunload"], { once: true })
 */
export function fromEvents<E extends Event = Event>(
  target: FromEventsTarget,
  type: FromEventsType,
  opts?: FromEventsOpts,
): ReadableStream<E> {
  const types: readonly string[] = typeof type === "string" ? [type] : type
  const { signal, capture, passive, once } = opts ?? {}
  const addOpts: AddEventListenerOptions = {}
  if (capture !== undefined) addOpts.capture = capture
  if (passive !== undefined) addOpts.passive = passive
  const removeOpts: EventListenerOptions | undefined = capture !== undefined ? { capture } : undefined

  let handler: ((event: Event) => void) | undefined
  let onAbort: (() => void) | undefined

  const detach = () => {
    if (handler) {
      for (const t of types) {
        try {
          target.removeEventListener(t, handler, removeOpts)
        } catch {
          // Custom EventTarget subclasses may throw; cancellation must remain safe.
        }
      }
      handler = undefined
    }
    if (signal && onAbort) {
      signal.removeEventListener("abort", onAbort)
      onAbort = undefined
    }
  }

  return new ReadableStream<E>({
    start(controller) {
      if (signal?.aborted) {
        controller.close()
        return
      }
      handler = (event: Event) => {
        controller.enqueue(event as E)
        if (once) {
          detach()
          controller.close()
        }
      }
      if (signal) {
        onAbort = () => {
          detach()
          controller.close()
        }
        signal.addEventListener("abort", onAbort, { once: true })
      }
      for (const t of types) {
        target.addEventListener(t, handler, addOpts)
      }
    },
    cancel() {
      detach()
    },
  })
}
