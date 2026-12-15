'use strict';
// Utilidades comuns aos scripts de ponta a ponta (setup de contas e bot oponente).
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
require('dotenv').config({ path: path.join(root, '.env') });

const credentialsFile = path.join(__dirname, 'test-accounts.local.json');

function baseUrl() {
  if (process.env.E2E_BASE_URL) return process.env.E2E_BASE_URL.replace(/\/+$/, '');
  return `http://127.0.0.1:${Number(process.env.PORT || 3000)}`;
}

function readCredentials() {
  if (!fs.existsSync(credentialsFile)) return null;
  return JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
}

function writeCredentials(accounts) {
  fs.writeFileSync(credentialsFile, `${JSON.stringify(accounts, null, 2)}\n`, { mode: 0o600 });
}

async function login(account) {
  const base = baseUrl();
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ login: account.username, password: account.password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token) throw new Error(`login de ${account.username} falhou: ${body.error || res.status}`);
  return body;
}

module.exports = { root, credentialsFile, baseUrl, readCredentials, writeCredentials, login };
