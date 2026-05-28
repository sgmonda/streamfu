import { assert, assertEquals, assertRejects, assertThrows } from "asserts"
import { createReadable } from "./createReadable.ts"
import { branch } from "./branch.ts"
import { reduce } from "./reduce.ts"
import { list } from "./list.ts"

const TEST_CASES = [
  {
    title: "empty stream",
    iterable: [],
    sum: 0,
    mul: 1,
  },
  {
    title: "one item",
    iterable: [1],
    sum: 1,
    mul: 1,
  },
  {
    title: "many items",
    iterable: [1, 2, 6, 1],
    sum: 10,
    mul: 12,
  },
]

Deno.test("branch()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({
    title,
    iterable,
    sum,
    mul,
  }: (typeof TEST_CASES)[0]) {
    await step(title, async () => {
      const stream = createReadable(iterable)
      assertEquals(stream.locked, false)

      const branches = branch(stream, 5)
      assertEquals(branches.length, 5)

      assertEquals(await reduce(branches[0], sumReducer, 0), sum)
      assertEquals(await reduce(branches[1], sumReducer, 0), sum)
      assertEquals(await reduce(branches[2], mulReducer, 1), mul)
      assertEquals(await reduce(branches[3], mulReducer, 1), mul)
      assertEquals(await reduce(branches[4], mulReducer, 1), mul)
    })
  }
})

Deno.test("branch() error handling", async ({ step }) => {
  await step("n < 1 throws RangeError", () => {
    const stream = createReadable([1, 2, 3])
    assertThrows(() => branch(stream, 0), RangeError, "n must be >= 1")
  })

  await step("locked stream throws TypeError", () => {
    const stream = createReadable([1, 2, 3])
    stream.getReader() // locks the stream
    assertThrows(() => branch(stream, 2), TypeError)
  })

  await step("maxBuffer = 0 throws RangeError", () => {
    const stream = createReadable([1, 2, 3])
    assertThrows(() => branch(stream, 2, { maxBuffer: 0 }), RangeError)
  })

  await step("maxBuffer negative throws RangeError", () => {
    const stream = createReadable([1, 2, 3])
    assertThrows(() => branch(stream, 2, { maxBuffer: -1 }), RangeError)
  })

  await step("maxBuffer non-integer throws RangeError", () => {
    const stream = createReadable([1, 2, 3])
    assertThrows(() => branch(stream, 2, { maxBuffer: 1.5 }), RangeError)
  })
})

Deno.test("branch() with maxBuffer — baseline equivalence", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({
    title,
    iterable,
    sum,
    mul,
  }: (typeof TEST_CASES)[0]) {
    await step(`${title} — maxBuffer:8`, async () => {
      const stream = createReadable(iterable)
      const branches = branch(stream, 5, { maxBuffer: 8 })
      assertEquals(branches.length, 5)
      // Consume all branches in parallel so a slow consumer does not stall the others.
      const [a, b, c, d, e] = await Promise.all([
        reduce(branches[0], sumReducer, 0),
        reduce(branches[1], sumReducer, 0),
        reduce(branches[2], mulReducer, 1),
        reduce(branches[3], mulReducer, 1),
        reduce(branches[4], mulReducer, 1),
      ])
      assertEquals([a, b], [sum, sum])
      assertEquals([c, d, e], [mul, mul, mul])
    })
  }
})

Deno.test("branch() with maxBuffer — cross-branch backpressure", async ({ step }) => {
  await step("upstream pauses when the slow branch fills its buffer", async () => {
    let upstreamPulls = 0
    const upstream = new ReadableStream<number>({
      pull(controller) {
        upstreamPulls++
        controller.enqueue(upstreamPulls)
      },
    })
    const [fast, slow] = branch(upstream, 2, { maxBuffer: 2 })
    const fastReader = fast.getReader()
    // Read enough from fast to saturate slow's queue. With maxBuffer=2, the
    // first two reads succeed, and the third one must block because slow has
    // not consumed anything.
    await fastReader.read()
    await fastReader.read()
    const pending = fastReader.read()
    await new Promise((r) => setTimeout(r, 10))
    // Upstream pulls should be bounded by what fast consumed (2) plus what
    // slow can buffer (maxBuffer=2) = 4. If unbounded, this would already be
    // dozens of pulls behind the scenes.
    assert(upstreamPulls <= 4, `expected <=4 upstream pulls, got ${upstreamPulls}`)
    // Releasing slow unblocks fast.
    await slow.cancel()
    const next = await pending
    assertEquals(next.done, false)
    await fastReader.cancel()
  })

  await step("draining the slow branch lets the demultiplexer resume", async () => {
    let upstreamPulls = 0
    const upstream = new ReadableStream<number>({
      pull(controller) {
        upstreamPulls++
        controller.enqueue(upstreamPulls)
        if (upstreamPulls >= 50) controller.close()
      },
    })
    const [fast, slow] = branch(upstream, 2, { maxBuffer: 2 })
    const fastReader = fast.getReader()
    const slowReader = slow.getReader()
    await fastReader.read()
    await fastReader.read()
    // Third read on fast will block until slow drains.
    const pendingFast = fastReader.read()
    await new Promise((r) => setTimeout(r, 5))
    const pullsBefore = upstreamPulls
    // Drain two from slow → demultiplexer resumes.
    await slowReader.read()
    await slowReader.read()
    const r = await pendingFast
    assertEquals(r.done, false)
    assert(upstreamPulls > pullsBefore, "upstream should have resumed after slow branch drained")
    await fastReader.cancel()
    await slowReader.cancel()
  })
})

Deno.test("branch() with maxBuffer — cancellation", async ({ step }) => {
  await step("cancelling one branch releases the backpressure for the others", async () => {
    const upstream = new ReadableStream<number>({
      start(controller) {
        for (let i = 0; i < 100; i++) controller.enqueue(i)
        controller.close()
      },
    })
    const [a, b] = branch(upstream, 2, { maxBuffer: 2 })
    // Cancel b immediately — a should be able to drain the whole upstream.
    await b.cancel()
    const out = await list(a)
    assertEquals(out.length, 100)
    assertEquals(out[0], 0)
    assertEquals(out[99], 99)
  })

  await step("cancelling all branches cancels the upstream reader", async () => {
    let cancelled = false
    const upstream = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
      },
      cancel() {
        cancelled = true
      },
    })
    const [a, b] = branch(upstream, 2, { maxBuffer: 1 })
    await a.cancel()
    assertEquals(cancelled, false)
    await b.cancel()
    // After both branches cancel, the demultiplexer should propagate to upstream.
    await new Promise((r) => setTimeout(r, 10))
    assertEquals(cancelled, true)
  })

  await step("cancelling the same branch twice does not propagate twice", async () => {
    let cancelCount = 0
    const upstream = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
      },
      cancel() {
        cancelCount++
      },
    })
    const [a, b] = branch(upstream, 2, { maxBuffer: 1 })
    await a.cancel()
    await a.cancel() // second cancel on the already-cancelled branch should be a no-op
    assertEquals(cancelCount, 0)
    await b.cancel()
    await new Promise((r) => setTimeout(r, 10))
    assertEquals(cancelCount, 1)
  })
})

Deno.test("branch() with maxBuffer — upstream error", async ({ step }) => {
  await step("upstream error propagates to every active branch without wrapping", async () => {
    const boom = new Error("upstream boom")
    let pulls = 0
    const upstream = new ReadableStream<number>({
      pull(controller) {
        pulls++
        if (pulls === 1) {
          controller.enqueue(1)
          return
        }
        controller.error(boom)
      },
    })
    const [a, b] = branch(upstream, 2, { maxBuffer: 4 })
    const errA = await assertRejects(() => list(a))
    const errB = await assertRejects(() => list(b))
    assertEquals(errA, boom)
    assertEquals(errB, boom)
  })

  await step("upstream error does not surface in branches cancelled before it", async () => {
    const boom = new Error("late boom")
    const upstream = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.enqueue(2)
        queueMicrotask(() => controller.error(boom))
      },
    })
    const [a, b] = branch(upstream, 2, { maxBuffer: 2 })
    await a.cancel()
    const errB = await assertRejects(() => list(b))
    assertEquals(errB, boom)
  })
})

Deno.test("branch() with maxBuffer — edge cases", async ({ step }) => {
  await step("n=1 with maxBuffer behaves as a single forwarding stream", async () => {
    const stream = createReadable([1, 2, 3, 4, 5])
    const [only] = branch(stream, 1, { maxBuffer: 2 })
    assertEquals(await list(only), [1, 2, 3, 4, 5])
  })

  await step("maxBuffer:1 still works (smallest valid buffer)", async () => {
    const stream = createReadable([1, 2, 3])
    const [a, b] = branch(stream, 2, { maxBuffer: 1 })
    const [outA, outB] = await Promise.all([list(a), list(b)])
    assertEquals(outA, [1, 2, 3])
    assertEquals(outB, [1, 2, 3])
  })

  await step("empty stream with maxBuffer closes all branches cleanly", async () => {
    const stream = createReadable([] as number[])
    const branches = branch(stream, 3, { maxBuffer: 4 })
    const outs = await Promise.all(branches.map(list))
    assertEquals(outs, [[], [], []])
  })

  await step("explicit `opts: {}` behaves like no opts (uses tee path)", async () => {
    const stream = createReadable([1, 2, 3])
    const branches = branch(stream, 2, {})
    const [a, b] = await Promise.all([list(branches[0]), list(branches[1])])
    assertEquals(a, [1, 2, 3])
    assertEquals(b, [1, 2, 3])
  })
})

const sumReducer = (acc: number, v: number) => acc + v
const mulReducer = (acc: number, v: number) => acc * v
