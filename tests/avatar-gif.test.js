'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const {isSafeGif}=require('../src/services/avatar-gif');
const {safeAvatar}=require('../src/services/chat-presence.service');
const gif=Buffer.from('R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADwAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBFAABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7','base64');
const data=(buffer,mime='gif')=>`data:image/${mime};base64,${buffer.toString('base64')}`;
test('GIF animado válido, assinatura e limites estruturais',()=>{
 assert.equal(isSafeGif(gif),true);
 const large=Buffer.from(gif);large.writeUInt16LE(1025,6);
 const zero=Buffer.from(gif);zero.writeUInt16LE(0,8);
 for(const bad of [large,zero,gif.subarray(0,-1),Buffer.concat([gif,Buffer.from('extra')]),Buffer.from('GIF89a<script>'),Buffer.alloc(512*1024+1)]) assert.equal(isSafeGif(bad),false);
 for(let i=0;i<gif.length;i++)assert.equal(isSafeGif(gif.subarray(0,i)),false);
});
test('GIF aparece em presença e chat sem liberar caminho externo ou traversal',()=>{
 assert.equal(safeAvatar('/uploads/avatars/abc-def.gif'),'/uploads/avatars/abc-def.gif');
 assert.equal(safeAvatar('/uploads/avatars/abc-def.webp'),'/uploads/avatars/abc-def.webp');
 for(const url of ['https://example.com/a.gif','/uploads/avatars/../a.gif','/uploads/avatars/a.gif.svg'])assert.equal(safeAvatar(url),null);
});
function loadRoute(){
 const filename=require.resolve('../src/routes/auth.routes');delete require.cache[filename];
 let handler;const writes=new Map(),removed=[];let current={id:1,username:'Duelista',avatar_url:'/uploads/avatars/abc.gif'};
 const routes={get(){},post(){},use(){},patch(name,...parts){if(name==='/profile')handler=parts.at(-1);}};
 const pool={execute:async(sql,args)=>{if(sql.startsWith('SELECT id, username, email'))return [[{...current}]];if(sql.startsWith('UPDATE users SET username=')){current.avatar_url=args[1];return [{affectedRows:1}];}throw Error(sql);}};
 const original=Module._load;
 Module._load=function(name,parent,...args){if(parent?.filename===filename){
  if(name==='express')return {Router:()=>routes};if(name==='bcryptjs')return {};
  if(name==='node:fs/promises')return {mkdir:async()=>{},writeFile:async(p,b,opts)=>{assert.equal(opts.flag,'wx');writes.set(p,Buffer.from(b));},unlink:async p=>removed.push(p)};
  if(name==='../config/database')return {pool};if(name==='../middleware/auth')return {requireAuth(){},signToken:()=> 'token',setAuthCookie(){}};
  if(['../services/starter-decks.service','../services/legal-acceptance.service','../services/admin-banlist.service'].includes(name))return {};
 }return original.call(this,name,parent,...args);};
 try{require(filename);}finally{Module._load=original;delete require.cache[filename];}
 return {writes,removed,async submit(avatarData){let result,error;const res={status(){return this;},json(v){result=v;return this;}};await handler({user:{id:1},body:{username:'Duelista',avatarData}},res,e=>{error=e;});if(error)throw error;return result;}};
}
test('rota de perfil salva todos os bytes do GIF e remove avatar GIF anterior',async()=>{
 const route=loadRoute();const result=await route.submit(data(gif));assert.match(result.user.avatarUrl,/^\/uploads\/avatars\/[a-f0-9-]+\.gif$/);
 assert.deepEqual([...route.writes.values()],[gif]);assert.match(route.removed[0],/abc\.gif$/);
 await route.submit(null);assert.match(route.removed[1],/\.gif$/);
});
test('rota rejeita arquivo falso, MIME divergente e excesso de tamanho sem escrever',async()=>{
 const route=loadRoute();for(const invalid of [data(Buffer.from('GIF89a<script>')),data(gif,'png'),data(Buffer.alloc(512*1024+1)),data(gif.subarray(0,-1))])await assert.rejects(route.submit(invalid),e=>e.status===400);
 assert.equal(route.writes.size,0);assert.equal(route.removed.length,0);
});
test('React remove aviso mas mantém envio do código e suporte à moldura',()=>{
 const read=p=>fs.readFileSync(p,'utf8');const login=read('frontend/src/features/auth/pages/LoginPage.tsx'),flow=read('frontend/src/features/auth/hooks/useLoginFlow.ts'),profile=read('frontend/src/features/profile/pages/ProfilePage.tsx');
 assert.doesNotMatch(login,/Cadastro por indicação ativo|Remover indicação/);assert.match(flow,/referralCode: referralCode \|\| undefined/);assert.match(flow,/get\('ref'\)/);
 assert.match(profile,/accept="image\/png,image\/jpeg,image\/webp,image\/gif"/);assert.match(profile,/reader.readAsDataURL\(file\)/);assert.match(profile,/data-md-frame=\{appearance\?\.frame_key/);
 assert.match(read('frontend/src/features/admin/tabs/PlayersTab.tsx'),/png\|jpg\|webp\|gif/);
});
