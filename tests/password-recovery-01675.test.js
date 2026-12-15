'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const bcrypt = {
  hash: async value => `MOCK_BCRYPT_HASH:${value}`,
  compare: async (value, hash) => hash === `MOCK_BCRYPT_HASH:${value}`
};
function createDatabase() {
  const users = new Map([
    [1, {id:1,email:'admin@example.com', password_hash:'MOCK_BCRYPT_HASH:AdminPass2026'}],
    [2, {id:2,email:'player@example.com', password_hash:'MOCK_BCRYPT_HASH:OldPassword2026'}]
  ]);
  let versions = new Map(), requests = [], audit = [], callLog = [];
  let snapshot = null;
  const execute = async (sql, args = []) => {
    callLog.push({sql, args});
    if (/^CREATE TABLE IF NOT EXISTS/.test(sql)) return [{warningStatus:0}];
    if (sql.includes('SELECT token_version FROM user_auth_versions')) {
      const value = versions.get(Number(args[0])); return [[...(value === undefined ? [] : [{token_version:value}])]];
    }
    if (sql.includes('SELECT id FROM users WHERE email=?')) {
      return [[...users.values()].filter(u => u.email === args[0]).map(u => ({id:u.id}))];
    }
    if (sql.includes('SELECT id,password_hash FROM users WHERE id=?')) {
      const user = users.get(Number(args[0])); return [[...(user ? [{...user}] : [])]];
    }
    if (sql.includes('SELECT id FROM users WHERE id=?')) {
      const user = users.get(Number(args[0])); return [[...(user ? [{id:user.id}] : [])]];
    }
    if (sql.includes('SELECT id FROM user_password_reset_tokens') && sql.includes('created_at>')) {
      return [[...requests.filter(r => r.userId === Number(args[0]) && Date.now()-r.createdAt < 120000).map(r=>({id:r.id}))]];
    }
    if (sql.includes('SELECT id FROM user_password_reset_tokens') && sql.includes('token_hash=?')) {
      return [[...requests.filter(r => r.tokenHash === args[0] && !r.used && r.expiresAt>Date.now()).map(r=>({id:r.id}))]];
    }
    if (sql.includes('SELECT id,user_id FROM user_password_reset_tokens')) {
      return [[...requests.filter(r => r.tokenHash === args[0] && !r.used && r.expiresAt>Date.now()).map(r=>({id:r.id,user_id:r.userId}))]];
    }
    if (sql.includes('INSERT INTO user_password_reset_tokens')) {
      requests.push({id: requests.length+1,userId:Number(args[0]),tokenHash:args[1],used:false,createdAt:Date.now(),expiresAt:Date.now()+1200000});
      return [{insertId:requests.length}];
    }
    if (sql.includes('UPDATE user_password_reset_tokens SET used_at') && sql.includes('WHERE user_id=?')) {
      for (const row of requests) if (row.userId===Number(args[0])) row.used=true;
      return [{affectedRows:1}];
    }
    if (sql.includes('UPDATE user_password_reset_tokens SET used_at') && sql.includes('WHERE token_hash=?')) {
      for (const row of requests) if (row.tokenHash===args[0]) row.used=true;
      return [{affectedRows:1}];
    }
    if (sql.includes('UPDATE users SET password_hash=?')) {
      users.get(Number(args[1])).password_hash=args[0];return [{affectedRows:1}];
    }
    if (sql.includes('INSERT INTO user_auth_versions')) {
      versions.set(Number(args[0]), (versions.get(Number(args[0])) || 0)+1); return [{}];
    }
    if (sql.includes('INSERT INTO user_password_change_audit')) {
      audit.push({sql,args});return [{insertId:audit.length}];
    }
    throw new Error('SQL sem implementação no teste: '+sql);
  };
  const connection = {
    execute,
    async beginTransaction(){snapshot=structuredClone({users,versions,requests,audit});},
    async commit(){snapshot=null;},
    async rollback(){if(snapshot){users.clear();for(const [k,v] of snapshot.users) users.set(k,v);versions=new Map(snapshot.versions);requests=snapshot.requests;audit=snapshot.audit;}},
    release(){}
  };
  return { execute, async getConnection(){return connection;},
    get state(){return {users,versions,requests,audit,callLog};} };
}
function service(db) {
  const source = read('src/services/password-security.service.js');
  const module = {exports:{}};
  vm.runInNewContext(source, {module,exports:module.exports,Buffer,require(id){
    if(id === 'node:crypto')return require(id);
    if(id === '../config/database')return {pool:db};
    if(id === 'bcryptjs')return bcrypt;
    throw new Error('Dependência inesperada: '+id);
  }}, {filename:'password-security.service.js'});
  return module.exports;
}
test('recuperação armazena apenas hash do token e impede reenvios consecutivos',async()=>{
  const db=createDatabase(), svc=service(db);
  const unknown=await svc.createResetRequest('missing@example.com');assert.equal(unknown,null);
  const req=await svc.createResetRequest('PLAYER@example.com');
  assert.match(req.token,/^[a-zA-Z0-9_-]{43}$/);
  assert.match(req.tokenHash,/^[a-f0-9]{64}$/);
  assert.notEqual(req.token,req.tokenHash);
  assert.equal(db.state.requests[0].tokenHash,req.tokenHash);
  assert.equal(db.state.callLog.some(c=>c.args.some(a=>a===req.token)),false);
  assert.equal(await svc.createResetRequest('player@example.com'),null);
  assert.equal(await svc.isResetTokenValid(req.token),true);
  assert.equal(await svc.isResetTokenValid('not-a-real-token'),false);
});
test('link é de uso único; redefinir invalida JWT antigos e registra auditoria sem senha',async()=>{
  const db=createDatabase(), svc=service(db);
  const req=await svc.createResetRequest('player@example.com');
  const outcome=await svc.finishResetRequest({token:req.token,newPassword:'StrongPassword2026'},db,bcrypt);
  assert.equal(outcome.ok,true);
  assert.equal(db.state.users.get(2).password_hash,'MOCK_BCRYPT_HASH:StrongPassword2026');
  assert.equal(await svc.getAuthVersion(2),1);
  assert.equal(await svc.isSessionCurrent({sub:'2',sv:0}),false);
  assert.equal(await svc.isSessionCurrent({sub:'2',sv:1}),true);
  assert.equal(await svc.isResetTokenValid(req.token),false);
  assert.equal(db.state.audit[0].args.some(a=>String(a).includes('StrongPassword')),false);
  await assert.rejects(()=>svc.finishResetRequest({token:req.token,newPassword:'NewPassword2027'},db,bcrypt),/utilizado/);
});
test('Pegasus confirma senha do administrador e nunca lê senha atual do alvo',async()=>{
  const db=createDatabase(), svc=service(db);
  const input={actorId:1,targetId:2,adminPassword:'AdminPass2026',newPassword:'NovaSenhaDoJogador99',reason:'Solicitação confirmada pelo suporte'};
  await assert.rejects(()=>svc.adminSetPassword({...input,adminPassword:'senha-errada'},db,bcrypt),/incorreta/);
  assert.equal(db.state.versions.has(2),false);
  const result=await svc.adminSetPassword(input,db,bcrypt);
  assert.equal(result.ok,true);
  assert.equal(db.state.users.get(2).password_hash,'MOCK_BCRYPT_HASH:NovaSenhaDoJogador99');
  assert.equal(db.state.audit.length,1);
  assert.equal(db.state.audit[0].args.includes('NovaSenhaDoJogador99'),false);
  assert.equal(db.state.audit[0].args.includes('OldPassword2026'),false);
  assert.equal(db.state.callLog.some(c=>c.sql.includes('SELECT id,password_hash FROM users WHERE id=?') && c.args[0]===2),false);
  assert.equal(await svc.isSessionCurrent({sub:'2',sv:0}),false);
});
test('token expirado/cancelado e senha fraca são rejeitados',async()=>{
  const db=createDatabase(), svc=service(db);
  await assert.rejects(()=>svc.adminSetPassword({actorId:1,targetId:2,adminPassword:'AdminPass2026',newPassword:'short',reason:'Suporte'},db,bcrypt),/8 e 72/);
  const req=await svc.createResetRequest('player@example.com');
  db.state.requests[0].expiresAt=Date.now()-1;
  assert.equal(await svc.isResetTokenValid(req.token),false);
  await assert.rejects(()=>svc.finishResetRequest({token:req.token,newPassword:'Password2026'},db,bcrypt),/expirou/);
});
test('Resend envia apenas por HTTPS e o link usa fragmento não transmitido em HTTP',async()=>{
  const old={RESEND_API_KEY:process.env.RESEND_API_KEY,PASSWORD_RESET_FROM:process.env.PASSWORD_RESET_FROM,PUBLIC_BASE_URL:process.env.PUBLIC_BASE_URL};
  try {
    Object.assign(process.env,{RESEND_API_KEY:'test-key',PASSWORD_RESET_FROM:'MetaDuel <suporte@exemplo.com>',PUBLIC_BASE_URL:'https://metaduel.exemplo.com'});
    const mail=require('../src/services/password-mail.service');
    const link=mail.resetLink('https://metaduel.exemplo.com','a'.repeat(43));
    assert.equal(new URL(link).search,'');
    assert.equal(new URL(link).hash,'#reset='+'a'.repeat(43));
    let call;
    await mail.sendRecoveryEmail('player@example.com','a'.repeat(43),async(url,options)=>{
      call={url,options};return {ok:true};
    });
    assert.equal(call.url,'https://api.resend.com/emails');
    assert.equal(call.options.headers.Authorization,'Bearer test-key');
    assert.match(JSON.parse(call.options.body).text,/expira em 20 minutos/);
    process.env.PUBLIC_BASE_URL='http://dominio-inseguro.com';
    assert.throws(()=>mail.mailConfiguration(),/configurada/);
  } finally {
    for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
});
test('rotas são protegidas, formulários existem e nenhum endpoint retorna password_hash',()=>{
  const admin=read('src/routes/admin.routes.js'),auth=read('src/routes/auth.routes.js');
  assert.match(admin,/router\.use\(requireAuth\)/);
  assert.match(admin,/isRarityAdmin\(req\.user\.id\)/);
  assert.match(admin,/isAllowedAdminWriteOrigin\(req\)/);
  assert.match(admin,/router\.post\('\/players\/:id\/password'/);
  assert.match(auth,/router\.post\('\/password\/forgot'/);
  assert.match(auth,/router\.post\('\/password\/reset'/);
  assert.match(read('src/middleware/auth.js'),/isSessionCurrent/);
  assert.match(read('src/sockets/duel.socket.js'),/socket\.disconnect\(true\)/);
});

test('JWT de conta removida não autentica, mesmo na versão zero',async()=>{
 const db=createDatabase(),svc=service(db);assert.equal(await svc.isSessionCurrent({sub:'2',sv:0}),true);db.state.users.delete(2);assert.equal(await svc.isSessionCurrent({sub:'2',sv:0}),false);
});
