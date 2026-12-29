import * as THREE from "three";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/utils/SkeletonUtils.js";

const $ = selector => document.querySelector(selector);
const config = window.DARKZ_CONFIG || {};
const tokenKey = config.API_TOKEN_STORAGE_KEY || "darkzblox.api.access.v1";
const params = new URLSearchParams(location.search);
const roomId = (params.get("room") || makeRoomId()).slice(0, 64);
if (!params.get("room")) history.replaceState(null, "", `${location.pathname}?room=${encodeURIComponent(roomId)}`);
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
  { id:"finish", x:0, y:5, z:78, w:14, d:12, color:0xa7f36b },
];
const state = { connection:null, connected:false, playerId:"", players:new Map(), keys:new Set(), axisX:0, axisZ:0, jumpQueued:false, lastSend:0, chatOpen:false, playersOpen:false, model:null, modelAnimations:[], mixers:new Map(), toastTimer:0, pointerId:null, padCenter:null };
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14272c);
scene.fog = new THREE.Fog(0x14272c, 36, 112);
const camera = new THREE.PerspectiveCamera(58, 1, .1, 240);
camera.position.set(0,9.2,-15);camera.lookAt(0,2.1,2.5);
const lowPower = window.innerWidth <= 800 || (navigator.deviceMemory && navigator.deviceMemory <= 2);
const renderer = new THREE.WebGLRenderer({ canvas:$("#obby-canvas"), antialias:!lowPower, alpha:false, powerPreference:"high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1 : 1.5));
renderer.shadowMap.enabled = !lowPower;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
scene.add(new THREE.HemisphereLight(0xbfeeff, 0x25322c, 2.0));
const sun = new THREE.DirectionalLight(0xfff0cf, 3.1); sun.position.set(-12, 25, -8); sun.castShadow = !lowPower; sun.shadow.mapSize.set(1024,1024); sun.shadow.camera.left=-36;sun.shadow.camera.right=36;sun.shadow.camera.top=100;sun.shadow.camera.bottom=-30;scene.add(sun);
const fill = new THREE.DirectionalLight(0x5ed9d1, 1.2); fill.position.set(18, 12, 45); scene.add(fill);
const world = new THREE.Group(); scene.add(world);
const playerLayer = new THREE.Group(); scene.add(playerLayer);
const platformMaterial = color => new THREE.MeshStandardMaterial({ color, roughness:.56, metalness:.08 });
function makeCourse(){
  const edgeMat = new THREE.MeshStandardMaterial({ color:0x18302d, roughness:.7 });
  for (const p of COURSE) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w,1,p.d), platformMaterial(p.color));
    mesh.position.set(p.x,p.y-.5,p.z); mesh.castShadow=true; mesh.receiveShadow=true; mesh.userData.platform=p.id; world.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color:p.id==="checkpoint"||p.id==="finish"?0xd4ffad:0xffffff, transparent:true, opacity:.38 }));
    edges.position.copy(mesh.position); world.add(edges);
    const under = new THREE.Mesh(new THREE.BoxGeometry(p.w*.94,.14,p.d*.94),edgeMat);under.position.set(p.x,p.y-.98,p.z);world.add(under);
  }
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:0x3a1822,roughness:.92,metalness:.04}));lava.rotation.x=-Math.PI/2;lava.position.set(0,-12,38);world.add(lava);
  for(let i=0;i<20;i++){
    const x=Math.sin(i*2.2)*25,z=-8+i*5.2;
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1.2+(i%3)*.5,0),new THREE.MeshStandardMaterial({color:i%2?0x28444a:0x21363b,roughness:.8}));
    rock.position.set(x,-8+Math.cos(i)*.7,z);rock.rotation.set(i*.4,i*.7,i*.2);world.add(rock);
  }
  // Checkpoint beacon and finish arch.
  const ringMat=new THREE.MeshStandardMaterial({color:0xa7f36b,emissive:0x4d9e30,emissiveIntensity:1.5,metalness:.25,roughness:.3});
  const ring=new THREE.Mesh(new THREE.TorusGeometry(2.1,.12,10,48),ringMat);ring.position.set(0,5.3,61);world.add(ring);
  const gold=new THREE.MeshStandardMaterial({color:0xffd77b,emissive:0x80551b,emissiveIntensity:1.1,metalness:.3});
  for(const x of [-5.2,5.2]){const pillar=new THREE.Mesh(new THREE.BoxGeometry(.55,5,.55),gold);pillar.position.set(x,7.5,78);world.add(pillar);}
  const lintel=new THREE.Mesh(new THREE.BoxGeometry(10.9,.55,.65),gold);lintel.position.set(0,10,78);world.add(lintel);
  const star=new THREE.Mesh(new THREE.OctahedronGeometry(1.1,0),new THREE.MeshStandardMaterial({color:0xffe8a3,emissive:0xffb22e,emissiveIntensity:2}));star.position.set(0,11.8,78);world.add(star);
}
makeCourse();
function makeNameSprite(name){
  const canvas=document.createElement("canvas");canvas.width=512;canvas.height=128;const ctx=canvas.getContext("2d");
  ctx.fillStyle="#101719d9";ctx.beginPath();ctx.roundRect(8,8,496,112,28);ctx.fill();ctx.strokeStyle="#a7f36b99";ctx.lineWidth=4;ctx.stroke();
  ctx.fillStyle="#f3fff6";ctx.font="bold 42px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(name||"Jogador").slice(0,20),256,64);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));sprite.scale.set(3.4,.85,1);sprite.position.y=3.25;return sprite;
}
async function applyBaconDiffuseTexture(root){
  const response=await fetch("./assets/avatar/roblox-bacon-hair.glb",{cache:"force-cache"});if(!response.ok)throw new Error("GLB HTTP "+response.status);
  const buffer=await response.arrayBuffer(),view=new DataView(buffer);if(view.getUint32(0,true)!==0x46546c67)throw new Error("GLB inv?lido");
  const jsonLength=view.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLength)).replace(/\0+$/,'').trim());
  const image=json.images?.[0],bufferView=image&&json.bufferViews?.[image.bufferView];if(!bufferView)return;
  const binaryHeader=20+jsonLength,binaryStart=binaryHeader+8,bytes=new Uint8Array(buffer,binaryStart+(bufferView.byteOffset||0),bufferView.byteLength);
  const blobUrl=URL.createObjectURL(new Blob([bytes],{type:image.mimeType||"image/png"}));
  try{const texture=await new THREE.TextureLoader().loadAsync(blobUrl);texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;root.traverse(obj=>{if(!obj.isMesh||!obj.material)return;const materials=Array.isArray(obj.material)?obj.material:[obj.material];for(const material of materials){material.map=texture;material.color?.set(0xffffff);material.side=THREE.DoubleSide;material.needsUpdate=true;}});}finally{URL.revokeObjectURL(blobUrl);}
}
async function loadBacon(){
  const gltf=await new GLTFLoader().loadAsync("./assets/avatar/roblox-bacon-hair.glb");
  state.model=gltf.scene;state.modelAnimations=gltf.animations||[];
  state.model.updateMatrixWorld(true);state.model.traverse(obj=>{if(obj.isSkinnedMesh){obj.skeleton?.update();obj.computeBoundingBox?.();obj.computeBoundingSphere?.();}});state.model.updateMatrixWorld(true);
  try{await applyBaconDiffuseTexture(state.model);}catch(error){console.warn("[DARKZ OBBY] Embedded Bacon Hair texture could not be restored",error);}
  const bounds=new THREE.Box3().setFromObject(state.model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const height=Math.max(size.y,size.x,size.z,.01);state.model.userData.baconScale=2.15/height;
  state.model.userData.baconOffset={x:-center.x*state.model.userData.baconScale,y:(-bounds.min.y+1.02)*state.model.userData.baconScale,z:-center.z*state.model.userData.baconScale};
  return true;
}
function makePlayer(data){
  const root=new THREE.Group();const placeholder=new THREE.Group();
  const torso=new THREE.Mesh(new THREE.BoxGeometry(.9,1.1,.48),new THREE.MeshStandardMaterial({color:0x4d7c6b}));torso.position.y=1.25;placeholder.add(torso);
  const head=new THREE.Mesh(new THREE.BoxGeometry(.8,.8,.8),new THREE.MeshStandardMaterial({color:0xf0c79b}));head.position.y=2.2;placeholder.add(head);
  const hair=new THREE.Mesh(new THREE.BoxGeometry(.95,.25,.95),new THREE.MeshStandardMaterial({color:0xb9824c}));hair.position.y=2.7;placeholder.add(hair);
  root.add(placeholder);root.userData.placeholder=placeholder;
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(.85,24),new THREE.MeshBasicMaterial({color:0x071012,transparent:true,opacity:.35}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.02;root.add(shadow);
  const name=makeNameSprite(data.username);root.add(name);root.userData.nameSprite=name;
  playerLayer.add(root);
  if(state.model){
    const model=cloneSkinned(state.model);model.scale.setScalar(state.model.userData.baconScale);model.position.set(state.model.userData.baconOffset.x,state.model.userData.baconOffset.y,state.model.userData.baconOffset.z);model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    root.add(model);placeholder.visible=false;root.userData.model=model;
    if(state.modelAnimations.length){const mixer=new THREE.AnimationMixer(model);mixer.clipAction(state.modelAnimations[0]).play();state.mixers.set(data.id,mixer);}
  }
  root.userData.target={x:0,y:0,z:0};root.userData.data=data;
  return root;
}
function upsertPlayer(data, render=true){
  if(!data?.id)return;let record=state.players.get(data.id);
  if(!record){record={root:makePlayer(data),data};state.players.set(data.id,record);}
  const previousName=record.data?.username;record.data={...record.data,...data};record.root.userData.data=record.data;record.root.userData.target={...(data.position||record.root.userData.target)};
  if(data.username&&data.username!==previousName){const old=record.root.userData.nameSprite;record.root.remove(old);record.root.userData.nameSprite=makeNameSprite(data.username);record.root.add(record.root.userData.nameSprite);}
  if(data.completed&&!record.data._completionShown){record.data._completionShown=true;if(data.id===state.playerId)toast("VOCÊ COMPLETOU O OBBY!");}
  if(render)renderPlayers();
}
function syncPlayers(players, render=true){const live=new Set();for(const p of players||[]){live.add(p.id);upsertPlayer(p,false);}for(const [id,record] of state.players){if(!live.has(id)){playerLayer.remove(record.root);const mixer=state.mixers.get(id);if(mixer)mixer.stopAllAction();const tag=record.root.userData.nameSprite;tag?.material?.map?.dispose();tag?.material?.dispose();state.mixers.delete(id);state.players.delete(id);}}if(render)renderPlayers();}
function renderPlayers(){
  const list=$("#players-list");if(!list)return;list.replaceChildren();const entries=[...state.players.values()].sort((a,b)=>String(a.data.username).localeCompare(String(b.data.username)));
  $("#player-count").textContent=String(entries.length||1);$("#players-total").textContent=String(entries.length||1);
  for(const entry of entries){const row=document.createElement("div");row.className="player-row";const icon=document.createElement("span");icon.className="player-bacon";icon.textContent="B";const copy=document.createElement("div");const name=document.createElement("strong");name.textContent=entry.data.username||"Jogador";const detail=document.createElement("small");detail.textContent=entry.data.completed?"Obby concluído":entry.data.checkpoint?"Checkpoint ativo":"Explorando";copy.append(name,detail);row.append(icon,copy);if(entry.data.id===state.playerId){const you=document.createElement("span");you.className="you-tag";you.textContent="VOCÊ";row.append(you);}list.append(row);}
}
function toast(message){const el=$("#stage-toast");el.textContent=message;el.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove("show"),2200);}
function status(message,connected=false){$("#connection-message").textContent=message;$("#connection-status").classList.toggle("connected",connected);}
function addChat(username,body,time=Date.now(),system=false){const feed=$("#chat-feed");const line=document.createElement("div");line.className=system?"chat-system":"chat-line";if(system){line.textContent=body;}else{const name=document.createElement("strong");name.textContent=username+":";const text=document.createElement("span");text.textContent=" "+body;const stamp=document.createElement("time");stamp.textContent=new Date(time).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});line.append(name,text,stamp);}feed.append(line);while(feed.children.length>70)feed.firstElementChild.remove();feed.scrollTop=feed.scrollHeight;}
function handleMessage(message){
  if(message.type==="welcome"){state.playerId=message.playerId;syncPlayers(message.players);state.connection?.ready();status("ONLINE · SALA "+roomId,true);toast("VOCÊ ENTROU NO OBBY");}
  else if(message.type==="player_joined"){upsertPlayer(message.player);toast((message.player?.username||"Um jogador")+" entrou na sala");}
  else if(message.type==="player_left"){syncPlayers(message.players);toast("Um jogador saiu da sala");}
  else if(message.type==="state"){syncPlayers(message.players,false);const me=state.players.get(state.playerId)?.data;if(me){$("#checkpoint-label").textContent="CHECKPOINT "+(me.checkpoint?"1":"0")+" / 1";$("#course-progress").style.width=Math.max(0,Math.min(100,me.position.z/78*100))+"%";}}
  else if(message.type==="chat"){addChat(message.username,message.body,message.time);if(!state.chatOpen)$("#chat-notice").hidden=false;}
  else if(message.type==="error"){const messages={rate_limited:"Você está enviando comandos rápido demais.",invalid_chat:"Mensagem inválida."};toast(messages[message.code]||"Erro na sala: "+message.code);}
}
async function connect(){
  let token="";try{token=localStorage.getItem(tokenKey)||sessionStorage.getItem(tokenKey)||"";}catch{}
  if(!token){status("Entre na sua conta DARKZBLOX para jogar online.");addChat("DARKZ","Faça login no DARKZBLOX e volte por este link.",Date.now(),true);return;}
  try{
    state.connection=await window.DARKZ_GAME.connect({slug:"darkz-obby",roomId,onMessage:handleMessage,onClose:()=>{state.connected=false;status("Conexão encerrada. Atualize a página para tentar novamente.");},onError:()=>status("Falha de conexão com o servidor.")});
    state.connected=true;state.connection.ready();$("#room-label").textContent="SALA "+roomId.toUpperCase();status("Conectado. Aguardando jogadores...",true);
  }catch(error){status(error.message||"Não foi possível entrar na sala.");addChat("DARKZ",error.message||"Falha ao conectar.",Date.now(),true);}
}
function movement(){
  let x=(state.keys.has("KeyD")||state.keys.has("ArrowRight")?1:0)-(state.keys.has("KeyA")||state.keys.has("ArrowLeft")?1:0);
  let z=(state.keys.has("KeyW")||state.keys.has("ArrowUp")?1:0)-(state.keys.has("KeyS")||state.keys.has("ArrowDown")?1:0);
  const pads=navigator.getGamepads?.()||[];for(const pad of pads){if(!pad)continue;const ax=pad.axes?.[0]||0,az=pad.axes?.[1]||0;if(Math.abs(ax)>.16||Math.abs(az)>.16){x=ax;z=-az;}if(pad.buttons?.[0]?.pressed||pad.buttons?.[1]?.pressed)state.jumpQueued=true;break;}
  if(Math.hypot(state.axisX,state.axisZ)>.08){x=state.axisX;z=state.axisZ;}
  return {axisX:x,axisZ:z};
}
function sendInput(now){if(!state.connected||!state.connection||now-state.lastSend<50)return;const m=movement();try{state.connection.input(m.axisX,m.axisZ,state.jumpQueued);state.jumpQueued=false;state.lastSend=now;}catch{}}
function resize(){const rect=$("#obby-canvas").getBoundingClientRect();const w=Math.max(1,rect.width),h=Math.max(1,rect.height);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
const clock=new THREE.Clock();
function animate(){requestAnimationFrame(animate);const dt=Math.min(.05,clock.getDelta());const me=state.players.get(state.playerId);if(me){const target=me.root.userData.target;me.root.position.lerp(new THREE.Vector3(target.x,target.y,target.z),.28);const camTarget=new THREE.Vector3(me.root.position.x,me.root.position.y+2.1,me.root.position.z+2.5);const desired=new THREE.Vector3(me.root.position.x,me.root.position.y+9.2,me.root.position.z-15);camera.position.lerp(desired,.075);camera.lookAt(camTarget);}
  for(const [id,record] of state.players){const root=record.root;const target=root.userData.target;root.position.lerp(new THREE.Vector3(target.x,target.y,target.z),id === state.playerId ? .32 : .22);const mixer=state.mixers.get(id);if(mixer)mixer.update(dt);const model=root.userData.model;if(model){model.rotation.y=0;}}
  sendInput(performance.now());renderer.render(scene,camera);
}
function togglePanel(id,open){const el=$("#"+id);const show=open??el.hidden;el.hidden=!show;if(id==="chat-panel"){state.chatOpen=show;$("#chat-toggle").classList.toggle("active",show);$("#chat-notice").hidden=true;}if(id==="players-panel"){state.playersOpen=show;$("#players-toggle").classList.toggle("active",show);}}
function copyInvite(){const link=location.origin+location.pathname+"?room="+encodeURIComponent(roomId);if(navigator.share){navigator.share({title:"DARKZ OBBY",text:"Bora jogar parkour comigo no DARKZBLOX!",url:link}).catch(()=>{});return;}navigator.clipboard?.writeText(link).then(()=>toast("LINK DA SALA COPIADO!")).catch(()=>{prompt("Copie o convite para seu amigo:",link);});}
function bindUI(){
  $("#chat-toggle").addEventListener("click",()=>togglePanel("chat-panel"));$("#players-toggle").addEventListener("click",()=>togglePanel("players-panel"));$("#share-room").addEventListener("click",copyInvite);$("#invite-friend").addEventListener("click",copyInvite);
  $("#menu-toggle").addEventListener("click",()=>$("#obby-menu").hidden=false);$("#resume-game").addEventListener("click",()=>$("#obby-menu").hidden=true);$("#menu-invite").addEventListener("click",copyInvite);
  document.querySelectorAll("[data-close-panel]").forEach(b=>b.addEventListener("click",()=>togglePanel(b.dataset.closePanel,false)));
  $("#chat-form").addEventListener("submit",event=>{event.preventDefault();const input=$("#chat-input"),body=input.value.trim();if(!body)return;if(!state.connected){toast("Entre em uma sala online para conversar.");return;}try{state.connection.chat(body);input.value="";}catch{toast("Chat desconectado.");}});
  window.addEventListener("keydown",event=>{if(["INPUT","TEXTAREA"].includes(document.activeElement?.tagName))return;if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(event.code))event.preventDefault();state.keys.add(event.code);if(event.code==="Space"&&!event.repeat)state.jumpQueued=true;if(event.code==="Escape")$("#obby-menu").hidden=!$("#obby-menu").hidden;});
  window.addEventListener("keyup",event=>state.keys.delete(event.code));window.addEventListener("blur",()=>state.keys.clear());
  const pad=$("#move-pad"),knob=$("#move-knob");
  const padMove=event=>{const r=pad.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=event.clientX-cx,dy=event.clientY-cy;const max=r.width*.34,len=Math.hypot(dx,dy)||1;if(len>max){dx=dx/len*max;dy=dy/len*max;}knob.style.transform=`translate(${dx}px,${dy}px)`;state.axisX=dx/max;state.axisZ=-dy/max;};
  pad.addEventListener("pointerdown",event=>{state.pointerId=event.pointerId;pad.setPointerCapture(event.pointerId);padMove(event);});pad.addEventListener("pointermove",event=>{if(event.pointerId===state.pointerId)padMove(event);});
  const padEnd=event=>{if(event.pointerId!==state.pointerId)return;state.pointerId=null;state.axisX=0;state.axisZ=0;knob.style.transform="translate(0,0)";};pad.addEventListener("pointerup",padEnd);pad.addEventListener("pointercancel",padEnd);
  const jump=$("#jump-button");jump.addEventListener("pointerdown",event=>{event.preventDefault();state.jumpQueued=true;});
  window.addEventListener("resize",resize);
}
async function main(){
  bindUI();resize();makeNameSprite("DARKZ");
  try{await loadBacon();}catch(error){console.error("[DARKZ OBBY] Bacon GLB failed",error);toast("Não foi possível carregar o Bacon Hair 3D.");}
  await connect();animate();
}
function makeRoomId(){const bytes=crypto.getRandomValues(new Uint8Array(5));return [...bytes].map(v=>v.toString(16).padStart(2,"0")).join("");}
main().catch(error=>{console.error(error);status(error.message||"Erro ao iniciar o Obby.");});
