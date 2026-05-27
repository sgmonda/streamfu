/**
 * Default snippet preloaded in the in-browser playground (docs/playground.html).
 *
 * Kept here as a type-checked, unit-tested source of truth so the code shown in
 * the playground can never reference an API that no longer exists. The playground
 * page mirrors this pipeline verbatim (minus the import, which it injects).
 *
 * Pure, browser-safe operators only (no node:stream, no FS) — it runs natively on
 * Web Streams in any modern browser.
 */
import { filter, list, map, pipe, range } from "../../mod.ts"

/** Even numbers in [0, 10), each doubled, collected into an array. */
export function demo(): Promise<number[]> {
  return list(
    pipe(
      range(0, 10),
      filter((n: number) => n % 2 === 0),
      map((n: number) => n * 2),
    ),
  )
}
