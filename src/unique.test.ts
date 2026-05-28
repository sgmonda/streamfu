import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { unique } from "./unique.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

Deno.test("unique() basic cases", async ({ step }) => {
  await step("empty stream → empty output", async () => {
    const out = await list(unique(createReadable([] as number[])))
    assertEquals(out, [])
  })

  await step("single chunk → single chunk out", async () => {
    const out = await list(unique(createReadable([42])))
    assertEquals(out, [42])
  })

  await step("no duplicates → all chunks forwarded in order", async () => {
    const out = await list(unique(createReadable([1, 2, 3, 4])))
    assertEquals(out, [1, 2, 3, 4])
  })

  await step("duplicates without keyFn → first occurrence wins", async () => {
    const out = await list(unique(createReadable([1, 2, 1, 3, 2, 4, 1])))
    assertEquals(out, [1, 2, 3, 4])
  })

  await step("strings dedup", async () => {
    const out = await list(unique(createReadable(["a", "b", "a", "c", "b"])))
    assertEquals(out, ["a", "b", "c"])
  })

  await step("two NaN collapse (Set semantics, SameValueZero)", async () => {
    const out = await list(unique(createReadable([NaN, 1, NaN, 2])))
    assertEquals(out.length, 3)
    assertEquals(Number.isNaN(out[0]), true)
    assertEquals(out[1], 1)
    assertEquals(out[2], 2)
  })
})

Deno.test("unique() with keyFn", async ({ step }) => {
  await step("dedup by derived key", async () => {
    const records = [
      { id: 1, name: "a" },
      { id: 2, name: "b" },
      { id: 1, name: "a-duplicate" },
      { id: 3, name: "c" },
    ]
    const out = await list(unique(createReadable(records), (r) => r.id))
    assertEquals(out.map((r) => r.id), [1, 2, 3])
    // First occurrence wins:
    assertEquals(out[0].name, "a")
  })

  await step("keyFn with index — dedup by parity of position", async () => {
    const out = await list(unique(createReadable(["w", "x", "y", "z", "q"]), (_, i) => i % 2))
    // Two parity classes → first of each wins: index 0 (w), index 1 (x).
    assertEquals(out, ["w", "x"])
  })

  await step("async keyFn", async () => {
    const out = await list(unique(createReadable([1, 2, 3, 4, 5]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      return n % 3
    }))
    // First chunk of each residue class wins → 1 (1%3=1), 2 (2%3=2), 3 (3%3=0).
    assertEquals(out, [1, 2, 3])
  })
})

Deno.test("unique() error handling", async ({ step }) => {
  await step("sync error in keyFn errors the resulting stream", async () => {
    const stream = unique(createReadable([1, 2, 3]), (n) => {
      if (n === 2) throw new Error("bad key")
      return n
    })
    await assertRejects(() => list(stream), Error, "bad key")
  })

  await step("async error in keyFn errors the resulting stream", async () => {
    const stream = unique(createReadable([1, 2, 3]), async (n) => {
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
        controller.enqueue(2)
        controller.error(new Error("upstream boom"))
      },
    })
    await assertRejects(() => list(unique(failing)), Error, "upstream boom")
  })
})

Deno.test("unique() curried form", async ({ step }) => {
  await step("unique() returns a function (no keyFn)", () => {
    const dedup = unique<number>()
    assertEquals(typeof dedup, "function")
  })

  await step("unique(fn) returns a function (with keyFn)", () => {
    const dedup = unique<number, number>((n) => n % 3)
    assertEquals(typeof dedup, "function")
  })

  await step("unique() curried applied later matches direct form (no keyFn)", async () => {
    const input = [1, 2, 1, 3, 2]
    const direct = await list(unique(createReadable(input)))
    const curried = await list(unique<number>()(createReadable(input)))
    assertEquals(curried, direct)
    assertEquals(curried, [1, 2, 3])
  })

  await step("unique(fn) curried applied later matches direct form", async () => {
    const records = [{ id: 1 }, { id: 2 }, { id: 1 }]
    const direct = await list(unique(createReadable(records), (r) => r.id))
    const curried = await list(unique<{ id: number }, number>((r) => r.id)(createReadable(records)))
    assertEquals(curried, direct)
    assertEquals(curried.map((r) => r.id), [1, 2])
  })

  await step("curried form composes inside pipe()", async () => {
    const result = await list(
      pipe(
        createReadable([1, 2, 1, 3, 2]),
        unique<number>(),
      ),
    )
    assertEquals(result, [1, 2, 3])
  })

  await step("curried function reusable across streams (each has its own Set)", async () => {
    const dedup = unique<number>()
    const a = await list(dedup(createReadable([1, 1, 2])))
    const b = await list(dedup(createReadable([1, 1, 2])))
    assertEquals(a, [1, 2])
    assertEquals(b, [1, 2])
  })
})

Deno.test("unique() scale — 10k all distinct, no hang", async () => {
  const N = 10_000
  const out = await list(unique(createReadable(Array.from({ length: N }, (_, i) => i))))
  assertEquals(out.length, N)
  assertEquals(out[0], 0)
  assertEquals(out[N - 1], N - 1)
})
