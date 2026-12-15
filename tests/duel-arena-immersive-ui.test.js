const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('imagem de arena otimizada está presente no pacote público', () => {
  const image = path.join(root, 'frontend/public/assets/arena/temple-arena.webp');
  assert.ok(fs.existsSync(image));
  assert.ok(fs.statSync(image).size < 700_000, 'a arte precisa permanecer otimizada para carregamento web');
});
