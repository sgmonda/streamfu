import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { map } from "./map.ts"
import { pipe } from "./pipe.ts"

// Strict equality: distinguishes `any` from concrete types. The naive
// `[A] extends [B] ? [B] extends [A]` collapses for `any`.
type Equals<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false

Deno.test("pipe() type inference beyond 9 transforms", async ({ step }) => {
  await step("10 transforms: end type still flows through", () => {
    const s = pipe(
      createReadable([1]),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n + 1),
      (r) => map(r, (n: number) => n.toFixed(2)),
    )
    const _check: Equals<typeof s, ReadableStream<string>> = true
    assertEquals(_check, true)
  })
})
