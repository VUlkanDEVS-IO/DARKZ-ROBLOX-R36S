import * as THREE from "three";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/utils/SkeletonUtils.js";
import { cameraRelativeMovement, clampCameraDistance, clampCameraPitch, gamepadCameraDelta, isFirstPersonCamera } from "./obby-camera.mjs";
import { applyRadialDeadzone } from "./obby-controls.mjs";

const $ = selector => document.querySelector(selector);
const config = window.DARKZ_CONFIG || {};
const tokenKey = config.API_TOKEN_STORAGE_KEY || "darkzblox.api.access.v1";
const apiBase = String(config.API_BASE_URL || "").replace(/\/+$/, "");
const params = new URLSearchParams(location.search);
const roomId = (params.get("room") || makeRoomId()).slice(0, 64);
if (!params.get("room")) history.replaceState(null, "", location.pathname + "?room=" + encodeURIComponent(roomId));

const COURSE = [
  { id:"start", x:0, y:0, z:0, w:14, d:12, color:0x6fbe83 },
  { id:"step-1", x:0, y:.5, z:13, w:5, d:5, color:0x70d8c2 },
  { id:"step-2", x:5, y:1, z:21, w:4.5, d:4.5, color:0x7fc9e6 },
  { id:"step-3", x:10, y:1.5, z:29, w:4.5, d:4.5, color:0x83a9ed },
  { id:"beam", x:10, y:2, z:37, w:6, d:4, color:0x9b9af0 },
  { id:"step-4", x:6, y:2.7, z:45, w:4.5, d:4.5, color:0xb58de9 },
  { id:"step-5", x:1.5, y:3.4, z:53, w:4.5, d:4.5, color:0xd28cce },
  { id:"checkpoint", x:0, y:4, z:61, w:9, d:7, color:0xa7f36b },
  { id:"finish-step", x:3, y:4.5, z:69, w:4.5, d:4.5, color:0xe8c46e },
  { id:"finish", x:0, y:5, z:78, w:14, d:12, color:0xa7f36b }
];

const state = {
  connection:null, connected:false, playerId:"", players:new Map(), keys:new Set(),
  axisX:0, axisZ:0, movePointerActive:false, jumpQueued:false, lastSend:0, chatOpen:false, playersOpen:false,
  model:null, modelAnimations:[], modelFit:null, mixers:new Map(), chatBubbles:new Map(),
  friends:new Set(), incomingFriends:new Set(), outgoingFriends:new Set(),
  toastTimer:0, pointerId:null
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14272c);
scene.fog = new THREE.Fog(0x14272c, 36, 112);
const camera = new THREE.PerspectiveCamera(68, 1, .08, 260);
const cameraRig = { yaw:0, pitch:.2, distance:9.5, targetDistance:9.5, firstPerson:false, altLock:false, dragging:false, pointerId:null, lastX:0, lastY:0 };
const lowPower = window.innerWidth <= 800 || (navigator.deviceMemory && navigator.deviceMemory <= 2);
const renderer = new THREE.WebGLRenderer({
  canvas:$("#obby-canvas"), antialias:!lowPower, alpha:false, powerPreference:"high-performance"
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1 : 1.5));
renderer.shadowMap.enabled = !lowPower;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
scene.add(new THREE.HemisphereLight(0xbfeeff, 0x25322c, 2));
const sun = new THREE.DirectionalLight(0xfff0cf, 3.1);
sun.position.set(-12, 25, -8);
sun.castShadow = !lowPower;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -36;
sun.shadow.camera.right = 36;
sun.shadow.camera.top = 100;
sun.shadow.camera.bottom = -30;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x5ed9d1, 1.2);
fill.position.set(18, 12, 45);
scene.add(fill);

const world = new THREE.Group();
scene.add(world);
const playerLayer = new THREE.Group();
scene.add(playerLayer);
const platformMaterial = color => new THREE.MeshStandardMaterial({ color, roughness:.56, metalness:.08 });

function makeCourse() {
  const edgeMat = new THREE.MeshStandardMaterial({ color:0x18302d, roughness:.7 });
  for (const p of COURSE) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, 1, p.d), platformMaterial(p.color));
    mesh.position.set(p.x, p.y - .5, p.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.platform = p.id;
    world.add(mesh);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry),
      new THREE.LineBasicMaterial({
        color:p.id === "checkpoint" || p.id === "finish" ? 0xd4ffad : 0xffffff,
        transparent:true, opacity:.38
      })
    );
    edges.position.copy(mesh.position);
    world.add(edges);
    const under = new THREE.Mesh(new THREE.BoxGeometry(p.w * .94, .14, p.d * .94), edgeMat);
    under.position.set(p.x, p.y - .98, p.z);
    world.add(under);
  }
  const lava = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ color:0x3a1822, roughness:.92, metalness:.04 })
  );
  lava.rotation.x = -Math.PI / 2;
  lava.position.set(0, -12, 38);
  world.add(lava);
  for (let i = 0; i < 20; i++) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.2 + (i % 3) * .5, 0),
      new THREE.MeshStandardMaterial({ color:i % 2 ? 0x28444a : 0x21363b, roughness:.8 })
    );
    rock.position.set(Math.sin(i * 2.2) * 25, -8 + Math.cos(i) * .7, -8 + i * 5.2);
    rock.rotation.set(i * .4, i * .7, i * .2);
    world.add(rock);
  }
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, .12, 10, 48),
    new THREE.MeshStandardMaterial({ color:0xa7f36b, emissive:0x4d9e30, emissiveIntensity:1.5 })
  );
  ring.position.set(0, 5.3, 61);
  world.add(ring);
  const gold = new THREE.MeshStandardMaterial({ color:0xffd77b, emissive:0x80551b, emissiveIntensity:1.1 });
  for (const x of [-5.2, 5.2]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(.55, 5, .55), gold);
    pillar.position.set(x, 7.5, 78);
    world.add(pillar);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.9, .55, .65), gold);
  lintel.position.set(0, 10, 78);
  world.add(lintel);
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.1),
    new THREE.MeshStandardMaterial({ color:0xffe8a3, emissive:0xffb22e, emissiveIntensity:2 })
  );
  star.position.set(0, 11.8, 78);
  world.add(star);
}
makeCourse();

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
  state.model.updateMatrixWorld(true);
  state.model.traverse(object => {
    if (object.isSkinnedMesh) {
      object.skeleton?.update();
      object.computeBoundingBox?.();
      object.computeBoundingSphere?.();
    }
  });
  state.model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(state.model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 2.18 / Math.max(size.y, .01);
  state.modelFit = {
    scale, height:size.y * scale,
    position:new THREE.Vector3(-center.x * scale, -bounds.min.y * scale + .02, -center.z * scale)
  };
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
  const idle = mixer.clipAction(idleClip);
  const walk = mixer.clipAction(state.modelAnimations[0]);
  const jump = mixer.clipAction(jumpClip);
  idle.setLoop(THREE.LoopRepeat, Infinity);
  walk.setLoop(THREE.LoopRepeat, Infinity);
  jump.setLoop(THREE.LoopOnce, 1);
  jump.clampWhenFinished = true;
  idle.play();
  return { mixer, actions:{ idle, walk, jump }, current:"idle" };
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
  const root = new THREE.Group();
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
  root.userData.shadow = shadow;
  root.userData.groundY = Number(data.position?.y || 0);
  const nameLabel = makeNameLabel(data.username);
  root.userData.nameLabel = nameLabel;

  if (state.model && state.modelFit) {
    const visual = new THREE.Group();
    const model = cloneSkinned(state.model);
    model.scale.setScalar(state.modelFit.scale);
    model.position.copy(state.modelFit.position);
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
    visual.add(model);
    root.add(visual);
placeholder.visible = false;
    root.userData.model = model;
    root.userData.visual = visual;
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

async function refreshFriendState(showError = false) {
  try {
    const result = await friendApi("/api/friends");
    state.friends = new Set((result.friends || []).map(friend => String(friend.username).toLowerCase()));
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
    syncPlayers(message.players, false);
    const me = state.players.get(state.playerId)?.data;
    if (me) {
      $("#checkpoint-label").textContent = "CHECKPOINT " + (me.checkpoint ? "1" : "0") + " / 1";
      $("#course-progress").style.width = Math.max(0, Math.min(100, me.position.z / 78 * 100)) + "%";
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

function movement() {
  let x = (state.keys.has("KeyD") || state.keys.has("ArrowRight") ? 1 : 0)
        - (state.keys.has("KeyA") || state.keys.has("ArrowLeft") ? 1 : 0);
  let z = (state.keys.has("KeyW") || state.keys.has("ArrowUp") ? 1 : 0)
        - (state.keys.has("KeyS") || state.keys.has("ArrowDown") ? 1 : 0);
  const pads = navigator.getGamepads?.() || [];
  for (const pad of pads) {
    if (!pad) continue;
    const ax = pad.axes?.[0] || 0;
    const az = pad.axes?.[1] || 0;
    if (Math.abs(ax) > .12 || Math.abs(az) > .12) {
      x = ax;
      z = -az;
    }
    if (pad.buttons?.[0]?.pressed || pad.buttons?.[1]?.pressed) state.jumpQueued = true;
    break;
  }
  if (state.movePointerActive) {
    x = state.axisX;
    z = state.axisZ;
  }
  const filtered = applyRadialDeadzone(x, z, .1);
  return cameraRelativeMovement(filtered.horizontal, filtered.forward, cameraRig.yaw);
}

function sendInput(now) {
  if (!state.connected || !state.connection || now - state.lastSend < 40) return;
  const input = movement();
  try {
    state.connection.input(input.axisX, input.axisZ, state.jumpQueued);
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
  const focus = new THREE.Vector3(
    player.root.position.x,
    player.root.position.y + (firstPerson ? 1.68 : 1.78),
    player.root.position.z
  );
  const cosPitch = Math.cos(cameraRig.pitch);
  const offset = new THREE.Vector3(
    Math.sin(cameraRig.yaw) * cosPitch,
    Math.sin(cameraRig.pitch),
    -Math.cos(cameraRig.yaw) * cosPitch
  ).normalize();
  const forward = offset.clone().negate();
  const localVisual = player.root.userData.visual;
  const localName = player.root.userData.nameLabel;
  if (localVisual) localVisual.visible = !firstPerson;
  if (localName) localName.hidden = firstPerson;
  if (firstPerson) {
    const eye = focus.clone().add(new THREE.Vector3(0, .06, 0));
    camera.position.lerp(eye, 1 - Math.exp(-dt * 22));
    camera.lookAt(eye.clone().add(forward));
    return;
  }
  const distance = clampCameraDistance(cameraRig.distance);
  let safeDistance = distance;
  const ray = new THREE.Raycaster(focus, offset, 0, distance);
  const hits = ray.intersectObjects(world.children, true);
  if (hits.length) {
    const obstacle = hits.find(hit => hit.distance > .42);
    if (obstacle) safeDistance = Math.max(1.05, obstacle.distance - .35);
  }
  const desired = focus.clone().addScaledVector(offset, safeDistance);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 12));
  camera.lookAt(focus);
}
function toggleFirstPerson() {
  cameraRig.firstPerson = !cameraRig.firstPerson;
  cameraRig.targetDistance = cameraRig.firstPerson ? .25 : 9.5;
  const button = $("#camera-toggle");
  if (button) {
    button.classList.toggle("active", cameraRig.firstPerson);
    button.title = cameraRig.firstPerson ? "Voltar para terceira pessoa (V)" : "Primeira pessoa (V)";
  }
}
function rotateCamera(dx, dy) {
  cameraRig.yaw -= dx * .0042;
  cameraRig.pitch = clampCameraPitch(cameraRig.pitch + dy * .0034);
}
function bindCameraControls() {
  const canvas = $("#obby-canvas");
  canvas.style.touchAction = "none";
  canvas.addEventListener("contextmenu", event => event.preventDefault());
  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" && event.button !== 2) return;
    if (event.pointerType === "touch" || event.button === 2) {
      cameraRig.dragging = true;
      cameraRig.pointerId = event.pointerId;
      cameraRig.lastX = event.clientX;
      cameraRig.lastY = event.clientY;
      try { canvas.setPointerCapture(event.pointerId); } catch {}
      event.preventDefault();
    }
  });
  canvas.addEventListener("pointermove", event => {
    if (!cameraRig.dragging || event.pointerId !== cameraRig.pointerId) return;
    const dx = event.clientX - cameraRig.lastX;
    const dy = event.clientY - cameraRig.lastY;
    cameraRig.lastX = event.clientX;
    cameraRig.lastY = event.clientY;
    rotateCamera(dx, dy);
  });
  const stopDrag = event => {
    if (event.pointerId !== cameraRig.pointerId) return;
    cameraRig.dragging = false;
    cameraRig.pointerId = null;
  };
  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    cameraRig.targetDistance = clampCameraDistance(cameraRig.targetDistance + event.deltaY * .012);
    cameraRig.firstPerson = isFirstPersonCamera(cameraRig.targetDistance);
    $("#camera-toggle")?.classList.toggle("active", cameraRig.firstPerson);
  }, { passive:false });
  document.addEventListener("mousemove", event => {
    if (document.pointerLockElement === canvas) rotateCamera(event.movementX, event.movementY);
  });
  document.addEventListener("pointerlockchange", () => {
    cameraRig.altLock = document.pointerLockElement === canvas;
    canvas.classList.toggle("alt-locked", cameraRig.altLock);
    toast(cameraRig.altLock ? "ALT LOCK ATIVADO - MOUSE BLOQUEADO" : "ALT LOCK DESATIVADO");
  });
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
function updateGamepadCamera(dt) {
  const pads = navigator.getGamepads?.() || [];
  const pad = Array.from(pads).find(item => item?.connected);
  if (!pad) return;
  const delta = gamepadCameraDelta(pad.axes?.[2] || 0, pad.axes?.[3] || 0, dt);
  cameraRig.yaw += delta.yaw;
  cameraRig.pitch = clampCameraPitch(cameraRig.pitch + delta.pitch);
}
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(.05, clock.getDelta());
  const elapsed = clock.elapsedTime;
  const me = state.players.get(state.playerId);
  updateGamepadCamera(dt);
  for (const [id, record] of state.players) {
    const root = record.root;
    const target = root.userData.target;
    const dx = target.x - root.position.x;
    const dz = target.z - root.position.z;
    const replicatedSpeed = Math.hypot(Number(record.data.velocityX || 0), Number(record.data.velocityZ || 0));
    const moving = replicatedSpeed > .22 || Math.hypot(dx, dz) > .035;
    const follow = 1 - Math.exp(-(id === state.playerId ? 18 : 14) * dt);
    root.position.lerp(new THREE.Vector3(target.x, target.y, target.z), follow);
    const visual = root.userData.visual;
    if (visual) {
      const phase = root.userData.animationPhase || 0;
      if (moving) {
        visual.rotation.y = THREE.MathUtils.damp(visual.rotation.y, Math.atan2(dx, dz), 9, dt);
        visual.position.y = 0;
        visual.rotation.z = THREE.MathUtils.damp(visual.rotation.z, 0, 9, dt);
        visual.rotation.x = THREE.MathUtils.damp(visual.rotation.x, 0, 9, dt);
      } else {
        visual.position.y = Math.sin(elapsed * 1.5 + phase) * .008;
        visual.rotation.z = THREE.MathUtils.damp(visual.rotation.z, 0, 7, dt);
        visual.rotation.x = THREE.MathUtils.damp(visual.rotation.x, 0, 7, dt);
      }
    }
    const grounded = record.data.grounded !== false;
    setCharacterAnimation(record, !grounded ? "jump" : moving ? "walk" : "idle");
    const mixer = state.mixers.get(id);
    if (mixer) mixer.update(dt);
    root.updateMatrixWorld(true);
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
  cameraRig.distance += (cameraRig.targetDistance - cameraRig.distance) * (1 - Math.exp(-dt * 10));
  if (me) updateCamera(me, dt);
  updatePlayerOverlays();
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

function bindUI() {
  $("#obby-loading-close")?.addEventListener("click", dismissLoadingScreen);
  $("#chat-toggle").addEventListener("click", () => togglePanel("chat-panel"));
  $("#players-toggle").addEventListener("click", () => togglePanel("players-panel"));
  $("#share-room").addEventListener("click", copyInvite);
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
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "AltLeft", "AltRight"].includes(event.code)) event.preventDefault();
    if ((event.code === "AltLeft" || event.code === "AltRight") && !event.repeat) {
      if (document.pointerLockElement === $("#obby-canvas")) document.exitPointerLock();
      else {
        try {
          const result = $("#obby-canvas").requestPointerLock?.();
          result?.catch?.(() => toast("Seu navegador n\u00e3o liberou o Alt Lock."));
        } catch { toast("Seu navegador n\u00e3o liberou o Alt Lock."); }
      }
      return;
    }
    if (event.code === "KeyV" && !event.repeat) { toggleFirstPerson(); return; }
    state.keys.add(event.code);
    if (event.code === "Space" && !event.repeat) state.jumpQueued = true;
    if (event.code === "Escape") {
      if (document.pointerLockElement) { document.exitPointerLock(); return; }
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
  resize();
  void refreshFriendState();
  try {
    await loadBacon();
  } catch (error) {
    console.error("[DARKZ OBBY] Bacon Hair GLB failed", error);
    toast("N\u00e3o foi poss\u00edvel carregar o modelo Bacon Hair 3D.");
  }
  await connect();
  animate();
  window.setTimeout(dismissLoadingScreen, Math.max(0, 650 - (performance.now() - loadingStartedAt)));
}

function makeRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
}

main().catch(error => {
  console.error(error);
  status(error.message || "Erro ao iniciar o Obby.");
});