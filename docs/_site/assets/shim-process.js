// The browser bundle of streamfu (deno bundle --platform browser) keeps a
// top-level `import process from "node:process"` from platform.ts. In a browser
// the `window` branch of platform detection wins, so `process` only needs to
// *resolve* — never run. An importmap in playground.html maps "node:process"
// here, to an empty default export.
export default undefined
