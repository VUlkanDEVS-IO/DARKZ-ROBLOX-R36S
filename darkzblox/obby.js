import * as THREE from "three";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/utils/SkeletonUtils.js";
import { characterFacingYaw, clampCameraDistance, clampCameraPitch, isFirstPersonCamera, gamepadCameraDelta } from "./obby-camera.mjs?v=obby027";
import { applyRadialDeadzone } from "./obby-controls.mjs?v=obby027";
import { buildObbyWorld, updateObbyWorld } from "./obby-world.mjs?v=obby044";
import { stepOfflineObbyPlayer } from "./obby-physics.mjs?v=obby004";
import { playObbySound, createDeathEffect, updateDeathEffects } from "./obby-effects.mjs?v=obby001";
import { loadObbyAssets } from "./obby-assets.mjs?v=obby002";

const $ = selector => document.querySelector(selector);
const config = window.DARKZ_CONFIG || {};
const tokenKey = config.API_TOKEN_STORAGE_KEY || "darkzblox.api.access.v1";
const apiBase = String(config.API_BASE_URL || "").replace(/\/+$/, "");
const params = new URLSearchParams(location.search);
let roomId = params.get("lobby") === "1" ? "" : String(params.get("room") || "").slice(0, 64);
let lobbyHeartbeat = 0;
let activeSocialPad = -1;

const state = {
  connection:null, connected:false, playerId:"", players:new Map(), keys:new Set(),
  axisX:0, axisZ:0, movePointerActive:false, jumpQueued:false, lastSend:0, chatOpen:false, playersOpen:false,
  model:null, modelAnimations:[], modelFit:null, mixers:new Map(), chatBubbles:new Map(),
  friends:new Set(), friendProfiles:[], incomingFriends:new Set(), outgoingFriends:new Set(),
  toastTimer:0, pointerId:null, activeGamepadIndex:null
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bd8ef);
scene.fog = new THREE.Fog(0x9bd8ef, 180, 420);
const camera = new THREE.PerspectiveCamera(68, 1, .08, 650);
const cameraRig = { yaw:0, yawTarget:0, pitch:.22, pitchTarget:.22, distance:8, targetDistance:8, focus:new THREE.Vector3(), focusReady:false, firstPerson:false, altLock:false, dragging:false, pointerId:null, lastX:0, lastY:0 };
camera.position.set(0, 4.2, 13.5);
camera.lookAt(0, .8, 5);
const lowPower = window.innerWidth <= 800 || (navigator.deviceMemory && navigator.deviceMemory <= 2);
const renderer = new THREE.WebGLRenderer({
  canvas:$("#obby-canvas"), antialias:!lowPower, alpha:false, powerPreference:"high-performance"
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1 : 1.5));
renderer.shadowMap.enabled = !lowPower;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
scene.add(new THREE.HemisphereLight(0xd8f2ff, 0x60785b, 1.45));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.25);
sun.position.set(-30, 55, 20);
sun.target.position.set(0, 0, 60);
scene.add(sun.target);
sun.castShadow = !lowPower;
sun.shadow.mapSize.set(lowPower ? 512 : 1536, lowPower ? 512 : 1536);
sun.shadow.camera.left = -34;
sun.shadow.camera.right = 34;
sun.shadow.camera.top = 84;
sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = .5;
sun.shadow.camera.far = 180;
sun.shadow.bias = -0.00012;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x9de8e4, .65);
fill.position.set(22, 18, 52);
scene.add(fill);

const world = new THREE.Group();
scene.add(world);
const playerLayer = new THREE.Group();
scene.add(playerLayer);
const OBBY_WALK_SPEED = 8.5;
const OBBY_LOCAL_PREDICTION_SECONDS = .2;

const worldVisuals = buildObbyWorld(THREE, world);
const cameraBlockers = world.children.filter(object => object.userData?.cameraCollision === true);
const cameraRaycaster = new THREE.Raycaster();
const cameraOffsetScratch = new THREE.Vector3();
const cameraDesiredScratch = new THREE.Vector3();
let overlayUpdateAt = 0;
let lastCollectedCoins=worldVisuals.collectedCoins;
$("#crystal-count") && ($("#crystal-count").textContent=String(worldVisuals.collectedCoins));
let equippedTrail="none";try{equippedTrail=localStorage.getItem("darkz.obby.trail")||"none";}catch{}

function makeNameLabel(name) {
  const element = document.createElement("div");
  element.className = "player-name-tag";
  element.textContent = String(name || "Jogador").slice(0, 20);
  element.setAttribute("aria-hidden", "true");
  $("#player-overlays").append(element);
  return element;
}

function makeChatBubble(body) {
  const element = document.createElement("div");
  element.className = "player-chat-bubble";
  element.textContent = String(body || "").replace(/\s+/g, " ").trim().slice(0, 180);
  element.setAttribute("role", "status");
  element.setAttribute("aria-live", "off");
  $("#player-overlays").append(element);
  return element;
}

function showChatBubble(playerId, body) {
  const player = state.players.get(playerId);
  if (!player) return;
  const old = state.chatBubbles.get(playerId);
  old?.element?.remove();
  const element = makeChatBubble(body);
  state.chatBubbles.set(playerId, {
    element, started:performance.now(), expires:performance.now() + 4300
  });
}

async function loadBacon() {
  const url = "./assets/avatar/roblox-bacon-hair.glb?v=obby-bacon-003";
  const gltf = await new GLTFLoader().loadAsync(url);
  state.model = gltf.scene;
  state.modelAnimations = gltf.animations || [];
  state.model.rotation.set(0, 0, 0);
  state.model.updateMatrixWorld(true);
  state.model.traverse(object => {
    if (object.isSkinnedMesh) {
      object.skeleton?.update();
      object.computeBoundingBox?.();
      object.computeBoundingSphere?.();
    }
  });
  state.model.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(state.model);
  const sourceSize = sourceBounds.getSize(new THREE.Vector3());
  const scale = 2.18 / Math.max(sourceSize.y, .01);
  state.model.scale.setScalar(scale);
  state.model.updateMatrixWorld(true);
  const fittedBounds = new THREE.Box3().setFromObject(state.model);
  const center = fittedBounds.getCenter(new THREE.Vector3());
  const minY = fittedBounds.min.y;
  state.modelOffset = new THREE.Vector3(-center.x, -minY, -center.z);
  // Mixamo stores root motion on the Hips bone; its animated translation
  // moves the entire skinned avatar away from the playerContainer pivot.
  // Keep all bone rotations and limb translations, but freeze Hips translation.
  state.modelAnimations = state.modelAnimations.map(clip => {
    const tracks = clip.tracks.filter(track => {
      const trackName = String(track.name || '');
      const target = trackName.split('.')[0].toLowerCase();
      const property = trackName.split('.').pop();
      const isRootHips = target.includes('hips') || target.includes('rootjoint');
      return !(property === 'position' && isRootHips);
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
  });
  state.modelFit = { height:sourceSize.y * scale };
  if (!state.model.children.length || !state.modelAnimations.length) {
    throw new Error("O Bacon Hair n\u00e3o carregou a malha ou a anima\u00e7\u00e3o.");
  }
}

function findCharacterBone(model, fragment) {
  let found = null;
  const key = String(fragment || "").toLowerCase();
  model.traverse(object => {
    if (object.isBone && String(object.name || "").toLowerCase().includes(key)) found = object;
  });
  return found;
}
function makePoseTrack(bone, axis, angles, times) {
  if (!bone) return null;
  const base = bone.quaternion.clone();
  const values = [];
  for (const angle of angles) {
    const delta = new THREE.Quaternion().setFromAxisAngle(axis, angle);
    const value = base.clone().multiply(delta);
    values.push(value.x, value.y, value.z, value.w);
  }
  return new THREE.QuaternionKeyframeTrack(bone.name + ".quaternion", times, values);
}
function makeCharacterAnimations(model) {
  const mixer = new THREE.AnimationMixer(model);
  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  const tracks = (...items) => items.filter(Boolean);
  const idleTimes = [0, 1.1, 2.2];
  const idleTracks = tracks(
    makePoseTrack(findCharacterBone(model, "Hips_"), axisZ, [0, .012, 0], idleTimes),
    makePoseTrack(findCharacterBone(model, "Spine2_"), axisX, [0, -.018, 0], idleTimes),
    makePoseTrack(findCharacterBone(model, "Head_"), axisY, [0, .035, 0], idleTimes),
    makePoseTrack(findCharacterBone(model, "Neck_"), axisX, [0, -.012, 0], idleTimes)
  );
  const idleClip = new THREE.AnimationClip("DARKZ_Idle", 2.2, idleTracks);
  const jumpTimes = [0, .14, .48, .72];
  const jumpTracks = tracks(
    makePoseTrack(findCharacterBone(model, "LeftArm_"), axisZ, [0, -.98, -.86, -.25], jumpTimes),
    makePoseTrack(findCharacterBone(model, "RightArm_"), axisZ, [0, .98, .86, .25], jumpTimes),
    makePoseTrack(findCharacterBone(model, "LeftUpLeg_"), axisX, [0, -.22, -.17, 0], jumpTimes),
    makePoseTrack(findCharacterBone(model, "RightUpLeg_"), axisX, [0, -.22, -.17, 0], jumpTimes),
    makePoseTrack(findCharacterBone(model, "Spine2_"), axisX, [0, -.18, -.14, 0], jumpTimes)
  );
  const jumpClip = new THREE.AnimationClip("DARKZ_Jump", .72, jumpTracks);
  const fallTracks = tracks(
    makePoseTrack(findCharacterBone(model, "LeftArm_"), axisZ, [0, -.72, -.88], [0,.22,.7]),
    makePoseTrack(findCharacterBone(model, "RightArm_"), axisZ, [0, .72, .88], [0,.22,.7]),
    makePoseTrack(findCharacterBone(model, "LeftUpLeg_"), axisX, [0, -.12, -.2], [0,.22,.7]),
    makePoseTrack(findCharacterBone(model, "RightUpLeg_"), axisX, [0, -.12, -.2], [0,.22,.7]),
    makePoseTrack(findCharacterBone(model, "Spine2_"), axisX, [0, .08, .12], [0,.22,.7])
  );
  const fallClip = new THREE.AnimationClip("DARKZ_Fall", .7, fallTracks);
  const idle = mixer.clipAction(idleClip);
  const walk = mixer.clipAction(state.modelAnimations[0]);
  const jump = mixer.clipAction(jumpClip);
  const fall = mixer.clipAction(fallClip);
  idle.setLoop(THREE.LoopRepeat, Infinity);
  walk.setLoop(THREE.LoopRepeat, Infinity);
  jump.setLoop(THREE.LoopOnce, 1);
  jump.clampWhenFinished = true;
  fall.setLoop(THREE.LoopRepeat, Infinity);
  idle.play();
  return { mixer, actions:{ idle, walk, jump, fall }, current:"idle" };
}
function dampAngle(current, target, smoothing, dt) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-Math.max(0, smoothing) * Math.min(.05, Math.max(0, dt))));
}
function setCharacterAnimation(record, next) {
  const animation = record.root.userData.animation;
  if (!animation || animation.current === next) return;
  const previous = animation.actions[animation.current];
  const current = animation.actions[next];
  if (!current) return;
  current.enabled = true;
  if (next === "jump") {
    current.reset();
    current.setLoop(THREE.LoopOnce, 1);
    current.clampWhenFinished = true;
  } else {
    current.setLoop(THREE.LoopRepeat, Infinity);
    current.clampWhenFinished = false;
  }
  current.play();
  if (previous) previous.crossFadeTo(current, next === "jump" ? .09 : .16, false);
  else current.fadeIn(.14);
  animation.current = next;
}

const landingDust = new Set();
function spawnLandingDust(position){
  const geometry=new THREE.BufferGeometry(),points=[];
  for(let i=0;i<18;i++){const a=i*Math.PI*2/18,r=.28+(i%4)*.12;points.push(Math.cos(a)*r,.04+(i%3)*.025,Math.sin(a)*r);}
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  const material=new THREE.PointsMaterial({color:0xd8e8d5,size:.16,transparent:true,opacity:.72,depthWrite:false});
  const dust=new THREE.Points(geometry,material);dust.position.set(position.x,position.y+.06,position.z);dust.userData.age=0;playerLayer.add(dust);landingDust.add(dust);
}
function updateLandingDust(dt){
  for(const dust of landingDust){dust.userData.age+=dt;const age=dust.userData.age;if(age>=.62){playerLayer.remove(dust);dust.geometry.dispose();dust.material.dispose();landingDust.delete(dust);continue;}dust.scale.setScalar(1+age*1.8);dust.material.opacity=.72*(1-age/.62);dust.position.y+=dt*.16;}
}

function makePlaceholder() {
  const group = new THREE.Group();
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(.9, 1.1, .48),
    new THREE.MeshStandardMaterial({ color:0x4d7c6b })
  );
  torso.position.y = 1.25;
  group.add(torso);
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(.8, .8, .8),
    new THREE.MeshStandardMaterial({ color:0xf0c79b })
  );
  head.position.y = 2.2;
  group.add(head);
  const hair = new THREE.Mesh(
    new THREE.BoxGeometry(.95, .25, .95),
    new THREE.MeshStandardMaterial({ color:0xb9824c })
  );
  hair.position.y = 2.7;
  group.add(hair);
  return group;
}

function makePlayer(data) {
  const playerContainer = new THREE.Group();
  const root = playerContainer;
  root.userData.playerContainer = playerContainer;
  root.userData.deathCount=Number(data.deathCount||0);
  const placeholder = makePlaceholder();
  root.add(placeholder);
  root.userData.placeholder = placeholder;
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(.85, 24),
    new THREE.MeshBasicMaterial({ color:0x071012, transparent:true, opacity:.35 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .02;
  root.add(shadow);
  root.userData.shadow=shadow;
  const trail=new THREE.Mesh(new THREE.TorusGeometry(.56,.055,8,24),new THREE.MeshBasicMaterial({color:0x8dffb4,transparent:true,opacity:.85}));trail.rotation.x=-Math.PI/2;trail.position.y=.09;trail.visible=false;root.add(trail);root.userData.trail=trail;
  root.userData.groundY = Number(data.position?.y || 0);
  const nameLabel = makeNameLabel(data.username);
  root.userData.nameLabel = nameLabel;

  if (state.model && state.modelFit) {
    const model = cloneSkinned(state.model);
    const modelOffsetGroup = new THREE.Group();
    modelOffsetGroup.name = "DARKZ_BACON_MODEL_OFFSET";
    modelOffsetGroup.position.copy(state.modelOffset || new THREE.Vector3());
    modelOffsetGroup.userData.basePosition = modelOffsetGroup.position.clone();
    model.traverse(object => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.side = THREE.DoubleSide;
        }
      }
    });
    modelOffsetGroup.add(model);
    root.add(modelOffsetGroup);
    placeholder.visible = false;
    root.userData.model = model;
    root.userData.modelOffsetGroup = modelOffsetGroup;
    root.userData.visual = modelOffsetGroup;
root.userData.headTopBone = findCharacterBone(model, "HeadTop_End") || findCharacterBone(model, "Head_");
    root.userData.hipsBone = findCharacterBone(model, "Hips_");
    const animation = makeCharacterAnimations(model);
    state.mixers.set(data.id, animation.mixer);
    root.userData.animation = animation;
  }
  root.userData.target = { x:0, y:0, z:0 };
  root.userData.data = data;
  root.userData.animationPhase = Math.random() * Math.PI * 2;
  playerLayer.add(root);
  return root;
}

function upsertPlayer(data, render = true) {
  if (!data?.id) return;
  let record = state.players.get(data.id);
  if (!record) {
    record = { root:makePlayer(data), data };
    state.players.set(data.id, record);
  }
  const previousName = record.data?.username;
  record.data = { ...record.data, ...data };
  record.root.userData.data = record.data;
  record.root.userData.target = { ...(data.position || record.root.userData.target) };
  if (data.grounded !== false && Number.isFinite(Number(data.position?.y))) {
    record.root.userData.groundY = Number(data.position.y);
  }
  if (data.username && data.username !== previousName) {
    record.root.userData.nameLabel?.remove();
    record.root.userData.nameLabel = makeNameLabel(data.username);
  }
  if (data.completed && !record.data._completionShown) {
    record.data._completionShown = true;
    if (data.id === state.playerId) toast("Voc\u00ea completou o Obby!");
  }
  if (render) renderPlayers();
}

function syncPlayers(players, render = true) {
  const live = new Set();
  for (const player of players || []) {
    live.add(player.id);
    upsertPlayer(player, false);
  }
  for (const [id, record] of state.players) {
    if (!live.has(id)) {
      playerLayer.remove(record.root);
      const mixer = state.mixers.get(id);
      if (mixer) mixer.stopAllAction();
      record.root.userData.nameLabel?.remove();
      const bubble = state.chatBubbles.get(id);
      bubble?.element?.remove();
      state.chatBubbles.delete(id);
      state.mixers.delete(id);
      state.players.delete(id);
    }
  }
  if (render) renderPlayers();
}

function authToken() {
  try {
    return localStorage.getItem(tokenKey) || sessionStorage.getItem(tokenKey) || "";
  } catch {
    return "";
  }
}

async function friendApi(path, body) {
  const token = authToken();
  if (!apiBase || !token) throw new Error("Entre na sua conta DARKZ para adicionar amigos.");
  const response = await fetch(apiBase + path, {
    method:body ? "POST" : "GET",
    headers:{
      Authorization:"Bearer " + token,
      ...(body ? { "Content-Type":"application/json" } : {})
    },
    body:body ? JSON.stringify(body) : undefined,
    cache:"no-store"
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || result.message || "N\u00e3o foi poss\u00edvel atualizar os amigos.");
  return result;
}

async function lobbyApi(path, body) {
  const token = authToken();
  const base = String(config.GAME_API_BASE_URL || "");
  if (!token) throw new Error("Entre na sua conta DARK LOGIN para jogar online.");
  if (!base) throw new Error("Servidor do lobby não configurado.");
  const response = await fetch(base + path, {
    method:body ? "POST" : "GET",
    headers:{ Authorization:"Bearer " + token, ...(body ? { "Content-Type":"application/json" } : {}) },
    body:body ? JSON.stringify(body) : undefined,
    cache:"no-store"
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(result.error || "Falha ao acessar o lobby."); error.status = response.status; throw error; }
  return result;
}

function lobbyMessage(message, error = false) {
  status(message, false);
  if (error) toast(message);
}

async function joinLobby(id, alreadyMember = false) {
  try {
    lobbyMessage("ENTRANDO NA PARTIDA...");
    if (!alreadyMember) await lobbyApi("/api/lobbies/" + encodeURIComponent(id) + "/join", {});
    if (state.connection && roomId !== String(id)) {
      try { state.connection.close(); } catch {}
      state.connection = null;
      state.connected = false;
    }
    roomId = String(id);
    if (lobbyHeartbeat) window.clearInterval(lobbyHeartbeat);
    lobbyHeartbeat = window.setInterval(() => {
      void lobbyApi("/api/lobbies/" + encodeURIComponent(roomId) + "/ping", {}).catch(() => {});
    }, 30000);
    history.replaceState(null, "", location.pathname + "?room=" + encodeURIComponent(roomId));
    await connect();
  } catch (error) {
    lobbyMessage(error.message, true);
  }
}

async function createLobby(visibility) {
  try {
    lobbyMessage("CRIANDO SALA...");
    const maxPlayers = 4;
    const result = await lobbyApi("/api/lobbies", { name:"DARKZ OBBY", visibility, maxPlayers });
    await joinLobby(result.roomId, true);
  } catch (error) {
    lobbyMessage(error.message, true);
  }
}

async function openLobby() {
  // One shared room makes the spawn island the public social lobby.
  if (!roomId) roomId = "darkz-social-lobby";
  if (!state.connected) {
    let waitTimer = 0;
    const waitForServer = new Promise(resolve => {
      waitTimer = window.setTimeout(() => {
        status("Servidor demorou para responder. A experiencia continuara em modo de espera.");
        resolve();
      }, 10000);
    });
    try {
      await Promise.race([connect(), waitForServer]);
    } finally {
      window.clearTimeout(waitTimer);
    }
  }
}

async function returnToLobby() {
  try { if (roomId) await lobbyApi("/api/lobbies/" + encodeURIComponent(roomId) + "/leave", {}); } catch {}
  try { state.connection?.close(); } catch {}
  state.connection = null;
  state.connected = false;
  roomId = "";
  if (lobbyHeartbeat) window.clearInterval(lobbyHeartbeat);
  lobbyHeartbeat = 0;
  history.replaceState(null, "", location.pathname);
  $("#obby-menu").hidden = true;
  await openLobby();
}

async function refreshFriendState(showError = false) {
  try {
    const result = await friendApi("/api/friends");
    state.friendProfiles = Array.isArray(result.friends) ? result.friends : [];
    state.friends = new Set(state.friendProfiles.map(friend => String(friend.username).toLowerCase()));
    state.incomingFriends = new Set((result.incoming_requests || []).map(friend => String(friend.username).toLowerCase()));
    state.outgoingFriends = new Set((result.outgoing_requests || []).map(friend => String(friend.username).toLowerCase()));
    renderPlayers();
    return true;
  } catch (error) {
    if (showError) toast(error.message);
    return false;
  }
}

async function sendFriendRequest(username) {
  const name = String(username || "").trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) {
    toast("Digite um nome de usu\u00e1rio v\u00e1lido.");
    return;
  }
  try {
    const result = await friendApi("/api/friends/request", { username:name });
    if (result.status === "accepted") toast("Voc\u00eas j\u00e1 s\u00e3o amigos.");
    else if (result.status === "incoming") toast("Este jogador j\u00e1 enviou uma solicita\u00e7\u00e3o. Aceite-a na lista.");
    else toast("Solicita\u00e7\u00e3o de amizade enviada.");
    await refreshFriendState();
  } catch (error) {
    toast(error.message);
  }
}

async function respondToFriend(username, action) {
  try {
    await friendApi("/api/friends/respond", { username, action });
    toast(action === "accept" ? "Amizade aceita!" : "Solicita\u00e7\u00e3o recusada.");
    await refreshFriendState();
  } catch (error) {
    toast(error.message);
  }
}

function renderPlayers() {
  const list = $("#players-list");
  if (!list) return;
  list.replaceChildren();
  const entries = [...state.players.values()].sort((a, b) => String(a.data.username).localeCompare(String(b.data.username)));
  $("#player-count").textContent = String(entries.length || 1);
  $("#players-total").textContent = String(entries.length || 1);
  for (const entry of entries) {
    const username = String(entry.data.username || "Jogador");
    const key = username.toLowerCase();
    const row = document.createElement("div");
    row.className = "player-row";
    const icon = document.createElement("span");
    icon.className = "player-bacon";
    icon.textContent = "B";
    const copy = document.createElement("div");
    copy.className = "player-row-copy";
    const name = document.createElement("strong");
    name.textContent = username;
    const detail = document.createElement("small");
    detail.textContent = entry.data.completed ? "Obby conclu\u00eddo" : entry.data.checkpoint ? "Checkpoint ativo" : "Explorando";
    copy.append(name, detail);
    row.append(icon, copy);
    if (entry.data.id === state.playerId) {
      const you = document.createElement("span");
      you.className = "you-tag";
      you.textContent = "VOC\u00ca";
      row.append(you);
    } else {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "friend-action";
      if (state.friends.has(key)) {
        action.textContent = "AMIGO";
        action.classList.add("is-friend");
        action.disabled = true;
      } else if (state.incomingFriends.has(key)) {
        action.textContent = "ACEITAR";
        action.classList.add("is-incoming");
        action.addEventListener("click", () => void respondToFriend(username, "accept"));
      } else if (state.outgoingFriends.has(key)) {
        action.textContent = "ENVIADO";
        action.classList.add("is-pending");
        action.disabled = true;
      } else {
        action.textContent = "ADICIONAR";
        action.addEventListener("click", () => {
          action.disabled = true;
          void sendFriendRequest(username).finally(() => {
            action.disabled = false;
            renderPlayers();
          });
        });
      }
      row.append(action);
    }
    list.append(row);
  }
}

function toast(message) {
  const el = $("#stage-toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function status(message, connected = false) {
  $("#connection-message").textContent = message;
  $("#connection-status").classList.toggle("connected", connected);
}

function addChat(username, body, time = Date.now(), system = false) {
  const feed = $("#chat-feed");
  const line = document.createElement("div");
  line.className = system ? "chat-system" : "chat-line";
  if (system) {
    line.textContent = body;
  } else {
    const name = document.createElement("strong");
    name.textContent = username + ":";
    const text = document.createElement("span");
    text.textContent = " " + body;
    const stamp = document.createElement("time");
    stamp.textContent = new Date(time).toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" });
    line.append(name, text, stamp);
  }
  feed.append(line);
  while (feed.children.length > 70) feed.firstElementChild.remove();
  feed.scrollTop = feed.scrollHeight;
}

function handleMessage(message) {
  if (message.type === "welcome") {
    state.playerId = message.playerId;
    syncPlayers(message.players);
    state.connection?.ready();
    status("ONLINE - SALA " + roomId, true);
    toast("Voc\u00ea entrou no Obby!");
  } else if (message.type === "player_joined") {
    upsertPlayer(message.player);
    toast((message.player?.username || "Um jogador") + " entrou na sala.");
  } else if (message.type === "player_left") {
    syncPlayers(message.players);
    toast("Um jogador saiu da sala.");
  } else if (message.type === "state") {
    const previousCheckpoint = state.players.get(state.playerId)?.data?.checkpoint || 0;
    syncPlayers(message.players, false);
    const me = state.players.get(state.playerId)?.data;
    if (me) {
      if ((me.checkpoint || 0) > previousCheckpoint) { toast("CHECKPOINT " + me.checkpoint + " ATIVADO!"); playObbySound("checkpoint"); }
      $("#checkpoint-label").textContent = "CHECKPOINT " + String(me.checkpoint || 0) + " / 2";
      $("#course-progress").style.width = Math.max(0, Math.min(100, me.position.z / 125 * 100)) + "%";
    }
  } else if (message.type === "chat") {
    addChat(message.username, message.body, message.time);
    showChatBubble(message.playerId, message.body);
    if (!state.chatOpen) $("#chat-notice").hidden = false;
  } else if (message.type === "error") {
    const messages = {
      rate_limited:"Voc\u00ea est\u00e1 enviando comandos r\u00e1pido demais.",
      invalid_chat:"Mensagem inv\u00e1lida."
    };
    toast(messages[message.code] || "Erro na sala: " + message.code);
  }
}

async function connect() {
  const token = authToken();
  if (!token) {
    status("Entre na sua conta DARKZBLOX para jogar online.");
    addChat("DARKZ", "Fa\u00e7a login no DARKZBLOX e volte por este link.", Date.now(), true);
    return;
  }
  try {
    state.connection = await window.DARKZ_GAME.connect({
      slug:"darkz-obby",
      roomId,
      onMessage:handleMessage,
      onClose:() => {
        state.connected = false;
        status("Conex\u00e3o encerrada. Atualize a p\u00e1gina para tentar novamente.");
      },
      onError:() => status("Falha de conex\u00e3o com o servidor.")
    });
    state.connected = true;
    state.connection.ready();
    $("#room-label").textContent = "SALA " + roomId.toUpperCase();
    status("Conectado. Aguardando jogadores...", true);
  } catch (error) {
    status(error.message || "N\u00e3o foi poss\u00edvel entrar na sala.");
    addChat("DARKZ", error.message || "Falha ao conectar.", Date.now(), true);
  }
}

function activeGamepad() {
  const pads = navigator.getGamepads?.() || [];
  const pad = state.activeGamepadIndex == null
    ? Array.from(pads).find(item => item && item.connected)
    : pads[state.activeGamepadIndex];
  if (pad?.connected) state.activeGamepadIndex = pad.index;
  return pad?.connected ? pad : null;
}
function movement() {
  let horizontal = (state.keys.has("KeyD") || state.keys.has("ArrowRight") ? 1 : 0)
    - (state.keys.has("KeyA") || state.keys.has("ArrowLeft") ? 1 : 0);
  let forwardInput = (state.keys.has("KeyW") || state.keys.has("ArrowUp") ? 1 : 0)
    - (state.keys.has("KeyS") || state.keys.has("ArrowDown") ? 1 : 0);

  const pad = activeGamepad();
  if (pad) {
    const padX = Number(pad.axes?.[0]) || 0;
    const padY = -(Number(pad.axes?.[1]) || 0);
    if (Math.hypot(padX, padY) > .15) {
      horizontal = padX;
      forwardInput = padY;
    }
    if (pad.buttons?.[0]?.pressed) state.jumpQueued = true;
  }
  if (state.movePointerActive) {
    horizontal = state.axisX;
    forwardInput = state.axisZ;
  }

  const filtered = applyRadialDeadzone(horizontal, forwardInput, .15);
  const forward = camera.getWorldDirection(new THREE.Vector3());
  forward.y = 0;
  if (forward.lengthSq() < 1e-8) {
    forward.set(-Math.sin(cameraRig.yaw), 0, -Math.cos(cameraRig.yaw));
  }
  forward.normalize();

  const right = new THREE.Vector3()
    .crossVectors(forward, THREE.Object3D.DEFAULT_UP)
    .normalize();
  const direction = new THREE.Vector3()
    .addScaledVector(forward, filtered.forward)
    .addScaledVector(right, filtered.horizontal);
  if (direction.lengthSq() > 1) direction.normalize();
  return { axisX:direction.x, axisZ:direction.z };
}
function updateGamepadCamera(dt) {
  const pad = activeGamepad();
  if (!pad) return;
  const filtered = applyRadialDeadzone(pad.axes?.[2] || 0, pad.axes?.[3] || 0, .15);
  const delta = gamepadCameraDelta(filtered.horizontal, filtered.forward, dt);
  cameraRig.yawTarget += delta.yaw;
  cameraRig.pitchTarget = clampCameraPitch(cameraRig.pitchTarget + delta.pitch);
}

function sendInput(now) {
  if (!state.connected || !state.connection || now - state.lastSend < 20) return;
  const input = movement();
  try {
    const sprint = state.keys.has("ShiftLeft") || state.keys.has("ShiftRight");
    state.connection.input(input.axisX, input.axisZ, state.jumpQueued, sprint);
    state.jumpQueued = false;
    state.lastSend = now;
  } catch {}
}

function resize() {
  const rect = $("#obby-canvas").getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function updateCamera(player, dt) {
  const firstPerson = isFirstPersonCamera(cameraRig.distance);
  const focusTarget=new THREE.Vector3(player.root.position.x,player.root.position.y+(firstPerson?1.68:1.22),player.root.position.z);
  if(!cameraRig.focusReady){cameraRig.focus.copy(focusTarget);cameraRig.focusReady=true;}else if(player===state.players.get(state.playerId)?.root){cameraRig.focus.copy(focusTarget);}else cameraRig.focus.lerp(focusTarget,1-Math.exp(-18*Math.min(.05,Math.max(0,dt))));
  const focus=cameraRig.focus,pitch=clampCameraPitch(cameraRig.pitch);
  const horizontal = Math.cos(pitch) * cameraRig.distance;
  const cameraOffset = cameraOffsetScratch.set(
    Math.sin(cameraRig.yaw) * horizontal,
    Math.sin(pitch) * cameraRig.distance,
    Math.cos(cameraRig.yaw) * horizontal
  );
  const offsetDirection = cameraOffset.clone().normalize();
  const localVisual = player.root.userData.visual;
  const localName = player.root.userData.nameLabel;
  if (localVisual) localVisual.visible = !firstPerson;
  if (localName) localName.hidden = firstPerson;
  if (firstPerson) {
    const eye = focus.clone().add(new THREE.Vector3(0, .06, 0));
    camera.position.copy(eye);
    camera.lookAt(eye.clone().add(offsetDirection.negate()));
    return;
  }
  const distance = clampCameraDistance(cameraRig.distance);
  let safeDistance = distance;
  cameraRaycaster.set(focus, offsetDirection);
  cameraRaycaster.near = 0;
  cameraRaycaster.far = distance;
  cameraRaycaster.camera = camera;
  const hits = cameraRaycaster.intersectObjects(cameraBlockers, false);
  if (hits.length) {
    const obstacle = hits.find(hit => hit.distance > .42 && hit.object.userData.cameraCollision === true);
    if (obstacle) safeDistance = Math.max(1.05, obstacle.distance - .35);
  }
  const desired = cameraDesiredScratch.copy(focus).addScaledVector(cameraOffset, safeDistance / Math.max(cameraRig.distance, .5));
  if(player===state.players.get(state.playerId)?.root){camera.position.copy(desired);}else camera.position.lerp(desired, 1 - Math.exp(-16 * dt));
  camera.lookAt(focus);
}

function toggleFirstPerson() {
  cameraRig.firstPerson = !cameraRig.firstPerson;
  cameraRig.targetDistance = cameraRig.firstPerson ? .5 : 8;
  const button = $("#camera-toggle");
  if (button) {
    button.classList.toggle("active", cameraRig.firstPerson);
    button.title = cameraRig.firstPerson ? "Voltar para terceira pessoa (V)" : "Primeira pessoa (V)";
  }
}
function bindCameraControls() {
  const canvas = $("#obby-canvas");
  canvas.style.touchAction = "none";
  canvas.addEventListener("contextmenu", event => event.preventDefault());

  // Roblox-style orbit: hold the right mouse button and move anywhere.
  // Use mouse events at document level instead of pointer capture: some browsers
  // and embedded webviews lose right-button pointer capture during context menus.
  canvas.addEventListener("mousedown", event => {
    if (event.button === 1) { event.preventDefault(); canvas.requestPointerLock?.(); return; }
    if (event.button !== 2) return;
    event.preventDefault();
    cameraRig.dragging = true;
    cameraRig.lastX = event.clientX;
    cameraRig.lastY = event.clientY;
  });

  const stopDrag = event => {
    if (event && event.button !== 2) return;
    cameraRig.dragging = false;
  };
  document.addEventListener("mousemove", event => {
    if (document.pointerLockElement === canvas) {
      cameraRig.yawTarget -= event.movementX * .0032;
      cameraRig.pitchTarget = clampCameraPitch(cameraRig.pitchTarget + event.movementY * .0024);
      return;
    }
    if (!cameraRig.dragging || !(event.buttons & 2)) return;
    const dx = event.clientX - cameraRig.lastX;
    const dy = event.clientY - cameraRig.lastY;
    cameraRig.lastX = event.clientX;
    cameraRig.lastY = event.clientY;
    cameraRig.yawTarget -= dx * .006;
    cameraRig.pitchTarget = clampCameraPitch(cameraRig.pitchTarget + dy * .004);
  });
  document.addEventListener("mouseup", stopDrag);
  window.addEventListener("blur", () => stopDrag());

  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    cameraRig.targetDistance = clampCameraDistance(cameraRig.targetDistance + event.deltaY * .012);
    cameraRig.firstPerson = isFirstPersonCamera(cameraRig.targetDistance);
    $("#camera-toggle")?.classList.toggle("active", cameraRig.firstPerson);
  }, { passive:false });
  $("#camera-toggle")?.addEventListener("click", toggleFirstPerson);
}

function getPlayerHeadWorldPosition(root) {
  root.updateMatrixWorld(true);
  const head = root.userData.headTopBone;
  if (head) return head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .12, 0));
  return root.getWorldPosition(new THREE.Vector3()).add(
    new THREE.Vector3(0, (state.modelFit?.height || 2.18) + .12, 0)
  );
}

function projectPlayerOverlay(element, worldPosition) {
  if (!element || !worldPosition) return;
  const anchor = worldPosition.clone().project(camera);
  const rect = $("#obby-canvas").getBoundingClientRect();
  const visible = anchor.z > -1 && anchor.z < 1 && Math.abs(anchor.x) < 1.2 && Math.abs(anchor.y) < 1.2;
  element.hidden = !visible;
  if (!visible) return;
  element.style.left = ((anchor.x * .5 + .5) * rect.width) + "px";
  element.style.top = ((-anchor.y * .5 + .5) * rect.height) + "px";
}

function updatePlayerOverlays() {
  for (const [id, record] of state.players) {
    const label = record.root.userData.nameLabel;
    const firstPerson = id === state.playerId && isFirstPersonCamera(cameraRig.distance);
    if (label && !firstPerson) {
      const head = getPlayerHeadWorldPosition(record.root);
      projectPlayerOverlay(label, head.clone().add(new THREE.Vector3(0, .28, 0)));
      const bubble = state.chatBubbles.get(id);
      if (bubble) projectPlayerOverlay(bubble.element, head.clone().add(new THREE.Vector3(0, .92, 0)));
    } else {
      if (label) label.hidden = true;
      const bubble = state.chatBubbles.get(id);
      if (bubble) bubble.element.hidden = true;
    }
  }
}
const clock = new THREE.Clock();
function updateOfflinePlayer(dt) {
  if (state.connected || state.playerId !== "local-preview") return;
  const record = state.players.get(state.playerId);
  if (!record) return;
  const input = movement();
  const sprint = state.keys.has("ShiftLeft") || state.keys.has("ShiftRight");
  const player = stepOfflineObbyPlayer(record.data, {
    axisX:input.axisX,
    axisZ:input.axisZ,
    sprint,
    jump:state.jumpQueued
  }, dt, Date.now() / 1000);
  state.jumpQueued = false;
  const target = { ...player.position };
  record.root.userData.target = target;
  record.root.userData.groundY = player.position.y;
  if (player.respawned) { if(player.deathReason==="laser")playObbySound("laser");createDeathEffect(THREE,playerLayer,record.root);record.root.position.set(target.x,target.y,target.z); }
  $("#checkpoint-label").textContent = "CHECKPOINT " + String(player.checkpoint || 0) + " / 5";
  $("#course-progress").style.width = Math.max(0, Math.min(100, player.position.z / 275 * 100)) + "%";
}

function updateSocialPads(localPlayer) {
  const pads = worldVisuals.socialPads || [];
  if (!pads.length) return;
  let occupiedPad = -1;
  for (const pad of pads) {
    let count = 0;
    for (const record of state.players.values()) {
      const pos = record.root.position;
      if (Math.abs(pos.x - pad.position.x) < 1.48 && Math.abs(pos.z - pad.position.z) < 1.38) count++;
    }
    const countChanged = count !== pad.userData.count;
    if (countChanged) pad.userData.count = count;
    const canvas = pad.children[3]?.material?.map?.image;
    if (countChanged && canvas) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0,0,512,160);ctx.fillStyle="#10392c";ctx.fillRect(0,0,512,160);
      ctx.strokeStyle="#9cffc0";ctx.lineWidth=8;ctx.strokeRect(5,5,502,150);
      ctx.fillStyle="#eaffef";ctx.font="bold 58px Arial";ctx.textAlign="center";
      ctx.fillText(count+" / 4",256,70);ctx.font="bold 24px Arial";ctx.fillStyle="#a9efc2";
      ctx.fillText("PISAR PARA ENTRAR",256,118);pad.children[3].material.map.needsUpdate=true;
    }
    if (localPlayer && Math.abs(localPlayer.root.position.x-pad.position.x)<1.48 && Math.abs(localPlayer.root.position.z-pad.position.z)<1.38) occupiedPad=pad.userData.padIndex;
  }
  if (occupiedPad !== activeSocialPad) {
    activeSocialPad = occupiedPad;
    if (occupiedPad >= 0) openSocialModal("pad-modal");
    else if (!$("#pad-modal").hidden) closeSocialModal("pad-modal");
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(.05, clock.getDelta());
  const elapsed = clock.elapsedTime;
  updateGamepadCamera(dt);
  updateOfflinePlayer(dt);
  const me = state.players.get(state.playerId);
  updateObbyWorld(worldVisuals, elapsed, me?.root?.position || null, Date.now() / 1000);
  if(worldVisuals.collectedCoins>lastCollectedCoins){lastCollectedCoins=worldVisuals.collectedCoins;try{localStorage.setItem("darkz.obby.collected",JSON.stringify([...worldVisuals.collectedCoinIds]));}catch{}$("#crystal-count")&&($("#crystal-count").textContent=String(lastCollectedCoins));playObbySound("coin");toast("CRISTAL +1");}
  updateSocialPads(me);
  for (const [id, record] of state.players) {
    const root = record.root;
    const target = root.userData.target;
    const velocityX = Number(record.data.velocityX || 0);
    const velocityZ = Number(record.data.velocityZ || 0);
    const velocityY = Number(record.data.velocityY || 0);
    const replicatedSpeed = Math.hypot(velocityX, velocityZ);
    // The local avatar predicts only a short network horizon; the server remains authoritative.
    const predictionLead = id === state.playerId ? OBBY_LOCAL_PREDICTION_SECONDS : 0;
    const renderTarget = new THREE.Vector3(
      target.x + velocityX * predictionLead,
      target.y + velocityY * predictionLead,
      target.z + velocityZ * predictionLead
    );
    const dx = renderTarget.x - root.position.x;
    const dz = renderTarget.z - root.position.z;
    const moving = replicatedSpeed > .1 || Math.hypot(dx, dz) > .02;
    const localPlayer = id === state.playerId;
    const follow = 1 - Math.exp(-(localPlayer ? 48 : 14) * dt);
    if (localPlayer) root.position.copy(renderTarget);
    else root.position.lerp(renderTarget, follow);
    const visual = root.userData.visual;
    if (visual) {
      const phase = root.userData.animationPhase || 0;
      if (moving) {
        const velocityYaw = characterFacingYaw(velocityX, velocityZ)
          ?? characterFacingYaw(dx, dz, .02);
        if (velocityYaw !== null) {
          // The GLB faces local +Z; match its forward axis to the actual travel direction.
          root.rotation.y = dampAngle(root.rotation.y, velocityYaw, localPlayer ? 18 : 14, dt);
        }
        const basePosition = visual.userData.basePosition || new THREE.Vector3();
        visual.position.y = basePosition.y;
        visual.rotation.z = THREE.MathUtils.damp(visual.rotation.z, 0, 9, dt);
        visual.rotation.x = THREE.MathUtils.damp(visual.rotation.x, 0, 9, dt);
      } else {
        const basePosition = visual.userData.basePosition || new THREE.Vector3();
        visual.position.y = basePosition.y + Math.sin(elapsed * 1.5 + phase) * .008;
        if (localPlayer) {
          root.rotation.y = dampAngle(root.rotation.y, cameraRig.yaw + Math.PI, 12, dt);
        }
        visual.rotation.z = THREE.MathUtils.damp(visual.rotation.z, 0, 7, dt);
        visual.rotation.x = THREE.MathUtils.damp(visual.rotation.x, 0, 7, dt);
      }
    }
    const grounded=record.data.grounded!==false,wasGrounded=root.userData.wasGrounded!==false;
    if(!wasGrounded&&grounded){spawnLandingDust(root.position);playObbySound('land');}
    const deathCount=Number(record.data.deathCount||0);if(deathCount>Number(root.userData.deathCount||0)){if(record.data.deathReason==="laser")playObbySound("laser");createDeathEffect(THREE,playerLayer,root);}root.userData.deathCount=deathCount;
    root.userData.wasGrounded = grounded;
    const animationState = grounded ? (moving ? "walk" : "idle") : (velocityY < -.8 ? "fall" : "jump");
    setCharacterAnimation(record, animationState);
    const animation = root.userData.animation;
    if (animation?.actions.walk) {
      // Keep foot cadence proportional to authoritative speed, including sprint.
      animation.actions.walk.timeScale = THREE.MathUtils.clamp(replicatedSpeed / OBBY_WALK_SPEED, .75, 1.8);
    }
    const mixer = state.mixers.get(id);
    if (mixer) mixer.update(dt);
    root.updateMatrixWorld(true);
    const trail=root.userData.trail;if(trail){trail.visible=id===state.playerId&&equippedTrail!=="none";if(trail.visible){trail.material.color.set(equippedTrail==="violet"?0xb58cff:0x8dffb4);trail.rotation.z+=dt*.75;}}
    const shadow = root.userData.shadow;
    if (shadow) {
      const groundY = Number(root.userData.groundY || 0);
      shadow.position.y = groundY - root.position.y + .025;
      const hips = root.userData.hipsBone;
      if (hips) {
        const hipsPosition = hips.getWorldPosition(new THREE.Vector3());
        root.worldToLocal(hipsPosition);
        shadow.position.x = hipsPosition.x;
        shadow.position.z = hipsPosition.z;
      }
      const jumpHeight = Math.max(0, root.position.y - groundY);
      const shadowScale = THREE.MathUtils.clamp(1 - jumpHeight * .09, .52, 1);
      shadow.scale.setScalar(shadowScale);
      shadow.material.opacity = THREE.MathUtils.clamp(.35 - jumpHeight * .025, .14, .35);
    }
  }
  cameraRig.yaw=cameraRig.yawTarget;cameraRig.pitch=THREE.MathUtils.damp(cameraRig.pitch,cameraRig.pitchTarget,28,dt);cameraRig.distance=THREE.MathUtils.damp(cameraRig.distance,cameraRig.targetDistance,12,dt);
  if (me) updateCamera(me, dt);
  updateLandingDust(dt);
  updateDeathEffects(THREE,playerLayer,state.players,dt);
  if (elapsed - overlayUpdateAt >= 1 / 30) { updatePlayerOverlays(); overlayUpdateAt = elapsed; }
  for (const [id, bubble] of state.chatBubbles) {
    const remaining = bubble.expires - performance.now();
    if (remaining <= 0 || !state.players.has(id)) {
      bubble.element?.remove();
      state.chatBubbles.delete(id);
    } else {
      const progress = Math.max(0, Math.min(1, (performance.now() - bubble.started) / 260));
      bubble.element.style.opacity = remaining < 650 ? String(remaining / 650) : "1";
      bubble.element.style.setProperty("--bubble-enter", String(progress));
    }
  }
  sendInput(performance.now());
  renderer.render(scene, camera);
}

function togglePanel(id, open) {
  const element = $("#" + id);
  const show = open ?? element.hidden;
  element.hidden = !show;
  if (id === "chat-panel") {
    state.chatOpen = show;
    $("#chat-toggle").classList.toggle("active", show);
    $("#chat-notice").hidden = true;
  }
  if (id === "players-panel") {
    state.playersOpen = show;
    $("#players-toggle").classList.toggle("active", show);
    if (show) void refreshFriendState(true);
  }
}

function copyInvite() {
  const link = location.origin + location.pathname + "?room=" + encodeURIComponent(roomId);
  if (navigator.share) {
    navigator.share({ title:"DARKZ OBBY", text:"Bora jogar parkour comigo no DARKZBLOX!", url:link }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(link)
    .then(() => toast("Link da sala copiado!"))
    .catch(() => { prompt("Copie o convite para seu amigo:", link); });
}

function dismissLoadingScreen() {
  const screen = $("#obby-loading");
  if (!screen || screen.dataset.dismissed === "true") return;
  screen.dataset.dismissed = "true";
  screen.classList.add("is-hiding");
  window.setTimeout(() => { screen.hidden = true; }, 280);
}

function openSocialModal(id) {
  document.exitPointerLock?.();
  const modal = $("#" + id);
  if (modal) modal.hidden = false;
}
function closeSocialModal(id) {
  const modal = $("#" + id);
  if (modal) modal.hidden = true;
  $("#obby-canvas")?.focus({preventScroll:true});
}
function bindUI() {
  $("#obby-loading-close")?.addEventListener("click", dismissLoadingScreen);
  document.querySelectorAll("[data-modal-close]").forEach(button => button.addEventListener("click", () => closeSocialModal(button.dataset.modalClose)));
  document.querySelectorAll(".social-modal").forEach(modal => modal.addEventListener("pointerdown", event => { if (event.target === modal) closeSocialModal(modal.id); }));
  document.querySelectorAll("[data-visibility]").forEach(button => button.addEventListener("click", () => { document.querySelectorAll("[data-visibility]").forEach(item => item.classList.toggle("selected", item === button)); }));
  $("#pad-start")?.addEventListener("click", () => { const visibility = document.querySelector("[data-visibility].selected")?.dataset.visibility || "public"; closeSocialModal("pad-modal"); void createLobby(visibility); });
  $("#menu-lobby")?.addEventListener("click", () => void returnToLobby());
  $("#menu-shop")?.addEventListener("click", () => { $("#obby-menu").hidden=true; openSocialModal("shop-modal"); playObbySound("click"); });
  document.querySelectorAll("[data-trail]").forEach(button=>button.addEventListener("click",()=>{const item=button.dataset.trail;equippedTrail=item;try{localStorage.setItem("darkz.obby.trail",item);}catch{}document.querySelectorAll("[data-trail]").forEach(b=>b.classList.toggle("active",b===button));$("#shop-status").textContent=item==="none"?"Visual padrão equipado.":(item==="mint"?"Trilha Neon equipada!":"Aura Cristal equipada!");playObbySound("checkpoint");}));
  $("#chat-toggle")?.addEventListener("click", () => togglePanel("chat-panel"));
  $("#players-toggle").addEventListener("click", () => togglePanel("players-panel"));
  $("#share-room")?.addEventListener("click", copyInvite);
  $("#invite-friend").addEventListener("click", copyInvite);
  $("#menu-toggle").addEventListener("click", () => $("#obby-menu").hidden = false);
  $("#resume-game").addEventListener("click", () => $("#obby-menu").hidden = true);
  $("#menu-invite").addEventListener("click", copyInvite);
  document.querySelectorAll("[data-close-panel]").forEach(button => {
    button.addEventListener("click", () => togglePanel(button.dataset.closePanel, false));
  });
  $("#chat-form").addEventListener("submit", event => {
    event.preventDefault();
    const input = $("#chat-input");
    const body = input.value.trim();
    if (!body) return;
    if (!state.connected) {
      toast("Entre em uma sala online para conversar.");
      return;
    }
    try {
      state.connection.chat(body);
      input.value = "";
    } catch {
      toast("Chat desconectado.");
    }
  });
  $("#friend-search-form").addEventListener("submit", event => {
    event.preventDefault();
    const input = $("#friend-search-input");
    const name = input.value.trim();
    if (!name) return;
    void sendFriendRequest(name).then(() => { input.value = ""; });
  });
  window.addEventListener("keydown", event => {
    if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
    if (event.code === "KeyV" && !event.repeat) { toggleFirstPerson(); return; }
    state.keys.add(event.code);
    if (event.code === "Space" && !event.repeat) { state.jumpQueued = true; playObbySound("jump"); }
    if (event.code === "Escape") {
      $("#obby-menu").hidden = !$("#obby-menu").hidden;
    }
  });
  window.addEventListener("keyup", event => state.keys.delete(event.code));
  window.addEventListener("blur", () => state.keys.clear());

  const pad = $("#move-pad");
  const knob = $("#move-knob");
  const padMove = event => {
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const max = rect.width * .34;
    const length = Math.hypot(dx, dy) || 1;
    if (length > max) {
      dx = dx / length * max;
      dy = dy / length * max;
    }
    knob.style.transform = "translate(" + dx + "px," + dy + "px)";
    state.axisX = dx / max;
    state.axisZ = -dy / max;
  };
  pad.addEventListener("pointerdown", event => {
    event.preventDefault();
    state.pointerId = event.pointerId;
    state.movePointerActive = true;
    try { pad.setPointerCapture(event.pointerId); } catch {}
    padMove(event);
  });
  pad.addEventListener("pointermove", event => {
    if (event.pointerId === state.pointerId) {
      event.preventDefault();
      padMove(event);
    }
  });
  const padEnd = event => {
    if (event.pointerId !== state.pointerId) return;
    state.pointerId = null;
    state.movePointerActive = false;
    state.axisX = 0;
    state.axisZ = 0;
    knob.style.transform = "translate(0,0)";
  };
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);
  pad.addEventListener("lostpointercapture", padEnd);
  $("#jump-button").addEventListener("pointerdown", event => {
    event.preventDefault();
    state.jumpQueued = true;
  });
  window.addEventListener("resize", resize);
}

async function main() {
  const loadingStartedAt = performance.now();
  bindUI();
  bindCameraControls();
  resize();
  void refreshFriendState();
  void loadObbyAssets(THREE,GLTFLoader,world,lowPower);

  // Put a controllable local player in the world immediately. Neither the
  // avatar download nor the multiplayer server is allowed to block play.
  state.playerId = "local-preview";
  const previewData = {
    id:state.playerId,
    username:"Você",
    position:{ x:0, y:0, z:0 },
    velocityX:0,
    velocityY:0,
    velocityZ:0,
    grounded:true,
    checkpoint:0,
    completed:false
  };
  upsertPlayer(previewData, false);
  renderPlayers();
  animate();

  // Dismiss the loading cover quickly; the world and local controls are live.
  window.setTimeout(dismissLoadingScreen, Math.max(0, 650 - (performance.now() - loadingStartedAt)));

  // Load Bacon Hair in the background and upgrade any players already present.
  void loadBacon().then(() => {
    const entries = [...state.players.values()].map(record => record.data);
    for (const [id, record] of state.players) {
      playerLayer.remove(record.root);
      const mixer = state.mixers.get(id);
      if (mixer) mixer.stopAllAction();
      record.root.userData.nameLabel?.remove();
      state.mixers.delete(id);
      state.players.delete(id);
    }
    for (const data of entries) upsertPlayer(data, false);
    renderPlayers();
  }).catch(error => {
    console.error("[DARKZ OBBY] Bacon Hair GLB failed", error);
    toast("Não foi possível carregar o Bacon Hair. Você ainda pode jogar com o avatar temporário.");
  });

  // Online join is deliberately detached from startup. A slow API or socket
  // must never freeze local movement, camera rendering, or the loading screen.
  void (async () => {
    if (roomId) {
      try {
        await lobbyApi("/api/lobbies/" + encodeURIComponent(roomId) + "/join", {});
        if (lobbyHeartbeat) window.clearInterval(lobbyHeartbeat);
        lobbyHeartbeat = window.setInterval(() => {
          void lobbyApi("/api/lobbies/" + encodeURIComponent(roomId) + "/ping", {}).catch(() => {});
        }, 30000);
      } catch (error) {
        // Legacy shared-lobby IDs are not stored as private lobby records.
        if (error.status !== 404 || roomId.startsWith("lb-")) {
          status(error.message || "Não foi possível entrar no lobby.");
          return;
        }
      }
      await connect();
    } else {
      await openLobby();
    }
  })().catch(error => {
    console.error("[DARKZ OBBY] Online connection failed", error);
    status(error.message || "Servidor indisponível. Você pode continuar no modo local.");
  });
}

function makeRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
}

main().catch(error => {
  console.error(error);
  status(error.message || "Erro ao iniciar o Obby.");
  dismissLoadingScreen();
});
