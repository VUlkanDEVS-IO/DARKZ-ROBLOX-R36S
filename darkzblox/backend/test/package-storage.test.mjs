import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { test } from "node:test";
import {
  PACKAGE_MAX_BYTES,
  deleteStoredPackage,
  getStoredPackage,
  inspectDZXP,
  makeStoredPackageKey,
  putStoredPackage,
  unwrapStoredPackageKey,
} from "../src/package-storage.mjs";

const PROJECT_ID = "123e4567-e89b-42d3-a456-426614174000";
const manifest = {
  format: "DARKZBLOX-DZXP",
  formatVersion: 2,
  packageType: "luau-3d-project",
  project: { id: PROJECT_ID, title: "Teste", category: "Aventura", description: "Teste" },
  requirements: { networkMode: "client-server", maxPlayers: 8, target: "R36S", persistentData: true },
  scene: { objects: [] },
  scripts: [{ path: "ServerScriptService/Main.server.luau", kind: "server", code: 'print("ok")' }],
};

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, source] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name);
    const raw = Buffer.from(typeof source === "string" ? source : source);
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);
    locals.push(local, compressed);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBytes.copy(central, 46);
    centrals.push(central);
    offset += local.length + compressed.length;
  }
  const centralSize = centrals.reduce((sum, item) => sum + item.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(centrals.length, 8);
  eocd.writeUInt16LE(centrals.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

const validZip = () => makeZip({
  "project.json": JSON.stringify(manifest),
  "Workspace/scene.json": JSON.stringify(manifest.scene),
  "ServerScriptService/Main.server.luau": 'print("ok")',
  "README.txt": "DARKZBLOX DZXP v2",
});

test("accepts a valid v2 DZXP and checks project ownership", async () => {
  const result = await inspectDZXP(validZip(), PROJECT_ID);
  assert.equal(result.manifest.format, "DARKZBLOX-DZXP");
  assert.equal(result.manifest.formatVersion, 2);
  assert.equal(result.manifest.project.id, PROJECT_ID);
  assert.equal(result.entryCount, 4);
});

test("rejects a project manifest with a corrupted ZIP CRC32", async () => {
  const bytes = validZip();
  const eocd = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const centralOffset = bytes.readUInt32LE(eocd + 16);
  bytes.writeUInt32LE((bytes.readUInt32LE(centralOffset + 16) ^ 0xffffffff) >>> 0, centralOffset + 16);
  await assert.rejects(inspectDZXP(bytes, PROJECT_ID), /Integridade do project.json inválida/i);
});
test("rejects a different project id or unsupported package manifest", async () => {
  await assert.rejects(inspectDZXP(validZip(), "other-project"), /ID do projeto/i);
  const wrong = { ...manifest, format: "ZIP" };
  await assert.rejects(
    inspectDZXP(makeZip({ "project.json": JSON.stringify(wrong) }), PROJECT_ID),
    /DARKZBLOX-DZXP/i,
  );
});

test("rejects invalid archives, missing root manifest and path traversal", async () => {
  await assert.rejects(inspectDZXP(Buffer.from("not a zip"), PROJECT_ID), /ZIP/i);
  await assert.rejects(inspectDZXP(makeZip({ "README.txt": "no manifest" }), PROJECT_ID), /project.json/i);
  await assert.rejects(
    inspectDZXP(makeZip({ "project.json": JSON.stringify(manifest), "../escape.txt": "no" }), PROJECT_ID),
    /caminho.*inseguro/i,
  );
});

test("rejects server scripts beyond the runtime execution budget", async () => {
  const oversized = {
    ...manifest,
    scripts: [{ path: "ServerScriptService/Main.server.luau", kind: "server", code: "x".repeat(65_537) }],
  };
  await assert.rejects(
    inspectDZXP(makeZip({ "project.json": JSON.stringify(oversized) }), PROJECT_ID),
    /limites atuais do runtime Luau/i,
  );
});

test("enforces the Workers KV per-value free limit before storage", async () => {
  assert.equal(PACKAGE_MAX_BYTES, 25 * 1024 * 1024);
  await assert.rejects(inspectDZXP(new Uint8Array(PACKAGE_MAX_BYTES + 1), PROJECT_ID), /25 MiB/i);
});

test("stores, retrieves and deletes binary package values through KV", async () => {
  const items = new Map();
  const kv = {
    async put(key, value, options) { items.set(key, { bytes: new Uint8Array(value), options }); },
    async get(key, type) {
      assert.equal(type, "arrayBuffer");
      const item = items.get(key);
      return item ? item.bytes.slice().buffer : null;
    },
    async delete(key) { items.delete(key); },
  };
  const key = makeStoredPackageKey("user-1", PROJECT_ID, "0.1.0", "release-1");
  assert.equal(unwrapStoredPackageKey(""), null);
  assert.equal(unwrapStoredPackageKey("kv:v1:" + key), key);
  assert.equal(unwrapStoredPackageKey("r2:legacy"), null);
  const bytes = validZip();
  await putStoredPackage(kv, key, bytes, { projectId: PROJECT_ID });
  assert.deepEqual(Buffer.from(await getStoredPackage(kv, key)), bytes);
  assert.equal(items.get(key).options.metadata.projectId, PROJECT_ID);
  await deleteStoredPackage(kv, key);
  assert.equal(await getStoredPackage(kv, key), null);
});
