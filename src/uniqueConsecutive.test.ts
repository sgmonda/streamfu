import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { uniqueConsecutive } from "./uniqueConsecutive.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

Deno.test("uniqueConsecutive() basic cases", async ({ step }) => {
  await step("empty stream → empty output", async () => {
    const out = await list(uniqueConsecutive(createReadable([] as number[])))
    assertEquals(out, [])
  })

  await step("single chunk → single chunk out", async () => {
    const out = await list(uniqueConsecutive(createReadable([7])))
    assertEquals(out, [7])
  })

  await step("all chunks equal → only the first is emitted", async () => {
    const out = await list(uniqueConsecutive(createReadable([5, 5, 5, 5])))
    assertEquals(out, [5])
  })

  await step("alternating (1,2,1,2) → all four emitted (not consecutive)", async () => {
    const out = await list(uniqueConsecutive(createReadable([1, 2, 1, 2])))
    assertEquals(out, [1, 2, 1, 2])
  })

  await step("runs (1,1,2,2,3,3) → 3 emissions", async () => {
    const out = await list(uniqueConsecutive(createReadable([1, 1, 2, 2, 3, 3])))
    assertEquals(out, [1, 2, 3])
  })

  await step("two consecutive NaN both pass through (=== semantics)", async () => {
    const out = await list(uniqueConsecutive(createReadable([NaN, NaN, 1])))
    assertEquals(out.length, 3)
    assertEquals(Number.isNaN(out[0]), true)
    assertEquals(Number.isNaN(out[1]), true)
    assertEquals(out[2], 1)
  })
})

Deno.test("uniqueConsecutive() with keyFn", async ({ step }) => {
  await step("dedup runs by derived key", async () => {
    const events = [
      { signal: "ok", ts: 1 },
      { signal: "ok", ts: 2 },
      { signal: "warn", ts: 3 },
      { signal: "ok", ts: 4 },
    ]
    const out = await list(uniqueConsecutive(createReadable(events), (e) => e.signal))
    assertEquals(out.map((e) => e.signal), ["ok", "warn", "ok"])
    // The first chunk of each run is preserved with its original payload.
    assertEquals(out.map((e) => e.ts), [1, 3, 4])
  })

  await step("keyFn with index — runs by floor(i/2)", async () => {
    const out = await list(uniqueConsecutive(
      createReadable(["a", "b", "c", "d", "e"]),
      (_, i) => Math.floor(i / 2),
    ))
    // First chunk of each run (index 0, 2, 4) is emitted.
    assertEquals(out, ["a", "c", "e"])
  })

  await step("async keyFn", async () => {
    const out = await list(uniqueConsecutive(createReadable([1, 1, 2, 2, 3]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      return n
    }))
    assertEquals(out, [1, 2, 3])
  })
})

Deno.test("uniqueConsecutive() error handling", async ({ step }) => {
  await step("sync error in keyFn errors the resulting stream", async () => {
    const stream = uniqueConsecutive(createReadable([1, 2, 3]), (n) => {
      if (n === 2) throw new Error("bad key")
      return n
    })
    await assertRejects(() => list(stream), Error, "bad key")
  })

  await step("async error in keyFn errors the resulting stream", async () => {
    const stream = uniqueConsecutive(createReadable([1, 2, 3]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      if (n === 2) throw new Error("async bad")
      return n
    })
    await assertRejects(() => list(stream), Error, "async bad")
  })

  await step("upstream error propagates", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.enqueue(1)
        controller.error(new Error("upstream boom"))
      },
    })
    await assertRejects(() => list(uniqueConsecutive(failing)), Error, "upstream boom")
  })
})

Deno.test("uniqueConsecutive() scale — 10k all equal → single emission", async () => {
  const N = 10_000
  const out = await list(uniqueConsecutive(
    createReadable(Array.from({ length: N }, () => 1)),
  ))
  assertEquals(out, [1])
})

Deno.test("uniqueConsecutive() curried form", async ({ step }) => {
  await step("uniqueConsecutive() returns a function (no keyFn)", () => {
    const dedup = uniqueConsecutive<number>()
    assertEquals(typeof dedup, "function")
  })

  await step("uniqueConsecutive(fn) returns a function (with keyFn)", () => {
    const dedup = uniqueConsecutive<number, number>((n) => n)
    assertEquals(typeof dedup, "function")
  })

  await step("curried () matches direct form (no keyFn)", async () => {
    const input = [1, 1, 2, 2, 3]
    const direct = await list(uniqueConsecutive(createReadable(input)))
    const curried = await list(uniqueConsecutive<number>()(createReadable(input)))
    assertEquals(curried, direct)
    assertEquals(curried, [1, 2, 3])
  })

  await step("curried (fn) matches direct form (with keyFn)", async () => {
    const events = [{ s: "a" }, { s: "a" }, { s: "b" }]
    const direct = await list(uniqueConsecutive(createReadable(events), (e) => e.s))
    const curried = await list(uniqueConsecutive<{ s: string }, string>((e) => e.s)(createReadable(events)))
    assertEquals(curried, direct)
    assertEquals(curried.map((e) => e.s), ["a", "b"])
  })

  await step("composes inside pipe()", async () => {
    const result = await list(pipe(createReadable([1, 1, 2, 2, 3]), uniqueConsecutive<number>()))
    assertEquals(result, [1, 2, 3])
  })

  await step("curried function reusable across streams (independent state)", async () => {
    const dedup = uniqueConsecutive<number>()
    const a = await list(dedup(createReadable([1, 1, 2])))
    const b = await list(dedup(createReadable([1, 1, 2])))
    assertEquals(a, [1, 2])
    assertEquals(b, [1, 2])
  })
})

Deno.test("uniqueConsecutive() preserves first chunk of each run with full payload", async () => {
  const input = [
    { k: "a", v: 1 },
    { k: "a", v: 2 },
    { k: "b", v: 3 },
    { k: "b", v: 4 },
  ]
  const out = await list(uniqueConsecutive(createReadable(input), (r) => r.k))
  assertEquals(out.length, 2)
  assertEquals(out[0], { k: "a", v: 1 })
  assertEquals(out[1], { k: "b", v: 3 })
})
