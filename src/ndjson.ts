import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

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
 * into a stream of values of type `T`. Splits lines and runs `JSON.parse` in a
 * single fused `TransformStream` (no intermediate stage), plus three defaults the
 * workaround `lines + map(JSON.parse)` lacks:
 *
 * 1. **Empty / whitespace-only lines are skipped** — the trailing `\n` and blank
 *    lines that appear in every real NDJSON file no longer break the pipeline.
 * 2. **A UTF-8 BOM at the start of the stream is stripped** — files exported
 *    from Windows / Excel / log appenders parse without manual cleanup.
 * 3. **Parse failures error the stream with `NdjsonParseError`** carrying the
 *    1-indexed `line` number (counting empty lines) and the `raw` line content.
 *    `catchError` can hook a final-fallback chunk before the stream closes; to
 *    keep parsing past bad lines, drop down to the `lines + mapSettled` recipe.
 *    Per Web Streams semantics, the error drops any chunks still queued on the
 *    readable side — the consumer keeps the valid lines it has already pulled,
 *    but lines parsed *after* the most recent pull and *before* the bad one are
 *    not delivered. If you need every valid record before failure, use
 *    `mapSettled` instead of letting `ndjson` error the stream.
 *
 * Accepts the same input as `lines`: a stream of strings or `Uint8Array` chunks
 * (interpreted as UTF-8). Lines split across chunks parse correctly.
 *
 * @example const events = ndjson<Event>(response.body!)
 */
export function ndjson<T = unknown>(readable: ReadableStream<NdjsonChunk>): ReadableStream<T>
export function ndjson<T = unknown>(
  readable?: ReadableStream<NdjsonChunk>,
): ReadableStream<T> | ((readable: ReadableStream<NdjsonChunk>) => ReadableStream<T>) {
  if (readable !== undefined && isReadableStream(readable)) return ndjsonImpl<T>(readable)
  return (r: ReadableStream<NdjsonChunk>) => ndjsonImpl<T>(r)
}

// Decode + split + BOM-strip + parse in one TransformStream. Fusing what used to be
// `lines().pipeThrough(parse)` removes a stage (and its queue + per-chunk microtask
// scheduling) from the canonical NDJSON pipeline — the dominant cost per benchmarks.
const ndjsonImpl = <T>(readable: ReadableStream<NdjsonChunk>): ReadableStream<T> => {
  const decoder = new TextDecoder()
  let buffer = ""
  let scanFrom = 0
  let lineNumber = 0
  let bomChecked = false

  const parseLine = (line: string, controller: TransformStreamDefaultController<T>) => {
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
  }

  const ts = new TransformStream<NdjsonChunk, T>({
    transform(chunk, controller) {
      buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true })
      let start = 0
      for (let i = scanFrom; i < buffer.length; i++) {
        if (buffer[i] !== "\n") continue
        const end = i > 0 && buffer[i - 1] === "\r" ? i - 1 : i
        parseLine(buffer.slice(start, end), controller)
        start = i + 1
      }
      if (start > 0) buffer = buffer.slice(start)
      scanFrom = buffer.length
    },
    flush(controller) {
      if (buffer) {
        parseLine(buffer, controller)
        buffer = ""
        scanFrom = 0
      }
    },
  })
  return readable.pipeThrough(ts)
}
