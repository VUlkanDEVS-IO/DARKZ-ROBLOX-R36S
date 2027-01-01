import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const engine = await readFile(new URL("../../studio-engine.js", import.meta.url), "utf8");
const studio = await readFile(new URL("../../studio.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../migrations/0003_security_rate_limits.sql", import.meta.url), "utf8");
const headers = await readFile(new URL("../../_headers", import.meta.url), "utf8");
test("Studio and legacy editor read persistent tokens and migrate legacy sessions", () => {
  for (const source of [engine, studio]) {
    assert.match(source, /localStorage\.getItem\(TOKEN_KEY\)/);
    assert.match(source, /sessionStorage\.removeItem\(TOKEN_KEY\)/);
  }
});
test("Worker enforces atomic login and registration rate limits", () => {
  assert.match(worker, /INSERT INTO rate_limits/);
  assert.match(worker, /login-ip:/);
  assert.match(worker, /login-user:/);
  assert.match(worker, /register:/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS rate_limits/);
});
test("Worker caps JSON bodies and strengthens response headers", () => {
  assert.match(worker, /2\*1024\*1024/);
  assert.match(worker, /PACKAGE_MAX_BYTES/);
  assert.match(worker, /X-Frame-Options/);
  assert.match(worker, /Permissions-Policy/);
});
test("Pages publishes HSTS and CSP in report-only mode", () => {
  assert.match(headers, /Strict-Transport-Security/);
  assert.match(headers, /Content-Security-Policy-Report-Only/);
  assert.match(headers, /frame-ancestors 'none'/);
});
