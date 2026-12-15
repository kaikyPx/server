'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const root = path.resolve(__dirname,'..');
const read = f=>fs.readFileSync(path.join(root,f),'utf8');
const serverSource=read('server.js');
test('Rota de diagnóstico responde 404 sem servir React, mesmo com sessão', async () => {
  const snippet=serverSource.match(/app\.get\('\/react-health',[\s\S]*?\n\}\);/);
  assert.ok(snippet);
  assert.ok(serverSource.indexOf(snippet[0])<serverSource.indexOf("app.get('*'"));
  const app=express();
  vm.runInNewContext(snippet[0],{app,sendNoStore:r=>r.setHeader('Cache-Control','no-store'),sendReactApp:()=>{throw new Error('Diagnóstico exposto');}});
  app.get('*',(_q,r)=>r.send('SPA normal'));
  const listener=app.listen(0,'127.0.0.1');
  try {
    await new Promise((resolve,reject)=>{listener.once('listening',resolve);listener.once('error',reject);});
    const url=`http://127.0.0.1:${listener.address().port}`;
    for (const route of ['/react-health','/react-health/','/REACT-HEALTH','/react-health?x=1']) {
      for(const headers of [{},{Cookie:'duel_session=simulated'}]) {
        const response=await fetch(url+route,{headers});
        assert.equal(response.status,404);assert.match(response.headers.get('cache-control'),/no-store/);
        assert.equal(await response.text(),'Página não encontrada.');
      }
    }
    assert.equal((await fetch(url+'/react-health',{method:'HEAD'})).status,404);
    assert.equal(await (await fetch(url+'/perfil')).text(),'SPA normal');
  } finally { await new Promise(resolve=>listener.close(resolve)); }
});
test('Router não importa nem registra página de diagnóstico',()=>{
  const router=read('frontend/src/app/router.tsx');
  assert.doesNotMatch(router,/react-health|ReactHealthPage/i);
  assert.match(router,/path: '\*'/);assert.match(router,/Página não encontrada/);
  assert.match(router,/path: '\/pegasus'/);assert.match(router,/<RequireAdmin/);
});
test('Página não encontrada não oferece diagnóstico e mantém retorno ao jogo',()=>{
  const placeholder=read('frontend/src/components/shared/MigrationPlaceholder.tsx');
  assert.doesNotMatch(placeholder,/react-health|React Health/i);
  assert.match(placeholder,/<a href="\/">Ir para o MetaDuel<\/a>/);
});
test('Monitoramento e proteção administrativa permanecem disponíveis',()=>{
  assert.match(serverSource,/app\.get\('\/health',/);
  assert.match(serverSource,/app\.get\('\/health\/assets', requireDiagnosticsAdmin/);
  assert.match(serverSource,/app\.get\('\/health\/security', requireDiagnosticsAdmin/);
  assert.match(serverSource,/app\.get\('\/api\/duel\/health',/);
});
