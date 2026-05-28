import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"
import { csvLines } from "./lines.ts"

type CsvChunk = string | Uint8Array

interface CsvOptionsBase {
  delimiter?: string
  quote?: string
  skipEmptyRows?: boolean
}

interface CsvOptionsAuto extends CsvOptionsBase {
  header?: true
}

interface CsvOptionsArrays extends CsvOptionsBase {
  header: false
}

/**
 * Error thrown by `csv` when a record cannot be parsed. Carries the 1-indexed
 * line number (counting empty lines and the header), the raw record content,
 * and — when applicable — the column index where the parser bailed and the
 * expected vs actual column counts for cardinality mismatches.
 */
export class CsvParseError extends Error {
  readonly line: number
  readonly raw: string
  readonly column?: number
  readonly expected?: number
  readonly actual?: number
  constructor(
    line: number,
    raw: string,
    detail: { message: string; column?: number; expected?: number; actual?: number; cause?: unknown },
  ) {
    super(
      `CSV parse error at line ${line}: ${detail.message}`,
      detail.cause !== undefined ? { cause: detail.cause } : undefined,
    )
    this.name = "CsvParseError"
    this.line = line
    this.raw = raw
    if (detail.column !== undefined) this.column = detail.column
    if (detail.expected !== undefined) this.expected = detail.expected
    if (detail.actual !== undefined) this.actual = detail.actual
  }
}

const parseRecord = (
  record: string,
  delimiter: string,
  quote: string,
  line: number,
): string[] => {
  const fields: string[] = []
  let i = 0
  let column = 0
  while (i <= record.length) {
    let value = ""
    if (record[i] === quote) {
      const startColumn = column
      i++
      while (true) {
        if (i >= record.length) {
          throw new CsvParseError(line, record, {
            message: `unterminated quoted field`,
            column: startColumn,
          })
        }
        if (record[i] === quote) {
          if (record[i + 1] === quote) {
            value += quote
            i += 2
            continue
          }
          i++
          break
        }
        value += record[i]
        i++
      }
      if (i < record.length && record[i] !== delimiter) {
        throw new CsvParseError(line, record, {
          message: `unexpected character after closing quote`,
          column: startColumn,
        })
      }
    } else {
      while (i < record.length && record[i] !== delimiter) {
        value += record[i]
        i++
      }
    }
    fields.push(value)
    if (i >= record.length) break
    i++
    column++
  }
  return fields
}

// ----- Curried overloads -----

/** Curried form: header auto-detected. Returns a transform yielding objects. */
export function csv(opts?: CsvOptionsAuto): (r: ReadableStream<CsvChunk>) => ReadableStream<Record<string, string>>
/** Curried form: explicit header. Returns a transform yielding objects with typed keys. */
export function csv<H extends string>(
  opts: CsvOptionsBase & { header: readonly H[] },
): (r: ReadableStream<CsvChunk>) => ReadableStream<Record<H, string>>
/** Curried form: arrays mode. Returns a transform yielding `string[]`. */
export function csv(opts: CsvOptionsArrays): (r: ReadableStream<CsvChunk>) => ReadableStream<string[]>

// ----- Direct overloads -----

/**
 * Parses a CSV stream (RFC 4180) into a stream of objects, with the first row
 * consumed as the header. Reuses `csvLines` to split records (handling `\n`
 * inside quoted fields and chunk boundaries); on top of that, decodes quoted
 * fields, doubled quotes (`""` → `"`), configurable `delimiter` / `quote`, and
 * BOM at the start of the stream.
 *
 * Whitespace around unquoted fields is preserved (not trimmed); every cell is
 * a string. To tolerate malformed records, drop down to the
 * `csvLines + mapSettled` recipe (see the Error recovery section in the README).
 *
 * @example for await (const row of csv(fileStream)) save(row)
 */
export function csv(
  readable: ReadableStream<CsvChunk>,
  opts?: CsvOptionsAuto,
): ReadableStream<Record<string, string>>
/**
 * Direct form with explicit header. The provided `header` array names the
 * keys; no row is consumed as header.
 *
 * @example csv(stream, { header: ["name", "age"] as const })
 */
export function csv<H extends string>(
  readable: ReadableStream<CsvChunk>,
  opts: CsvOptionsBase & { header: readonly H[] },
): ReadableStream<Record<H, string>>
/**
 * Direct form, arrays mode: each emitted chunk is `string[]` (one field per
 * cell). No row is consumed as header; no cardinality check is enforced.
 */
export function csv(
  readable: ReadableStream<CsvChunk>,
  opts: CsvOptionsArrays,
): ReadableStream<string[]>

export function csv(
  a?: ReadableStream<CsvChunk> | (CsvOptionsBase & { header?: boolean | readonly string[] }),
  b?: CsvOptionsBase & { header?: boolean | readonly string[] },
):
  | ReadableStream<Record<string, string> | string[]>
  | ((r: ReadableStream<CsvChunk>) => ReadableStream<Record<string, string> | string[]>) {
  if (a !== undefined && isReadableStream(a)) return csvImpl(a, b ?? {})
  const opts = (a as CsvOptionsBase & { header?: boolean | readonly string[] }) ?? {}
  return (r: ReadableStream<CsvChunk>) => csvImpl(r, opts)
}

const csvImpl = (
  readable: ReadableStream<CsvChunk>,
  opts: CsvOptionsBase & { header?: boolean | readonly string[] },
): ReadableStream<Record<string, string> | string[]> => {
  const delimiter = opts.delimiter ?? ","
  const quote = opts.quote ?? `"`
  const skipEmptyRows = opts.skipEmptyRows ?? true
  const mode: "auto" | "explicit" | "arrays" = opts.header === false
    ? "arrays"
    : Array.isArray(opts.header)
    ? "explicit"
    : "auto"
  let header: readonly string[] | null = mode === "explicit" ? (opts.header as readonly string[]) : null
  let lineNumber = 0
  let bomChecked = false
  const ts = new TransformStream<string, Record<string, string> | string[]>({
    transform(record, controller) {
      lineNumber++
      let raw = record
      if (!bomChecked) {
        bomChecked = true
        if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
      }
      if (skipEmptyRows && raw.length === 0) return
      let fields: string[]
      try {
        fields = parseRecord(raw, delimiter, quote, lineNumber)
      } catch (e) {
        controller.error(e)
        return
      }
      if (mode === "arrays") {
        controller.enqueue(fields)
        return
      }
      if (mode === "auto" && header === null) {
        header = fields
        return
      }
      const h = header as readonly string[]
      if (fields.length !== h.length) {
        controller.error(
          new CsvParseError(lineNumber, raw, {
            message: `expected ${h.length} columns, got ${fields.length}`,
            expected: h.length,
            actual: fields.length,
          }),
        )
        return
      }
      const obj: Record<string, string> = {}
      for (let i = 0; i < h.length; i++) obj[h[i]] = fields[i]
      controller.enqueue(obj)
    },
  })
  return csvLines(readable).pipeThrough(ts)
}
