import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("DARKZBLOX friends view exposes add, friends, incoming, and outgoing states", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="friends-search-form"/);
  assert.match(html, /id="friends-username"/);
  assert.match(html, /id="friends-list"/);
  assert.match(html, /id="friends-incoming"/);
  assert.match(html, /id="friends-outgoing"/);
  assert.doesNotMatch(html, /PRÓXIMA ETAPA/);
});

test("friends page calls authenticated request, accept, decline, cancel, and remove routes", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /api\("\/api\/friends"/);
  assert.match(app, /api\("\/api\/friends\/request"/);
  assert.match(app, /api\("\/api\/friends\/respond"/);
  assert.match(app, /api\("\/api\/friends\/cancel"/);
  assert.match(app, /api\("\/api\/friends\/remove"/);
  assert.match(app, /target==="friends"\)void loadFriendsPage\(\)/);
  assert.match(app, /on\("#friends-search-form","submit"/);
});

test("Obby player panel supports adding a room player or a username through the friend API", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(html, /id="friend-search-form"/);
  assert.match(html, /id="friend-search-input"/);
  assert.match(js, /friendApi\("\/api\/friends\/request"/);
  assert.match(js, /friendApi\("\/api\/friends"/);
  assert.match(js, /textContent = "ADICIONAR"/);
  assert.match(js, /respondToFriend\(username, "accept"\)/);
});