import {
  PACKAGE_MAX_BYTES,
  deleteStoredPackage,
  getStoredPackage,
  inspectDZXP,
  makeStoredPackageKey,
  putStoredPackage,
  toStoredPackageKey,
  unwrapStoredPackageKey,
} from "./src/package-storage.mjs";

const ALLOWED_ORIGINS=new Set(["https://vulkandevs-io.github.io","https://darkzblox-r36s.pages.dev","https://a4a5073d.darkzblox-r36s.pages.dev","https://06303c0d.darkzblox-r36s.pages.dev","https://main.darkzblox-r36s.pages.dev"]);
const C={"Access-Control-Allow-Headers":"Authorization,Content-Type","Access-Control-Allow-Methods":"GET,POST,PATCH,PUT,DELETE,OPTIONS","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","Permissions-Policy":"camera=(),microphone=(),geolocation=()"};
const J=(x,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{...C,"Content-Type":"application/json"}});
const E=new TextEncoder(),B=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_"),U=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0)),R=n=>{let b=new Uint8Array(n);crypto.getRandomValues(b);return b};
const H=async s=>B(await crypto.subtle.digest("SHA-256",E.encode(s))),P=async(p,s)=>{let k=await crypto.subtle.importKey("raw",E.encode(p),"PBKDF2",false,["deriveBits"]);return B(await crypto.subtle.deriveBits({name:"PBKDF2",salt:s,iterations:100000,hash:"SHA-256"},k,256))};
async function rateLimit(env,key,limit,windowSeconds){const now=Math.floor(Date.now()/1000),windowStart=Math.floor(now/windowSeconds)*windowSeconds;const result=await env.DB.prepare("INSERT INTO rate_limits(rate_key,window_start,hits) VALUES(?,?,1) ON CONFLICT(rate_key) DO UPDATE SET window_start=excluded.window_start,hits=CASE WHEN rate_limits.window_start=excluded.window_start THEN rate_limits.hits+1 ELSE 1 END RETURNING hits").bind(key,windowStart).first();return Number(result?.hits||0)>limit;}
const PUB=u=>({id:u.id,username:u.username,display_name:u.display_name||"",bio:u.bio||"",profile_note:u.profile_note||"",preferred_language:u.preferred_language||"pt-BR",dark_points:u.dark_points,xp:u.xp,level:u.level,created_at:u.created_at,role:u.role||"user",avatar:u.avatar||"",avatar_preset:u.avatar_preset||"",avatar_color:u.avatar_color||"#d8d1ff",profile_banner:u.profile_banner||"",last_seen_at:u.last_seen_at||0});
async function auth(r,e){let t=(r.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");if(!t)return null;let th=await H(t),u=await e.DB.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").bind(th,Math.floor(Date.now()/1000)).first();if(u){const now=Math.floor(Date.now()/1000);if(Number(u.last_seen_at||0)<now-30){await e.DB.prepare("UPDATE users SET last_seen_at=? WHERE id=? AND last_seen_at<?").bind(now,u.id,now-30).run();u.last_seen_at=now;}}return u?{u,th}:null}
async function issue(e,id){let t=B(R(32)),n=Math.floor(Date.now()/1000);await e.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)").bind(await H(t),id,n+2592000,n).run();return t}

const DARKZ_PUBLIC_ROM_CATALOG_V1 = true;
const DARKZ_ROM_SOURCES = {
  "gba-collection": { system:"GBA", label:"Game Boy Advance", allowed:new Set([".zip",".gba"]), details_url:"https://archive.org/details/gba-collection" },
  "ps1-roms": { system:"PS1", label:"PlayStation", allowed:new Set([".chd",".cue",".bin",".iso",".pbp"]), details_url:"https://archive.org/details/ps1-roms" }
};
const DARKZ_ROM_CACHE_KEY = new Request("https://darkz-hrz-store-auth.enzolas140.workers.dev/__internal/darkz-rom-catalog-v1");
async function darkzRomCatalog(){
  const cache = caches.default;
  const cached = await cache.match(DARKZ_ROM_CACHE_KEY);
  if (cached) return new Response(cached.body,{status:200,headers:{...C,"Content-Type":"application/json","Cache-Control":"public, max-age=600","X-DARKZ-Catalog":"HIT"}});
  try {
    const sources = [];
    for (const [identifier,spec] of Object.entries(DARKZ_ROM_SOURCES)) {
      const response = await fetch("https://archive.org/metadata/"+encodeURIComponent(identifier),{headers:{"User-Agent":"DARKZ-HRZ-STORE/1.0 (public catalogue metadata)"}});
      if (!response.ok) throw new Error("Public metadata source returned HTTP "+response.status);
      const payload = await response.json();
      const metadata = payload.metadata || {};
      const files = [];
      for (const entry of (payload.files || [])) {
        const name = String(entry.name || "");
        const ext = (name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
        if (!name || name.includes("/") || name.includes("\\") || !spec.allowed.has(ext)) continue;
        const id = B(E.encode(name));
        files.push({
          id, name, title:name.slice(0,-ext.length), system:spec.system,
          size:Number(entry.size || 0), sha1:String(entry.sha1 || ""), md5:String(entry.md5 || ""),
          format:String(entry.format || ext.slice(1).toUpperCase()),
          download_url:"/api/roms/r36s-download/"+spec.system.toLowerCase()+"/"+id
        });
      }
      sources.push({
        identifier, system:spec.system, label:spec.label, title:String(metadata.title || identifier),
        details_url:spec.details_url, file_count:files.length,
        total_size:files.reduce((sum,item)=>sum+item.size,0),
        license_url:metadata.licenseurl || null, rights:metadata.rights || null,
        availability:"available", files
      });
    }
    const result = new Response(JSON.stringify({sources,registered_records:[],catalogue_only:true}),{
      status:200,headers:{...C,"Content-Type":"application/json","Cache-Control":"public, max-age=600","X-DARKZ-Catalog":"MISS"}
    });
    await cache.put(DARKZ_ROM_CACHE_KEY,result.clone());
    return result;
  } catch (error) {
    return J({error:"Catálogo DARKZ indisponível.",detail:String(error).slice(0,180)},502);
  }
}

const CHAT_DEFAULTS={paused:0,slow_mode_seconds:2,links_blocked:1,max_message_length:300,min_account_age_seconds:300};
const DARKZ_BLOCKED_TERMS=["filho da puta","vai se foder","foda-se","arrombado","retardado"];
function cleanMessage(value){
  return String(value||"").normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g," ").replace(/\s+/g," ").trim();
}
function hasBlockedTerm(value){
  const normalized=String(value||"").normalize("NFKC").toLocaleLowerCase("pt-BR");
  return DARKZ_BLOCKED_TERMS.some(term=>normalized.includes(term));
}
async function chatSettings(env){
  const row=await env.DB.prepare("SELECT paused,slow_mode_seconds,links_blocked,max_message_length,min_account_age_seconds FROM chat_settings WHERE id=1").first();
  return row||CHAT_DEFAULTS;
}
async function blockedPair(env,userId,otherId){
  return !!(await env.DB.prepare("SELECT 1 AS blocked FROM friend_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1")
    .bind(userId,otherId,otherId,userId).first());
}
async function acceptedFriend(env,userId,username){
  const name=String(username||"").trim();
  if(!/^[A-Za-z0-9_]{3,20}$/.test(name))return null;
  return await env.DB.prepare(
    "SELECT u.id,u.username FROM users u "+
    "JOIN friends f1 ON f1.friend_id=u.id AND f1.user_id=? AND f1.status='accepted' "+
    "JOIN friends f2 ON f2.user_id=u.id AND f2.friend_id=? AND f2.status='accepted' "+
    "WHERE u.username=? COLLATE NOCASE AND NOT EXISTS("+
    "SELECT 1 FROM friend_blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))"
  ).bind(userId,userId,name,userId,userId).first();
}
async function chatMessages(env,userId,friendId,after,latest){
  const sql="SELECT m.id,s.username sender,r.username receiver,m.body,m.created_at,m.message_type,m.media_url "+
    "FROM messages m JOIN users s ON s.id=m.sender_id JOIN users r ON r.id=m.receiver_id "+
    "WHERE ((m.sender_id=? AND m.receiver_id=?) OR (m.sender_id=? AND m.receiver_id=?)) AND m.is_deleted=0 "+
    (latest?"ORDER BY m.id DESC LIMIT 50":"AND m.id>? ORDER BY m.id ASC LIMIT 50");
  const stmt=latest
    ?env.DB.prepare(sql).bind(userId,friendId,friendId,userId)
    :env.DB.prepare(sql).bind(userId,friendId,friendId,userId,after);
  const result=await stmt.all(),messages=result.results||[];
  if(latest)messages.reverse();
  return messages;
}
function moderator(user){return ["mod","admin"].includes(String(user?.role||"user"))}
function admin(user){return String(user?.role||"user")==="admin"}
async function modLog(env,modId,action,targetId,details="",messageId=null){
  await env.DB.prepare("INSERT INTO mod_logs(moderator_id,action,target_user_id,target_message_id,details,created_at) VALUES(?,?,?,?,?,?)")
    .bind(modId,action,targetId||null,messageId, String(details||"").slice(0,500),Math.floor(Date.now()/1000)).run();
}
async function requestFriend(env,userId,username){
  const name=String(username||"").trim();
  if(!/^[A-Za-z0-9_]{3,20}$/.test(name))return J({error:"Nome de usuário inválido."},400);
  const target=await env.DB.prepare("SELECT id,username FROM users WHERE username=? COLLATE NOCASE").bind(name).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  if(target.id===userId)return J({error:"Você não pode enviar uma solicitação para si mesmo."},400);
  if(await blockedPair(env,userId,target.id))return J({error:"Não é possível solicitar amizade devido a um bloqueio."},403);
  const current=await env.DB.prepare("SELECT status FROM friends WHERE user_id=? AND friend_id=?").bind(userId,target.id).first();
  if(current?.status==="accepted")return J({ok:true,status:"accepted",message:"Vocês já são amigos."});
  if(current?.status==="pending")return J({ok:true,status:"pending",message:"Solicitação já enviada."});
  const incoming=await env.DB.prepare("SELECT status FROM friends WHERE user_id=? AND friend_id=?").bind(target.id,userId).first();
  if(incoming?.status==="pending")return J({ok:true,status:"incoming",message:"Este usuário já enviou uma solicitação. Aceite-a na sua lista."});
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("INSERT INTO friends(user_id,friend_id,status,created_at) VALUES(?,?, 'pending',?)").bind(userId,target.id,now).run();
  return J({ok:true,status:"pending",username:target.username},201);
}
async function respondFriend(env,userId,username,action){
  const name=String(username||"").trim(),choice=String(action||"").toLowerCase();
  if(!/^[A-Za-z0-9_]{3,20}$/.test(name)||!["accept","decline"].includes(choice))return J({error:"Solicitação ou ação inválida."},400);
  const pending=await env.DB.prepare("SELECT u.id,u.username FROM users u JOIN friends f ON f.user_id=u.id AND f.friend_id=? AND f.status='pending' WHERE u.username=? COLLATE NOCASE")
    .bind(userId,name).first();
  if(!pending)return J({error:"Solicitação não encontrada ou já processada."},404);
  if(await blockedPair(env,userId,pending.id))return J({error:"Remova o bloqueio antes de aceitar esta solicitação."},403);
  if(choice==="accept"){
    await env.DB.batch([
      env.DB.prepare("UPDATE friends SET status='accepted' WHERE user_id=? AND friend_id=? AND status='pending'").bind(pending.id,userId),
      env.DB.prepare("INSERT OR REPLACE INTO friends(user_id,friend_id,status,created_at) VALUES(?,?,'accepted',?)").bind(userId,pending.id,Math.floor(Date.now()/1000))
    ]);
    return J({ok:true,status:"accepted",username:pending.username});
  }
  await env.DB.prepare("DELETE FROM friends WHERE user_id=? AND friend_id=? AND status='pending'").bind(pending.id,userId).run();
  return J({ok:true,status:"declined",username:pending.username});
}
async function darkzRomDownload(system,id){
  const response = await darkzRomCatalog();
  if (!response.ok) return response;
  const catalog = await response.json();
  const source = (catalog.sources || []).find(item=>String(item.system||"").toLowerCase()===system.toLowerCase());
  const file = source && (source.files || []).find(item=>item.id===id);
  if (!source || !file) return J({error:"Arquivo não encontrado no catálogo DARKZ."},404);
  const target = "https://archive.org/download/"+encodeURIComponent(source.identifier)+"/"+encodeURIComponent(file.name)+"?download=1";
  return new Response(null,{status:302,headers:{...C,"Location":target,"Cache-Control":"no-store"}});
}


function parseField(value,fallback=[]){try{return JSON.parse(value||JSON.stringify(fallback));}catch{return fallback;}}
function catalogDTO(row){
  return {id:row.id,slug:row.slug,title:row.title,creator:row.creator_handle,category:row.category,
    filters:parseField(row.filters_json),description:row.description,status:row.is_playable?"Publicado":row.status,
    tags:parseField(row.tags_json),inspirationNote:row.inspiration_note||"",playable:!!row.is_playable,
    createdAt:row.created_at,updatedAt:row.updated_at};
}
function projectDTO(row){
  return {id:row.id,title:row.title,category:row.category,description:row.description,
    prompt:row.prompt,status:row.is_playable?"Publicado":row.status,listed:!!row.listed,playable:!!row.is_playable,packageAvailable:!!row.package_key,version:row.version,
    manifest:parseField(row.manifest_json,{}),createdAt:row.created_at,updatedAt:row.updated_at};
}
async function syncProjectCatalog(env,project,user){
  const id="project-"+project.id;
  const slug="dz-"+project.id.replace(/-/g,"").slice(0,16).toLowerCase();
  const primary=String(project.category||"Experiência").split("/")[0].trim();
  const tags=JSON.stringify([primary,"Projeto R36S","DARKZ Original"]);
  await env.DB.prepare(
    "INSERT INTO experiences(id,slug,title,creator_handle,category,filters_json,description,status,tags_json,inspiration_note,is_listed,is_playable,sort_order,project_id,created_by,created_at,updated_at) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,1,0,500,?,?,?,?) "+
    "ON CONFLICT(project_id) DO UPDATE SET title=excluded.title,creator_handle=excluded.creator_handle,category=excluded.category,filters_json=excluded.filters_json,description=excluded.description,status=excluded.status,tags_json=excluded.tags_json,is_listed=1,updated_at=excluded.updated_at"
  ).bind(id,slug,project.title,"@"+user.username,project.category,JSON.stringify([primary]),project.description,project.status,tags,
    "Projeto criado no DARKZ Studio Web para R36S; assets e código devem ser originais.",project.id,user.id,project.created_at,project.updated_at).run();
}

async function readLimitedPackage(request){
  const declared=Number(request.headers.get("Content-Length")||0);
  if(declared>PACKAGE_MAX_BYTES)throw Object.assign(new Error("O pacote excede o limite gratuito de 25 MiB do Workers KV."),{status:413});
  const reader=request.body?.getReader();
  if(!reader)return new Uint8Array(0);
  const chunks=[];
  let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>PACKAGE_MAX_BYTES){
        await reader.cancel();
        throw Object.assign(new Error("O pacote excede o limite gratuito de 25 MiB do Workers KV."),{status:413});
      }
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return bytes;
}
async function getPackageBytes(env,storedKey){
  const key=unwrapStoredPackageKey(storedKey);
  if(!key||!env.GAMES_KV)return null;
  const value=await getStoredPackage(env.GAMES_KV,key);
  return value?new Uint8Array(value):null;
}
async function removePackage(env,storedKey){
  const key=unwrapStoredPackageKey(storedKey);
  if(!key)return;
  if(!env.GAMES_KV)throw new Error("Binding KV GAMES_KV indisponível.");
  await deleteStoredPackage(env.GAMES_KV,key);
}
function packageResponse(bytes,projectId){
  return new Response(bytes,{status:200,headers:{...C,"Content-Type":"application/zip","Content-Length":String(bytes.byteLength),"Content-Disposition":'attachment; filename="darkzblox-'+projectId+'.dzxp"',"Cache-Control":"private, no-store"}});
}

async function handleRequest(r,e){
if(r.method==="OPTIONS")return new Response(null,{status:204,headers:C});
let p=new URL(r.url).pathname;
try{
if(["POST","PUT","PATCH"].includes(r.method)&&r.body){const type=String(r.headers.get("Content-Type")||"").toLowerCase(),limit=type.includes("application/zip")?PACKAGE_MAX_BYTES:2*1024*1024;const declared=Number(r.headers.get("Content-Length")||0);if(declared>limit)return J({error:"Corpo da requisicao excede o limite permitido."},413);if(!type.includes("application/zip")){const copy=await r.clone().arrayBuffer();if(copy.byteLength>limit)return J({error:"Corpo da requisicao excede 2 MiB."},413);r=new Request(r,{body:copy});}}
if(p==="/api/roms/catalog"&&r.method==="GET")return await darkzRomCatalog();
const darkzRomMatch=p.match(/^\/api\/roms\/(?:r36s-)?download\/(gba|ps1)\/([^/]+)$/i);
if(darkzRomMatch&&r.method==="GET")return await darkzRomDownload(darkzRomMatch[1],darkzRomMatch[2]);

const publicPackageMatch=p.match(/^\/api\/catalog\/([^/]+)\/package$/);
if(publicPackageMatch&&r.method==="GET"){
  const row=await e.DB.prepare("SELECT p.package_key,p.id FROM experiences x JOIN creator_projects p ON p.id=x.project_id WHERE x.slug=? AND x.is_listed=1 AND x.is_playable=1 AND p.listed=1 AND p.package_key<>''").bind(publicPackageMatch[1]).first();
  if(!row||!row.package_key)return J({error:"Pacote público não encontrado."},404);
  if(!e.GAMES_KV)return J({error:"Armazenamento KV de pacotes indisponível."},503);
  const bytes=await getPackageBytes(e,row.package_key);
  if(!bytes)return J({error:"Pacote ausente no armazenamento."},404);
  return packageResponse(bytes,row.id);
}
if(p==="/"||p==="/health"||p==="/api/health")return J({ok:true,service:"DARKZ HRZ STORE AUTH",database:"connected"});
if(p==="/api/auth/register"&&r.method==="POST"){const ip=r.headers.get("CF-Connecting-IP")||"unknown";if(await rateLimit(e,"register:"+ip,5,3600))return J({error:"Muitas tentativas de cadastro. Tente novamente mais tarde."},429);let b=await r.json(),n=String(b.username||"").trim(),pw=String(b.password||""),birth=String(b.birth_date||""),gender=String(b.gender||""),display=String(b.display_name||n).trim().slice(0,32);if(!/^[A-Za-z0-9_]{3,20}$/.test(n))return J({error:"Nome: 3-20 caracteres, letras, numeros ou _."},400);if(pw.length<10||pw.length>128)return J({error:"A senha precisa ter entre 10 e 128 caracteres."},400);const birthValue=new Date(birth+"T00:00:00.000Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||Number.isNaN(birthValue.getTime())||birthValue.toISOString().slice(0,10)!==birth||birth>new Date().toISOString().slice(0,10)||birth<"1900-01-01")return J({error:"Informe uma data de nascimento valida."},400);if(!["","female","male","non_binary","other"].includes(gender))return J({error:"Genero inv?lido."},400);let s=R(16),id=crypto.randomUUID(),now=Math.floor(Date.now()/1000);try{await e.DB.prepare("INSERT INTO users(id,username,password_salt,password_hash,created_at,updated_at,dark_points,xp,level,display_name,birth_date,gender) VALUES(?,?,?,?,?,?,0,0,1,?,?,?)").bind(id,n,B(s),await P(pw,s),now,now,display,birth,gender).run()}catch(x){if(String(x).includes("UNIQUE"))return J({error:"Nome de usuario ja existe."},409);throw x}let token=await issue(e,id),u={id,username:n,display_name:display,dark_points:0,xp:0,level:1,created_at:now};return J({ok:true,token,user:PUB(u)},201)}
if(p==="/api/auth/login"&&r.method==="POST"){let b=await r.json(),username=String(b.username||"").trim().slice(0,64),ip=r.headers.get("CF-Connecting-IP")||"unknown";if(await rateLimit(e,"login-ip:"+ip,30,900)||await rateLimit(e,"login-user:"+await H(username.toLowerCase()),10,900))return J({error:"Muitas tentativas de login. Aguarde 15 minutos."},429);let u=await e.DB.prepare("SELECT * FROM users WHERE username=? COLLATE NOCASE").bind(username).first();if(!u||await P(String(b.password||""),U(u.password_salt))!==u.password_hash)return J({error:"Usuário ou senha incorretos."},401);if(u.is_banned)return J({error:"Esta conta está banida."},403);const now=Math.floor(Date.now()/1000);await e.DB.prepare("UPDATE users SET last_seen_at=? WHERE id=?").bind(now,u.id).run();u.last_seen_at=now;return J({ok:true,token:await issue(e,u.id),user:PUB(u)})}
let a=await auth(r,e);
if(p==="/api/auth/me"&&r.method==="GET")return a?J({authenticated:true,user:PUB(a.u)}):J({authenticated:false},401);
if(p==="/api/auth/logout"&&r.method==="POST"){if(a)await e.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(a.th).run();return J({ok:true})}
if(p==="/api/auth/password"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),current=String(b.current_password||""),next=String(b.new_password||"");
  if(next.length<8||next.length>128)return J({error:"A nova senha precisa ter entre 8 e 128 caracteres."},400);
  if(next===current)return J({error:"A nova senha precisa ser diferente da atual."},400);
  if(await P(current,U(a.u.password_salt))!==a.u.password_hash)return J({error:"A senha atual está incorreta."},403);
  const salt=R(16),saltText=B(salt),hash=await P(next,salt),now=Math.floor(Date.now()/1000);
  await e.DB.prepare("UPDATE users SET password_salt=?,password_hash=?,updated_at=? WHERE id=?").bind(saltText,hash,now,a.u.id).run();
  await e.DB.prepare("DELETE FROM sessions WHERE user_id=? AND token_hash<>?").bind(a.u.id,a.th).run();
  const updated=await e.DB.prepare("SELECT * FROM users WHERE id=?").bind(a.u.id).first();
  return J({ok:true,user:PUB(updated),other_sessions_revoked:true});
}
if(p==="/api/profile"&&r.method==="GET"){if(!a)return J({error:"Faça login."},401);let x=await e.DB.prepare("SELECT event_type,COUNT(*) total FROM events WHERE user_id=? GROUP BY event_type").bind(a.u.id).all();return J({user:PUB(a.u),private_note:a.u.private_note||"",events:x.results||[]})}
if(p==="/api/profile/update"&&r.method==="POST"){
  if(!a)return J({error:"Fa?a login."},401);
  const b=await r.json();
  const clean=(v,max)=>Array.from(String(v||"").normalize("NFC").replace(/[\u0000-\u001F\u007F-\u009F]/g," ").replace(/\s+/g," ").trim()).slice(0,max).join("");
  const cleanNote=(v,max)=>String(v||"").normalize("NFC").replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g,"").trim().slice(0,max);
  const has=key=>Object.prototype.hasOwnProperty.call(b,key);
  const username=has("username")?clean(b.username,20):String(a.u.username||"");
  if(!/^[A-Za-z0-9_]{3,20}$/.test(username))return J({error:"Nome de usu?rio inv?lido."},400);
  const preset=has("avatar")&&String(b.avatar||"")?"":(has("avatar_preset")?String(b.avatar_preset||""):String(a.u.avatar_preset||""));
  if(!["","shadow","ember","frost","void","bacon"].includes(preset))return J({error:"Avatar predefinido inv?lido."},400);
  const display=has("display_name")?clean(b.display_name,64):String(a.u.display_name||"");
  const plainDisplay=display.replace(new RegExp(String.fromCharCode(167)+"[0-9a-fk-or]","gi"),"");
  const bio=has("bio")?clean(b.bio,180):String(a.u.bio||"");
  const note=has("profile_note")?clean(b.profile_note,80):String(a.u.profile_note||"");
  const privateNote=has("private_note")?cleanNote(b.private_note,1000):String(a.u.private_note||"");
  const avatarColor=has("avatar_color")?String(b.avatar_color||"#d8d1ff"):String(a.u.avatar_color||"#d8d1ff");
  if(!/^#[0-9a-fA-F]{6}$/.test(avatarColor))return J({error:"Cor de avatar inv?lida."},400);
  const avatar=has("avatar")?String(b.avatar||""):String(a.u.avatar||"");
  const banner=has("profile_banner")?String(b.profile_banner||""):String(a.u.profile_banner||"");
  const checkWebp=(value,label)=>{if(!value)return "";if(!value.startsWith("data:image/webp;base64,")||!new RegExp("^[A-Za-z0-9+/]+=*$").test(value.slice(23))||value.length>180000)return "O "+label+" precisa ser WEBP e ter at? 135 KB.";try{const raw=atob(value.slice(23));if(raw.length<16||raw.slice(0,4)!=="RIFF"||raw.slice(8,12)!=="WEBP")return "Arquivo WEBP de "+label+" inv?lido.";}catch{return "Arquivo de "+label+" inv?lido.";}return "";};
  const avatarError=checkWebp(avatar,"avatar");if(avatarError)return J({error:avatarError},400);
  const bannerError=checkWebp(banner,"banner");if(bannerError)return J({error:bannerError},400);
  const language=has("preferred_language")?String(b.preferred_language||"pt-BR"):String(a.u.preferred_language||"pt-BR");
  if(display&&(plainDisplay.length<2||plainDisplay.length>32||!/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(plainDisplay)))return J({error:"Nome de exibi??o inv?lido. Use letras, n?meros, espa?os, ponto, h?fen, _ e c?digos ?."},400);
  if(!["pt-BR","en-US","es-ES"].includes(language))return J({error:"Idioma inv?lido."},400);
  if(display){const taken=await e.DB.prepare("SELECT id FROM users WHERE id<>? AND (username=? COLLATE NOCASE OR display_name=? COLLATE NOCASE) LIMIT 1").bind(a.u.id,display,display).first();if(taken)return J({error:"Esse nome j? est? sendo usado por outra conta."},409);}
  const now=Math.floor(Date.now()/1000);
  try{await e.DB.prepare("UPDATE users SET username=?,display_name=?,bio=?,profile_note=?,private_note=?,preferred_language=?,avatar_preset=?,avatar_color=?,avatar=?,profile_banner=?,updated_at=? WHERE id=?").bind(username,display,bio,note,privateNote,language,preset,avatarColor,avatar,banner,now,a.u.id).run();}
  catch(err){if(String(err).includes("DISPLAY_NAME_TAKEN")||String(err).includes("UNIQUE"))return J({error:"Esse nome j? est? sendo usado por outra conta."},409);throw err;}
  const updated=await e.DB.prepare("SELECT * FROM users WHERE id=?").bind(a.u.id).first();
  return J({ok:true,user:PUB(updated),private_note:updated.private_note||""});
}
if(p==="/api/profile/public"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  const name=String(new URL(r.url).searchParams.get("username")||"").trim();
  if(!/^[A-Za-z0-9_]{3,20}$/.test(name))return J({error:"Nome de usuário inválido."},400);
  const player=await e.DB.prepare("SELECT id,username,display_name,bio,profile_note,avatar,avatar_color,avatar_preset,profile_banner,dark_points,xp,level,created_at,last_seen_at FROM users WHERE username=? COLLATE NOCASE").bind(name).first();
  if(!player)return J({error:"Jogador não encontrado."},404);
  return J({user:PUB(player)});
}
if(p==="/api/profile/avatar"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),avatar=String(b.avatar||"");
  if(avatar && (!/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(avatar)||avatar.length>180000))return J({error:"A foto precisa ser WEBP e ter até 64 KB."},400);
  if(avatar){
    try{const raw=atob(avatar.slice(avatar.indexOf(",")+1));if(raw.length<16||raw.slice(0,4)!=="RIFF"||raw.slice(8,12)!=="WEBP")return J({error:"Arquivo WEBP inválido."},400);}catch{return J({error:"Arquivo de foto inválido."},400);}
  }
  await e.DB.prepare("UPDATE users SET avatar=?,updated_at=? WHERE id=?").bind(avatar,Math.floor(Date.now()/1000),a.u.id).run();
  const updated=await e.DB.prepare("SELECT * FROM users WHERE id=?").bind(a.u.id).first();
  return J({ok:true,user:PUB(updated)});
}
if(p==="/api/profile/event"&&r.method==="POST"){if(!a)return J({error:"Faça login."},401);let b=await r.json(),v={favorite_added:50,game_added:10,rom_downloaded:15,rom_installed:20,device_connected:50,port_opened:2,profile_created:100,avatar_customized:75,favorite_collection:100,project_created:250},t=String(b.type||""),ref=String(b.ref||t).slice(0,120);if(!(t in v))return J({error:"Evento inválido."},400);let now=Math.floor(Date.now()/1000),x=v[t],ins=await e.DB.prepare("INSERT OR IGNORE INTO events(user_id,event_type,event_ref,created_at) VALUES(?,?,?,?)").bind(a.u.id,t,ref,now).run();if(ins.meta?.changes)await e.DB.prepare("UPDATE users SET xp=xp+?,dark_points=dark_points+?,level=1+CAST((xp+?)/250 AS INTEGER),updated_at=? WHERE id=?").bind(x,Math.max(1,Math.floor(x/5)),x,now,a.u.id).run();let u=await e.DB.prepare("SELECT * FROM users WHERE id=?").bind(a.u.id).first();return J({ok:true,user:PUB(u)})}
if(p==="/api/friends"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  const [f,i,o]=await Promise.all([
    e.DB.prepare("SELECT u.username,u.display_name,u.bio,u.profile_note,u.avatar,u.dark_points,u.last_seen_at,f.created_at FROM friends f JOIN users u ON u.id=f.friend_id WHERE f.user_id=? AND f.status='accepted' AND EXISTS(SELECT 1 FROM friends r WHERE r.user_id=u.id AND r.friend_id=f.user_id AND r.status='accepted') AND NOT EXISTS(SELECT 1 FROM friend_blocks b WHERE (b.blocker_id=f.user_id AND b.blocked_id=f.friend_id) OR (b.blocker_id=f.friend_id AND b.blocked_id=f.user_id)) ORDER BY u.username COLLATE NOCASE").bind(a.u.id).all(),
    e.DB.prepare("SELECT u.username,u.display_name,f.created_at FROM friends f JOIN users u ON u.id=f.user_id WHERE f.friend_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50").bind(a.u.id).all(),
    e.DB.prepare("SELECT u.username,u.display_name,f.created_at FROM friends f JOIN users u ON u.id=f.friend_id WHERE f.user_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50").bind(a.u.id).all()
  ]);
  return J({friends:f.results||[],incoming_requests:i.results||[],outgoing_requests:o.results||[]});
}
if((p==="/api/friends/request"||p==="/api/friends/add")&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json();return await requestFriend(e,a.u.id,b.username);
}
if(p==="/api/friends/respond"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json();return await respondFriend(e,a.u.id,b.username,b.action);
}
if(p==="/api/friends/cancel"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),target=await e.DB.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  const result=await e.DB.prepare("DELETE FROM friends WHERE user_id=? AND friend_id=? AND status='pending'").bind(a.u.id,target.id).run();
  return result.meta?.changes?J({ok:true}):J({error:"Solicitação pendente não encontrada."},404);
}
if(p==="/api/friends/remove"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),target=await e.DB.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  await e.DB.batch([
    e.DB.prepare("DELETE FROM friends WHERE user_id=? AND friend_id=?").bind(a.u.id,target.id),
    e.DB.prepare("DELETE FROM friends WHERE user_id=? AND friend_id=?").bind(target.id,a.u.id)
  ]);
  return J({ok:true});
}
if(p==="/api/users/blocked"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  const x=await e.DB.prepare("SELECT u.username,b.created_at FROM friend_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=? ORDER BY b.created_at DESC LIMIT 100").bind(a.u.id).all();
  return J({blocked:x.results||[]});
}
if(p==="/api/users/block"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),target=await e.DB.prepare("SELECT id,username FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  if(target.id===a.u.id)return J({error:"Você não pode bloquear sua própria conta."},400);
  await e.DB.prepare("INSERT OR IGNORE INTO friend_blocks(blocker_id,blocked_id,created_at) VALUES(?,?,?)").bind(a.u.id,target.id,Math.floor(Date.now()/1000)).run();
  return J({ok:true,username:target.username});
}
if(p==="/api/users/unblock"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),target=await e.DB.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  await e.DB.prepare("DELETE FROM friend_blocks WHERE blocker_id=? AND blocked_id=?").bind(a.u.id,target.id).run();
  return J({ok:true});
}
if(p==="/api/chat/messages"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  if(a.u.is_banned)return J({error:"Sua conta está suspensa do DARKZ Social."},403);
  const url=new URL(r.url),username=String(url.searchParams.get("with")||"").trim(),after=Number(url.searchParams.get("after")||"0");
  if(!Number.isSafeInteger(after)||after<0)return J({error:"Cursor inválido."},400);
  const friend=await acceptedFriend(e,a.u.id,username);
  if(!friend)return J({error:"Chat disponível apenas entre amigos aceitos e não bloqueados."},403);
  const messages=await chatMessages(e,a.u.id,friend.id,after,after===0);
  const friendProfile=await e.DB.prepare("SELECT username,avatar,dark_points,last_seen_at FROM users WHERE id=?").bind(friend.id).first();
  return J({messages,cursor:messages.length?messages[messages.length-1].id:after,friend:{username:friendProfile.username,avatar:friendProfile.avatar||"",dark_points:friendProfile.dark_points||0,last_seen_at:friendProfile.last_seen_at||0}});
}
if(p==="/api/chat/messages"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const now=Math.floor(Date.now()/1000),b=await r.json(),username=String(b.with||"").trim(),settings=await chatSettings(e);
  if(a.u.is_banned)return J({error:"Sua conta está suspensa do DARKZ Social."},403);
  if(settings.paused)return J({error:"O chat está temporariamente pausado pela moderação."},503);
  if(Number(a.u.muted_until||0)>now)return J({error:"Sua conta está silenciada até "+new Date(Number(a.u.muted_until)*1000).toISOString()+"."},403);
  if(now-Number(a.u.created_at||now)<Number(settings.min_account_age_seconds||300))return J({error:"Para enviar mensagens, aguarde cinco minutos após criar sua conta."},403);
  const messageType=String(b.message_type||"text"),mediaUrl=String(b.media_url||"");
  let body=cleanMessage(b.message);
  const maxLength=Math.min(500,Math.max(100,Number(settings.max_message_length)||300));
  if(messageType==="gif"){
    if(!/^https:\/\/media\.gifsnap\.com\/gifs\/[A-Za-z0-9_-]+\.(?:gif|webp)$/i.test(mediaUrl))return J({error:"GIF não permitido. Escolha um GIF do catálogo."},400);
    body=cleanMessage(b.caption||"GIF").slice(0,80)||"GIF";
  }else if(messageType!=="text")return J({error:"Tipo de mensagem inválido."},400);
  if(!body||body.length>maxLength)return J({error:"A mensagem deve ter entre 1 e "+maxLength+" caracteres."},400);
  if(settings.links_blocked&&/(https?:\/\/|www\.[^\s]+|discord\.gg\/|t\.me\/)/i.test(body))return J({error:"Links externos estão bloqueados no chat para proteger a comunidade."},400);
  if(hasBlockedTerm(body))return J({error:"A mensagem foi bloqueada pelo filtro de linguagem da comunidade."},400);
  const friend=await acceptedFriend(e,a.u.id,username);
  if(!friend)return J({error:"Só é possível conversar com amigos aceitos e não bloqueados."},403);
  const interval=Math.max(2,Number(settings.slow_mode_seconds)||2);
  const gate=await e.DB.prepare("UPDATE users SET last_msg_at=? WHERE id=? AND last_msg_at<=? AND muted_until<=? AND is_banned=0")
    .bind(now,a.u.id,now-interval,now).run();
  if(!gate.meta?.changes)return J({error:"Aguarde "+interval+" segundos antes de enviar outra mensagem."},429);
  const inserted=await e.DB.prepare("INSERT INTO messages(sender_id,receiver_id,body,created_at,message_type,media_url) VALUES(?,?,?,?,?,?)")
    .bind(a.u.id,friend.id,body,now,messageType,mediaUrl||null).run();
  const id=inserted.meta?.last_row_id;
  const message=await e.DB.prepare("SELECT m.id,s.username sender,r.username receiver,m.body,m.created_at,m.message_type,m.media_url FROM messages m JOIN users s ON s.id=m.sender_id JOIN users r ON r.id=m.receiver_id WHERE m.id=?")
    .bind(id).first();
  return J({ok:true,message},201);
}
if(p==="/api/groups"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  const x=await e.DB.prepare("SELECT g.id,g.name,g.owner_id,g.created_at,g.updated_at,m.member_role,(SELECT COUNT(*) FROM chat_group_members cm WHERE cm.group_id=g.id) member_count,(SELECT body FROM chat_group_messages gm WHERE gm.group_id=g.id AND gm.is_deleted=0 ORDER BY gm.id DESC LIMIT 1) last_message,(SELECT message_type FROM chat_group_messages gm WHERE gm.group_id=g.id AND gm.is_deleted=0 ORDER BY gm.id DESC LIMIT 1) last_message_type,(SELECT created_at FROM chat_group_messages gm WHERE gm.group_id=g.id AND gm.is_deleted=0 ORDER BY gm.id DESC LIMIT 1) last_message_at FROM chat_groups g JOIN chat_group_members m ON m.group_id=g.id WHERE m.user_id=? ORDER BY COALESCE((SELECT MAX(id) FROM chat_group_messages gm WHERE gm.group_id=g.id),g.id) DESC LIMIT 50").bind(a.u.id).all();
  return J({groups:x.results||[]});
}
if(p==="/api/groups"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),name=cleanMessage(b.name).slice(0,32),names=Array.isArray(b.members)?b.members:[];
  if(name.length<3||names.length<1||names.length>11)return J({error:"Escolha um nome de 3 a 32 caracteres e de 1 a 11 amigos."},400);
  const unique=[...new Set(names.map(x=>String(x||"").trim().toLowerCase()))];
  if(unique.length!==names.length)return J({error:"Há nomes repetidos na seleção."},400);
  const memberRows=[];
  for(const username of unique){
    const friend=await acceptedFriend(e,a.u.id,username);
    if(!friend)return J({error:"Todos os participantes precisam ser amigos aceitos: "+username},403);
    memberRows.push(friend);
  }
  const now=Math.floor(Date.now()/1000);
  const created=await e.DB.prepare("INSERT INTO chat_groups(owner_id,name,created_at,updated_at) VALUES(?,?,?,?)").bind(a.u.id,name,now,now).run();
  const groupId=Number(created.meta?.last_row_id);
  const stmts=[e.DB.prepare("INSERT INTO chat_group_members(group_id,user_id,member_role,joined_at) VALUES(?,?,'owner',?)").bind(groupId,a.u.id,now),...memberRows.map(u=>e.DB.prepare("INSERT INTO chat_group_members(group_id,user_id,member_role,joined_at) VALUES(?,?,'member',?)").bind(groupId,u.id,now))];
  await e.DB.batch(stmts);
  return J({ok:true,group:{id:groupId,name,member_count:memberRows.length+1}},201);
}
const groupMatch=p.match(/^\/api\/groups\/(\d+)\/(messages|members|leave)$/);
if(groupMatch){
  if(!a)return J({error:"Faça login."},401);
  const groupId=Number(groupMatch[1]),action=groupMatch[2];
  const membership=await e.DB.prepare("SELECT member_role FROM chat_group_members WHERE group_id=? AND user_id=?").bind(groupId,a.u.id).first();
  if(!membership)return J({error:"Você não participa deste grupo."},403);
  if(action==="members"&&r.method==="GET"){
    const x=await e.DB.prepare("SELECT u.username,u.avatar,u.dark_points,u.last_seen_at,m.member_role FROM chat_group_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY CASE m.member_role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,u.username COLLATE NOCASE LIMIT 50").bind(groupId).all();
    return J({members:x.results||[]});
  }
  if(action==="messages"&&r.method==="GET"){
    const url=new URL(r.url),after=Number(url.searchParams.get("after")||"0");
    if(!Number.isSafeInteger(after)||after<0)return J({error:"Cursor inválido."},400);
    const latest=after===0,sql="SELECT m.id,u.username sender,u.avatar sender_avatar,m.body,m.message_type,m.media_url,m.created_at FROM chat_group_messages m JOIN users u ON u.id=m.sender_id WHERE m.group_id=? AND m.is_deleted=0 "+(latest?"ORDER BY m.id DESC LIMIT 50":"AND m.id>? ORDER BY m.id ASC LIMIT 50");
    const q=latest?await e.DB.prepare(sql).bind(groupId).all():await e.DB.prepare(sql).bind(groupId,after).all();
    const messages=q.results||[];if(latest)messages.reverse();
    return J({messages,cursor:messages.length?messages[messages.length-1].id:after});
  }
  if(action==="messages"&&r.method==="POST"){
    const now=Math.floor(Date.now()/1000),b=await r.json(),settings=await chatSettings(e);
    if(a.u.is_banned)return J({error:"Sua conta está suspensa do DARKZ Social."},403);
    if(settings.paused)return J({error:"O chat está temporariamente pausado pela moderação."},503);
    if(Number(a.u.muted_until||0)>now)return J({error:"Sua conta está silenciada."},403);
    if(now-Number(a.u.created_at||now)<Number(settings.min_account_age_seconds||300))return J({error:"Aguarde cinco minutos após criar sua conta."},403);
    const messageType=String(b.message_type||"text"),mediaUrl=String(b.media_url||"");let body=cleanMessage(b.message);
    const maxLength=Math.min(500,Math.max(100,Number(settings.max_message_length)||300));
    if(messageType==="gif"){
      if(!/^https:\/\/media\.gifsnap\.com\/gifs\/[A-Za-z0-9_-]+\.(?:gif|webp)$/i.test(mediaUrl))return J({error:"GIF não permitido."},400);
      body=cleanMessage(b.caption||"GIF").slice(0,80)||"GIF";
    }else if(messageType!=="text")return J({error:"Tipo de mensagem inválido."},400);
    if(!body||body.length>maxLength)return J({error:"A mensagem deve ter entre 1 e "+maxLength+" caracteres."},400);
    if(messageType==="text"&&settings.links_blocked&&/(https?:\/\/|www\.[^\s]+|discord\.gg\/|t\.me\/)/i.test(body))return J({error:"Links externos estão bloqueados."},400);
    if(hasBlockedTerm(body))return J({error:"A mensagem foi bloqueada pelo filtro de linguagem."},400);
    const interval=Math.max(2,Number(settings.slow_mode_seconds)||2);
    const gate=await e.DB.prepare("UPDATE users SET last_msg_at=? WHERE id=? AND last_msg_at<=? AND muted_until<=? AND is_banned=0").bind(now,a.u.id,now-interval,now).run();
    if(!gate.meta?.changes)return J({error:"Aguarde "+interval+" segundos antes de enviar outra mensagem."},429);
    const ins=await e.DB.prepare("INSERT INTO chat_group_messages(group_id,sender_id,body,message_type,media_url,created_at) VALUES(?,?,?,?,?,?)").bind(groupId,a.u.id,body,messageType,mediaUrl||null,now).run();
    const msg=await e.DB.prepare("SELECT m.id,u.username sender,u.avatar sender_avatar,m.body,m.message_type,m.media_url,m.created_at FROM chat_group_messages m JOIN users u ON u.id=m.sender_id WHERE m.id=?").bind(ins.meta?.last_row_id).first();
    await e.DB.prepare("UPDATE chat_groups SET updated_at=? WHERE id=?").bind(now,groupId).run();
    return J({ok:true,message:msg},201);
  }
  if(action==="leave"&&r.method==="POST"){
    if(membership.member_role==="owner"){
      const next=await e.DB.prepare("SELECT user_id FROM chat_group_members WHERE group_id=? AND user_id<>? ORDER BY joined_at, user_id LIMIT 1").bind(groupId,a.u.id).first();
      if(!next){await e.DB.prepare("DELETE FROM chat_groups WHERE id=?").bind(groupId).run();return J({ok:true,deleted:true});}
      await e.DB.batch([
        e.DB.prepare("UPDATE chat_groups SET owner_id=?,updated_at=? WHERE id=?").bind(next.user_id,Math.floor(Date.now()/1000),groupId),
        e.DB.prepare("UPDATE chat_group_members SET member_role='owner' WHERE group_id=? AND user_id=?").bind(groupId,next.user_id),
        e.DB.prepare("DELETE FROM chat_group_members WHERE group_id=? AND user_id=?").bind(groupId,a.u.id)
      ]);
    }else await e.DB.prepare("DELETE FROM chat_group_members WHERE group_id=? AND user_id=?").bind(groupId,a.u.id).run();
    return J({ok:true});
  }
}
if(p==="/api/chat/report"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),messageId=Number(b.message_id),reason=String(b.reason||"").trim();
  const allowed=["spam","harassment","inappropriate","suspicious_link","other"];
  if(!Number.isSafeInteger(messageId)||messageId<1||!allowed.includes(reason))return J({error:"Denúncia inválida."},400);
  const msg=await e.DB.prepare("SELECT id,sender_id,receiver_id FROM messages WHERE id=? AND receiver_id=? AND is_deleted=0").bind(messageId,a.u.id).first();
  if(!msg)return J({error:"Mensagem não encontrada para esta conta."},404);
  try{
    await e.DB.prepare("INSERT INTO reports(message_id,reporter_id,reported_user_id,reason,status,created_at) VALUES(?,?,?,?,'open',?)")
      .bind(messageId,a.u.id,msg.sender_id,reason,Math.floor(Date.now()/1000)).run();
  }catch(err){if(String(err).includes("UNIQUE"))return J({error:"Você já denunciou esta mensagem."},409);throw err;}
  return J({ok:true,status:"open"},201);
}
if(p==="/api/moderation/queue"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  const x=await e.DB.prepare("SELECT r.id report_id,r.reason,r.status,r.created_at,m.id message_id,m.body message_body,m.is_deleted,s.username sender,rep.username reporter FROM reports r JOIN messages m ON m.id=r.message_id JOIN users s ON s.id=r.reported_user_id JOIN users rep ON rep.id=r.reporter_id WHERE r.status='open' ORDER BY r.created_at DESC LIMIT 50").all();
  return J({reports:x.results||[]});
}
if(p==="/api/moderation/report/resolve"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  const b=await r.json(),id=Number(b.report_id),status=["resolved","ignored"].includes(b.status)?b.status:"";
  if(!Number.isSafeInteger(id)||id<1||!status)return J({error:"Ação de denúncia inválida."},400);
  await e.DB.prepare("UPDATE reports SET status=? WHERE id=? AND status='open'").bind(status,id).run();
  await modLog(e,a.u.id,"report_"+status,null,"Report #"+id);
  return J({ok:true,status});
}
if(p==="/api/moderation/message/delete"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  const b=await r.json(),id=Number(b.message_id);
  const msg=await e.DB.prepare("SELECT id,sender_id FROM messages WHERE id=?").bind(id).first();
  if(!msg)return J({error:"Mensagem não encontrada."},404);
  await e.DB.prepare("UPDATE messages SET is_deleted=1,deleted_at=?,deleted_by=? WHERE id=?").bind(Math.floor(Date.now()/1000),a.u.id,id).run();
  await e.DB.prepare("UPDATE reports SET status='resolved' WHERE message_id=? AND status='open'").bind(id).run();
  await modLog(e,a.u.id,"delete_message",msg.sender_id,"Mensagem removida pela moderação",id);
  return J({ok:true});
}
if(p==="/api/moderation/user/mute"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  const b=await r.json(),name=String(b.username||"").trim(),duration=Number(b.duration_seconds);
  if(![600,3600,86400].includes(duration))return J({error:"Duração inválida. Use 10 min, 1 hora ou 1 dia."},400);
  const target=await e.DB.prepare("SELECT id,username,role FROM users WHERE username=? COLLATE NOCASE").bind(name).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  if(target.id===a.u.id|| (target.role==="admin"&&!admin(a.u)))return J({error:"Você não pode aplicar esta punição a essa conta."},403);
  const until=Math.floor(Date.now()/1000)+duration;
  await e.DB.prepare("UPDATE users SET muted_until=? WHERE id=?").bind(until,target.id).run();
  await modLog(e,a.u.id,"mute",target.id,"Silenciado por "+duration+" segundos");
  return J({ok:true,muted_until:until});
}
if(p==="/api/moderation/user/unmute"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  const b=await r.json(),target=await e.DB.prepare("SELECT id,role FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  if(target.role==="admin"&&!admin(a.u))return J({error:"Ação não permitida."},403);
  await e.DB.prepare("UPDATE users SET muted_until=0 WHERE id=?").bind(target.id).run();
  await modLog(e,a.u.id,"unmute",target.id,"Silenciamento removido");
  return J({ok:true});
}
if(p==="/api/moderation/user/ban"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!admin(a.u))return J({error:"Somente administradores podem banir contas."},403);
  const b=await r.json(),target=await e.DB.prepare("SELECT id,role FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  if(target.id===a.u.id||target.role==="admin")return J({error:"Esta conta não pode ser banida por esta ação."},403);
  await e.DB.batch([
    e.DB.prepare("UPDATE users SET is_banned=1 WHERE id=?").bind(target.id),
    e.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(target.id)
  ]);
  await modLog(e,a.u.id,"ban",target.id,"Conta banida; sessões revogadas");
  return J({ok:true});
}
if(p==="/api/moderation/user/unban"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!admin(a.u))return J({error:"Somente administradores podem remover banimentos."},403);
  const b=await r.json(),target=await e.DB.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").bind(String(b.username||"").trim()).first();
  if(!target)return J({error:"Usuário não encontrado."},404);
  await e.DB.prepare("UPDATE users SET is_banned=0,muted_until=0 WHERE id=?").bind(target.id).run();
  await modLog(e,a.u.id,"unban",target.id,"Banimento removido");
  return J({ok:true});
}
if(p==="/api/moderation/settings"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  return J({settings:await chatSettings(e)});
}
if(p==="/api/moderation/settings"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  if(!admin(a.u))return J({error:"Somente administradores podem alterar as configurações globais."},403);
  const b=await r.json(),slow=Number(b.slow_mode_seconds),max=Number(b.max_message_length);
  if(![2,5,10,30,60].includes(slow)||![200,300].includes(max))return J({error:"Configuração inválida."},400);
  const paused=b.paused?1:0,links=b.links_blocked===false?0:1,now=Math.floor(Date.now()/1000);
  await e.DB.prepare("UPDATE chat_settings SET paused=?,slow_mode_seconds=?,links_blocked=?,max_message_length=?,updated_at=?,updated_by=? WHERE id=1")
    .bind(paused,slow,links,max,now,a.u.id).run();
  await modLog(e,a.u.id,"chat_settings",null,JSON.stringify({paused,slow_mode_seconds:slow,links_blocked:!!links,max_message_length:max}));
  return J({ok:true,settings:await chatSettings(e)});
}
if(p==="/api/moderation/logs"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  if(!moderator(a.u))return J({error:"Acesso restrito à moderação."},403);
  const x=await e.DB.prepare("SELECT l.id,l.action,l.details,l.created_at,m.username moderator,t.username target FROM mod_logs l JOIN users m ON m.id=l.moderator_id LEFT JOIN users t ON t.id=l.target_user_id ORDER BY l.id DESC LIMIT 100").all();
  return J({logs:x.results||[]});
}

const experienceReactionRoute=p.match(/^\/api\/experiences\/([a-z0-9-]+)\/reactions$/i);
if(experienceReactionRoute&&(r.method==="GET"||r.method==="POST")){
  const slug=experienceReactionRoute[1];
  const allowed=new Set(["darkdoors","zsaken","darkblox-fruits","darkbrookhaven","shadow-murder","dark-tower"]);
  if(!allowed.has(slug))return J({error:"Experiência não encontrada."},404);
  if(r.method==="GET"){
    const [counts,mine]=await Promise.all([
      e.DB.prepare("SELECT SUM(CASE WHEN reaction='like' THEN 1 ELSE 0 END) AS likes,SUM(CASE WHEN reaction='dislike' THEN 1 ELSE 0 END) AS dislikes FROM experience_reactions WHERE experience_slug=?").bind(slug).first(),
      a?e.DB.prepare("SELECT reaction FROM experience_reactions WHERE experience_slug=? AND user_id=?").bind(slug,a.u.id).first():Promise.resolve(null)
    ]);
    return J({likes:Number(counts?.likes||0),dislikes:Number(counts?.dislikes||0),myReaction:mine?.reaction||null});
  }
  if(!a)return J({error:"Entre na sua conta DARKZ para avaliar esta experiência."},401);
  const body=await r.json().catch(()=>({})),reaction=String(body.reaction||"");
  if(!["like","dislike"].includes(reaction))return J({error:"Avaliação inválida."},400);
  const current=await e.DB.prepare("SELECT reaction FROM experience_reactions WHERE experience_slug=? AND user_id=?").bind(slug,a.u.id).first();
  if(current?.reaction===reaction){await e.DB.prepare("DELETE FROM experience_reactions WHERE experience_slug=? AND user_id=?").bind(slug,a.u.id).run();}
  else{await e.DB.prepare("INSERT INTO experience_reactions(experience_slug,user_id,reaction,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(experience_slug,user_id) DO UPDATE SET reaction=excluded.reaction,updated_at=excluded.updated_at").bind(slug,a.u.id,reaction,Math.floor(Date.now()/1000),Math.floor(Date.now()/1000)).run();}
  const [counts,mine]=await Promise.all([
    e.DB.prepare("SELECT SUM(CASE WHEN reaction='like' THEN 1 ELSE 0 END) AS likes,SUM(CASE WHEN reaction='dislike' THEN 1 ELSE 0 END) AS dislikes FROM experience_reactions WHERE experience_slug=?").bind(slug).first(),
    e.DB.prepare("SELECT reaction FROM experience_reactions WHERE experience_slug=? AND user_id=?").bind(slug,a.u.id).first()
  ]);
  return J({ok:true,likes:Number(counts?.likes||0),dislikes:Number(counts?.dislikes||0),myReaction:mine?.reaction||null});
}

if(p==="/api/catalog"&&r.method==="GET"){
  const queryUrl=new URL(r.url),q=String(queryUrl.searchParams.get("q")||"").trim().slice(0,80),category=String(queryUrl.searchParams.get("category")||"all").trim().slice(0,32);
  const rows=await e.DB.prepare(
    "SELECT * FROM experiences WHERE is_listed=1 AND (?='' OR title LIKE '%'||?||'%' OR creator_handle LIKE '%'||?||'%' OR category LIKE '%'||?||'%' OR description LIKE '%'||?||'%') AND (?='all' OR filters_json LIKE '%'||?||'%') ORDER BY sort_order ASC,updated_at DESC"
  ).bind(q,q,q,q,q,category,category).all();
  return J({items:(rows.results||[]).map(catalogDTO),count:(rows.results||[]).length});
}
const catalogDetail=p.match(/^\/api\/catalog\/([a-z0-9-]+)$/i);
if(catalogDetail&&r.method==="GET"){
  const row=await e.DB.prepare("SELECT * FROM experiences WHERE slug=? AND is_listed=1").bind(catalogDetail[1]).first();
  return row?J({item:catalogDTO(row)}):J({error:"Experiência não encontrada."},404);
}
if(p==="/api/profile/favorites"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  const rows=await e.DB.prepare("SELECT e.* FROM experience_favorites f JOIN experiences e ON e.id=f.experience_id WHERE f.user_id=? AND e.is_listed=1 ORDER BY f.created_at DESC").bind(a.u.id).all();
  return J({items:(rows.results||[]).map(catalogDTO)});
}
const favoriteRoute=p.match(/^\/api\/catalog\/([a-z0-9-]+)\/favorite$/i);
if(favoriteRoute&&(r.method==="POST"||r.method==="DELETE")){
  if(!a)return J({error:"Faça login."},401);
  const row=await e.DB.prepare("SELECT id FROM experiences WHERE slug=? AND is_listed=1").bind(favoriteRoute[1]).first();
  if(!row)return J({error:"Experiência não encontrada."},404);
  if(r.method==="POST"){
    await e.DB.prepare("INSERT OR IGNORE INTO experience_favorites(user_id,experience_id,created_at) VALUES(?,?,?)").bind(a.u.id,row.id,Math.floor(Date.now()/1000)).run();
    return J({ok:true,favorited:true});
  }
  await e.DB.prepare("DELETE FROM experience_favorites WHERE user_id=? AND experience_id=?").bind(a.u.id,row.id).run();
  return J({ok:true,favorited:false});
}
if(p==="/api/studio/projects"&&r.method==="GET"){
  if(!a)return J({error:"Faça login."},401);
  const rows=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.user_id=? ORDER BY p.updated_at DESC").bind(a.u.id).all();
  return J({items:(rows.results||[]).map(projectDTO)});
}
if(p==="/api/studio/projects"&&r.method==="POST"){
  if(!a)return J({error:"Faça login."},401);
  const b=await r.json(),clean=(v,n)=>String(v||"").normalize("NFC").trim().slice(0,n);
  const title=clean(b.title,48),category=clean(b.category,48),description=clean(b.description,500),prompt=clean(b.prompt,4000);
  const allowed=["Terror","Aventura","Obby","Sobrevivência","RPG","Roleplay","Mistério","Ação"];
  if(title.length<2||!category||!allowed.includes(category)||description.length<5)return J({error:"Informe nome, categoria válida e descrição do projeto."},400);
  const id=crypto.randomUUID(),now=Math.floor(Date.now()/1000),listed=b.listed===true;
  let manifest=Object.prototype.hasOwnProperty.call(b,"manifest")?b.manifest:{format:"DARKZBLOX-DZXP",formatVersion:2,packageType:"luau-3d-project",project:{id,title,category,description},requirements:{networkMode:"client-server",maxPlayers:8,target:"R36S",persistentData:true},scene:{objects:[]},scripts:[]};
  if(!manifest||typeof manifest!=="object"||Array.isArray(manifest))manifest={};
  manifest={...manifest,project:{...(manifest.project&&typeof manifest.project==="object"?manifest.project:{}),id,title,category,description}};
  let manifestText;try{manifestText=JSON.stringify(manifest);}catch{return J({error:"Estrutura do projeto inválida."},400)}
  if(manifestText.length>1800000)return J({error:"A estrutura do projeto excede 1,8 MB. Mova arquivos grandes para Assets."},413);
  await e.DB.prepare("INSERT INTO creator_projects(id,user_id,title,category,description,prompt,status,listed,manifest_json,version,created_at,updated_at) VALUES(?,?,?,?,?,?,'Em desenvolvimento',?,?,?,?,?)")
    .bind(id,a.u.id,title,category,description,prompt,listed?1:0,manifestText,"0.1.0",now,now).run();
  const reward=await e.DB.prepare("INSERT OR IGNORE INTO events(user_id,event_type,event_ref,created_at) VALUES(?,?,?,?)").bind(a.u.id,"project_created","first-project-v1",now).run();
  if(reward.meta?.changes)await e.DB.prepare("UPDATE users SET xp=xp+250,dark_points=dark_points+50,level=1+CAST((xp+250)/250 AS INTEGER),updated_at=? WHERE id=?").bind(now,a.u.id).run();
  const row=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=? AND p.user_id=?").bind(id,a.u.id).first();
  if(listed)await syncProjectCatalog(e,row,a.u);
  return J({ok:true,project:projectDTO(row)},201);
}
const projectRoute=p.match(/^\/api\/studio\/projects\/([a-f0-9-]+)(?:\/(publish|package))?$/i);
if(projectRoute){
  if(!a)return J({error:"Faça login."},401);
  const project=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=? AND p.user_id=?").bind(projectRoute[1],a.u.id).first();
  if(!project)return J({error:"Projeto não encontrado."},404);
  const action=projectRoute[2]||"";
  if(action==="package"&&r.method==="POST"){
    if(!e.GAMES_KV)return J({error:"Binding KV GAMES_KV indisponível."},503);
    const type=String(r.headers.get("Content-Type")||"").toLowerCase();
    if(!type.includes("application/zip"))return J({error:"Envie um pacote .dzxp compactado como application/zip."},415);
    let bytes;
    try{bytes=await readLimitedPackage(r);}catch(error){return J({error:error.message||"Upload inválido."},error.status||413);}
    if(bytes.byteLength<22)return J({error:"Arquivo inválido: ZIP incompleto."},400);
    let inspected;
    try{inspected=await inspectDZXP(bytes,project.id);}catch(error){
      const status=/excede|exceder|25 MiB|1,8 MB/i.test(String(error.message))?413:400;
      return J({error:error.message||"Pacote .DZXP inválido."},status);
    }
    const objectKey=makeStoredPackageKey(project.user_id,project.id,String(project.version||"0.1.0"),crypto.randomUUID());
    const storedKey=toStoredPackageKey(objectKey);
    await putStoredPackage(e.GAMES_KV,objectKey,bytes,{projectId:project.id,userId:project.user_id,format:"DARKZBLOX-DZXP",formatVersion:"2"});
    const now=Math.floor(Date.now()/1000);
    try{
      await e.DB.prepare("UPDATE creator_projects SET package_key=?,updated_at=? WHERE id=? AND user_id=?").bind(storedKey,now,project.id,a.u.id).run();
      await e.DB.prepare("UPDATE experiences SET is_playable=0,updated_at=? WHERE project_id=?").bind(now,project.id).run();
    }catch(error){
      await deleteStoredPackage(e.GAMES_KV,objectKey).catch(()=>{});
      throw error;
    }
    const previous=unwrapStoredPackageKey(project.package_key);
    if(previous&&previous!==objectKey)await deleteStoredPackage(e.GAMES_KV,previous).catch(error=>console.warn("DARKZ old package cleanup failed",error));
    const updated=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=?").bind(project.id).first();
    return J({ok:true,packageAvailable:true,size:bytes.byteLength,entryCount:inspected.entryCount,project:projectDTO(updated)});
  }
  if(action==="package"&&r.method==="GET"){
    if(!project.package_key)return J({error:"Este projeto ainda não tem pacote enviado."},404);
    if(!e.GAMES_KV)return J({error:"Binding KV GAMES_KV indisponível."},503);
    const bytes=await getPackageBytes(e,project.package_key);
    if(!bytes)return J({error:"Pacote não encontrado no armazenamento."},404);
    return packageResponse(bytes,project.id);
  }
  if(action==="publish"&&r.method==="POST"){
    if(!project.package_key)return J({error:"Envie um pacote .dzxp para o armazenamento antes de publicar."},409);
    if(!e.GAMES_KV||!unwrapStoredPackageKey(project.package_key))return J({error:"Pacote não está associado ao armazenamento KV gratuito."},409);
    const packageBytes=await getPackageBytes(e,project.package_key);
    if(!packageBytes)return J({error:"Pacote ainda não está disponível no KV. Tente publicar novamente em alguns segundos."},409);
    const now=Math.floor(Date.now()/1000);
    await e.DB.prepare("UPDATE creator_projects SET listed=1,updated_at=? WHERE id=? AND user_id=?").bind(now,project.id,a.u.id).run();
    const catalogProject=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=?").bind(project.id).first();
    await syncProjectCatalog(e,catalogProject,a.u);
    await e.DB.prepare("UPDATE experiences SET is_playable=1,updated_at=? WHERE project_id=?").bind(now,project.id).run();
    const updated=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=?").bind(project.id).first();
    return J({ok:true,project:projectDTO(updated),listed:true,playable:true});
  }
  if(!action&&r.method==="GET")return J({project:projectDTO(project)});
  if(!action&&r.method==="PATCH"){
    const b=await r.json(),clean=(v,n)=>String(v||"").normalize("NFC").trim().slice(0,n);
    const title=Object.prototype.hasOwnProperty.call(b,"title")?clean(b.title,48):project.title;
    const category=Object.prototype.hasOwnProperty.call(b,"category")?clean(b.category,48):project.category;
    const description=Object.prototype.hasOwnProperty.call(b,"description")?clean(b.description,500):project.description;
    const prompt=Object.prototype.hasOwnProperty.call(b,"prompt")?clean(b.prompt,4000):project.prompt;
    const listed=Object.prototype.hasOwnProperty.call(b,"listed")?(b.listed===true):!!project.listed;
    const manifest=Object.prototype.hasOwnProperty.call(b,"manifest")?b.manifest:parseField(project.manifest_json,{});
    let manifestText;try{manifestText=JSON.stringify(manifest);}catch{return J({error:"Estrutura do projeto inválida."},400)}
    if(manifestText.length>1800000)return J({error:"A estrutura do projeto excede 1,8 MB."},413);
    const allowed=["Terror","Aventura","Obby","Sobrevivência","RPG","Roleplay","Mistério","Ação"];
    if(title.length<2||!allowed.includes(category)||description.length<5)return J({error:"Nome, categoria ou descrição inválida."},400);
    const manifestChanged=manifestText!==String(project.manifest_json||"{}");
    const previousPackageKey=String(project.package_key||"");
    const packageKey=manifestChanged?"":previousPackageKey;
    const now=Math.floor(Date.now()/1000);
    await e.DB.prepare("UPDATE creator_projects SET title=?,category=?,description=?,prompt=?,listed=?,manifest_json=?,package_key=?,updated_at=? WHERE id=? AND user_id=?")
      .bind(title,category,description,prompt,listed?1:0,manifestText,packageKey,now,project.id,a.u.id).run();
    const updatedBeforeCatalog=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=?").bind(project.id).first();
    if(listed)await syncProjectCatalog(e,updatedBeforeCatalog,a.u);
    if(!listed)await e.DB.prepare("UPDATE experiences SET is_listed=0,is_playable=0,updated_at=? WHERE project_id=?").bind(now,project.id).run();
    else if(manifestChanged)await e.DB.prepare("UPDATE experiences SET is_playable=0,updated_at=? WHERE project_id=?").bind(now,project.id).run();
    if(manifestChanged&&previousPackageKey)await removePackage(e,previousPackageKey).catch(error=>console.warn("DARKZ stale package cleanup failed",error));
    const updated=await e.DB.prepare("SELECT p.*,COALESCE(x.is_playable,0) AS is_playable FROM creator_projects p LEFT JOIN experiences x ON x.project_id=p.id WHERE p.id=?").bind(project.id).first();
    return J({ok:true,project:projectDTO(updated)});
  }
  if(!action&&r.method==="DELETE"){
    await removePackage(e,project.package_key);
    await e.DB.prepare("DELETE FROM creator_projects WHERE id=? AND user_id=?").bind(project.id,a.u.id).run();
    return J({ok:true,deleted:true});
  }
}

return J({error:"Rota não encontrada."},404);
}catch(x){return J({error:"Erro interno.",detail:String(x).slice(0,160)},500)}
}
export default{async fetch(r,e){
  const response=await handleRequest(r,e);
  const origin=r.headers.get("Origin")||"";
  if(!ALLOWED_ORIGINS.has(origin))return response;
  const headers=new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Vary","Origin");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}};
