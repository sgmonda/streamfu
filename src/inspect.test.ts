import { assert, assertEquals, assertMatch, assertRejects, assertStringIncludes } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { inspect } from "./inspect.ts"
import { pipe } from "./pipe.ts"

Deno.test("inspect()", async ({ step }) => {
  await step("forwards every chunk untouched and logs one line per chunk", async () => {
    const lines: string[] = []
    const stream = inspect(createReadable([1, 2, 3]), { logger: (l) => lines.push(l) })
    assertEquals(await list(stream), [1, 2, 3])
    assertEquals(lines.length, 3)
  })

  await step("default line includes index, relative timestamp and value", async () => {
    const lines: string[] = []
    await list(inspect(createReadable([42]), { logger: (l) => lines.push(l) }))
    assertMatch(lines[0], /^#0 @[\d.]+ms 42$/)
  })

  await step("string argument is a shortcut for { label }", async () => {
    const lines: string[] = []
    await list(inspect(createReadable([7]), { label: "rows", logger: (l) => lines.push(l) }))
    assertStringIncludes(lines[0], "[rows] #0 @")
    // The bare string shortcut still forwards chunks (default sink).
    assertEquals(await list(inspect(createReadable([1, 2]), "noop")), [1, 2])
  })

  await step("serializes objects with JSON.stringify", async () => {
    const lines: string[] = []
    await list(inspect(createReadable([{ id: 1, name: "Ada" }]), { logger: (l) => lines.push(l) }))
    assertStringIncludes(lines[0], '{"id":1,"name":"Ada"}')
  })

  await step("falls back to String() for non-serializable values", async () => {
    const lines: string[] = []
    const circular: Record<string, unknown> = {}
    circular.self = circular
    await list(inspect(createReadable([circular]), { logger: (l) => lines.push(l) }))
    assertStringIncludes(lines[0], "[object Object]")
  })

  await step("a custom formatter controls the whole line", async () => {
    const lines: string[] = []
    await list(
      inspect(createReadable([10, 20]), {
        logger: (l) => lines.push(l),
        formatter: (c, i) => `${i}=${c}`,
      }),
    )
    assertEquals(lines, ["0=10", "1=20"])
  })

  await step("default sink writes to console.error", async () => {
    const original = console.error
    const captured: unknown[] = []
    console.error = (...args: unknown[]) => captured.push(args[0])
    try {
      await list(inspect(createReadable(["x"]), "tag"))
    } finally {
      console.error = original
    }
    assertEquals(captured.length, 1)
    assertStringIncludes(String(captured[0]), "[tag] #0 @")
  })

  await step("propagates upstream errors", async () => {
    const boom = new ReadableStream<number>({
      start(controller) {
        controller.error(new Error("boom"))
      },
    })
    await assertRejects(() => list(inspect(boom, { logger: () => {} })), Error, "boom")
  })
})

Deno.test("inspect() curried form", async ({ step }) => {
  await step("inspect(options) returns a function", () => {
    assertEquals(typeof inspect<number>({ logger: () => {} }), "function")
    assertEquals(typeof inspect<number>("label"), "function")
    assertEquals(typeof inspect<number>(), "function")
  })

  await step("composes inside pipe()", async () => {
    const lines: string[] = []
    const result = await list(
      pipe(
        createReadable([1, 2, 3]),
        inspect<number>({ label: "p", logger: (l) => lines.push(l) }),
      ),
    )
    assertEquals(result, [1, 2, 3])
    assertEquals(lines.length, 3)
    assert(lines.every((l) => l.startsWith("[p] #")))
  })

  await step("inspect() with no arguments uses default label and sink", async () => {
    const original = console.error
    const captured: unknown[] = []
    console.error = (...args: unknown[]) => captured.push(args[0])
    try {
      await list(pipe(createReadable([99]), inspect<number>()))
    } finally {
      console.error = original
    }
    // No label was provided, so the line starts with `#` (no `[…] ` prefix).
    assertMatch(String(captured[0]), /^#0 @[\d.]+ms 99$/)
  })
})
