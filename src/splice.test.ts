import { assertEquals } from "asserts/equals"
import { createReadable } from "./createReadable.ts"
import { splice } from "./splice.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

const TEST_CASES = [{
  title: "empty stream",
  conditions: {
    data: [],
    index: 8,
    replaced: 0,
    inserted: [],
  },
  expected: [],
}, {
  title: "single item stream, removing",
  conditions: {
    data: [33],
    index: 0,
    replaced: 1,
    inserted: [],
  },
  expected: [],
}, {
  title: "single item stream, inserting without removing",
  conditions: {
    data: [33],
    index: 0,
    replaced: 0,
    inserted: [44],
  },
  expected: [44, 33],
}, {
  title: "multiple items stream, removing",
  conditions: {
    data: [11, 22, 33, 44, 55],
    index: 2,
    replaced: 1,
    inserted: [],
  },
  expected: [11, 22, 44, 55],
}, {
  title: "multiple items stream, inserting without removing",
  conditions: {
    data: [11, 22, 33, 44, 55],
    index: 2,
    replaced: 0,
    inserted: [66, 77],
  },
  expected: [11, 22, 66, 77, 33, 44, 55],
}, {
  title: "start beyond stream length, inserting (insert at end)",
  conditions: {
    data: [11, 22, 33],
    index: 99,
    replaced: 1,
    inserted: [44, 55],
  },
  expected: [11, 22, 33, 44, 55],
}, {
  title: "start beyond stream length, no items to remove (insert at end)",
  conditions: {
    data: [11, 22, 33],
    index: 99,
    replaced: 0,
    inserted: [44],
  },
  expected: [11, 22, 33, 44],
}, {
  title: "insert at end of stream (start equals length)",
  conditions: {
    data: [11, 22, 33],
    index: 3,
    replaced: 0,
    inserted: [44, 55],
  },
  expected: [11, 22, 33, 44, 55],
}, {
  title: "multiple items stream, removing and inserting",
  conditions: {
    data: [11, 22, 33, 44, 55],
    index: 1,
    replaced: 2,
    inserted: [66, 77],
  },
  expected: [11, 66, 77, 44, 55],
}]

Deno.test("splice()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[0]) {
    await step(title, async () => {
      const readable = createReadable(conditions.data)
      const spliced = splice(readable, conditions.index, conditions.replaced, ...conditions.inserted)
      const observed = await list(spliced)
      assertEquals(observed, expected)
    })
  }
})

Deno.test("splice() curried form", async ({ step }) => {
  await step("splice(start, replaced) returns a function", () => {
    assertEquals(typeof splice<number>(1, 1), "function")
  })

  await step("splice(start, replaced, ...newItems) returns a function", () => {
    assertEquals(typeof splice<number>(1, 1, 99), "function")
  })

  await step("curried form matches the direct form (remove only)", async () => {
    const input = [1, 2, 3, 4, 5]
    assertEquals(
      await list(splice<number>(1, 2)(createReadable(input))),
      await list(splice(createReadable(input), 1, 2)),
    )
  })

  await step("curried form matches the direct form (insert without removing)", async () => {
    const input = [1, 2, 3]
    assertEquals(
      await list(splice<number>(1, 0, 99, 100)(createReadable(input))),
      await list(splice(createReadable(input), 1, 0, 99, 100)),
    )
  })

  await step("curried form matches the direct form (replace)", async () => {
    const input = [1, 2, 3, 4, 5]
    assertEquals(
      await list(splice<number>(1, 2, 99)(createReadable(input))),
      await list(splice(createReadable(input), 1, 2, 99)),
    )
  })

  await step("composes inside pipe()", async () => {
    const result = await list(pipe(createReadable([1, 2, 3, 4, 5]), splice<number>(2, 1, 99)))
    assertEquals(result, [1, 2, 99, 4, 5])
  })
})
