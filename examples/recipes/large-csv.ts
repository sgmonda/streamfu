/**
 * Recipe: streaming aggregation over a large CSV file.
 *
 * Parses an RFC 4180 CSV with a header row, keeps only European rows, projects
 * to a typed numeric shape, and keeps a running cumulative total with `scan` —
 * emitting one summary per surviving row, all without loading the file into
 * memory.
 *
 * `summarizePopulation` is the runtime-agnostic core (stream in, sink out), so
 * it is unit-tested offline. `run` is the file entrypoint (Deno shown; the Node
 * equivalent is `Readable.toWeb(fs.createReadStream(path))`). It is exported but
 * never auto-invoked, so type-checking validates it without touching the disk.
 */
import { csv, filter, map, pipeTo, scan } from "../../mod.ts"

export type RunningTotal = { country: string; population: number; cumulative: number }

/**
 * Core pipeline: header-detected CSV → European rows → numeric projection →
 * running cumulative population. Resolves when the source is fully drained.
 */
export function summarizePopulation(
  source: ReadableStream<Uint8Array | string>,
  sink: WritableStream<RunningTotal>,
): Promise<void> {
  return pipeTo(
    csv({ header: true })(source),
    filter((row) => row.continent === "Europe"),
    map((row) => ({ country: row.country, population: Number(row.population) })),
    scan(
      (acc, row): RunningTotal => ({ ...row, cumulative: acc.cumulative + row.population }),
      { country: "", population: 0, cumulative: 0 } as RunningTotal,
    ),
    sink,
  )
}

/** Real file entrypoint. Not auto-run; here for copy-paste + type-check. */
export async function run(path: string, sink: WritableStream<RunningTotal>): Promise<void> {
  const file = await Deno.open(path)
  await summarizePopulation(file.readable, sink)
}
