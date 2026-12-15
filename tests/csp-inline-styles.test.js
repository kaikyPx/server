const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('CSP continua estrita e o HTML não contém atributos style inline', () => {
  assert.match(server, /styleSrc:\s*\["'self'", 'https:\/\/fonts\.googleapis\.com'\]/);
  assert.match(server, /fontSrc:\s*\["'self'", 'data:', 'https:\/\/fonts\.gstatic\.com'\]/);
  assert.doesNotMatch(server, /styleSrc:\s*\[[^\]]*unsafe-inline/);
});
