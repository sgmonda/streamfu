import { assertEquals } from "asserts"
import { createWritable } from "./createWritable.ts"

type AssertEq<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false

Deno.test("createWritable() type inference", async ({ step }) => {
  await step("function → WritableStream<T> (backward compat)", () => {
    const w = createWritable<number>((n) => {
      console.log(n)
    })
    const _check: AssertEq<typeof w, WritableStream<number>> = true
    assertEquals(_check, true)
  })

  await step("config object (full) → WritableStream<T>", () => {
    const w = createWritable<string>({
      write: (s) => {
        console.log(s)
      },
      close: () => {},
      abort: () => {},
      highWaterMark: 100,
    })
    const _check: AssertEq<typeof w, WritableStream<string>> = true
    assertEquals(_check, true)
  })

  await step("config object (minimal) → WritableStream<T>", () => {
    const w = createWritable<number>({
      write: (n) => {
        console.log(n)
      },
    })
    const _check: AssertEq<typeof w, WritableStream<number>> = true
    assertEquals(_check, true)
  })
})
