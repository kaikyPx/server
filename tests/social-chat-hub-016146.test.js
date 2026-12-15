'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {listOnlinePlayers}=require('../src/services/chat-presence.service');
const {normalizeClanChatMessage}=require('../src/game/clan-chat.rules');

function loadRouter(db,admin=false){
 const actions={};
 const router={use(){},get(path,handler){actions[`GET ${path}`]=handler;},post(path,handler){actions[`POST ${path}`]=handler;}};
 const io={sockets:{sockets:new Map()}};
 const replacements={
  express:{Router:()=>router},'../config/database':{pool:db},'../middleware/auth':{requireAuth(){}},
  '../game/clan-chat.rules':{normalizeClanChatMessage},'../game/clan.rules':{MAX_CLAN_MEMBERS:10,hasPermission:(role,perm)=>role==='leader'||role==='vice_leader'||(role==='officer'&&perm==='invite_members')},
  '../services/card-rarity-admin.service':{isRarityAdmin:()=>admin},'../middleware/admin-origin':{isAllowedAdminWriteOrigin:()=>true},
  '../services/chat-realtime.service':{publishGlobal:async()=>null,publishPrivate:async()=>null,publishAnnouncement:async()=>null,notifyClanInvite:async()=>true},
  '../services/chat-presence.service':{safeAvatar:url=>/^\/uploads\/avatars\/[\da-f-]+\.png$/.test(String(url||''))?url:null,listOnlinePlayers:async()=>({total:0,players:[]})}
 };
 const context={module:{exports:{}},require:mod=>{if(!Object.hasOwn(replacements,mod))throw new Error(`Unexpected import ${mod}`);return replacements[mod];},console,Date,Number,String,Object,Set,Map};
 vm.runInNewContext(read('src/routes/social-chat.routes.js'),context,{filename:'social-chat.routes.js'});
 return{actions,io};
}
async function invoke(handler,userId=5,params={},body={}){
 let result,error,status=200;
 const req={user:{id:userId},params,body,app:{get:()=>({sockets:{sockets:new Map()}})}};
 const res={setHeader(){},status(n){status=n;return this;},json(data){result=data;return this;}};
 await handler(req,res,e=>{error=e;});
 return{result,error,status};
}

test('0.16.146: migration aditiva e novas tabelas com segregação de participantes',()=>{
 const sql=read('database/migrations/074_social_chat_hub_016146.sql');
 for(const table of ['game_private_chat_messages','game_chat_announcements','game_clan_invites'])assert.match(sql,new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
 assert.doesNotMatch(sql,/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
 assert.match(sql,/UNIQUE KEY uq_clan_invite_recipient/);
 assert.match(sql,/FOREIGN KEY \(recipient_id\) REFERENCES users\(id\) ON DELETE CASCADE/);
});

test('0.16.146: presença exibe tag do clã sem expor dados privados e sem duplicar contas',async()=>{
 const sock=id=>({connected:true,data:{userId:id}}),io={sockets:{sockets:new Map([[1,sock(1)],[2,sock(1)],[3,sock(4)]])}};
 const db={execute:async()=>[[{id:1,username:'Um',avatar_url:null,email:'segredo@exemplo.br'},{id:4,username:'Quatro',avatar_url:'/uploads/avatars/abcd.png'}]],query:async(_sql,ids)=>{assert.deepEqual(ids,[1,4]);return [[{user_id:4,clan_name:'Lendários',clan_tag:'NEW'}]];}};
 const result=await listOnlinePlayers(io,db);
 assert.equal(result.total,2);assert.equal(result.players.find(p=>p.id===4).clanTag,'NEW');assert.equal(result.players.find(p=>p.id===4).clanName,'Lendários');
 assert.ok(!JSON.stringify(result).includes('segredo@exemplo.br'));
});

test('0.16.146: chat privado rejeita destinatário inválido e consulta apenas os dois participantes',async()=>{
 let queries=[];
 const db={execute:async(sql,params)=>{
  queries.push({sql,params});if(/SELECT id,username,avatar_url FROM users/.test(sql))return [[{id:6,username:'Rival',avatar_url:null}]];
  if(/FROM game_private_chat_messages/.test(sql))return [[{id:7,user_id:6,username:'Rival',message:'oi',created_at:new Date()}]];
  return [[]];
 }};
 const {actions}=loadRouter(db);
 const own=await invoke(actions['GET /private/:userId'],5,{userId:'5'});
 assert.equal(own.error?.status,400);assert.equal(queries.length,0);
 const foreign=await invoke(actions['GET /private/:userId'],5,{userId:'6'});
 assert.equal(foreign.error,undefined);assert.equal(foreign.result.messages.length,1);
 assert.deepEqual(Array.from(queries[1].params),[5,6,6,5]);assert.match(queries[1].sql,/m.sender_id=\? AND m.recipient_id=\?/);
});

test('0.16.146: envio privado usa remetente autenticado e limita frequência',async()=>{
 const queries=[];
 const db={execute:async(sql,params)=>{
  queries.push({sql,params});
  if(sql.includes('SELECT id FROM users'))return [[{id:6}]];
  if(sql.includes('SELECT created_at FROM game_private'))return [[]];
  if(sql.includes('INSERT INTO game_private'))return [{insertId:88}];
  return [[]];
 }};
 const {actions}=loadRouter(db);
 const result=await invoke(actions['POST /private/:userId'],5,{userId:'6'},{senderId:999,message:'Olá rival'});
 assert.equal(result.status,201);assert.equal(result.result.ok,true);
 assert.deepEqual(Array.from(queries.at(-1).params),[5,6,'Olá rival']);
 const dbTooFast={execute:async sql=>sql.includes('SELECT created_at')?[[{created_at:new Date()}]]:sql.includes('SELECT id FROM users')?[[{id:6}]]:[[]]};
 const response=await invoke(loadRouter(dbTooFast).actions['POST /private/:userId'],5,{userId:'6'},{message:'nova mensagem'});
 assert.equal(response.error?.status,429);
});

test('0.16.146: anúncios são públicos para leitura e restritos a administrador na publicação',async()=>{
 let calls=0;const db={execute:async()=>{calls++;return [{insertId:9}]}};
 const deny=await invoke(loadRouter(db,false).actions['POST /announcements'],2,{}, {title:'Evento',message:'Preparem-se'});
 assert.equal(deny.error?.status,403);assert.equal(calls,0);
 const grant=await invoke(loadRouter(db,true).actions['POST /announcements'],2,{}, {title:'Evento',message:'Preparem-se'});
 assert.equal(grant.status,201);assert.equal(calls,1);
});

test('0.16.146: convites de clã recusam membros sem permissão e integrantes já associados',async()=>{
 let calls=0;const db={execute:async(sql)=>{calls++;if(sql.includes('FROM clan_members cm WHERE cm.user_id'))return [[{clan_id:8,role:'member'}]];return [[]];}};
 const denied=await invoke(loadRouter(db).actions['POST /invites'],5,{}, {userId:6});
 assert.equal(denied.error?.status,403);assert.equal(calls,1);
});

test('0.16.146: desafio individual usa validacao do motor, partida casual e prazo de 60 segundos',()=>{
 const socket=read('src/sockets/duel.socket.js');
 for(const part of ["socket.on('chat:challenge:send'","socket.on('chat:challenge:respond'",'loadDeckForDuel(fromUserId, deckId)','await prepareMatch(io,','ranked:false','socialDuelPreparing','SOCIAL_DUEL_INVITE_MS = 60000'])assert.ok(socket.includes(part),part);
 assert.match(socket,/playerToDuel\.has\(toUserId\)/);
});

test('limite novo: clã com 10 ou mais integrantes não recebe novos convites',async()=>{
 for(const total of [10,11,20]){
 const db={execute:async sql=>{if(sql.includes('FROM clan_members cm WHERE cm.user_id'))return [[{clan_id:8,role:'leader'}]];if(sql.includes('SELECT id FROM users'))return [[{id:6}]];if(sql.includes('SELECT clan_id FROM clan_members'))return [[]];if(sql.includes('COUNT(*) AS total'))return [[{total}]];throw Error('Não deve criar convite');}};
 const response=await invoke(loadRouter(db).actions['POST /invites'],5,{}, {userId:6});assert.equal(response.error?.status,409);
 }
});
test('aceitação de convite verifica capacidade atual mesmo para convites antigos',async()=>{
 let rolled=false;const c={beginTransaction:async()=>{},rollback:async()=>{rolled=true},release(){},execute:async sql=>{if(sql.includes('FROM game_clan_invites'))return [[{clan_id:8,recipient_id:5,status:'pending'}]];if(sql.includes('SELECT clan_id FROM clan_members'))return [[]];if(sql.includes('SELECT id FROM clans'))return [[{id:8}]];if(sql.includes('COUNT(*) AS total')){assert.match(sql,/FOR UPDATE/);return [[{total:10}]];}throw Error('Não deve inserir membro');}};
 const response=await invoke(loadRouter({getConnection:async()=>c}).actions['POST /invites/:inviteId/respond'],5,{inviteId:'1'},{decision:'accept'});assert.equal(response.error?.status,409);assert.equal(rolled,true);
});
