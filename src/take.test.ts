import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { take } from "./take.ts"
import { pipe } from "./pipe.ts"

Deno.test("take()", async ({ step }) => {
  await step("returns the first n chunks", async () => {
    assertEquals(await list(take(createReadable([1, 2, 3, 4, 5]), 3)), [1, 2, 3])
  })

  await step("returns empty when n is 0", async () => {
    assertEquals(await list(take(createReadable([1, 2, 3]), 0)), [])
  })

  await step("returns all chunks when n exceeds stream length", async () => {
    assertEquals(await list(take(createReadable([1, 2, 3]), 99)), [1, 2, 3])
  })

  await step("terminates an infinite stream", async () => {
    async function* forever(): AsyncGenerator<number> {
      let i = 0
      while (true) yield i++
    }
    assertEquals(await list(take(createReadable(forever()), 4)), [0, 1, 2, 3])
  })
})

Deno.test("take() curried form", async ({ step }) => {
  await step("take(n) returns a function", () => {
    assertEquals(typeof take<number>(3), "function")
  })

  await step("curried form matches the direct form", async () => {
    const input = [1, 2, 3, 4, 5]
    assertEquals(
      await list(take<number>(3)(createReadable(input))),
      await list(take(createReadable(input), 3)),
    )
  })

  await step("composes inside pipe()", async () => {
    const result = await list(
      pipe(createReadable([1, 2, 3, 4, 5]), take<number>(2)),
    )
    assertEquals(result, [1, 2])
  })
})
