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

test("players switch between an idle pose, the model walk clip, and a dedicated jump animation", async () => {
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(js, /new THREE\.AnimationMixer\(model\)/);
  assert.match(js, /new THREE\.AnimationClip\("DARKZ_Idle"/);
  assert.match(js, /mixer\.clipAction\(state\.modelAnimations\[0\]\)/);
  assert.match(js, /new THREE\.AnimationClip\("DARKZ_Jump"/);
  assert.match(js, /setCharacterAnimation\(record, !grounded \? "jump" : moving \? "walk" : "idle"\)/);
  assert.doesNotMatch(js, /gaitBones/);
});

test("player name follows the Bacon Hair model height and the overhead chat stays readable at any zoom", async () => {
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../obby.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  assert.match(js, /height:size\.y \* scale/);
  assert.match(js, /root\.userData\.nameLabel = nameLabel/);
  assert.match(js, /projectPlayerOverlay\(label, record\.root, \.32\)/);
  assert.match(js, /className = "player-chat-bubble"/);
  assert.match(css, /player-name-tag/);
  assert.match(css, /font:750 clamp\(13px,1\.6vw,18px\)/);
  assert.match(js, /projectPlayerOverlay\(bubble\.element, record\.root, 1\.28\)/);
  assert.match(js, /showChatBubble\(message\.playerId, message\.body\)/);
  assert.match(html, /id="player-overlays"/);
});

test("Roblox-style camera supports right-drag orbit, wheel zoom, Alt Lock, and first person", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(html, /id="camera-toggle"/);
  assert.match(js, /event\.button !== 2/);
  assert.match(js, /canvas\.addEventListener\("wheel"/);
  assert.match(js, /requestPointerLock/);
  assert.match(js, /event\.code === "AltLeft"/);
  assert.match(js, /event\.code === "KeyV"/);
  assert.match(js, /localVisual\.visible = !firstPerson/);
  assert.match(js, /intersectObjects\(world\.children, true\)/);
});

test("the server broadcasts authoritative grounded and vertical velocity state for jump animation", async () => {
  const core = await readFile(new URL("../../backend/game-runtime/src/obby-core.mjs", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(core, /grounded: player\.grounded !== false/);
  assert.match(core, /velocityY: Number\(player\.velocityY \|\| 0\)/);
  assert.match(js, /const grounded = record\.data\.grounded !== false/);
});