import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const files = ["index.html", "privacy.html", "app.js", "obby.html", "obby.js", "game-client.js"];

test("DARKZBLOX user-facing files stay valid UTF-8 without mojibake", async () => {
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.equal(source.includes("\uFFFD"), false, `${file} contains a replacement character`);
    assert.equal(/[\u00C3\u00C2][\u0080-\u00BF]/u.test(source), false, `${file} contains broken UTF-8 bytes`);
  }
});

test("DARKZBLOX birth-date validation keeps its Portuguese accent", async () => {
  const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(source, /data de nascimento v\u00E1lida/);
  assert.doesNotMatch(source, /data de nascimento v\?lida/);
});
