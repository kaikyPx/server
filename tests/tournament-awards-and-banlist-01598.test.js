'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const svc = read('src/services/tournament.service.js');

test('as três imagens oficiais são troféus transparentes quadrados e associados a pódios', () => {
  for (const kind of ['gold','silver','bronze']) {
    const image = fs.readFileSync(path.join(root,'frontend/public/assets/trophies',`trophy-${kind}.png`));
    assert.equal(image.readUInt32BE(16),600);
    assert.equal(image.readUInt32BE(20),600);
    assert.equal(image[25],6);
  }
  assert.match(svc, /trophyImage:.*assets\/trophies/);
});
