'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const {validNickname} = require('../src/game/nickname-policy');

test('0.16.116: 2 caracteres somente letras; 3–32 alfanuméricos com espaços internos simples',()=>{
  for(const name of ['AB','ab','Az','XY','A2B','Duelo1','a b','Blue Eyes','Farao Azul','Z'.repeat(32)])assert.equal(validNickname(name),true,name);
  for(const name of ['A','2A','A2','22','ab_','abc_','a!b','a  b',' a b','a b ','a\tb','a\nb','a\u00a0b','ÁB','é','a@b','A'.repeat(33),'','AB\\n'])assert.equal(validNickname(name),false,name);
});

test('0.16.116: cadastro e troca paga utilizam mesma política e checam colisoes sem distinguir caixa',()=>{
  const auth=read('src/routes/auth.routes.js');
  const cosmetics=read('src/routes/cosmetics.routes.js');
  const schema=read('database/schema.sql');
  assert.match(auth,/const validNickname = name/);
  assert.match(cosmetics,/require\('\.\.\/game\/nickname-policy'\)/);
  assert.match(auth,/if \(!validNickname\(username\)\)/);
  assert.match(cosmetics,/if\(!validNickname\(name\)\)/);
  assert.match(auth,/SELECT id FROM users WHERE LOWER\(username\)=LOWER\(\?\) LIMIT 1/);
  assert.match(cosmetics,/SELECT id FROM users WHERE username=\? AND id<>\? LIMIT 1/);
  assert.match(schema,/username VARCHAR\(32\) NOT NULL UNIQUE/);
  assert.match(schema,/utf8mb4_unicode_ci/);
  assert.match(cosmetics,/if\(e\.code==='ER_DUP_ENTRY'\)/);
  assert.match(auth,/if \(error.code === 'ER_DUP_ENTRY'\)/);
});

test('0.16.116: manter nomes antigos com sublinhado e conservar nickname cobrado na Loja',()=>{
  const auth=read('src/routes/auth.routes.js');
  assert.match(auth,/if \(username !== current\.username\) return res\.status\(403\)/);
  assert.doesNotMatch(auth,/O nome deve ter de 3 a 32 caracteres/);
  assert.match(read('src/routes/cosmetics.routes.js'),/UPDATE users SET username=\?,diamonds=diamonds-\?/);
});

