'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const server = read('server.js');
test('mapa de rotas não é público; diagnósticos exigem autorização de admin', () => {
  assert.match(server,/isSessionCurrent\(session\.claims\)/);
  assert.match(server,/isRarityAdmin\(Number\(session\.claims\.sub\)\)/);
});
test('nenhum erro inesperado publica detalhes técnicos por HTTP', () => {
  assert.match(server,/const safeClientMessages = \{/);
  assert.match(server,/publicStatus\)\.json\(\{ error: safeClientMessages\[publicStatus\]/);
  assert.doesNotMatch(server,/res\.status\(status\)\.json\(\{ error: message \}\)/);
  assert.doesNotMatch(server,/req\.originalUrl\}`\)/);
});
test('uploads públicos não servem arquivos de configuração, logs, scripts ou dumps', () => {
  assert.match(server,/jpe\?g\|webp\|gif\|avif\|svg/);
  assert.match(server,/Content-Security-Policy', 'sandbox'/);
  assert.match(server,/return res\.status\(404\)\.type\('text\/plain'\)/);
});
test('lobby não apresenta detalhes técnicos para os duelistas', () => {
  assert.doesNotMatch(read('src/routes/home.routes.js'), /version: packageInfo.version/);
});
