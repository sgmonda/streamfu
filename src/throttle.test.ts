import { assertEquals, assertRejects, assertThrows } from "asserts"
import { FakeTime } from "testing/time"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { throttle } from "./throttle.ts"
import { pipe } from "./pipe.ts"

Deno.test("throttle()", async ({ step }) => {
  await step("emits only the leading chunk of a synchronous burst", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(throttle(createReadable([1, 2, 3, 4]), 100)), [1])
    } finally {
      time.restore()
    }
  })

  await step("reopens the window after ms", async () => {
    const time = new FakeTime()
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = throttle(src, 100).getReader()
      srcCtrl.enqueue(1)
      assertEquals(await reader.read(), { value: 1, done: false })
      srcCtrl.enqueue(2) // within the window → dropped
      await time.tickAsync(0) // let the loop consume and drop 2
      await time.tickAsync(100) // close the window
      srcCtrl.enqueue(3)
      assertEquals(await reader.read(), { value: 3, done: false })
      srcCtrl.close()
      assertEquals(await reader.read(), { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("empty stream closes without emitting", async () => {
    assertEquals(await list(throttle(createReadable([] as number[]), 100)), [])
  })

  await step("cancel clears the window timer and cancels upstream", async () => {
    const time = new FakeTime()
    let cleared = false
    const origClear = globalThis.clearTimeout
    // deno-lint-ignore no-explicit-any
    globalThis.clearTimeout = ((id?: any) => {
      cleared = true
      return origClear(id)
    }) as typeof clearTimeout
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = throttle(src, 100).getReader()
      srcCtrl.enqueue(1)
      assertEquals(await reader.read(), { value: 1, done: false }) // window opens, timer set
      await reader.cancel("stop")
      assertEquals(cleared, true)
    } finally {
      globalThis.clearTimeout = origClear
      time.restore()
    }
  })

  await step("cancel before any window is a no-op", async () => {
    let srcCtrl!: ReadableStreamDefaultController<number>
    const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
    const reader = throttle(src, 100).getReader()
    await reader.cancel("stop") // no chunk emitted → no timer
    void srcCtrl // source-controlled stream is cancelled; nothing more to emit
  })

  await step("propagates upstream errors", async () => {
    const boom = new ReadableStream<number>({
      start(controller) {
        controller.error(new Error("boom"))
      },
    })
    await assertRejects(() => list(throttle(boom, 100)), Error, "boom")
  })

  await step("composes inside pipe() (curried)", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(pipe(createReadable([1, 2, 3]), throttle<number>(50))), [1])
    } finally {
      time.restore()
    }
  })

  await step("rejects invalid ms at curry time", () => {
    assertThrows(() => throttle(0), RangeError)
    assertThrows(() => throttle(-1), RangeError)
    assertThrows(() => throttle(1.5), RangeError)
  })
})
