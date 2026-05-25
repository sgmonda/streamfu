/**
 * Pipes a readable stream into a writable stream and resolves when the flow completes.
 * Variadic streamfu equivalent of `ReadableStream.prototype.pipeTo`, with optional
 * intermediate transforms (see overloads in this module).
 *
 * Errors in the source, any transform, or the sink reject the returned promise.
 *
 * @param readable The source stream
 * @param writable The sink stream
 * @returns A promise that resolves when the source has been fully drained into the sink
 *
 * @example
 * await pipeTo(createReadable([1, 2, 3]), createWritable((n) => console.log(n)))
 */
export async function pipeTo<A>(readable: ReadableStream<A>, writable: WritableStream<A>): Promise<void> {
  await readable.pipeTo(writable)
}
