'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { isAllowedAdminWriteOrigin } = require('../src/middleware/admin-origin');
const root = path.resolve(__dirname, '..');
const source = file => fs.readFileSync(path.join(root, file), 'utf8');

function fakeRequest(origin, host = 'metaduel.vps-kinghost.net', protocol = 'http') {
  return {
    protocol,
    get(field) {
      if (field.toLowerCase() === 'host') return host;
      if (field.toLowerCase() === 'origin') return origin;
      return undefined;
    }
  };
}

test('admin: escrita pelo domínio HTTPS público funciona atrás de Nginx HTTP local', () => {
  const req = fakeRequest('https://metaduel.vps-kinghost.net');
  assert.equal(isAllowedAdminWriteOrigin(req, 'https://metaduel.vps-kinghost.net'), true);
  assert.equal(isAllowedAdminWriteOrigin(req, 'http://localhost:3000'), false);
  assert.equal(isAllowedAdminWriteOrigin(req, ''), false);
  const route = source('src/routes/admin.routes.js');
  assert.match(route, /if \(!isAllowedAdminWriteOrigin\(req\)\) return res\.status\(403\)/);
});

test('admin: acesso direto local continua protegido com regra same-origin', () => {
  assert.equal(isAllowedAdminWriteOrigin(fakeRequest('http://127.0.0.1:3000', '127.0.0.1:3000'), ''), true);
  assert.equal(isAllowedAdminWriteOrigin(fakeRequest('https://metaduel.vps-kinghost.net', 'metaduel.vps-kinghost.net', 'https'), ''), true);
});

test('admin: origem externa, malformada ou esquema não HTTP(S) continua negada', () => {
  const trusted = 'https://metaduel.vps-kinghost.net';
  for (const origin of [
    'https://evil.example',
    'https://metaduel.vps-kinghost.net.evil.example',
    'http://metaduel.vps-kinghost.net',
    'null',
    'file:///etc/passwd',
    'https://metaduel.vps-kinghost.net/path',
    'https://metaduel.vps-kinghost.net@evil.example'
  ]) {
    assert.equal(isAllowedAdminWriteOrigin(fakeRequest(origin), trusted), false, origin);
  }
  // O valor '*' na configuração de CORS não autoriza outras origens para escritas.
  assert.equal(isAllowedAdminWriteOrigin(fakeRequest('https://evil.example'), '*'), false);
  assert.equal(isAllowedAdminWriteOrigin(fakeRequest(undefined), trusted), true);
});

test('editor de boosters: probabilidades usam <progress> sem estilos inline', () => {
  const server = source('server.js');
  assert.match(server, /styleSrc: \["'self'", 'https:\/\/fonts\.googleapis\.com'\]/);
  assert.doesNotMatch(server, /'unsafe-inline'/);
});

test('admin: servidor de teste aceita origem HTTPS configurada e rejeita outra em HTTP 403', async () => {
  const app = express();
  app.use(express.json());
  app.post('/api/admin/players/6/resources', (req, res) => {
    if (!isAllowedAdminWriteOrigin(req, 'https://metaduel.vps-kinghost.net')) {
      return res.status(403).json({ error: 'Origem não autorizada' });
    }
    return res.json({ ok: true });
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/admin/players/6/resources`;
    for (const [origin, expected] of [
      ['https://metaduel.vps-kinghost.net', 200],
      ['https://evil.example', 403]
    ]) {
      const res = await fetch(url, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(res.status, expected, origin);
    }
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
