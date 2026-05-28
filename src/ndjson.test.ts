import { assert, assertEquals, assertInstanceOf, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"
import { ndjson, NdjsonParseError } from "./ndjson.ts"

Deno.test("ndjson() basic cases", async ({ step }) => {
  await step("empty stream → 0 emissions", async () => {
    const out = await list(ndjson(createReadable([] as string[])))
    assertEquals(out, [])
  })

  await step("one JSON per line without trailing newline → emits each in order", async () => {
    const out = await list(ndjson(createReadable([`{"id":1}\n{"id":2}\n{"id":3}`])))
    assertEquals(out, [{ id: 1 }, { id: 2 }, { id: 3 }])
  })

  await step("trailing newline does not produce an extra emission or error", async () => {
    const out = await list(ndjson(createReadable([`{"id":1}\n{"id":2}\n`])))
    assertEquals(out, [{ id: 1 }, { id: 2 }])
  })

  await step("empty intermediate lines are skipped", async () => {
    const out = await list(ndjson(createReadable([`{"id":1}\n\n{"id":2}`])))
    assertEquals(out, [{ id: 1 }, { id: 2 }])
  })

  await step("whitespace-only lines are skipped", async () => {
    const out = await list(ndjson(createReadable([`{"id":1}\n   \n\t\n{"id":2}`])))
    assertEquals(out, [{ id: 1 }, { id: 2 }])
  })

  await step("\\r\\n line endings parse correctly", async () => {
    const out = await list(ndjson(createReadable([`{"id":1}\r\n{"id":2}\r\n`])))
    assertEquals(out, [{ id: 1 }, { id: 2 }])
  })

  await step("line split across chunks parses correctly", async () => {
    const out = await list(ndjson(createReadable([`{"id`, `":1}\n{"id":`, `2}`])))
    assertEquals(out, [{ id: 1 }, { id: 2 }])
  })

  await step("typed value generic flows through (compile-time check, runtime equality)", async () => {
    const out = await list(ndjson<{ id: number }>(createReadable([`{"id":42}`])))
    assertEquals(out, [{ id: 42 }])
    assertEquals(out[0].id, 42)
  })

  await step('JSON values that look empty (null, 0, false, "") are emitted, not skipped', async () => {
    const out = await list(ndjson(createReadable([`null\n0\nfalse\n""\n`])))
    assertEquals(out, [null, 0, false, ""])
  })

  await step("top-level array is emitted as-is", async () => {
    const out = await list(ndjson(createReadable([`[1,2,3]\n[4,5]`])))
    assertEquals(out, [[1, 2, 3], [4, 5]])
  })
})

Deno.test("ndjson() BOM handling", async ({ step }) => {
  await step("BOM at the start of a string chunk is stripped", async () => {
    const out = await list(ndjson(createReadable([`﻿{"a":1}\n{"b":2}`])))
    assertEquals(out, [{ a: 1 }, { b: 2 }])
  })

  await step("BOM at the start when the first chunk is Uint8Array (UTF-8 EF BB BF)", async () => {
    const enc = new TextEncoder()
    const stream = createReadable([
      new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode(`{"a":1}\n`)]),
      enc.encode(`{"b":2}`),
    ])
    const out = await list(ndjson(stream))
    assertEquals(out, [{ a: 1 }, { b: 2 }])
  })

  await step("no BOM is left intact", async () => {
    const out = await list(ndjson(createReadable([`{"a":1}\n`])))
    assertEquals(out, [{ a: 1 }])
  })
})

Deno.test("ndjson() UTF-8 multi-byte across chunks (inherited from lines)", async () => {
  const enc = new TextEncoder()
  // "café" → 63 61 66 C3 A9. Split inside the multibyte.
  const stream = createReadable([
    new Uint8Array([...enc.encode(`{"name":"caf`), 0xc3]),
    new Uint8Array([0xa9, ...enc.encode(`"}\n{"id":2}`)]),
  ])
  const out = await list(ndjson(stream))
  assertEquals(out, [{ name: "café" }, { id: 2 }])
})

Deno.test("ndjson() errors", async ({ step }) => {
  await step("invalid JSON line errors the stream with NdjsonParseError", async () => {
    const stream = ndjson(createReadable([`{"id":1}\n{not json}`]))
    const err = await assertRejects(() => list(stream))
    assertInstanceOf(err, NdjsonParseError)
  })

  await step("err.line reflects the 1-indexed line number counting empty lines", async () => {
    const stream = ndjson(createReadable([`{"id":1}\n\n{"id":2}\n{bad}`]))
    const err = await assertRejects(() => list(stream))
    assertInstanceOf(err, NdjsonParseError)
    assertEquals(err.line, 4)
  })

  await step("err.raw contains the raw line content without trailing \\n or \\r\\n", async () => {
    const stream = ndjson(createReadable([`{"id":1}\r\n{nope}\r\n`]))
    const err = await assertRejects(() => list(stream))
    assertInstanceOf(err, NdjsonParseError)
    assertEquals(err.raw, "{nope}")
  })

  await step("err.cause is the original SyntaxError from JSON.parse", async () => {
    const stream = ndjson(createReadable([`{bad}`]))
    const err = await assertRejects(() => list(stream))
    assertInstanceOf(err, NdjsonParseError)
    assertInstanceOf(err.cause, SyntaxError)
  })

  await step("NdjsonParseError is also an Error (instanceof Error)", async () => {
    const stream = ndjson(createReadable([`{bad}`]))
    const err = await assertRejects(() => list(stream))
    assert(err instanceof Error)
    assert(err instanceof NdjsonParseError)
  })

  await step("NdjsonParseError stringifies non-Error causes in the message", () => {
    // `JSON.parse` always throws SyntaxError in practice, but the constructor
    // must handle arbitrary causes — exercise the `String(cause)` branch.
    const err = new NdjsonParseError(3, "raw", "plain string cause")
    assertEquals(err.line, 3)
    assertEquals(err.raw, "raw")
    assertEquals(err.cause, "plain string cause")
    assert(err.message.includes("plain string cause"))
  })

  await step("valid lines pulled before the error reach the consumer, in order", async () => {
    // Web Streams semantics: controller.error() drops any chunks still queued on the readable
    // side. Within a single fused transform, the consumer keeps whatever it has already pulled
    // before the bad line errors the stream — here, at least the first valid line. We don't
    // assert exactly how many made it (timing of pulls vs the synchronous error is racy by
    // design); we only assert ordering and that early valid lines aren't lost.
    const stream = ndjson(createReadable([`{"id":1}\n{"id":2}\n{bad}\n{"id":4}`]))
    const seen: unknown[] = []
    await assertRejects(async () => {
      for await (const chunk of stream) seen.push(chunk)
    })
    assert(seen.length >= 1, "consumer should keep at least the first valid line")
    assertEquals(seen, [{ id: 1 }, { id: 2 }].slice(0, seen.length))
  })

  await step("upstream error propagates without wrapping in NdjsonParseError", async () => {
    const upstreamError = new Error("upstream boom")
    const upstream = new ReadableStream<string>({
      start(controller) {
        controller.enqueue(`{"id":1}\n`)
        controller.error(upstreamError)
      },
    })
    const err = await assertRejects(() => list(ndjson(upstream)))
    assertEquals(err, upstreamError)
    assert(!(err instanceof NdjsonParseError))
  })

  await step("BOM is stripped from err.raw on first-line failure", async () => {
    const stream = ndjson(createReadable([`﻿{bad}`]))
    const err = await assertRejects(() => list(stream))
    assertInstanceOf(err, NdjsonParseError)
    assertEquals(err.raw, "{bad}")
    assertEquals(err.line, 1)
  })
})

Deno.test("ndjson() curried form", async ({ step }) => {
  await step("pipe(stream, ndjson()) matches direct form", async () => {
    const stream = createReadable([`{"id":1}\n{"id":2}`])
    const out = await list(pipe(stream, ndjson<{ id: number }>()))
    assertEquals(out, [{ id: 1 }, { id: 2 }])
  })

  await step("curried factory yields independent instances (separate line counters and bomChecked)", async () => {
    const factory = ndjson<unknown>()
    const a = factory(createReadable([`﻿{"x":1}\n{bad}`]))
    const b = factory(createReadable([`﻿{"y":2}\n{also bad}`]))
    const errA = await assertRejects(() => list(a))
    const errB = await assertRejects(() => list(b))
    assertInstanceOf(errA, NdjsonParseError)
    assertInstanceOf(errB, NdjsonParseError)
    assertEquals(errA.line, 2)
    assertEquals(errA.raw, "{bad}")
    assertEquals(errB.line, 2)
    assertEquals(errB.raw, "{also bad}")
  })

  await step("curried form composes in a pipeline", async () => {
    const stream = createReadable([`{"id":1}\n{"id":2}\n{"id":3}`])
    const out = await list(pipe(stream, ndjson<{ id: number }>()))
    assertEquals(out, [{ id: 1 }, { id: 2 }, { id: 3 }])
  })
})
