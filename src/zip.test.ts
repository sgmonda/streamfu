import { zip } from "./zip.ts"
import { assertEquals, assertRejects } from "asserts"
import { list } from "./list.ts"
import { createReadable } from "./createReadable.ts"

const TEST_CASES = [{
  title: "no streams",
  streams: [],
  expected: [],
}, {
  title: "one stream",
  streams: [
    createReadable([1, 2, 3]),
  ],
  expected: [[1], [2], [3]],
}, {
  title: "one empty stream",
  streams: [
    createReadable([]),
  ],
  expected: [],
}, {
  title: "many streams",
  streams: [
    createReadable([1, 2, 3]),
    createReadable(["a", "b", "c", "d"]),
    createReadable([true, false, false, true, false]),
  ],
  expected: [[1, "a", true], [2, "b", false], [3, "c", false]],
}, {
  title: "many empty streams",
  streams: [
    createReadable([]),
    createReadable([]),
    createReadable([]),
  ],
  expected: [],
}]

Deno.test("zip() error propagation", async ({ step }) => {
  await step("error in one source stream propagates to consumer", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.error(new Error("zip source error"))
      },
    })
    const zipped = zip(failing, createReadable(["a", "b", "c"]))
    await assertRejects(
      () => list(zipped),
      Error,
      "zip source error",
    )
  })
})

Deno.test("zip()", async ({ step }) => {
  for (const { title, streams, expected } of TEST_CASES) {
    await step(title, async () => {
      const zipped = zip(...streams)
      assertEquals(await list(zipped), expected)
    })
  }
})

Deno.test("zip() cancellation", async ({ step }) => {
  await step("cancelling the output releases the lock on every input", async () => {
    // Same pattern as partition.test.ts:152-153 — verifies cancel propagates
    // from the output stream to every upstream reader, so they can be reused
    // or garbage-collected without leaking the lock.
    const s1 = createReadable([1, 2, 3, 4, 5])
    const s2 = createReadable(["a", "b", "c", "d", "e"])
    const zipped = zip(s1, s2)
    const reader = zipped.getReader()
    await reader.read() // force the first pull → opens readers on s1 and s2
    await reader.cancel("teardown")
    await new Promise((r) => setTimeout(r, 10))
    assertEquals(s1.locked, false)
    assertEquals(s2.locked, false)
  })

  await step("cancel before the first pull is a no-op on inputs", async () => {
    // Cancel arrives before any pull has opened the upstream readers — the
    // operator must short-circuit instead of trying to release locks it never
    // acquired. The input streams stay unlocked and can be reused.
    const s1 = createReadable([1, 2, 3])
    const s2 = createReadable(["a", "b", "c"])
    const zipped = zip(s1, s2)
    await zipped.cancel("teardown-before-pull")
    assertEquals(s1.locked, false)
    assertEquals(s2.locked, false)
  })
})
