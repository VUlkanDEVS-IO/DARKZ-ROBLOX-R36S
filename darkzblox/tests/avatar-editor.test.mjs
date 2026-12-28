import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
const root=path.resolve(import.meta.dirname,"..");
const html=await readFile(path.join(root,"index.html"),"utf8");
const editor=await readFile(path.join(root,"avatar-editor.js"),"utf8");
const modelPath=path.join(root,"assets","avatar","roblox-bacon-hair.glb");
const model=await readFile(modelPath);
test("Avatar page has Roblox-style accessory shop and right-side 3D stage",()=>{
 assert.ok(html.includes('data-view-target="avatar"') && html.includes('id="view-avatar"') && html.includes("avatar-shop-panel") && html.includes("avatar-category-list") && html.includes("avatar-canvas-wrap") && html.includes("avatar-editor-username"));
 assert.match(editor,/GLTFLoader/);assert.match(editor,/MODEL_URL/);assert.match(editor,/pointerdown/);assert.match(editor,/avatar-rotate-right/);
});
test("downloaded Bacon Hair GLB is packaged locally and has a valid glTF 2 header",async()=>{
 assert.equal(model.toString("ascii",0,4),"glTF");assert.equal(model.readUInt32LE(4),2);assert.equal(model.readUInt32LE(8),model.length);assert.ok((await stat(modelPath)).size>500000);
});
