import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
const root=path.resolve(import.meta.dirname,"..");
const html=await readFile(path.join(root,"index.html"),"utf8");
const app=await readFile(path.join(root,"app.js"),"utf8");
const css=await readFile(path.join(root,"styles.css"),"utf8");
test("settings expose browser-detected language and persistent theme choices",()=>{
 assert.match(html,/id="settings-dialog"/);assert.match(html,/id="language-select"/);assert.match(html,/id="theme-select"/);
 assert.match(app,/navigator\.language/);assert.match(app,/localStorage\.setItem\(PREFS_KEY/);assert.match(app,/function applyTheme\(\)/);assert.match(css,/data-theme="light"/);assert.match(css,/prefers-color-scheme:light/);
});
test("bacon avatar preset renders an animated block character without external model downloads",()=>{
 assert.match(html,/data-preset="bacon"/);assert.match(app,/avatarPreset==="bacon"/);assert.match(app,/bacon-hair/);assert.match(css,/@keyframes bacon-float/);assert.match(css,/@keyframes bacon-wave/);
});
test("auth close button stays visible and closes the mandatory login overlay",()=>{
 assert.match(css,/login-required \.modal-close\{display:grid/);assert.match(app,/if\(id==="auth-dialog"\)\{const gate=\$\("#login-worlds"\);if\(gate\)gate\.hidden=true/);assert.match(app,/\$\$\("\[data-close-dialog\]"\)/);
 assert.doesNotMatch(app,/on\("#auth-dialog","cancel",e=>\{if\(!\$\("#login-worlds"\)\.hidden\)e\.preventDefault\(\);\}\)/);
});

test("initialization binds all controls after catalog filter handlers",()=>{
 const init=app.slice(app.indexOf("function init(){"));
 assert.doesNotMatch(init,/\$\$\$\(/);
 assert.ok(init.includes('on("#auth-dialog","cancel"'),"auth modal event must be bound during initialization");
 assert.match(init,/\$\$\("\.filter-chip"\)/);
 assert.match(init,/\$\$\("\[data-close-dialog\]"\)/);
});
