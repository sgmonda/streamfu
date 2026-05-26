/**
 * Options accepted by the config-object overload of {@link createWritable}.
 *
 * - `write` is required and called for every chunk (same contract as the function overload).
 * - `close` runs once when the writer closes normally (after all chunks are processed). Use it to
 *   flush buffered state or release resources on a clean shutdown.
 * - `abort` runs if the writer is aborted or the upstream piping into this sink errors. Receives
 *   the `reason`. `close` and `abort` are mutually exclusive: a sink sees one of the two, never both.
 * - `highWaterMark` configures the internal queue size (default `1`, same as the spec). Higher
 *   values allow more chunks to be queued before backpressure kicks in.
 *
 * `start` and a custom `QueuingStrategy.size` are intentionally not exposed.
 */
export interface CreateWritableOptions<T> {
  write: (chunk: T) => void | Promise<void>
  close?: () => void | Promise<void>
  abort?: (reason?: unknown) => void | Promise<void>
  highWaterMark?: number
}

/**
 * Creates a writable stream from a write function. Every chunk written to the stream will be passed
 * to the function.
 *
 * @param fn The write function, called for each chunk written to the stream
 * @returns A writable stream
 *
 * @example const logStream = createWritable(console.log)
 */
export function createWritable<T>(fn: (chunk: T) => void | Promise<void>): WritableStream<T>

/**
 * Creates a writable stream from a config object with optional `close`/`abort` hooks and a
 * configurable `highWaterMark`.
 *
 * @param opts The sink configuration. See {@link CreateWritableOptions}.
 * @returns A writable stream
 *
 * @example
 * const batchSink = createWritable<Row>({
 *   write: async (row) => { batch.push(row); if (batch.length >= 100) await flush() },
 *   close: async () => { if (batch.length > 0) await flush() },
 *   abort: () => { batch = [] },
 *   highWaterMark: 100,
 * })
 */
export function createWritable<T>(opts: CreateWritableOptions<T>): WritableStream<T>

export function createWritable<T>(
  fnOrOpts: ((chunk: T) => void | Promise<void>) | CreateWritableOptions<T>,
): WritableStream<T> {
  const opts: CreateWritableOptions<T> = typeof fnOrOpts === "function" ? { write: fnOrOpts } : fnOrOpts
  const sink: UnderlyingSink<T> = { write: opts.write }
  if (opts.close !== undefined) sink.close = opts.close
  if (opts.abort !== undefined) sink.abort = opts.abort
  return new WritableStream<T>(
    sink,
    opts.highWaterMark !== undefined ? { highWaterMark: opts.highWaterMark } : undefined,
  )
}
