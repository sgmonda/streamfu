/**
 * Internal duck-type check used by curried operators to discriminate between
 * the direct form `op(stream, …args)` and the curried form `op(…args) → fn`.
 *
 * Uses duck-typing (rather than `instanceof ReadableStream`) because the
 * concrete `ReadableStream` class differs across runtimes (Node `stream/web`,
 * browser global, Cloudflare, Bun) and `instanceof` fails when the stream was
 * constructed in a different realm than the operator was loaded from.
 */
export const isReadableStream = (x: unknown): x is ReadableStream<unknown> =>
  typeof x === "object" &&
  x !== null &&
  "getReader" in x &&
  typeof (x as { getReader: unknown }).getReader === "function"
