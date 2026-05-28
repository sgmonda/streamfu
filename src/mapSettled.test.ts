import { assertEquals, assertRejects, assertThrows } from "asserts"
import { mapSettled, type SettledResult } from "./mapSettled.ts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"
import { filter } from "./filter.ts"
import { map } from "./map.ts"

Deno.test("mapSettled() concurrency validation", async ({ step }) => {
  const fn = (n: number) => Promise.resolve(n)

  await step("throws RangeError when concurrency is 0", () => {
    assertThrows(() => mapSettled(createReadable([1]), fn, { concurrency: 0 }), RangeError)
  })

  await step("throws RangeError when concurrency is negative", () => {
    assertThrows(() => mapSettled(createReadable([1]), fn, { concurrency: -1 }), RangeError)
  })

  await step("throws RangeError when concurrency is not an integer", () => {
    assertThrows(() => mapSettled(createReadable([1]), fn, { concurrency: 1.5 }), RangeError)
  })

  await step("throws RangeError when concurrency is Infinity", () => {
    assertThrows(() => mapSettled(createReadable([1]), fn, { concurrency: Infinity }), RangeError)
  })

  await step("curried form validates eagerly", () => {
    assertThrows(() => mapSettled(fn, { concurrency: 0 }), RangeError)
  })

  await step("default concurrency is accepted", () => {
    mapSettled(fn)
    mapSettled(createReadable([1]), fn)
  })
})

Deno.test("mapSettled() tagged results", async ({ step }) => {
  await step("all fulfilled: every chunk tagged with fulfilled + value + chunk + index", async () => {
    const out = await list(
      mapSettled(createReadable([10, 20, 30]), (n) => Promise.resolve(n * 2)),
    )
    assertEquals(out, [
      { status: "fulfilled", value: 20, chunk: 10, index: 0 },
      { status: "fulfilled", value: 40, chunk: 20, index: 1 },
      { status: "fulfilled", value: 60, chunk: 30, index: 2 },
    ])
  })

  await step("all rejected: every chunk tagged with rejected + reason + chunk + index", async () => {
    const boom = new Error("boom")
    const out = await list(
      mapSettled(createReadable(["a", "b"]), () => Promise.reject(boom)),
    )
    assertEquals(out, [
      { status: "rejected", reason: boom, chunk: "a", index: 0 },
      { status: "rejected", reason: boom, chunk: "b", index: 1 },
    ])
  })

  await step("mixed: stream does NOT abort on rejects; all chunks are tagged", async () => {
    const out = await list(
      mapSettled(createReadable([1, 2, 3, 4, 5]), (n) => {
        if (n % 2 === 0) return Promise.reject(new Error(`bad ${n}`))
        return Promise.resolve(n * 10)
      }),
    )
    assertEquals(out.length, 5)
    assertEquals(
      out.map((r) => r.status),
      ["fulfilled", "rejected", "fulfilled", "rejected", "fulfilled"],
    )
    // Even chunks captured with their reason; odd chunks emit value.
    assertEquals(out[0], { status: "fulfilled", value: 10, chunk: 1, index: 0 })
    assertEquals((out[1] as { reason: Error }).reason.message, "bad 2")
    assertEquals(out[2], { status: "fulfilled", value: 30, chunk: 3, index: 2 })
  })

  await step("sync throws (not just async rejects) are captured", async () => {
    const out = await list(
      mapSettled(createReadable([1, 2]), (n) => {
        if (n === 2) throw new Error("sync bad")
        return n
      }),
    )
    assertEquals(out[0], { status: "fulfilled", value: 1, chunk: 1, index: 0 })
    assertEquals(out[1].status, "rejected")
    assertEquals((out[1] as { reason: Error }).reason.message, "sync bad")
  })

  await step("empty stream emits nothing and closes", async () => {
    const out = await list(mapSettled(createReadable([] as number[]), (n) => n))
    assertEquals(out, [])
  })

  await step("preserves input order with ordered=true (default)", async () => {
    // Reverse-time tasks (i takes (N-i)ms): without ordering they'd come out reversed.
    const out = await list(
      mapSettled(
        createReadable([0, 1, 2, 3, 4]),
        (n) =>
          new Promise<number>((resolve) => {
            setTimeout(() => resolve(n * 100), (5 - n) * 5)
          }),
        { concurrency: 5 },
      ),
    )
    assertEquals(out.map((r) => r.status === "fulfilled" ? r.value : null), [0, 100, 200, 300, 400])
    assertEquals(out.map((r) => r.index), [0, 1, 2, 3, 4])
  })

  await step("ordered=false emits as tasks complete", async () => {
    const out = await list(
      mapSettled(
        createReadable([0, 1, 2, 3, 4]),
        (n) =>
          new Promise<number>((resolve) => {
            setTimeout(() => resolve(n), (5 - n) * 10)
          }),
        { concurrency: 5, ordered: false },
      ),
    )
    // Indices arrive in reverse completion order.
    assertEquals(out.map((r) => r.index), [4, 3, 2, 1, 0])
  })

  await step("respects concurrency cap (maxInflight === concurrency)", async () => {
    let maxInflight = 0
    let inflight = 0
    const input = Array.from({ length: 15 }, (_, i) => i)
    const out = await list(
      mapSettled(
        createReadable(input),
        async (n) => {
          inflight++
          if (inflight > maxInflight) maxInflight = inflight
          await new Promise((r) => setTimeout(r, 5))
          inflight--
          return n
        },
        { concurrency: 4 },
      ),
    )
    assertEquals(out.length, 15)
    assertEquals(maxInflight, 4)
  })
})

Deno.test("mapSettled() upstream errors propagate (vs fn errors which get tagged)", async ({ step }) => {
  await step("upstream that errors propagates as stream error, not a tagged result", async () => {
    const upstream = new ReadableStream<number>({
      start: (controller) => {
        controller.enqueue(1)
        controller.error(new Error("upstream broke"))
      },
    })
    await assertRejects(
      () => list(mapSettled(upstream, (n) => Promise.resolve(n))),
      Error,
      "upstream broke",
    )
  })
})

Deno.test("mapSettled() curried form", async ({ step }) => {
  await step("mapSettled(fn) returns a function", () => {
    assertEquals(typeof mapSettled<number, number>((n) => n), "function")
  })

  await step("curried form matches direct form", async () => {
    const fn = (n: number) => Promise.resolve(n * 3)
    const direct = await list(mapSettled(createReadable([1, 2, 3]), fn))
    const curried = await list(mapSettled(fn)(createReadable([1, 2, 3])))
    assertEquals(curried, direct)
  })

  await step("composes inside pipe() with filter/map (skipErrors recipe)", async () => {
    type Tagged = SettledResult<string, number>
    const out = await list(
      pipe(
        createReadable(["1", "two", "3", "four", "5"]),
        mapSettled((s: string) => {
          const n = Number(s)
          if (Number.isNaN(n)) throw new Error(`not a number: ${s}`)
          return n
        }),
        filter((r: Tagged) => r.status === "fulfilled"),
        map((r) => (r as Extract<Tagged, { status: "fulfilled" }>).value),
      ),
    )
    assertEquals(out, [1, 3, 5])
  })

  await step("type inference: result is ReadableStream<SettledResult<A, B>>", async () => {
    const op = mapSettled<string, number>((s) => Promise.resolve(parseInt(s, 10)))
    const out: ReadableStream<SettledResult<string, number>> = op(createReadable(["10"]))
    const collected = await list(out)
    assertEquals(collected.length, 1)
    assertEquals(collected[0].status, "fulfilled")
  })
})
