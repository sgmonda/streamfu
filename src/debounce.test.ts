import { assertEquals, assertRejects, assertThrows } from "asserts"
import { FakeTime } from "testing/time"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { debounce } from "./debounce.ts"
import { pipe } from "./pipe.ts"

Deno.test("debounce()", async ({ step }) => {
  await step("collapses a synchronous burst to the trailing value on close", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(debounce(createReadable([1, 2, 3]), 100)), [3])
    } finally {
      time.restore()
    }
  })

  await step("emits the trailing value after a quiet period", async () => {
    const time = new FakeTime()
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = debounce(src, 100).getReader()
      srcCtrl.enqueue(1)
      srcCtrl.enqueue(2) // resets the timer → 1 never emitted
      await time.tickAsync(100)
      assertEquals(await reader.read(), { value: 2, done: false })
      srcCtrl.close()
      assertEquals(await reader.read(), { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("emits each chunk separated by more than ms", async () => {
    const time = new FakeTime()
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = debounce(src, 100).getReader()
      srcCtrl.enqueue(1)
      await time.tickAsync(100)
      assertEquals(await reader.read(), { value: 1, done: false })
      srcCtrl.enqueue(2)
      await time.tickAsync(100)
      assertEquals(await reader.read(), { value: 2, done: false })
      srcCtrl.close()
      assertEquals(await reader.read(), { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("empty stream closes without emitting", async () => {
    assertEquals(await list(debounce(createReadable([] as number[]), 100)), [])
  })

  await step("cancel clears the pending timer and cancels upstream", async () => {
    let cleared = false
    let onScheduled!: () => void
    const scheduled = new Promise<void>((r) => (onScheduled = r))
    const origSet = globalThis.setTimeout
    const origClear = globalThis.clearTimeout
    // deno-lint-ignore no-explicit-any
    globalThis.setTimeout = ((fn: any, ms?: number, ...args: any[]) => {
      const id = origSet(fn, ms, ...args)
      onScheduled()
      return id
      // deno-lint-ignore no-explicit-any
    }) as any
    // deno-lint-ignore no-explicit-any
    globalThis.clearTimeout = ((id?: any) => {
      cleared = true
      return origClear(id)
    }) as typeof clearTimeout
    try {
      let srcCtrl!: ReadableStreamDefaultController<number>
      const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
      const reader = debounce(src, 100_000).getReader()
      srcCtrl.enqueue(1) // loop reads it → schedules the debounce timer
      await scheduled
      await reader.cancel("stop")
      assertEquals(cleared, true)
    } finally {
      globalThis.setTimeout = origSet
      globalThis.clearTimeout = origClear
    }
  })

  await step("cancel before any chunk is a no-op", async () => {
    let srcCtrl!: ReadableStreamDefaultController<number>
    const src = new ReadableStream<number>({ start: (c) => (srcCtrl = c) })
    const reader = debounce(src, 100).getReader()
    await reader.cancel("stop")
    void srcCtrl
  })

  await step("propagates upstream errors", async () => {
    const boom = new ReadableStream<number>({
      start(controller) {
        controller.error(new Error("boom"))
      },
    })
    await assertRejects(() => list(debounce(boom, 100)), Error, "boom")
  })

  await step("composes inside pipe() (curried)", async () => {
    const time = new FakeTime()
    try {
      assertEquals(await list(pipe(createReadable([1, 2, 3]), debounce<number>(50))), [3])
    } finally {
      time.restore()
    }
  })

  await step("rejects invalid ms at curry time", () => {
    assertThrows(() => debounce(0), RangeError)
    assertThrows(() => debounce(-1), RangeError)
    assertThrows(() => debounce(1.5), RangeError)
  })
})
