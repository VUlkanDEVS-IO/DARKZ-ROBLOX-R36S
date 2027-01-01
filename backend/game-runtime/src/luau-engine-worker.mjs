import asyncifyModule from "./luau-web-asyncify.wasm";
import jspiModule from "./luau-web-jspi.wasm";
import { InternalLuauWasmModule } from "luau-web";

let installed = false;

export function installWorkerLuauWasm() {
  if (installed) return;
  const supportsJSPI = "Suspending" in WebAssembly && "promising" in WebAssembly;
  const wasmModule = supportsJSPI ? jspiModule : asyncifyModule;
  if (!(wasmModule instanceof WebAssembly.Module)) {
    throw new TypeError("The selected Luau WASM asset must be a precompiled WebAssembly.Module.");
  }
  InternalLuauWasmModule.instantiateWasm = (imports, receiveInstance) => {
    const instance = new WebAssembly.Instance(wasmModule, imports);
    receiveInstance(instance);
    return instance.exports;
  };
  installed = true;
  console.log("[DARKZ Luau] Precompiled module binding installed:", supportsJSPI ? "JSPI" : "Asyncify");
}
