import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { groupConsecutive } from "./groupConsecutive.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

Deno.test("groupConsecutive() basic cases", async ({ step }) => {
  await step("empty stream → no emissions", async () => {
    const out = await list(groupConsecutive(createReadable([] as number[]), (n) => n))
    assertEquals(out, [])
  })

  await step("single chunk → one emission with one element", async () => {
    const out = await list(groupConsecutive(createReadable([7]), (n) => n % 2))
    assertEquals(out, [[1, [7]]])
  })

  await step("all chunks same key → single emission with all chunks", async () => {
    const out = await list(groupConsecutive(createReadable([2, 4, 6, 8]), () => "even"))
    assertEquals(out, [["even", [2, 4, 6, 8]]])
  })

  await step("all chunks distinct keys → N emissions of one element each", async () => {
    const out = await list(groupConsecutive(createReadable([1, 2, 3, 4]), (n) => n))
    assertEquals(out, [[1, [1]], [2, [2]], [3, [3]], [4, [4]]])
  })

  await step("alternating runs (a,a,b,b,a,a) → 3 emissions", async () => {
    const out = await list(groupConsecutive(
      createReadable(["a", "a", "b", "b", "a", "a"]),
      (s) => s,
    ))
    assertEquals(out, [
      ["a", ["a", "a"]],
      ["b", ["b", "b"]],
      ["a", ["a", "a"]],
    ])
  })
})

Deno.test("groupConsecutive() keyFn index", async () => {
  // Groups in blocks of 2 by index.
  const out = await list(groupConsecutive(
    createReadable(["w", "x", "y", "z", "q"]),
    (_, i) => Math.floor(i / 2),
  ))
  assertEquals(out, [
    [0, ["w", "x"]],
    [1, ["y", "z"]],
    [2, ["q"]],
  ])
})

Deno.test("groupConsecutive() async keyFn", async () => {
  const out = await list(groupConsecutive(
    createReadable([1, 1, 2, 2, 3]),
    async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      return n
    },
  ))
  assertEquals(out, [
    [1, [1, 1]],
    [2, [2, 2]],
    [3, [3]],
  ])
})

Deno.test("groupConsecutive() error handling", async ({ step }) => {
  await step("sync error in keyFn errors the resulting stream", async () => {
    const stream = groupConsecutive(createReadable([1, 2, 3]), (n) => {
      if (n === 2) throw new Error("bad key")
      return n
    })
    await assertRejects(() => list(stream), Error, "bad key")
  })

  await step("async error in keyFn errors the resulting stream", async () => {
    const stream = groupConsecutive(createReadable([1, 2, 3]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      if (n === 2) throw new Error("async bad")
      return n
    })
    await assertRejects(() => list(stream), Error, "async bad")
  })

  await step("upstream error: resulting stream errors, partial run is NOT emitted", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.enqueue(1)
        controller.error(new Error("upstream boom"))
      },
    })
    const stream = groupConsecutive(failing, (n) => n)
    await assertRejects(() => list(stream), Error, "upstream boom")
  })
})

Deno.test("groupConsecutive() unordered input emits the same key multiple times", async () => {
  // Documented semantics: not a substitute for groupBy on unordered input.
  const out = await list(groupConsecutive(createReadable([1, 2, 1, 2, 1]), (n) => n))
  assertEquals(out, [
    [1, [1]],
    [2, [2]],
    [1, [1]],
    [2, [2]],
    [1, [1]],
  ])
})

Deno.test("groupConsecutive() curried form", async ({ step }) => {
  await step("groupConsecutive(fn) returns a function", () => {
    const runByMod = groupConsecutive<number, number>((n) => n % 2)
    assertEquals(typeof runByMod, "function")
  })

  await step("curried produces the same result as the direct form", async () => {
    const input = [1, 1, 2, 2, 3]
    const fn = (n: number) => n

    const direct = await list(groupConsecutive(createReadable(input), fn))
    const curried = await list(groupConsecutive(fn)(createReadable(input)))

    assertEquals(curried, direct)
    assertEquals(curried, [[1, [1, 1]], [2, [2, 2]], [3, [3]]])
  })

  await step("curried form composes inside pipe()", async () => {
    const result = await list(
      pipe(
        createReadable([1, 1, 2, 2, 3]),
        groupConsecutive<number, number>((n) => n),
      ),
    )
    assertEquals(result, [[1, [1, 1]], [2, [2, 2]], [3, [3]]])
  })

  await step("curried function is reusable across streams", async () => {
    const runByMod = groupConsecutive<number, number>((n) => n % 2)
    const a = await list(runByMod(createReadable([1, 3, 2, 4])))
    const b = await list(runByMod(createReadable([2, 1, 1])))
    assertEquals(a, [[1, [1, 3]], [0, [2, 4]]])
    assertEquals(b, [[0, [2]], [1, [1, 1]]])
  })
})

Deno.test("groupConsecutive() preserves insertion order within each run", async () => {
  const out = await list(groupConsecutive(
    createReadable([{ k: "x", v: 1 }, { k: "x", v: 2 }, { k: "y", v: 3 }, { k: "y", v: 4 }]),
    (r) => r.k,
  ))
  assertEquals(out.length, 2)
  assertEquals(out[0][0], "x")
  assertEquals(out[0][1].map((r) => r.v), [1, 2])
  assertEquals(out[1][0], "y")
  assertEquals(out[1][1].map((r) => r.v), [3, 4])
})
