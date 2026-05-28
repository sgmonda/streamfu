import { assertEquals, assertRejects } from "asserts"
import { catchError } from "./catchError.ts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { mapAsync } from "./mapAsync.ts"
import { pipe } from "./pipe.ts"

// Emits each item via `pull` (one per read) and then errors. Using `pull`
// rather than enqueuing in `start` is necessary because calling
// `controller.error()` after a synchronous `enqueue` resets the queue per
// spec, so the enqueued items would be lost.
const errorAfter = <T>(items: T[], error: unknown): ReadableStream<T> => {
  let i = 0
  return new ReadableStream<T>({
    pull: (controller) => {
      if (i < items.length) {
        controller.enqueue(items[i++])
        return
      }
      controller.error(error)
    },
  })
}

Deno.test("catchError() pass-through", async ({ step }) => {
  await step("identical output when upstream does not error", async () => {
    let called = false
    const out = await list(
      catchError(createReadable([1, 2, 3]), () => {
        called = true
        return -1
      }),
    )
    assertEquals(out, [1, 2, 3])
    assertEquals(called, false)
  })

  await step("empty stream: handler is not called", async () => {
    let called = false
    const out = await list(
      catchError(createReadable([] as number[]), () => {
        called = true
        return -1
      }),
    )
    assertEquals(out, [])
    assertEquals(called, false)
  })
})

Deno.test("catchError() handler returning a fallback value", async ({ step }) => {
  await step("handler returns value → emit fallback then close", async () => {
    const out = await list(
      catchError(errorAfter([1, 2], new Error("boom")), () => 99),
    )
    assertEquals(out, [1, 2, 99])
  })

  await step("handler returns value at start error → only emits fallback", async () => {
    const out = await list(
      catchError(errorAfter([] as number[], new Error("immediate")), () => 42),
    )
    assertEquals(out, [42])
  })

  await step("async handler is awaited before emitting fallback", async () => {
    const out = await list(
      catchError(
        errorAfter([1], new Error("boom")),
        async () => {
          await new Promise((r) => setTimeout(r, 5))
          return 7
        },
      ),
    )
    assertEquals(out, [1, 7])
  })
})

Deno.test("catchError() handler returning void", async ({ step }) => {
  await step("returns undefined → close without extra emit", async () => {
    const out = await list(
      catchError(errorAfter([1, 2], new Error("boom")), () => undefined),
    )
    assertEquals(out, [1, 2])
  })

  await step("returns void via empty body → close without extra emit", async () => {
    const out = await list(
      catchError(errorAfter([1], new Error("boom")), (_e) => {}),
    )
    assertEquals(out, [1])
  })
})

Deno.test("catchError() handler that throws", async ({ step }) => {
  await step("sync throw → new error replaces original", async () => {
    await assertRejects(
      () =>
        list(
          catchError(errorAfter([1], new Error("original")), () => {
            throw new Error("replaced")
          }),
        ),
      Error,
      "replaced",
    )
  })

  await step("async reject → propagates as stream error", async () => {
    await assertRejects(
      () =>
        list(
          catchError(errorAfter([1], new Error("original")), () => Promise.reject(new Error("async-replaced"))),
        ),
      Error,
      "async-replaced",
    )
  })
})

Deno.test("catchError() handler receives the upstream error", async ({ step }) => {
  await step("handler argument matches the upstream error reason", async () => {
    const upstreamErr = new Error("specific reason")
    let seen: unknown = null
    await list(
      catchError(errorAfter([1], upstreamErr), (e) => {
        seen = e
        return undefined
      }),
    )
    assertEquals(seen, upstreamErr)
  })
})

Deno.test("catchError() cancellation propagates upstream", async ({ step }) => {
  await step("cancel on result also cancels upstream", async () => {
    let cancelled = false
    const upstream = new ReadableStream<number>({
      pull: (controller) => {
        controller.enqueue(1)
      },
      cancel: () => {
        cancelled = true
      },
    })
    const stream = catchError(upstream, () => -1)
    const reader = stream.getReader()
    await reader.read()
    await reader.cancel("stop")
    assertEquals(cancelled, true)
  })
})

Deno.test("catchError() composition", async ({ step }) => {
  await step("recovers from mapAsync errors", async () => {
    const out = await list(
      pipe(
        createReadable([1, 2, 3]),
        mapAsync((n) => {
          if (n === 2) return Promise.reject(new Error("flaky"))
          return Promise.resolve(n * 10)
        }, { concurrency: 1 }),
        catchError(() => -1),
      ),
    )
    // chunk 1 emits 10; chunk 2 throws → catchError fires → emits -1; close.
    // (concurrency: 1 keeps this deterministic.)
    assertEquals(out, [10, -1])
  })
})

Deno.test("catchError() curried form", async ({ step }) => {
  await step("catchError(handler) returns a function", () => {
    assertEquals(typeof catchError<number>((_e) => -1), "function")
  })

  await step("curried form matches direct form", async () => {
    const directOut = await list(catchError(errorAfter([1], new Error("e")), () => 9))
    const curriedOut = await list(catchError<number>(() => 9)(errorAfter([1], new Error("e"))))
    assertEquals(curriedOut, directOut)
  })

  await step("composes inside pipe()", async () => {
    const out = await list(
      pipe(
        errorAfter([1, 2], new Error("boom")),
        catchError<number>(() => 0),
      ),
    )
    assertEquals(out, [1, 2, 0])
  })

  await step("type inference: result is ReadableStream<T>", async () => {
    const op = catchError<number>(() => -1)
    const out: ReadableStream<number> = op(createReadable([1, 2, 3]))
    assertEquals(await list(out), [1, 2, 3])
  })
})
