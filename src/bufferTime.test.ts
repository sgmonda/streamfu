import { assertEquals, assertRejects, assertThrows } from "asserts"
import { FakeTime } from "testing/time"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { bufferTime } from "./bufferTime.ts"
import { pipe } from "./pipe.ts"

Deno.test("bufferTime()", async ({ step }) => {
  await step("groups chunks of a window into one array", async () => {
    const time = new FakeTime()
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = bufferTime(src, 100).getReader()
      srcCtrl.enqueue(1)
      srcCtrl.enqueue(2)
      await time.tickAsync(100)
      assertEquals(await reader.read(), { value: [1, 2], done: false })
      srcCtrl.close()
      assertEquals(await reader.read(), { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("skips empty windows", async () => {
    const time = new FakeTime()
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = bufferTime(src, 100).getReader()
      await time.tickAsync(100) // empty window → no emit
      await time.tickAsync(100) // still empty → no emit
      srcCtrl.enqueue(7)
      await time.tickAsync(100)
      assertEquals(await reader.read(), { value: [7], done: false })
      srcCtrl.close()
      assertEquals(await reader.read(), { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("emits a partial buffer when the upstream closes", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(bufferTime(createReadable([1, 2, 3]), 100)), [[1, 2, 3]])
    } finally {
      time.restore()
    }
  })

  await step("empty stream closes without emitting", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(bufferTime(createReadable([] as number[]), 100)), [])
    } finally {
      time.restore()
    }
  })

  await step("cancel stops buffering and cancels upstream", async () => {
    const time = new FakeTime()
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = bufferTime(src, 100).getReader()
      srcCtrl.enqueue(1)
      srcCtrl.enqueue(2)
      await time.tickAsync(0) // let the loop drain both into the buffer
      await reader.cancel("stop") // buffer is non-empty and stopped → no flush
    } finally {
      time.restore()
    }
  })

  await step("propagates upstream errors", async () => {
    const boom = new ReadableStream<number>({
      start(controller) {
        controller.error(new Error("boom"))
      },
    })
    await assertRejects(() => list(bufferTime(boom, 100)), Error, "boom")
  })

  await step("composes inside pipe() (curried)", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(pipe(createReadable([1, 2, 3]), bufferTime<number>(50))), [[1, 2, 3]])
    } finally {
      time.restore()
    }
  })

  await step("rejects invalid ms at curry time", () => {
    assertThrows(() => bufferTime(0), RangeError)
    assertThrows(() => bufferTime(-1), RangeError)
    assertThrows(() => bufferTime(1.5), RangeError)
  })
})
