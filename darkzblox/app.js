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
const MAX_AVATAR=Number(cfg.MAX_LOCAL_AVATAR_BYTES||716800);
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const state={profile:null,mode:"login",avatarFile:null,avatarPreview:"",avatarPreset:"",avatarColor:"#d8d1ff",selectedGame:null,filter:"all",studioStep:0,studioIdea:null,catalogItems:null,remoteFavorites:null,remoteProjects:null,avatarChanged:false,toastTimer:0};
const GAMES=[
{id:"darkdoors",title:"DARKDOORS",creator:"@DarkzStudio",status:"Em desenvolvimento",category:"Terror / Sobrevivência",filters:["Terror"],description:"Abra portas numeradas em um hotel escuro, sobreviva a entidades e esconda-se antes que as luzes pisquem.",tags:["Terror","Sobrevivência","Exploração"],art:"art-doors",mark:"DARKDOORS",sub:"HOTEL SOMBRIO"},
{id:"zsaken",title:"ZSAKEN",creator:"@ShadowCore",status:"Em desenvolvimento",category:"Sobrevivência / Assimetria",filters:[],description:"Sobreviva a caçadores implacáveis em mapas sombrios usando habilidades, furtividade e trabalho em equipe.",tags:["Sobrevivência","Assimetria","Equipe"],art:"art-zsaken",mark:"ZSAKEN",sub:"CAÇADA SOMBRIA"},
{id:"darkz-fruits",title:"DARKBLOX FRUITS",creator:"@OceanForge",status:"Em breve",category:"Aventura / RPG",filters:["Aventura"],description:"Navegue por ilhas, enfrente chefes e domine poderes misteriosos para subir de nível.",tags:["Aventura","RPG","Ilhas"],art:"art-fruits",mark:"DARKBLOX",sub:"FRUITS"},
{id:"darkbrookhaven",title:"DARKBROOKHAVEN",creator:"@CityCraftAI",status:"Futuro lançamento",category:"Roleplay / Vida",filters:["Roleplay"],description:"Explore a cidade, escolha casas e veículos e crie histórias com outros jogadores.",tags:["Roleplay","Cidade","Vida"],art:"art-brook",mark:"DARKBROOK",sub:"CITY LIFE"},
{id:"shadow-murder",title:"SHADOW MURDER",creator:"@NightBlade",status:"Em breve",category:"Mistério / Ação",filters:["Mistério"],description:"Descubra quem é o assassino antes que seja tarde ou proteja os inocentes em rodadas rápidas.",tags:["Mistério","Ação","Rodadas"],art:"art-murder",mark:"SHADOW",sub:"MURDER"},
{id:"dark-tower",title:"DARK TOWER",creator:"@ObbyLab",status:"Futuro lançamento",category:"Obby / Parkour",filters:["Obby"],description:"Escale torres cheias de obstáculos e armadilhas sem checkpoints antes que o tempo acabe.",tags:["Obby","Parkour","Desafio"],art:"art-tower",mark:"DARK TOWER",sub:"NO CHECKPOINTS"}
];
function parse(v){try{return v?JSON.parse(v):null;}catch(_){return null;}}
function demoProfile(){return parse(localStorage.getItem(PROFILE_KEY));}
function saveDemo(p){localStorage.setItem(PROFILE_KEY,JSON.stringify(p));sessionStorage.setItem(SESSION_KEY,"1");}
function userGames(){return parse(localStorage.getItem(USER_GAMES_KEY))||[];}
function saveUserGames(a){localStorage.setItem(USER_GAMES_KEY,JSON.stringify(a));}
function favorites(){return Array.isArray(state.remoteFavorites)?state.remoteFavorites:(parse(localStorage.getItem(FAV_KEY))||[]);}
function saveFavorites(a){localStorage.setItem(FAV_KEY,JSON.stringify(a));}
function escapeHTML(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function initials(p){return ((p&&(p.displayName||p.username))||"DZ").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"DZ";}
function avatar(el,p,cls){
 if(!el)return;
 el.className="avatar "+(cls||"")+(p?.avatarPreset?" preset-"+p.avatarPreset:"");
 el.style.backgroundColor=p?.avatarColor||"#d8d1ff";el.replaceChildren();
 if(p?.avatarPreset){const span=document.createElement("span");span.textContent=({shadow:"S",ember:"E",frost:"F",void:"D"})[p.avatarPreset]||initials(p);el.append(span);return;}
 if(p?.avatarUrl){const img=document.createElement("img");img.src=p.avatarUrl;img.alt="Foto de perfil";img.loading="lazy";img.onerror=()=>{el.replaceChildren();const span=document.createElement("span");span.textContent=initials(p);el.append(span);};el.append(img);}
 else{const span=document.createElement("span");span.textContent=initials(p);el.append(span);}
}
function notify(msg,error){const el=$("#toast");if(!el)return;el.textContent=msg;el.className="toast show"+(error?" toast-error":"");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove("show"),3600);}
function showDialog(el){if(el?.showModal)el.showModal();else el?.setAttribute("open","");}
function closeDialog(id){const el=document.getElementById(id);if(el?.close)el.close();else el?.removeAttribute("open");}
function api(path,options={}){if(!ONLINE)return Promise.reject(new Error("A API DARKZ não está configurada."));const headers=new Headers(options.headers||{});if(!(options.body instanceof FormData))headers.set("Content-Type","application/json");const token=sessionStorage.getItem(TOKEN_KEY);if(token)headers.set("Authorization","Bearer "+token);return fetch(API+path,{...options,headers}).then(async r=>{const data=r.status===204?{}:await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.message||data.error||"Erro da API ("+r.status+")");return data;});}
async function passwordHash(password,saltHex){if(!window.crypto?.subtle)throw new Error("Este navegador não oferece hash seguro para a senha local. Use um navegador atualizado em HTTPS.");const toHex=a=>Array.from(a).map(x=>x.toString(16).padStart(2,"0")).join("");const fromHex=s=>new Uint8Array((s.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));const salt=saltHex?fromHex(saltHex):crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:120000,hash:"SHA-256"},key,256);return toHex(salt)+"$"+toHex(new Uint8Array(bits));}

function mapCatalogItem(x){
 const map={"darkdoors":"art-doors","zsaken":"art-zsaken","darkblox-fruits":"art-fruits","darkbrookhaven":"art-brook","shadow-murder":"art-murder","dark-tower":"art-tower"};
 return {...x,id:x.slug,slug:x.slug,art:map[x.slug]||"art-custom",mark:x.title,sub:"DARKZ ORIGINAL"};
}
function normalizeUser(u){
 const p=u||{};
 return {...p,displayName:p.display_name||p.displayName||p.username||"",username:p.username||"",bio:p.bio||"",
 avatarUrl:p.avatar||p.avatarUrl||"",avatarPreset:p.avatar_preset||p.avatarPreset||"",avatarColor:p.avatarColor||"#393B3D",demo:false};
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

function allGames(){return Array.isArray(state.catalogItems)?state.catalogItems:GAMES.concat(userGames());}
function artMarkup(g){return '<div class="game-art '+escapeHTML(g.art||"art-custom")+'"><b>'+escapeHTML(g.mark||g.title)+'</b><small>'+escapeHTML(g.sub||"DARKZ ORIGINAL")+'</small></div>';}
function cardMarkup(g){return '<button type="button" class="game-card" data-game-id="'+escapeHTML(g.id)+'">'+artMarkup(g)+'<span class="game-card-title">'+escapeHTML(g.title)+'</span><span class="game-card-creator">'+escapeHTML(g.creator||"@"+(state.profile?.username||"criador"))+' · '+escapeHTML(g.category)+'</span><span class="status-pill">'+escapeHTML(g.status)+'</span></button>';}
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
function openSavedProject(id){
 const p=(state.remoteProjects||[]).find(x=>x.id===id)||userGames().find(x=>x.id===id);
 if(!p)return;
 $("#studio-title").value=p.title||"";
 $("#studio-category").value=p.category||"Aventura";
 $("#studio-description").value=p.description||"";
 $("#studio-prompt").value=p.prompt||"";
 setView("creators");goStudioStep(0);
}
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

function openGame(id){
 const g=allGames().find(x=>x.id===id);if(!g)return;state.selectedGame=g;
 $("#game-detail-art").innerHTML=artMarkup(g);$("#game-detail-title").textContent=g.title;$("#game-detail-creator").textContent=(g.creator||"Criado no Studio")+" · "+g.category;$("#game-detail-description").textContent=g.description;$("#game-detail-status").textContent=g.status;
 $("#game-detail-tags").innerHTML=(g.tags||g.filters||[]).map(t=>"<span>"+escapeHTML(t)+"</span>").join("");
 $("#game-favorite").textContent=favorites().includes(id)?"★ Favoritado":"☆ Favoritar";
 showDialog($("#game-dialog"));
}
function renderProfile(){
 const signed=!!state.profile;$("#profile-guest").hidden=signed;$("#profile-content").hidden=!signed;if(!signed)return;
 const p=state.profile;avatar($("#profile-avatar"),p,"avatar-profile");$("#profile-display-name").textContent=p.displayName||p.username;$("#profile-username").textContent="@"+p.username;$("#profile-bio").textContent=p.bio||"Adicione uma bio curta.";$("#profile-about-bio").textContent=p.bio||"Adicione uma bio curta em Editar Perfil.";$("#profile-sync-state").textContent=p.demo?"Perfil salvo neste navegador":"Conta DARKZ conectada.";
 renderProfileCollections();
}
function renderAccount(){
 const signed=!!state.profile;$("#guest-actions").hidden=signed;$("#account-menu").hidden=!signed;
 if(signed){avatar($("#header-avatar"),state.profile,"avatar-small");$("#header-display-name").textContent=state.profile.displayName||state.profile.username;}
 const welcome=$("#welcome-name");if(welcome)welcome.textContent=signed?(state.profile.displayName||state.profile.username):"jogador";
 renderProfile();
}
function setView(name){
 const allowed=["home","discover","friends","creators","profile","library"],target=allowed.includes(name)?name:"home";
 $$(".view").forEach(el=>{const on=el.id==="view-"+target;el.hidden=!on;el.classList.toggle("active",on);});
 $$(".nav-link,.side-link").forEach(el=>el.classList.toggle("active",el.dataset.viewTarget===target));
 if($("#account-dropdown"))$("#account-dropdown").hidden=true;
 if(target==="discover")renderCatalog();if(target==="profile")renderProfile();if(target==="creators")updateStudioPreview();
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
 $("#auth-email-field").hidden=true;
 $("#auth-password-field").hidden=false;
 $("#auth-password").disabled=false;
 $("#auth-password").required=true;
 $("#auth-password").autocomplete=signup?"new-password":"current-password";
 $("#auth-username").required=true;
 $("#auth-username").placeholder=signup?"Escolha um nome de usuário":"Seu nome de usuário";
 $("#auth-username-field span").textContent="Usuário";
 $("#auth-display-name").required=false;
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
 if((!ONLINE||state.mode==="signup")&&!/^[A-Za-z0-9_]{3,20}$/.test(username)){
  notify("Use de 3 a 20 caracteres: letras, números ou _.",true);return;
 }
 if(password.length<10){notify("A senha precisa ter pelo menos 10 caracteres.",true);return;}
 const button=$("#auth-submit");button.disabled=true;button.textContent="Aguarde...";
 try{
  if(ONLINE){
   const signup=state.mode==="signup";
   const result=await api(signup?"/api/auth/register":"/api/auth/login",{method:"POST",body:JSON.stringify({username,password})});
   if(!result.token||!result.user)throw new Error("DARK LOGIN não retornou token e usuário.");
   sessionStorage.setItem(TOKEN_KEY,result.token);
   state.profile=normalizeUser(result.user);
   if(signup){
    const profile=await api("/api/profile/update",{method:"POST",body:JSON.stringify({username,display_name:displayName,bio:"",avatar_preset:"shadow"})});
    state.profile=normalizeUser(profile.user);
   }
   await loadServerCollections();
  }else if(state.mode==="signup"){
   const old=demoProfile();
   if(old&&old.username.toLowerCase()===username.toLowerCase())throw new Error("Esse usuário já existe neste navegador. Entre ou escolha outro nome.");
   state.profile={id:"local-"+(crypto.randomUUID?crypto.randomUUID():Date.now()),username,displayName,bio:"",
    avatarColor:"#393B3D",avatarPreset:"shadow",avatarUrl:"",demo:true,passwordHash:await passwordHash(password)};
   saveDemo(state.profile);
  }else{
   const saved=demoProfile();
   if(!saved||saved.username.toLowerCase()!==username.toLowerCase())throw new Error("Usuário local não encontrado. Crie uma conta primeiro.");
   if(!saved.passwordHash)throw new Error("Esta conta local antiga não tem credencial configurada. Crie outra conta local.");
   const stored=saved.passwordHash.split("$"),computed=await passwordHash(password,stored[0]);
   if(computed!==saved.passwordHash)throw new Error("Usuário ou senha incorretos.");
   state.profile={...saved,demo:true};sessionStorage.setItem(SESSION_KEY,"1");
  }
  closeDialog("auth-dialog");$("#login-worlds").hidden=true;
  $("#auth-dialog").classList.remove("login-required");
  renderAccount();setView("home");
  notify(ONLINE?"Conta DARK LOGIN conectada.":"Login local realizado.");
 }catch(err){notify(err.message||"Não foi possível entrar.",true);}
 finally{button.disabled=false;renderAuth();}
}

async function restoreSession(){
 if(ONLINE&&sessionStorage.getItem(TOKEN_KEY)){
  try{
   const r=await api("/api/auth/me");
   if(!r.authenticated||!r.user)throw new Error("Sessão inválida.");
   state.profile=normalizeUser(r.user);
   await loadServerCollections();
  }catch(_){sessionStorage.removeItem(TOKEN_KEY);state.profile=null;}
 }else if(!ONLINE&&sessionStorage.getItem(SESSION_KEY)==="1")state.profile=demoProfile();
 renderAccount();
}
async function logout(){
 try{if(ONLINE&&sessionStorage.getItem(TOKEN_KEY))await api("/api/auth/logout",{method:"POST",body:"{}"});}catch(_){}
 sessionStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(SESSION_KEY);
 state.profile=null;state.remoteFavorites=null;state.remoteProjects=null;
 renderAccount();$("#login-worlds").hidden=false;setView("home");openAuth("login");
 notify("Sessão encerrada neste dispositivo.");
}

function editProfile(){
 if(!state.profile){openAuth("signup");return;}
 $("#edit-display-name").value=state.profile.displayName||"";
 $("#edit-username").value=state.profile.username||"";
 $("#edit-bio").value=state.profile.bio||"";
 state.avatarFile=null;state.avatarPreview=state.profile.avatarUrl||"";
 state.avatarPreset=state.profile.avatarPreset||"";state.avatarColor=state.profile.avatarColor||"#393B3D";
 state.avatarChanged=false;
 $$(".color-choice").forEach(b=>b.classList.toggle("selected",b.dataset.avatarColor===state.avatarColor));
 $$(".avatar-preset").forEach(b=>b.classList.toggle("selected",b.dataset.preset===state.avatarPreset));
 avatar($("#edit-avatar-preview"),state.profile,"avatar-editor");
 $("#avatar-file").value="";showDialog($("#profile-dialog"));
}
function imageAsWebp(dataUrl){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>{
   const scale=Math.min(1,128/Math.max(img.width,img.height));
   const canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(img.width*scale));
   canvas.height=Math.max(1,Math.round(img.height*scale));
   canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
   const attempt=quality=>canvas.toBlob(blob=>{
    if(!blob){reject(new Error("Não foi possível converter a foto."));return;}
    const reader=new FileReader();
    reader.onload=()=>{
     const value=String(reader.result||"");
     if(value.length>90000&&quality>.34)attempt(quality-.12);
     else if(value.length>90000)reject(new Error("A foto convertida excede o limite do servidor."));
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
 const username=$("#edit-username").value.trim(),displayName=$("#edit-display-name").value.trim(),bio=$("#edit-bio").value.trim();
 if(!/^[A-Za-z0-9_]{3,20}$/.test(username)||!displayName){notify("Confira o nome de usuário e o nome de exibição.",true);return;}
 const button=$("#profile-form button[type=submit]");button.disabled=true;
 try{
  let avatarUrl=state.profile.avatarUrl||"";
  if(ONLINE){
   if(state.avatarChanged){
    if(state.avatarPreset){await api("/api/profile/avatar",{method:"POST",body:JSON.stringify({avatar:""})});avatarUrl="";}
    else if(state.avatarPreview){avatarUrl=await imageAsWebp(state.avatarPreview);await api("/api/profile/avatar",{method:"POST",body:JSON.stringify({avatar:avatarUrl})});}
   }
   const result=await api("/api/profile/update",{method:"POST",body:JSON.stringify({username,display_name:displayName,bio,avatar_preset:state.avatarPreset})});
   state.profile={...normalizeUser(result.user),avatarUrl:avatarUrl||normalizeUser(result.user).avatarUrl,demo:false};
  }else{
   avatarUrl=state.avatarPreview||"";
   state.profile={...state.profile,username,displayName,bio,avatarColor:state.avatarColor,avatarPreset:state.avatarPreset,avatarUrl,demo:true};
   localStorage.setItem(PROFILE_KEY,JSON.stringify(state.profile));
  }
  state.avatarChanged=false;closeDialog("profile-dialog");renderAccount();notify("Perfil atualizado.");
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
 const step=Math.max(0,Math.min(4,n));
 if(step>0&&!$("#studio-title").value.trim()){notify("Dê um nome ao projeto no passo 1.",true);state.studioStep=0;return;}
 if(step>0&&!$("#studio-description").value.trim()){notify("Adicione uma descrição curta no passo 1.",true);state.studioStep=0;return;}
 state.studioStep=step;
 $$(".studio-step").forEach(b=>b.classList.toggle("active",Number(b.dataset.step)===step));
 $$(".studio-page").forEach(p=>{const on=Number(p.dataset.page)===step;p.hidden=!on;p.classList.toggle("active",on);});
 $("#studio-back").disabled=step===0;$("#studio-next").hidden=step===4;$("#studio-next").textContent=step===3?"Ir para exportação":"Continuar";$("#studio-step-count").textContent="Etapa "+(step+1)+" de 5";
 updateStudioPreview();
}
function fillStudioFromGame(g){
 state.studioIdea=g;$("#studio-title").value=g.title+" — Projeto DARKZ";$("#studio-category").value=(g.category.split("/")[0]||"Aventura").trim();$("#studio-description").value=g.description;
 $("#studio-prompt").value="Crie uma experiência original inspirada nesta ideia, sem copiar assets, mapas, personagens ou marcas de terceiros.\n\nConceito: "+g.title+"\nDescrição: "+g.description+"\nCategoria: "+g.category+"\n\nRequisitos R36S: 640x480, ARM64/RK3326, Mali-G31, controles D-Pad, B confirma e A volta; assets leves e memória controlada.\n\nEstruture: loop principal, estados de jogo, cenas, UI, entidades e lógica de interação.";
 setView("creators");goStudioStep(2);notify("Ideia de "+g.title+" carregada no Studio.");
}
async function downloadDzxp(){
 const p=projectFromForm();
 if(!p.title||!p.description){notify("Complete o nome e a descrição do projeto antes de exportar.",true);return;}
 const prompt=p.prompt||$("#studio-prompt").value.trim()||("Desenvolva "+p.title+": "+p.description);
 const listed=$("#publish-catalog").checked;
 let savedProject=null;
 if(ONLINE){
  if(!state.profile){notify("Entre na sua conta DARK LOGIN antes de salvar o projeto.",true);openAuth("login");return;}
  try{
   const result=await api("/api/studio/projects",{method:"POST",body:JSON.stringify({title:p.title,category:p.category,description:p.description,prompt,listed})});
   savedProject=result.project;
   state.remoteProjects=state.remoteProjects||[];
   state.remoteProjects.unshift(savedProject);
  }catch(err){notify("Falha ao salvar projeto no servidor: "+err.message,true);return;}
 }else if(state.profile){
  const mine=userGames(),id="user-"+Date.now();
  const entry={id,title:p.title,creator:p.creator,status:"Em desenvolvimento",category:p.category,description:p.description,prompt,tags:[p.category,"Projeto R36S"],art:"art-custom",mark:p.title.toUpperCase().slice(0,18),sub:"DARKZ ORIGINAL",filters:[p.category],listed};
  mine.unshift(entry);saveUserGames(mine);
 }
 const manifest={format:"DARKZBLOX-DZXP",formatVersion:1,packageType:"project-specification",
  project:{id:savedProject?.id||"dzxp-"+Date.now(),title:p.title,category:p.category,status:"Em desenvolvimento",creator:p.creator,description:p.description,prompt,listed},
  target:{device:"R36S",resolution:{width:640,height:480},architecture:"aarch64",soc:"RK3326",cpu:"Cortex-A35",memoryMb:1024,gpu:"Mali-G31",graphicsApi:"OpenGL ES 2.0 target",
   controls:{confirm:"B",back:"A",directional:"D-Pad"},performance:["assets leves","memória controlada","frame pacing estável"]},
  files:[{path:"project.json",kind:"manifest"},{path:"README.txt",kind:"instructions"}],
  limitations:["Este arquivo é um manifesto/especificação e não contém um jogo executável.","A geração de código por IA, compilação e armazenamento de pacotes binários ainda dependem de serviços não conectados."]};
 const blob=new Blob([JSON.stringify(manifest,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=p.title.toLowerCase().replace(/[^a-z0-9]+/g,"-")+".dzxp";
 document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
 if(ONLINE&&listed)await loadCatalogFromServer();
 renderProfileCollections();
 notify(ONLINE?"Projeto salvo no servidor e manifesto .dzxp exportado.":"Projeto-base exportado e salvo localmente.");
}

function init(){
 $$("[data-view-target]").forEach(b=>b.addEventListener("click",()=>{const target=b.dataset.viewTarget;if((target==="profile"||target==="library")&&!state.profile)openAuth("signup");else setView(target);}));
 $("#login-open").addEventListener("click",()=>openAuth("login"));$("#signup-open").addEventListener("click",()=>openAuth("signup"));$("#profile-signup").addEventListener("click",()=>openAuth("signup"));$("#auth-form").addEventListener("submit",submitAuth);
 $("#profile-form").addEventListener("submit",saveProfile);$("#edit-profile-open").addEventListener("click",editProfile);$("#logout-button").addEventListener("click",logout);
 $("#account-trigger").addEventListener("click",()=>{const m=$("#account-dropdown");m.hidden=!m.hidden;$("#account-trigger").setAttribute("aria-expanded",String(!m.hidden));});
 document.addEventListener("click",e=>{if(!e.target.closest(".account-menu"))$("#account-dropdown").hidden=true;});
 $("#search-shortcut").addEventListener("click",()=>{setView("discover");setTimeout(()=>$("#catalog-search").focus(),50);});
 const top=$("#top-search");if(top)top.addEventListener("keydown",e=>{if(e.key==="Enter"){setView("discover");$("#catalog-search").value=top.value;renderCatalog();$("#catalog-search").focus();}});
 $("#catalog-search").addEventListener("input",renderCatalog);
 $$(".filter-chip").forEach(b=>b.addEventListener("click",()=>{state.filter=b.dataset.filter;$$(".filter-chip").forEach(x=>x.classList.toggle("selected",x===b));renderCatalog();}));
 $("#game-favorite").addEventListener("click",async()=>{if(!state.selectedGame)return;if(!state.profile){openAuth("signup");return;}const id=state.selectedGame.slug||state.selectedGame.id,isFav=favorites().includes(id);try{if(ONLINE){await api("/api/catalog/"+encodeURIComponent(id)+"/favorite",{method:isFav?"DELETE":"POST"});state.remoteFavorites=isFav?favorites().filter(x=>x!==id):favorites().concat(id);}else{const ids=favorites();saveFavorites(isFav?ids.filter(x=>x!==id):ids.concat(id));}$("#game-favorite").textContent=favorites().includes(id)?"★ Favoritado":"☆ Favoritar";renderProfileCollections();}catch(err){notify(err.message||"Não foi possível alterar os favoritos.",true);}});
 $("#game-create-similar").addEventListener("click",()=>{if(state.selectedGame){closeDialog("game-dialog");fillStudioFromGame(state.selectedGame);}});
 $$("[data-close-dialog]").forEach(b=>b.addEventListener("click",()=>closeDialog(b.dataset.closeDialog)));
 $("#auth-dialog").addEventListener("cancel",e=>{if(!$("#login-worlds").hidden)e.preventDefault();});
 $("#avatar-file").addEventListener("change",e=>{const file=e.target.files?.[0];if(!file)return;state.avatarChanged=true;if(!["image/png","image/jpeg","image/webp"].includes(file.type)){notify("Escolha PNG, JPG ou WebP.",true);e.target.value="";return;}if(file.size>MAX_AVATAR){notify("A foto precisa ter no máximo 700 KB.",true);e.target.value="";return;}state.avatarFile=file;state.avatarPreset="";$$(".avatar-preset").forEach(b=>b.classList.remove("selected"));const reader=new FileReader();reader.onload=()=>{state.avatarPreview=String(reader.result||"");avatar($("#edit-avatar-preview"),{...state.profile,avatarUrl:state.avatarPreview,avatarPreset:"",avatarColor:state.avatarColor},"avatar-editor");};reader.readAsDataURL(file);});
 $$(".avatar-preset").forEach(b=>b.addEventListener("click",()=>{state.avatarPreset=b.dataset.preset;state.avatarPreview="";state.avatarFile=null;state.avatarChanged=true;$("#avatar-file").value="";$$(".avatar-preset").forEach(x=>x.classList.toggle("selected",x===b));avatar($("#edit-avatar-preview"),{...state.profile,avatarPreset:state.avatarPreset,avatarUrl:"",avatarColor:state.avatarColor},"avatar-editor");}));
 $$(".color-choice").forEach(b=>b.addEventListener("click",()=>{state.avatarColor=b.dataset.avatarColor;$$(".color-choice").forEach(x=>x.classList.toggle("selected",x===b));avatar($("#edit-avatar-preview"),{...state.profile,avatarPreset:state.avatarPreset,avatarUrl:state.avatarPreview,avatarColor:state.avatarColor},"avatar-editor");}));
 $$(".profile-tab").forEach(b=>b.addEventListener("click",()=>switchProfileTab(b.dataset.profileTab)));
 document.addEventListener("click",e=>{const mode=e.target.closest("[data-auth-mode]");if(mode){e.preventDefault();state.mode=mode.dataset.authMode;renderAuth();}});
 $$(".studio-step").forEach(b=>b.addEventListener("click",()=>goStudioStep(Number(b.dataset.step))));
 $("#studio-back").addEventListener("click",()=>goStudioStep(state.studioStep-1));$("#studio-next").addEventListener("click",()=>goStudioStep(state.studioStep+1));
 $("#studio-title").addEventListener("input",updateStudioPreview);$("#studio-category").addEventListener("change",updateStudioPreview);
 $("#studio-description").addEventListener("input",()=>{if(!$("#studio-prompt").value.trim())$("#studio-prompt").value=$("#studio-description").value;updateStudioPreview();});
 $("#catalog-idea-button").addEventListener("click",()=>{if(state.studioIdea){fillStudioFromGame(state.studioIdea);}else{notify("Abra primeiro os detalhes de um jogo do catálogo e escolha Criar parecido com IA.",true);}});
 $("#studio-generate").addEventListener("click",()=>{const p=projectFromForm();if(!p.title||!p.description){notify("Complete o conceito no passo 1.",true);return;}if(!$("#studio-prompt").value.trim())$("#studio-prompt").value="Estruture "+p.title+" para o R36S. "+p.description+" Inclua cenas, lógica, entidades, UI e controles B confirmar/A voltar.";$("#studio-ai-note").textContent="Prompt técnico preparado localmente. A chamada ao modelo de IA ainda não está conectada.";notify("Especificação do prompt preparada.");});
 $("#studio-export").addEventListener("click",downloadDzxp);

 $("#status-details").addEventListener("click",()=>notify(ONLINE?"API DARKZ configurada.":"Login, perfil, favoritos e projetos desta prévia ficam neste navegador. Sincronização online ainda depende do backend DARK LOGIN."));
 document.addEventListener("keydown",e=>{if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();setView("discover");$("#catalog-search").focus();}});
 if(ONLINE){$("#connection-status").classList.add("connected");$("#connection-message").textContent="DARK LOGIN conectado · perfil, catálogo e projetos sincronizados.";}else{$("#connection-message").textContent="Prévia local · perfil, favoritos e projetos são salvos neste navegador.";}
 renderCatalog();renderAuth();loadCatalogFromServer();restoreSession().then(()=>{if(state.profile){$("#login-worlds").hidden=true;setView("home");if(ONLINE)loadServerCollections();}else{$("#login-worlds").hidden=false;setView("home");openAuth("login");}});
}
document.addEventListener("DOMContentLoaded",init);
})();