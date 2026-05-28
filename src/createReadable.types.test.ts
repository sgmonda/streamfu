import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"

type AssertEq<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false

Deno.test("createReadable() type inference", async ({ step }) => {
  await step("array → ReadableStream<element>", () => {
    const s = createReadable([1, 2, 3])
    const _check: AssertEq<typeof s, ReadableStream<number>> = true
    assertEquals(_check, true)
  })

  await step("async generator → ReadableStream<yielded>", () => {
    const s = createReadable((async function* (): AsyncGenerator<number> {
      yield 1
    })())
    const _check: AssertEq<typeof s, ReadableStream<number>> = true
    assertEquals(_check, true)
  })

  await step("string → ReadableStream<string>", () => {
    const s = createReadable("abc")
    const _check: AssertEq<typeof s, ReadableStream<string>> = true
    assertEquals(_check, true)
  })

  await step("Set → ReadableStream<element>", () => {
    const s = createReadable(new Set<number>([1, 2]))
    const _check: AssertEq<typeof s, ReadableStream<number>> = true
    assertEquals(_check, true)
  })
})
