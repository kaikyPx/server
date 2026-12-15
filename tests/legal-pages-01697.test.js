'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const legal = require('../src/services/legal-documents.service');
const root = path.join(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');

// Páginas legais no React: o texto fica nos componentes e o servidor só entrega o app e os metadados.
const legalPage = name => read(`frontend/src/features/legal/pages/${name}.tsx`).replace(/\s+/g, ' ');
const legalLayout = () => read('frontend/src/features/legal/components/LegalDocumentLayout.tsx');

test('0.16.97: regras, termos e política disponíveis sem login com navegação mútua', () => {
  assert.deepEqual(Object.keys(legal.DOCUMENTS), ['/regras','/termos','/privacidade']);
  const server = read('server.js');
  // as rotas legais são registradas antes do /login e da página autenticada, sem exigir sessão
  assert.ok(server.indexOf('Object.keys(legalDocuments.DOCUMENTS)') < server.indexOf("app.get('/login'"));
  assert.ok(server.indexOf('Object.keys(legalDocuments.DOCUMENTS)') < server.indexOf("app.get('/', async"));
  assert.match(server, /app\.get\(route, \(_req, res, next\) => \{\s*res\.setHeader\('Cache-Control', 'no-store'\);\s*return sendReactApp\(res, next\);/);
  assert.match(server, /app\.get\(`\$\{route\}\.html`, \(_req, res\) => res\.redirect\(302, route\)\)/);
  assert.match(server, /app\.get\('\/api\/legal\/meta'[\s\S]*?legalDocuments\.getPublicMeta\(\)/);
  const layout = legalLayout();
  for (const slug of ['/regras','/termos','/privacidade']) assert.ok(layout.includes(`to: '${slug}'`), slug);
  for (const page of ['RulesPage','TermsPage','PrivacyPage']) assert.match(legalPage(page), /10 de dezembro de 2026/);
});

test('0.16.97: identificação e contato são configuráveis, escapados e nunca inventados', () => {
  const meta = legal.getPublicMeta({
    LEGAL_OPERATOR_NAME:'Organização de Teste',
    LEGAL_OPERATOR_DOCUMENT:'CNPJ não aplicável',
    LEGAL_PRIVACY_CONTACT_EMAIL:'suporte@example.com'
  });
  assert.equal(meta.operatorName, 'Organização de Teste');
  assert.equal(meta.operatorDocument, 'CNPJ não aplicável');
  assert.equal(meta.privacyContactEmail, 'suporte@example.com');
  assert.equal(meta.termsVersion, legal.TERMS_VERSION);
  assert.equal(meta.privacyVersion, legal.PRIVACY_VERSION);
  // sem configuração, nada é inventado
  const empty = legal.getPublicMeta({});
  assert.equal(empty.operatorName, 'Identificação do operador pendente');
  assert.equal(empty.operatorDocument, 'Não informada');
  assert.equal(empty.privacyContactEmail, null);
  // e-mail malformado não sai como contato
  assert.equal(legal.getPublicMeta({ LEGAL_PRIVACY_CONTACT_EMAIL:'foo"@invalid' }).privacyContactEmail, null);
  assert.equal(legal.getPublicMeta({ LEGAL_PRIVACY_CONTACT_EMAIL:`${'a'.repeat(190)}@x.com` }).privacyContactEmail, null);
  // utilitários de marcação continuam escapando
  assert.equal(legal.escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.match(legal.contactMarkup({ LEGAL_PRIVACY_CONTACT_EMAIL:'foo"@invalid' }), /Canal de contato ainda não configurado/);
  assert.equal(legal.contactMarkup({ LEGAL_PRIVACY_CONTACT_EMAIL:'suporte@example.com' }), '<a href="mailto:suporte@example.com">suporte@example.com</a>');
});

test('0.16.97: proteção de dados informada sem falso consentimento geral', () => {
  const terms = legalPage('TermsPage');
  const privacy = legalPage('PrivacyPage');
  const rules = legalPage('RulesPage');
  assert.match(terms, /privacidade não substitui o consentimento específico/);
  assert.match(privacy, /não representa consentimento genérico/);
  for (const word of ['cookies', 'e-mail']) assert.ok(privacy.toLowerCase().includes(word));
  for (const word of ['abuso de falhas','assédio','clã']) assert.ok(rules.toLowerCase().includes(word), word);
  assert.match(terms, /Crianças e adolescentes não devem ter acesso à aquisição paga/);
  assert.match(privacy, /A existência desta Política não significa, por si, que tais controles técnicos já estejam implementados/);
});

test('0.16.97: cadastro no React exige aceite explícito com as versões vigentes', () => {
  const login = read('frontend/src/features/auth/pages/LoginPage.tsx');
  const flow = read('frontend/src/features/auth/hooks/useLoginFlow.ts');
  const types = read('frontend/src/features/auth/types/auth.types.ts');
  assert.match(login, /id="register-legal-accept"/);
  assert.match(login, /register\('legalAccepted'\)/);
  assert.match(types, /legalAccepted: z\.boolean\(\)\.refine\(\(val\) => val === true/);
  assert.match(flow, /legalAccepted: values\.legalAccepted/);
  assert.ok(login.includes(`data-terms-version="${legal.TERMS_VERSION}"`));
  assert.ok(login.includes(`data-privacy-version="${legal.PRIVACY_VERSION}"`));
});

test('0.16.97: backend valida aceite e versões exatas (sem confiar só em checkbox)', () => {
  const src = read('src/services/legal-acceptance.service.js');
  // Mock mysql2 indirectly so no external DB is required for contract test.
  const module = {exports:{}};
  vm.runInNewContext(`(function(require,module){${src}\n})`,{})(name=> {
    if (name === '../config/database') return {pool:{}};
    if (name === './legal-documents.service') return legal;
    throw new Error('Módulo inesperado: '+name);
  },module);
  const {validAcknowledgement, TERMS_VERSION, PRIVACY_VERSION, recordAcceptance} = module.exports;
  const ok={legalAccepted:true,termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION};
  assert.equal(validAcknowledgement(ok),true);
  for (const fail of [{}, {...ok,legalAccepted:'true'}, {...ok,termsVersion:'2026-01-01'}, {...ok,privacyVersion:'0'}]) assert.equal(validAcknowledgement(fail),false);
  assert.match(read('src/routes/auth.routes.js'), /if \(!legalAcceptance\.validAcknowledgement\(form\)\)/);
  assert.ok(read('src/routes/auth.routes.js').indexOf('recordAcceptance(connection') < read('src/routes/auth.routes.js').indexOf('connection.commit()'));
  assert.match(read('database/migrations/063_user_legal_acceptances.sql'), /ON DELETE CASCADE/);
  return recordAcceptance({execute:async (sql,args)=>{
    assert.match(sql,/INSERT INTO user_legal_acceptances/);
    assert.deepEqual(Array.from(args),[7,TERMS_VERSION,PRIVACY_VERSION,'web']);
  }},7);
});

function routeHarness({failAcceptance=false}={}) {
  const handlers = {};
  const executions=[];
  let committed=false, rolledBack=false, released=false;
  const connection={
    beginTransaction: async()=>{executions.push('begin')},
    execute: async(sql,args)=>{
      executions.push(sql);
      if(sql.includes('AS next_id FROM game_system_settings'))return [[]];
      if(sql.startsWith('SELECT int_value FROM game_system_settings'))return [[{int_value:1}]];
      if(sql.startsWith('SELECT setting_key,int_value'))return [[]];
      if(sql.startsWith('INSERT INTO users'))return [{insertId:70}];
      if(sql.startsWith('INSERT INTO user_legal_acceptances')){
        if(failAcceptance) throw Object.assign(new Error('falha de gravação'),{code:'ER_LOCK_DEADLOCK'});
        return [{affectedRows:1}];
      }
      if(sql.startsWith('SELECT id, username')) return [[{id:70,username:'duelista',email:'test@example.com',coins:15000,rating:1000}]];
      return [{affectedRows:1}];
    },
    commit:async()=>{committed=true}, rollback:async()=>{rolledBack=true}, release:()=>{released=true}
  };
  const legalService={validAcknowledgement:body => body?.legalAccepted === true && body?.termsVersion === '2026-12-10' && body?.privacyVersion === '2026-12-10',ensureSchema:async()=>{},recordAcceptance:(conn,id)=>conn.execute('INSERT INTO user_legal_acceptances (user_id,terms_version,privacy_version,source) VALUES (?,?,?,?)',[id,'2026-12-10','2026-12-10','web'])};
  const fakeRouter=()=>({get(p,...fn){handlers[`GET ${p}`]=fn.at(-1);return this},post(p,...fn){handlers[`POST ${p}`]=fn.at(-1);return this},put(){return this},patch(){return this},delete(){return this},use(){return this}});
  const mocks={
    'express':{Router:fakeRouter},
    'bcryptjs':{hash:async()=> 'hash'},
    '../config/database':{pool:{getConnection:async()=>connection}},
    '../middleware/auth':{requireAuth:()=>{},signToken:()=> 'signed-token',setAuthCookie:()=>{},clearAuthCookie:()=>{}},
    '../services/starter-decks.service':{},
    '../services/initial-account-settings.service':require('../src/services/initial-account-settings.service'),
    '../services/official-user-ids.service':require('../src/services/official-user-ids.service'),
    '../services/public-registration.service':require('../src/services/public-registration.service'),
    '../services/admin-banlist.service':{},
    '../services/legal-acceptance.service':legalService
  };
  const src=read('src/routes/auth.routes.js');
  const module={exports:{}};
  vm.runInNewContext(`(function(require,module,__dirname){${src}\n})`,{})((name)=>mocks[name]??require(name),module,path.join(root,'src/routes'));
  return {handler:handlers['POST /register'], executions, get committed(){return committed},get rolledBack(){return rolledBack},get released(){return released}};
}
async function postRegister(harness,body) {
  let statusCode=200, result=null, error=null;
  const res={status(code){statusCode=code;return this},json(obj){result=obj;return this}};
  await harness.handler({body},res,err=>{error=err});
  return {statusCode,result,error};
}

test('0.16.97: criação sem aceite falha antes de qualquer acesso ao banco', async()=>{
  const h=routeHarness();
  const response=await postRegister(h,{username:'duelista',email:'test@example.com',password:'12345678'});
  assert.equal(response.statusCode,400);
  assert.match(response.result.error,/Termos/);
  assert.equal(h.executions.length,0);
});

test('0.16.97: grava aceite na mesma transação da conta e não altera contas antigas',async()=>{
  const h=routeHarness();
  const response=await postRegister(h,{username:'duelista',email:'test@example.com',password:'12345678',legalAccepted:true,termsVersion:'2026-12-10',privacyVersion:'2026-12-10'});
  assert.equal(response.error,null);
  assert.equal(response.statusCode,201);
  assert.ok(h.committed && !h.rolledBack && h.released);
  assert.ok(h.executions.find(x=>x.includes('INSERT INTO user_legal_acceptances')));
  assert.ok(h.executions.find(x=>x.includes('INSERT INTO user_reward_claims')));
});

test('0.16.97: se falhar o registro de aceite, cadastro inteiro sofre rollback',async()=>{
  const h=routeHarness({failAcceptance:true});
  const response=await postRegister(h,{username:'duelista',email:'test@example.com',password:'12345678',legalAccepted:true,termsVersion:'2026-12-10',privacyVersion:'2026-12-10'});
  assert.ok(response.error);
  assert.ok(!h.committed && h.rolledBack && h.released);
});
