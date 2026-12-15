'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve(__dirname,'..');
const read=filename=>fs.readFileSync(path.join(root,filename),'utf8');
const art=require('../src/services/deck-share-art.service');

test('0.16.119: arte via same origin tem path fixo e restringe IDs',()=>{
  assert.equal(art.normalizedPasscode('12345678'),'12345678');
  assert.equal(art.normalizedPasscode('123/../../../host'),null);
  assert.equal(art.normalizedPasscode('0001'),null);
  assert.equal(art.upstreamArtPath('12345678'),'/images/cards_small/12345678.jpg');
  assert.match(read('server.js'),/app\.get\('\/api\/deck-share-art\/:id'/);
  assert.doesNotMatch(read('src/services/deck-share-art.service.js'),/req\.query\.|new URL\(req\./);
});
