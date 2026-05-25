import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { createWritable } from "./createWritable.ts"
import { pipeTo } from "./pipeTo.ts"

const TEST_CASES = [{
  title: "drains a list of numbers into a writable",
  conditions: {
    iterable: [1, 2, 3],
    buffer: [] as number[],
  },
  expected: [1, 2, 3],
}, {
  title: "appends to a non-empty buffer",
  conditions: {
    iterable: [1, 2, 3],
    buffer: [9, 9, 9],
  },
  expected: [9, 9, 9, 1, 2, 3],
}, {
  title: "resolves on empty stream without writing anything",
  conditions: {
    iterable: [] as number[],
    buffer: [] as number[],
  },
  expected: [],
}]

Deno.test("pipeTo() — no transforms", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[number]) {
    const { iterable, buffer } = conditions
    await step(title, async () => {
      const writable = createWritable<number>((chunk) => {
        buffer.push(chunk)
      })
      const readable = createReadable(iterable)
      await pipeTo(readable, writable)
      assertEquals(buffer, expected)
    })
  }
})
