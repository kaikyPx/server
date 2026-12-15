'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeConfiguredOrigins,
  isPrivateIpv4,
  isAllowedClientOrigin,
  isLanHostHeader,
  getLanIPv4Addresses
} = require('../src/config/network');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('origens locais e IPs privados da LAN são aceitos, mas origem pública não autorizada é negada', () => {
  const configured = normalizeConfiguredOrigins('http://localhost:3000, https://metaduel.example/');
  assert.deepEqual(configured, ['http://localhost:3000', 'https://metaduel.example']);
  assert.equal(isAllowedClientOrigin(undefined, configured), true);
  assert.equal(isAllowedClientOrigin('http://localhost:3000', configured), true);
  assert.equal(isAllowedClientOrigin('http://192.168.1.25:3000', configured), true);
  assert.equal(isAllowedClientOrigin('http://192.168.1.102:3000', configured), true);
  assert.equal(isAllowedClientOrigin('http://10.0.0.8:3000', configured), true);
  assert.equal(isAllowedClientOrigin('http://172.20.1.10:3000', configured), true);
  assert.equal(isAllowedClientOrigin('https://metaduel.example', configured), true);
  assert.equal(isAllowedClientOrigin('https://untrusted.example', configured), false);
  assert.equal(isAllowedClientOrigin('javascript:alert(1)', configured), false);
});

test('detecção de faixa privada IPv4 cobre os blocos usuais de rede local', () => {
  for (const address of ['10.1.2.3', '172.16.0.1', '172.31.255.254', '192.168.1.20', '169.254.2.3', '127.0.0.1']) {
    assert.equal(isPrivateIpv4(address), true, `${address} deve ser local/privado`);
  }
  for (const address of ['8.8.8.8', '172.32.0.1', '192.167.1.1', '999.1.1.1']) {
    assert.equal(isPrivateIpv4(address), false, `${address} não deve ser classificado como privado`);
  }
});

test('lista apenas IPv4 privados externos à máquina para impressão dos endereços LAN', () => {
  const detected = getLanIPv4Addresses({
    Ethernet: [
      { address: '192.168.1.25', family: 'IPv4', internal: false },
      { address: '10.0.0.4', family: 4, internal: false },
      { address: '127.0.0.1', family: 'IPv4', internal: true },
      { address: '8.8.8.8', family: 'IPv4', internal: false },
      { address: 'fe80::1', family: 'IPv6', internal: false }
    ]
  });
  assert.deepEqual(detected, ['10.0.0.4', '192.168.1.25']);
});

test('servidor e documentação habilitam acesso LAN com host amplo e mesma origem para Socket.IO', () => {
  const server = read('server.js');
  const env = read('.env.example');
  const packageJson = JSON.parse(read('package.json'));
  assert.match(server, /process\.env\.HOST \|\| '0\.0\.0\.0'/);
  assert.match(server, /server\.listen\(port, host/);
  assert.equal((server.match(/origin: allowClientOrigin/g) || []).length, 2);
  assert.match(server, /getLanIPv4Addresses\(\)/);
  assert.match(server, /fonts\.googleapis\.com/);
  assert.match(server, /fonts\.gstatic\.com/);
  assert.match(server, /NODE_ENV === 'production'/);
  assert.match(server, /upgradeInsecureRequests: null/);
  const startLan = toolingFile('scripts/start-lan.js');
  if (startLan.exists) assert.match(startLan.read(), /process\.env\.LAN_MODE = '1'/);
  assert.match(read('src/middleware/auth.js'), /NODE_ENV === 'production' && process\.env\.LAN_MODE !== '1'/);
  assert.doesNotMatch(server, /network:\s*\{\s*host,\s*port,\s*lanAddresses/);
  assert.match(server, /app\.get\('\/health', async/);
  assert.match(env, /^HOST=0\.0\.0\.0$/m);
  assert.equal(packageJson.scripts['start:lan'], 'node scripts/start-lan.js');
  assert.match(read('README.md'), /Acesso pela rede local/);
  assert.match(read('README.md'), /open-metaduel-firewall\.ps1/);
  const firewall = toolingFile('scripts/windows/open-metaduel-firewall.ps1');
  if (firewall.exists) {
    assert.match(firewall.read(), /-RemoteAddress LocalSubnet/);
    assert.match(firewall.read(), /-Profile Any/);
  }
  const checkLan = toolingFile('scripts/windows/check-metaduel-lan.ps1');
  if (checkLan.exists) assert.match(checkLan.read(), /Test-NetConnection/);
});

test('host local é detectado para remover upgrade-insecure-requests mesmo em produção', () => {
  for (const host of ['192.168.1.102:3000', '10.0.0.8:3000', '172.20.0.4:3000', 'localhost:3000', '127.0.0.1:3000']) {
    assert.equal(isLanHostHeader(host), true, `${host} deve ser tratado como LAN`);
  }
  for (const host of ['metaduel.example', '8.8.8.8:3000', '172.32.0.1:3000', '']) {
    assert.equal(isLanHostHeader(host), false, `${host} não deve ser tratado como LAN`);
  }
});

test('Helmet remove explicitamente upgrade-insecure-requests e cabeçalhos de origem em HTTP local', () => {
  const server = read('server.js');
  assert.match(server, /upgradeInsecureRequests:\s*null/);
  assert.match(server, /isLanRequest = process\.env\.LAN_MODE === '1' \|\| isLanHostHeader\(req\.headers\.host\)/);
  assert.match(server, /crossOriginOpenerPolicy:\s*false/);
  assert.match(server, /originAgentCluster:\s*false/);
  assert.match(server, /hsts:\s*false/);
  assert.match(server, /app\.get\('\/health\/security'/);
});

test('v0.16.14: endpoint de diagnóstico documenta o resultado real da política de segurança LAN', () => {
  const server = read('server.js');
  const readme = read('README.md');
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '0.16.14');
  assert.match(server, /app\.get\('\/health\/security'/);
  assert.match(server, /upgradeInsecureRequests:\s*null/);
  assert.match(readme, /health\/security/);
  assert.match(readme, /upgradeInsecureRequests/);
});
