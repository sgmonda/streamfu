import { assertEquals } from "asserts"
import { isReadableStream } from "./isReadableStream.ts"
import { createReadable } from "../createReadable.ts"

Deno.test("isReadableStream()", async ({ step }) => {
  await step("returns true for an actual ReadableStream", () => {
    const stream = createReadable([1, 2, 3])
    assertEquals(isReadableStream(stream), true)
  })

  await step("returns false for null", () => {
    assertEquals(isReadableStream(null), false)
  })

  await step("returns false for undefined", () => {
    assertEquals(isReadableStream(undefined), false)
  })

  await step("returns false for a plain function", () => {
    assertEquals(isReadableStream(() => 1), false)
  })

  await step("returns false for an object without getReader", () => {
    assertEquals(isReadableStream({ foo: "bar" }), false)
  })

  await step("returns false for an object with non-function getReader", () => {
    assertEquals(isReadableStream({ getReader: 42 }), false)
  })

  await step("returns false for primitives", () => {
    assertEquals(isReadableStream(0), false)
    assertEquals(isReadableStream(""), false)
    assertEquals(isReadableStream(true), false)
  })

  await step("returns false for arrays", () => {
    assertEquals(isReadableStream([1, 2, 3]), false)
  })
})
