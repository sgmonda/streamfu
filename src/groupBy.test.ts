import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { groupBy } from "./groupBy.ts"

Deno.test("groupBy() basic cases", async ({ step }) => {
  await step("empty stream → empty Map", async () => {
    const result = await groupBy(createReadable([] as number[]), (n) => n % 2)
    assertEquals(result.size, 0)
  })

  await step("single chunk → Map with one entry of one element", async () => {
    const result = await groupBy(createReadable([7]), (n) => n % 2)
    assertEquals(result.size, 1)
    assertEquals(result.get(1), [7])
  })

  await step("multiple chunks same key → single bucket preserving insertion order", async () => {
    const result = await groupBy(createReadable([2, 4, 6, 8]), () => "even")
    assertEquals(result.size, 1)
    assertEquals(result.get("even"), [2, 4, 6, 8])
  })

  await step("interleaved keys → one bucket per key, insertion order preserved", async () => {
    const result = await groupBy(
      createReadable([1, 2, 3, 4, 5, 6]),
      (n) => (n % 2 === 0 ? "even" : "odd"),
    )
    assertEquals(result.size, 2)
    assertEquals(result.get("even"), [2, 4, 6])
    assertEquals(result.get("odd"), [1, 3, 5])
  })

  await step("groups objects by a property", async () => {
    const users = [
      { name: "Ana", country: "ES" },
      { name: "Bob", country: "US" },
      { name: "Carlos", country: "ES" },
      { name: "Daria", country: "RU" },
    ]
    const result = await groupBy(createReadable(users), (u) => u.country)
    assertEquals(result.size, 3)
    assertEquals(result.get("ES")?.map((u) => u.name), ["Ana", "Carlos"])
    assertEquals(result.get("US")?.map((u) => u.name), ["Bob"])
    assertEquals(result.get("RU")?.map((u) => u.name), ["Daria"])
  })
})

Deno.test("groupBy() keyFn index", async () => {
  const result = await groupBy(
    createReadable(["a", "b", "c", "d", "e"]),
    (_, i) => (i % 2 === 0 ? "even-idx" : "odd-idx"),
  )
  assertEquals(result.get("even-idx"), ["a", "c", "e"])
  assertEquals(result.get("odd-idx"), ["b", "d"])
})

Deno.test("groupBy() async keyFn", async () => {
  const result = await groupBy(createReadable([1, 2, 3, 4]), async (n) => {
    await new Promise((r) => setTimeout(r, 1))
    return n > 2 ? "high" : "low"
  })
  assertEquals(result.get("low"), [1, 2])
  assertEquals(result.get("high"), [3, 4])
})

Deno.test("groupBy() error handling", async ({ step }) => {
  await step("sync error in keyFn rejects the promise", async () => {
    const source = createReadable([1, 2, 3])
    await assertRejects(
      () =>
        groupBy(source, (n) => {
          if (n === 2) throw new Error("bad key")
          return n
        }),
      Error,
      "bad key",
    )
    assertEquals(source.locked, false)
  })

  await step("async error in keyFn rejects the promise", async () => {
    const source = createReadable([1, 2, 3])
    await assertRejects(
      () =>
        groupBy(source, async (n) => {
          await new Promise((r) => setTimeout(r, 1))
          if (n === 2) throw new Error("async bad")
          return n
        }),
      Error,
      "async bad",
    )
    assertEquals(source.locked, false)
  })

  await step("upstream error rejects the promise", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.error(new Error("upstream boom"))
      },
    })
    await assertRejects(() => groupBy(failing, (n) => n), Error, "upstream boom")
  })
})

Deno.test("groupBy() releases reader after success", async () => {
  const source = createReadable([1, 2, 3])
  await groupBy(source, (n) => n % 2)
  assertEquals(source.locked, false)
})

Deno.test("groupBy() in-place bucket mutation (no O(n²) on a single key)", async () => {
  // 10k chunks, all same key. With spread the implementation would be O(n²);
  // mutation in place keeps it O(n) and the same bucket reference must grow.
  const N = 10_000
  const result = await groupBy(
    createReadable(Array.from({ length: N }, (_, i) => i)),
    () => "all",
  )
  assertEquals(result.size, 1)
  const bucket = result.get("all")!
  assertEquals(bucket.length, N)
  assertEquals(bucket[0], 0)
  assertEquals(bucket[N - 1], N - 1)
})

Deno.test("groupBy() returned Map is a real, mutable Map", async () => {
  const result = await groupBy(createReadable([1, 2, 3]), () => "k")
  result.set("new", [99])
  assertEquals(result.get("new"), [99])
  assertEquals(result.size, 2)
})
