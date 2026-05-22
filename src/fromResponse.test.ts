import { assert, assertEquals, assertInstanceOf, assertThrows } from "asserts"
import { fromResponse, FromResponseError } from "./fromResponse.ts"
import { list } from "./list.ts"
import { lines } from "./lines.ts"

const decode = (chunks: Uint8Array[]) => new TextDecoder().decode(concat(chunks))

const concat = (chunks: Uint8Array[]): Uint8Array => {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

Deno.test("fromResponse() happy path", async ({ step }) => {
  await step("response with body returns its ReadableStream<Uint8Array>", async () => {
    const response = new Response("hello world")
    const stream = fromResponse(response)
    const chunks = await list(stream)
    assertEquals(decode(chunks), "hello world")
  })

  await step("compose with lines() to read text records", async () => {
    const response = new Response("one\ntwo\nthree")
    const linesOut = await list(lines(fromResponse(response)))
    assertEquals(linesOut, ["one", "two", "three"])
  })

  await step("the returned stream is the same ReadableStream as response.body", () => {
    const response = new Response("hi")
    const stream = fromResponse(response)
    assert(stream === response.body)
  })
})

Deno.test("fromResponse() error responses", async ({ step }) => {
  await step("status 500 throws FromResponseError synchronously by default", () => {
    const response = new Response("server boom", { status: 500, statusText: "Internal Server Error" })
    const err = assertThrows(() => fromResponse(response))
    assertInstanceOf(err, FromResponseError)
    assertEquals(err.status, 500)
    assertEquals(err.statusText, "Internal Server Error")
    assert(err.response === response)
  })

  await step("status 404 throws with status and statusText preserved", () => {
    const response = new Response("not found", { status: 404, statusText: "Not Found" })
    const err = assertThrows(() => fromResponse(response))
    assertInstanceOf(err, FromResponseError)
    assertEquals(err.status, 404)
    assertEquals(err.statusText, "Not Found")
  })

  await step("err.url reflects the response URL (empty string when constructed manually)", () => {
    const response = new Response("boom", { status: 500 })
    const err = assertThrows(() => fromResponse(response))
    assertInstanceOf(err, FromResponseError)
    assertEquals(err.url, response.url)
  })

  await step("FromResponseError is instanceof Error", () => {
    const response = new Response("boom", { status: 500 })
    const err = assertThrows(() => fromResponse(response))
    assert(err instanceof Error)
    assert(err instanceof FromResponseError)
    assertEquals(err.name, "FromResponseError")
  })

  await step("err.message contains the status code and statusText", () => {
    const response = new Response("boom", { status: 503, statusText: "Service Unavailable" })
    const err = assertThrows(() => fromResponse(response))
    assertInstanceOf(err, FromResponseError)
    assert(err.message.includes("503"))
    assert(err.message.includes("Service Unavailable"))
  })

  await step("{ throwOnError: false } returns the body even when !response.ok", async () => {
    const response = new Response("error payload", { status: 500 })
    const chunks = await list(fromResponse(response, { throwOnError: false }))
    assertEquals(decode(chunks), "error payload")
  })
})

Deno.test("fromResponse() empty body", async ({ step }) => {
  await step("body === null throws FromResponseError synchronously by default", () => {
    const response = new Response(null, { status: 204 })
    const err = assertThrows(() => fromResponse(response))
    assertInstanceOf(err, FromResponseError)
    assertEquals(err.status, 204)
    assert(err.response === response)
  })

  await step("{ throwOnEmpty: false } with body null returns an empty closed stream", async () => {
    const response = new Response(null, { status: 204 })
    const chunks = await list(fromResponse(response, { throwOnEmpty: false }))
    assertEquals(chunks, [])
  })

  await step("error response (status 500) takes precedence over empty body when both fire", () => {
    const response = new Response(null, { status: 500 })
    const err = assertThrows(() => fromResponse(response))
    assertInstanceOf(err, FromResponseError)
    assertEquals(err.status, 500)
  })

  await step(
    "{ throwOnError: false, throwOnEmpty: false } on a 500 with null body returns the empty stream",
    async () => {
      const response = new Response(null, { status: 500 })
      const chunks = await list(fromResponse(response, { throwOnError: false, throwOnEmpty: false }))
      assertEquals(chunks, [])
    },
  )
})

Deno.test("fromResponse() binary content", async () => {
  const bytes = new Uint8Array([1, 2, 3, 250, 200, 150])
  const response = new Response(bytes)
  const chunks = await list(fromResponse(response))
  const flat = concat(chunks)
  assertEquals(Array.from(flat), Array.from(bytes))
})

Deno.test("fromResponse() type inference (compile-time)", () => {
  type _AssertEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
  const _check = ((): _AssertEqual<
    ReturnType<typeof fromResponse>,
    ReadableStream<Uint8Array>
  > => true)()
  assert(_check)
})
