import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
const root=path.resolve(import.meta.dirname,"..");
const app=await readFile(path.join(root,"app.js"),"utf8");
const worker=await readFile(path.join(root,"backend","worker.js"),"utf8");
test("profile photo is included in the same authenticated profile save",()=>{
 const save=app.slice(app.indexOf("async function saveProfile("),app.indexOf("function switchProfileTab("));
 assert.match(save,/payload\.avatar=avatarUrl/);
 assert.match(save,/api\("\/api\/profile\/update"/);
 assert.doesNotMatch(save,/api\("\/api\/profile\/avatar"/);
 assert.match(save,/state\.profile=\{\.\.\.normalizeUser\(result\.user\)/);
});
test("profile update validates and persists the uploaded WebP avatar atomically",()=>{
 const route=worker.slice(worker.indexOf('if(p==="/api/profile/update"'),worker.indexOf('if(p==="/api/profile/public"'));
 assert.match(route,/has\("avatar"\)/);
 assert.ok(route.includes("checkWebp"));
 assert.match(route,/raw\.slice\(0,4\)!=="RIFF"/);
 assert.ok(route.includes("profile_banner=?,updated_at=?"));
 assert.match(route,/PUB\(updated\)/);
});

test("uploaded photo always takes display priority over stale avatar presets",()=>{
 const renderer=app.slice(app.indexOf("function avatar("),app.indexOf("function notify("));
 assert.ok(renderer.indexOf("if(p?.avatarUrl)")<renderer.indexOf('if(p?.avatarPreset==="bacon")'));
 assert.match(renderer,/img\.loading="eager"/);
});
test("server clears any old preset when a non-empty photo is uploaded",()=>{
 assert.match(worker,/has\("avatar"\)&&String\(b\.avatar\|\|\"\"\)\?\"\"/);
});

test("photo picker has one explicit reader and previews profile and header avatars",()=>{
 const start=app.indexOf('on("#avatar-upload-trigger","click"');
 const end=app.indexOf('  $(".avatar-preset").forEach(b=>b.addEventListener',start);
 const picker=app.slice(start,end);
 assert.ok(start>=0);
 assert.match(picker,/on\("#avatar-file","change"/);
 assert.match(picker,/reader\.readAsDataURL\(file\)/);
 assert.match(picker,/avatar\(\$\("#profile-avatar"\)/);
 assert.match(picker,/avatar\(\$\("#header-avatar"\)/);
 assert.match(picker,/reader\.onerror/);
 assert.match(picker,/reader\.onabort/);
 assert.equal((app.match(/on\("#avatar-file","change"/g)||[]).length,1);
});

test("profile banner is persisted, validated as WebP, and publicly returned",()=>{
 const route=worker.slice(worker.indexOf('if(p==="/api/profile/update"'),worker.indexOf('if(p==="/api/profile/public"'));
 assert.match(route,/profile_banner/);
 assert.ok(route.includes("checkWebp(banner"));
 assert.ok(route.includes("profile_banner=?,updated_at=?"));
 assert.match(worker,/profile_banner:u\.profile_banner\|\|""/);
 assert.match(worker,/profile_banner,dark_points,xp,level/);
});
test("Minecraft section formatting is rendered safely and validated server-side",()=>{
 assert.match(app,/function renderFormattedName/);
 assert.match(app,/MC_COLORS/);
 assert.match(app,/span\.textContent=buffer/);
 assert.doesNotMatch(app,/el\.innerHTML=.*MC_COLORS/);
 assert.match(worker,/plainDisplay=display\.replace/);
 assert.ok(worker.includes("plainDisplay.length>32"));
});
test("profile shows the existing server XP level and progress instead of inventing XP",()=>{
 assert.match(app,/function profileProgress/);
 assert.match(app,/function renderWallet\(\)\{\s*if\(state\.profile\)profileProgress\(state\.profile\)/);
 assert.match(app,/xp%250/);
 assert.match(app,/#profile-xp-fill/);
 assert.match(app,/darkPoints/);
 assert.match(app,/profileBanner/);
});
test("profile image and banner pickers accept browser-decodable image formats and convert to WebP",()=>{
 assert.match(app,/imageAsWebp\(dataUrl,maxEdge=256\)/);
 assert.match(app,/image\/webp/);
 assert.match(app,/banner-file/);
 assert.match(app,/2\*1024\*1024/);
 assert.match(app,/image\/svg\+xml/);
 assert.match(app,/8192/);
});
