type FromResponseOpts = {
  /**
   * When `true` (default), throws `FromResponseError` synchronously if `!response.ok`.
   * Set to `false` to consume the body of an error response (e.g. JSON error payloads).
   */
  throwOnError?: boolean
  /**
   * When `true` (default), throws `FromResponseError` synchronously if `response.body`
   * is `null` (e.g. 204 No Content, responses to HEAD). Set to `false` to receive an
   * empty, already-closed `ReadableStream<Uint8Array>` instead.
   */
  throwOnEmpty?: boolean
}

/**
 * Error thrown by `fromResponse` when the response is non-OK or has no body, and
 * the corresponding `throwOn*` option was not disabled. Carries the original
 * `Response` so the caller can read headers, the URL, or the body manually.
 */
export class FromResponseError extends Error {
  readonly status: number
  readonly statusText: string
  readonly url: string
  readonly response: Response
  constructor(response: Response, reason: string) {
    super(`fromResponse: ${reason} (status ${response.status} ${response.statusText} — ${response.url || "<no url>"})`)
    this.name = "FromResponseError"
    this.status = response.status
    this.statusText = response.statusText
    this.url = response.url
    this.response = response
  }
}

/**
 * Turns a `Response` into a `ReadableStream<Uint8Array>` of its body, with two
 * defaults that eliminate the two most common footguns of raw `response.body!`:
 *
 * 1. **HTTP error responses throw synchronously**: when `!response.ok`, a
 *    `FromResponseError` is thrown before the stream is constructed. This
 *    catches the case where a `500` response with an HTML error body would
 *    otherwise be parsed as NDJSON / CSV and fail much later in the pipeline.
 * 2. **Empty bodies throw synchronously**: when `response.body === null`
 *    (e.g. `204 No Content`, responses to `HEAD`), a `FromResponseError` is
 *    thrown instead of silently returning a stream that emits nothing.
 *
 * Both checks are opt-out via `throwOnError: false` / `throwOnEmpty: false`.
 *
 * Cancellation: cancelling the returned stream cancels the underlying body
 * download — the runtime closes the connection. To cancel the request itself,
 * pass an `AbortSignal` to `fetch`.
 *
 * @example const events = ndjson<Event>(fromResponse(await fetch("/events.ndjson")))
 * @example const rows = csv(fromResponse(await fetch("/export.csv")))
 */
export function fromResponse(response: Response, opts?: FromResponseOpts): ReadableStream<Uint8Array> {
  const throwOnError = opts?.throwOnError !== false
  const throwOnEmpty = opts?.throwOnEmpty !== false
  if (throwOnError && !response.ok) {
    throw new FromResponseError(response, "non-OK HTTP response")
  }
  if (response.body === null) {
    if (throwOnEmpty) throw new FromResponseError(response, "response has no body")
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close()
      },
    })
  }
  return response.body
}
