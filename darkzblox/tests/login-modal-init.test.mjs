import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const html = await readFile(path.join(root, "index.html"), "utf8");
const app = await readFile(path.join(root, "app.js"), "utf8");
const worker = await readFile(path.join(root, "backend", "worker.js"), "utf8");

test("restores a valid server session before opening the login dialog", () => {
  const init = app.slice(app.indexOf("function init(){"));
  const restore = init.indexOf("restoreSession().then");
  assert.ok(restore >= 0, "initialization must validate the saved session");
  const startup = init.slice(init.lastIndexOf("renderCatalog();"), restore);
  assert.ok(!startup.includes('openAuth("login")'), "login must not flash before session validation");
  assert.ok(init.slice(restore).includes('openAuth("login")'), "login remains available when no valid session exists");
  assert.match(app, /localStorage\.getItem\(TOKEN_KEY\)/);
  assert.match(app, /localStorage\.setItem\(TOKEN_KEY,token\)/);
  assert.match(app, /clearAuthToken\(\)/);
});

test("signup form collects birth date, calculated age and optional gender", () => {
  for (const id of ["auth-birth-date", "auth-age", "auth-gender"]) {
    assert.ok(html.includes('id="' + id + '"'), "missing " + id + " field");
  }
  assert.match(html, /G?nero \(opcional\)/);
  assert.match(app, /calculateAge\(birthDate\)/);
  assert.match(app, /birth_date:birthDate/);
  assert.match(app, /gender\}\)\}\)/);
});

test("API persists demographics privately and permits the Pages main deployment origin", () => {
  assert.match(worker, /"https:\/\/main\.darkzblox-r36s\.pages\.dev"/);
  assert.match(worker, /birth_date,gender\) VALUES/);
  assert.doesNotMatch(worker.slice(0, worker.indexOf("async function auth")), /birth_date:u\.birth_date|gender:u\.gender/);
});

test("keeps the login landing screen hidden while a saved session is being validated", () => {
  assert.match(html, /id="login-worlds"[^>]*hidden/);
  const init = app.slice(app.indexOf("function init(){"));
  const restore = init.indexOf("restoreSession().then");
  assert.ok(restore > 0);
  assert.ok(init.slice(0, restore).includes("renderCatalog();"));
  assert.ok(init.slice(restore).includes('$("#login-worlds").hidden=false'));
});
