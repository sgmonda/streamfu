import { assert, assertEquals, assertRejects } from "asserts"
import { fromPromise } from "./fromPromise.ts"
import { list } from "./list.ts"

Deno.test("fromPromise() promise overload", async ({ step }) => {
  await step("resolved promise emits the value and closes", async () => {
    const out = await list(fromPromise(Promise.resolve(42)))
    assertEquals(out, [42])
  })

  await step("rejected promise errors the stream with the same reason (no wrapping)", async () => {
    const reason = new Error("nope")
    const err = await assertRejects(() => list(fromPromise(Promise.reject(reason))))
    assertEquals(err, reason)
  })

  await step("non-Error rejection reasons propagate as-is", async () => {
    const stream = fromPromise(Promise.reject("string reason"))
    const err = await assertRejects(() => list(stream))
    assertEquals(err, "string reason")
  })

  await step("object values pass through unchanged", async () => {
    const value = { id: 1, name: "Ada" }
    const out = await list(fromPromise(Promise.resolve(value)))
    assertEquals(out, [value])
    assert(out[0] === value)
  })

  await step("a promise that resolves to undefined still emits exactly one chunk", async () => {
    const out = await list(fromPromise(Promise.resolve(undefined)))
    assertEquals(out, [undefined])
    assertEquals(out.length, 1)
  })
})

Deno.test("fromPromise() factory overload", async ({ step }) => {
  await step("factory returning a promise emits the resolved value and closes", async () => {
    const out = await list(fromPromise(() => Promise.resolve("hi")))
    assertEquals(out, ["hi"])
  })

  await step("factory that throws synchronously errors the stream", async () => {
    const stream = fromPromise<number>(() => {
      throw new Error("sync boom")
    })
    const err = await assertRejects(() => list(stream))
    assert(err instanceof Error)
    assertEquals(err.message, "sync boom")
  })

  await step("factory that returns a rejected promise errors the stream", async () => {
    const stream = fromPromise<number>(() => Promise.reject(new Error("async boom")))
    const err = await assertRejects(() => list(stream))
    assert(err instanceof Error)
    assertEquals(err.message, "async boom")
  })

  await step("factory throwing a non-Error reason propagates as-is", async () => {
    const stream = fromPromise<number>(() => {
      throw 123
    })
    const err = await assertRejects(() => list(stream))
    assertEquals(err, 123)
  })
})

Deno.test("fromPromise() cancellation", async ({ step }) => {
  await step("cancelling before the promise resolves does not throw", async () => {
    let resolve: (v: number) => void = () => {}
    const p = new Promise<number>((r) => {
      resolve = r
    })
    const stream = fromPromise(p)
    await stream.cancel()
    resolve(99)
    // No assertion needed: the test passes if no unhandled rejection fires.
  })

  await step("cancelling after the value was emitted does not throw", async () => {
    const stream = fromPromise(Promise.resolve(1))
    const reader = stream.getReader()
    const r1 = await reader.read()
    assertEquals(r1.value, 1)
    const r2 = await reader.read()
    assertEquals(r2.done, true)
    await reader.cancel()
  })

  await step("cancelling before a rejected promise settles does not surface the error", async () => {
    let reject: (e: unknown) => void = () => {}
    const p = new Promise<number>((_, r) => {
      reject = r
    })
    const stream = fromPromise(p)
    await stream.cancel()
    reject(new Error("ignored"))
    // No assertion needed: the test passes if no unhandled rejection fires.
  })
})

Deno.test("fromPromise() type inference (compile-time)", () => {
  type _AssertEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
  const _checkPromise = ((): _AssertEqual<
    ReturnType<typeof fromPromise<{ id: number }>>,
    ReadableStream<{ id: number }>
  > => true)()
  const _checkFactory = ((): _AssertEqual<
    ReturnType<typeof fromPromise<string>>,
    ReadableStream<string>
  > => true)()
  assert(_checkPromise)
  assert(_checkFactory)
})
