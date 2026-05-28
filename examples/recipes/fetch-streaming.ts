/**
 * Recipe: grep a remote log by streaming it line-by-line.
 *
 * Downloads a large text resource and emits only the lines matching a pattern,
 * with backpressure — the body is never buffered whole, so a multi-GB log costs
 * a constant amount of memory.
 *
 * `run` is the network entrypoint, exported but never auto-invoked.
 */
import { filter, forEach, fromResponse, lines, pipe } from "../../mod.ts"

/** Real network entrypoint. Not auto-run; here for copy-paste + type-check. */
export async function run(url: string, pattern: RegExp, onMatch: (line: string) => void): Promise<void> {
  const response = await fetch(url)
  await forEach(
    pipe(
      fromResponse(response),
      lines,
      filter((line: string) => pattern.test(line)),
    ),
    onMatch,
  )
}
