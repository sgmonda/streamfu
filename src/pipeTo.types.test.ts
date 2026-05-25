import { assertEquals } from "asserts"
import { createReadable } from "./createReadable.ts"
import { createWritable } from "./createWritable.ts"
import { drop } from "./drop.ts"
import { filter } from "./filter.ts"
import { flatMap } from "./flatMap.ts"
import { map } from "./map.ts"
import { pipeTo } from "./pipeTo.ts"
import { slice } from "./slice.ts"
import { take } from "./take.ts"
import { tap } from "./tap.ts"
import { uniqueConsecutive } from "./uniqueConsecutive.ts"

type AssertEq<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false

Deno.test("pipeTo() type inference", async ({ step }) => {
  await step("0 transforms: sink must accept the source chunk type", async () => {
    const ret = pipeTo(createReadable([1, 2, 3]), createWritable<number>(() => {}))
    const _check: AssertEq<typeof ret, Promise<void>> = true
    assertEquals(_check, true)
    await ret

    await pipeTo(
      createReadable([1, 2, 3]),
      // @ts-expect-error: source chunks are number; sink expecting string is rejected
      createWritable<string>(() => {}),
    )
  })

  await step("3 transforms: types chain through to the sink", async () => {
    const ret = pipeTo(
      createReadable([1, 2, 3, 4]),
      (r) => filter(r, (n) => n % 2 === 0),
      (r) => map(r, (n) => `(${n})`),
      (r) => take(r, 2),
      createWritable<string>(() => {}),
    )
    const _check: AssertEq<typeof ret, Promise<void>> = true
    assertEquals(_check, true)
    await ret

    await pipeTo(
      createReadable([1, 2, 3, 4]),
      (r) => filter(r, (n) => n % 2 === 0),
      (r) => map(r, (n) => `(${n})`),
      (r) => take(r, 2),
      // @ts-expect-error: chain ends in string; sink expecting number is rejected
      createWritable<number>(() => {}),
    )
  })

  await step("9 transforms: deep chain still infers the sink type", async () => {
    const ret = pipeTo(
      createReadable([1, 2, 3]),
      (r) => flatMap(r, (n) => [n, n]),
      (r) => filter(r, (n) => n > 0),
      (r) => uniqueConsecutive(r),
      (r) => map(r, (n) => n + 1),
      (r) => drop(r, 0),
      (r) => slice(r, 0, 100),
      (r) => map(r, (n) => n * 10),
      (r) => tap(r, () => {}),
      (r) => map(r, (n) => `#${n}`),
      createWritable<string>(() => {}),
    )
    const _check: AssertEq<typeof ret, Promise<void>> = true
    assertEquals(_check, true)
    await ret

    await pipeTo(
      createReadable([1, 2, 3]),
      (r) => flatMap(r, (n) => [n, n]),
      (r) => filter(r, (n) => n > 0),
      (r) => uniqueConsecutive(r),
      (r) => map(r, (n) => n + 1),
      (r) => drop(r, 0),
      (r) => slice(r, 0, 100),
      (r) => map(r, (n) => n * 10),
      (r) => tap(r, () => {}),
      (r) => map(r, (n) => `#${n}`),
      // @ts-expect-error: final chunk type is string; sink expecting number is rejected
      createWritable<number>(() => {}),
    )
  })
})
