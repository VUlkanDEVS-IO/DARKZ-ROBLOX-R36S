import { InternalLuauWasmModule, LuauState } from "luau-web";

const runtimeUserAgent = String(globalThis.navigator?.userAgent || "");
const runningOnNode = typeof process !== "undefined" &&
  process.release?.name === "node" &&
  /^Node\.js\//i.test(runtimeUserAgent);

if (!runningOnNode) {
  const { installWorkerLuauWasm } = await import("./luau-engine-worker.mjs");
  installWorkerLuauWasm();
  console.log("[DARKZ Luau] Precompiled Asyncify WASM module installed for Workers.");
} else {
  console.log("[DARKZ Luau] Native Node.js test environment detected.");
}

export { LuauState };
