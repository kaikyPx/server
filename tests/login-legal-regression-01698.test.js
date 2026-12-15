'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function authHarness() {
  const handlers = {};
  const queries = [];
  const cookies = [];
  let attemptsToCreateConnection = 0;
  const fakeRouter = () => ({
    get(route, ...callbacks) { handlers[`GET ${route}`] = callbacks.at(-1); return this; },
    post(route, ...callbacks) { handlers[`POST ${route}`] = callbacks.at(-1); return this; },
    patch() { return this; },
    put() { return this; },
    delete() { return this; },
    use() { return this; }
  });
  const mocks = {
    express: { Router: fakeRouter },
    bcryptjs: {
      compare: async (password, hash) => password === 'senha-correta' && hash === 'hash-teste',
      hash: async () => 'hash-teste'
    },
    '../config/database': {
      pool: {
        async execute(sql, params) {
          queries.push({ sql, params });
          if (sql.includes('FROM users WHERE username = ? OR email = ? LIMIT 1')) {
            return [[{
              id: 23, username: 'duelista', email: 'jogador@example.com',
              password_hash: 'hash-teste', coins: 100, diamonds: 10, rating: 1000,
              tournament_chips: 0
            }]];
          }
          throw new Error(`Consulta inesperada: ${sql}`);
        },
        getConnection: async () => { attemptsToCreateConnection += 1; throw new Error('Cadastro não deveria acessar banco'); }
      }
    },
    '../middleware/auth': {
      requireAuth: () => {}, signToken: user => `token-${user.id}`,
      setAuthCookie: (_res, token) => cookies.push(token), clearAuthCookie: () => {}
    },
    '../services/starter-decks.service': {},
    '../services/initial-account-settings.service': {},
    '../services/legal-acceptance.service': {
      validAcknowledgement: body => body?.legalAccepted === true && body?.termsVersion === '2026-12-10' && body?.privacyVersion === '2026-12-10',
      ensureSchema: async () => {}, recordAcceptance: async () => {}
    },
    '../services/admin-banlist.service': {},
    '../services/password-security.service': { getAuthVersion: async () => 1 }
  };
  const module = { exports: {} };
  const requireMock = name => Object.prototype.hasOwnProperty.call(mocks, name) ? mocks[name] : require(name);
  const authSource = read('src/routes/auth.routes.js');
  vm.runInNewContext(`(function(require,module,__dirname){${authSource}\n})`, {})(requireMock, module, path.join(root,'src/routes'));
  return { handlers, queries, cookies, get attemptsToCreateConnection(){return attemptsToCreateConnection;} };
}
async function submit(handler, body) {
  let statusCode = 200;
  let response = null;
  let nextError = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(data) { response = data; return this; }
  };
  await handler({ body }, res, error => { nextError = error; });
  return { statusCode, response, nextError };
}

test('0.16.98: login de conta existente dispensa aceite legal e mantém sessão', async () => {
  const harness = authHarness();
  const result = await submit(harness.handlers['POST /login'], { login: 'duelista', password: 'senha-correta' });
  assert.equal(result.nextError, null);
  assert.equal(result.statusCode, 200);
  assert.equal(result.response.user.username, 'duelista');
  assert.equal(result.response.token, 'token-23');
  assert.deepEqual(harness.cookies, ['token-23']);
  assert.equal(harness.queries.length, 1);
});

test('0.16.98: login não ignora validação de senha e campos obrigatórios', async () => {
  const harness = authHarness();
  const wrong = await submit(harness.handlers['POST /login'], { login: 'duelista', password: 'senha-errada' });
  assert.equal(wrong.statusCode, 401);
  assert.match(wrong.response.error, /senha incorretos/i);
  const blank = await submit(harness.handlers['POST /login'], {});
  assert.equal(blank.statusCode, 400);
  assert.match(blank.response.error, /usuário\/e-mail e senha/i);
  const emptyBody = await submit(harness.handlers['POST /login'], undefined);
  assert.equal(emptyBody.statusCode, 400);
  assert.equal(harness.cookies.length, 0);
});

test('0.16.98: somente cadastro novo exige Termos e Política, antes do banco', async () => {
  const harness = authHarness();
  const denied = await submit(harness.handlers['POST /register'], {
    username: 'novo', email: 'novo@example.com', password: '12345678'
  });
  assert.equal(denied.statusCode, 400);
  assert.match(denied.response.error, /Termos de Uso/);
  assert.equal(harness.queries.length, 0);
  assert.equal(harness.attemptsToCreateConnection, 0);
  const authSource = read('src/routes/auth.routes.js');
  const loginSegment = authSource.split("router.post('/login'")[1].split('// Reset público')[0];
  assert.doesNotMatch(loginSegment, /validAcknowledgement/);
});
