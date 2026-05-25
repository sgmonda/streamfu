import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { createWritable } from "./createWritable.ts"
import { drop } from "./drop.ts"
import { filter } from "./filter.ts"
import { flatMap } from "./flatMap.ts"
import { map } from "./map.ts"
import { pipeTo } from "./pipeTo.ts"
import { slice } from "./slice.ts"
import { take } from "./take.ts"
import { tap } from "./tap.ts"
import { uniqueConsecutive } from "./uniqueConsecutive.ts"

const errorAfter = <T>(items: T[], error: unknown): ReadableStream<T> => {
  let i = 0
  return new ReadableStream<T>({
    pull: (controller) => {
      if (i < items.length) {
        controller.enqueue(items[i++])
        return
      }
      controller.error(error)
    },
  })
}

const NO_TRANSFORM_CASES = [{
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
  for (const testCase of NO_TRANSFORM_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof NO_TRANSFORM_CASES[number]) {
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

Deno.test("pipeTo() — with intermediate transforms", async ({ step }) => {
  await step("1 transform: types and values flow through", async () => {
    const buffer: string[] = []
    await pipeTo(
      createReadable([1, 2, 3]),
      (r) => map(r, (n) => n.toFixed(2)),
      createWritable<string>((chunk) => {
        buffer.push(chunk)
      }),
    )
    assertEquals(buffer, ["1.00", "2.00", "3.00"])
  })

  await step("3 transforms: chain filter → map → take", async () => {
    const buffer: string[] = []
    await pipeTo(
      createReadable([1, 2, 3, 4, 5, 6]),
      (r) => filter(r, (n) => n % 2 === 0),
      (r) => map(r, (n) => `(${n})`),
      (r) => take(r, 2),
      createWritable<string>((chunk) => {
        buffer.push(chunk)
      }),
    )
    assertEquals(buffer, ["(2)", "(4)"])
  })

  await step("9 transforms: deep chain still infers the final type", async () => {
    const buffer: string[] = []
    await pipeTo(
      createReadable([1, 2, 3, 4, 5]),
      (r) => flatMap(r, (n) => [n, n]),
      (r) => filter(r, (n) => n > 1),
      (r) => uniqueConsecutive(r),
      (r) => map(r, (n) => n + 1),
      (r) => drop(r, 1),
      (r) => slice(r, 0, 3),
      (r) => map(r, (n) => n * 10),
      (r) => tap(r, () => {}),
      (r) => map(r, (n) => `#${n}`),
      createWritable<string>((chunk) => {
        buffer.push(chunk)
      }),
    )
    assertEquals(buffer, ["#40", "#50", "#60"])
  })
})

Deno.test("pipeTo() — error propagation", async ({ step }) => {
  await step("source error: promise rejects with the source's error", async () => {
    const buffer: number[] = []
    const writable = createWritable<number>((chunk) => {
      buffer.push(chunk)
    })
    const boom = new Error("source boom")
    await assertRejects(
      () => pipeTo(errorAfter([1, 2], boom), writable),
      Error,
      "source boom",
    )
    assertEquals(buffer, [1, 2])
  })

  await step("transform error: promise rejects and the failing chunk is not written", async () => {
    const buffer: number[] = []
    const writable = createWritable<number>((chunk) => {
      buffer.push(chunk)
    })
    await assertRejects(
      () =>
        pipeTo(
          createReadable([1, 2, 3]),
          (r) =>
            map(r, (n) => {
              if (n === 2) throw new Error("transform boom")
              return n
            }),
          writable,
        ),
      Error,
      "transform boom",
    )
    assertEquals(buffer, [1])
  })

  await step("sink error: promise rejects with the sink's error and cancels the source", async () => {
    let sourceCancelled = false
    const source = new ReadableStream<number>({
      start: (controller) => {
        controller.enqueue(1)
        controller.enqueue(2)
        controller.enqueue(3)
      },
      cancel: () => {
        sourceCancelled = true
      },
    })
    const writable = createWritable<number>(() => {
      throw new Error("sink boom")
    })
    await assertRejects(() => pipeTo(source, writable), Error, "sink boom")
    assertEquals(sourceCancelled, true)
  })
})
