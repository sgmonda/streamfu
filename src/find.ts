/**
 * Returns the first chunk in the readable stream that satisfies the provided predicate, or `undefined` if none match.
 * NOTE: This consumes the stream so it can't be reused after calling this function.
 *
 * Mirrors `Array.prototype.find`. Terminates early on the first match — the upstream is cancelled via the async iterator
 * protocol, so chunks beyond the match are never pulled.
 *
 * Caveat: when the stream emits `undefined` legitimately, the caller cannot distinguish "found and value is undefined"
 * from "not found". Same trade-off as `Array.prototype.find`.
 *
 * @param readable The readable stream to search
 * @param predicate A function that receives `(chunk, index)` and returns a boolean (sync or async)
 * @returns A promise that resolves to the first matching chunk, or `undefined` if no chunk matches.
 *
 * @example const paid = await find(orders, (o) => o.status === "paid")
 * @example const atEvenIndex = await find(stream, (chunk, i) => i % 2 === 0 && chunk.kind === "x")
 * @example const premium = await find(users, async (u) => await isPremium(u.id))
 */
export const find = async <T>(
  readable: ReadableStream<T>,
  predicate: (chunk: T, index: number) => boolean | Promise<boolean>,
): Promise<T | undefined> => {
  let index = 0
  for await (const chunk of readable) {
    if (await predicate(chunk, index)) return chunk
    index++
  }
  return undefined
}
