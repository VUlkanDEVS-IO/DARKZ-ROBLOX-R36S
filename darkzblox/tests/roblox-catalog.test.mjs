import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve('darkzblox');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const worker=fs.readFileSync(path.join(root,'backend/worker.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
test('experience catalog uses verified Roblox universe and place IDs',()=>{
 for(const id of ['2440500124','6331902150','994732206','1686885941','66654135','703124385'])assert.ok(app.includes(id),`missing universe ${id}`);
 for(const id of ['6516141723','18687417158','2753915549','4924922222','142823291','1962086868'])assert.ok(app.includes(id),`missing place ${id}`);
});
test('real Roblox covers are packaged locally for each experience',()=>{
 for(const file of ['doors-hotel-official.png','forsaken.png','blox-fruits.png','brookhaven.png','murder-mystery-2.png','tower-of-hell.png']){
  const p=path.join(root,'assets/games',file);assert.ok(fs.existsSync(p),`missing ${file}`);assert.ok(fs.statSync(p).size>10000,`cover too small: ${file}`);
 }
});
test('experience details show live votes, approval, visits and player count',()=>{
 for(const label of ['Jogando agora','Visitas','Likes','Dislikes','Aprovação','Favoritos'])assert.ok(app.includes(label));
 assert.ok(worker.includes('/api/roblox/experiences'));assert.ok(html.includes('game-detail-stats'));assert.ok(html.includes('game-open-roblox'));
});
test('Roblox metadata proxy only accepts the curated allowlist',()=>{
 assert.ok(worker.includes('const allowed=new Set([2440500124,6331902150,994732206,1686885941,66654135,703124385])'));
 assert.ok(worker.includes('games.roblox.com/v1/games/votes?universeIds='));
});
