(function () {
"use strict";
const cfg=window.DARKZ_CONFIG||{};
const API=String(cfg.API_BASE_URL||"").replace(/\/$/,"");
const ONLINE=/^https:\/\//i.test(API);
const PROFILE_KEY=cfg.DEMO_PROFILE_STORAGE_KEY||"darkzblox.demo.profile.v1";
const SESSION_KEY=cfg.DEMO_SESSION_STORAGE_KEY||"darkzblox.demo.session.v1";
const TOKEN_KEY=cfg.API_TOKEN_STORAGE_KEY||"darkzblox.api.access.v1";
const USER_GAMES_KEY="darkzblox.user.games.v1";
const FAV_KEY="darkzblox.favorites.v1";
const RECENT_KEY="darkzblox.recent.games.v1";
const PREFS_KEY="darkzblox.preferences.v1";
const DARKBUX_KEY="darkzblox.darkbux.v1";
const MAX_AVATAR=Number(cfg.MAX_LOCAL_AVATAR_BYTES||716800);
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const state={experienceReactions:{},profile:null,mode:"login",avatarFile:null,avatarPreview:"",avatarPreset:"",avatarColor:"#d8d1ff",selectedGame:null,filter:"all",studioStep:0,studioIdea:null,catalogItems:null,remoteFavorites:null,remoteProjects:null,friends:[],achievementEvents:{},avatarChanged:false,bannerPreview:"",bannerChanged:false,toastTimer:0};
const GAMES=[
{id:"darkdoors",slug:"darkdoors",title:"DOORS",creator:"LSPLASH",status:"Experiência Roblox",category:"Sobrevivência / Terror",filters:["Terror"],description:"Um jogo de terror sobre portas. Entre sem guia e aprenda com cada tentativa. Atenção: há sons altos e luzes piscando. Fones de ouvido são recomendados.",tags:["Terror","Sobrevivência","Escape"],cover:"doors-hotel-official.png",universeId:2440500124,placeId:6516141723,robloxUrl:"https://www.roblox.com/games/6516141723/DOORS"},
{id:"zsaken",slug:"zsaken",title:"Forsaken",creator:"Forsaken Dev Team",status:"Experiência Roblox",category:"Sobrevivência / 1 vs All",filters:["Terror"],description:"Bem-vindo à sua prisão eterna. Sobreviventes protegem a equipe, cumprem objetivos e tentam resistir até o tempo acabar. Assassinos precisam eliminar todos. O jogo está em beta e contém luzes piscando e áudio alto.",tags:["Terror","Sobrevivência","Assimétrico"],cover:"forsaken.png",universeId:6331902150,placeId:18687417158,robloxUrl:"https://www.roblox.com/games/18687417158/Forsaken"},
{id:"darkz-fruits",slug:"darkblox-fruits",title:"Blox Fruits",creator:"Gamer Robot Inc",status:"Experiência Roblox",category:"RPG / Aventura",filters:["Aventura"],description:"Torne-se um mestre espadachim ou um poderoso usuário de Blox Fruits. Treine, enfrente inimigos e chefes, navegue pelo oceano e descubra segredos escondidos.",tags:["RPG","Aventura","Ação"],cover:"blox-fruits.png",universeId:994732206,placeId:2753915549,robloxUrl:"https://www.roblox.com/games/2753915549/Blox-Fruits"},
{id:"darkbrookhaven",slug:"darkbrookhaven",title:"Brookhaven 🏡RP",creator:"Brookhaven by Voldex",status:"Experiência Roblox",category:"Roleplay / Vida",filters:["Roleplay"],description:"Construa sua vida em uma cidade, tenha casas, dirija carros, faça roleplay com amigos e explore um mundo aberto. Escolha sua casa, descubra lugares e crie sua própria história.",tags:["Roleplay","Cidade","Social"],cover:"brookhaven.png",universeId:1686885941,placeId:4924922222,robloxUrl:"https://www.roblox.com/games/4924922222/Brookhaven-RP"},
{id:"shadow-murder",slug:"shadow-murder",title:"Murder Mystery 2",creator:"Nikilis",status:"Experiência Roblox",category:"Mistério / Sobrevivência",filters:["Mistério"],description:"Você consegue resolver o mistério e sobreviver a cada rodada? Inocentes correm e se escondem, o Xerife tenta descobrir quem é o Assassino e o Assassino tenta eliminar todos.",tags:["Mistério","Rodadas","Sobrevivência"],cover:"murder-mystery-2.png",universeId:66654135,placeId:142823291,robloxUrl:"https://www.roblox.com/games/142823291/Murder-Mystery-2"},
{id:"dark-tower",slug:"dark-tower",title:"Tower of Hell",creator:"YXceptional Studios",status:"Experiência Roblox",category:"Obby / Parkour",filters:["Obby"],description:"Corra até o topo de um obby gerado aleatoriamente e sem checkpoints. Cada torre é um desafio: suba com cuidado, desvie dos obstáculos e chegue primeiro ao final.",tags:["Obby","Parkour","Desafio"],cover:"tower-of-hell.png",universeId:703124385,placeId:1962086868,robloxUrl:"https://www.roblox.com/games/1962086868/Tower-of-Hell"}
];
function parse(v){try{return v?JSON.parse(v):null;}catch(_){return null;}}
function demoProfile(){return parse(localStorage.getItem(PROFILE_KEY));}
function saveDemo(p){localStorage.setItem(PROFILE_KEY,JSON.stringify(p));localStorage.setItem(SESSION_KEY,"1");}
function authToken(){const current=localStorage.getItem(TOKEN_KEY);if(current)return current;const legacy=sessionStorage.getItem(TOKEN_KEY);if(legacy){localStorage.setItem(TOKEN_KEY,legacy);sessionStorage.removeItem(TOKEN_KEY);return legacy;}return null;}
function setAuthToken(token){localStorage.setItem(TOKEN_KEY,token);sessionStorage.removeItem(TOKEN_KEY);}
function clearAuthToken(){localStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_KEY);}
function calculateAge(value){if(!value)return "";const d=new Date(value+"T00:00:00");if(Number.isNaN(d.getTime()))return "";const now=new Date();let age=now.getFullYear()-d.getFullYear();if(now.getMonth()<d.getMonth()||(now.getMonth()===d.getMonth()&&now.getDate()<d.getDate()))age--;return age>=0?String(age):"";}
function userGames(){return parse(localStorage.getItem(USER_GAMES_KEY))||[];}
function saveUserGames(a){localStorage.setItem(USER_GAMES_KEY,JSON.stringify(a));}
function favorites(){return Array.isArray(state.remoteFavorites)?state.remoteFavorites:(parse(localStorage.getItem(FAV_KEY))||[]);}
function saveFavorites(a){localStorage.setItem(FAV_KEY,JSON.stringify(a));}
function recentGames(){return parse(localStorage.getItem(RECENT_KEY))||[];}
function saveRecentGame(id){const ids=[id,...recentGames().filter(x=>x!==id)].slice(0,8);localStorage.setItem(RECENT_KEY,JSON.stringify(ids));renderContinue();}
function renderContinue(){const section=$("#home-continue-section"),grid=$("#home-continue-grid");if(!section||!grid)return;const items=recentGames().map(id=>allGames().find(g=>g.id===id)).filter(Boolean);section.hidden=!items.length;grid.innerHTML=items.map(cardMarkup).join("");bindGameCards();}
function renderHomeFriends(){const rail=$("#home-friends-rail");if(!rail)return;rail.replaceChildren();if(!state.profile||!ONLINE||!state.friends.length){const empty=document.createElement("div");empty.className="friends-empty";const icon=document.createElement("span");icon.className="friends-empty-icon";icon.textContent="+";const message=document.createElement("span");message.textContent=!state.profile?"Entre para encontrar seus amigos":!ONLINE?"Amigos aparecem quando a conta online estiver conectada.":"Voc\u00ea ainda n\u00e3o tem amigos. Encontre jogadores para come\u00e7ar!";empty.append(icon,message);if(state.profile&&ONLINE){const cta=document.createElement("button");cta.type="button";cta.className="button button-outline";cta.textContent="Encontrar amigos";cta.addEventListener("click",()=>setView("friends"));empty.append(cta);}rail.append(empty);return;}state.friends.forEach(friend=>{const button=document.createElement("button");button.type="button";button.className="friend-bubble";button.title=friend.display_name||friend.username;const pic=document.createElement("span");pic.className="friend-avatar";avatar(pic,{username:friend.username,displayName:friend.display_name,avatarUrl:friend.avatar||""},"friend-avatar-inner");const seen=Number(friend.last_seen_at||0);const online=seen>0&&(Date.now()/1000-seen)<300;const dot=document.createElement("i");dot.className="friend-presence"+(online?" is-online":"");dot.setAttribute("aria-label",online?"Ativo recentemente":"Offline");pic.append(dot);const name=document.createElement("span");name.className="friend-name";name.textContent=friend.display_name||friend.username;button.append(pic,name);button.addEventListener("click",()=>setView("friends"));rail.append(button);});}
async function loadHomeFriends(){if(!state.profile||!ONLINE){state.friends=[];renderHomeFriends();return;}try{const result=await api("/api/friends");state.friends=result.friends||[];renderHomeFriends();}catch(_){state.friends=[];renderHomeFriends();}}
function friendFeedback(message,error=false){
 const el=$("#friends-feedback");if(!el)return;
 el.textContent=message||"";el.classList.toggle("is-error",!!error);
}
function makeFriendAction(label,action,username,className=""){
 const button=document.createElement("button");button.type="button";button.className="friend-row-action "+className;button.textContent=label;
 button.addEventListener("click",()=>void runFriendAction(action,username,button));
 return button;
}
function renderFriendRows(targetId,items,kind){
 const target=$("#"+targetId);if(!target)return;target.replaceChildren();
 const empty=document.createElement("p");empty.className="friends-list-empty";
 const defaults={friends:"Voc\u00ea ainda n\u00e3o adicionou amigos.",incoming:"Nenhuma solicita\u00e7\u00e3o recebida.",outgoing:"Nenhuma solicita\u00e7\u00e3o enviada."};
 if(!items.length){empty.textContent=defaults[kind];target.append(empty);return;}
 for(const item of items){
  const row=document.createElement("article");row.className="friend-list-row";
  const pic=document.createElement("span");pic.className="friend-list-avatar";
  avatar(pic,normalizeUser(item),"friend-list-avatar-inner");
  const copy=document.createElement("div");copy.className="friend-list-copy";
  const title=document.createElement("strong");title.textContent=item.display_name||item.username||"Jogador";
  const handle=document.createElement("small");handle.textContent="@"+String(item.username||"");
  const detail=document.createElement("small");detail.className="friend-list-detail";
  if(kind==="friends"){
   const seen=Number(item.last_seen_at||0),online=seen>0&&(Date.now()/1000-seen)<300;
   detail.textContent=online?"Ativo recentemente":"Offline";
   detail.classList.toggle("is-online",online);
  }else detail.textContent=kind==="incoming"?"Quer adicionar voc\u00ea":"Aguardando resposta";
  copy.append(title,handle,detail);row.append(pic,copy);
  const actions=document.createElement("div");actions.className="friend-row-actions";
  if(kind==="friends")actions.append(makeFriendAction("REMOVER","remove",item.username,"is-muted"));
  if(kind==="incoming"){
   actions.append(makeFriendAction("ACEITAR","accept",item.username,"is-primary"));
   actions.append(makeFriendAction("RECUSAR","decline",item.username,"is-muted"));
  }
  if(kind==="outgoing")actions.append(makeFriendAction("CANCELAR","cancel",item.username,"is-muted"));
  row.append(actions);target.append(row);
 }
}
function renderFriendsPage(data){
 const friends=data.friends||[],incoming=data.incoming_requests||[],outgoing=data.outgoing_requests||[];
 state.friends=friends;
 const count=$("#friends-count"),incomingCount=$("#friends-incoming-count"),outgoingCount=$("#friends-outgoing-count");
 if(count)count.textContent=String(friends.length);
 if(incomingCount)incomingCount.textContent=String(incoming.length);
 if(outgoingCount)outgoingCount.textContent=String(outgoing.length);
 renderFriendRows("friends-list",friends,"friends");
 renderFriendRows("friends-incoming",incoming,"incoming");
 renderFriendRows("friends-outgoing",outgoing,"outgoing");
 renderHomeFriends();
}
async function loadFriendsPage(){
 const login=$("#friends-login"),form=$("#friends-search-form");
 if(!state.profile||!authToken()){
  if(login)login.hidden=false;if(form)form.hidden=true;
  renderFriendRows("friends-list",[],"friends");renderFriendRows("friends-incoming",[],"incoming");renderFriendRows("friends-outgoing",[],"outgoing");
  friendFeedback("Entre na sua conta DARKZ para sincronizar as amizades.");
  return;
 }
 if(login)login.hidden=true;if(form)form.hidden=false;
 friendFeedback("Carregando sua lista de amigos...");
 try{
  const data=await api("/api/friends");renderFriendsPage(data);friendFeedback("Lista de amigos sincronizada.");
 }catch(error){friendFeedback(error.message||"N\u00e3o foi poss\u00edvel carregar seus amigos.",true);}
}
async function addFriendByUsername(username){
 const name=String(username||"").trim();
 if(!/^[A-Za-z0-9_]{3,20}$/.test(name)){friendFeedback("Digite um nome de usu\u00e1rio entre 3 e 20 caracteres, sem espa\u00e7os.",true);return;}
 const button=$("#friends-add-button");if(button)button.disabled=true;
 try{
  const result=await api("/api/friends/request",{method:"POST",body:JSON.stringify({username:name})});
  const messages={accepted:"Voc\u00eas j\u00e1 s\u00e3o amigos.",pending:"Solicita\u00e7\u00e3o enviada.",incoming:"Essa pessoa j\u00e1 enviou uma solicita\u00e7\u00e3o. Aceite em Solicita\u00e7\u00f5es recebidas."};
  friendFeedback(messages[result.status]||"Solicita\u00e7\u00e3o de amizade enviada.");
  const input=$("#friends-username");if(input&&result.status!=="incoming")input.value="";
  await loadFriendsPage();friendFeedback(messages[result.status]||"Solicita\u00e7\u00e3o de amizade enviada.");
 }catch(error){friendFeedback(error.message||"N\u00e3o foi poss\u00edvel enviar a solicita\u00e7\u00e3o.",true);}
 finally{if(button)button.disabled=false;}
}
async function runFriendAction(action,username,button){
 if(button)button.disabled=true;
 try{
  if(action==="accept"||action==="decline"){
   await api("/api/friends/respond",{method:"POST",body:JSON.stringify({username,action})});
  }else if(action==="cancel"){
   await api("/api/friends/cancel",{method:"POST",body:JSON.stringify({username})});
  }else if(action==="remove"){
   if(!window.confirm("Remover @"+username+" da sua lista de amigos?"))return;
   await api("/api/friends/remove",{method:"POST",body:JSON.stringify({username})});
  }
  friendFeedback(action==="accept"?"Amizade aceita!":action==="decline"?"Solicita\u00e7\u00e3o recusada.":action==="cancel"?"Solicita\u00e7\u00e3o cancelada.":"Amigo removido.");
  await loadFriendsPage();friendFeedback(action==="accept"?"Amizade aceita!":action==="decline"?"Solicita\u00e7\u00e3o recusada.":action==="cancel"?"Solicita\u00e7\u00e3o cancelada.":"Amigo removido.");
 }catch(error){friendFeedback(error.message||"N\u00e3o foi poss\u00edvel atualizar a amizade.",true);}
 finally{if(button)button.disabled=false;}
}
function escapeHTML(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function initials(p){return ((p&&(p.displayName||p.username))||"DZ").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"DZ";}
const MC_COLORS={0:"#000000",1:"#0000aa",2:"#00aa00",3:"#00aaaa",4:"#aa0000",5:"#aa00aa",6:"#ffaa00",7:"#aaaaaa",8:"#555555",9:"#5555ff",a:"#55ff55",b:"#55ffff",c:"#ff5555",d:"#ff55ff",e:"#ffff55",f:"#ffffff"};
function renderFormattedName(el,value){
 if(!el)return;const raw=String(value||"");el.replaceChildren();el.classList.add("mc-name");let color="",flags=new Set(),buffer="";
 const flush=()=>{if(!buffer)return;const span=document.createElement("span");span.textContent=buffer;if(color)span.style.color=color;if(flags.size)span.className=[...flags].map(x=>"mc-"+x).join(" ");el.append(span);buffer="";};
 const styles={l:"bold",o:"italic",n:"underline",m:"strike",k:"obfuscated"};
 for(let i=0;i<raw.length;i++){if(raw[i]===String.fromCharCode(167)&&i+1<raw.length){const code=raw[++i].toLowerCase();if(Object.prototype.hasOwnProperty.call(MC_COLORS,code)){flush();color=MC_COLORS[code];flags.clear();}else if(code==="r"){flush();color="";flags.clear();}else if(styles[code]){flush();flags.add(styles[code]);}else buffer+=String.fromCharCode(167)+code;}else buffer+=raw[i];}flush();
}
function profileProgress(p){
 const xp=Math.max(0,Number(p?.xp||0)),level=Math.max(1,Number(p?.level||1)),inside=xp%250,percent=inside/250*100;
 const levelEl=$("#profile-level"),xpEl=$("#profile-xp"),bar=$("#profile-xp-fill"),next=$("#profile-xp-next"),points=$("#profile-darkbux");
 if(levelEl)levelEl.textContent=String(level);if(xpEl)xpEl.textContent=inside+" / 250 XP";if(bar)bar.style.width=percent+"%";if(next)next.textContent=(250-inside)+" XP para o pr?ximo n?vel";if(points)points.textContent=String(Number(p?.darkPoints||0));
}
function avatar(el,p,cls){
 if(!el)return;
 el.className="avatar "+(cls||"")+(p?.avatarPreset?" preset-"+p.avatarPreset:"");
 el.style.backgroundColor=p?.avatarColor||"#d8d1ff";el.replaceChildren();
 // Uma foto enviada sempre vence qualquer preset antigo ou dessincronizado.
 if(p?.avatarUrl){const img=document.createElement("img");img.src=p.avatarUrl;img.alt="Foto de perfil";img.loading="eager";img.decoding="async";img.onerror=()=>{el.replaceChildren();const span=document.createElement("span");span.textContent=initials(p);el.append(span);};el.append(img);return;}
 if(p?.avatarPreset==="bacon"){el.classList.add("avatar-bacon");el.innerHTML="<span class=\"bacon-figure\"><i class=\"bacon-hair\"></i><i class=\"bacon-head\"><b></b></i><i class=\"bacon-body\"></i><i class=\"bacon-arm left\"></i><i class=\"bacon-arm right\"></i><i class=\"bacon-leg left\"></i><i class=\"bacon-leg right\"></i></span>";return;}
 if(p?.avatarPreset){const span=document.createElement("span");span.textContent=({shadow:"S",ember:"E",frost:"F",void:"D"})[p.avatarPreset]||initials(p);el.append(span);return;}
 const span=document.createElement("span");span.textContent=initials(p);el.append(span);
}
function notify(msg,error){const el=$("#toast");if(!el)return;el.textContent=msg;el.className="toast show"+(error?" toast-error":"");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove("show"),3600);}
function showDialog(el){if(!el||el.open)return;if(el.showModal)el.showModal();else el.setAttribute("open","");}
function closeDialog(id){const el=document.getElementById(id);if(el?.close)el.close();else el?.removeAttribute("open");if(id==="auth-dialog"){const gate=$("#login-worlds");if(gate)gate.hidden=true;el?.classList.remove("login-required");}}
function api(path,options={}){if(!ONLINE)return Promise.reject(new Error("A API DARKZ não está configurada."));const headers=new Headers(options.headers||{});if(!(options.body instanceof FormData))headers.set("Content-Type","application/json");const token=authToken();if(token)headers.set("Authorization","Bearer "+token);return fetch(API+path,{...options,headers}).then(async r=>{const data=r.status===204?{}:await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.message||data.error||"Erro da API ("+r.status+")");return data;});}
async function passwordHash(password,saltHex){if(!window.crypto?.subtle)throw new Error("Este navegador não oferece hash seguro para a senha local. Use um navegador atualizado em HTTPS.");const toHex=a=>Array.from(a).map(x=>x.toString(16).padStart(2,"0")).join("");const fromHex=s=>new Uint8Array((s.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));const salt=saltHex?fromHex(saltHex):crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:120000,hash:"SHA-256"},key,256);return toHex(salt)+"$"+toHex(new Uint8Array(bits));}

function mapCatalogItem(x){
 const reference=GAMES.find(g=>g.slug===x.slug||g.id===x.slug);
 return reference?{...x,...reference,id:x.slug,slug:x.slug,status:"Experiência Roblox",playable:false}:{...x,id:x.slug,slug:x.slug,art:"art-custom",mark:x.title,sub:"DARKZ ORIGINAL"};
}
function normalizeUser(u){
 const p=u||{};
 return {...p,displayName:p.display_name||p.displayName||p.username||"",username:p.username||"",bio:p.bio||"",
 avatarUrl:p.avatar||p.avatarUrl||"",avatarPreset:p.avatar_preset||p.avatarPreset||"",avatarColor:p.avatar_color||p.avatarColor||"#393B3D",profileBanner:p.profile_banner||p.profileBanner||"",profileNote:p.profile_note||p.profileNote||"",darkPoints:Number(p.dark_points??p.darkPoints??0),xp:Number(p.xp||0),level:Number(p.level||1),demo:false};
}
async function loadCatalogFromServer(){
 if(!ONLINE)return;
 try{const result=await api("/api/catalog");state.catalogItems=(result.items||[]).map(mapCatalogItem);renderCatalog();}
 catch(err){state.catalogItems=null;renderCatalog();notify("API do catálogo indisponível; usando cópia local.",true);}
}
async function loadServerCollections(){
 if(!ONLINE||!state.profile)return;
 try{
  const [fav,projects]=await Promise.all([api("/api/profile/favorites"),api("/api/studio/projects")]);
  state.remoteFavorites=(fav.items||[]).map(x=>x.slug);state.remoteProjects=projects.items||[];
  renderProfileCollections();renderCatalog();
 }catch(err){notify("Falha ao sincronizar perfil: "+err.message,true);}
}

function allGames(){const own=Array.isArray(state.catalogItems)?state.catalogItems.filter(g=>!GAMES.some(r=>r.slug===g.slug||r.id===g.slug)):[];return GAMES.concat(own,userGames());}
function artMarkup(g,detail=false){if(g.cover)return '<div class="game-art game-art-image'+(detail?' detail':'')+'" aria-hidden="true"><img src="./assets/games/'+escapeHTML(g.cover)+'" alt="" loading="lazy"></div>';const art=g.art||"art-custom";return '<div class="game-art '+escapeHTML(art)+'" aria-hidden="true"></div>';}
function cardMarkup(g){return '<button type="button" class="game-card" data-game-id="'+escapeHTML(g.id)+'">'+artMarkup(g)+'<span class="game-card-title">'+escapeHTML(g.title)+'</span><span class="game-card-creator">'+escapeHTML(g.creator||"Criador DARKZ")+' · '+escapeHTML(g.category)+'</span></button>';}
function bindGameCards(){$$("[data-game-id]").forEach(b=>b.addEventListener("click",()=>openGame(b.dataset.gameId)));}
function renderCatalog(){
 const q=($("#catalog-search")?.value||"").trim().toLowerCase();
 const items=allGames().filter(g=>(!String(g.id).startsWith("user-")||g.listed)
  &&(state.filter==="all"||(g.filters||[]).includes(state.filter))
  &&(!q||(g.title+" "+g.creator+" "+g.category+" "+g.description).toLowerCase().includes(q)));
 $("#catalog-grid").innerHTML=items.length?items.map(cardMarkup).join(""):'<p class="muted">Nenhum conceito corresponde à pesquisa ou categoria.</p>';
 $("#home-catalog-grid").innerHTML=allGames().filter(g=>!String(g.id).startsWith("user-")||g.listed).slice(0,6).map(cardMarkup).join("");
 bindGameCards();
}
function profileProjectCard(p){
 const g={title:p.title,creator:"Projeto pessoal",category:p.category,status:p.status,art:"art-custom",mark:p.title,sub:"PROJETO R36S"};
 return '<button type="button" class="game-card" data-studio-project-id="'+escapeHTML(p.id)+'">'+artMarkup(g)+'<span class="game-card-title">'+escapeHTML(p.title)+'</span><span class="game-card-creator">'+escapeHTML(p.category)+'</span><span class="status-pill">'+escapeHTML(p.status)+'</span></button>';
}
function openSavedProject(id){window.location.href="./studio.html?project="+encodeURIComponent(id);}

function renderProfileCollections(){
 const mine=ONLINE?(state.remoteProjects||[]):userGames();
 const fav=allGames().filter(g=>favorites().includes(g.slug||g.id));
 $("#profile-games-grid").innerHTML=mine.map(profileProjectCard).join("");
 $("#profile-games-empty").hidden=mine.length>0;
 $("#profile-favorites-grid").innerHTML=fav.map(cardMarkup).join("");
 $("#profile-favorites-empty").hidden=fav.length>0;
 bindGameCards();
 $$("[data-studio-project-id]").forEach(b=>b.addEventListener("click",()=>openSavedProject(b.dataset.studioProjectId)));
}

function renderExperienceReactions(g){const box=$("#game-detail-stats");if(!box)return;const r=state.experienceReactions[g.slug]||{likes:0,dislikes:0,myReaction:null};const likes=Number(r.likes||0),dislikes=Number(r.dislikes||0);box.innerHTML='<div class="game-stat"><b>0</b><span>Jogando agora</span></div><div class="game-stat"><b>0</b><span>Visitas</span></div><div class="game-stat"><b>'+likes.toLocaleString('pt-BR')+'</b><span>Likes</span></div><div class="game-stat"><b>'+dislikes.toLocaleString('pt-BR')+'</b><span>Dislikes</span></div><div class="game-stat"><b>0</b><span>Favoritos</span></div><div class="game-stat"><b>0</b><span>Classificação</span></div><div class="experience-reaction-actions"><button type="button" class="reaction-button'+(r.myReaction==='like'?' is-selected':'')+'" data-reaction="like" aria-pressed="'+(r.myReaction==='like')+'">👍 Gostei <strong>'+likes.toLocaleString('pt-BR')+'</strong></button><button type="button" class="reaction-button'+(r.myReaction==='dislike'?' is-selected':'')+'" data-reaction="dislike" aria-pressed="'+(r.myReaction==='dislike')+'">👎 Não gostei <strong>'+dislikes.toLocaleString('pt-BR')+'</strong></button></div><p class="game-rating-note">Estatísticas de jogadores e visitas ainda não estão conectadas. Sua avaliação fica salva na sua conta DARKZ.</p>'}
async function loadExperienceReactions(g){if(!g?.slug)return;try{const data=await api('/api/experiences/'+encodeURIComponent(g.slug)+'/reactions');state.experienceReactions[g.slug]={likes:Number(data.likes||0),dislikes:Number(data.dislikes||0),myReaction:data.myReaction||null};}catch(_){state.experienceReactions[g.slug]={likes:0,dislikes:0,myReaction:null};}if(state.selectedGame?.slug===g.slug)renderExperienceReactions(g);}
async function saveExperienceReaction(kind){const g=state.selectedGame;if(!g?.slug)return;if(!state.profile||!authToken()){openAuth('login');notify('Entre na sua conta para salvar sua avaliação.',true);return;}const button=$('[data-reaction="'+kind+'"]');if(button)button.disabled=true;try{const result=await api('/api/experiences/'+encodeURIComponent(g.slug)+'/reactions',{method:'POST',body:JSON.stringify({reaction:kind})});state.experienceReactions[g.slug]={likes:Number(result.likes||0),dislikes:Number(result.dislikes||0),myReaction:result.myReaction||null};renderExperienceReactions(g);notify(result.myReaction?'Avaliação salva no servidor.':'Sua avaliação foi removida.');}catch(err){notify(err.message||'Não foi possível salvar sua avaliação.',true);}finally{const current=$('[data-reaction="'+kind+'"]');if(current)current.disabled=false;}}
function openGame(id){const g=allGames().find(x=>x.id===id);if(!g)return;state.selectedGame=g;saveRecentGame(id);$("#game-detail-art").innerHTML=artMarkup(g,true);$("#game-detail-title").textContent=g.title;$("#game-detail-creator").textContent=(g.creator||"Criado no Studio")+" · "+g.category;$("#game-detail-description").textContent=g.description;$("#game-detail-status").textContent=g.status;$("#game-detail-tags").innerHTML=(g.tags||g.filters||[]).map(t=>"<span>"+escapeHTML(t)+"</span>").join("");const play=$("#game-open-roblox");if(play){play.href=g.robloxUrl||'https://www.roblox.com';play.hidden=!g.robloxUrl;}$("#game-favorite").textContent=favorites().includes(id)?"♥ Favoritado":"♡ Favoritar";renderExperienceReactions(g);showDialog($("#game-dialog"));void loadExperienceReactions(g);}
function renderProfile(){
 const signed=!!state.profile;$("#profile-guest").hidden=signed;$("#profile-content").hidden=!signed;if(!signed)return;
 const p=state.profile;const cover=$("#profile-cover");if(cover){cover.style.backgroundImage=p.profileBanner?"linear-gradient(180deg,#05070822,#05070866),url("+JSON.stringify(p.profileBanner)+")":"";cover.classList.toggle("has-custom-banner",!!p.profileBanner);}renderFormattedName($("#profile-display-name"),p.displayName||p.username);profileProgress(p);const visibleAvatar=(!p.avatarPreset||p.avatarPreset==="shadow")&&!p.avatarUrl?{...p,avatarPreset:"bacon"}:p;avatar($("#profile-avatar"),visibleAvatar,"avatar-profile");$("#profile-username").textContent="@"+p.username;$("#profile-bio").textContent=p.bio||"Adicione uma bio curta.";$("#profile-about-bio").textContent=p.bio||"Adicione uma bio curta em Editar Perfil.";const profileStatus=$("#profile-status");if(profileStatus){profileStatus.textContent=p.profileNote||"";profileStatus.hidden=!p.profileNote;}$("#profile-sync-state").textContent=p.demo?"Perfil salvo neste navegador":"Conta DARKZ conectada.";
 renderProfileCollections();
}
function renderAccount(){
 const signed=!!state.profile;$("#guest-actions").hidden=signed;$("#account-menu").hidden=!signed;
 if(signed){const visibleAvatar=(!state.profile.avatarPreset||state.profile.avatarPreset==="shadow")&&!state.profile.avatarUrl?{...state.profile,avatarPreset:"bacon"}:state.profile;avatar($("#header-avatar"),visibleAvatar,"avatar-small");renderFormattedName($("#header-display-name"),state.profile.displayName||state.profile.username);}
 const wallet=$("#darkbux-balance-top");if(wallet)wallet.textContent=String(darkbuxBalance());
 const welcome=$("#welcome-name");if(welcome)welcome.textContent=signed?(state.profile.displayName||state.profile.username):"jogador";
 renderProfile();
}
function setView(name){
 const allowed=["home","discover","friends","creators","avatar","profile","library","darkbux"],target=allowed.includes(name)?name:"home";
 $$(".view").forEach(el=>{const on=el.id==="view-"+target;el.hidden=!on;el.classList.toggle("active",on);});
 $$(".nav-link,.side-link").forEach(el=>el.classList.toggle("active",el.dataset.viewTarget===target));
 if($("#account-dropdown"))$("#account-dropdown").hidden=true;
 if(target==="discover")renderCatalog();if(target==="friends")void loadFriendsPage();if(target==="profile")renderProfile();if(target==="avatar"){const userpic=$("#avatar-editor-userpic");if(userpic&&state.profile)avatar(userpic,{...state.profile,avatarPreset:state.profile.avatarPreset||"bacon"},"avatar-tiny");const name=$("#avatar-editor-username");if(name)name.textContent=state.profile?.displayName||state.profile?.username||"Jogador";window.darkzAvatarEditor?.activate();}else window.darkzAvatarEditor?.deactivate();if(target==="darkbux")void refreshDarkbux();
 if(location.hash!=="#"+target)history.replaceState(null,"","#"+target);
 window.scrollTo({top:0,behavior:"smooth"});
}
function openAuth(mode){state.mode=mode||"login";renderAuth();const gate=$("#login-worlds");$("#auth-dialog").classList.toggle("login-required",!!gate&&!gate.hidden);showDialog($("#auth-dialog"));}
function renderAuth(){
 const signup=state.mode==="signup";
 $("#auth-title").textContent=signup?"Criar conta DARKZBLOX":"Entrar no DARKZBLOX";
 $("#auth-intro").textContent=ONLINE
  ?(signup?"Crie seu usuário DARKZ para acessar seu perfil em todos os dispositivos.":"Entre com seu usuário e senha DARKZBLOX.")
  :(signup?"Crie seu usuário e senha para salvar o perfil neste navegador.":"Entre com os dados salvos neste navegador.");
 $("#auth-mode-switch").hidden=false;
 $$(".mode-option").forEach(b=>b.classList.toggle("active",b.dataset.authMode===state.mode));
 $("#demo-auth-note").hidden=ONLINE;
 $("#demo-auth-note").innerHTML=ONLINE
  ?"<strong>DARK LOGIN</strong><span>Conta própria com perfil e dados persistentes no servidor DARKZ.</span>"
  :"<strong>Login local</strong><span>Este modo salva os dados neste navegador; não é uma conta na nuvem.</span>";
 $("#auth-username-field").hidden=false;
 $("#auth-display-field").hidden=!signup;
 $("#auth-birth-field").hidden=!signup;
 $("#auth-age-field").hidden=!signup;
 $("#auth-gender-field").hidden=!signup;
 $("#auth-email-field").hidden=true;
 $("#auth-password-field").hidden=false;
 $("#auth-password").disabled=false;
 $("#auth-password").required=true;
 $("#auth-password").autocomplete=signup?"new-password":"current-password";
 $("#auth-username").required=true;
 $("#auth-username").placeholder=signup?"Escolha um nome de usuário":"Seu nome de usuário";
 $("#auth-username-field span").textContent="Usuário";
 $("#auth-display-name").required=false;
 $("#auth-birth-date").required=signup;
 $("#auth-birth-date").max=new Date().toISOString().slice(0,10);
 $("#auth-age").value=calculateAge($("#auth-birth-date").value);
 $("#auth-gender").value="";
 $("#auth-email").required=false;
 $("#auth-submit").textContent=signup?"Criar conta":"Entrar";
 $("#auth-legal").textContent=ONLINE
  ?"DARK LOGIN valida sua senha no servidor e mantém sessões revogáveis."
  :"A senha local é armazenada como hash neste navegador. Recuperação entre dispositivos exige o servidor DARK LOGIN.";
 $("#auth-password").value="";
}

async function submitAuth(e){
 e.preventDefault();
 const username=$("#auth-username").value.trim();
 const displayName=$("#auth-display-name").value.trim()||username;
 const password=$("#auth-password").value;
 const birthDate=$("#auth-birth-date").value;
 const gender=$("#auth-gender").value||"";
 if(state.mode==="signup"&&(!birthDate||!calculateAge(birthDate)||birthDate>new Date().toISOString().slice(0,10))){
  notify("Informe uma data de nascimento válida.",true);return;
 }
 if((!ONLINE||state.mode==="signup")&&!/^[A-Za-z0-9_]{3,20}$/.test(username)){
  notify("Use de 3 a 20 caracteres: letras, números ou _.",true);return;
 }
 if(password.length<10){notify("A senha precisa ter pelo menos 10 caracteres.",true);return;}
 const button=$("#auth-submit");button.disabled=true;button.textContent="Aguarde...";
 try{
  if(ONLINE){
   const signup=state.mode==="signup";
   const result=await api(signup?"/api/auth/register":"/api/auth/login",{method:"POST",body:JSON.stringify({username,password,display_name:displayName,birth_date:birthDate,gender})});
   if(!result.token||!result.user)throw new Error("DARK LOGIN não retornou token e usuário.");
   setAuthToken(result.token);
   state.profile=normalizeUser(result.user);
   if(signup){
    const profile=await api("/api/profile/update",{method:"POST",body:JSON.stringify({username,display_name:displayName,bio:"",avatar_preset:"bacon"})});
    state.profile=normalizeUser(profile.user);
   }
   await awardDarkbux("profile_created","welcome-v1");
   await loadServerCollections();
  }else if(state.mode==="signup"){
   const old=demoProfile();
   if(old&&old.username.toLowerCase()===username.toLowerCase())throw new Error("Esse usuário já existe neste navegador. Entre ou escolha outro nome.");
   state.profile={id:"local-"+(crypto.randomUUID?crypto.randomUUID():Date.now()),username,displayName,bio:"",
    avatarColor:"#393B3D",avatarPreset:"bacon",avatarUrl:"",birthDate,age:Number(calculateAge(birthDate)),gender,demo:true,passwordHash:await passwordHash(password)};
   saveDemo(state.profile);
   await awardDarkbux("profile_created","welcome-v1");
  }else{
   const saved=demoProfile();
   if(!saved||saved.username.toLowerCase()!==username.toLowerCase())throw new Error("Usuário local não encontrado. Crie uma conta primeiro.");
   if(!saved.passwordHash)throw new Error("Esta conta local antiga não tem credencial configurada. Crie outra conta local.");
   const stored=saved.passwordHash.split("$"),computed=await passwordHash(password,stored[0]);
   if(computed!==saved.passwordHash)throw new Error("Usuário ou senha incorretos.");
   state.profile={...saved,demo:true};localStorage.setItem(SESSION_KEY,"1");
  }
  closeDialog("auth-dialog");$("#login-worlds").hidden=true;
  $("#auth-dialog").classList.remove("login-required");
  renderAccount();setView("home");
  notify(ONLINE?"Conta DARK LOGIN conectada.":"Login local realizado.");
 }catch(err){notify(err.message||"Não foi possível entrar.",true);}
 finally{button.disabled=false;renderAuth();}
}

async function restoreSession(){
 if(ONLINE&&authToken()){
  try{
   const r=await api("/api/auth/me");
   if(!r.authenticated||!r.user)throw new Error("Sessão inválida.");
   state.profile=normalizeUser(r.user);
   await loadServerCollections();
  }catch(_){clearAuthToken();state.profile=null;}
 }else if(!ONLINE&&localStorage.getItem(SESSION_KEY)==="1")state.profile=demoProfile();
 renderAccount();
}
async function logout(){
 try{if(ONLINE&&authToken())await api("/api/auth/logout",{method:"POST",body:"{}"});}catch(_){}
 clearAuthToken();localStorage.removeItem(SESSION_KEY);sessionStorage.removeItem(SESSION_KEY);
 state.profile=null;state.remoteFavorites=null;state.remoteProjects=null;
 renderAccount();$("#login-worlds").hidden=false;setView("home");openAuth("login");
 notify("Sessão encerrada neste dispositivo.");
}

function renderBannerPreview(){
 const el=$("#banner-preview");if(!el)return;
 el.style.backgroundImage=state.bannerPreview?"linear-gradient(180deg,#05070822,#05070866),url("+JSON.stringify(state.bannerPreview)+")":"";
 el.classList.toggle("has-custom-banner",!!state.bannerPreview);
}
function editProfile(){
 if(!state.profile){openAuth("signup");return;}
 $("#edit-display-name").value=state.profile.displayName||"";
 $("#edit-username").value=state.profile.username||"";
 $("#edit-bio").value=state.profile.bio||"";
 $("#edit-profile-note").value=state.profile.profileNote||"";
 state.avatarFile=null;state.avatarPreview=state.profile.avatarUrl||"";
 state.avatarPreset=(!state.profile.avatarPreset||state.profile.avatarPreset==="shadow")&&!state.profile.avatarUrl?"bacon":(state.profile.avatarPreset||"");state.avatarColor=state.profile.avatarColor||"#393B3D";
 state.avatarChanged=false;state.bannerPreview=state.profile.profileBanner||"";state.bannerChanged=false;
 $$(".color-choice").forEach(b=>b.classList.toggle("selected",b.dataset.avatarColor===state.avatarColor));
 $$(".avatar-preset").forEach(b=>b.classList.toggle("selected",b.dataset.preset===state.avatarPreset));
 avatar($("#edit-avatar-preview"),{...state.profile,avatarPreset:state.avatarPreset,avatarUrl:state.avatarPreview,avatarColor:state.avatarColor},"avatar-editor");
  renderFormattedName($("#name-format-preview"),$("#edit-display-name").value);renderBannerPreview();
 $("#avatar-file").value="";$("#banner-file").value="";$("#profile-form button[type=submit]").disabled=false;showDialog($("#profile-dialog"));
}
function imageAsWebp(dataUrl,maxEdge=256){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>{
   if(img.width>8192||img.height>8192){reject(new Error("A imagem excede 8192 pixels em um dos lados."));return;}
    const scale=Math.min(1,maxEdge/Math.max(img.width,img.height));
   const canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(img.width*scale));
   canvas.height=Math.max(1,Math.round(img.height*scale));
   canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
   const attempt=quality=>canvas.toBlob(blob=>{
    if(!blob){reject(new Error("Não foi possível converter a foto."));return;}
    const reader=new FileReader();
    reader.onload=()=>{
     const value=String(reader.result||"");
     if(value.length>180000&&quality>.34)attempt(quality-.12);
     else if(value.length>180000)reject(new Error("A foto convertida excede o limite do servidor."));
     else resolve(value);
    };
    reader.onerror=()=>reject(new Error("Falha ao ler a imagem convertida."));
    reader.readAsDataURL(blob);
   },"image/webp",quality);
   attempt(.78);
  };
  img.onerror=()=>reject(new Error("A imagem selecionada não pôde ser aberta."));
  img.src=dataUrl;
 });
}
async function saveProfile(e){
 e.preventDefault();if(!state.profile)return;
 const username=$("#edit-username").value.trim(),displayName=$("#edit-display-name").value.trim(),bio=$("#edit-bio").value.trim(),profileNote=$("#edit-profile-note").value.trim();
 const plainDisplay=displayName.replace(new RegExp(String.fromCharCode(167)+"[0-9a-fk-or]","gi"),"");
  if(!/^[A-Za-z0-9_]{3,20}$/.test(username)||!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,31}$/u.test(plainDisplay)){notify("Confira o nome de usuário e o nome de exibição.",true);return;}
 const button=$("#profile-form button[type=submit]");button.disabled=true;
 try{
  let avatarUrl=state.profile.avatarUrl||"";
  if(ONLINE){
   const payload={username,display_name:displayName,bio,profile_note:profileNote,avatar_preset:state.avatarPreset,avatar_color:state.avatarColor,profile_banner:state.bannerChanged?(state.bannerPreview?await imageAsWebp(state.bannerPreview,1200):""):state.profile.profileBanner||""};
   if(state.avatarChanged){
    avatarUrl=state.avatarPreview?await imageAsWebp(state.avatarPreview):"";
    payload.avatar=avatarUrl;
   }
   const result=await api("/api/profile/update",{method:"POST",body:JSON.stringify(payload)});
   state.profile={...normalizeUser(result.user),avatarColor:state.avatarColor,profileNote,demo:false};
   if(state.avatarChanged&&!state.profile.avatarUrl&&avatarUrl)throw new Error("O servidor salvou o perfil, mas não devolveu a foto. Recarregue a página para conferir.");
  }else{
   avatarUrl=state.avatarPreview||"";
   state.profile={...state.profile,username,displayName,bio,profileNote,avatarColor:state.avatarColor,avatarPreset:state.avatarPreset,avatarUrl,profileBanner:state.bannerChanged?state.bannerPreview:state.profile.profileBanner||"",demo:true};
   localStorage.setItem(PROFILE_KEY,JSON.stringify(state.profile));
  }
  if(state.avatarChanged)await awardDarkbux("avatar_customized","first-avatar-v1");
  state.avatarChanged=false;state.bannerChanged=false;closeDialog("profile-dialog");renderAccount();notify("Perfil atualizado.");
 }catch(err){notify(err.message||"Não foi possível salvar o perfil.",true);}
 finally{button.disabled=false;}
}

function switchProfileTab(name){
 $$(".profile-tab").forEach(b=>b.classList.toggle("active",b.dataset.profileTab===name));
 ["about","games","favorites"].forEach(k=>$("#profile-tab-"+k).hidden=k!==name);
 if(name!=="about")renderProfileCollections();
}
function projectFromForm(){
 const title=$("#studio-title").value.trim(),category=$("#studio-category").value,description=$("#studio-description").value.trim();
 return {title,category,description,status:"Em desenvolvimento",creator:state.profile?"@"+state.profile.username:"@criador",prompt:$("#studio-prompt").value.trim()};
}
function updateStudioPreview(){
 const p=projectFromForm();$("#preview-title").textContent=p.title||"SEU JOGO";$("#preview-category").textContent=p.category.toUpperCase();
 $("#export-summary").textContent=(p.title||"Projeto sem título")+"\nCategoria: "+p.category+"\nStatus: Em desenvolvimento\nAlvo: R36S · 640×480 · ARM64\n"+(p.description||"Adicione uma descrição no passo 1.");
}
function goStudioStep(n){
 state.studioStep=Math.max(0,Math.min(4,n));
}
function localDarkbux(){const all=parse(localStorage.getItem(DARKBUX_KEY))||{};const key=String(state.profile?.username||"guest").toLowerCase();return all[key]||{points:0,events:{}};}
function darkbuxBalance(){return state.profile?Number(state.profile.darkPoints??localDarkbux().points??0):0;}
async function awardDarkbux(type,ref){
 if(!state.profile)return false;
 try{
  if(ONLINE&&!state.profile.demo&&authToken()){
   const result=await api("/api/profile/event",{method:"POST",body:JSON.stringify({type,ref})});
   if(result.user)state.profile={...state.profile,darkPoints:Number(result.user.dark_points||0),xp:Number(result.user.xp||0),level:Number(result.user.level||1)};
   await refreshDarkbux(true);
  }else{
   const all=parse(localStorage.getItem(DARKBUX_KEY))||{},key=String(state.profile.username||"guest").toLowerCase(),wallet=all[key]||{points:0,events:{}};
   const id=type+":"+String(ref||type);if(!wallet.events[id]){const rewards={profile_created:20,avatar_customized:15,favorite_added:10,favorite_collection:20,project_created:50};wallet.events[id]=true;wallet.points+=rewards[type]||0;all[key]=wallet;localStorage.setItem(DARKBUX_KEY,JSON.stringify(all));}
   state.profile.darkPoints=wallet.points;state.achievementEvents=Object.keys(wallet.events).reduce((a,k)=>{const t=k.split(":")[0];a[t]=(a[t]||0)+1;return a;},{});
  }
  renderWallet();return true;
 }catch(error){console.warn("DARKBUX reward:",error);return false;}
}
function renderWallet(){
  if(state.profile)profileProgress(state.profile);
 const balance=darkbuxBalance(),top=$("#darkbux-balance-top"),main=$("#darkbux-balance");if(top)top.textContent=String(balance);if(main)main.textContent=String(balance);
 const events=state.achievementEvents||{},favCount=Number(events.favorite_added||0),items=[
  {id:"profile_created",title:"Primeiros passos",desc:"Crie sua conta DARKZ.",reward:20,done:Number(events.profile_created||0)>0},
  {id:"avatar_customized",title:"Seu estilo",desc:"Personalize seu avatar.",reward:15,done:Number(events.avatar_customized||0)>0},
  {id:"favorite_added",title:"Explorador",desc:"Favorite sua primeira experi\u00eancia.",reward:10,done:favCount>0},
  {id:"favorite_collection",title:"Colecionador",desc:"Favorite cinco experi\u00eancias.",reward:20,done:Number(events.favorite_collection||0)>0},
  {id:"project_created",title:"Criador",desc:"Crie seu primeiro projeto no Studio.",reward:50,done:Number(events.project_created||0)>0}
 ];
 const grid=$("#achievement-grid");if(grid)grid.innerHTML=items.map(x=>'<article class="achievement-card '+(x.done?"is-complete":"")+'"><span class="achievement-icon">'+(x.done?"&#10003;":"&#9733;")+'</span><div><b>'+x.title+'</b><p>'+x.desc+'</p></div><strong>'+(x.done?"CONCLU\u00cdDA":"+"+x.reward+" D")+'</strong></article>').join("");
 const progress=$("#darkbux-progress");if(progress)progress.textContent=items.filter(x=>x.done).length+" de "+items.length+" conclu\u00eddas";
 const note=$("#darkbux-storage-note");if(note)note.textContent=ONLINE&&state.profile&&!state.profile.demo?"Saldo e conquistas sincronizados pela sua conta DARK LOGIN.":"Modo local: saldo e conquistas ficam salvos neste navegador.";
}
async function refreshDarkbux(fetchRemote=true){
 if(!state.profile){renderWallet();return;}
 if(ONLINE&&!state.profile.demo&&fetchRemote){try{const result=await api("/api/profile");if(result.user)state.profile={...state.profile,darkPoints:Number(result.user.dark_points||0),xp:Number(result.user.xp||0),level:Number(result.user.level||1)};state.achievementEvents=Object.fromEntries((result.events||[]).map(x=>[x.event_type,Number(x.total||0)]));}catch(_){}}
 else if(!ONLINE||state.profile.demo){const wallet=localDarkbux();state.profile.darkPoints=wallet.points;state.achievementEvents=Object.keys(wallet.events||{}).reduce((a,k)=>{const t=k.split(":")[0];a[t]=(a[t]||0)+1;return a;},{});}
 renderWallet();
}
function readPrefs(){return parse(localStorage.getItem(PREFS_KEY))||{language:"auto",theme:"auto"};}
function savePrefs(p){localStorage.setItem(PREFS_KEY,JSON.stringify(p));}
const I18N={en:{settingsTitle:"Settings",settingsIntro:"Customize your experience.",languageLabel:"Language",themeLabel:"Theme",settingsHint:"Your preferences are saved on this device.",done:"Done",home:"Home",discover:"Discover",market:"Marketplace",create:"Create",start:"Home",profile:"Profile",messages:"Messages",friends:"Friends",avatar:"Avatar",inventory:"Inventory",groups:"Groups",welcome:"Choose an experience to explore or continue building your world.",findFriends:"Find friends",community:"YOUR COMMUNITY",categories:"Categories",featured:"Featured experiences",explore:"Explore catalog",privacy:"Privacy",store:"Store"},"pt-BR":{settingsTitle:"Configurações",settingsIntro:"Personalize sua experiência.",languageLabel:"Idioma",themeLabel:"Tema",settingsHint:"Suas preferências ficam salvas neste dispositivo.",done:"Concluído",home:"Início",discover:"Descobrir",market:"Mercado",create:"Criar",start:"Início",profile:"Perfil",messages:"Mensagens",friends:"Amigos",avatar:"Avatar",inventory:"Inventário",groups:"Grupos",welcome:"Escolha uma experiência para explorar ou continue criando seu mundo.",findFriends:"Encontrar amigos",community:"SUA COMUNIDADE",categories:"Categorias",featured:"Experiências em destaque",explore:"Explorar catálogo",privacy:"Privacidade",store:"Loja"}};
function applyLanguage(){const pref=readPrefs().language||"auto";const lang=pref==="auto"?((navigator.language||"en").toLowerCase().startsWith("pt")?"pt-BR":"en"):pref;document.documentElement.lang=lang;const d=I18N[lang]||I18N.en;$$('[data-i18n]').forEach(el=>{const k=el.dataset.i18n;if(d[k])el.textContent=d[k];});const nav=$$('.main-nav .nav-link');[d.home,d.discover,d.market,d.create,"Studio 3D"].forEach((v,i)=>{if(nav[i])nav[i].textContent=v;});const side=$$('.sidebar .side-link [data-i18n]');side.forEach(el=>{if(d[el.dataset.i18n])el.textContent=d[el.dataset.i18n];});const welcome=$(".welcome-row p");if(welcome)welcome.textContent=d.welcome;const find=$(".welcome-row [data-view-target='friends']");if(find)find.textContent=d.findFriends;const social=$("#home-friends-title");if(social)social.textContent=d.friends;const cat=$(".home-category-section h2");if(cat)cat.textContent=d.categories;const featured=$(".home-catalog-grid")?.previousElementSibling?.querySelector("h2");if(featured)featured.textContent=d.featured;}
function applyTheme(){const theme=readPrefs().theme||"auto";document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme==="auto"?"dark":theme;}
function initPreferences(){const p=readPrefs();const lang=p.language||"auto";$("#language-select").value=lang;$("#theme-select").value=p.theme||"auto";applyTheme();applyLanguage();}
function init(){
 const on=(selector,event,handler)=>$(selector)?.addEventListener(event,handler);
 document.addEventListener("click",event=>{const button=event.target.closest("[data-reaction]");if(button&&$("#game-dialog")?.open)void saveExperienceReaction(button.dataset.reaction);});
 initPreferences();
 on("#settings-open","click",()=>showDialog($("#settings-dialog")));
 on("#darkbux-top","click",()=>setView("darkbux"));
 on("#language-select","change",e=>{const p=readPrefs();p.language=e.target.value;savePrefs(p);applyLanguage();});
 on("#theme-select","change",e=>{const p=readPrefs();p.theme=e.target.value;savePrefs(p);applyTheme();});

 $$("[data-view-target]").forEach(b=>b.addEventListener("click",()=>{
  const target=b.dataset.viewTarget;
  if((target==="profile"||target==="library")&&!state.profile)openAuth("signup");
  else setView(target);
 }));
 on("#login-open","click",()=>openAuth("login"));
 on("#signup-open","click",()=>openAuth("signup"));
 on("#profile-signup","click",()=>openAuth("signup"));
 on("#auth-form","submit",submitAuth);
 on("#profile-form","submit",saveProfile);
 on("#friends-login-button","click",()=>openAuth("login"));
 on("#friends-search-form","submit",e=>{e.preventDefault();if(!state.profile||!authToken()){openAuth("login");return;}void addFriendByUsername($("#friends-username").value);});
 on("#edit-profile-open","click",editProfile);
 on("#logout-button","click",logout);

 on("#account-trigger","click",()=>{
  const menu=$("#account-dropdown");
  if(!menu)return;
  menu.hidden=!menu.hidden;
  $("#account-trigger")?.setAttribute("aria-expanded",String(!menu.hidden));
 });
 document.addEventListener("click",e=>{
  if(!e.target?.closest?.(".account-menu"))$("#account-dropdown").hidden=true;
 });
 on("#search-shortcut","click",()=>{
  setView("discover");
  setTimeout(()=>$("#catalog-search")?.focus(),50);
 });
 on("#top-search","keydown",e=>{
  if(e.key==="Enter"){
   setView("discover");
   $("#catalog-search").value=$("#top-search").value;
   renderCatalog();
   $("#catalog-search").focus();
  }
 });
 on("#catalog-search","input",renderCatalog);
 $$("[data-home-filter]").forEach(b=>b.addEventListener("click",()=>{state.filter=b.dataset.homeFilter;$$(".filter-chip").forEach(x=>x.classList.toggle("selected",x.dataset.filter===state.filter));setView("discover");renderCatalog();}));
 $$(".filter-chip").forEach(b=>b.addEventListener("click",()=>{
  state.filter=b.dataset.filter;
  $$(".filter-chip").forEach(x=>x.classList.toggle("selected",x===b));
  renderCatalog();
 }));

 on("#game-favorite","click",async()=>{
  if(!state.selectedGame)return;
  if(!state.profile){openAuth("signup");return;}
  const id=state.selectedGame.slug||state.selectedGame.id;
  const isFav=favorites().includes(id);
  try{
   if(ONLINE){
    await api("/api/catalog/"+encodeURIComponent(id)+"/favorite",{method:isFav?"DELETE":"POST"});
    state.remoteFavorites=isFav?favorites().filter(x=>x!==id):favorites().concat(id);
   }else{
    const ids=favorites();
    saveFavorites(isFav?ids.filter(x=>x!==id):ids.concat(id));
   }
   $("#game-favorite").textContent=favorites().includes(id)?"★ Favoritado":"☆ Favoritar";
   if(!isFav){await awardDarkbux("favorite_added",id);if(favorites().length>=5)await awardDarkbux("favorite_collection","five-favorites-v1");}
   renderProfileCollections();
  }catch(err){notify(err.message||"Não foi possível alterar os favoritos.",true);}
 });
 on("#game-create-similar","click",()=>{
  if(!state.selectedGame)return;
  closeDialog("game-dialog");
  window.location.href="./studio.html";
 });

 $$("[data-close-dialog]").forEach(b=>b.addEventListener("click",()=>closeDialog(b.dataset.closeDialog)));
 on("#auth-dialog","click",e=>{if(e.target===$("#auth-dialog")&&e.offsetY<0)closeDialog("auth-dialog");});
 on("#auth-dialog","cancel",()=>{const gate=$("#login-worlds");if(gate)gate.hidden=true;$("#auth-dialog")?.classList.remove("login-required");});
 on("#auth-birth-date","input",()=>{$("#auth-age").value=calculateAge($("#auth-birth-date").value);});

 on("#avatar-upload-trigger","click",()=>$("#avatar-file")?.click());
 on("#banner-upload-trigger","click",()=>$("#banner-file")?.click());
 on("#banner-remove","click",()=>{state.bannerPreview="";state.bannerChanged=true;renderBannerPreview();notify("Banner removido. Salve para confirmar.");});
 on("#edit-display-name","input",()=>renderFormattedName($("#name-format-preview"),$("#edit-display-name").value));
 on("#banner-file","change",e=>{const file=e.target.files?.[0];if(!file)return;if(!((file.type.startsWith("image/")&&file.type!=="image/svg+xml")||/\.(png|jpe?g|webp|gif|bmp|avif|tiff?|heic|heif)$/i.test(file.name))){notify("Escolha uma imagem compat?vel.",true);e.target.value="";return;}if(file.size>2*1024*1024){notify("O banner deve ter at? 2 MB antes da convers?o.",true);e.target.value="";return;}const reader=new FileReader();reader.onload=()=>{state.bannerPreview=String(reader.result||"");state.bannerChanged=true;renderBannerPreview();notify("Banner carregado. Salve para aplicar.");};reader.onerror=()=>notify("N?o foi poss?vel ler o banner.",true);reader.readAsDataURL(file);});
on("#avatar-file","change",e=>{
 const file=e.target.files?.[0];
 if(!file)return;
 const validType=(file.type.startsWith("image/")&&file.type!=="image/svg+xml")||/\.(png|jpe?g|webp|gif|bmp|avif|tiff?|heic|heif)$/i.test(file.name);
 if(!validType){notify("Escolha PNG, JPG, WebP, GIF, BMP, AVIF ou outro formato aceito pelo navegador.",true);e.target.value="";return;}
 if(file.size>MAX_AVATAR){notify("A imagem deve ter at? 700 KB antes da convers?o.",true);e.target.value="";return;}
 const saveButton=$("#profile-form button[type=submit]");
 if(saveButton)saveButton.disabled=true;
 state.avatarChanged=true;state.avatarFile=file;state.avatarPreset="";state.avatarPreview="";
 $$(".avatar-preset").forEach(b=>b.classList.remove("selected"));
 notify("Lendo a foto selecionada...");
 const reader=new FileReader();
 reader.onload=()=>{
  state.avatarPreview=String(reader.result||"");
  if(!state.avatarPreview.startsWith("data:image/")){if(saveButton)saveButton.disabled=false;notify("Este formato n?o p?de ser decodificado pelo navegador. Tente PNG, JPG, WebP, GIF, BMP ou AVIF.",true);return;}
  const preview={...state.profile,avatarUrl:state.avatarPreview,avatarPreset:"",avatarColor:state.avatarColor};
  avatar($("#edit-avatar-preview"),preview,"avatar-editor");
  avatar($("#profile-avatar"),preview,"avatar-profile");
  avatar($("#header-avatar"),preview,"avatar-small");
  if(saveButton)saveButton.disabled=false;
  notify("Foto carregada. Clique em Salvar altera??es para guardar no perfil.");
 };
 reader.onerror=()=>{if(saveButton)saveButton.disabled=false;notify("N?o foi poss?vel ler a foto selecionada.",true);};
 reader.onabort=()=>{if(saveButton)saveButton.disabled=false;notify("A leitura da foto foi cancelada.",true);};
 reader.readAsDataURL(file);
});
  $$(".avatar-preset").forEach(b=>b.addEventListener("click",()=>{
  state.avatarPreset=b.dataset.preset;state.avatarPreview="";state.avatarFile=null;state.avatarChanged=true;
  $("#avatar-file").value="";
  $$(".avatar-preset").forEach(x=>x.classList.toggle("selected",x===b));
  avatar($("#edit-avatar-preview"),{...state.profile,avatarPreset:state.avatarPreset,avatarUrl:"",avatarColor:state.avatarColor},"avatar-editor");
 }));
 $$(".color-choice").forEach(b=>b.addEventListener("click",()=>{
  state.avatarColor=b.dataset.avatarColor;
  $$(".color-choice").forEach(x=>x.classList.toggle("selected",x===b));
  avatar($("#edit-avatar-preview"),{...state.profile,avatarPreset:state.avatarPreset,avatarUrl:state.avatarPreview,avatarColor:state.avatarColor},"avatar-editor");
 }));
 $$(".profile-tab").forEach(b=>b.addEventListener("click",()=>switchProfileTab(b.dataset.profileTab)));
 $$("[data-auth-mode]").forEach(b=>b.addEventListener("click",e=>{
  e.preventDefault();state.mode=b.dataset.authMode;renderAuth();
 }));

 on("#status-details","click",()=>notify(ONLINE
  ?"API DARKZ configurada."
  :"Login, perfil, favoritos e projetos desta prévia ficam neste navegador. Sincronização online ainda depende do backend DARK LOGIN."));
 document.addEventListener("keydown",e=>{
  if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement?.tagName)){
   e.preventDefault();setView("discover");$("#catalog-search")?.focus();
  }
 });

 if(ONLINE){
  $("#connection-status")?.classList.add("connected");
  $("#connection-message").textContent="DARK LOGIN conectado · perfil, catálogo e projetos sincronizados.";
 }else{
  $("#connection-message").textContent="Prévia local · perfil, favoritos e projetos são salvos neste navegador.";
 }
 renderCatalog();
 void loadCatalogFromServer();
 renderWallet();
 restoreSession().then(async()=>{
  if(state.profile){
   closeDialog("auth-dialog");
   $("#auth-dialog").classList.remove("login-required");
   $("#login-worlds").hidden=true;setView("home");
   if(ONLINE){loadServerCollections();loadHomeFriends();loadFriendsPage();}
   await awardDarkbux("profile_created","welcome-v1");
   await refreshDarkbux();
  }else{
   $("#login-worlds").hidden=false;setView("home");openAuth("login");
  }
 }).catch(err=>{
  console.error("Falha ao inicializar a sessão DARKZ:",err);
  $("#login-worlds").hidden=false;setView("home");openAuth("login");
  notify("Não foi possível restaurar a sessão. Entre novamente.",true);
 });
}

document.addEventListener("DOMContentLoaded",init);
})();
