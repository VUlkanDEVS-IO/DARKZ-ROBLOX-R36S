(function () {
"use strict";
const cfg = window.DARKZ_CONFIG || {};
const API = String(cfg.API_BASE_URL || "").replace(/\/$/, "");
const ONLINE = /^https:\/\//i.test(API);
const PROFILE_KEY = cfg.DEMO_PROFILE_STORAGE_KEY || "darkzblox.demo.profile.v1";
const DEMO_SESSION = cfg.DEMO_SESSION_STORAGE_KEY || "darkzblox.demo.session.v1";
const TOKEN_KEY = cfg.API_TOKEN_STORAGE_KEY || "darkzblox.api.access.v1";
const MAX_AVATAR = Number(cfg.MAX_LOCAL_AVATAR_BYTES || 716800);
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const state = { profile: null, mode: "signup", avatarFile: null, avatarPreview: "", avatarColor: "#d8d1ff", toastTimer: 0 };

function parse(value) { try { return value ? JSON.parse(value) : null; } catch (_) { return null; } }
function demoProfile() { return parse(localStorage.getItem(PROFILE_KEY)); }
function saveDemo(profile) { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); sessionStorage.setItem(DEMO_SESSION, "1"); }
function initials(p) { return ((p && (p.displayName || p.username)) || "DZ").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase() || "DZ"; }
function avatar(el,p,cls) {
  if (!el) return;
  el.className = "avatar " + (cls || "");
  el.style.backgroundColor = p?.avatarColor || "#d8d1ff";
  el.replaceChildren();
  if (p?.avatarUrl) {
    const img = document.createElement("img"); img.src = p.avatarUrl; img.alt = "Foto de perfil"; img.loading = "lazy";
    img.onerror = () => { el.replaceChildren(); const span = document.createElement("span"); span.textContent = initials(p); el.append(span); };
    el.append(img);
  } else { const span = document.createElement("span"); span.textContent = initials(p); el.append(span); }
}
function notify(message,error) {
  const el=$("#toast"); el.textContent=message; el.className="toast show"+(error?" toast-error":"");
  clearTimeout(state.toastTimer); state.toastTimer=setTimeout(()=>el.classList.remove("show"),3600);
}
function showDialog(el) { if (el.showModal) el.showModal(); else el.setAttribute("open",""); }
function closeDialog(id) { const el=document.getElementById(id); if(el?.close)el.close(); else el?.removeAttribute("open"); }
function setView(name) {
  const allowed=["home","discover","friends","creators","profile","library"];
  const target=allowed.includes(name)?name:"home";
  $$(".view").forEach(el=>{const active=el.id==="view-"+target;el.hidden=!active;el.classList.toggle("active",active);});
  $(".nav-link").forEach(el=>el.classList.toggle("active",el.dataset.viewTarget===target));
  $(".side-link").forEach(el=>el.classList.toggle("active",el.dataset.viewTarget===target));
  $("#account-dropdown").hidden=true; $("#account-trigger").setAttribute("aria-expanded","false");
  if(location.hash!=="#"+target)history.replaceState(null,"","#"+target);
  window.scrollTo({top:0,behavior:"smooth"}); if(target==="profile")renderProfile();
}
function renderProfile() {
  const signed=!!state.profile; $("#profile-guest").hidden=signed; $("#profile-content").hidden=!signed;
  if(!signed)return;
  const p=state.profile; avatar($("#profile-avatar"),p,"avatar-profile");
  $("#profile-display-name").textContent=p.displayName||p.username;
  $("#profile-username").textContent="@"+p.username;
  $("#profile-bio").textContent=p.bio||"Ainda não adicionou uma descrição.";
  $("#profile-account-type").textContent=p.demo?"Prévia local":"Conta DARKZ";
  $("#profile-sync-state").textContent=p.demo?"Neste navegador":"Conectada";
}
function renderAccount() {
  const signed=!!state.profile; $("#guest-actions").hidden=signed; $("#account-menu").hidden=!signed;
  if(signed){avatar($("#header-avatar"),state.profile,"avatar-small");$("#header-display-name").textContent=state.profile.displayName||state.profile.username;}
  const welcome=$("#welcome-name"); if(welcome)welcome.textContent=signed?(state.profile.displayName||state.profile.username):"jogador";
  renderProfile();
}
async function api(path,options={}) {
  if(!ONLINE)throw new Error("A API DARKZ não está configurada.");
  const headers=new Headers(options.headers||{}); if(!(options.body instanceof FormData))headers.set("Content-Type","application/json");
  const token=sessionStorage.getItem(TOKEN_KEY); if(token)headers.set("Authorization","Bearer "+token);
  const response=await fetch(API+path,{...options,headers});
  const data=response.status===204?{}:await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||data.error||"Erro da API ("+response.status+")");
  return data;
}
function openAuth(mode) { state.mode=mode||"signup";renderAuth();const gate=$("#login-worlds");$("#auth-dialog").classList.toggle("login-required",!!gate&&!gate.hidden);showDialog($("#auth-dialog")); }
function renderAuth() {
  const signup=state.mode==="signup";
  $("#auth-title").textContent=signup?"Crie sua conta DARKZBLOX.":"Entrar no DARKZBLOX";
  $("#auth-intro").textContent=ONLINE?(signup?"Crie sua conta DARKZ para acessar seu perfil em todos os dispositivos.":"Entre na sua conta DARKZBLOX."):(signup?"Crie um perfil para começar a explorar.":"Acesse o perfil de prévia salvo neste navegador.");
  $("#auth-mode-switch").hidden=false; $$(".mode-option").forEach(b=>b.classList.toggle("active",b.dataset.authMode===state.mode));
  $("#demo-auth-note").hidden=ONLINE; $("#auth-username-field").hidden=ONLINE&&!signup;
  $("#auth-display-field").hidden=!signup; $("#auth-email-field").hidden=!ONLINE; $("#auth-password-field").hidden=!ONLINE;
  $("#auth-email").required=ONLINE;$("#auth-password").required=ONLINE;$("#auth-password").disabled=!ONLINE;$("#auth-password").placeholder=ONLINE?"Mínimo de 10 caracteres":"Disponível quando DARK LOGIN estiver conectado";$("#auth-password-field").hidden=false;$("#auth-username").required=!ONLINE||signup;$("#auth-username").placeholder=signup?"Escolha um nome de usuário":"Seu usuário ou e-mail";$("#auth-username-field span").textContent=signup?"Nome de usuário":"Usuário ou e-mail";$("#auth-display-name").required=signup;
  $("#auth-submit").textContent=ONLINE?(signup?"Criar conta DARKZ":"Entrar"):(signup?"Criar perfil de prévia":"Entrar neste navegador");
  $("#auth-legal").textContent=ONLINE?"A autenticação é processada pela API DARKZ via HTTPS.":"Este modo não cria uma conta online nem envia dados a um servidor. Não informe senha.";
  $("#auth-password").value="";
}
async function submitAuth(e) {
  e.preventDefault();
  const username=$("#auth-username").value.trim(), displayName=$("#auth-display-name").value.trim()||username;
  if((!ONLINE||state.mode==="signup")&&!/^[A-Za-z0-9_]{3,20}$/.test(username)){notify("Use de 3 a 20 caracteres: letras, números ou _.",true);return;}
  const button=$("#auth-submit");button.disabled=true;button.textContent="Aguarde...";
  try {
    if(ONLINE) {
      const signup=state.mode==="signup", result=await api(signup?"/v1/auth/register":"/v1/auth/login",{method:"POST",body:JSON.stringify(signup?{email:$("#auth-email").value.trim(),username,displayName,password:$("#auth-password").value}:{email:$("#auth-email").value.trim(),password:$("#auth-password").value})});
      const token=result.accessToken||result.session?.accessToken, user=result.user||result.profile;
      if(!token||!user)throw new Error("A API deve retornar accessToken e user.");
      sessionStorage.setItem(TOKEN_KEY,token);state.profile={...user,demo:false};
    } else if(state.mode==="signup") {
      state.profile={id:"local-"+(crypto.randomUUID?crypto.randomUUID():Date.now()),username,displayName,bio:"",avatarColor:"#d8d1ff",avatarUrl:"",demo:true};
      saveDemo(state.profile);
    } else {
      const saved=demoProfile();
      if(!saved||saved.username.toLowerCase()!==username.toLowerCase())throw new Error("Perfil local não encontrado. Crie um perfil de prévia primeiro.");
      state.profile={...saved,demo:true};sessionStorage.setItem(DEMO_SESSION,"1");
    }
    closeDialog("auth-dialog");$("#login-worlds").hidden=true;$("#auth-dialog").classList.remove("login-required");renderAccount();notify(ONLINE?"Conta DARKZ conectada.":"Perfil de prévia criado neste navegador.");
  } catch(err){notify(err.message||"Não foi possível continuar.",true);}
  finally{button.disabled=false;renderAuth();}
}
async function restoreSession() {
  if(ONLINE&&sessionStorage.getItem(TOKEN_KEY)) {
    try{const result=await api("/v1/me");state.profile={...(result.user||result.profile||result),demo:false};}
    catch(_){sessionStorage.removeItem(TOKEN_KEY);}
  } else if(!ONLINE&&sessionStorage.getItem(DEMO_SESSION)==="1")state.profile=demoProfile();
  renderAccount();
}
async function logout() {
  try{if(ONLINE&&sessionStorage.getItem(TOKEN_KEY))await api("/v1/auth/logout",{method:"POST",body:"{}"});}catch(_){}
  sessionStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(DEMO_SESSION);state.profile=null;renderAccount();$("#login-worlds").hidden=false;setView("home");openAuth("login");notify("Sessão encerrada neste dispositivo.");
}
function editProfile() {
  if(!state.profile){openAuth("signup");return;}
  $("#edit-display-name").value=state.profile.displayName||"";$("#edit-username").value=state.profile.username||"";$("#edit-bio").value=state.profile.bio||"";
  state.avatarFile=null;state.avatarPreview=state.profile.avatarUrl||"";state.avatarColor=state.profile.avatarColor||"#d8d1ff";
  $$(".color-choice").forEach(b=>b.classList.toggle("selected",b.dataset.avatarColor===state.avatarColor));
  avatar($("#edit-avatar-preview"),state.profile,"avatar-editor");$("#avatar-file").value="";showDialog($("#profile-dialog"));
}
async function saveProfile(e) {
  e.preventDefault();if(!state.profile)return;
  const username=$("#edit-username").value.trim(),displayName=$("#edit-display-name").value.trim(),bio=$("#edit-bio").value.trim();
  if(!/^[A-Za-z0-9_]{3,20}$/.test(username)||!displayName){notify("Confira o nome de usuário e o nome de exibição.",true);return;}
  const button=$("#profile-form button[type=submit]");button.disabled=true;
  try {
    let avatarUrl=state.profile.avatarUrl||"";
    if(ONLINE&&state.avatarFile){const fd=new FormData();fd.append("avatar",state.avatarFile);const uploaded=await api("/v1/me/avatar",{method:"POST",body:fd});avatarUrl=uploaded.avatarUrl||uploaded.url||avatarUrl;}
    else avatarUrl=state.avatarPreview||"";
    const patch={username,displayName,bio,avatarColor:state.avatarColor};
    if(ONLINE){const result=await api("/v1/me/profile",{method:"PATCH",body:JSON.stringify({...patch,avatarUrl})});state.profile={...(result.user||result.profile||state.profile),...patch,avatarUrl,demo:false};}
    else{state.profile={...state.profile,...patch,avatarUrl,demo:true};localStorage.setItem(PROFILE_KEY,JSON.stringify(state.profile));}
    closeDialog("profile-dialog");renderAccount();notify("Perfil atualizado.");
  }catch(err){notify(err.message||"Não foi possível salvar o perfil.",true);}
  finally{button.disabled=false;}
}
function init() {
  $$("[data-view-target]").forEach(b=>b.addEventListener("click",()=>{const target=b.dataset.viewTarget;if((target==="profile"||target==="library")&&!state.profile)openAuth("signup");else setView(target);}));
  $("#login-open").addEventListener("click",()=>openAuth("login"));$("#signup-open").addEventListener("click",()=>openAuth("signup"));
  $("#profile-signup").addEventListener("click",()=>openAuth("signup"));$("#auth-form").addEventListener("submit",submitAuth);
  $("#profile-form").addEventListener("submit",saveProfile);$("#edit-profile-open").addEventListener("click",editProfile);$("#logout-button").addEventListener("click",logout);
  $("#account-trigger").addEventListener("click",()=>{const menu=$("#account-dropdown");menu.hidden=!menu.hidden;$("#account-trigger").setAttribute("aria-expanded",String(!menu.hidden));});
  document.addEventListener("click",e=>{if(!e.target.closest(".account-menu"))$("#account-dropdown").hidden=true;});
  $("#search-shortcut").addEventListener("click",()=>{setView("discover");setTimeout(()=>$("#catalog-search").focus(),60);});
  const topSearch=$("#top-search"); if(topSearch)topSearch.addEventListener("keydown",e=>{if(e.key==="Enter"){setView("discover");$("#catalog-search").value=topSearch.value;$("#catalog-search").dispatchEvent(new Event("input",{bubbles:true}));$("#catalog-search").focus();}});
  const aiGenerate=$("#ai-generate"); if(aiGenerate)aiGenerate.addEventListener("click",()=>{const prompt=$("#ai-prompt").value.trim();if(!prompt){notify("Descreva sua ideia antes de continuar.",true);return;}if(!state.profile){openAuth("signup");return;}notify("A publicação com geração por IA será ativada quando a API DARKZ e o serviço de IA estiverem conectados.");});
  $("#creator-start").addEventListener("click",()=>{if(!state.profile)openAuth("signup");else notify("O portal de upload será ativado após a implantação da API e do storage.");});
  $$("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>{state.mode=b.dataset.authMode;renderAuth();}));
  $$("[data-close-dialog]").forEach(b=>b.addEventListener("click",()=>closeDialog(b.dataset.closeDialog)));
  [$("#auth-dialog"),$("#profile-dialog")].forEach(d=>d.addEventListener("click",e=>{if(e.target===d&&d.id!=="auth-dialog")d.close();}));
  $("#auth-dialog").addEventListener("cancel",e=>{if(!$("#login-worlds").hidden)e.preventDefault();});
  $("#avatar-file").addEventListener("change",e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)){notify("Escolha PNG, JPG ou WebP.",true);e.target.value="";return;}
    if(file.size>MAX_AVATAR){notify("A foto precisa ter no máximo 700 KB nesta prévia.",true);e.target.value="";return;}
    state.avatarFile=file;const reader=new FileReader();reader.onload=()=>{state.avatarPreview=String(reader.result||"");avatar($("#edit-avatar-preview"),{...state.profile,avatarUrl:state.avatarPreview,avatarColor:state.avatarColor},"avatar-editor");};reader.readAsDataURL(file);
  });
  $$(".color-choice").forEach(b=>b.addEventListener("click",()=>{state.avatarColor=b.dataset.avatarColor;$$(".color-choice").forEach(x=>x.classList.toggle("selected",x===b));avatar($("#edit-avatar-preview"),{...state.profile,avatarUrl:state.avatarPreview,avatarColor:state.avatarColor},"avatar-editor");}));
  $$(".filter-chip").forEach(b=>b.addEventListener("click",()=>{$$(".filter-chip").forEach(x=>x.classList.toggle("selected",x===b));notify(b.dataset.filter==="all"?"Todas as categorias selecionadas.":"Os filtros serão aplicados quando o catálogo online estiver conectado.");}));
  $("#catalog-search").addEventListener("input",()=>{if($("#catalog-search").value.trim())notify("A pesquisa será conectada ao catálogo quando a API estiver ativa.");});
  $("#status-details").addEventListener("click",()=>notify(ONLINE?"API configurada. Consulte o contrato da API no README do site.":"GitHub Pages hospeda o frontend. Contas online, perfis na nuvem e uploads exigem a API DARKZ."));
  document.addEventListener("keydown",e=>{if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();setView("discover");$("#catalog-search").focus();}});
  if(ONLINE){$("#connection-status").classList.add("connected");$("#connection-message").textContent="API DARKZ configurada · contas e perfis online habilitados.";}
  renderAuth();restoreSession().then(()=>{if(state.profile){$("#login-worlds").hidden=true;}else{setView("home");$("#login-worlds").hidden=false;openAuth("login");}});if(location.hash)setView(location.hash.slice(1));
}
document.addEventListener("DOMContentLoaded",init);
})();