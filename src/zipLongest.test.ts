import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { zipLongest } from "./zipLongest.ts"

Deno.test("zipLongest()", async ({ step }) => {
  await step("equal-length streams behave like zip", async () => {
    const result = await list(zipLongest(createReadable([1, 2, 3]), createReadable(["a", "b", "c"])))
    assertEquals(result, [[1, "a"], [2, "b"], [3, "c"]])
  })

  await step("runs to the longest, padding exhausted streams with undefined", async () => {
    const result = await list(zipLongest(createReadable(["Ada", "Lin"]), createReadable([90, 80, 70])))
    assertEquals(result, [["Ada", 90], ["Lin", 80], [undefined, 70]])
  })

  await step("does not drop chunks from the longer stream", async () => {
    // zip() would lose the 30 it pre-read; zipLongest must keep it.
    const result = await list(zipLongest(createReadable([1]), createReadable([10, 20, 30])))
    assertEquals(result, [[1, 10], [undefined, 20], [undefined, 30]])
  })

  await step("pads with a custom fillValue", async () => {
    const result = await list(
      zipLongest(createReadable(["Ada", "Lin"]), createReadable([90, 80, 70]), { fillValue: "?" }),
    )
    assertEquals(result, [["Ada", 90], ["Lin", 80], ["?", 70]])
  })

  await step("fillValue can be a falsy value like 0", async () => {
    const result = await list(zipLongest(createReadable([1, 2, 3]), createReadable([10]), { fillValue: 0 }))
    assertEquals(result, [[1, 10], [2, 0], [3, 0]])
  })

  await step("one empty stream still pads every tuple", async () => {
    const result = await list(zipLongest(createReadable([] as number[]), createReadable([1, 2])))
    assertEquals(result, [[undefined, 1], [undefined, 2]])
  })

  await step("all empty streams yield no tuples", async () => {
    const result = await list(zipLongest(createReadable([] as number[]), createReadable([] as string[])))
    assertEquals(result, [])
  })

  await step("combines three streams of different lengths", async () => {
    const result = await list(
      zipLongest(createReadable([1]), createReadable([10, 20]), createReadable([100, 200, 300])),
    )
    assertEquals(result, [
      [1, 10, 100],
      [undefined, 20, 200],
      [undefined, undefined, 300],
    ])
  })

  await step("propagates errors from any source", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.error(new Error("kaboom"))
      },
    })
    await assertRejects(() => list(zipLongest(createReadable([10, 20]), failing)), Error, "kaboom")
  })
})
