import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { createWritable } from "./createWritable.ts"

const TEST_CASES = [{
  title: "collect a list of numbers into an empty array",
  conditions: {
    iterable: [1, 2, 3],
    buffer: [] as number[],
  },
  expected: [1, 2, 3],
}, {
  title: "collect a list of numbers into a non-empty array",
  conditions: {
    iterable: [1, 2, 3],
    buffer: [9, 9, 9],
  },
  expected: [9, 9, 9, 1, 2, 3],
}]

Deno.test("createWritable()", async ({ step }) => {
  for (const testCase of TEST_CASES) await runTest(testCase)

  async function runTest({ title, conditions, expected }: typeof TEST_CASES[number]) {
    const { iterable, buffer } = conditions
    await step(title, async () => {
      const writable = createWritable<number>((chunk) => {
        buffer.push(chunk)
      })
      const readable = createReadable(iterable)
      await readable.pipeTo(writable)
      assertEquals(buffer, expected)
    })
  }
})

Deno.test("createWritable() — config object", async ({ step }) => {
  await step("calls close() when the writer closes normally", async () => {
    let closed = false
    const buffer: number[] = []
    const writable = createWritable<number>({
      write: (n) => {
        buffer.push(n)
      },
      close: () => {
        closed = true
      },
    })
    await createReadable([1, 2, 3]).pipeTo(writable)
    assertEquals(buffer, [1, 2, 3])
    assertEquals(closed, true)
  })

  await step("calls abort() with the reason when the upstream errors", async () => {
    const upstreamError = new Error("upstream boom")
    let abortReason: unknown = "not-called"
    let closed = false
    const source = new ReadableStream<number>({
      start(controller) {
        controller.enqueue(1)
        controller.error(upstreamError)
      },
    })
    const writable = createWritable<number>({
      write: () => {},
      close: () => {
        closed = true
      },
      abort: (reason) => {
        abortReason = reason
      },
    })
    await assertRejects(() => source.pipeTo(writable), Error, "upstream boom")
    assertEquals(abortReason, upstreamError)
    assertEquals(closed, false)
  })

  await step("does not call close() when write() throws (writer errors instead)", async () => {
    const writeError = new Error("write boom")
    let abortCalled = false
    let closed = false
    const writable = createWritable<number>({
      write: () => {
        throw writeError
      },
      close: () => {
        closed = true
      },
      abort: () => {
        abortCalled = true
      },
    })
    await assertRejects(() => createReadable([1]).pipeTo(writable), Error, "write boom")
    assertEquals(closed, false)
    assertEquals(abortCalled, false)
  })

  await step("calls abort() when writer.abort() is invoked explicitly", async () => {
    const abortReason = new Error("manual abort")
    let captured: unknown = "not-called"
    const writable = createWritable<number>({
      write: () => {},
      abort: (reason) => {
        captured = reason
      },
    })
    const writer = writable.getWriter()
    await writer.abort(abortReason)
    assertEquals(captured, abortReason)
  })

  await step("highWaterMark configures the queue size (default 1)", () => {
    const defaultWritable = createWritable<number>({ write: () => {} })
    const defaultWriter = defaultWritable.getWriter()
    assertEquals(defaultWriter.desiredSize, 1)
    defaultWriter.releaseLock()

    const bufferedWritable = createWritable<number>({
      write: () => {},
      highWaterMark: 5,
    })
    const bufferedWriter = bufferedWritable.getWriter()
    assertEquals(bufferedWriter.desiredSize, 5)
    bufferedWriter.releaseLock()
  })
})
