/**
 * A pipe function that takes a readable stream and returns a new readable stream with transformed chunks.
 *
 * @template Tin The input stream chunk type
 * @template Tout The output stream chunk type
 */
export type StreamPipeFn<Tin, Tout> =
  | ((readable: ReadableStream<Tin>) => ReadableStream<Tout>)
  | TransformStream<Tin, Tout>

/**
 * Recursively resolves the output type of a chain of {@link StreamPipeFn}s
 * applied to an input of type `A`. Used by the variadic catch-all overloads
 * of `pipe` and `pipeTo` to preserve inference beyond 9 transforms.
 *
 * The `any` in the constraint is required for the catch-all overload to be
 * a viable candidate when the chain mixes input/output types.
 *
 * @internal — not re-exported from `mod.ts`.
 */
// deno-lint-ignore no-explicit-any
export type PipeChainEnd<A, Fns extends readonly StreamPipeFn<any, any>[]> = Fns extends
  readonly [StreamPipeFn<A, infer B>] ? B
  // deno-lint-ignore no-explicit-any
  : Fns extends readonly [StreamPipeFn<A, infer B>, ...infer Rest extends readonly StreamPipeFn<any, any>[]]
    ? PipeChainEnd<B, Rest>
  : A

/**
 * Passes a readable stream through 1 transform function.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @returns A readable stream of B chunks
 */
export function pipe<A, B>(readable: ReadableStream<A>, fn1: StreamPipeFn<A, B>): ReadableStream<B>
/**
 * Passes a readable stream through 2 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @returns A readable stream of C chunks
 */
export function pipe<A, B, C>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
): ReadableStream<C>
/**
 * Passes a readable stream through 3 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @returns A readable stream of D chunks
 */
export function pipe<A, B, C, D>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
): ReadableStream<D>
/**
 * Passes a readable stream through 4 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @param fn4 Transform from D to E
 * @returns A readable stream of E chunks
 */
export function pipe<A, B, C, D, E>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
): ReadableStream<E>
/**
 * Passes a readable stream through 5 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @param fn4 Transform from D to E
 * @param fn5 Transform from E to F
 * @returns A readable stream of F chunks
 */
export function pipe<A, B, C, D, E, F>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
): ReadableStream<F>
/**
 * Passes a readable stream through 6 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @param fn4 Transform from D to E
 * @param fn5 Transform from E to F
 * @param fn6 Transform from F to G
 * @returns A readable stream of G chunks
 */
export function pipe<A, B, C, D, E, F, G>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
): ReadableStream<G>
/**
 * Passes a readable stream through 7 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @param fn4 Transform from D to E
 * @param fn5 Transform from E to F
 * @param fn6 Transform from F to G
 * @param fn7 Transform from G to H
 * @returns A readable stream of H chunks
 */
export function pipe<A, B, C, D, E, F, G, H>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
  fn7: StreamPipeFn<G, H>,
): ReadableStream<H>
/**
 * Passes a readable stream through 8 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @param fn4 Transform from D to E
 * @param fn5 Transform from E to F
 * @param fn6 Transform from F to G
 * @param fn7 Transform from G to H
 * @param fn8 Transform from H to I
 * @returns A readable stream of I chunks
 */
export function pipe<A, B, C, D, E, F, G, H, I>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  fn2: StreamPipeFn<B, C>,
  fn3: StreamPipeFn<C, D>,
  fn4: StreamPipeFn<D, E>,
  fn5: StreamPipeFn<E, F>,
  fn6: StreamPipeFn<F, G>,
  fn7: StreamPipeFn<G, H>,
  fn8: StreamPipeFn<H, I>,
): ReadableStream<I>
/**
 * Passes a readable stream through 9 chained transform functions.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @param fn2 Transform from B to C
 * @param fn3 Transform from C to D
 * @param fn4 Transform from D to E
 * @param fn5 Transform from E to F
 * @param fn6 Transform from F to G
 * @param fn7 Transform from G to H
 * @param fn8 Transform from H to I
 * @param fn9 Transform from I to J
 * @returns A readable stream of J chunks
 */
export function pipe<A, B, C, D, E, F, G, H, I, J>(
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
): ReadableStream<J>
/**
 * Variadic catch-all (10+ transforms). Output type is inferred recursively
 * from the chain, so pipelines beyond the 9-overload wall stay type-safe.
 */
// deno-lint-ignore no-explicit-any
export function pipe<A, Fns extends readonly StreamPipeFn<any, any>[]>(
  readable: ReadableStream<A>,
  ...fns: Fns
): ReadableStream<PipeChainEnd<A, Fns>>
// deno-lint-ignore no-explicit-any
export function pipe(readable: ReadableStream<any>, ...fns: StreamPipeFn<any, any>[]): ReadableStream<any> {
  return fns.reduce(
    // deno-lint-ignore no-explicit-any
    (prev, step) => (isTransformStream(step) ? prev.pipeThrough(step) : step(prev)) as ReadableStream<any>,
    readable,
  )
}

// deno-lint-ignore no-explicit-any
const isTransformStream = (step: unknown): step is TransformStream<any, any> => {
  if (typeof step !== "object" || step === null) return false
  const r = (step as { readable?: unknown }).readable
  const w = (step as { writable?: unknown }).writable
  return (
    typeof r === "object" && r !== null &&
    typeof (r as { getReader?: unknown }).getReader === "function" &&
    typeof w === "object" && w !== null &&
    typeof (w as { getWriter?: unknown }).getWriter === "function"
  )
}
