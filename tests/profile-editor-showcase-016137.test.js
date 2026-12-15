'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function res(){return {code:200,payload:null,headers:{},status(n){this.code=n;return this},setHeader(k,v){this.headers[k]=v;return this},json(v){this.payload=v;return this}}}
function showcaseHandlers({ownedIds=[],userFound=true,throwOnInsert=false}={}){
 const handlers=new Map(), calls=[];let commits=0,rollbacks=0,releases=0;
 const cn={async beginTransaction(){calls.push('BEGIN')},async commit(){commits++},async rollback(){rollbacks++},release(){releases++},async execute(sql,params){calls.push([sql,params]);if(sql.includes('FROM users'))return [userFound?[{id:3}]:[]];if(sql.includes('FROM user_cards'))return [ownedIds.map(cardId=>({cardId}))];if(throwOnInsert&&sql.startsWith('INSERT INTO profile_featured_cards'))throw Error('DB fail');return [{}]}};
 const pool={getConnection:async()=>cn,execute:async(sql,params)=>{calls.push([sql,params]);return [[{slot:1,cardId:12},{slot:2,cardId:15}]]}};
 const router={use(fn){assert.equal(typeof fn,'function')},get(p,fn){handlers.set('GET '+p,fn)},put(p,fn){handlers.set('PUT '+p,fn)}};
 const fakeRequire=p=>p==='express'?{Router:()=>router}:p==='../config/database'?{pool}:p==='../middleware/auth'?{requireAuth:()=>{}}:(()=>{throw Error(p)})();
 vm.runInNewContext(read('src/routes/profile-showcase.routes.js'),{require:fakeRequire,module:{exports:{}},Set,Number,Array},{filename:'profile-showcase.routes.js'});
 return {handlers,calls,stats:()=>({commits,rollbacks,releases})};
}

test('0.16.137: selecionar oito cartas usa transação, bloqueio de conta e valida propriedade',async()=>{
 const api=showcaseHandlers({ownedIds:[12,13]});
 const req={user:{id:3},body:{cardIds:[12,13]}};const response=res();
 await api.handlers.get('PUT /')(req,response,e=>{throw e});
 assert.equal(response.code,200);assert.equal(response.payload.ok,true);
 assert.deepEqual(Array.from(response.payload.cardIds),[12,13]);
 assert.equal(api.stats().commits,1);assert.equal(api.stats().rollbacks,0);assert.equal(api.stats().releases,1);
 assert.ok(api.calls.some(x=>Array.isArray(x)&&x[0].includes('FOR UPDATE')));
 assert.equal(api.calls.filter(x=>Array.isArray(x)&&x[0].startsWith('INSERT INTO profile_featured_cards')).length,2);
 assert.equal(api.calls.filter(x=>Array.isArray(x)&&x[0].startsWith('DELETE FROM profile_featured_cards')).length,1);
});
test('0.16.137: IDs repetidos, non-integers e mais de oito são recusados sem transação',async()=>{
 const api=showcaseHandlers();
 for(const ids of [[1,1],[1.5],[-1],[0],Array.from({length:9},(_,i)=>i+1),null,['1'],[null]]){
  const response=res();await api.handlers.get('PUT /')({body:{cardIds:ids},user:{id:3}},response,e=>{throw e});
  assert.equal(response.code,400,JSON.stringify(ids));
 }
 assert.equal(api.stats().commits,0);
});
test('0.16.137: carta não possuída é recusada com rollback, sem deletar a vitrine anterior',async()=>{
 const api=showcaseHandlers({ownedIds:[12]});const response=res();
 await api.handlers.get('PUT /')({user:{id:3},body:{cardIds:[12,15]}},response,e=>{throw e});
 assert.equal(response.code,403);assert.equal(api.stats().rollbacks,1);
 assert.equal(api.calls.filter(x=>Array.isArray(x)&&x[0].startsWith('DELETE FROM profile_featured_cards')).length,0);
});
test('0.16.137: falha de inserção reverte toda seleção e zerar escolha retorna padrão',async()=>{
 const failure=showcaseHandlers({ownedIds:[12],throwOnInsert:true});let failed=false;
 await failure.handlers.get('PUT /')({user:{id:3},body:{cardIds:[12]}},res(),e=>{assert.equal(e.message,'DB fail');failed=true});
 assert.ok(failed);assert.equal(failure.stats().commits,0);assert.equal(failure.stats().rollbacks,1);
 const api=showcaseHandlers(),response=res();
 await api.handlers.get('PUT /')({user:{id:3},body:{cardIds:[]}},response,e=>{throw e});
 assert.equal(response.code,200);assert.equal(api.stats().commits,1);
 assert.equal(api.calls.filter(x=>Array.isArray(x)&&x[0].startsWith('INSERT INTO profile_featured_cards')).length,0);
});
test('0.16.137: leitura é privada, limitada ao usuário autenticado e sem cache',async()=>{
 const api=showcaseHandlers(),response=res();
 await api.handlers.get('GET /')({user:{id:3}},response,e=>{throw e});
 assert.deepEqual(Array.from(response.payload.cardIds),[12,15]);
 assert.equal(response.headers['Cache-Control'],'no-store');
 const query=api.calls.find(x=>Array.isArray(x));
 assert.ok(query[0].includes('WHERE user_id=?'));assert.deepEqual(Array.from(query[1]),[3]);
});
test('0.16.137: perfil público usa a ordem salva, verifica posse e não publica dados privados',()=>{
 const sql=read('src/routes/profiles.routes.js');
 assert.match(sql,/LEFT JOIN profile_featured_cards pfc ON pfc\.user_id=uc\.user_id AND pfc\.card_id=uc\.card_id/);
 assert.match(sql,/MAX\(pfc\.slot\)/);
 assert.match(sql,/uc\.quantity>0/);
 assert.match(sql,/c\.is_in_game=TRUE/);
 assert.match(sql,/LIMIT 8/);
 assert.doesNotMatch(sql,/SELECT [^\n]*users\.email/);
});
test('0.16.137: tabela suporta oito posições ordenadas, unicidade e FKs por conta e carta',()=>{
 const migration=read('database/migrations/071_profile_showcase_016137.sql');
 assert.match(migration,/CREATE TABLE IF NOT EXISTS profile_featured_cards/);
 assert.match(migration,/PRIMARY KEY \(user_id,slot\)/);
 assert.match(migration,/UNIQUE KEY uq_profile_featured_card \(user_id,card_id\)/);
 assert.match(migration,/REFERENCES users\(id\) ON DELETE CASCADE/);
 assert.match(migration,/REFERENCES cards\(id\) ON DELETE CASCADE/);
 const runner=toolingFile('scripts/migrate-016137.js');
 if(runner.exists)assert.match(runner.read(),/profile_featured_cards/);
 assert.match(read('database/schema.sql'),/profile_featured_cards/);
});
test('0.16.137: e-mail exige senha atual; não exibe senha nem altera nickname gratuitamente',async()=>{
 const code=read('src/routes/auth.routes.js');
 const snippet=code.slice(code.indexOf('const emailChangeFailures=new Map();'));
 const handlers=new Map(),calls=[];let matches=true;
 const router={patch(p,...args){handlers.set(p,args.at(-1))}};
 const pool={execute:async(sql,params)=>{calls.push([sql,params]);if(sql.startsWith('SELECT'))return [[{email:'original@example.com',password_hash:'hash'}]];return [{affectedRows:1}]}};
 const sandbox={router,requireAuth:()=>{},pool,bcrypt:{compare:async()=>matches},Date,Map,String,Number};
 vm.runInNewContext(snippet,sandbox);
 const handler=handlers.get('/profile/email');assert.equal(typeof handler,'function');
 const invalid=res();await handler({user:{id:3},body:{email:'not-mail',currentPassword:'pass'}},invalid,e=>{throw e});assert.equal(invalid.code,400);
 const missing=res();await handler({user:{id:3},body:{email:'new@example.com'}},missing,e=>{throw e});assert.equal(missing.code,400);
 matches=false;const wrong=res();await handler({user:{id:3},body:{email:'new@example.com',currentPassword:'wrong'}},wrong,e=>{throw e});assert.equal(wrong.code,403);
 assert.equal(calls.filter(x=>x[0].startsWith('UPDATE users SET email')).length,0);
 matches=true;const ok=res();await handler({user:{id:3},body:{email:'new@example.com',currentPassword:'correct'}},ok,e=>{throw e});
 assert.equal(ok.code,200);assert.equal(ok.payload.email,'new@example.com');
 assert.ok(calls.some(x=>x[0].includes('UPDATE users SET email=? WHERE id=? AND email=?')));
 assert.ok(code.includes("if (username !== current.username) return res.status(403)"));
 assert.match(read('src/routes/cosmetics.routes.js'),/UPDATE users SET username=\?,diamonds=diamonds-\?/);
});
