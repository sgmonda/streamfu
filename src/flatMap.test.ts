import { assertEquals } from "asserts/equals"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { flatMap } from "./flatMap.ts"
import { pipe } from "./pipe.ts"

const TEST_CASES = [{
  title: "empty stream",
  conditions: {
    input: [],
    mapper: (_: unknown) => 0,
  },
  expected: [],
}, {
  title: "flat stream",
  conditions: {
    input: [1, 2, 3, 4, 5],
    mapper: (value: number) => [value, value],
  },
  expected: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
}, {
  title: "nested stream",
  conditions: {
    input: [[1, 2], 3, [4, 5, [9], 10]],
    mapper: (value: number) => [value, value],
  },
  expected: [[1, 2], [1, 2], 3, 3, [4, 5, [9], 10], [4, 5, [9], 10]],
}]

Deno.test("flatMap()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[0]) {
    await step(title, async () => {
      const readable = createReadable(conditions.input)
      // deno-lint-ignore no-explicit-any
      const mapped = flatMap(readable, conditions.mapper as any)
      const observed = await list(mapped)
      assertEquals(observed, expected)
    })
  }
})

Deno.test("flatMap() curried form", async ({ step }) => {
  await step("flatMap(fn) returns a function", () => {
    const fn = flatMap<number, number>((n) => [n, n])
    assertEquals(typeof fn, "function")
  })

  await step("curried form matches the direct form", async () => {
    const input = [1, 2, 3]
    const mapper = (n: number) => [n, n * 10]

    const direct = await list(flatMap(createReadable(input), mapper))
    const curried = await list(flatMap(mapper)(createReadable(input)))

    assertEquals(curried, direct)
    assertEquals(curried, [1, 10, 2, 20, 3, 30])
  })

  await step("composes inside pipe()", async () => {
    const result = await list(
      pipe(
        createReadable([1, 2, 3]),
        flatMap<number, number>((n) => [n, -n]),
      ),
    )
    assertEquals(result, [1, -1, 2, -2, 3, -3])
  })
})
