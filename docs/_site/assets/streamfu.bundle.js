// src/createReadable.ts
var readableStreamFrom = (iterable) => {
  return new ReadableStream({
    async start(controller) {
      for await (const chunk of iterable) {
        controller.enqueue(chunk);
      }
      controller.close();
    }
  });
};
function createReadable(iterable) {
  const source = typeof iterable === "string" ? iterable.split("") : iterable;
  if (typeof ReadableStream.from === "function") {
    return ReadableStream.from(source);
  }
  return readableStreamFrom(source);
}

// src/generators/iterate.ts
async function* iterateGen(producer) {
  for (let i = 0; ; i++) {
    const value = await producer(i);
    if (value === null) return;
    yield value;
  }
}
var iterate = (producer) => createReadable(iterateGen(producer));

// src/generators/range.ts
var range = (min, max, step = 1) => {
  if (step === 0) throw new RangeError("step must not be 0");
  return createReadable(rangeGen(min, max, step));
};
function* rangeGen(min, max, step = 1) {
  if (min < max) {
    for (let i = min; i <= max; i += step) {
      yield i;
    }
  } else {
    for (let i = min; i >= max; i += step) {
      yield i;
    }
  }
}

// src/generators/words.ts
var words = (chars, length) => {
  return createReadable(wordsGen(chars, length));
};
function* wordsGen(chars, length) {
  for (let i = 0; i < length; i += 1) {
    yield genRandomWord(chars);
  }
}
var genRandomWord = (length) => {
  const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let res = "";
  for (let i = 0; i < length; i++) {
    res += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return res;
};

// src/at.ts
var at = async (readable, index) => {
  let i = 0;
  for await (const chunk of readable) {
    if (i === index) return chunk;
    i++;
  }
  return void 0;
};

// src/system/platform.ts
import process from "node:process";

// src/errors.ts
var StreamFuError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "StreamFuError";
  }
};
var UnknownPlatformError = class extends StreamFuError {
  constructor() {
    super("Unknown platform. Supported platforms are: Node.js, Deno, Browser, and Bun");
  }
};

// src/system/platform.ts
var PLATFORM = /* @__PURE__ */ function(PLATFORM2) {
  PLATFORM2["NODE"] = "node";
  PLATFORM2["DENO"] = "deno";
  PLATFORM2["BUN"] = "bun";
  PLATFORM2["WEB"] = "web";
  PLATFORM2["CLOUDFLARE"] = "cloudflare";
  return PLATFORM2;
}({});
var platform;
if (typeof window !== "undefined" && typeof window.document !== "undefined") {
  platform = PLATFORM.WEB;
} else if (typeof Bun !== "undefined") {
  platform = PLATFORM.BUN;
} else if (typeof Deno !== "undefined") {
  platform = PLATFORM.DENO;
} else if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") {
  platform = PLATFORM.CLOUDFLARE;
} else if (typeof process !== "undefined" && process.versions?.node) {
  platform = PLATFORM.NODE;
} else {
  throw new UnknownPlatformError();
}

// src/system/stream.ts
var ReadableStream2;
var WritableStream2;
var TransformStream;
if (platform === PLATFORM.DENO) {
  ReadableStream2 = globalThis.ReadableStream;
  WritableStream2 = globalThis.WritableStream;
  TransformStream = globalThis.TransformStream;
} else if (platform === PLATFORM.WEB) {
  ReadableStream2 = window.ReadableStream;
  WritableStream2 = window.WritableStream;
  TransformStream = window.TransformStream;
} else if (platform === PLATFORM.BUN) {
  ReadableStream2 = globalThis.ReadableStream;
  WritableStream2 = globalThis.WritableStream;
  TransformStream = globalThis.TransformStream;
} else if (platform === PLATFORM.CLOUDFLARE) {
  ReadableStream2 = globalThis.ReadableStream;
  WritableStream2 = globalThis.WritableStream;
  TransformStream = globalThis.TransformStream;
} else if (platform === PLATFORM.NODE) {
  ReadableStream2 = globalThis.ReadableStream;
  WritableStream2 = globalThis.WritableStream;
  TransformStream = globalThis.TransformStream;
}

// src/system/isReadableStream.ts
var isReadableStream = (x) => typeof x === "object" && x !== null && "getReader" in x && typeof x.getReader === "function";

// src/batch.ts
function batch(a, b) {
  if (isReadableStream(a)) return batchImpl(a, b);
  const size = a;
  validateSize(size);
  return (readable) => batchImpl(readable, size);
}
var validateSize = (size) => {
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError(`batch size must be a positive integer, got ${size}`);
  }
};
var batchImpl = (readable, size) => {
  validateSize(size);
  let buffer = [];
  const transform = new TransformStream({
    transform: (chunk, controller) => {
      buffer.push(chunk);
      if (buffer.length === size) {
        controller.enqueue(buffer);
        buffer = [];
      }
    },
    flush: (controller) => {
      if (buffer.length > 0) {
        controller.enqueue(buffer);
        buffer = [];
      }
    }
  });
  return readable.pipeThrough(transform);
};

// src/catchError.ts
function catchError(a, b) {
  if (isReadableStream(a)) return catchErrorImpl(a, b);
  const handler = a;
  return (readable) => catchErrorImpl(readable, handler);
}
var catchErrorImpl = (source, handler) => {
  const reader = source.getReader();
  return new ReadableStream2({
    pull: async (controller) => {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (e) {
        try {
          const fallback = await handler(e);
          if (fallback !== void 0) controller.enqueue(fallback);
          controller.close();
        } catch (handlerError) {
          controller.error(handlerError);
        }
      }
    },
    cancel: (reason) => reader.cancel(reason).catch(() => {
    })
  });
};

// src/concat.ts
var resolveSource = (source) => Promise.resolve(typeof source === "function" ? source() : source);
var concat = (...sources) => {
  let cursor = 0;
  let reader = null;
  return new ReadableStream2({
    async pull(controller) {
      try {
        while (cursor < sources.length) {
          if (!reader) reader = (await resolveSource(sources[cursor])).getReader();
          const { done, value } = await reader.read();
          if (!done) {
            controller.enqueue(value);
            return;
          }
          reader.releaseLock();
          reader = null;
          cursor++;
        }
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
    async cancel(reason) {
      if (reader) {
        await reader.cancel(reason);
        reader.releaseLock();
        reader = null;
      }
    }
  });
};

// src/reduce.ts
function reduce(readable, fn, initialValue) {
  const hasSeed = arguments.length >= 3;
  const reader = readable.getReader();
  return new Promise((resolve, reject) => {
    let acc;
    let index;
    const next = () => {
      reader.read().then(async ({ done, value }) => {
        if (done) return resolve(acc);
        try {
          acc = await fn(acc, value, index++);
          next();
        } catch (err) {
          reject(err);
        }
      }).catch(reject);
    };
    if (hasSeed) {
      acc = initialValue;
      index = 0;
      next();
      return;
    }
    reader.read().then(({ done, value }) => {
      if (done) {
        reject(new TypeError("reduce of empty stream with no initial value"));
        return;
      }
      acc = value;
      index = 1;
      next();
    }).catch(reject);
  });
}

// src/count.ts
var count = (readable) => {
  return reduce(readable, (n) => n + 1, 0);
};

// src/lines.ts
var decodeChunk = (chunk, decoder) => typeof chunk === "string" ? chunk : decoder.decode(chunk, {
  stream: true
});
var lines = (readable) => {
  const decoder = new TextDecoder();
  let buffer = "";
  let scanFrom = 0;
  const transform = new TransformStream({
    transform(chunk, controller) {
      buffer += decodeChunk(chunk, decoder);
      let start = 0;
      for (let i = scanFrom; i < buffer.length; i++) {
        if (buffer[i] !== "\n") continue;
        const end = i > 0 && buffer[i - 1] === "\r" ? i - 1 : i;
        controller.enqueue(buffer.slice(start, end));
        start = i + 1;
      }
      buffer = buffer.slice(start);
      scanFrom = buffer.length;
    },
    flush(controller) {
      if (buffer) {
        controller.enqueue(buffer);
        buffer = "";
        scanFrom = 0;
      }
    }
  });
  return readable.pipeThrough(transform);
};
var csvLines = (readable) => {
  const decoder = new TextDecoder();
  let buffer = "";
  let scanFrom = 0;
  let inQuotes = false;
  const transform = new TransformStream({
    transform(chunk, controller) {
      buffer += decodeChunk(chunk, decoder);
      let start = 0;
      for (let i = scanFrom; i < buffer.length; i++) {
        const ch = buffer[i];
        if (ch === `"`) {
          if (inQuotes && buffer[i + 1] === `"`) {
            i++;
            continue;
          }
          inQuotes = !inQuotes;
          continue;
        }
        if (ch !== "\n" || inQuotes) continue;
        const end = i > 0 && buffer[i - 1] === "\r" ? i - 1 : i;
        controller.enqueue(buffer.slice(start, end));
        start = i + 1;
      }
      buffer = buffer.slice(start);
      scanFrom = buffer.length;
    },
    flush(controller) {
      if (buffer) {
        controller.enqueue(buffer);
        buffer = "";
        scanFrom = 0;
      }
    }
  });
  return readable.pipeThrough(transform);
};

// src/csv.ts
var CsvParseError = class extends Error {
  line;
  raw;
  column;
  expected;
  actual;
  constructor(line, raw, detail) {
    super(`CSV parse error at line ${line}: ${detail.message}`, detail.cause !== void 0 ? {
      cause: detail.cause
    } : void 0);
    this.name = "CsvParseError";
    this.line = line;
    this.raw = raw;
    if (detail.column !== void 0) this.column = detail.column;
    if (detail.expected !== void 0) this.expected = detail.expected;
    if (detail.actual !== void 0) this.actual = detail.actual;
  }
};
var parseRecord = (record, delimiter, quote, line) => {
  const fields = [];
  let i = 0;
  let column = 0;
  while (i <= record.length) {
    let value = "";
    if (record[i] === quote) {
      const startColumn = column;
      i++;
      while (true) {
        if (i >= record.length) {
          throw new CsvParseError(line, record, {
            message: `unterminated quoted field`,
            column: startColumn
          });
        }
        if (record[i] === quote) {
          if (record[i + 1] === quote) {
            value += quote;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        value += record[i];
        i++;
      }
      if (i < record.length && record[i] !== delimiter) {
        throw new CsvParseError(line, record, {
          message: `unexpected character after closing quote`,
          column: startColumn
        });
      }
    } else {
      while (i < record.length && record[i] !== delimiter) {
        value += record[i];
        i++;
      }
    }
    fields.push(value);
    if (i >= record.length) break;
    i++;
    column++;
  }
  return fields;
};
function csv(a, b) {
  if (a !== void 0 && isReadableStream(a)) return csvImpl(a, b ?? {});
  const opts = a ?? {};
  return (r) => csvImpl(r, opts);
}
var csvImpl = (readable, opts) => {
  const delimiter = opts.delimiter ?? ",";
  const quote = opts.quote ?? `"`;
  const skipEmptyRows = opts.skipEmptyRows ?? true;
  const mode = opts.header === false ? "arrays" : Array.isArray(opts.header) ? "explicit" : "auto";
  let header = mode === "explicit" ? opts.header : null;
  let lineNumber = 0;
  let bomChecked = false;
  const ts = new TransformStream({
    transform(record, controller) {
      lineNumber++;
      let raw = record;
      if (!bomChecked) {
        bomChecked = true;
        if (raw.charCodeAt(0) === 65279) raw = raw.slice(1);
      }
      if (skipEmptyRows && raw.length === 0) return;
      let fields;
      try {
        fields = parseRecord(raw, delimiter, quote, lineNumber);
      } catch (e) {
        controller.error(e);
        return;
      }
      if (mode === "arrays") {
        controller.enqueue(fields);
        return;
      }
      if (mode === "auto" && header === null) {
        header = fields;
        return;
      }
      const h = header;
      if (fields.length !== h.length) {
        controller.error(new CsvParseError(lineNumber, raw, {
          message: `expected ${h.length} columns, got ${fields.length}`,
          expected: h.length,
          actual: fields.length
        }));
        return;
      }
      const obj = {};
      for (let i = 0; i < h.length; i++) obj[h[i]] = fields[i];
      controller.enqueue(obj);
    }
  });
  return csvLines(readable).pipeThrough(ts);
};

// src/debounce.ts
var validateMs = (ms) => {
  if (!Number.isInteger(ms) || ms < 1) {
    throw new RangeError(`debounce ms must be a positive integer, got ${ms}`);
  }
};
function debounce(a, b) {
  if (isReadableStream(a)) return debounceImpl(a, b);
  const ms = a;
  validateMs(ms);
  return (readable) => debounceImpl(readable, ms);
}
var debounceImpl = (readable, ms) => {
  validateMs(ms);
  const reader = readable.getReader();
  let timer;
  let pending;
  let stopped = false;
  return new ReadableStream2({
    start: async (controller) => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          pending = {
            value
          };
          if (timer !== void 0) clearTimeout(timer);
          timer = setTimeout(() => {
            controller.enqueue(pending.value);
            pending = void 0;
            timer = void 0;
          }, ms);
        }
        if (pending !== void 0 && !stopped) controller.enqueue(pending.value);
        if (!stopped) controller.close();
      } catch (e) {
        controller.error(e);
      } finally {
        if (timer !== void 0) clearTimeout(timer);
      }
    },
    cancel: (reason) => {
      stopped = true;
      if (timer !== void 0) clearTimeout(timer);
      return reader.cancel(reason);
    }
  });
};

// src/delay.ts
var validateMs2 = (ms) => {
  if (!Number.isInteger(ms) || ms < 0) {
    throw new RangeError(`delay ms must be a non-negative integer, got ${ms}`);
  }
};
function delay(a, b) {
  if (isReadableStream(a)) return delayImpl(a, b);
  const ms = a;
  validateMs2(ms);
  return (readable) => delayImpl(readable, ms);
}
var delayImpl = (readable, ms) => {
  validateMs2(ms);
  let timer;
  const ts = new TransformStream({
    transform: (chunk, controller) => new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.enqueue(chunk);
        timer = void 0;
        resolve();
      }, ms);
    }),
    cancel: () => {
      if (timer !== void 0) clearTimeout(timer);
    }
  });
  return readable.pipeThrough(ts);
};

// src/slice.ts
function slice(a, b, c) {
  if (isReadableStream(a)) return sliceImpl(a, b, c ?? Infinity);
  const start = a;
  const end = b ?? Infinity;
  return (readable) => sliceImpl(readable, start, end);
}
var sliceImpl = (readable, start, end) => {
  let index = 0;
  const transform = new TransformStream({
    start: (controller) => {
      if (end <= start) controller.terminate();
    },
    transform: (chunk, controller) => {
      if (index >= start && index < end) controller.enqueue(chunk);
      index++;
      if (index >= end) controller.terminate();
    }
  });
  return readable.pipeThrough(transform);
};

// src/drop.ts
function drop(a, b) {
  if (isReadableStream(a)) return slice(a, b);
  const n = a;
  return (readable) => slice(readable, n);
}

// src/createWritable.ts
function createWritable(fnOrOpts) {
  const opts = typeof fnOrOpts === "function" ? {
    write: fnOrOpts
  } : fnOrOpts;
  const sink = {
    write: opts.write
  };
  if (opts.close !== void 0) sink.close = opts.close;
  if (opts.abort !== void 0) sink.abort = opts.abort;
  return new WritableStream(sink, opts.highWaterMark !== void 0 ? {
    highWaterMark: opts.highWaterMark
  } : void 0);
}

// src/every.ts
var every = async (readable, predicate) => {
  for await (const chunk of readable) {
    if (!predicate(chunk)) return false;
  }
  return true;
};

// src/filter.ts
function filter(a, b) {
  if (isReadableStream(a)) return filterImpl(a, b);
  const fn = a;
  return (readable) => filterImpl(readable, fn);
}
var filterImpl = (readable, fn) => {
  let i = 0;
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        if (await fn(chunk, i++)) controller.enqueue(chunk);
      } catch (e) {
        controller.error(e);
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/find.ts
var find = async (readable, predicate) => {
  let index = 0;
  for await (const chunk of readable) {
    if (await predicate(chunk, index)) return chunk;
    index++;
  }
  return void 0;
};

// src/flat.ts
function flat(a, b) {
  if (isReadableStream(a)) return flatImpl(a, b ?? 1);
  const depth = a ?? 1;
  return (readable) => flatImpl(readable, depth);
}
var flatImpl = (readable, depth) => {
  const transform = new TransformStream({
    transform: (chunk, controller) => {
      if (depth === 0) {
        controller.enqueue(chunk);
      } else {
        const flatChunk = Array.isArray(chunk) ? chunk.flat(depth - 1) : chunk;
        for (const item of Array.isArray(flatChunk) ? flatChunk : [
          flatChunk
        ]) {
          controller.enqueue(item);
        }
      }
    }
  });
  return readable.pipeThrough(transform);
};

// src/forEach.ts
var forEach = async (readable, fn) => {
  let index = 0;
  for await (const chunk of readable) {
    await fn(chunk, index++);
  }
};

// src/map.ts
function map(a, ...rest) {
  if (isReadableStream(a)) {
    return mapImpl(a, rest);
  }
  const transformers = [
    a,
    ...rest
  ];
  return (readable) => mapImpl(readable, transformers);
}
var mapImpl = (readable, transformers) => {
  let chunkIndex = 0;
  const applyTransformers = async (chunk) => {
    let value = chunk;
    for (const fn of transformers) {
      value = await fn(value, chunkIndex);
    }
    chunkIndex++;
    return value;
  };
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        const value = await applyTransformers(chunk);
        controller.enqueue(value);
      } catch (e) {
        controller.error(e);
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/flatMap.ts
function flatMap(a, b) {
  if (isReadableStream(a)) return flatMapImpl(a, b);
  const mapper = a;
  return (readable) => flatMapImpl(readable, mapper);
}
var flatMapImpl = (readable, mapper) => {
  const mapped = map(readable, mapper);
  return flat(mapped);
};

// src/fromEvents.ts
function fromEvents(target, type, opts) {
  const types = typeof type === "string" ? [
    type
  ] : type;
  const { signal, capture, passive, once } = opts ?? {};
  const addOpts = {};
  if (capture !== void 0) addOpts.capture = capture;
  if (passive !== void 0) addOpts.passive = passive;
  const removeOpts = capture !== void 0 ? {
    capture
  } : void 0;
  let handler;
  let onAbort;
  const detach = () => {
    if (handler) {
      for (const t of types) {
        try {
          target.removeEventListener(t, handler, removeOpts);
        } catch {
        }
      }
      handler = void 0;
    }
    if (signal && onAbort) {
      signal.removeEventListener("abort", onAbort);
      onAbort = void 0;
    }
  };
  return new ReadableStream({
    start(controller) {
      if (signal?.aborted) {
        controller.close();
        return;
      }
      handler = (event) => {
        controller.enqueue(event);
        if (once) {
          detach();
          controller.close();
        }
      };
      if (signal) {
        onAbort = () => {
          detach();
          controller.close();
        };
        signal.addEventListener("abort", onAbort, {
          once: true
        });
      }
      for (const t of types) {
        target.addEventListener(t, handler, addOpts);
      }
    },
    cancel() {
      detach();
    }
  });
}

// src/fromPromise.ts
function fromPromise(arg) {
  let cancelled = false;
  return new ReadableStream({
    start(controller) {
      const ok = (value) => {
        if (cancelled) return;
        controller.enqueue(value);
        controller.close();
      };
      const fail = (reason) => {
        if (cancelled) return;
        controller.error(reason);
      };
      let promise;
      if (typeof arg === "function") {
        try {
          promise = arg();
        } catch (e) {
          fail(e);
          return;
        }
      } else {
        promise = arg;
      }
      promise.then(ok, fail);
    },
    cancel() {
      cancelled = true;
    }
  });
}

// src/fromResponse.ts
var FromResponseError = class extends Error {
  status;
  statusText;
  url;
  response;
  constructor(response, reason) {
    super(`fromResponse: ${reason} (status ${response.status} ${response.statusText} \u2014 ${response.url || "<no url>"})`);
    this.name = "FromResponseError";
    this.status = response.status;
    this.statusText = response.statusText;
    this.url = response.url;
    this.response = response;
  }
};
function fromResponse(response, opts) {
  const throwOnError = opts?.throwOnError !== false;
  const throwOnEmpty = opts?.throwOnEmpty !== false;
  if (throwOnError && !response.ok) {
    throw new FromResponseError(response, "non-OK HTTP response");
  }
  if (response.body === null) {
    if (throwOnEmpty) throw new FromResponseError(response, "response has no body");
    return new ReadableStream({
      start(controller) {
        controller.close();
      }
    });
  }
  return response.body;
}

// src/groupBy.ts
var groupBy = async (readable, keyFn) => {
  const result = /* @__PURE__ */ new Map();
  const reader = readable.getReader();
  let i = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return result;
      const key = await keyFn(value, i++);
      const bucket = result.get(key);
      if (bucket) bucket.push(value);
      else result.set(key, [
        value
      ]);
    }
  } finally {
    reader.releaseLock();
  }
};

// src/groupConsecutive.ts
function groupConsecutive(a, b) {
  if (isReadableStream(a)) return groupConsecutiveImpl(a, b);
  const keyFn = a;
  return (readable) => groupConsecutiveImpl(readable, keyFn);
}
var groupConsecutiveImpl = (readable, keyFn) => {
  let i = 0;
  let hasRun = false;
  let currentKey;
  let currentRun = [];
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        const key = await keyFn(chunk, i++);
        if (!hasRun) {
          currentKey = key;
          currentRun = [
            chunk
          ];
          hasRun = true;
        } else if (key === currentKey) {
          currentRun.push(chunk);
        } else {
          controller.enqueue([
            currentKey,
            currentRun
          ]);
          currentKey = key;
          currentRun = [
            chunk
          ];
        }
      } catch (e) {
        controller.error(e);
      }
    },
    flush: (controller) => {
      if (hasRun) controller.enqueue([
        currentKey,
        currentRun
      ]);
    }
  });
  return readable.pipeThrough(ts);
};

// src/includes.ts
var includes = async (readable, value) => {
  for await (const chunk of readable) {
    if (chunk === value) return true;
  }
  return false;
};

// src/indexOf.ts
var indexOf = async (readable, value) => {
  let index = 0;
  for await (const chunk of readable) {
    if (chunk === value) return index;
    index++;
  }
  return -1;
};

// src/inspect.ts
var formatValue = (value) => {
  if (typeof value !== "object" || value === null) return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};
var defaultLine = (label, i, start, chunk) => {
  const t = (performance.now() - start).toFixed(1);
  const prefix = label ? `[${label}] ` : "";
  return `${prefix}#${i} @${t}ms ${formatValue(chunk)}`;
};
function inspect(a, b) {
  if (isReadableStream(a)) return inspectImpl(a, b);
  const opts = a;
  return (readable) => inspectImpl(readable, opts);
}
var inspectImpl = (readable, labelOrOptions) => {
  const opts = typeof labelOrOptions === "string" ? {
    label: labelOrOptions
  } : labelOrOptions ?? {};
  const label = opts.label ?? "";
  const logger = opts.logger ?? ((line) => console.error(line));
  const formatter = opts.formatter;
  const start = performance.now();
  let i = 0;
  const ts = new TransformStream({
    transform: (chunk, controller) => {
      const idx = i++;
      logger(formatter ? formatter(chunk, idx) : defaultLine(label, idx, start, chunk));
      controller.enqueue(chunk);
    }
  });
  return readable.pipeThrough(ts);
};

// src/join.ts
var join = async (readable, separator = ",") => {
  let result = "";
  let first = true;
  for await (const chunk of readable) {
    if (!first) result += separator;
    result += String(chunk);
    first = false;
  }
  return result;
};

// src/splice.ts
function splice(a, b, c, ...rest) {
  if (isReadableStream(a)) {
    return spliceImpl(a, b, c, rest);
  }
  const start = a;
  const replaced = b;
  const newItems = c === void 0 ? [] : [
    c,
    ...rest
  ];
  return (readable) => spliceImpl(readable, start, replaced, newItems);
}
var spliceImpl = (readable, start, replaced, newItems) => {
  let index = 0;
  let inserted = false;
  const enqueueNewItems = (controller) => {
    for (const item of newItems) controller.enqueue(item);
    inserted = true;
  };
  const transform = new TransformStream({
    transform: (chunk, controller) => {
      if (index === start && !inserted) enqueueNewItems(controller);
      if (index < start || index >= start + replaced) controller.enqueue(chunk);
      index++;
    },
    flush: (controller) => {
      if (!inserted) enqueueNewItems(controller);
    }
  });
  return readable.pipeThrough(transform);
};

// src/list.ts
var list = (readable) => {
  return reduce(readable, (accum, chunk) => {
    accum.push(chunk);
    return accum;
  }, []);
};

// src/system/asyncPool.ts
var runAsyncPool = (source, process2, opts) => {
  const { concurrency, ordered } = opts;
  const reader = source.getReader();
  let nextInputIndex = 0;
  let nextEmitIndex = 0;
  let feedDone = false;
  let firstError = null;
  let inflightTasks = 0;
  let bufferedResults = 0;
  const occupied = () => inflightTasks + bufferedResults;
  const pendingResults = /* @__PURE__ */ new Map();
  const unorderedQueue = [];
  let signal = () => {
  };
  let waiter = new Promise((r) => {
    signal = r;
  });
  const notify = () => {
    const s = signal;
    waiter = new Promise((r) => {
      signal = r;
    });
    s();
  };
  const launchTask = (chunk) => {
    const i = nextInputIndex++;
    inflightTasks++;
    (async () => {
      try {
        const outcome = await process2(chunk, i);
        if (firstError) return;
        if (outcome.kind === "error") {
          firstError = {
            reason: outcome.error
          };
        } else {
          if (ordered) pendingResults.set(i, outcome.value);
          else unorderedQueue.push(outcome.value);
          bufferedResults++;
        }
      } catch (e) {
        if (!firstError) firstError = {
          reason: e
        };
      } finally {
        inflightTasks--;
        notify();
      }
    })();
  };
  const feed = async () => {
    while (!firstError && !feedDone) {
      while (!firstError && occupied() >= concurrency) {
        await waiter;
      }
      if (firstError) return;
      let chunk;
      try {
        const r = await reader.read();
        if (r.done) {
          feedDone = true;
          notify();
          return;
        }
        chunk = r.value;
      } catch (e) {
        if (!firstError) firstError = {
          reason: e
        };
        feedDone = true;
        notify();
        return;
      }
      launchTask(chunk);
      notify();
    }
  };
  feed();
  return new ReadableStream2({
    pull: async (controller) => {
      while (true) {
        if (firstError) {
          const reason = firstError.reason;
          await reader.cancel(reason).catch(() => {
          });
          controller.error(reason);
          return;
        }
        if (ordered) {
          if (pendingResults.has(nextEmitIndex)) {
            const v = pendingResults.get(nextEmitIndex);
            pendingResults.delete(nextEmitIndex);
            nextEmitIndex++;
            bufferedResults--;
            controller.enqueue(v);
            notify();
            return;
          }
        } else {
          if (unorderedQueue.length > 0) {
            const v = unorderedQueue.shift();
            bufferedResults--;
            controller.enqueue(v);
            notify();
            return;
          }
        }
        if (feedDone && inflightTasks === 0 && bufferedResults === 0) {
          controller.close();
          return;
        }
        await waiter;
      }
    },
    cancel: async (reason) => {
      if (!firstError) firstError = {
        reason: reason ?? new Error("asyncPool: cancelled")
      };
      feedDone = true;
      notify();
      await reader.cancel(reason).catch(() => {
      });
    }
  });
};

// src/mapAsync.ts
var DEFAULT_CONCURRENCY = 10;
var DEFAULT_ORDERED = true;
function mapAsync(a, b, c) {
  if (isReadableStream(a)) {
    const fn2 = b;
    const opts2 = c;
    return mapAsyncImpl(a, fn2, opts2);
  }
  const fn = a;
  const opts = b;
  validateOpts(opts);
  return (readable) => mapAsyncImpl(readable, fn, opts);
}
var validateOpts = (opts) => {
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY;
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`mapAsync concurrency must be a positive integer, got ${concurrency}`);
  }
};
var mapAsyncImpl = (readable, fn, opts) => {
  validateOpts(opts);
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY;
  const ordered = opts?.ordered ?? DEFAULT_ORDERED;
  return runAsyncPool(readable, async (chunk, i) => {
    try {
      const value = await fn(chunk, i);
      return {
        kind: "emit",
        value
      };
    } catch (e) {
      return {
        kind: "error",
        error: e
      };
    }
  }, {
    concurrency,
    ordered
  });
};

// src/mapSettled.ts
var DEFAULT_CONCURRENCY2 = 10;
var DEFAULT_ORDERED2 = true;
function mapSettled(a, b, c) {
  if (isReadableStream(a)) {
    const fn2 = b;
    const opts2 = c;
    return mapSettledImpl(a, fn2, opts2);
  }
  const fn = a;
  const opts = b;
  validateOpts2(opts);
  return (readable) => mapSettledImpl(readable, fn, opts);
}
var validateOpts2 = (opts) => {
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY2;
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`mapSettled concurrency must be a positive integer, got ${concurrency}`);
  }
};
var mapSettledImpl = (readable, fn, opts) => {
  validateOpts2(opts);
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY2;
  const ordered = opts?.ordered ?? DEFAULT_ORDERED2;
  return runAsyncPool(readable, async (chunk, index) => {
    try {
      const value = await fn(chunk, index);
      return {
        kind: "emit",
        value: {
          status: "fulfilled",
          value,
          chunk,
          index
        }
      };
    } catch (e) {
      return {
        kind: "emit",
        value: {
          status: "rejected",
          reason: e,
          chunk,
          index
        }
      };
    }
  }, {
    concurrency,
    ordered
  });
};

// src/merge.ts
var merge = (...sources) => {
  const readers = sources.map((s) => s.getReader());
  const pending = /* @__PURE__ */ new Map();
  const queueRead = (idx) => {
    pending.set(idx, readers[idx].read().then((result) => ({
      idx,
      result
    })));
  };
  return new ReadableStream2({
    start: () => {
      for (let i = 0; i < readers.length; i++) queueRead(i);
    },
    pull: async (controller) => {
      while (pending.size > 0) {
        const win = await Promise.race(pending.values());
        if (win.result.done) {
          pending.delete(win.idx);
          continue;
        }
        controller.enqueue(win.result.value);
        queueRead(win.idx);
        return;
      }
      controller.close();
    },
    cancel: async (reason) => {
      pending.clear();
      await Promise.all(readers.map((r) => r.cancel(reason).catch(() => {
      })));
    }
  });
};

// src/ndjson.ts
var NdjsonParseError = class extends Error {
  line;
  raw;
  constructor(line, raw, cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    super(`NDJSON parse error at line ${line}: ${reason}`, {
      cause
    });
    this.name = "NdjsonParseError";
    this.line = line;
    this.raw = raw;
  }
};
function ndjson(readable) {
  if (readable !== void 0 && isReadableStream(readable)) return ndjsonImpl(readable);
  return (r) => ndjsonImpl(r);
}
var ndjsonImpl = (readable) => {
  const decoder = new TextDecoder();
  let buffer = "";
  let scanFrom = 0;
  let lineNumber = 0;
  let bomChecked = false;
  const parseLine = (line, controller) => {
    lineNumber++;
    let raw = line;
    if (!bomChecked) {
      bomChecked = true;
      if (raw.charCodeAt(0) === 65279) raw = raw.slice(1);
    }
    const trimmed = raw.trim();
    if (trimmed.length === 0) return;
    try {
      controller.enqueue(JSON.parse(trimmed));
    } catch (e) {
      controller.error(new NdjsonParseError(lineNumber, raw, e));
    }
  };
  const ts = new TransformStream({
    transform(chunk, controller) {
      buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, {
        stream: true
      });
      let start = 0;
      for (let i = scanFrom; i < buffer.length; i++) {
        if (buffer[i] !== "\n") continue;
        const end = i > 0 && buffer[i - 1] === "\r" ? i - 1 : i;
        parseLine(buffer.slice(start, end), controller);
        start = i + 1;
      }
      buffer = buffer.slice(start);
      scanFrom = buffer.length;
    },
    flush(controller) {
      if (buffer) {
        parseLine(buffer, controller);
        buffer = "";
        scanFrom = 0;
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/partition.ts
function partition(a, b) {
  if (isReadableStream(a)) return partitionImpl(a, b);
  const fn = a;
  return (readable) => partitionImpl(readable, fn);
}
var partitionImpl = (readable, fn) => {
  const tsM = new TransformStream();
  const tsNM = new TransformStream();
  const wM = tsM.writable.getWriter();
  const wNM = tsNM.writable.getWriter();
  const cancelSignal = new Promise((_, reject) => {
    const onErr = (e) => reject(e);
    wM.closed.then(() => {
    }, onErr);
    wNM.closed.then(() => {
    }, onErr);
  });
  cancelSignal.catch(() => {
  });
  (async () => {
    const reader = readable.getReader();
    let i = 0;
    try {
      while (true) {
        const r = await Promise.race([
          reader.read(),
          cancelSignal
        ]);
        if (r.done) break;
        const ok = await fn(r.value, i++);
        if (ok) await Promise.race([
          wM.write(r.value),
          cancelSignal
        ]);
        else await Promise.race([
          wNM.write(r.value),
          cancelSignal
        ]);
      }
      await wM.close();
      await wNM.close();
    } catch (e) {
      await reader.cancel(e).catch(() => {
      });
      await wM.abort(e).catch(() => {
      });
      await wNM.abort(e).catch(() => {
      });
    } finally {
      try {
        reader.releaseLock();
      } catch {
      }
    }
  })();
  return [
    tsM.readable,
    tsNM.readable
  ];
};

// src/scan.ts
function scan(a, b, c) {
  if (isReadableStream(a)) return scanImpl(a, b, c);
  const fn = a;
  const init = b;
  return (readable) => scanImpl(readable, fn, init);
}
var scanImpl = (readable, fn, init) => {
  let acc = init;
  let i = 0;
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        acc = await fn(acc, chunk, i++);
        controller.enqueue(acc);
      } catch (e) {
        controller.error(e);
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/some.ts
var some = async (readable, predicate) => {
  for await (const chunk of readable) {
    if (predicate(chunk)) return true;
  }
  return false;
};

// src/take.ts
function take(a, b) {
  if (isReadableStream(a)) return slice(a, 0, b);
  const n = a;
  return (readable) => slice(readable, 0, n);
}

// src/tap.ts
function tap(a, b) {
  if (isReadableStream(a)) return tapImpl(a, b);
  const fn = a;
  return (readable) => tapImpl(readable, fn);
}
var tapImpl = (readable, fn) => {
  let i = 0;
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        await fn(chunk, i++);
        controller.enqueue(chunk);
      } catch (e) {
        controller.error(e);
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/toBuffer.ts
var toBuffer = async (readable) => {
  const encoder = new TextEncoder();
  const chunks = [];
  let total = 0;
  for await (const chunk of readable) {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    chunks.push(bytes);
    total += bytes.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
};

// src/unique.ts
function unique(a, b) {
  if (a === void 0) {
    return (readable) => uniqueImpl(readable, void 0);
  }
  if (isReadableStream(a)) return uniqueImpl(a, b);
  const keyFn = a;
  return (readable) => uniqueImpl(readable, keyFn);
}
var uniqueImpl = (readable, keyFn) => {
  const seen = /* @__PURE__ */ new Set();
  let i = 0;
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        const key = keyFn ? await keyFn(chunk, i++) : chunk;
        if (!seen.has(key)) {
          seen.add(key);
          controller.enqueue(chunk);
        }
      } catch (e) {
        controller.error(e);
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/uniqueConsecutive.ts
function uniqueConsecutive(a, b) {
  if (a === void 0) {
    return (readable) => uniqueConsecutiveImpl(readable, void 0);
  }
  if (isReadableStream(a)) return uniqueConsecutiveImpl(a, b);
  const keyFn = a;
  return (readable) => uniqueConsecutiveImpl(readable, keyFn);
}
var uniqueConsecutiveImpl = (readable, keyFn) => {
  let hasLast = false;
  let lastKey;
  let i = 0;
  const ts = new TransformStream({
    transform: async (chunk, controller) => {
      try {
        const key = keyFn ? await keyFn(chunk, i++) : chunk;
        if (!hasLast || key !== lastKey) {
          lastKey = key;
          hasLast = true;
          controller.enqueue(chunk);
        }
      } catch (e) {
        controller.error(e);
      }
    }
  });
  return readable.pipeThrough(ts);
};

// src/zip.ts
function zip(...readables) {
  return new ReadableStream({
    async pull(controller) {
      const generator = zipGenerator(...readables);
      for await (const chunk of generator) {
        controller.enqueue(chunk);
      }
      controller.close();
    }
  });
}
async function* zipGenerator(...readables) {
  const readers = readables.map((stream) => stream.getReader());
  while (true) {
    const nextTuple = await getNextTuple(readers);
    if (!nextTuple) break;
    yield nextTuple;
  }
}
var getNextTuple = async (readers) => {
  const results = await Promise.all(readers.map((reader) => reader.read()));
  const isFinished = !results.length || results.some(({ done }) => done);
  if (isFinished) return null;
  return results.map(({ value }) => value);
};

// src/zipLongest.ts
function zipLongest(...args) {
  const last = args[args.length - 1];
  const hasOpts = args.length > 0 && !isReadableStream(last);
  const fillValue = hasOpts ? last.fillValue : void 0;
  const streams = hasOpts ? args.slice(0, -1) : args;
  return zipLongestImpl(streams, fillValue);
}
var zipLongestImpl = (streams, fillValue) => new ReadableStream({
  async pull(controller) {
    const readers = streams.map((stream) => stream.getReader());
    const done = new Array(readers.length).fill(false);
    try {
      while (!done.every(Boolean)) {
        const results = await Promise.all(readers.map((reader, i) => done[i] ? Promise.resolve({
          done: true,
          value: void 0
        }) : reader.read()));
        results.forEach((result, i) => {
          if (result.done) done[i] = true;
        });
        if (done.every(Boolean)) break;
        controller.enqueue(results.map((result) => result.done ? fillValue : result.value));
      }
      controller.close();
    } catch (e) {
      controller.error(e);
    }
  }
});

// src/pipe.ts
function pipe(readable, ...fns) {
  return fns.reduce((prev, step) => isTransformStream(step) ? prev.pipeThrough(step) : step(prev), readable);
}
var isTransformStream = (step) => typeof step === "object" && step !== null && "readable" in step && "writable" in step;

// src/pipeTo.ts
async function pipeTo(readable, ...rest) {
  const writable = rest.pop();
  const transforms = rest;
  const piped = transforms.length === 0 ? readable : pipe(readable, ...transforms);
  await piped.pipeTo(writable);
}

// src/branch.ts
var branch = (readable, n, opts) => {
  if (n < 1) {
    throw new RangeError("n must be >= 1");
  }
  if (readable.locked) {
    throw new TypeError("Cannot tee a locked ReadableStream.");
  }
  const maxBuffer = opts?.maxBuffer;
  if (maxBuffer === void 0) {
    const out = [];
    let s = readable;
    for (let i = 0; i < n - 1; i++) {
      const [a, b] = s.tee();
      out.push(a);
      s = b;
    }
    out.push(s);
    return out;
  }
  if (!Number.isInteger(maxBuffer) || maxBuffer < 1) {
    throw new RangeError("maxBuffer must be an integer >= 1");
  }
  return boundedBranch(readable, n, maxBuffer);
};
var boundedBranch = (readable, n, maxBuffer) => {
  const reader = readable.getReader();
  const queues = Array.from({
    length: n
  }, () => []);
  const cancelled = Array.from({
    length: n
  }, () => false);
  let upstreamDone = false;
  let upstreamError;
  let upstreamReadPending = false;
  let waiters = [];
  const notify = () => {
    const w = waiters;
    waiters = [];
    for (const fn of w) fn();
  };
  const wait = () => new Promise((resolve) => waiters.push(resolve));
  const anyActiveSaturated = () => {
    for (let i = 0; i < n; i++) {
      if (!cancelled[i] && queues[i].length >= maxBuffer) return true;
    }
    return false;
  };
  const noneActive = () => {
    for (let i = 0; i < n; i++) if (!cancelled[i]) return false;
    return true;
  };
  const masterRead = async () => {
    if (upstreamReadPending) {
      await wait();
      return;
    }
    while (anyActiveSaturated()) {
      await wait();
    }
    upstreamReadPending = true;
    try {
      const { done, value } = await reader.read();
      if (done) {
        upstreamDone = true;
      } else {
        for (let i = 0; i < n; i++) {
          if (!cancelled[i]) queues[i].push(value);
        }
      }
    } catch (e) {
      upstreamError = {
        reason: e
      };
    } finally {
      upstreamReadPending = false;
      notify();
    }
  };
  return queues.map((_, i) => {
    return new ReadableStream({
      async pull(controller) {
        while (queues[i].length === 0 && !upstreamDone && upstreamError === void 0) {
          await masterRead();
        }
        if (upstreamError !== void 0) {
          controller.error(upstreamError.reason);
          return;
        }
        if (queues[i].length > 0) {
          controller.enqueue(queues[i].shift());
          notify();
          return;
        }
        controller.close();
      },
      cancel() {
        cancelled[i] = true;
        queues[i] = [];
        if (noneActive() && !upstreamDone && upstreamError === void 0) {
          reader.cancel().catch(() => {
          });
        }
        notify();
      }
    });
  });
};

// src/bufferTime.ts
var validateMs3 = (ms) => {
  if (!Number.isInteger(ms) || ms < 1) {
    throw new RangeError(`bufferTime ms must be a positive integer, got ${ms}`);
  }
};
function bufferTime(a, b) {
  if (isReadableStream(a)) return bufferTimeImpl(a, b);
  const ms = a;
  validateMs3(ms);
  return (readable) => bufferTimeImpl(readable, ms);
}
var bufferTimeImpl = (readable, ms) => {
  validateMs3(ms);
  const reader = readable.getReader();
  let buffer = [];
  let stopped = false;
  return new ReadableStream2({
    start: async (controller) => {
      const timer = setInterval(() => {
        if (buffer.length > 0) {
          controller.enqueue(buffer);
          buffer = [];
        }
      }, ms);
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer.push(value);
        }
        if (buffer.length > 0 && !stopped) controller.enqueue(buffer);
        if (!stopped) controller.close();
      } catch (e) {
        controller.error(e);
      } finally {
        clearInterval(timer);
      }
    },
    cancel: (reason) => {
      stopped = true;
      return reader.cancel(reason);
    }
  });
};

// src/throttle.ts
var validateMs4 = (ms) => {
  if (!Number.isInteger(ms) || ms < 1) {
    throw new RangeError(`throttle ms must be a positive integer, got ${ms}`);
  }
};
function throttle(a, b) {
  if (isReadableStream(a)) return throttleImpl(a, b);
  const ms = a;
  validateMs4(ms);
  return (readable) => throttleImpl(readable, ms);
}
var throttleImpl = (readable, ms) => {
  validateMs4(ms);
  const reader = readable.getReader();
  let timer;
  let windowOpen = false;
  let stopped = false;
  return new ReadableStream2({
    start: async (controller) => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!windowOpen) {
            controller.enqueue(value);
            windowOpen = true;
            timer = setTimeout(() => windowOpen = false, ms);
          }
        }
        if (!stopped) controller.close();
      } catch (e) {
        controller.error(e);
      } finally {
        if (timer !== void 0) clearTimeout(timer);
      }
    },
    cancel: (reason) => {
      stopped = true;
      if (timer !== void 0) clearTimeout(timer);
      return reader.cancel(reason);
    }
  });
};
export {
  CsvParseError,
  FromResponseError,
  NdjsonParseError,
  at,
  batch,
  branch,
  bufferTime,
  catchError,
  concat,
  count,
  createReadable,
  createWritable,
  csv,
  csvLines,
  debounce,
  delay,
  drop,
  every,
  filter,
  find,
  flat,
  flatMap,
  forEach,
  fromEvents,
  fromPromise,
  fromResponse,
  groupBy,
  groupConsecutive,
  includes,
  indexOf,
  inspect,
  iterate,
  join,
  lines,
  list,
  map,
  mapAsync,
  mapSettled,
  merge,
  ndjson,
  partition,
  pipe,
  pipeTo,
  range,
  reduce,
  scan,
  slice,
  some,
  splice,
  take,
  tap,
  throttle,
  toBuffer,
  unique,
  uniqueConsecutive,
  words,
  zip,
  zipLongest
};
