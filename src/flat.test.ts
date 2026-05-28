import { flat } from "./flat.ts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"
import { assertEquals } from "asserts/equals"

const TEST_CASES = [{
  title: "empty stream",
  conditions: {
    input: [],
    depth: 1,
  },
  expected: [],
}, {
  title: "flat stream, zero depth",
  conditions: {
    input: [1, 2, 3, 4, 5],
    depth: 0,
  },
  expected: [1, 2, 3, 4, 5],
}, {
  title: "flat stream",
  conditions: {
    input: [1, 2, 3, 4, 5],
    depth: 1,
  },
  expected: [1, 2, 3, 4, 5],
}, {
  title: "nested stream, zero depth",
  conditions: {
    input: [[1, 2], 3, [4, 5, [9], 10]],
    depth: 0,
  },
  expected: [[1, 2], 3, [4, 5, [9], 10]],
}, {
  title: "nested stream, default depth",
  conditions: {
    input: [[1, 2], 3, [4, 5, [9], 10]],
    depth: undefined,
  },
  expected: [1, 2, 3, 4, 5, [9], 10],
}, {
  title: "nested stream, partial depth",
  conditions: {
    input: [[1, 2], 3, [4, 5, [9], 10]],
    depth: 1,
  },
  expected: [1, 2, 3, 4, 5, [9], 10],
}, {
  title: "nested stream, full depth",
  conditions: {
    input: [[1, 2], 3, [4, 5, [9], 10]],
    depth: 2,
  },
  expected: [1, 2, 3, 4, 5, 9, 10],
}, {
  title: "nested stream, infinity depth",
  conditions: {
    input: [[1, 2], 3, [4, 5, [9, [10]], 11]],
    depth: Infinity,
  },
  expected: [1, 2, 3, 4, 5, 9, 10, 11],
}]

Deno.test("flat()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[0]) {
    await step(title, async () => {
      const readable = createReadable(conditions.input)
      const flatten = flat(readable, conditions.depth)
      const observed = await list(flatten)
      assertEquals(observed, expected)
    })
  }
})

Deno.test("flat() curried form", async ({ step }) => {
  await step("flat() with no args returns a function (default depth 1)", () => {
    assertEquals(typeof flat(), "function")
  })

  await step("flat(depth) returns a function", () => {
    assertEquals(typeof flat(2), "function")
  })

  await step("flat() curried matches the direct form with default depth", async () => {
    const input = [[1, 2], 3, [4, 5]]
    assertEquals(
      await list(flat()(createReadable(input))),
      await list(flat(createReadable(input))),
    )
  })

  await step("flat(2) curried matches flat(stream, 2)", async () => {
    const input = [[1, 2], 3, [4, 5, [9], 10]]
    assertEquals(
      await list(flat(2)(createReadable(input))),
      await list(flat(createReadable(input), 2)),
    )
  })

  await step("composes inside pipe()", async () => {
    const result = await list(pipe(createReadable([[1, 2], [3, 4]]), flat()))
    assertEquals(result, [1, 2, 3, 4])
  })
})
