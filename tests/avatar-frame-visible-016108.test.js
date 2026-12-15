'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('0.16.108: API do catálogo mantém personalizações do Pegasus e cache atualizado',()=>{
 const route=read('src/routes/cosmetics.routes.js');
 assert.match(route,/--md-frame-custom-art:url/);
 assert.ok(route.includes("'Cache-Control':'public, max-age=30'"));
});
