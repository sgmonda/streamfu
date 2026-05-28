import { assertEquals } from "asserts"
import { demo } from "./default-demo.ts"

Deno.test("playground: default demo", async ({ step }) => {
  await step("keeps even numbers in [0, 10] and doubles them", async () => {
    assertEquals(await demo(), [0, 4, 8, 12, 16, 20])
  })
})
