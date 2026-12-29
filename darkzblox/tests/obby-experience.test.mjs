import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { screenHorizontalToWorld } from "../obby-controls.mjs";

test("DARKZ OBBY is linked from home and shares the converted Bacon Hair model", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const home = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /obby\.html/);
  assert.match(home, /obby-launch-card/);
  assert.match(html, /game-client\.js/);
  assert.match(js, /assets\/avatar\/roblox-bacon-hair\.glb/);
  assert.match(js, /slug:"darkz-obby"/);
  assert.match(js, /connection\.chat\(body\)/);
  assert.match(html, /id="share-room"/);
});

test("WASD and joystick horizontal movement follow the visible camera direction", () => {
  assert.equal(screenHorizontalToWorld(1), -1, "screen right (D) maps to camera-right world X");
  assert.equal(screenHorizontalToWorld(-1), 1, "screen left (A) maps to camera-left world X");
  assert.equal(screenHorizontalToWorld(0), 0);
  assert.equal(screenHorizontalToWorld(4), -1);
  assert.equal(screenHorizontalToWorld(-4), 1);
});

test("Bacon Hair GLB uses current PBR material and retains its rig and animation", async () => {
  const bytes = await readFile(new URL("../assets/avatar/roblox-bacon-hair.glb", import.meta.url));
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8").trim());
  assert.ok(!gltf.extensionsRequired?.includes("KHR_materials_pbrSpecularGlossiness"));
  assert.ok(gltf.meshes.length >= 7);
  assert.equal(gltf.skins.length, 1);
  assert.ok(gltf.animations.length > 0);
  assert.ok(gltf.materials.every(material => material.pbrMetallicRoughness));
});

test("players have the Mixamo animation, procedural gait, and small overhead chat bubbles", async () => {
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(js, /new THREE\.AnimationMixer\(model\)/);
  assert.match(js, /state\.modelAnimations\[0\]/);
  assert.match(js, /gaitBones/);
  assert.match(js, /const airborne =/);
  assert.match(js, /function makeChatBubble/);
  assert.match(js, /function showChatBubble/);
  assert.match(js, /showChatBubble\(message\.playerId, message\.body\)/);
  assert.match(js, /sprite\.scale\.set\(2\.05/);
});