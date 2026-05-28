import { assertEquals, assertRejects, assertThrows } from "asserts"
import { FakeTime } from "testing/time"
import { createReadable } from "./createReadable.ts"
import { delay } from "./delay.ts"
import { pipe } from "./pipe.ts"

Deno.test("delay()", async ({ step }) => {
  await step("emits each chunk after ms, preserving order", async () => {
    const time = new FakeTime()
    try {
      const reader = delay(createReadable([1, 2, 3]), 100).getReader()
      const r1 = reader.read()
      await time.tickAsync(100)
      assertEquals(await r1, { value: 1, done: false })
      const r2 = reader.read()
      await time.tickAsync(100)
      assertEquals(await r2, { value: 2, done: false })
      const r3 = reader.read()
      await time.tickAsync(100)
      assertEquals(await r3, { value: 3, done: false })
      const r4 = reader.read()
      await time.tickAsync(100)
      assertEquals(await r4, { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("does not emit before ms elapses", async () => {
    const time = new FakeTime()
    try {
      const reader = delay(createReadable([1]), 100).getReader()
      const r1 = reader.read()
      let resolved = false
      r1.then(() => (resolved = true))
      await time.tickAsync(99)
      assertEquals(resolved, false)
      await time.tickAsync(1)
      assertEquals(await r1, { value: 1, done: false })
    } finally {
      time.restore()
    }
  })

  await step("delay(0) emits on the next tick", async () => {
    const time = new FakeTime()
    try {
      const reader = delay(createReadable([7]), 0).getReader()
      const r1 = reader.read()
      await time.tickAsync(0)
      assertEquals(await r1, { value: 7, done: false })
    } finally {
      time.restore()
    }
  })

  await step("empty stream closes without emitting", async () => {
    const time = new FakeTime()
    try {
      const reader = delay(createReadable([] as number[]), 100).getReader()
      assertEquals(await reader.read(), { value: undefined, done: true })
    } finally {
      time.restore()
    }
  })

  await step("cancelling clears the pending timer", async () => {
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
      const reader = delay(createReadable([1, 2, 3]), 100_000).getReader()
      reader.read() // pulls a chunk → transform schedules a timer
      await scheduled // resolves exactly when setTimeout fires
      await reader.cancel("stop")
      assertEquals(cleared, true)
    } finally {
      globalThis.setTimeout = origSet
      globalThis.clearTimeout = origClear
    }
  })

  await step("cancelling before any chunk is scheduled is a no-op", async () => {
    const reader = delay(createReadable([1]), 100).getReader()
    await reader.cancel("stop") // no timer pending → clearTimeout not called
  })

  await step("propagates upstream errors", async () => {
    const time = new FakeTime()
    try {
      const boom = new ReadableStream<number>({
        start(controller) {
          controller.error(new Error("boom"))
        },
      })
      const reader = delay(boom, 100).getReader()
      await assertRejects(() => reader.read(), Error, "boom")
    } finally {
      time.restore()
    }
  })

  await step("composes inside pipe() (curried)", async () => {
    const time = new FakeTime()
    try {
      const reader = pipe(createReadable([1]), delay<number>(50)).getReader()
      const r1 = reader.read()
      await time.tickAsync(50)
      assertEquals(await r1, { value: 1, done: false })
    } finally {
      time.restore()
    }
  })

  await step("rejects invalid ms at curry time", () => {
    assertThrows(() => delay(-1), RangeError)
    assertThrows(() => delay(1.5), RangeError)
  })
})
