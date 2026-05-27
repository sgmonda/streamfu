import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"

const TEST_CASES = [{
  title: "from an array",
  iterable: [1, "two", 3, "four"],
  expected: [1, "two", 3, "four"],
}, {
  title: "from a string",
  iterable: "onetwothree",
  expected: ["o", "n", "e", "t", "w", "o", "t", "h", "r", "e", "e"],
}, {
  title: "from a map",
  iterable: new Map([["one", 1], ["two", 2], ["three", 3]]),
  expected: [["one", 1], ["two", 2], ["three", 3]],
}, {
  title: "from a set",
  iterable: new Set([1, 2, 3]),
  expected: [1, 2, 3],
}, {
  title: "from an async iterable (generator)",
  iterable: (async function* () {
    yield { a: 1 }
    yield { b: 2 }
    yield { c: 3 }
  })(),
  expected: [{ a: 1 }, { b: 2 }, { c: 3 }],
}, {
  title: "from an async iterable (promise)",
  iterable: (async function* () {
    yield Promise.resolve(1)
    yield Promise.resolve(2)
    yield Promise.resolve(3)
  })(),
  expected: [1, 2, 3],
}]

Deno.test("createReadable()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, iterable, expected }: typeof TEST_CASES[number]) {
    await step(title, async () => {
      const readable = createReadable(iterable)
      const observed = await list(readable)
      assertEquals(observed, expected)
    })
  }
})

// On runtimes without a native ReadableStream.from() (Bun, browsers — see D.9),
// createReadable must fall back to its internal polyfill. We simulate that here
// by temporarily removing the static method.
Deno.test("createReadable() — polyfill fallback when ReadableStream.from is absent", async ({ step }) => {
  const nativeFrom = ReadableStream.from
  // deno-lint-ignore no-explicit-any
  delete (ReadableStream as any).from
  try {
    await step("from an array", async () => {
      assertEquals(await list(createReadable([1, 2, 3])), [1, 2, 3])
    })
    await step("from a string", async () => {
      assertEquals(await list(createReadable("ab")), ["a", "b"])
    })
  } finally {
    ReadableStream.from = nativeFrom
  }
})
