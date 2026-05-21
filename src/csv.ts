import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"
import { csvLines } from "./lines.ts"

type CsvChunk = string | Uint8Array

interface CsvOptionsBase {
  delimiter?: string
  quote?: string
  skipEmptyRows?: boolean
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

/**
 * Curried form: returns a function that parses a CSV stream when applied later.
 */
export function csv(opts: CsvOptionsArrays): (r: ReadableStream<CsvChunk>) => ReadableStream<string[]>
/**
 * Direct form: parses a CSV stream into arrays (no header mapping). Each
 * emitted chunk is the array of fields for one record.
 *
 * Reuses `csvLines` internally to split records (handling `\n` inside quoted
 * fields and chunk boundaries). On top of that, this operator decodes RFC 4180
 * field syntax: quoted fields, doubled quotes (`""` → `"`), configurable
 * delimiter and quote character, and BOM stripping on the first record.
 *
 * Whitespace around unquoted fields is preserved (not trimmed); strings are
 * never cast. To tolerate malformed records, drop down to the
 * `csvLines + mapSettled` recipe (see the Error recovery section in the README).
 *
 * @example const rows = csv(fileStream, { header: false })
 */
export function csv(
  readable: ReadableStream<CsvChunk>,
  opts: CsvOptionsArrays,
): ReadableStream<string[]>
export function csv(
  a: ReadableStream<CsvChunk> | CsvOptionsArrays,
  b?: CsvOptionsArrays,
): ReadableStream<string[]> | ((r: ReadableStream<CsvChunk>) => ReadableStream<string[]>) {
  if (isReadableStream(a)) return csvArraysImpl(a, b as CsvOptionsArrays)
  const opts = a as CsvOptionsArrays
  return (r: ReadableStream<CsvChunk>) => csvArraysImpl(r, opts)
}

const csvArraysImpl = (
  readable: ReadableStream<CsvChunk>,
  opts: CsvOptionsArrays,
): ReadableStream<string[]> => {
  const delimiter = opts.delimiter ?? ","
  const quote = opts.quote ?? `"`
  const skipEmptyRows = opts.skipEmptyRows ?? true
  let lineNumber = 0
  let bomChecked = false
  const ts = new TransformStream<string, string[]>({
    transform(record, controller) {
      lineNumber++
      let raw = record
      if (!bomChecked) {
        bomChecked = true
        if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
      }
      if (skipEmptyRows && raw.length === 0) return
      try {
        controller.enqueue(parseRecord(raw, delimiter, quote, lineNumber))
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return csvLines(readable).pipeThrough(ts)
}
