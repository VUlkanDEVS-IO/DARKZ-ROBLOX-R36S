import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("DARKZ OBBY is linked from the home experience and uses the shared Bacon Hair GLB", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const home = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /obby\.html/);
  assert.match(home, /obby-launch-card/);
  assert.match(html, /game-client\.js/);
  assert.match(js, /assets\/avatar\/roblox-bacon-hair\.glb/);
  assert.match(js, /slug:\"darkz-obby\"/);
  assert.match(js, /connection\.chat\(body\)/);
  assert.match(html, /id=\"share-room\"/);
});
