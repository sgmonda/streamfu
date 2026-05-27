# Stability and versioning

This document records what streamfu promises about API stability, how versions are bumped, and what has to happen before we ship v1.0. It is the canonical source — the README only contains a short summary that links here.

---

## Current status: pre-1.0

streamfu is in the `0.x` range. We are still shaping the surface (see [`META_PLAN.md`](./META_PLAN.md) in the working branch for the active roadmap), so breaking changes are still possible — but only under the rules below. Once we ship `1.0.0`, the public API freezes and SemVer applies in the strict sense.

---

## Versioning policy

We follow SemVer with one rule **stricter** than the standard pre-1.0 contract:

| Bump      | Range                       | What's allowed                                                                                      |
| --------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| **Patch** | `0.x.y → 0.x.y+1`           | Bugfixes, internal improvements, doc updates. **Never** breaking, even in `0.x`.                    |
| **Minor** | `0.x.0 → 0.x+1.0`           | New features. **May** include breaking changes — always documented in the changelog as `BREAKING:`. |
| **Major** | `x.0.0 → x+1.0.0` (≥ 1.0.0) | Only after v1.0. Required for any breaking change.                                                  |

The strict-patch rule is the concrete commitment that matters most today: if you pin `@sgmonda/streamfu` to `^0.9.x`, your build won't suddenly break on a patch update.

---

## API stability — v0.9.0

The streamfu public API is everything exported from `mod.ts`. As of v0.9.0, every operator below is **Stable**: it follows the versioning policy above and won't be removed or have its signature broken without a minor bump and a `BREAKING:` entry in the changelog.

| Group           | Status | Members                                                                                                                                                                                                   |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core transforms | Stable | `map`, `mapAsync`, `mapSettled`, `catchError`, `filter`, `flat`, `flatMap`, `slice`, `splice`, `take`, `drop`, `tap`, `batch`, `groupConsecutive`, `unique`, `uniqueConsecutive`, `scan`, `ndjson`, `csv` |
| Time-based      | Stable | `delay`, `throttle` (leading edge), `debounce` (trailing edge), `bufferTime`                                                                                                                              |
| Consumers       | Stable | `reduce` (incl. seedless overload), `list`, `at`, `some`, `every`, `includes`, `indexOf`, `find`, `forEach`, `count`, `join`, `toBuffer`, `groupBy`                                                       |
| Multi-stream    | Stable | `concat`, `zip`, `merge`, `branch` (incl. `{ maxBuffer }`), `partition`                                                                                                                                   |
| Composition     | Stable | `pipe`, `pipeTo`                                                                                                                                                                                          |
| Sources         | Stable | `createReadable`, `createWritable`, `iterate`, `range`, `words`, `lines`, `fromEvents`, `fromPromise`, `fromResponse`                                                                                     |
| Errors          | Stable | `NdjsonParseError`, `CsvParseError`, `FromResponseError`                                                                                                                                                  |
| Types           | Stable | `StreamTransformer<A, B>`, `StreamPipeFn<A, B>`, `StreamReducer<T, A>`, `StreamTuple<T>`, `CreateWritableOptions<T>`                                                                                      |

**Experimental** (carries an `@experimental` JSDoc tag; outside the strict-patch promise):

| Operator                  | What's stable                           | What may change before v1.0                                          |
| ------------------------- | --------------------------------------- | -------------------------------------------------------------------- |
| `inspect(stream, label?)` | Passthrough behavior — chunks untouched | The log line **format** (`[label] #N @t.tms value`) and default sink |

`inspect` is a debug-only operator: it logs each chunk and forwards it unchanged. Its signature and passthrough semantics are frozen, but the exact text it prints is not — pin behavior with a custom `formatter`/`logger` if you parse its output (you shouldn't). Experimental APIs may change signature or be removed in any minor; they're explicitly outside the strict-patch promise.

### Curried form for non-consuming operators

Since v0.9.0, every non-consuming operator (`map`, `mapAsync`, `mapSettled`, `catchError`, `filter`, `flat`, `flatMap`, `slice`, `splice`, `take`, `drop`, `tap`, `batch`, `partition`, `groupConsecutive`, `unique`, `uniqueConsecutive`, `scan`, `ndjson`, `csv`, `delay`, `throttle`, `debounce`, `bufferTime`) supports both `op(stream, …args)` and the curried `op(…args)` → `(stream) => stream(s)`. Both forms are part of the **Stable** surface: neither will be removed without a minor bump documented as `BREAKING:`. New non-consuming operators added in future minors are expected to follow the same dual-arity convention.

Consumers (`reduce`, `list`, `at`, `some`, `every`, `forEach`, `includes`, `indexOf`, `find`, `count`, `join`, `toBuffer`, `groupBy`) intentionally do **not** carry a curried form — `op(args)(stream)` would be valid but rare, and the asymmetry keeps the surface honest about what is and isn't a pipeline-friendly transform.

### Reserved-but-unimplemented names

`mod.ts` contains commented-out exports for `keys`, `lastIndexOf`, `pop`, `push`, `shift`, `with`. These names are **not reserved**: a user defining a local `keys()` function today is not in conflict with streamfu, and we make no promise about whether/when they ship. Treat them as ideas, not commitments.

---

## Deprecation policy

### Pre-1.0 (current)

When an API is removed or changes shape in a minor release, the change is recorded in the changelog under a `BREAKING:` line. When technically possible, the old form is kept as a deprecated alias for at least one additional minor; when it isn't (signature change, semantics change), the change is immediate but explicit.

### Post-1.0

Removing or breaking a public API requires both:

1. A `@deprecated` JSDoc tag on the symbol for **at least one minor release** before retirement.
2. A major version bump when the symbol is actually removed.

A `@deprecated` symbol still works — it just signals to IDEs and code reviewers that callers should migrate.

---

## Roadmap to v1.0

The path from `0.9.0` to `1.0.0` is **not "ship another batch of features"**. The full [`META_PLAN.md`](./META_PLAN.md) (Fases A–H) is scoped for `0.9.0`: everything we currently know we want lands there. v1.0 is the moment we promise the resulting surface won't move.

### Exit criteria for v1.0

All of the following must hold:

- [ ] All steps of the meta-plan (Fases A–H) are merged and released as part of the `0.9.x` line.
- [ ] All issues attached to the GitHub [`v1.0` milestone](https://github.com/sgmonda/streamfu/milestone/1) are closed or explicitly discarded. The milestone is initially empty — issues only enter it when, during implementation of some step, we choose to defer part of the work out of `0.9.0`.
- [ ] Bake period after `0.9.0`: at least 2 patch releases (`0.9.1`, `0.9.2`) without an accidental break, **or** ≥ 30 days on JSR/npm with no regression reports — whichever comes first.
- [ ] Coverage remains at 100 %.
- [ ] No `// TODO Implement` lines remain in `mod.ts` (each has been either implemented or converted into a `v1.0` milestone issue).
- [ ] _Nice-to-have, not gating:_ at least one external dependent on JSR or npm that isn't the maintainer's own work. If it doesn't materialise, v1.0 ships anyway — this signal informs the timing, not the decision.

The criteria are themselves revisable. If during the bake period something turns out to be obviously optional, it is amended here in a separate commit with a justification in the changelog.

---

## Questions / feedback

Open an issue at [github.com/sgmonda/streamfu/issues](https://github.com/sgmonda/streamfu/issues). Stability concerns specifically (e.g. "I'd like X frozen sooner", "this group should be experimental") are welcome and weigh into the criteria above.
