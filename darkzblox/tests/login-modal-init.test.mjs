import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const html = await readFile(path.join(root, "index.html"), "utf8");
const app = await readFile(path.join(root, "app.js"), "utf8");

test("opens login synchronously before session restoration finishes", async () => {
  const knownIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((match) => match[1]));
  const elements = new Map();
  const listeners = new Map();

  class FakeElement {
    constructor(id) {
      this.id = id;
      this.hidden = false;
      this.value = "";
      this.textContent = "";
      this.innerHTML = "";
      this.disabled = false;
      this.required = false;
      this.className = "";
      this.dataset = {};
      this.style = {};
      this.open = false;
      this.showModalCalls = 0;
      this.classList = {
        add() {},
        remove() {},
        toggle() {},
        contains() { return false; },
      };
    }
    addEventListener() {}
    setAttribute() {}
    replaceChildren() {}
    append() {}
    focus() {}
    showModal() { this.open = true; this.showModalCalls += 1; }
    close() { this.open = false; }
  }

  const getElement = (selector) => {
    const match = selector.match(/^#([A-Za-z0-9_-]+)/);
    if (!match) return new FakeElement(selector);
    const id = match[1];
    if (!knownIds.has(id)) return null;
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
  };

  const document = {
    querySelector: getElement,
    querySelectorAll: () => [],
    addEventListener(type, callback) {
      if (type === "DOMContentLoaded") listeners.set(type, callback);
    },
    getElementById(id) {
      return knownIds.has(id) ? getElement("#" + id) : null;
    },
    activeElement: { tagName: "BODY" },
  };

  const location = { hash: "" };
  const context = {
    document,
    window: { DARKZ_CONFIG: {}, scrollTo() {}, location },
    location,
    history: { replaceState() {} },
    localStorage: { getItem() { return null; }, setItem() {} },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    console,
    Promise,
    setTimeout,
    clearTimeout,
    URL,
  };

  vm.runInNewContext(app, context, { filename: "darkzblox/app.js" });
  const onReady = listeners.get("DOMContentLoaded");
  assert.equal(typeof onReady, "function", "app.js must register its initializer");
  onReady();
  assert.equal(elements.get("auth-dialog")?.showModalCalls, 1);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(elements.get("auth-dialog")?.showModalCalls, 1);
  assert.equal(elements.get("auth-dialog")?.open, true);
});
