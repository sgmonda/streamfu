import { assertEquals, assertRejects } from "asserts"
import { map } from "./map.ts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

const TEST_CASES = [{
  title: "double a list of numbers",
  conditions: {
    iterable: [1, 2, 3],
    transforms: [
      (item: number) => item * 2,
    ],
  },
  expected: [2, 4, 6],
}, {
  title: "parse a list of strings to numbers",
  conditions: {
    iterable: ["1", "2", "3"],
    transforms: [
      (num: string) => parseInt(num, 10),
    ],
  },
  expected: [1, 2, 3],
}, {
  title: "transform a list of strings to uppercase",
  conditions: {
    iterable: ["one", "two", "three"],
    transforms: [
      (item: string) => item.toUpperCase(),
    ],
  },
  expected: ["ONE", "TWO", "THREE"],
}, {
  title: "transform a list of strings to their length",
  conditions: {
    iterable: ["one", "two", "three"],
    transforms: [
      (item: string) => item.length,
    ],
  },
  expected: [3, 3, 5],
}, {
  title: "many transformations",
  conditions: {
    iterable: ["1", "2", "3"],
    transforms: [
      (num: string) => parseInt(num, 10),
      (item: number) => item * 2.1299,
      (item: number) => item.toFixed(3),
    ],
  },
  expected: ["2.130", "4.260", "6.390"],
}, {
  title: "remove non-json-serializable items",
  conditions: {
    iterable: [1, "2", 3, () => 23, { four: 4 }, [5]],
    transforms: [
      JSON.stringify,
      (chunk: unknown) => {
        try {
          return JSON.parse(chunk as string)
        } catch (_) {
          return undefined
        }
      },
    ],
  },
  expected: [1, "2", 3, undefined, { four: 4 }, [5]],
}]

Deno.test("map() type inference", async ({ step }) => {
  await step("single transformer: infers input from stream and output from return type", async () => {
    const result: ReadableStream<string> = map(createReadable([1, 2, 3]), (chunk) => chunk.toFixed(2))
    // @ts-expect-error: ReadableStream<string> is not assignable to ReadableStream<number>
    const _negative: ReadableStream<number> = map(createReadable([1, 2, 3]), (chunk) => chunk.toFixed(2))
    assertEquals(await list(result), ["1.00", "2.00", "3.00"])
  })

  await step("two transformers: second input inferred from first output", async () => {
    const result: ReadableStream<string> = map(
      createReadable([1, 2, 3]),
      (chunk) => chunk * 2,
      (piece) => piece.toFixed(2),
    )
    // @ts-expect-error: ReadableStream<string> is not assignable to ReadableStream<number>
    const _negative: ReadableStream<number> = map(
      createReadable([1, 2, 3]),
      (chunk) => chunk * 2,
      (piece) => piece.toFixed(2),
    )
    assertEquals(await list(result), ["2.00", "4.00", "6.00"])
  })

  await step("three transformers: full chain inference across types", async () => {
    const result: ReadableStream<boolean> = map(
      createReadable(["1", "2", "3"]),
      (chunk) => parseInt(chunk, 10),
      (num) => num * 2.5,
      (num) => num > 3,
    )
    // @ts-expect-error: ReadableStream<boolean> is not assignable to ReadableStream<string>
    const _negative: ReadableStream<string> = map(
      createReadable(["1", "2", "3"]),
      (chunk) => parseInt(chunk, 10),
      (num) => num * 2.5,
      (num) => num > 3,
    )
    assertEquals(await list(result), [false, true, true])
  })
})

Deno.test("map() chunk index", async ({ step }) => {
  await step("single transformer receives chunk index 0..N-1", async () => {
    const seen: number[] = []
    const stream = map(createReadable(["a", "b", "c", "d"]), (chunk, i) => {
      seen.push(i)
      return `${chunk}${i}`
    })
    assertEquals(await list(stream), ["a0", "b1", "c2", "d3"])
    assertEquals(seen, [0, 1, 2, 3])
  })

  await step("chained transformers all receive the same index for the same chunk", async () => {
    const seenFn1: number[] = []
    const seenFn2: number[] = []
    const seenFn3: number[] = []
    const stream = map(
      createReadable([10, 20, 30, 40, 50]),
      (chunk, i) => {
        seenFn1.push(i)
        return chunk
      },
      (chunk, i) => {
        seenFn2.push(i)
        return chunk
      },
      (chunk, i) => {
        seenFn3.push(i)
        return chunk
      },
    )
    assertEquals(await list(stream), [10, 20, 30, 40, 50])
    assertEquals(seenFn1, [0, 1, 2, 3, 4])
    assertEquals(seenFn2, [0, 1, 2, 3, 4])
    assertEquals(seenFn3, [0, 1, 2, 3, 4])
  })
})

Deno.test("map() error propagation", async ({ step }) => {
  await step("sync error in transformer rejects the consuming promise", async () => {
    const readable = createReadable([1, 2, "hello" as unknown as number])
    const mapped = map(readable, (chunk) => chunk.toFixed(2))
    await assertRejects(
      () => list(mapped),
      TypeError,
    )
  })

  await step("async error in transformer rejects the consuming promise", async () => {
    const readable = createReadable([1, 2, 3])
    const mapped = map(readable, (chunk) => {
      if (chunk === 3) throw new Error("bad chunk")
      return chunk * 2
    })
    await assertRejects(
      () => list(mapped),
      Error,
      "bad chunk",
    )
  })

  await step("error in chained transformers rejects the consuming promise", async () => {
    const readable = createReadable([1, 2, "hello" as unknown as number])
    const mapped = map(
      readable,
      (chunk) => chunk.toFixed(2),
      (chunk) => Number(chunk) / 2,
    )
    await assertRejects(
      () => list(mapped),
      TypeError,
    )
  })
})

Deno.test("map()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[number]) {
    const { iterable, transforms } = conditions
    await step(title, async () => {
      const readable = createReadable(iterable)
      const stream = map(readable as ReadableStream, ...transforms as ((chunk: unknown) => unknown)[])
      const observed = await list(stream)
      assertEquals(observed, expected)
    })
  }
})

Deno.test("map() curried form", async ({ step }) => {
  await step("map(fn) returns a function", () => {
    assertEquals(typeof map<number, number>((n) => n * 2), "function")
  })

  await step("single-transform curried matches direct form", async () => {
    const input = [1, 2, 3]
    const double = (n: number) => n * 2
    assertEquals(
      await list(map(double)(createReadable(input))),
      await list(map(createReadable(input), double)),
    )
  })

  await step("3-transform curried preserves type inference through the chain", async () => {
    const result = await list(
      map(
        (s: string) => parseInt(s, 10),
        (n: number) => n * 2,
        (n: number) => `n=${n}`,
      )(createReadable(["1", "2", "3"])),
    )
    assertEquals(result, ["n=2", "n=4", "n=6"])
  })

  await step("composes inside pipe()", async () => {
    const result = await list(
      pipe(
        createReadable([1, 2, 3]),
        map<number, number>((n) => n * 10),
      ),
    )
    assertEquals(result, [10, 20, 30])
  })

  await step("variadic catch-all curried (10+ transforms) still works", async () => {
    // Each transformer adds 1; 11 of them turns 0 → 11.
    const inc = (n: number) => n + 1
    const result = await list(
      map(inc, inc, inc, inc, inc, inc, inc, inc, inc, inc, inc)(createReadable([0, 5])),
    )
    assertEquals(result, [11, 16])
  })

  await step("curried form receives the chunk index", async () => {
    const seen: number[] = []
    const stream = map<string, string>((c, i) => {
      seen.push(i)
      return c
    })(createReadable(["a", "b", "c"]))
    assertEquals(await list(stream), ["a", "b", "c"])
    assertEquals(seen, [0, 1, 2])
  })
})
