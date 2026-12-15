const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('server.js');
const auth = read('src/routes/auth.routes.js');
const middleware = read('src/middleware/auth.js');

test('a rota principal exige cookie de sessão válido e a tela de login é pública', () => {
  assert.match(server, /app\.get\('\/login'/);
  assert.match(server, /app\.get\('\/'[\s\S]*?hasValidWebSession\(req\)[\s\S]*?res\.redirect\(302, '\/login'\)/);
  assert.match(server, /index:\s*false/);
  assert.match(server, /getSessionClaims/);
});

test('login e cadastro emitem cookie HttpOnly e logout o revoga', () => {
  assert.match(middleware, /AUTH_COOKIE_NAME = 'duel_session'/);
  assert.match(middleware, /HttpOnly; SameSite=Lax/);
  assert.match(middleware, /NODE_ENV === 'production' && process\.env\.LAN_MODE !== '1' \? '; Secure'/);
  assert.match(auth, /router\.post\('\/register'[\s\S]*?setAuthCookie\(res, token\)/);
  assert.match(auth, /router\.post\('\/login'[\s\S]*?setAuthCookie\(res, token\)/);
  assert.match(auth, /router\.post\('\/logout'[\s\S]*?clearAuthCookie\(res\)/);
  assert.match(auth, /router\.get\('\/me'[\s\S]*?res\.json\(\{ user, token \}\)/);
});
