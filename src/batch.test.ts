import { assertEquals, assertThrows } from "asserts"
import { batch } from "./batch.ts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

Deno.test("batch()", async ({ step }) => {
  await step("groups chunks into arrays of given size", async () => {
    const stream = batch(createReadable([1, 2, 3, 4, 5, 6]), 3)
    assertEquals(await list(stream), [[1, 2, 3], [4, 5, 6]])
  })

  await step("emits a final partial batch with the remainder", async () => {
    const stream = batch(createReadable([1, 2, 3, 4, 5, 6, 7]), 3)
    assertEquals(await list(stream), [[1, 2, 3], [4, 5, 6], [7]])
  })

  await step("emits nothing for an empty stream", async () => {
    const stream = batch(createReadable([] as number[]), 3)
    assertEquals(await list(stream), [])
  })

  await step("size 1 emits singletons", async () => {
    const stream = batch(createReadable(["a", "b", "c"]), 1)
    assertEquals(await list(stream), [["a"], ["b"], ["c"]])
  })

  await step("throws RangeError when size is 0", () => {
    assertThrows(() => batch(createReadable([1, 2]), 0), RangeError)
  })

  await step("throws RangeError when size is negative", () => {
    assertThrows(() => batch(createReadable([1, 2]), -1), RangeError)
  })

  await step("throws RangeError when size is not an integer", () => {
    assertThrows(() => batch(createReadable([1, 2]), 1.5), RangeError)
  })
})

Deno.test("batch() curried form", async ({ step }) => {
  await step("batch(size) returns a function", () => {
    assertEquals(typeof batch<number>(2), "function")
  })

  await step("curried form matches the direct form", async () => {
    const input = [1, 2, 3, 4, 5]
    assertEquals(
      await list(batch<number>(2)(createReadable(input))),
      await list(batch(createReadable(input), 2)),
    )
  })

  await step("composes inside pipe()", async () => {
    const result = await list(pipe(createReadable([1, 2, 3, 4, 5]), batch<number>(2)))
    assertEquals(result, [[1, 2], [3, 4], [5]])
  })

  await step("validates size eagerly at curry time (before applying to stream)", () => {
    assertThrows(() => batch<number>(0), RangeError)
    assertThrows(() => batch<number>(-1), RangeError)
    assertThrows(() => batch<number>(1.5), RangeError)
  })
})
