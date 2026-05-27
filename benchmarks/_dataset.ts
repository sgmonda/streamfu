// Shared synthetic NDJSON dataset for the streamfu benchmarks.
//
// One row models a realistic record: a few scalar fields plus a small array,
// so `JSON.parse` has actual work to do (not just `{"id":N}`). Roughly ~90
// bytes/row. Half the rows are `active`, so `filter` keeps ~50%.

export interface Row {
  id: number
  active: boolean
  name: string
  score: number
  tags: string[]
}

/** Builds the NDJSON text for a single row (no trailing newline). */
export const makeRow = (i: number): string =>
  JSON.stringify({
    id: i,
    active: i % 2 === 0,
    name: `user_${i}`,
    score: (i * 31 % 1000) / 10,
    tags: ["alpha", "beta"],
  })

/** Materializes `rows` rows of NDJSON (newline-terminated) as a single UTF-8 buffer. */
export const generateBytes = (rows: number): Uint8Array => {
  const parts = new Array<string>(rows)
  for (let i = 0; i < rows; i++) parts[i] = makeRow(i)
  return new TextEncoder().encode(parts.join("\n") + "\n")
}

/** Splits a buffer into fixed-size chunks, mimicking how a socket/file delivers bytes. */
export const chunk = (bytes: Uint8Array, size = 16 * 1024): Uint8Array[] => {
  const out: Uint8Array[] = []
  for (let off = 0; off < bytes.length; off += size) out.push(bytes.subarray(off, off + size))
  return out
}

/**
 * A native `ReadableStream` that replays pre-materialized chunks. Used by the
 * throughput benchmark so every contender starts from the same bytes and the
 * dataset-generation cost stays out of the measured loop.
 */
export const streamFrom = (chunks: Uint8Array[]): ReadableStream<Uint8Array> => {
  let i = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++])
      else controller.close()
    },
  })
}

/**
 * A native `ReadableStream` that *generates* NDJSON lazily, one batch of rows
 * per pull, never materializing the whole dataset. Used by the memory
 * benchmark so a streaming pipeline can run in O(1) memory while the
 * "load everything into an array" variant pays O(n).
 */
export const syntheticStream = (rows: number, batch = 1024): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  let emitted = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (emitted >= rows) return controller.close()
      const end = Math.min(emitted + batch, rows)
      const parts: string[] = []
      for (; emitted < end; emitted++) parts.push(makeRow(emitted))
      controller.enqueue(encoder.encode(parts.join("\n") + "\n"))
    },
  })
}
