import { pipe, type StreamPipeFn } from "./pipe.ts"

/**
 * Pipes a readable stream into a writable stream and resolves when the flow completes.
 *
 * @param readable The source stream
 * @param writable The sink stream
 * @returns A promise that resolves when the source has been fully drained into the sink
 */
export function pipeTo<A>(readable: ReadableStream<A>, writable: WritableStream<A>): Promise<void>
/**
 * Pipes a readable through 1 transform and into a writable.
 */
export function pipeTo<A, B>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  writable: WritableStream<B>,
): Promise<void>
/**
 * Pipes a readable through 2 chained transforms and into a writable.
 */
export function pipeTo<A, B, C>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  writable: WritableStream<C>,
): Promise<void>
/**
 * Pipes a readable through 3 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  writable: WritableStream<D>,
): Promise<void>
/**
 * Pipes a readable through 4 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D, E>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  writable: WritableStream<E>,
): Promise<void>
/**
 * Pipes a readable through 5 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D, E, F>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  writable: WritableStream<F>,
): Promise<void>
/**
 * Pipes a readable through 6 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D, E, F, G>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
  writable: WritableStream<G>,
): Promise<void>
/**
 * Pipes a readable through 7 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D, E, F, G, H>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
  fn7: StreamPipeFn<G, H>,
  writable: WritableStream<H>,
): Promise<void>
/**
 * Pipes a readable through 8 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D, E, F, G, H, I>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
  fn7: StreamPipeFn<G, H>,
  fn8: StreamPipeFn<H, I>,
  writable: WritableStream<I>,
): Promise<void>
/**
 * Pipes a readable through 9 chained transforms and into a writable.
 */
export function pipeTo<A, B, C, D, E, F, G, H, I, J>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
  fn7: StreamPipeFn<G, H>,
  fn8: StreamPipeFn<H, I>,
  fn9: StreamPipeFn<I, J>,
  writable: WritableStream<J>,
): Promise<void>
// deno-lint-ignore no-explicit-any
export function pipeTo(readable: ReadableStream<any>, ...rest: any[]): Promise<void>
/**
 * Variadic streamfu equivalent of `ReadableStream.prototype.pipeTo`, with optional
 * intermediate transforms. Errors in the source, any transform, or the sink reject
 * the returned promise.
 *
 * @example
 * await pipeTo(createReadable([1, 2, 3]), createWritable((n) => console.log(n)))
 * @example
 * await pipeTo(source, filter((x) => x > 0), map((x) => x * 2), sink)
 */
// deno-lint-ignore no-explicit-any
export async function pipeTo(readable: ReadableStream<any>, ...rest: any[]): Promise<void> {
  const writable = rest.pop() as WritableStream<unknown>
  // deno-lint-ignore no-explicit-any
  const transforms = rest as StreamPipeFn<any, any>[]
  // deno-lint-ignore no-explicit-any
  const piped = transforms.length === 0 ? readable : pipe(readable, ...transforms as [StreamPipeFn<any, any>])
  await piped.pipeTo(writable)
}
