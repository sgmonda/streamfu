import { assertEquals } from "asserts"
import { createReadable, createWritable } from "../../mod.ts"
import { type EnrichedEvent, ingestEvents, type RawEvent } from "./ndjson-ingest.ts"

Deno.test("recipe: ndjson-ingest", async ({ step }) => {
  await step("parses, drops heartbeats, enriches, and drains to the sink", async () => {
    const source = createReadable([
      `{"id":1,"type":"click"}\n`,
      `{"id":2,"type":"heartbeat"}\n`,
      `\n`, // blank line — ndjson skips it
      `{"id":3,"type":"view"}\n`,
    ])

    const collected: EnrichedEvent[] = []
    const sink = createWritable<EnrichedEvent>((event) => {
      collected.push(event)
    })

    await ingestEvents(
      source,
      (event: RawEvent) => Promise.resolve({ ...event, receivedAt: 0 }),
      sink,
    )

    assertEquals(collected, [
      { id: 1, type: "click", receivedAt: 0 },
      { id: 3, type: "view", receivedAt: 0 },
    ])
  })
})
