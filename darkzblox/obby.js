import * as THREE from "three";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/utils/SkeletonUtils.js";
import { screenHorizontalToWorld } from "./obby-controls.mjs";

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
  axisX:0, axisZ:0, jumpQueued:false, lastSend:0, chatOpen:false, playersOpen:false,
  model:null, modelAnimations:[], modelFit:null, mixers:new Map(), chatBubbles:new Map(),
  friends:new Set(), incomingFriends:new Set(), outgoingFriends:new Set(),
  toastTimer:0, pointerId:null
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14272c);
scene.fog = new THREE.Fog(0x14272c, 36, 112);
const camera = new THREE.PerspectiveCamera(58, 1, .1, 240);
camera.position.set(0, 9.2, -15);
camera.lookAt(0, 2.1, 2.5);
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

function makeTextSprite(name) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#101719d9";
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 112, 28);
  ctx.fill();
  ctx.strokeStyle = "#a7f36b99";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#f3fff6";
  ctx.font = "bold 42px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(name || "Jogador").slice(0, 20), 256, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map:texture, transparent:true, depthTest:false }));
  sprite.scale.set(3.1, .78, 1);
  sprite.position.y = 3.05;
  sprite.renderOrder = 3;
  return sprite;
}

function makeChatBubble(body) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  const text = String(body || "").replace(/\s+/g, " ").trim().slice(0, 96);
  ctx.font = "bold 30px Arial";
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? line + " " + word : word;
    if (ctx.measureText(next).width > 438 && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  const height = shown.length > 1 ? 108 : 82;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#202629";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(14, 8, 484, height, 26);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(220, height + 4);
  ctx.lineTo(250, height + 24);
  ctx.lineTo(274, height + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#191d1e";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  shown.forEach((value, index) => {
    ctx.fillText(value, 256, shown.length > 1 ? 43 + index * 34 : 48, 438);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map:texture, transparent:true, depthTest:false, depthWrite:false
  }));
  sprite.scale.set(2.05, shown.length > 1 ? .62 : .47, 1);
  sprite.position.set(0, 4.05, 0);
  sprite.renderOrder = 10;
  return sprite;
}

function showChatBubble(playerId, body) {
  const player = state.players.get(playerId);
  if (!player) return;
  const old = state.chatBubbles.get(playerId);
  if (old) {
    player.root.remove(old.sprite);
    old.sprite.material.map?.dispose();
    old.sprite.material.dispose();
  }
  const sprite = makeChatBubble(body);
  player.root.add(sprite);
  state.chatBubbles.set(playerId, {
    sprite, started:performance.now(), expires:performance.now() + 4300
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
    scale,
    position:new THREE.Vector3(-center.x * scale, -bounds.min.y * scale + .02, -center.z * scale)
  };
  if (!state.model.children.length || !state.modelAnimations.length) {
    throw new Error("O Bacon Hair n\u00e3o carregou a malha ou a anima\u00e7\u00e3o.");
  }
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
  const name = makeTextSprite(data.username);
  root.add(name);
  root.userData.nameSprite = name;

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
    const mixer = new THREE.AnimationMixer(model);
    const action = mixer.clipAction(state.modelAnimations[0]);
    action.play();
    state.mixers.set(data.id, mixer);
    const gaitBones = [];
    model.traverse(object => {
      if (!object.isBone) return;
      const boneName = String(object.name || "").toLowerCase();
      if (boneName.includes("leftarm_")) gaitBones.push({ bone:object, offset:0, sign:1, kind:"arm" });
      else if (boneName.includes("rightarm_")) gaitBones.push({ bone:object, offset:0, sign:-1, kind:"arm" });
      else if (boneName.includes("leftleg_")) gaitBones.push({ bone:object, offset:0, sign:-1, kind:"leg" });
      else if (boneName.includes("rightleg_")) gaitBones.push({ bone:object, offset:0, sign:1, kind:"leg" });
    });
    root.userData.gaitBones = gaitBones;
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
  if (data.username && data.username !== previousName) {
    const old = record.root.userData.nameSprite;
    record.root.remove(old);
    old?.material?.map?.dispose();
    old?.material?.dispose();
    record.root.userData.nameSprite = makeTextSprite(data.username);
    record.root.add(record.root.userData.nameSprite);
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
      const name = record.root.userData.nameSprite;
      name?.material?.map?.dispose();
      name?.material?.dispose();
      const bubble = state.chatBubbles.get(id);
      if (bubble) {
        bubble.sprite.material.map?.dispose();
        bubble.sprite.material.dispose();
        state.chatBubbles.delete(id);
      }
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
    if (Math.abs(ax) > .16 || Math.abs(az) > .16) {
      x = ax;
      z = -az;
    }
    if (pad.buttons?.[0]?.pressed || pad.buttons?.[1]?.pressed) state.jumpQueued = true;
    break;
  }
  if (Math.hypot(state.axisX, state.axisZ) > .08) {
    x = state.axisX;
    z = state.axisZ;
  }
  return { axisX:screenHorizontalToWorld(x), axisZ:z };
}

function sendInput(now) {
  if (!state.connected || !state.connection || now - state.lastSend < 50) return;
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

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(.05, clock.getDelta());
  const elapsed = clock.elapsedTime;
  const me = state.players.get(state.playerId);
  for (const [id, record] of state.players) {
    const root = record.root;
    const target = root.userData.target;
    const dx = target.x - root.position.x;
    const dz = target.z - root.position.z;
    const moving = Math.hypot(dx, dz) > .018;
    root.position.lerp(new THREE.Vector3(target.x, target.y, target.z), id === state.playerId ? .36 : .24);
    const visual = root.userData.visual;
    if (visual) {
      const phase = root.userData.animationPhase || 0;
      if (moving) {
        visual.rotation.y = THREE.MathUtils.damp(visual.rotation.y, Math.atan2(dx, dz), 7, dt);
        visual.position.y = Math.sin(elapsed * 13 + phase) * .055;
        visual.rotation.z = THREE.MathUtils.damp(visual.rotation.z, -dx * .035, 7, dt);
        visual.rotation.x = THREE.MathUtils.damp(visual.rotation.x, .025, 6, dt);
      } else {
        visual.position.y = Math.sin(elapsed * 1.8 + phase) * .025;
        visual.rotation.z = THREE.MathUtils.damp(visual.rotation.z, 0, 5, dt);
        visual.rotation.x = THREE.MathUtils.damp(visual.rotation.x, 0, 5, dt);
        visual.rotation.y += Math.sin(elapsed * .7 + phase) * .0004;
      }
    }
    const gaitBones = root.userData.gaitBones || [];
    for (const entry of gaitBones) entry.bone.rotation.x -= entry.offset;
    const mixer = state.mixers.get(id);
    if (mixer) mixer.update(dt);
    const gait = moving ? Math.sin(elapsed * 12 + (root.userData.animationPhase || 0)) * .48 : Math.sin(elapsed * 1.8) * .035;
    const airborne = Math.min(1, Math.abs(target.y - root.position.y) * 1.8);
    for (const entry of gaitBones) {
      const swing = moving ? gait * (entry.kind === "arm" ? .8 : 1) * entry.sign : 0;
      const jumpPose = entry.kind === "arm" ? -.42 * airborne : .12 * airborne;
      entry.offset = swing + jumpPose;
      entry.bone.rotation.x += entry.offset;
    }
  }
  if (me) {
    const position = me.root.position;
    camera.position.lerp(new THREE.Vector3(position.x, position.y + 9.2, position.z - 15), .075);
    camera.lookAt(new THREE.Vector3(position.x, position.y + 2.1, position.z + 2.5));
  }
  for (const [id, bubble] of state.chatBubbles) {
    const remaining = bubble.expires - performance.now();
    if (remaining <= 0 || !state.players.has(id)) {
      const owner = state.players.get(id);
      owner?.root.remove(bubble.sprite);
      bubble.sprite.material.map?.dispose();
      bubble.sprite.material.dispose();
      state.chatBubbles.delete(id);
    } else {
      const progress = Math.max(0, Math.min(1, (performance.now() - bubble.started) / 360));
      bubble.sprite.material.opacity = remaining < 650 ? remaining / 650 : 1;
      bubble.sprite.position.y = 4.05 + progress * .08;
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

function bindUI() {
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
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
    state.keys.add(event.code);
    if (event.code === "Space" && !event.repeat) state.jumpQueued = true;
    if (event.code === "Escape") $("#obby-menu").hidden = !$("#obby-menu").hidden;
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
    state.pointerId = event.pointerId;
    pad.setPointerCapture(event.pointerId);
    padMove(event);
  });
  pad.addEventListener("pointermove", event => {
    if (event.pointerId === state.pointerId) padMove(event);
  });
  const padEnd = event => {
    if (event.pointerId !== state.pointerId) return;
    state.pointerId = null;
    state.axisX = 0;
    state.axisZ = 0;
    knob.style.transform = "translate(0,0)";
  };
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);
  $("#jump-button").addEventListener("pointerdown", event => {
    event.preventDefault();
    state.jumpQueued = true;
  });
  window.addEventListener("resize", resize);
}

async function main() {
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
}

function makeRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
}

main().catch(error => {
  console.error(error);
  status(error.message || "Erro ao iniciar o Obby.");
});