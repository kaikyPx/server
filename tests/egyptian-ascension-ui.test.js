'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('selo vetorial original é XML válido e não depende de imagem externa', () => {
  const svg = read('frontend/public/assets/duel-online-sigil.svg');
  assert.match(svg, /<svg[^>]+viewBox="0 0 128 128"/);
  assert.match(svg, /<title id="title">Emblema MetaDuel<\/title>/);
  assert.match(svg, /linearGradient id="gold"/);
  assert.match(svg, /radialGradient id="core"/);
  assert.doesNotMatch(svg, /<image\b[^>]*href=/i);
});
