'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

test('forbidden, limited and semi-limited SVG symbols are present and distinct', () => {
  const assets = [
    ['forbidden', 'banlist-forbidden.svg', 'Proibida'],
    ['limited', 'banlist-limited.svg', 'Limitada'],
    ['semi-limited', 'banlist-semi-limited.svg', 'Semi-limitada']
  ];
  for (const [, filename, label] of assets) {
    const svg = fs.readFileSync(path.join(root, 'frontend/public/assets/icons', filename), 'utf8');
    assert.match(svg, /<svg[^>]+viewBox="0 0 60 60"/);
    assert.match(svg, /<circle/);
    assert.match(svg, /fill="#ed1c24"/i);
    assert.ok(svg.includes(label));
  }
  assert.match(fs.readFileSync(path.join(root, 'frontend/public/assets/icons/banlist-limited.svg'), 'utf8'), />1<\/text>/);
  assert.match(fs.readFileSync(path.join(root, 'frontend/public/assets/icons/banlist-semi-limited.svg'), 'utf8'), />2<\/text>/);
});
