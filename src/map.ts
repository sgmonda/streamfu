import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * A transform function that takes a chunk and its index, and returns a transformed value (sync or async).
 *
 * @template Tin The input chunk type
 * @template Tout The output chunk type
 */
type ITransformer<Tin, Tout> = (chunk: Tin, i: number) => Tout | Promise<Tout>

// ─── Curried overloads (1..9 transformers) ───────────────────────────────────
// Declared first so TypeScript matches them when the first argument is a
// transformer function (not a stream).

/**
 * Curried form: returns a function that maps a stream when applied later.
 *
 * @example pipe(stream, map((n) => n * 2))
 */
export function map<A, B>(fn1: ITransformer<A, B>): (readable: ReadableStream<A>) => ReadableStream<B>
export function map<A, B, C>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
): (readable: ReadableStream<A>) => ReadableStream<C>
export function map<A, B, C, D>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
): (readable: ReadableStream<A>) => ReadableStream<D>
export function map<A, B, C, D, E>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
): (readable: ReadableStream<A>) => ReadableStream<E>
export function map<A, B, C, D, E, F>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
): (readable: ReadableStream<A>) => ReadableStream<F>
export function map<A, B, C, D, E, F, G>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
): (readable: ReadableStream<A>) => ReadableStream<G>
export function map<A, B, C, D, E, F, G, H>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
  fn7: ITransformer<G, H>,
): (readable: ReadableStream<A>) => ReadableStream<H>
export function map<A, B, C, D, E, F, G, H, I>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
  fn7: ITransformer<G, H>,
  fn8: ITransformer<H, I>,
): (readable: ReadableStream<A>) => ReadableStream<I>
export function map<A, B, C, D, E, F, G, H, I, J>(
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
  fn7: ITransformer<G, H>,
  fn8: ITransformer<H, I>,
  fn9: ITransformer<I, J>,
): (readable: ReadableStream<A>) => ReadableStream<J>

// ─── Direct overloads (stream + 1..9 transformers) ──────────────────────────

/**
 * Applies 1 transform function to each chunk of the input stream.
 * Types are inferred through the chain.
 *
 * @param readable The input stream
 * @param fn1 Transform from A to B
 * @returns A readable stream of B chunks
 */
export function map<A, B>(readable: ReadableStream<A>, fn1: ITransformer<A, B>): ReadableStream<B>
/**
 * Applies 2 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
): ReadableStream<C>
/**
 * Applies 3 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
): ReadableStream<D>
/**
 * Applies 4 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D, E>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
): ReadableStream<E>
/**
 * Applies 5 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D, E, F>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
): ReadableStream<F>
/**
 * Applies 6 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D, E, F, G>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
): ReadableStream<G>
/**
 * Applies 7 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D, E, F, G, H>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
  fn7: ITransformer<G, H>,
): ReadableStream<H>
/**
 * Applies 8 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D, E, F, G, H, I>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
  fn7: ITransformer<G, H>,
  fn8: ITransformer<H, I>,
): ReadableStream<I>
/**
 * Applies 9 chained transform functions to each chunk of the input stream.
 * Types are inferred through the chain.
 */
export function map<A, B, C, D, E, F, G, H, I, J>(
  readable: ReadableStream<A>,
  fn1: ITransformer<A, B>,
  fn2: ITransformer<B, C>,
  fn3: ITransformer<C, D>,
  fn4: ITransformer<D, E>,
  fn5: ITransformer<E, F>,
  fn6: ITransformer<F, G>,
  fn7: ITransformer<G, H>,
  fn8: ITransformer<H, I>,
  fn9: ITransformer<I, J>,
): ReadableStream<J>

// ─── Variadic catch-all overloads (>9 transformers, or full curried) ────────

/**
 * Curried form, variadic catch-all (10+ transformers).
 */
// deno-lint-ignore no-explicit-any
export function map(...transformers: ITransformer<any, any>[]): (readable: ReadableStream<any>) => ReadableStream<any>
/**
 * Direct form, variadic catch-all (10+ transformers).
 */
// deno-lint-ignore no-explicit-any
export function map(readable: ReadableStream<any>, ...transformers: ITransformer<any, any>[]): ReadableStream<any>

// ─── Implementation ─────────────────────────────────────────────────────────

export function map(
  // deno-lint-ignore no-explicit-any
  a: ReadableStream<any> | ITransformer<any, any>,
  // deno-lint-ignore no-explicit-any
  ...rest: ITransformer<any, any>[]
  // deno-lint-ignore no-explicit-any
): ReadableStream<any> | ((readable: ReadableStream<any>) => ReadableStream<any>) {
  if (isReadableStream(a)) {
    // deno-lint-ignore no-explicit-any
    return mapImpl(a as ReadableStream<any>, rest)
  }
  // deno-lint-ignore no-explicit-any
  const transformers = [a as ITransformer<any, any>, ...rest]
  // deno-lint-ignore no-explicit-any
  return (readable: ReadableStream<any>) => mapImpl(readable, transformers)
}

const mapImpl = (
  // deno-lint-ignore no-explicit-any
  readable: ReadableStream<any>,
  // deno-lint-ignore no-explicit-any
  transformers: ITransformer<any, any>[],
  // deno-lint-ignore no-explicit-any
): ReadableStream<any> => {
  let chunkIndex = 0
  // deno-lint-ignore no-explicit-any
  const applyTransformers = async (chunk: any): Promise<any> => {
    let value: unknown = chunk
    for (const fn of transformers) {
      value = await fn(value, chunkIndex)
    }
    chunkIndex++
    return value
  }
  const ts = new TransformStream({
    transform: async (chunk: unknown, controller: TransformStreamDefaultController) => {
      try {
        const value = await applyTransformers(chunk)
        controller.enqueue(value)
      } catch (e) {
        controller.error(e)
      }
    },
  })
  return readable.pipeThrough(ts)
}
