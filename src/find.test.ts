import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { find } from "./find.ts"

Deno.test("find() basic cases", async ({ step }) => {
  await step("empty stream → undefined", async () => {
    const observed = await find(createReadable([] as number[]), (n) => n > 0)
    assertEquals(observed, undefined)
  })

  await step("match in chunk 0 → returns that chunk", async () => {
    const observed = await find(createReadable([3, 1, 4, 1, 5]), (n) => n === 3)
    assertEquals(observed, 3)
  })

  await step("match in chunk N → returns that chunk", async () => {
    const observed = await find(createReadable([1, 2, 3, 4, 5]), (n) => n === 4)
    assertEquals(observed, 4)
  })

  await step("no match → undefined", async () => {
    const observed = await find(createReadable([1, 2, 3]), (n) => n > 100)
    assertEquals(observed, undefined)
  })

  await step("predicate receives index (0, 1, 2, …)", async () => {
    const seenIndices: number[] = []
    const observed = await find(createReadable(["a", "b", "c", "d"]), (_chunk, i) => {
      seenIndices.push(i)
      return i === 2
    })
    assertEquals(seenIndices, [0, 1, 2])
    assertEquals(observed, "c")
  })

  await step("match on object returns the exact reference", async () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }]
    const observed = await find(createReadable(items), (o) => o.id === 2)
    assertEquals(observed, items[1])
    assertEquals(observed === items[1], true)
  })

  await step("async predicate resolves true → returns the chunk", async () => {
    const observed = await find(createReadable([10, 20, 30]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      return n === 20
    })
    assertEquals(observed, 20)
  })

  await step("async predicate all false → undefined", async () => {
    const observed = await find(createReadable([10, 20, 30]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      return n > 100
    })
    assertEquals(observed, undefined)
  })

  await step("stream of undefined values: predicate matches first undefined → ambiguous undefined", async () => {
    // Documented footgun: when stream emits `undefined` legitimately, the caller
    // cannot distinguish "found and value is undefined" from "not found".
    // Same trade-off as Array.prototype.find.
    const observed = await find(createReadable([undefined, undefined]), () => true)
    assertEquals(observed, undefined)
  })
})

Deno.test("find() error handling", async ({ step }) => {
  await step("sync error in predicate rejects the promise", async () => {
    await assertRejects(
      () =>
        find(createReadable([1, 2, 3]), (n) => {
          if (n === 2) throw new Error("predicate boom")
          return false
        }),
      Error,
      "predicate boom",
    )
  })

  await step("async rejection in predicate rejects the promise", async () => {
    await assertRejects(
      () =>
        find(createReadable([1, 2, 3]), async (n) => {
          await new Promise((r) => setTimeout(r, 1))
          if (n === 2) throw new Error("async predicate boom")
          return false
        }),
      Error,
      "async predicate boom",
    )
  })

  await step("upstream error before match propagates", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.enqueue(2)
        controller.error(new Error("upstream boom"))
      },
    })
    await assertRejects(
      () => find(failing, (n) => n === 99),
      Error,
      "upstream boom",
    )
  })
})

Deno.test("find() early termination: does not pull beyond the match", async () => {
  let pullsAfterMatch = 0
  let pulled = 0
  const matchedAt = 5
  const stream = new ReadableStream<number>({
    pull(controller) {
      const n = pulled
      pulled++
      if (n > matchedAt) pullsAfterMatch++
      controller.enqueue(n)
      // Cap so the test cannot hang if early termination breaks.
      if (n >= 50) controller.close()
    },
  })
  const observed = await find(stream, (n) => n === matchedAt)
  assertEquals(observed, matchedAt)
  // Exactly one pull may sneak past while the predicate is being awaited, but
  // there must not be many more — verify the upstream was cancelled promptly.
  assertEquals(pullsAfterMatch <= 1, true, `pullsAfterMatch=${pullsAfterMatch}`)
})
