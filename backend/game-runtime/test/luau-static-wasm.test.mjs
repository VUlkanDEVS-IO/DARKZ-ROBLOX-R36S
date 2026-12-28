import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { InternalLuauWasmModule, LuauState } from "luau-web";

test("precompiled Luau WASM module initializes without runtime compilation", async () => {
  const supportsJSPI = "Suspending" in WebAssembly && "promising" in WebAssembly;
  const filename = fileURLToPath(new URL(
    supportsJSPI ? "../src/luau-web-jspi.wasm" : "../src/luau-web-asyncify.wasm",
    import.meta.url,
  ));
  const module = new WebAssembly.Module(readFileSync(filename));
  const originalFactory = InternalLuauWasmModule.instantiateWasm;
  InternalLuauWasmModule.instantiateWasm = (imports, receiveInstance) => {
    const instance = new WebAssembly.Instance(module, imports);
    receiveInstance(instance);
    return instance.exports;
  };

  const output = [];
  let state;
  try {
    state = await LuauState.createAsync({
      print: (...values) => output.push(values.map(String).join(" ")),
    });
    await state.loadstring('print("DARKZ STATIC WASM OK")', "StaticWasmTest", true)();
    assert.ok(output.includes("DARKZ STATIC WASM OK"));
  } finally {
    state?.destroy();
    InternalLuauWasmModule.instantiateWasm = originalFactory;
  }
});
