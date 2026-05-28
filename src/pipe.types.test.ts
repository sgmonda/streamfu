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

  await step("mismatch at 10+ transforms: wrong assignment fails to compile", () => {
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
    // @ts-expect-error: pipeline produces ReadableStream<string>, not <number>
    const _wrong: ReadableStream<number> = s
    const _right: ReadableStream<string> = s
    assertEquals(typeof _right, "object")
  })

  await step("TransformStream interleaved in a 10-step pipeline", () => {
    const upper = new TransformStream<string, string>({
      transform(chunk, controller) {
        controller.enqueue(chunk.toUpperCase())
      },
    })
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
      (r) => map(r, (n: number) => n.toFixed(2)),
      upper,
    )
    const _check: Equals<typeof s, ReadableStream<string>> = true
    assertEquals(_check, true)
  })

  await step("15 transforms: instantiation depth holds", () => {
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
