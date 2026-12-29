import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyRadialDeadzone, screenHorizontalToWorld } from "../obby-controls.mjs";
import { cameraRelativeMovement } from "../obby-camera.mjs";

test("DARKZ OBBY is linked from home and shares the converted Bacon Hair model", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const home = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /obby\.html/);
  assert.match(home, /obby-launch-card/);
  assert.match(html, /game-client\.js/);
  assert.match(js, /assets\/avatar\/roblox-bacon-hair\.glb/);
  assert.match(js, /buildObbyWorld\(THREE, world\)/);
  assert.match(js, /updateObbyWorld\(worldVisuals, elapsed\)/);
  assert.match(html, /12 PLATAFORMAS - 2 CHECKPOINTS/);
  assert.match(js, /slug:"darkz-obby"/);
  assert.match(js, /connection\.chat\(body\)/);
  assert.match(html, /id="share-room"/);
});

test("Obby movement follows the DARKZ 3D camera-relative reference", async () => {
  assert.equal(screenHorizontalToWorld(1), -1);
  assert.equal(screenHorizontalToWorld(-1), 1);
  assert.deepEqual(cameraRelativeMovement(0, 1, 0, -1), { axisX:0, axisZ:-1 });
  assert.deepEqual(cameraRelativeMovement(1, 0, 0, -1), { axisX:1, axisZ:0 });
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const movement = js.slice(js.indexOf("function movement()"), js.indexOf("function sendInput("));
  assert.match(movement, /cameraForwardX = -Math\.sin\(cameraRig\.yaw\)/);
  assert.match(movement, /cameraForwardZ = -Math\.cos\(cameraRig\.yaw\)/);
  assert.match(movement, /cameraRelativeMovement/);
  assert.match(js, /state.keys.has\("ShiftLeft"\).*state.connection.input/s);
  assert.match(js, /cameraOffset = new THREE\.Vector3/);
  assert.doesNotMatch(movement, /camera\.getWorldDirection/);
  assert.doesNotMatch(js, /function rotateCamera\(/);
  assert.doesNotMatch(js, /function updateGamepadCamera\(/);
  assert.doesNotMatch(js, /updateGamepadCamera\(dt\)/);
  assert.match(js, /dampAngle\(visual\.rotation\.y, velocityYaw \+ Math\.PI/);
  assert.match(js, /camera\.position\.lerp\(desired, 1 - Math\.exp\(-7 \* dt\)\)/);
});

test("analog deadzone preserves gradual movement strength and filters stick drift", () => {
  assert.deepEqual(applyRadialDeadzone(.04, -.03), { horizontal:0, forward:0 });
  const half = applyRadialDeadzone(.55, 0);
  assert.ok(Math.abs(half.horizontal - .5) < 1e-9);
  assert.equal(half.forward, 0);
  const diagonal = applyRadialDeadzone(.8, .8);
  assert.ok(Math.abs(Math.hypot(diagonal.horizontal, diagonal.forward) - 1) < 1e-9);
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
  assert.match(js, /animation\.actions\.walk\.timeScale = THREE\.MathUtils\.clamp\(replicatedSpeed \/ OBBY_WALK_SPEED/);
  assert.match(js, /new THREE\.AnimationClip\("DARKZ_Jump"/);
  assert.match(js, /setCharacterAnimation\(record, !grounded \? "jump" : moving \? "walk" : "idle"\)/);
  assert.doesNotMatch(js, /gaitBones/);
});

test("player name follows the animated Bacon Hair head and the overhead chat stays readable at any zoom", async () => {
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../obby.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  assert.match(js, /height:size\.y \* scale/);
  assert.match(js, /root\.userData\.nameLabel = nameLabel/);
  assert.match(js, /root\.userData\.headTopBone = findCharacterBone\(model, "HeadTop_End"\)/);
  assert.match(js, /getPlayerHeadWorldPosition\(record\.root\)/);
  assert.match(js, /head\.clone\(\)\.add\(new THREE\.Vector3\(0, \.28, 0\)\)/);
  assert.match(js, /className = "player-chat-bubble"/);
  assert.match(css, /player-name-tag/);
  assert.match(css, /font-size:clamp\(16px,1\.8vw,20px\)/);
  assert.match(js, /head\.clone\(\)\.add\(new THREE\.Vector3\(0, \.92, 0\)\)/);
  assert.match(js, /showChatBubble\(message\.playerId, message\.body\)/);
  assert.match(html, /id="player-overlays"/);
  assert.ok(html.includes("obby.js?v=obby017"));
  assert.ok(html.includes("obby.css?v=obby009"));
});

test("DARKZ 3D camera follows the subject with smooth mouse-look orbit", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(html, /MOUSE: OLHAR/);
  assert.match(js, /pitch:\.18, distance:8/);
  assert.doesNotMatch(js, /function rotateCamera\(/);
  assert.doesNotMatch(js, /function updateGamepadCamera\(/);
  assert.match(js, /camera\.position\.lerp\(desired, 1 - Math\.exp\(-7 \* dt\)\)/);
  assert.match(js, /camera\.position\.lerp\(desired/);
  assert.match(js, /const OBBY_LOCAL_PREDICTION_SECONDS = \.045/);
  assert.match(js, /predictionLead = id === state\.playerId \? OBBY_LOCAL_PREDICTION_SECONDS : 0/);
  assert.match(js, /localPlayer \? 24 : 14/);
  assert.match(js, /event\.movementX \* \.0024/);
  assert.match(js, /event\.movementY \* \.0018/);
});

test("the server broadcasts authoritative grounded and vertical velocity state for jump animation", async () => {
  const core = await readFile(new URL("../../backend/game-runtime/src/obby-core.mjs", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(core, /grounded: player\.grounded !== false/);
  assert.match(core, /velocityY: Number\(player\.velocityY \|\| 0\)/);
  assert.match(js, /const grounded = record\.data\.grounded !== false/);
});

test("the name and chat anchors follow the animated Bacon Hair head bone rather than the player root", async () => {
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(js, /headTopBone = findCharacterBone\(model, "HeadTop_End"\)/);
  assert.match(js, /head\.getWorldPosition\(new THREE\.Vector3\(\)\)/);
  assert.match(js, /root\.updateMatrixWorld\(true\)/);
  assert.match(js, /head\.clone\(\)\.add\(new THREE\.Vector3\(0, \.28, 0\)\)/);
  assert.match(js, /head\.clone\(\)\.add\(new THREE\.Vector3\(0, \.92, 0\)\)/);
});

test("player shadow follows animated hips horizontally but remains projected onto the last grounded platform", async () => {
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  assert.match(js, /if \(data\.grounded !== false && Number\.isFinite\(Number\(data\.position\?\.y\)\)\)/);
  assert.match(js, /groundY - root\.position\.y \+ \.025/);
  assert.match(js, /const hips = root\.userData\.hipsBone/);
  assert.match(js, /hips\.getWorldPosition\(new THREE\.Vector3\(\)\)/);
  assert.match(js, /root\.worldToLocal\(hipsPosition\)/);
  assert.match(js, /shadow\.position\.x = hipsPosition\.x/);
  assert.match(js, /shadow\.position\.z = hipsPosition\.z/);
  assert.match(js, /shadow\.scale\.setScalar\(shadowScale\)/);
});

test("rebuilt obby world contains a sky, textured platforms, two star checkpoints, spinning traps and a finish portal", async () => {
  const world = await readFile(new URL("../obby-world.mjs", import.meta.url), "utf8");
  const core = await readFile(new URL("../../backend/game-runtime/src/obby-core.mjs", import.meta.url), "utf8");
  assert.match(world, /SphereGeometry\(420/);
  assert.match(world, /CanvasTexture/);
  assert.match(world, /ExtrudeGeometry/);
  assert.match(world, /CHECKPOINT/);
  assert.match(world, /spinner-a/);
  assert.match(world, /spinner-b/);
  assert.match((await readFile(new URL("../obby.js", import.meta.url), "utf8")), /CHECKPOINT .* ATIVADO/);
  assert.match(world, /TorusGeometry\(2\.5/);
  assert.match(core, /checkpoint-1/);
  assert.match(core, /checkpoint-2/);
  assert.match(core, /hitSpinner/);
  assert.match(core, /completed=true/);
});
test("Obby starts with the classic gray loading card and a working close control", async () => {
  const html = await readFile(new URL("../obby.html", import.meta.url), "utf8");
  const js = await readFile(new URL("../obby.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../obby.css", import.meta.url), "utf8");
  assert.match(html, /id="obby-loading"/);
  assert.match(html, /id="obby-loading-close"/);
  assert.match(html, /DARKZ OBBY/);
  assert.match(js, /function dismissLoadingScreen\(\)/);
  assert.match(js, /obby-loading-close.*addEventListener/);
  assert.match(js, /now - state\.lastSend < 40/);
  assert.match(js, /state\.movePointerActive = true/);
  assert.match(js, /state\.jumpQueued = true/);
  assert.match(js, /dismissLoadingScreen, Math\.max\(0, 650/);
  assert.match(css, /obby-loading-screen[^{]*\{[^}]*background:#c8cacc/);
  assert.match(css, /obby-loading-close/);
  assert.match(css, /obby-loading-tile/);
});
