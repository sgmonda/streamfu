import { assertEquals } from "asserts"
import { createReadable, createWritable } from "../../mod.ts"
import { type RunningTotal, summarizePopulation } from "./large-csv.ts"

Deno.test("recipe: large-csv", async ({ step }) => {
  await step("filters by continent and emits a running cumulative total", async () => {
    const source = createReadable(
      [
        "country,population,continent\n",
        "Spain,47000000,Europe\n",
        "Brazil,214000000,America\n",
        "France,68000000,Europe\n",
      ],
    )

    const collected: RunningTotal[] = []
    const sink = createWritable<RunningTotal>((row) => {
      collected.push(row)
    })

    await summarizePopulation(source, sink)

    assertEquals(collected, [
      { country: "Spain", population: 47000000, cumulative: 47000000 },
      { country: "France", population: 68000000, cumulative: 115000000 },
    ])
  })
})
