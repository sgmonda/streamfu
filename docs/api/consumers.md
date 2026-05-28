---
layout: default
title: Consumer Functions
---

# Consumer Functions

These **consume the stream** and return a `Promise` — it cannot be reused afterward.

Need to consume a stream more than once? Use [`branch()`]({{ '/api/transformations' | relative_url }}#branch) first.

---

## reduce

Reduces a stream to a single value, like `Array.prototype.reduce`.

```typescript
function reduce<T, U>(readable: ReadableStream<T>, fn: (acc: U, chunk: T) => U, initialValue: U): Promise<U>
```

| Parameter      | Type                      | Description               |
| -------------- | ------------------------- | ------------------------- |
| `readable`     | `ReadableStream<T>`       | The stream to reduce      |
| `fn`           | `(acc: U, chunk: T) => U` | Reducer function          |
| `initialValue` | `U`                       | Initial accumulator value |

**Returns:** `Promise<U>`

```typescript
import { createReadable, reduce } from "@sgmonda/streamfu"

const sum = await reduce(createReadable([1, 2, 3, 4, 5]), (acc, n) => acc + n, 0)
// 15
```

---

## list

Collects all chunks into an array.

```typescript
function list<T>(readable: ReadableStream<T>): Promise<T[]>
```

| Parameter  | Type                | Description           |
| ---------- | ------------------- | --------------------- |
| `readable` | `ReadableStream<T>` | The stream to collect |

**Returns:** `Promise<T[]>`

```typescript
import { createReadable, list } from "@sgmonda/streamfu"

const items = await list(createReadable([1, 2, 3]))
// [1, 2, 3]
```

---

## at

Gets the chunk at a specific index.

```typescript
function at<T>(readable: ReadableStream<T>, index: number): Promise<T | undefined>
```

| Parameter  | Type                | Description           |
| ---------- | ------------------- | --------------------- |
| `readable` | `ReadableStream<T>` | The stream to query   |
| `index`    | `number`            | The index to retrieve |

**Returns:** `Promise<T | undefined>` — `undefined` if index is out of bounds

```typescript
import { at, createReadable } from "@sgmonda/streamfu"

const third = await at(createReadable([10, 20, 30, 40, 50]), 2)
// 30
```

---

## some

Checks if any chunk matches a predicate. Short-circuits on first match.

```typescript
function some<T>(readable: ReadableStream<T>, predicate: (chunk: T) => boolean): Promise<boolean>
```

| Parameter   | Type                    | Description         |
| ----------- | ----------------------- | ------------------- |
| `readable`  | `ReadableStream<T>`     | The stream to check |
| `predicate` | `(chunk: T) => boolean` | Test function       |

**Returns:** `Promise<boolean>`

```typescript
import { createReadable, some } from "@sgmonda/streamfu"

const hasEven = await some(createReadable([1, 3, 4, 7]), (n) => n % 2 === 0)
// true
```

---

## every

Checks if all chunks match a predicate. Short-circuits on first failure.

```typescript
function every<T>(readable: ReadableStream<T>, predicate: (chunk: T) => boolean): Promise<boolean>
```

| Parameter   | Type                    | Description         |
| ----------- | ----------------------- | ------------------- |
| `readable`  | `ReadableStream<T>`     | The stream to check |
| `predicate` | `(chunk: T) => boolean` | Test function       |

**Returns:** `Promise<boolean>`

```typescript
import { createReadable, every } from "@sgmonda/streamfu"

const allPositive = await every(createReadable([1, 2, 3]), (n) => n > 0)
// true
```

---

## forEach

Executes a function for each chunk. Receives the chunk and its index.

```typescript
function forEach<T>(readable: ReadableStream<T>, fn: (chunk: T, index: number) => void | Promise<void>): Promise<void>
```

| Parameter  | Type                                | Description           |
| ---------- | ----------------------------------- | --------------------- |
| `readable` | `ReadableStream<T>`                 | The stream to iterate |
| `fn`       | `(chunk: T, index: number) => void` | Function to execute   |

**Returns:** `Promise<void>`

```typescript
import { createReadable, forEach } from "@sgmonda/streamfu"

await forEach(createReadable([1, 2, 3]), (value, i) => {
  console.log(`${i}: ${value}`)
})
// 0: 1
// 1: 2
// 2: 3
```

---

## includes

Checks if a value exists in the stream. Short-circuits on first match.

```typescript
function includes<T>(readable: ReadableStream<T>, value: T): Promise<boolean>
```

| Parameter  | Type                | Description          |
| ---------- | ------------------- | -------------------- |
| `readable` | `ReadableStream<T>` | The stream to search |
| `value`    | `T`                 | Value to find        |

**Returns:** `Promise<boolean>`

```typescript
import { createReadable, includes } from "@sgmonda/streamfu"

const has42 = await includes(createReadable([1, 2, 42, 100]), 42)
// true
```

---

## indexOf

Finds the index of the first occurrence of a value. Returns `-1` if not found.

```typescript
function indexOf<T>(readable: ReadableStream<T>, value: T): Promise<number>
```

| Parameter  | Type                | Description          |
| ---------- | ------------------- | -------------------- |
| `readable` | `ReadableStream<T>` | The stream to search |
| `value`    | `T`                 | Value to find        |

**Returns:** `Promise<number>`

```typescript
import { createReadable, indexOf } from "@sgmonda/streamfu"

const idx = await indexOf(createReadable(["a", "b", "c", "d"]), "c")
// 2
```

---

## join

Joins all elements of a stream into a string, separated by the specified separator. Defaults to `","`.

```typescript
function join<T>(readable: ReadableStream<T>, separator?: string): Promise<string>
```

| Parameter   | Type                | Description                          |
| ----------- | ------------------- | ------------------------------------ |
| `readable`  | `ReadableStream<T>` | The stream to join                   |
| `separator` | `string`            | Separator between elements (default: `","`) |

**Returns:** `Promise<string>`

```typescript
import { createReadable, join } from "@sgmonda/streamfu"

const csv = await join(createReadable([1, 2, 3]), ",")
// "1,2,3"

const sentence = await join(createReadable(["hello", "world"]), " ")
// "hello world"
```

---

## pipeTo

Drains a stream into a `WritableStream`, optionally composing intermediate transforms first. Variadic streamfu equivalent of `ReadableStream.prototype.pipeTo`.

```typescript
function pipeTo<A>(readable: ReadableStream<A>, writable: WritableStream<A>): Promise<void>
function pipeTo<A, B>(
  readable: ReadableStream<A>,
  fn1: StreamPipeFn<A, B>,
  writable: WritableStream<B>,
): Promise<void>
// ... 9 explicit overloads with cross-validation between the final transform and the writable
```

Beyond 9 intermediate transforms the call still works at runtime, but TypeScript can no longer cross-validate the writable against the chain in one step. Workaround: build the chain with `pipe()` (whose recursive overload preserves inference at any depth) and then call `pipeTo` with 0 transforms:

```typescript
const piped = pipe(source, ...fifteen transforms)   // inferred end type
await pipeTo(piped, sink)                            // sink validated against `piped`
```

| Parameter           | Type                              | Description                                |
| ------------------- | --------------------------------- | ------------------------------------------ |
| `readable`          | `ReadableStream<A>`               | The source stream                          |
| `fn1` … `fnN`       | `StreamPipeFn<…>` (0–9, optional) | Intermediate transforms (same as `pipe()`) |
| `writable`          | `WritableStream<…>`               | The sink that receives the final chunks    |

**Returns:** `Promise<void>` — resolves when the source has been fully drained into the sink. Rejects if the source, any transform, or the sink errors. When the sink fails, the source is cancelled upstream so no unbounded buffering occurs.

```typescript
import { createReadable, createWritable, filter, map, pipeTo } from "@sgmonda/streamfu"

await pipeTo(
  createReadable([1, 2, 3, 4, 5, 6]),
  (r) => filter(r, (n) => n % 2 === 0),
  (r) => map(r, (n) => n * 10),
  createWritable<number>((n) => console.log(n)),
)
// Logs: 20, 40, 60
```

**`pipe` vs `pipeTo`:**

```
pipe    → composition; returns ReadableStream<…>.
pipeTo  → terminal; returns Promise<void>.
```

Use `pipe` when the result still needs to be consumed, branched, or merged. Use `pipeTo` to run the pipeline to completion into a sink.
