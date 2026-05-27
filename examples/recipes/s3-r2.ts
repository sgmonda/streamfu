/**
 * Recipe: download → transform → upload between two object stores (S3 / R2).
 *
 * Streams an NDJSON object out of a presigned GET URL, keeps only error-level
 * lines, re-serializes them to NDJSON, and streams the result straight into a
 * presigned PUT URL — using only Web APIs (`fetch`, `TextEncoderStream`), with
 * no SDK and no intermediate buffer. The object is never fully resident in
 * memory, so object size is bounded only by the stores, not by RAM.
 *
 * `run` is the network entrypoint, exported but never auto-invoked.
 */
import { filter, fromResponse, map, ndjson, pipe } from "../../mod.ts"

export type LogLine = { level: string; msg: string }

/** Real network entrypoint. Not auto-run; here for copy-paste + type-check. */
export async function run(sourceUrl: string, destUrl: string): Promise<void> {
  const download = await fetch(sourceUrl)
  const transformed = pipe(
    fromResponse(download),
    ndjson<LogLine>(),
    filter((line: LogLine) => line.level === "error"),
    map((line: LogLine) => JSON.stringify(line) + "\n"),
  )
  // Re-encode the text stream to bytes for the upload body.
  const body = transformed.pipeThrough(new TextEncoderStream())
  // `duplex: "half"` is required to send a stream body; not yet in lib.dom types.
  const init: RequestInit = { method: "PUT", body }
  ;(init as { duplex?: "half" }).duplex = "half"
  const upload = await fetch(destUrl, init)
  if (!upload.ok) throw new Error(`upload failed: ${upload.status} ${upload.statusText}`)
}
