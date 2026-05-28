import { assert, assertEquals, assertInstanceOf, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { reduce } from "./reduce.ts"

const TEST_CASES = [{
  title: "sum a list of numbers",
  conditions: {
    iterable: [1, 2, 3],
    reducer: (accum: number, chunk: number) => accum + chunk,
    initialValue: 0,
  },
  expected: 6,
}, {
  title: "concatenate a list of strings",
  conditions: {
    iterable: ["one", "two", "three"],
    reducer: (accum: string, chunk: string) => accum + chunk,
    initialValue: "",
  },
  expected: "onetwothree",
}, {
  title: "concatenate a list of strings with their position",
  conditions: {
    iterable: ["zero", "one", "two"],
    reducer: (accum: string, chunk: string, index: number) => accum + `${index}:${chunk} `,
    initialValue: "",
  },
  expected: "0:zero 1:one 2:two ",
}, {
  title: "sum a list of numbers from their string representation",
  conditions: {
    iterable: ["2.34", "1.298", "33.003"],
    reducer: (accum: number, chunk: string) => accum + parseFloat(chunk),
    initialValue: 0,
  },
  expected: 36.641,
}, {
  title: "one item fails",
  conditions: {
    iterable: [1, 2, 3, "four"],
    reducer: (_acc: number, _chunk: number) => Promise.reject(new Error("crash")),
    initialValue: 0,
  },
  expected: null,
}]

Deno.test("reduce()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[number]) {
    const { iterable, reducer, initialValue } = conditions

    await step(title, async () => {
      const readable = createReadable(iterable)
      if (expected) {
        await testSuccess(readable)
      } else {
        await testFailure(readable)
      }
    })

    async function testSuccess(readable: ReadableStream) {
      const observed = await reduce(
        readable,
        reducer as (acc: unknown, chunk: unknown) => unknown,
        initialValue,
      )
      assertEquals(observed, expected)
    }

    async function testFailure(readable: ReadableStream) {
      try {
        await reduce(
          readable,
          reducer as (acc: unknown, chunk: unknown) => unknown,
          initialValue,
        )
        throw new Error("Expected an error")
      } catch (error: unknown) {
        if (!(error instanceof Error)) throw error
        assertEquals(error.message, "crash")
      }
    }
  }
})

Deno.test("reduce() without initialValue", async ({ step }) => {
  await step("uses the first chunk as the accumulator and skips fn for a single-chunk stream", async () => {
    let calls = 0
    const result = await reduce(createReadable([42]), (a: number, b: number) => {
      calls++
      return a + b
    })
    assertEquals(result, 42)
    assertEquals(calls, 0)
  })

  await step("invokes fn from the second chunk onwards", async () => {
    const result = await reduce(createReadable([1, 2, 3, 4]), (a, b) => a + b)
    assertEquals(result, 10)
  })

  await step("Math.max without remembering -Infinity", async () => {
    const result = await reduce(createReadable([4, 1, 9, 3]), (a, b) => Math.max(a, b))
    assertEquals(result, 9)
  })

  await step("index starts at 1 when initialValue is omitted (matches Array.prototype.reduce)", async () => {
    const seen: number[] = []
    await reduce(createReadable(["a", "b", "c", "d"]), (acc, chunk, index) => {
      seen.push(index)
      return acc + chunk
    })
    assertEquals(seen, [1, 2, 3])
  })

  await step("rejects with TypeError on an empty stream", async () => {
    const err = await assertRejects(() => reduce(createReadable([] as number[]), (a, b) => a + b))
    assertInstanceOf(err, TypeError)
    assert(err.message.includes("empty"))
  })

  await step("async reducer is awaited between chunks", async () => {
    const result = await reduce(
      createReadable([1, 2, 3]),
      async (acc: number, chunk: number) => {
        await Promise.resolve()
        return acc + chunk
      },
    )
    assertEquals(result, 6)
  })

  await step("a rejected reducer propagates without wrapping", async () => {
    const boom = new Error("reducer crash")
    const err = await assertRejects(() =>
      reduce(createReadable([1, 2, 3]), () => {
        throw boom
      })
    )
    assertEquals(err, boom)
  })

  await step("upstream error propagates without invoking the reducer past it", async () => {
    const boom = new Error("upstream crash")
    const upstream = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.enqueue(2)
        controller.error(boom)
      },
    })
    const err = await assertRejects(() => reduce(upstream, (a, b) => a + b))
    assertEquals(err, boom)
  })
})

Deno.test("reduce() backward compat — explicit init still works", async ({ step }) => {
  await step("index starts at 0 when initialValue is provided", async () => {
    const seen: number[] = []
    await reduce(
      createReadable(["a", "b", "c"]),
      (acc, chunk, index) => {
        seen.push(index)
        return acc + chunk
      },
      "",
    )
    assertEquals(seen, [0, 1, 2])
  })

  await step("empty stream with init resolves to init (not a TypeError)", async () => {
    const result = await reduce(createReadable([] as number[]), (a, b) => a + b, 99)
    assertEquals(result, 99)
  })

  await step("init of explicit `undefined` still triggers the seeded path", async () => {
    // arguments.length distinguishes "omitted" from "undefined", so this should NOT throw.
    const result = await reduce(
      createReadable([1, 2]),
      (acc: number | undefined, chunk: number) => (acc ?? 0) + chunk,
      undefined,
    )
    assertEquals(result, 3)
  })
})

Deno.test("reduce() type inference (compile-time)", () => {
  type _AssertEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
  const _checkSeedless = ((): _AssertEqual<
    ReturnType<typeof reduce<number>>,
    Promise<number>
  > => true)()
  const _checkSeeded = ((): _AssertEqual<
    ReturnType<typeof reduce<number, string>>,
    Promise<string>
  > => true)()
  assert(_checkSeedless)
  assert(_checkSeeded)
})
