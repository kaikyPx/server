'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {getClanTags,normalizeKeys}=require('../src/services/player-clan-tags.service');
test('lookup por ID e nickname legado, apenas associação atual; sem clã retorna null',async()=>{
 const db={execute:async(sql,params)=>{assert.match(sql,/JOIN clan_members cm ON cm.user_id=u.id JOIN clans c ON c.id=cm.clan_id/);assert.deepEqual(params,[2,3,'blue_eyes']);return [[{id:2,username:'Blue_Eyes',tag:'DRG'}]]}};
 assert.deepEqual(await getClanTags(db,['i:2','i:3','n:blue_eyes']),{'i:2':'DRG','i:3':null,'n:blue_eyes':'DRG'});
});
test('mudanças de clã e saída refletem nova consulta, sem escrita no banco',async()=>{
 let tag='MOD';const db={execute:async(sql)=>{assert.match(sql,/^SELECT /);return [tag?[{id:2,username:'AB',tag}]:[]]}};
 assert.equal((await getClanTags(db,['i:2']))['i:2'],'MOD');tag='DRG';assert.equal((await getClanTags(db,['i:2']))['i:2'],'DRG');tag=null;assert.equal((await getClanTags(db,['i:2']))['i:2'],null);
});
test('limite, parâmetros e rejeição de bots virtuais e entrada inválida',async()=>{
 for(const keys of [null,Array(61).fill('i:1'),['i:0'],['i:4503599627370496'],['n:a\' OR 1=1'],['__proto__']])assert.throws(()=>normalizeKeys(keys),{status:400});
 assert.deepEqual(normalizeKeys(['i:1','i:1']),['i:1']);assert.deepEqual(await getClanTags({execute:()=>assert.fail()},[]),{});
});
test('não aceita tags malformadas ou resultados não solicitados',async()=>{
 const result=await getClanTags({execute:async()=>[[{id:1,username:'AB',tag:'<x>'},{id:2,username:'CD',tag:'MOD'}]]},['i:1']);assert.deepEqual(result,{'i:1':null});
});
test('rota de consulta fica atrás da autenticação e não expõe informações privadas',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/routes/cosmetics.routes.js'),'utf8');assert.ok(s.indexOf('router.use(requireAuth)')<s.indexOf("router.get('/clan-tags'"));
});
