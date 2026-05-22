import { assertEquals } from "asserts"
import { TransformStream } from "./system/stream.ts"
import type { StreamPipeFn, StreamReducer, StreamTransformer, StreamTuple } from "../mod.ts"

Deno.test("public types", async ({ step }) => {
  await step("StreamTransformer<A, B> describes a (chunk, index) => B | Promise<B>", () => {
    const sync: StreamTransformer<number, string> = (n, _i) => String(n)
    const async: StreamTransformer<number, string> = (n, _i) => Promise.resolve(String(n))
    assertEquals(sync(2, 0), "2")
    assertEquals(typeof async, "function")
  })

  await step("StreamPipeFn<A, B> covers function and TransformStream forms", () => {
    const asFn: StreamPipeFn<number, string> = (rs) => rs.pipeThrough(new TransformStream())
    const asTs: StreamPipeFn<number, string> = new TransformStream()
    assertEquals(typeof asFn, "function")
    assertEquals(asTs instanceof TransformStream, true)
  })

  await step("StreamReducer<T, A> describes (acc, chunk, index) => A | Promise<A>", () => {
    const sum: StreamReducer<number, number> = (acc, n, _i) => acc + n
    const async: StreamReducer<number, number> = (acc, n, _i) => Promise.resolve(acc + n)
    assertEquals(sum(1, 2, 0), 3)
    assertEquals(typeof async, "function")
  })

  await step("StreamTuple<T> infers chunk types from a tuple of ReadableStreams", () => {
    type T = StreamTuple<readonly [ReadableStream<number>, ReadableStream<string>]>
    const tuple: T = [1, "a"]
    assertEquals(tuple, [1, "a"])
  })
})
