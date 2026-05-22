import { assertEquals } from "asserts"
import type { StreamTransformer } from "../mod.ts"

Deno.test("public types", async ({ step }) => {
  await step("StreamTransformer<A, B> describes a (chunk, index) => B | Promise<B>", () => {
    const sync: StreamTransformer<number, string> = (n, _i) => String(n)
    const async: StreamTransformer<number, string> = (n, _i) => Promise.resolve(String(n))
    assertEquals(sync(2, 0), "2")
    assertEquals(typeof async, "function")
  })
})
