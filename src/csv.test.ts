import { assert, assertEquals, assertInstanceOf, assertRejects } from "asserts"
import { createReadable } from "./createReadable.ts"
import { list } from "./list.ts"
import { pipe } from "./pipe.ts"
import { csv, CsvParseError } from "./csv.ts"

Deno.test("csv() arrays mode — basic field parsing", async ({ step }) => {
  await step("empty stream → 0 emissions", async () => {
    const out = await list(csv(createReadable([] as string[]), { header: false }))
    assertEquals(out, [])
  })

  await step("simple comma-separated records without quotes", async () => {
    const out = await list(csv(createReadable([`a,b,c\nd,e,f`]), { header: false }))
    assertEquals(out, [["a", "b", "c"], ["d", "e", "f"]])
  })

  await step("trailing newline does not produce an extra emission", async () => {
    const out = await list(csv(createReadable([`a,b\nc,d\n`]), { header: false }))
    assertEquals(out, [["a", "b"], ["c", "d"]])
  })

  await step("quoted fields", async () => {
    const out = await list(csv(createReadable([`"a","b","c"`]), { header: false }))
    assertEquals(out, [["a", "b", "c"]])
  })

  await step("comma inside quoted field is preserved", async () => {
    const out = await list(csv(createReadable([`"hello, world",x`]), { header: false }))
    assertEquals(out, [["hello, world", "x"]])
  })

  await step('escaped quote inside quoted field ("" → ")', async () => {
    const out = await list(csv(createReadable([`"He said ""hi"""`]), { header: false }))
    assertEquals(out, [[`He said "hi"`]])
  })

  await step("empty field between commas", async () => {
    const out = await list(csv(createReadable([`a,,b`]), { header: false }))
    assertEquals(out, [["a", "", "b"]])
  })

  await step("empty quoted field between commas", async () => {
    const out = await list(csv(createReadable([`a,"",b`]), { header: false }))
    assertEquals(out, [["a", "", "b"]])
  })

  await step("trailing empty field", async () => {
    const out = await list(csv(createReadable([`a,b,`]), { header: false }))
    assertEquals(out, [["a", "b", ""]])
  })

  await step("\\r\\n line endings parse correctly", async () => {
    const out = await list(csv(createReadable([`a,b\r\nc,d\r\n`]), { header: false }))
    assertEquals(out, [["a", "b"], ["c", "d"]])
  })

  await step("newline inside quoted field is preserved (inherited from csvLines)", async () => {
    const out = await list(csv(createReadable([`"line1\nline2",x\ny,z`]), { header: false }))
    assertEquals(out, [["line1\nline2", "x"], ["y", "z"]])
  })

  await step("whitespace around unquoted fields is preserved (not trimmed)", async () => {
    const out = await list(csv(createReadable([`a, b ,c`]), { header: false }))
    assertEquals(out, [["a", " b ", "c"]])
  })

  await step("multi-chunk record split across chunks", async () => {
    const out = await list(csv(createReadable([`a,`, `b,c\nd,`, `e,f`]), { header: false }))
    assertEquals(out, [["a", "b", "c"], ["d", "e", "f"]])
  })

  await step("Uint8Array UTF-8 input", async () => {
    const enc = new TextEncoder()
    const out = await list(csv(createReadable([enc.encode(`a,b,c\nd,e,f`)]), { header: false }))
    assertEquals(out, [["a", "b", "c"], ["d", "e", "f"]])
  })
})

Deno.test("csv() arrays mode — BOM handling", async ({ step }) => {
  await step("BOM at the start of a string chunk is stripped", async () => {
    const out = await list(csv(createReadable([`﻿a,b\nc,d`]), { header: false }))
    assertEquals(out, [["a", "b"], ["c", "d"]])
  })

  await step("BOM at the start when first chunk is Uint8Array (EF BB BF)", async () => {
    const enc = new TextEncoder()
    const stream = createReadable([
      new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode(`a,b\nc,d`)]),
    ])
    const out = await list(csv(stream, { header: false }))
    assertEquals(out, [["a", "b"], ["c", "d"]])
  })
})

Deno.test("csv() arrays mode — custom options", async ({ step }) => {
  await step("delimiter: ';' separates by semicolon", async () => {
    const out = await list(csv(createReadable([`a;b;c\nd;e;f`]), { header: false, delimiter: ";" }))
    assertEquals(out, [["a", "b", "c"], ["d", "e", "f"]])
  })

  await step("delimiter: ';' keeps commas inside fields", async () => {
    const out = await list(csv(createReadable([`a,1;b,2;c,3`]), { header: false, delimiter: ";" }))
    assertEquals(out, [["a,1", "b,2", "c,3"]])
  })

  await step('quote: "\'" uses single quote as the quote character', async () => {
    const out = await list(csv(createReadable([`'hello, world',x`]), { header: false, quote: "'" }))
    assertEquals(out, [["hello, world", "x"]])
  })

  await step("skipEmptyRows: false emits empty rows as ['']", async () => {
    const out = await list(csv(createReadable([`a,b\n\nc,d`]), { header: false, skipEmptyRows: false }))
    assertEquals(out, [["a", "b"], [""], ["c", "d"]])
  })

  await step("skipEmptyRows: true (default) drops empty rows", async () => {
    const out = await list(csv(createReadable([`a,b\n\n\nc,d`]), { header: false }))
    assertEquals(out, [["a", "b"], ["c", "d"]])
  })
})

Deno.test("csv() arrays mode — errors", async ({ step }) => {
  await step("unterminated quoted field errors with CsvParseError", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`"unterminated`]), { header: false })))
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.line, 1)
    assertEquals(err.raw, `"unterminated`)
    assertEquals(err.column, 0)
  })

  await step("garbage after closing quote errors", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`"a"junk,b`]), { header: false })))
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.line, 1)
    assertEquals(err.column, 0)
  })

  await step("err.line reflects 1-indexed position counting empty rows", async () => {
    const err = await assertRejects(() =>
      list(csv(createReadable([`a,b\n\nc,d\n"unterminated`]), { header: false, skipEmptyRows: false }))
    )
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.line, 4)
  })

  await step("CsvParseError is also an Error", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`"x`]), { header: false })))
    assert(err instanceof Error)
    assert(err instanceof CsvParseError)
  })

  await step("CsvParseError forwards `cause` when provided", () => {
    const root = new Error("root cause")
    const err = new CsvParseError(7, "raw,line", { message: "wrapped", cause: root })
    assertEquals(err.line, 7)
    assertEquals(err.raw, "raw,line")
    assertEquals(err.cause, root)
  })

  await step("upstream error propagates without wrapping in CsvParseError", async () => {
    const upstreamError = new Error("upstream boom")
    const upstream = new ReadableStream<string>({
      start(controller) {
        controller.enqueue(`a,b\n`)
        controller.error(upstreamError)
      },
    })
    const err = await assertRejects(() => list(csv(upstream, { header: false })))
    assertEquals(err, upstreamError)
    assert(!(err instanceof CsvParseError))
  })
})

Deno.test("csv() auto header mode — basic", async ({ step }) => {
  await step("first row is consumed as header; subsequent rows become objects", async () => {
    const out = await list(csv(createReadable([`name,age\nBob,30\nAlice,25`])))
    assertEquals(out, [{ name: "Bob", age: "30" }, { name: "Alice", age: "25" }])
  })

  await step("trailing newline does not produce an extra emission", async () => {
    const out = await list(csv(createReadable([`a,b\n1,2\n3,4\n`])))
    assertEquals(out, [{ a: "1", b: "2" }, { a: "3", b: "4" }])
  })

  await step("header with quotes and spaces is parsed correctly", async () => {
    const out = await list(csv(createReadable([`"first name","last name"\nBob,Smith`])))
    assertEquals(out, [{ "first name": "Bob", "last name": "Smith" }])
  })

  await step("BOM is stripped from the first header cell", async () => {
    const out = await list(csv(createReadable([`﻿name,age\nBob,30`])))
    assertEquals(out, [{ name: "Bob", age: "30" }])
  })

  await step("only header (no data rows) → 0 emissions", async () => {
    const out = await list(csv(createReadable([`name,age`])))
    assertEquals(out, [])
  })

  await step("empty stream → 0 emissions", async () => {
    const out = await list(csv(createReadable([] as string[])))
    assertEquals(out, [])
  })

  await step("empty rows between header and data are skipped (skipEmptyRows default)", async () => {
    const out = await list(csv(createReadable([`name,age\n\nBob,30\n\nAlice,25`])))
    assertEquals(out, [{ name: "Bob", age: "30" }, { name: "Alice", age: "25" }])
  })
})

Deno.test("csv() auto header mode — cardinality errors", async ({ step }) => {
  await step("row with fewer columns than header errors with expected/actual", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`a,b,c\n1,2`]))))
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.line, 2)
    assertEquals(err.expected, 3)
    assertEquals(err.actual, 2)
  })

  await step("row with more columns than header errors", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`a,b\n1,2,3`]))))
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.expected, 2)
    assertEquals(err.actual, 3)
  })

  await step("err.line reflects 1-indexed line counting header and skipped empty rows", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`a,b,c\nx,y,z\n\n1,2`]))))
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.line, 4)
    assertEquals(err.expected, 3)
    assertEquals(err.actual, 2)
  })
})

Deno.test("csv() explicit header mode", async ({ step }) => {
  await step("header: [...] as const does not consume the first row", async () => {
    const out = await list(csv(createReadable([`1,2\n3,4`]), { header: ["a", "b"] as const }))
    assertEquals(out, [{ a: "1", b: "2" }, { a: "3", b: "4" }])
  })

  await step("header with single key", async () => {
    const out = await list(csv(createReadable([`x\ny`]), { header: ["only"] as const }))
    assertEquals(out, [{ only: "x" }, { only: "y" }])
  })

  await step("cardinality mismatch with explicit header errors", async () => {
    const err = await assertRejects(() => list(csv(createReadable([`1,2,3`]), { header: ["a", "b"] as const })))
    assertInstanceOf(err, CsvParseError)
    assertEquals(err.expected, 2)
    assertEquals(err.actual, 3)
    assertEquals(err.line, 1)
  })

  await step("compile-time: keys are narrowed to the literal union", () => {
    // Type-only check — runtime is just a smoke test.
    type Row = Awaited<ReturnType<typeof list<Record<"name" | "age", string>>>>[number]
    const _check: Row = { name: "Bob", age: "30" }
    void _check
  })
})

Deno.test("csv() curried form — all modes", async ({ step }) => {
  await step("pipe(stream, csv({ header: false })) — arrays", async () => {
    const out = await list(pipe(createReadable([`a,b\nc,d`]), csv({ header: false })))
    assertEquals(out, [["a", "b"], ["c", "d"]])
  })

  await step("pipe(stream, csv()) — auto header", async () => {
    const out = await list(pipe(createReadable([`name,age\nBob,30`]), csv()))
    assertEquals(out, [{ name: "Bob", age: "30" }])
  })

  await step("pipe(stream, csv({ header: [...] as const })) — explicit header", async () => {
    const out = await list(pipe(createReadable([`1,2`]), csv({ header: ["a", "b"] as const })))
    assertEquals(out, [{ a: "1", b: "2" }])
  })

  await step("curried factory yields independent instances (arrays mode)", async () => {
    const factory = csv({ header: false })
    const a = await list(factory(createReadable([`a,b`])))
    const b = await list(factory(createReadable([`c,d`])))
    assertEquals(a, [["a", "b"]])
    assertEquals(b, [["c", "d"]])
  })

  await step("curried factory yields independent instances (auto header)", async () => {
    const factory = csv()
    const a = await list(factory(createReadable([`name,age\nBob,30`])))
    const b = await list(factory(createReadable([`name,age\nAlice,25`])))
    assertEquals(a, [{ name: "Bob", age: "30" }])
    assertEquals(b, [{ name: "Alice", age: "25" }])
  })

  await step("curried with delimiter override", async () => {
    const out = await list(pipe(createReadable([`a;b\nx;y`]), csv({ delimiter: ";" })))
    assertEquals(out, [{ a: "x", b: "y" }])
  })
})
