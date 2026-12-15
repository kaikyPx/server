'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const realtime=require('../src/services/chat-realtime.service');
const {normalizeClanChatMessage}=require('../src/game/clan-chat.rules');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');

// io falso que registra cada emissão com as rooms de destino.
function fakeIo(){
  const emitted=[];
  return {emitted,to(rooms){const list=[].concat(rooms);return{emit:(event,payload)=>emitted.push({rooms:list,event,payload})};}};
}
const row=(over={})=>({id:41,user_id:5,message:'Olá',created_at:'2026-11-25T10:00:00Z',username:'Ra',
  avatar_url:'/uploads/avatars/abc.png',nickname_color:'#fff',email:'segredo@exemplo.br',...over});
function silenceErrors(t){const original=console.error;console.error=()=>{};t.after(()=>{console.error=original;});}

test('conexão autenticada entra só na própria room e na do chat geral; sem usuário, em nenhuma',()=>{
  const joined=[];
  assert.equal(realtime.joinChatRooms({data:{userId:7},join:r=>joined.push(r)}),true);
  assert.deepEqual(joined,['user:7','chat:global']);
  const none=[];
  assert.equal(realtime.joinChatRooms({data:{},join:r=>none.push(r)}),false);
  assert.deepEqual(none,[]);
});

test('mensagem do geral vai para a room global com só os campos públicos',async()=>{
  const io=fakeIo();
  const db={execute:async(sql,params)=>{assert.match(sql,/FROM game_global_chat_messages m/);assert.deepEqual(params,[41]);return [[row()]];}};
  const message=await realtime.publishGlobal(io,db,41);
  assert.equal(message.id,41);
  assert.deepEqual(io.emitted.map(e=>[e.rooms,e.event]),[[['chat:global'],'chat:global:new']]);
  assert.ok(!JSON.stringify(io.emitted).includes('segredo@exemplo.br'));
  assert.equal(io.emitted[0].payload.message.avatarUrl,'/uploads/avatars/abc.png');
});

test('avatar fora do padrão de upload não é repassado no evento',async()=>{
  const io=fakeIo();
  await realtime.publishGlobal(io,{execute:async()=>[[row({avatar_url:'javascript:alert(1)'})]]},41);
  assert.equal(io.emitted[0].payload.message.avatarUrl,null);
});

test('privado chega só às rooms dos dois participantes, cada um com a conversa certa',async()=>{
  const io=fakeIo();
  const db={execute:async sql=>{assert.match(sql,/FROM game_private_chat_messages m/);return [[row()]];}};
  await realtime.publishPrivate(io,db,{messageId:41,senderId:5,recipientId:6});
  assert.deepEqual(io.emitted.map(e=>[e.rooms,e.payload.conversationUserId]),[[['user:6'],5],[['user:5'],6]]);
  assert.ok(io.emitted.every(e=>e.event==='chat:private:new'&&!e.rooms.includes('chat:global')));
});

test('clã: destinatários vêm de clan_members no envio (quem saiu não recebe)',async()=>{
  const io=fakeIo();const queries=[];
  const db={execute:async(sql,params)=>{queries.push({sql,params});
    if(sql.includes('FROM clan_chat_messages m'))return [[row()]];
    if(sql.includes('FROM clan_members'))return [[{user_id:5},{user_id:9}]];
    throw new Error('consulta inesperada');}};
  await realtime.publishClan(io,db,{messageId:41,clanId:3});
  assert.deepEqual(Array.from(queries[1].params),[3]);
  assert.deepEqual(io.emitted.map(e=>[e.rooms,e.event,e.payload.clanId]),[[['user:5','user:9'],'chat:clan:new',3]]);
  assert.ok(!io.emitted[0].rooms.includes('user:12'));
});

test('anúncio vai para a room global com o título',async()=>{
  const io=fakeIo();
  await realtime.publishAnnouncement(io,{execute:async()=>[[row({title:'Evento'})]]},2);
  assert.equal(io.emitted[0].event,'chat:announcement:new');assert.equal(io.emitted[0].payload.message.title,'Evento');
});

test('falha ao montar ou entregar o evento não lança: devolve null e registra no log',async t=>{
  silenceErrors(t);
  const broken={execute:async()=>{throw new Error('banco fora');}};
  assert.equal(await realtime.publishGlobal(fakeIo(),broken,1),null);
  assert.equal(await realtime.publishClan(fakeIo(),broken,{messageId:1,clanId:1}),null);
  const ioBroken={to(){throw new Error('adapter caiu');}};
  assert.equal(await realtime.publishPrivate(ioBroken,{execute:async()=>[[row()]]},{messageId:1,senderId:1,recipientId:2}),null);
  assert.equal(await realtime.publishGlobal(fakeIo(),{execute:async()=>[[]]},1),null);
});

test('sem io configurado, a publicação ainda devolve a mensagem para a resposta HTTP',async()=>{
  const message=await realtime.publishGlobal(null,{execute:async()=>[[row()]]},41);
  assert.equal(message.id,41);
});

test('presença: rajada de entradas/saídas vira um único aviso na room global',()=>{
  const io=fakeIo();let scheduled=null;
  const notify=realtime.createPresenceNotifier(io,{throttleMs:5000,setTimer:fn=>{scheduled=fn;return {};}});
  assert.equal(notify(),true);assert.equal(notify(),false);assert.equal(notify(),false);
  assert.equal(io.emitted.length,0);
  scheduled();
  assert.deepEqual(io.emitted.map(e=>[e.rooms,e.event]),[[['chat:global'],'chat:presence:changed']]);
  assert.equal(notify(),true);
});

test('servidor registra os handlers do chat junto com os do duelo',()=>{
  assert.match(read('server.js'),/registerChatSocketHandlers\(io\)/);
});

// Rotas: o POST publica depois do INSERT e responde com a mensagem pronta.
function loadSocialRouter(db,publishers){
  const actions={};
  const router={use(){},get(p,h){actions[`GET ${p}`]=h;},post(p,h){actions[`POST ${p}`]=h;}};
  const replacements={express:{Router:()=>router},'../config/database':{pool:db},'../middleware/auth':{requireAuth(){}},
    '../game/clan-chat.rules':{normalizeClanChatMessage},'../game/clan.rules':{MAX_CLAN_MEMBERS:10,hasPermission:()=>true},
    '../services/card-rarity-admin.service':{isRarityAdmin:()=>true},'../middleware/admin-origin':{isAllowedAdminWriteOrigin:()=>true},
    '../services/chat-presence.service':{safeAvatar:x=>x},'../services/chat-realtime.service':publishers};
  vm.runInNewContext(read('src/routes/social-chat.routes.js'),{module:{exports:{}},require:m=>{
    if(!Object.hasOwn(replacements,m))throw new Error(`Unexpected import ${m}`);return replacements[m];},console,Date,Number,String,Object,Set,Map},{filename:'social-chat.routes.js'});
  return actions;
}
async function invoke(handler,{userId=5,params={},body={},io={id:'io'}}={}){
  let result,error,status=200;
  const req={user:{id:userId},params,body,app:{get:key=>key==='io'?io:null}};
  const res={setHeader(){},status(n){status=n;return this;},json(d){result=d;return this;}};
  await handler(req,res,e=>{error=e;});
  return{result,error,status};
}
const insertDb={execute:async sql=>sql.includes('SELECT id FROM users')?[[{id:6}]]:sql.includes('INSERT')?[{insertId:88}]:[[]]};

test('POST do geral publica o id inserido e devolve a mensagem na resposta',async()=>{
  const calls=[];const io={id:'io'};
  const actions=loadSocialRouter(insertDb,{publishGlobal:async(...a)=>{calls.push(a);return {id:88,message:'oi'};}});
  const out=await invoke(actions['POST /global'],{body:{message:'oi'},io});
  assert.equal(out.status,201);assert.equal(out.result.message.id,88);
  assert.equal(calls[0][0],io);assert.equal(calls[0][2],88);
});

test('POST privado publica com o remetente autenticado, não o do corpo',async()=>{
  const calls=[];
  const actions=loadSocialRouter(insertDb,{publishPrivate:async(_io,_db,args)=>{calls.push(args);return null;}});
  const out=await invoke(actions['POST /private/:userId'],{params:{userId:'6'},body:{message:'oi',senderId:999}});
  assert.equal(out.status,201);assert.equal(out.result.message,null);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{messageId:88,senderId:5,recipientId:6}]);
});

test('POST recusado (validação ou frequência) não publica nada',async()=>{
  let published=0;const pub={publishGlobal:async()=>{published++;}};
  const invalid=await invoke(loadSocialRouter(insertDb,pub)['POST /global'],{body:{message:''}});
  assert.equal(invalid.status,400);
  const tooFast={execute:async sql=>sql.includes('SELECT created_at')?[[{created_at:new Date()}]]:[[]]};
  const fast=await invoke(loadSocialRouter(tooFast,pub)['POST /global'],{body:{message:'oi'}});
  assert.equal(fast.status,429);assert.equal(published,0);
});

test('rotas não percorrem mais todos os sockets conectados para notificar alguém',()=>{
  const src=read('src/routes/social-chat.routes.js');
  assert.doesNotMatch(src,/sockets\.sockets\.values/);
  assert.match(read('src/routes/clans.routes.js'),/publishClan\(req\.app\.get\('io'\),pool,\{messageId:insert\.insertId,clanId\}\)/);
});
