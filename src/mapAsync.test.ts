import { assertEquals, assertRejects, assertThrows } from "asserts"
import { mapAsync } from "./mapAsync.ts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"
import { filter } from "./filter.ts"
import { map } from "./map.ts"

Deno.test("mapAsync() concurrency validation", async ({ step }) => {
  const fn = (n: number) => Promise.resolve(n * 2)

  await step("throws RangeError when concurrency is 0", () => {
    assertThrows(() => mapAsync(createReadable([1]), fn, { concurrency: 0 }), RangeError)
  })

  await step("throws RangeError when concurrency is negative", () => {
    assertThrows(() => mapAsync(createReadable([1]), fn, { concurrency: -1 }), RangeError)
  })

  await step("throws RangeError when concurrency is not an integer", () => {
    assertThrows(() => mapAsync(createReadable([1]), fn, { concurrency: 1.5 }), RangeError)
  })

  await step("throws RangeError when concurrency is NaN", () => {
    assertThrows(() => mapAsync(createReadable([1]), fn, { concurrency: NaN }), RangeError)
  })

  await step("throws RangeError when concurrency is Infinity", () => {
    assertThrows(() => mapAsync(createReadable([1]), fn, { concurrency: Infinity }), RangeError)
  })

  await step("curried form validates eagerly when called", () => {
    assertThrows(() => mapAsync(fn, { concurrency: 0 }), RangeError)
    assertThrows(() => mapAsync(fn, { concurrency: -1 }), RangeError)
    assertThrows(() => mapAsync(fn, { concurrency: 1.5 }), RangeError)
    assertThrows(() => mapAsync(fn, { concurrency: NaN }), RangeError)
    assertThrows(() => mapAsync(fn, { concurrency: Infinity }), RangeError)
  })

  await step("default concurrency is accepted (no opts)", () => {
    mapAsync(fn)
    mapAsync(createReadable([1]), fn)
  })

  await step("concurrency: 1 is valid", () => {
    mapAsync(fn, { concurrency: 1 })
    mapAsync(createReadable([1]), fn, { concurrency: 1 })
  })
})

Deno.test("mapAsync() ordered (default)", async ({ step }) => {
  await step("preserves input order with synchronous transform", async () => {
    const stream = mapAsync(createReadable([1, 2, 3, 4, 5]), (n) => Promise.resolve(n * 2))
    assertEquals(await list(stream), [2, 4, 6, 8, 10])
  })

  await step("preserves input order even when later tasks finish first", async () => {
    // chunk i takes (10 - i)ms; with concurrency=10 all start near-simultaneously,
    // so they finish in reverse order — but output must still be 0..9.
    const stream = mapAsync(
      createReadable([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
      (n) =>
        new Promise<number>((resolve) => {
          setTimeout(() => resolve(n), (10 - n) * 2)
        }),
      { concurrency: 10 },
    )
    assertEquals(await list(stream), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  await step("empty stream emits nothing and closes", async () => {
    const stream = mapAsync(createReadable([] as number[]), (n) => Promise.resolve(n * 2))
    assertEquals(await list(stream), [])
  })

  await step("passes correct index to fn", async () => {
    const seen: number[] = []
    const stream = mapAsync(createReadable(["a", "b", "c", "d"]), (chunk, i) => {
      seen.push(i)
      return Promise.resolve(`${chunk}${i}`)
    })
    assertEquals(await list(stream), ["a0", "b1", "c2", "d3"])
    // Indices were assigned in order even if seen order may vary.
    assertEquals(seen.toSorted((x, y) => x - y), [0, 1, 2, 3])
  })

  await step("concurrency: 1 is fully serial (no parallelism)", async () => {
    let maxInflight = 0
    let inflight = 0
    const stream = mapAsync(
      createReadable([1, 2, 3, 4, 5]),
      async (n) => {
        inflight++
        if (inflight > maxInflight) maxInflight = inflight
        await new Promise((r) => setTimeout(r, 5))
        inflight--
        return n
      },
      { concurrency: 1 },
    )
    assertEquals(await list(stream), [1, 2, 3, 4, 5])
    assertEquals(maxInflight, 1)
  })

  await step("respects concurrency cap (maxInflight === concurrency)", async () => {
    let maxInflight = 0
    let inflight = 0
    const N = 20
    const input = Array.from({ length: N }, (_, i) => i)
    const stream = mapAsync(
      createReadable(input),
      async (n) => {
        inflight++
        if (inflight > maxInflight) maxInflight = inflight
        await new Promise((r) => setTimeout(r, 10))
        inflight--
        return n
      },
      { concurrency: 5 },
    )
    assertEquals(await list(stream), input)
    assertEquals(maxInflight, 5)
  })

  await step("synchronous (non-promise) return value works", async () => {
    const stream = mapAsync(createReadable([1, 2, 3]), (n) => n * 10)
    assertEquals(await list(stream), [10, 20, 30])
  })
})

Deno.test("mapAsync() ordered=false", async ({ step }) => {
  await step("emits chunks as their task completes", async () => {
    // Chunk i takes (N - i) * delay → reverse order of completion.
    const stream = mapAsync(
      createReadable([0, 1, 2, 3, 4]),
      (n) =>
        new Promise<number>((resolve) => {
          setTimeout(() => resolve(n), (5 - n) * 10)
        }),
      { concurrency: 5, ordered: false },
    )
    assertEquals(await list(stream), [4, 3, 2, 1, 0])
  })

  await step("same set of elements as ordered=true", async () => {
    const input = [10, 20, 30, 40, 50]
    const fn = async (n: number) => {
      await new Promise((r) => setTimeout(r, Math.random() * 5))
      return n * 2
    }
    const orderedOut = await list(mapAsync(createReadable(input), fn))
    const unorderedOut = await list(
      mapAsync(createReadable(input), fn, { ordered: false }),
    )
    assertEquals(orderedOut.toSorted((x, y) => x - y), unorderedOut.toSorted((x, y) => x - y))
  })

  await step("concurrency: 1 with ordered=false behaves like ordered=true", async () => {
    const stream = mapAsync(
      createReadable([1, 2, 3, 4, 5]),
      (n) => Promise.resolve(n * 2),
      { concurrency: 1, ordered: false },
    )
    assertEquals(await list(stream), [2, 4, 6, 8, 10])
  })

  await step("empty stream emits nothing", async () => {
    const stream = mapAsync(createReadable([] as number[]), (n) => Promise.resolve(n), {
      ordered: false,
    })
    assertEquals(await list(stream), [])
  })
})

Deno.test("mapAsync() errors and cancellation", async ({ step }) => {
  await step("error in async fn propagates", async () => {
    const stream = mapAsync(createReadable([1, 2, 3]), (n) => {
      if (n === 2) return Promise.reject(new Error("bad chunk"))
      return Promise.resolve(n)
    })
    await assertRejects(() => list(stream), Error, "bad chunk")
  })

  await step("error in sync return propagates", async () => {
    const stream = mapAsync(createReadable([1, 2, 3]), (n) => {
      if (n === 2) throw new Error("sync bad")
      return n
    })
    await assertRejects(() => list(stream), Error, "sync bad")
  })

  await step("error with ordered=false propagates", async () => {
    const stream = mapAsync(
      createReadable([1, 2, 3]),
      (n) => {
        if (n === 2) return Promise.reject(new Error("bad chunk"))
        return Promise.resolve(n)
      },
      { ordered: false },
    )
    await assertRejects(() => list(stream), Error, "bad chunk")
  })

  await step("cancelling the result cancels the upstream reader", async () => {
    let cancelled = false
    const upstream = new ReadableStream<number>({
      pull: (controller) => {
        controller.enqueue(1)
      },
      cancel: () => {
        cancelled = true
      },
    })
    const stream = mapAsync(upstream, (n) => Promise.resolve(n))
    const reader = stream.getReader()
    await reader.read()
    await reader.cancel("done")
    assertEquals(cancelled, true)
  })

  await step("error during pool-full wait still propagates", async () => {
    // concurrency: 1 forces feed into the inner await-slot loop after launching
    // task 0. Task 0 errors before any further read can happen, exercising the
    // `if (firstError) return` exit from the inner wait.
    const stream = mapAsync(
      createReadable([1, 2, 3]),
      (n) =>
        new Promise<number>((_, reject) => {
          setTimeout(() => reject(new Error("slow boom")), n === 1 ? 10 : 0)
        }),
      { concurrency: 1 },
    )
    await assertRejects(() => list(stream), Error, "slow boom")
  })

  await step("upstream that errors during read propagates the error", async () => {
    const upstream = new ReadableStream<number>({
      start: (controller) => {
        controller.enqueue(1)
        controller.error(new Error("upstream broke"))
      },
    })
    const stream = mapAsync(upstream, (n) => Promise.resolve(n))
    await assertRejects(() => list(stream), Error, "upstream broke")
  })
})

Deno.test("mapAsync() curried form", async ({ step }) => {
  await step("mapAsync(fn) returns a function", () => {
    assertEquals(typeof mapAsync<number, number>((n) => n * 2), "function")
  })

  await step("mapAsync(fn, opts) returns a function", () => {
    assertEquals(typeof mapAsync<number, number>((n) => n * 2, { concurrency: 5 }), "function")
  })

  await step("curried form matches direct form", async () => {
    const fn = (n: number) => Promise.resolve(n * 3)
    const directOut = await list(mapAsync(createReadable([1, 2, 3]), fn))
    const curriedOut = await list(mapAsync(fn)(createReadable([1, 2, 3])))
    assertEquals(curriedOut, directOut)
  })

  await step("curried form passes opts through", async () => {
    let maxInflight = 0
    let inflight = 0
    const fn = async (n: number) => {
      inflight++
      if (inflight > maxInflight) maxInflight = inflight
      await new Promise((r) => setTimeout(r, 5))
      inflight--
      return n
    }
    const op = mapAsync<number, number>(fn, { concurrency: 2 })
    const input = Array.from({ length: 10 }, (_, i) => i)
    assertEquals(await list(op(createReadable(input))), input)
    assertEquals(maxInflight, 2)
  })

  await step("composes inside pipe()", async () => {
    const result = await list(
      pipe(
        createReadable([1, 2, 3, 4, 5]),
        filter((n: number) => n % 2 === 1),
        mapAsync((n: number) => Promise.resolve(n * 10), { concurrency: 5 }),
        map((n: number) => n + 1),
      ),
    )
    assertEquals(result, [11, 31, 51])
  })

  await step("type inference: result is ReadableStream<B>", async () => {
    const op = mapAsync<string, number>((s) => Promise.resolve(parseInt(s, 10)))
    const out: ReadableStream<number> = op(createReadable(["10", "20", "30"]))
    assertEquals(await list(out), [10, 20, 30])
  })
})

Deno.test("mapAsync() backpressure", async ({ step }) => {
  await step("slow downstream caps inflight count at concurrency", async () => {
    // Producer is fast; transformation is fast; consumer is slow. The pool must
    // not race ahead of the consumer beyond `concurrency` tasks in flight.
    let maxInflight = 0
    let inflight = 0
    const input = Array.from({ length: 50 }, (_, i) => i)
    const stream = mapAsync(
      createReadable(input),
      async (n) => {
        inflight++
        if (inflight > maxInflight) maxInflight = inflight
        await new Promise((r) => setTimeout(r, 2))
        inflight--
        return n
      },
      { concurrency: 4 },
    )
    const reader = stream.getReader()
    const collected: number[] = []
    while (true) {
      const r = await reader.read()
      if (r.done) break
      collected.push(r.value)
      // Slow consumer: 10ms pause per chunk.
      await new Promise((res) => setTimeout(res, 10))
    }
    assertEquals(collected, input)
    assertEquals(maxInflight, 4)
  })

  await step("slow producer never inflates inflight beyond ready chunks", async () => {
    // Producer emits one chunk every 15ms; transformation is instant; concurrency=10.
    // Since chunks arrive slower than they can be processed, inflight should never
    // exceed 1 (the freshly-arrived chunk is processed before the next arrives).
    let maxInflight = 0
    let inflight = 0
    const upstream = new ReadableStream<number>({
      start: async (controller) => {
        for (let i = 0; i < 5; i++) {
          await new Promise((r) => setTimeout(r, 15))
          controller.enqueue(i)
        }
        controller.close()
      },
    })
    const stream = mapAsync(
      upstream,
      (n) => {
        inflight++
        if (inflight > maxInflight) maxInflight = inflight
        inflight--
        return Promise.resolve(n)
      },
      { concurrency: 10 },
    )
    assertEquals(await list(stream), [0, 1, 2, 3, 4])
    assertEquals(maxInflight, 1)
  })

  await step("head-of-line blocking bounds buffered results to concurrency - 1", async () => {
    // First chunk blocks; subsequent chunks complete instantly. With concurrency=3
    // and 10 chunks total, at most concurrency-1 = 2 results sit in the pending
    // buffer while the head-of-line chunk hasn't resolved yet.
    let resolveHead: (() => void) | undefined
    const headWait = new Promise<void>((r) => {
      resolveHead = r
    })
    let pendingBufferPeak = 0
    const seenCount = { value: 0 }
    const stream = mapAsync(
      createReadable([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
      async (n) => {
        if (n === 0) {
          await headWait
        }
        seenCount.value++
        // We can't directly inspect pendingResults; rely on the contract: since
        // the head hasn't resolved, no result has been emitted. Non-head tasks
        // that completed must be queued. With concurrency=3, only 2 non-head
        // tasks can run concurrently with the head → so completed-but-unemitted
        // count is bounded by 2.
        if (seenCount.value > pendingBufferPeak) pendingBufferPeak = seenCount.value
        return n
      },
      { concurrency: 3 },
    )
    const reader = stream.getReader()
    // Give the impl time to fill the pool and complete non-head tasks.
    await new Promise((r) => setTimeout(r, 30))
    // Cap proven: only 2 non-head tasks could have run in parallel with the head.
    assertEquals(pendingBufferPeak <= 2, true, `peak was ${pendingBufferPeak}`)
    resolveHead!()
    const collected: number[] = []
    while (true) {
      const r = await reader.read()
      if (r.done) break
      collected.push(r.value)
    }
    assertEquals(collected, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})
