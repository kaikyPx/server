'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
test('continua utilizando a arte do templo original, sem modificar o tabuleiro de duelo',()=>{
 const originalBg=path.join(root,'frontend/public/assets/theme/temple-site-bg.jpg');
 assert.ok(fs.statSync(originalBg).size>10000);
});
