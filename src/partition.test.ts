import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { partition } from "./partition.ts"
import { list } from "./list.ts"

const TEST_CASES = [{
  title: "splits even and odd numbers",
  conditions: {
    iterable: [1, 2, 3, 4, 5, 6],
    predicate: (n: number) => n % 2 === 0,
  },
  expected: { matching: [2, 4, 6], nonMatching: [1, 3, 5] },
}, {
  title: "all chunks match → matching gets all",
  conditions: {
    iterable: [1, 2, 3, 4],
    predicate: () => true,
  },
  expected: { matching: [1, 2, 3, 4], nonMatching: [] as number[] },
}, {
  title: "no chunks match → nonMatching gets all",
  conditions: {
    iterable: [1, 2, 3, 4],
    predicate: () => false,
  },
  expected: { matching: [] as number[], nonMatching: [1, 2, 3, 4] },
}, {
  title: "empty stream → both sides empty",
  conditions: {
    iterable: [] as number[],
    predicate: (n: number) => n > 0,
  },
  expected: { matching: [] as number[], nonMatching: [] as number[] },
}, {
  title: "strings split by length",
  conditions: {
    iterable: ["one", "two", "three", "four", "five"],
    predicate: (s: string) => s.length > 3,
  },
  expected: { matching: ["three", "four", "five"], nonMatching: ["one", "two"] },
}]

Deno.test("partition()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[number]) {
    await step(title, async () => {
      const { iterable, predicate } = conditions
      // deno-lint-ignore no-explicit-any
      const [m, nm] = partition<any>(createReadable(iterable), predicate as any)
      const [mList, nmList] = await Promise.all([list(m), list(nm)])
      assertEquals(mList, expected.matching)
      assertEquals(nmList, expected.nonMatching)
    })
  }
})

Deno.test("partition() predicate index", async ({ step }) => {
  await step("predicate receives chunk index 0..N-1", async () => {
    const seen: number[] = []
    const [m, nm] = partition(createReadable(["a", "b", "c", "d"]), (_, i) => {
      seen.push(i)
      return i % 2 === 0
    })
    const [mList, nmList] = await Promise.all([list(m), list(nm)])
    assertEquals(mList, ["a", "c"])
    assertEquals(nmList, ["b", "d"])
    assertEquals(seen, [0, 1, 2, 3])
  })

  await step("predicate can mix chunk and index", async () => {
    const [m, nm] = partition(
      createReadable([10, 20, 30, 40, 50]),
      (chunk, i) => chunk > 10 && i < 3,
    )
    const [mList, nmList] = await Promise.all([list(m), list(nm)])
    assertEquals(mList, [20, 30])
    assertEquals(nmList, [10, 40, 50])
  })
})

Deno.test("partition() async predicate", async ({ step }) => {
  await step("async predicate preserves order on both sides", async () => {
    const [m, nm] = partition(createReadable([1, 2, 3, 4, 5]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      return n % 2 === 0
    })
    const [mList, nmList] = await Promise.all([list(m), list(nm)])
    assertEquals(mList, [2, 4])
    assertEquals(nmList, [1, 3, 5])
  })
})

Deno.test("partition() single evaluation per chunk", async () => {
  let calls = 0
  const [m, nm] = partition(createReadable([1, 2, 3, 4, 5]), (n) => {
    calls++
    return n > 2
  })
  await Promise.all([list(m), list(nm)])
  assertEquals(calls, 5)
})

Deno.test("partition() error handling", async ({ step }) => {
  await step("sync error in predicate aborts both sides", async () => {
    const [m, nm] = partition(createReadable([1, 2, 3]), (n) => {
      if (n === 2) throw new Error("bad")
      return true
    })
    await assertRejects(
      () => Promise.all([list(m), list(nm)]),
      Error,
      "bad",
    )
  })

  await step("async error in predicate aborts both sides", async () => {
    const [m, nm] = partition(createReadable([1, 2, 3]), async (n) => {
      await new Promise((r) => setTimeout(r, 1))
      if (n === 2) throw new Error("async bad")
      return true
    })
    await assertRejects(
      () => Promise.all([list(m), list(nm)]),
      Error,
      "async bad",
    )
  })

  await step("upstream error aborts both sides", async () => {
    const failing = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.error(new Error("upstream boom"))
      },
    })
    const [m, nm] = partition(failing, () => true)
    await assertRejects(
      () => Promise.all([list(m), list(nm)]),
      Error,
      "upstream boom",
    )
  })
})

Deno.test("partition() cancellation", async ({ step }) => {
  await step("cancelling matching ends nonMatching and releases upstream", async () => {
    const source = createReadable([1, 2, 3, 4, 5, 6])
    const [m, nm] = partition(source, (n) => n % 2 === 0)
    await m.cancel("done")
    await list(nm).catch(() => {})
    await new Promise((r) => setTimeout(r, 10))
    assertEquals(source.locked, false)
  })

  await step("cancelling nonMatching ends matching and releases upstream", async () => {
    const source = createReadable([1, 2, 3, 4, 5, 6])
    const [m, nm] = partition(source, (n) => n % 2 === 0)
    await nm.cancel("done")
    await list(m).catch(() => {})
    await new Promise((r) => setTimeout(r, 10))
    assertEquals(source.locked, false)
  })
})

Deno.test("partition() return type", async () => {
  const [m, nm] = partition(createReadable([1, 2, 3]), (n) => n > 1)
  const [mList, nmList]: [number[], number[]] = await Promise.all([list(m), list(nm)])
  assertEquals(mList, [2, 3])
  assertEquals(nmList, [1])
})
