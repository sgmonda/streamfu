import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { map, type StreamTransformer } from "./map.ts"

type Equals<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false

Deno.test("map() type inference beyond 9 transforms", async ({ step }) => {
  await step("direct form, 10 transforms: end type still flows through", () => {
    const s = map(
      createReadable([1]),
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n.toFixed(2),
    )
    const _check: Equals<typeof s, ReadableStream<string>> = true
    assertEquals(_check, true)
  })

  await step("curried form, 10 transforms: end type still flows through", () => {
    const transform = map(
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n.toFixed(2),
    )
    const s = transform(createReadable([1]))
    const _check: Equals<typeof s, ReadableStream<string>> = true
    assertEquals(_check, true)
  })

  await step("mismatch at 10+ transforms is caught", () => {
    const s = map(
      createReadable([1]),
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n.toFixed(2),
    )
    // @ts-expect-error: result is ReadableStream<string>, not <number>
    const _wrong: ReadableStream<number> = s
    const _right: ReadableStream<string> = s
    assertEquals(typeof _right, "object")
  })

  await step("spread fallback degrades to unknown by contract", () => {
    // deno-lint-ignore no-explicit-any
    const fns: StreamTransformer<any, any>[] = [
      (n: number) => n + 1,
      (n: number) => n.toString(),
    ]
    const s = map(createReadable([1]), ...fns)
    const _check: Equals<typeof s, ReadableStream<unknown>> = true
    assertEquals(_check, true)
  })

  await step("15 transforms: instantiation depth holds", () => {
    const s = map(
      createReadable([1]),
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n + 1,
      (n: number) => n.toFixed(2),
    )
    const _check: Equals<typeof s, ReadableStream<string>> = true
    assertEquals(_check, true)
  })
})
