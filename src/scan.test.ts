import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { scan } from "./scan.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

Deno.test("scan() basic cases", async ({ step }) => {
  await step("empty stream → 0 emissions, closes cleanly", async () => {
    const out = await list(scan(createReadable([] as number[]), (acc, n) => acc + n, 0))
    assertEquals(out, [])
  })

  await step("single chunk → 1 emission: fn(init, chunk0, 0)", async () => {
    const out = await list(scan(createReadable([7]), (acc, n) => acc + n, 10))
    assertEquals(out, [17])
  })

  await step("running sum over [1,2,3] with seed 0 → [1,3,6]", async () => {
    const out = await list(scan(createReadable([1, 2, 3]), (acc, n) => acc + n, 0))
    assertEquals(out, [1, 3, 6])
  })

  await step("running product over [1,2,3,4] with seed 1 → [1,2,6,24]", async () => {
    const out = await list(scan(createReadable([1, 2, 3, 4]), (acc, n) => acc * n, 1))
    assertEquals(out, [1, 2, 6, 24])
  })

  await step("reducer receives index (0, 1, 2, …)", async () => {
    const seenIndices: number[] = []
    const out = await list(
      scan(createReadable(["a", "b", "c", "d"]), (acc, _chunk, i) => {
        seenIndices.push(i)
        return acc + 1
      }, 0),
    )
    assertEquals(seenIndices, [0, 1, 2, 3])
    assertEquals(out, [1, 2, 3, 4])
  })

  await step("reducer with type distinct from chunk type", async () => {
    type Item = { size: number }
    const items: Item[] = [{ size: 3 }, { size: 5 }, { size: 7 }]
    const out = await list(
      scan<Item, number>(createReadable(items), (acc, x) => acc + x.size, 0),
    )
    assertEquals(out, [3, 8, 15])
  })

  await step("async reducer preserves emission order", async () => {
    const out = await list(
      scan(createReadable([10, 20, 30]), async (acc, n) => {
        await new Promise((r) => setTimeout(r, 1))
        return acc + n
      }, 0),
    )
    assertEquals(out, [10, 30, 60])
  })
})

Deno.test("scan() error handling", async ({ step }) => {
  await step("sync error in reducer errors the resulting stream", async () => {
    const stream = scan(createReadable([1, 2, 3]), (acc, n) => {
      if (n === 2) throw new Error("bad reducer")
      return acc + n
    }, 0)
    await assertRejects(() => list(stream), Error, "bad reducer")
  })

  await step("async rejection in reducer errors the resulting stream", async () => {
    const stream = scan(createReadable([1, 2, 3]), async (acc, n) => {
      await new Promise((r) => setTimeout(r, 1))
      if (n === 2) throw new Error("async bad")
      return acc + n
    }, 0)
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
    await assertRejects(
      () => list(scan(failing, (acc, n) => acc + n, 0)),
      Error,
      "upstream boom",
    )
  })
})

Deno.test("scan() count-preservation: N chunks → N emissions", async () => {
  const N = 100
  const input = Array.from({ length: N }, (_, i) => i + 1)
  const out = await list(scan(createReadable(input), (acc, n) => acc + n, 0))
  assertEquals(out.length, N)
  // Last emission must equal sum 1..N = N*(N+1)/2.
  assertEquals(out[N - 1], (N * (N + 1)) / 2)
})

Deno.test("scan() curried form", async ({ step }) => {
  await step("scan(fn, init) returns a function", () => {
    const running = scan<number, number>((acc, n) => acc + n, 0)
    assertEquals(typeof running, "function")
  })

  await step("curried applied later matches direct form", async () => {
    const input = [1, 2, 3, 4]
    const direct = await list(scan(createReadable(input), (acc, n) => acc + n, 0))
    const curried = await list(scan<number, number>((acc, n) => acc + n, 0)(createReadable(input)))
    assertEquals(curried, direct)
    assertEquals(curried, [1, 3, 6, 10])
  })

  await step("composes inside pipe()", async () => {
    const out = await list(
      pipe(
        createReadable([1, 2, 3]),
        scan<number, number>((acc, n) => acc + n, 0),
      ),
    )
    assertEquals(out, [1, 3, 6])
  })

  await step("curried function reusable across streams (each invocation has its own acc)", async () => {
    const running = scan<number, number>((acc, n) => acc + n, 0)
    const a = await list(running(createReadable([1, 2, 3])))
    const b = await list(running(createReadable([10, 20, 30])))
    assertEquals(a, [1, 3, 6])
    assertEquals(b, [10, 30, 60])
  })

  await step("curried preserves accumulator type distinct from chunk type", async () => {
    type Item = { size: number }
    const items: Item[] = [{ size: 1 }, { size: 4 }]
    const out = await list(
      scan<Item, number>((acc, x) => acc + x.size, 0)(createReadable(items)),
    )
    assertEquals(out, [1, 5])
  })
})

Deno.test("scan() mutation footgun: emitting same reference shows same object N times", async () => {
  // The reducer mutates `acc` in place and returns the same reference.
  // Documented footgun: when collected by `list`, every position is the same object
  // with the final value. This test pins the behavior so a future change does not
  // alter it inadvertently.
  const out = await list(
    scan(createReadable([1, 2, 3]), (acc, n) => {
      acc.sum += n
      return acc
    }, { sum: 0 }),
  )
  assertEquals(out.length, 3)
  // All three entries are the same reference.
  assertEquals(out[0] === out[1], true)
  assertEquals(out[1] === out[2], true)
  // Final value reflects the last mutation.
  assertEquals(out[0].sum, 6)
  assertEquals(out[1].sum, 6)
  assertEquals(out[2].sum, 6)
})
