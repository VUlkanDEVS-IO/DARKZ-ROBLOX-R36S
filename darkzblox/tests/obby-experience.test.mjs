import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { OBBY_LASERS, OBBY_VOID_DEATH_Y, OBBY_LOCAL_PLAYER_RADIUS } from "../obby-physics.mjs";

const get = async path => readFile(new URL(path, import.meta.url), "utf8");

test("DARKZ OBBY is linked from the home page and keeps the Bacon Hair avatar", async () => {
  const html=await get("../obby.html"),js=await get("../obby.js"),home=await get("../index.html");
  assert.match(home,/obby\.html/);assert.match(js,/roblox-bacon-hair\.glb/);
  assert.match(html,/obby\.js\?v=obby033/);assert.match(html,/shop-modal/);
});
test("camera orbit is immediate and camera collision checks only marked blockers",async()=>{
 const js=await get("../obby.js");
 assert.match(js,/yawTarget/);assert.match(js,/pitchTarget/);assert.match(js,/focus\.lerp\(focusTarget/);
 assert.match(js,/cameraRig\.yaw=cameraRig\.yawTarget/);
 assert.match(js,/MathUtils\.damp\(cameraRig\.pitch,cameraRig\.pitchTarget/);
 assert.match(js,/camera\.position\.copy\(desired/);
 assert.match(js,/dx \* \.006/);assert.match(js,/now - state\.lastSend < 20/);assert.match(js,/intersectObjects\(cameraBlockers, false\)/);
});
test("camera collision ray only respects marked solid geometry",async()=>{
 const js=await get("../obby.js"),world=await get("../obby-world.mjs");
 assert.match(js,/hit\.object\.userData\.cameraCollision === true/);
 assert.match(world,/m\.userData\.cameraCollision=true/);
});
test("server and offline physics share the same wider player footprint and laser gates",async()=>{
 const core=await get("../../backend/game-runtime/src/obby-core.mjs");
 assert.equal(OBBY_LOCAL_PLAYER_RADIUS,.52);assert.equal(OBBY_VOID_DEATH_Y,-8);
 assert.deepEqual(OBBY_LASERS,[{x:0,y:3.18,z:35,half:3.25},{x:5,y:4.18,z:66,half:3.25},{x:10,y:8.05,z:153,half:2.65},{x:-10,y:12.05,z:207,half:2.65}]);
 assert.match(core,/OBBY_PLAYER_RADIUS = \.52/);assert.match(core,/hitLaser\(player\)/);
 assert.match(core,/deathCount:Number\(player\.deathCount\|\|0\)/);
});
test("the world has a visible void, laser gates, spinner hazards and checkpoints",async()=>{
 const world=await get("../obby-world.mjs");
 assert.match(world,/voidRing/);assert.match(world,/0xff254f/);assert.match(world,/const lasers=\[\]/);assert.match(world,/collectedCoinIds/);assert.match(world,/worldState\.collectedCoins\+\+/);
 assert.match(world,/spinner-a/);assert.match(world,/CHECKPOINT/);assert.match(world,/CIDADE NEON/);assert.match(world,/FORJA DE MAGMA/);assert.match(world,/ILHAS DO CÉU/);
});
test("death feedback separates the character into animated non-gory fragments and plays original audio",async()=>{
 const effects=await get("../obby-effects.mjs"),js=await get("../obby.js");
 assert.match(effects,/createDeathEffect/);assert.match(effects,/updateDeathEffects/);
 assert.match(effects,/new THREE\.BoxGeometry/);assert.match(effects,/playObbySound\("death"\)/);
 assert.match(js,/deathCount/);assert.match(js,/updateDeathEffects\(THREE,playerLayer,state\.players,dt\)/);
});
test("movement, landing and checkpoint cues are synthesized locally",async()=>{
 const effects=await get("../obby-effects.mjs"),js=await get("../obby.js");
 for(const cue of ["jump","land","checkpoint","laser","death"])assert.ok(effects.includes(cue));
 assert.match(js,/playObbySound\('land'\)/);assert.match(js,/playObbySound\("checkpoint"\)/);
});
test("CC0 web-sourced GLB scenery is packaged locally with provenance",async()=>{
 const credits=await get("../ASSET_CREDITS.md");
 assert.match(credits,/Kenney Nature Kit/);assert.match(credits,/CC0 1\.0/);
 for(const file of ["tree_pine.glb","tree_oak.glb","rock_large.glb","rock_medium.glb"]){
  const bytes=await readFile(new URL("../assets/obby/"+file,import.meta.url));
  assert.equal(bytes.toString("ascii",0,4),"glTF");
 }
});
test("shop equips persistent cosmetic trails without inventing DARKZBUX purchases",async()=>{
 const html=await get("../obby.html"),js=await get("../obby.js");
 assert.match(html,/GR/);
 assert.match(js,/darkz\.obby\.trail/);assert.match(js,/data-trail/);
});
test("all player-facing OBBY source remains valid UTF-8",async()=>{
 for(const file of ["../obby.html","../obby.js","../obby.css","../obby-world.mjs","../obby-effects.mjs","../obby-assets.mjs"]){
  const text=await get(file);assert.equal(text.includes("\uFFFD"),false,file);
  assert.equal(/[\u00C3\u00C2][\u0080-\u00BF]/u.test(text),false,file);
 }
});
