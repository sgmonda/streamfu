import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { drop } from "./drop.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"

Deno.test("drop()", async ({ step }) => {
  await step("skips the first n chunks", async () => {
    assertEquals(await list(drop(createReadable([1, 2, 3, 4, 5]), 2)), [3, 4, 5])
  })

  await step("returns the full stream when n is 0", async () => {
    assertEquals(await list(drop(createReadable([1, 2, 3]), 0)), [1, 2, 3])
  })

  await step("returns empty when n exceeds stream length", async () => {
    assertEquals(await list(drop(createReadable([1, 2, 3]), 99)), [])
  })
})

Deno.test("drop() curried form", async ({ step }) => {
  await step("drop(n) returns a function", () => {
    assertEquals(typeof drop<number>(2), "function")
  })

  await step("curried form matches the direct form", async () => {
    const input = [1, 2, 3, 4, 5]
    assertEquals(
      await list(drop<number>(2)(createReadable(input))),
      await list(drop(createReadable(input), 2)),
    )
  })

  await step("composes inside pipe()", async () => {
    const result = await list(pipe(createReadable([1, 2, 3, 4]), drop<number>(1)))
    assertEquals(result, [2, 3, 4])
  })
})
