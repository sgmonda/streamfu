import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"
import { lines } from "./lines.ts"

type NdjsonChunk = string | Uint8Array

/**
 * Error thrown by `ndjson` when a non-empty line is not valid JSON. Carries the
 * 1-indexed line number (counting empty lines) and the raw line content so the
 * failure can be debugged without re-running the pipeline.
 */
export class NdjsonParseError extends Error {
  readonly line: number
  readonly raw: string
  constructor(line: number, raw: string, cause: unknown) {
    const reason = cause instanceof Error ? cause.message : String(cause)
    super(`NDJSON parse error at line ${line}: ${reason}`, { cause })
    this.name = "NdjsonParseError"
    this.line = line
    this.raw = raw
  }
}

/**
 * Curried form: returns a function that parses an NDJSON stream when applied later.
 * Useful inside `pipe(fileStream, ndjson<Event>(), …)`.
 *
 * @example pipe(response.body, ndjson<Event>(), forEach(handle))
 */
export function ndjson<T = unknown>(): (readable: ReadableStream<NdjsonChunk>) => ReadableStream<T>
/**
 * Direct form: parses a stream of NDJSON (Newline-Delimited JSON, aka JSON Lines)
 * into a stream of values of type `T`. Wraps `lines` and `JSON.parse`, plus three
 * defaults the workaround `lines + map(JSON.parse)` lacks:
 *
 * 1. **Empty / whitespace-only lines are skipped** — the trailing `\n` and blank
 *    lines that appear in every real NDJSON file no longer break the pipeline.
 * 2. **A UTF-8 BOM at the start of the stream is stripped** — files exported
 *    from Windows / Excel / log appenders parse without manual cleanup.
 * 3. **Parse failures error the stream with `NdjsonParseError`** carrying the
 *    1-indexed `line` number (counting empty lines) and the `raw` line content.
 *    To skip bad lines silently, compose with `catchError` (return `undefined`
 *    on `NdjsonParseError`) or use the `mapSettled + filter + map` recipe.
 *
 * Accepts the same input as `lines`: a stream of strings or `Uint8Array` chunks
 * (interpreted as UTF-8). Lines split across chunks parse correctly.
 *
 * @example const events = ndjson<Event>(response.body!)
 * @example catchError(ndjson<Event>(s), (e) => e instanceof NdjsonParseError ? undefined : { throw: e })
 */
export function ndjson<T = unknown>(readable: ReadableStream<NdjsonChunk>): ReadableStream<T>
export function ndjson<T = unknown>(
  readable?: ReadableStream<NdjsonChunk>,
): ReadableStream<T> | ((readable: ReadableStream<NdjsonChunk>) => ReadableStream<T>) {
  if (readable !== undefined && isReadableStream(readable)) return ndjsonImpl<T>(readable)
  return (r: ReadableStream<NdjsonChunk>) => ndjsonImpl<T>(r)
}

const ndjsonImpl = <T>(readable: ReadableStream<NdjsonChunk>): ReadableStream<T> => {
  let lineNumber = 0
  let bomChecked = false
  const ts = new TransformStream<string, T>({
    transform(line, controller) {
      lineNumber++
      let raw = line
      if (!bomChecked) {
        bomChecked = true
        if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
      }
      const trimmed = raw.trim()
      if (trimmed.length === 0) return
      try {
        controller.enqueue(JSON.parse(trimmed) as T)
      } catch (e) {
        controller.error(new NdjsonParseError(lineNumber, raw, e))
      }
    },
  })
  return lines(readable).pipeThrough(ts)
}
