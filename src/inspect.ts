import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/** Configuration for {@link inspect}. */
export interface InspectOptions<T> {
  /** Prefix shown in square brackets before each line. Omitted when empty. */
  label?: string
  /** Sink for each formatted line. Defaults to `console.error` (stderr). */
  logger?: (line: string) => void
  /** Builds the whole log line for a chunk. Overrides the default format. */
  formatter?: (chunk: T, i: number) => string
}

const formatValue = (value: unknown): string => {
  if (typeof value !== "object" || value === null) return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const defaultLine = (label: string, i: number, start: number, chunk: unknown): string => {
  const t = (performance.now() - start).toFixed(1)
  const prefix = label ? `[${label}] ` : ""
  return `${prefix}#${i} @${t}ms ${formatValue(chunk)}`
}

/**
 * Curried form: returns a function that inspects a stream when applied later.
 *
 * @example pipe(stream, inspect("parsed"))
 */
export function inspect<T>(
  labelOrOptions?: string | InspectOptions<T>,
): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: logs every chunk of a stream with a consistent format
 * (`[label] #N @t.tms value`) and forwards the chunks untouched, so the stream
 * stays available for further transformations.
 *
 * **Debug-only — not for production.** Each chunk is serialized (objects via
 * `JSON.stringify`) and written to a sink, which adds overhead and noise.
 * The default sink is `console.error` (stderr), so it does not pollute a
 * program's data output on stdout. The timestamp is relative to the moment the
 * operator was created, which makes inter-chunk cadence easy to read.
 *
 * @experimental The line format may change before v1.0; it is not part of the
 * frozen surface. The signature (passthrough + chunks untouched) is stable.
 *
 * @param readable The readable stream to inspect
 * @param labelOrOptions A string label shortcut, or an {@link InspectOptions} object
 * @returns A new readable stream with the same chunks as the input
 *
 * @example inspect(stream, "parsed")
 * @example inspect(stream, { label: "rows", logger: (l) => myLog(l) })
 */
export function inspect<T>(
  readable: ReadableStream<T>,
  labelOrOptions?: string | InspectOptions<T>,
): ReadableStream<T>
export function inspect<T>(
  a?: ReadableStream<T> | string | InspectOptions<T>,
  b?: string | InspectOptions<T>,
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) return inspectImpl(a as ReadableStream<T>, b)
  const opts = a as string | InspectOptions<T> | undefined
  return (readable: ReadableStream<T>) => inspectImpl(readable, opts)
}

const inspectImpl = <T>(
  readable: ReadableStream<T>,
  labelOrOptions?: string | InspectOptions<T>,
): ReadableStream<T> => {
  const opts: InspectOptions<T> = typeof labelOrOptions === "string" ? { label: labelOrOptions } : labelOrOptions ?? {}
  const label = opts.label ?? ""
  const logger = opts.logger ?? ((line: string) => console.error(line))
  const formatter = opts.formatter
  const start = performance.now()
  let i = 0
  const ts = new TransformStream<T, T>({
    transform: (chunk, controller) => {
      const idx = i++
      logger(formatter ? formatter(chunk, idx) : defaultLine(label, idx, start, chunk))
      controller.enqueue(chunk)
    },
  })
  return readable.pipeThrough(ts)
}
