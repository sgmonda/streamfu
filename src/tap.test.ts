import { assertEquals, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { tap } from "./tap.ts"
import { pipe } from "./pipe.ts"

Deno.test("tap()", async ({ step }) => {
  await step("forwards every chunk untouched", async () => {
    const stream = tap(createReadable([1, 2, 3]), () => {})
    assertEquals(await list(stream), [1, 2, 3])
  })

  await step("invokes the side-effect once per chunk with its index", async () => {
    const seen: Array<[number, number]> = []
    const stream = tap(createReadable([10, 20, 30]), (chunk, i) => {
      seen.push([chunk, i])
    })
    await list(stream)
    assertEquals(seen, [[10, 0], [20, 1], [30, 2]])
  })

  await step("awaits async side-effects before forwarding the next chunk", async () => {
    const order: string[] = []
    const stream = tap(createReadable([1, 2, 3]), async (chunk) => {
      await new Promise((r) => setTimeout(r, 0))
      order.push(`tap-${chunk}`)
    })
    for await (const chunk of stream) order.push(`out-${chunk}`)
    assertEquals(order, ["tap-1", "out-1", "tap-2", "out-2", "tap-3", "out-3"])
  })

  await step("propagates errors thrown by the side-effect", async () => {
    const stream = tap(createReadable([1, 2, 3]), (chunk) => {
      if (chunk === 2) throw new Error("kaboom")
    })
    await assertRejects(() => list(stream), Error, "kaboom")
  })
})

Deno.test("tap() curried form", async ({ step }) => {
  await step("tap(fn) returns a function", () => {
    assertEquals(typeof tap<number>(() => {}), "function")
  })

  await step("curried form forwards chunks and invokes the side-effect", async () => {
    const seen: number[] = []
    const stream = tap<number>((c) => {
      seen.push(c)
    })(createReadable([10, 20, 30]))
    assertEquals(await list(stream), [10, 20, 30])
    assertEquals(seen, [10, 20, 30])
  })

  await step("composes inside pipe()", async () => {
    const seen: number[] = []
    const result = await list(
      pipe(
        createReadable([1, 2, 3]),
        tap<number>((c) => {
          seen.push(c)
        }),
      ),
    )
    assertEquals(result, [1, 2, 3])
    assertEquals(seen, [1, 2, 3])
  })
})
