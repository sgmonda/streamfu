import { PLATFORM, platform } from "./system/platform.ts"

/**
 * Polyfill for ReadableStream.from() for runtimes that don't support it (like Bun)
 */
const readableStreamFrom = <T>(iterable: Iterable<T> | AsyncIterable<T>): ReadableStream<T> => {
  return new ReadableStream<T>({
    async start(controller) {
      for await (const chunk of iterable) {
        controller.enqueue(chunk)
      }
      controller.close()
    },
  })
}

/**
 * Creates a readable stream from an iterable. Every item in the iterable will be a chunk in the stream.
 * This way you can pipe the stream, transform it, etc.
 *
 * @param iterable Anything that is iterable, like an array, a generator, a string, etc.
 * @returns A readable stream
 *
 * @example const numsStream = createReadable([1, 2, 3, 4, 5]);
 * @example const numsStream = createReadable((async function* () { yield 1; yield 2; yield 3; })());
 * @example const numsStream = createReadable(new Set([1, 2, 3, 4, 5]));
 * @example const charsStream = createReadable('12345');
 */
export function createReadable(s: string): ReadableStream<string>
export function createReadable<T>(it: AsyncIterable<T>): ReadableStream<T>
export function createReadable<T>(it: Iterable<T>): ReadableStream<T>
// Catch-all for union inputs (data-driven callers); preserves call-site
// compatibility for heterogeneous arrays.
export function createReadable(
  it: Iterable<unknown> | AsyncIterable<unknown> | string,
): ReadableStream<unknown>
export function createReadable(
  iterable: Iterable<unknown> | AsyncIterable<unknown> | string,
): ReadableStream<unknown> {
  if (typeof iterable === "string") {
    // Hack to support strings as iterables, since ReadableStream.from() fails with strings
    if (platform === PLATFORM.BUN) {
      return readableStreamFrom(iterable.split(""))
    }
    return ReadableStream.from(iterable.split(""))
  }

  // Use polyfill for Bun since ReadableStream.from() is not available
  if (platform === PLATFORM.BUN) {
    return readableStreamFrom(iterable)
  }

  return ReadableStream.from(iterable)
}
