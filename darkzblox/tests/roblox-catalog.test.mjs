import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve('darkzblox');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const worker=fs.readFileSync(path.join(root,'backend/worker.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const migration=fs.readFileSync(path.join(root,'backend/migrations/0004_experience_reactions.sql'),'utf8');
test('experience catalog uses the curated Roblox experience links',()=>{
 for(const id of ['2440500124','6331902150','994732206','1686885941','66654135','703124385'])assert.ok(app.includes(id),`missing universe ${id}`);
 for(const id of ['6516141723','18687417158','2753915549','4924922222','142823291','1962086868'])assert.ok(app.includes(id),`missing place ${id}`);
});
test('real Roblox covers are packaged locally for each experience',()=>{
 for(const file of ['doors-hotel-official.png','forsaken.png','blox-fruits.png','brookhaven.png','murder-mystery-2.png','tower-of-hell.png']){
  const p=path.join(root,'assets/games',file);assert.ok(fs.existsSync(p),`missing ${file}`);assert.ok(fs.statSync(p).size>10000,`cover too small: ${file}`);
 }
});
test('all unconnected metrics remain explicitly zero and no Roblox stats API is called',()=>{
 for(const label of ['Jogando agora','Visitas','Favoritos','Classificação'])assert.ok(app.includes(label));
 assert.ok(app.includes("<b>0</b>"));assert.ok(!app.includes('/api/roblox/experiences'));
});
test('likes and dislikes are account-bound, toggleable, and persisted in D1',()=>{
 assert.ok(app.includes('data-reaction=\"like\"')); assert.ok(app.includes('data-reaction=\"dislike\"'));
 assert.ok(app.includes('saveExperienceReaction'));
 assert.ok(worker.includes('experienceReactionRoute=p.match')); assert.ok(worker.includes('reactions$/i'));
 assert.ok(worker.includes('INSERT INTO experience_reactions'));
 assert.ok(worker.includes('ON CONFLICT(experience_slug,user_id) DO UPDATE'));
 assert.ok(worker.includes('DELETE FROM experience_reactions'));
 assert.ok(migration.includes('PRIMARY KEY (experience_slug,user_id)'));
 assert.ok(migration.includes("CHECK (reaction IN ('like','dislike'))"));
 assert.ok(html.includes('game-detail-stats'));
});
test('reaction API only accepts the six curated experience slugs',()=>{
 for(const slug of ['darkdoors','zsaken','darkblox-fruits','darkbrookhaven','shadow-murder','dark-tower'])assert.ok(worker.includes('"'+slug+'"'));
 assert.ok(worker.includes('Entre na sua conta DARKZ para avaliar esta experiência.'));
});
