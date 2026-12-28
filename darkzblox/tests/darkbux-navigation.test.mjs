import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("DARKZBLOX exposes Roblox-style Loja, Avatar and DARKBUX navigation", async () => {
  const html = await read("../index.html");
  const app = await read("../app.js");
  assert.match(html, /id="darkbux-top"/);
  assert.match(html, /data-view-target="discover"[^>]*>[\s\S]*?Loja/);
  assert.match(html, /data-view-target="profile"[^>]*>[\s\S]*?Avatar/);
  assert.match(html, /data-view-target="darkbux"/);
  assert.match(html, /id="view-darkbux"/);
  assert.match(html, /id="header-display-name"/);
  assert.match(app, /"darkbux"/);
  assert.match(app, /avatar_preset:"bacon"/);
  assert.match(app, /avatarPreset:"bacon"/);
  assert.match(app, /avatar\(\$\("#edit-avatar-preview"\),\{\.\.\.state\.profile,avatarPreset:state\.avatarPreset/);
});

test("DARKBUX rewards are idempotent and attached to real account actions", async () => {
  const app = await read("../app.js");
  const worker = await read("../backend/worker.js");
  assert.match(app, /awardDarkbux\("profile_created","welcome-v1"\)/);
  assert.match(app, /awardDarkbux\("avatar_customized","first-avatar-v1"\)/);
  assert.match(app, /awardDarkbux\("favorite_added",id\)/);
  assert.match(app, /awardDarkbux\("favorite_collection","five-favorites-v1"\)/);
  assert.match(worker, /profile_created:100/);
  assert.match(worker, /avatar_customized:75/);
  assert.match(worker, /favorite_added:50/);
  assert.match(worker, /"project_created","first-project-v1",now/);
  assert.match(worker, /dark_points=dark_points\+50/);
});
