'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const text=file=>fs.readFileSync(path.join(root,file),'utf8');

test('Rota de upload continua autenticada e limita a 5 MB após a compressão',()=>{
 const code=text('src/routes/admin.routes.js');
 assert.ok(code.indexOf('router.use(requireAuth)')<code.indexOf("router.post('/cosmetics/image'"));
 assert.ok(code.indexOf('isAllowedAdminWriteOrigin')<code.indexOf("router.post('/cosmetics/image'"));
 assert.match(code,/router\.post\('\/cosmetics\/image',express\.raw\(\{type:\['image\/png','image\/jpeg','image\/webp'\],limit:'5mb'\}\)/);
});

test('Imagem do fundo usada pelo CSS acompanha o hotfix, com assinatura JPEG válida',()=>{
 const filepath=path.join(root,'frontend/public/assets/identity/metaduel-fundo-obsidiana.jpg');
 const data=fs.readFileSync(filepath);
 assert.ok(data.length>10_000);
 assert.equal(data[0],0xff);assert.equal(data[1],0xd8);assert.equal(data[2],0xff);
});
