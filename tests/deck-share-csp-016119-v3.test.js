'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

function getDirectives() {
  const match = server.match(/const securityDirectives\s*=\s*({[\s\S]*?});\s*\n/);
  assert.ok(match, 'a política CSP centralizada deve estar presente');
  return vm.runInNewContext(`(${match[1]})`);
}

test('0.16.119 v3: autorização de blob não é ampliada para scripts, conexões e outros recursos', () => {
  const directives = getDirectives();
  for (const [name, values] of Object.entries(directives)) {
    if (name !== 'imgSrc') assert.ok(!Array.from(values).includes('blob:'), `${name} não pode aceitar blob:`);
  }
  assert.deepEqual(Array.from(directives.scriptSrc), ["'self'"]);
  assert.deepEqual(Array.from(directives.connectSrc), ["'self'", 'ws:', 'wss:']);
  assert.deepEqual(Array.from(directives.objectSrc), ["'none'"]);
  assert.match(server, /const secureWebHelmet = helmet\([\s\S]*?\.\.\.securityDirectives/);
  assert.match(server, /const lanWebHelmet = helmet\([\s\S]*?\.\.\.securityDirectives/);
});

test('0.16.119 v3: rota de imagens externas permanece isolada por passcode', () => {
  assert.match(server, /app\.get\('\/api\/deck-share-art\/:id'/);
  assert.doesNotMatch(server, /scriptSrc:\s*\[[^\]]*blob:/);
});
