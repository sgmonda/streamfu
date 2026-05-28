// Browser test suite (D.8): runs streamfu pipelines in a real headless Chrome
// via Astral, against a browser-platform bundle of the *local* `mod.ts` (not the
// published esm.sh build). This is the only runtime where `ReadableStream.from`
// is missing, so it is the suite that proves the D.9 fix and guards against
// browser-only regressions the Deno/Node/Bun examples cannot catch.
//
// How it works:
//   1. `deno bundle --platform browser mod.ts` → a single ESM string.
//   2. An ephemeral `Deno.serve` serves an HTML page that imports the bundle and
//      exposes it as `globalThis.streamfu`. An importmap shims `node:process`
//      (pulled in by platform.ts) to an empty module — in a browser the `window`
//      branch of platform detection wins, so `process` only needs to *resolve*.
//   3. Astral launches Chrome, navigates to the page, and each case runs inside
//      the browser via `page.evaluate`, returning a serializable result.
//   4. Assertions run here in Deno with `@std/assert`, reusing the repo's style.

import { launch } from "jsr:@astral/astral"
import { assertEquals } from "asserts"

/** Bundle the local `mod.ts` to a browser-platform ESM string. */
async function bundleStreamfu(): Promise<string> {
  const modPath = new URL("../../mod.ts", import.meta.url).pathname
  const outPath = await Deno.makeTempFile({ prefix: "streamfu-web-", suffix: ".js" })
  try {
    const { success, stderr } = await new Deno.Command(Deno.execPath(), {
      args: ["bundle", "--platform", "browser", "-o", outPath, modPath],
      stdout: "null",
      stderr: "piped",
    }).output()
    if (!success) {
      throw new Error(`deno bundle failed:\n${new TextDecoder().decode(stderr)}`)
    }
    return await Deno.readTextFile(outPath)
  } finally {
    await Deno.remove(outPath).catch(() => {})
  }
}

const PAGE_HTML = (origin: string) =>
  `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<script type="importmap">
{ "imports": { "node:process": "${origin}/shim/process.js" } }
</script>
<script type="module">
  try {
    const sf = await import("${origin}/bundle.js")
    globalThis.streamfu = sf
    globalThis.__sfReady = true
  } catch (e) {
    globalThis.__sfError = String((e && e.stack) || e)
  }
</script>
</head>
<body></body>
</html>`

const js = (body: string) => new Response(body, { headers: { "content-type": "text/javascript; charset=utf-8" } })
const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } })

Deno.test("streamfu in a real browser (Astral)", async (t) => {
  const bundle = await bundleStreamfu()

  const server = Deno.serve({ port: 0, onListen() {} }, (req) => {
    const url = new URL(req.url)
    if (url.pathname === "/bundle.js") return js(bundle)
    if (url.pathname === "/shim/process.js") return js("export default undefined")
    return html(PAGE_HTML(url.origin))
  })
  const origin = `http://localhost:${(server.addr as Deno.NetAddr).port}`

  // CI runners (GitHub Actions) don't ship the SUID sandbox Chromium expects;
  // pass --no-sandbox there. Locally we keep the default for parity with browsers.
  const browser = await launch({ args: Deno.env.get("CI") ? ["--no-sandbox"] : [] })
  try {
    const page = await browser.newPage(origin)

    // Wait for the module to import and expose streamfu (or report a load error).
    const loadError = await page.evaluate(async () => {
      for (let i = 0; i < 100; i++) {
        // @ts-ignore browser globals
        if (globalThis.__sfReady) return null
        // @ts-ignore browser globals
        if (globalThis.__sfError) return globalThis.__sfError
        await new Promise((r) => setTimeout(r, 50))
      }
      return "timeout waiting for streamfu module to load"
    })
    if (loadError) throw new Error(`streamfu failed to load in browser: ${loadError}`)

    await t.step("map + filter + pipe + list over a native ReadableStream", async () => {
      const out = await page.evaluate(async () => {
        // @ts-ignore browser global injected by the page
        const { map, filter, pipe, list } = globalThis.streamfu
        const src = new ReadableStream<number>({
          start(c) {
            for (const n of [1, 2, 3, 4, 5]) c.enqueue(n)
            c.close()
          },
        })
        return await list(pipe(src, filter((n: number) => n % 2 === 1), map((n: number) => n * 10)))
      })
      assertEquals(out, [10, 30, 50])
    })

    await t.step("ndjson parses a native text stream", async () => {
      const out = await page.evaluate(async () => {
        // @ts-ignore browser global injected by the page
        const { ndjson, list } = globalThis.streamfu
        const src = new ReadableStream<string>({
          start(c) {
            c.enqueue('{"a":1}\n')
            c.enqueue('{"a":2}\n{"a":3}\n')
            c.close()
          },
        })
        return await list(ndjson(src))
      })
      assertEquals(out, [{ a: 1 }, { a: 2 }, { a: 3 }])
    })

    await t.step("bufferTime groups chunks (timers work in browser)", async () => {
      const out = await page.evaluate(async () => {
        // @ts-ignore browser global injected by the page
        const { bufferTime, list } = globalThis.streamfu
        const src = new ReadableStream<number>({
          start(c) {
            for (const n of [1, 2, 3]) c.enqueue(n)
            c.close()
          },
        })
        const batches = await list(bufferTime(src, 10))
        // Order and totals are deterministic even if batch boundaries vary.
        return batches.flat()
      })
      assertEquals(out, [1, 2, 3])
    })

    // D.9: createReadable/range must fall back to the internal polyfill when the
    // global `ReadableStream.from` is missing (no browser implements it yet).
    await t.step("createReadable + range work in browser (D.9)", async () => {
      const out = await page.evaluate(async () => {
        // @ts-ignore browser global injected by the page
        const { createReadable, range, list } = globalThis.streamfu
        const fromArray = await list(createReadable([1, 2, 3]))
        const fromString = await list(createReadable("ab"))
        const fromRange = await list(range(0, 3))
        return { fromArray, fromString, fromRange }
      })
      assertEquals(out, { fromArray: [1, 2, 3], fromString: ["a", "b"], fromRange: [0, 1, 2, 3] })
    })
  } finally {
    await browser.close()
    await server.shutdown()
  }
})
