import { TransformStream } from "./system/stream.ts"
import { isReadableStream } from "./system/isReadableStream.ts"

/**
 * Curried form: returns a function that splices a stream when applied later.
 *
 * @example pipe(stream, splice(2, 1, "a", "b"))
 */
export function splice<T>(
  start: number,
  replaced: number,
  ...newItems: T[]
): (readable: ReadableStream<T>) => ReadableStream<T>
/**
 * Direct form: mirrors `Array.prototype.splice`: removes `replaced` items
 * starting at `start` and inserts `newItems` at that position. If `start` is
 * greater than or equal to the stream length, items are appended at the end
 * (matching how `Array.prototype.splice` clamps `start` to `length`).
 *
 * Unlike `Array.prototype.splice`, this function does not return the removed
 * items — it returns a new readable stream with the modified sequence.
 *
 * @param readable The readable stream to splice
 * @param start The index at which to start replacing items from the stream
 * @param replaced The number of items to remove from the stream
 * @param newItems The items to insert into the stream
 * @returns A readable stream with the items removed and/or inserted
 *
 * @example const oneless = splice(readable, 2, 1)
 * @example const spliced = splice(readable, 2, 1, 'a', 'b', 'c')
 * @example const inserted = splice(readable, 2, 0, 'a', 'b') // insert without removing
 * @example const appended = splice(readable, 999, 0, 'x') // start beyond length: append
 */
export function splice<T>(
  readable: ReadableStream<T>,
  start: number,
  replaced: number,
  ...newItems: T[]
): ReadableStream<T>
export function splice<T>(
  a: ReadableStream<T> | number,
  b: number,
  c?: number,
  ...rest: T[]
): ReadableStream<T> | ((readable: ReadableStream<T>) => ReadableStream<T>) {
  if (isReadableStream(a)) {
    return spliceImpl(a as ReadableStream<T>, b, c!, rest)
  }
  const start = a as number
  const replaced = b
  const newItems = c === undefined ? [] : [c as unknown as T, ...rest]
  return (readable: ReadableStream<T>) => spliceImpl(readable, start, replaced, newItems)
}

const spliceImpl = <T>(
  readable: ReadableStream<T>,
  start: number,
  replaced: number,
  newItems: T[],
): ReadableStream<T> => {
  let index = 0
  let inserted = false
  const enqueueNewItems = (controller: TransformStreamDefaultController<T>) => {
    for (const item of newItems) controller.enqueue(item)
    inserted = true
  }
  const transform = new TransformStream<T, T>({
    transform: (chunk, controller) => {
      if (index === start && !inserted) enqueueNewItems(controller)
      if (index < start || index >= start + replaced) controller.enqueue(chunk)
      index++
    },
    flush: (controller) => {
      if (!inserted) enqueueNewItems(controller)
    },
  })
  return readable.pipeThrough(transform)
}
