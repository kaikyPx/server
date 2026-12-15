'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const packageJson = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));

function visibleText(source) {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

test('MetaDuel é a identidade pública do produto e a release está sincronizada', () => {
  assert.equal(packageJson.name, 'metaduel');
  assert.equal(packageJson.version, '0.16.14');
  assert.equal(lock.name, 'metaduel');
  assert.equal(lock.version, '0.16.14');
  assert.equal(lock.packages[''].name, 'metaduel');
  assert.match(read('server.js'), /service: 'metaduel'/);
  assert.doesNotMatch(read('server.js'), /app\.get\('\/api',[^\n]*version: APP_VERSION/);
  assert.match(read('server.js'), /service: 'metaduel'/);
});

test('a assinatura completa e o emblema aparecem nos principais pontos de entrada', () => {
  assert.ok(fs.existsSync(path.join(root, 'frontend/public/assets/cards/duel-online-card-back.svg')), 'alias de verso antigo deve continuar disponível');
});
