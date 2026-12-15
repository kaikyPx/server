'use strict';

// O frontend React autentica o Socket.IO pelo cookie HttpOnly `duel_session`
// (nunca guarda o JWT em JS). O legado continua enviando handshake.auth.token.
const test = require('node:test');
const assert = require('node:assert/strict');
const { socketSessionToken } = require('../src/sockets/socket-auth');

const handshake = ({ token, cookie, origin, host = 'meta.example:3000' } = {}) => ({
  auth: token ? { token } : {},
  headers: { ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}), host }
});
const CONFIG = 'https://meta.example';

test('token explícito do legado tem prioridade', () => {
  assert.equal(socketSessionToken(handshake({ token: 'legacy', cookie: 'duel_session=cookie', origin: 'https://evil.example' }), CONFIG), 'legacy');
});

test('cookie duel_session é aceito vindo da origem configurada ou do próprio host', () => {
  assert.equal(socketSessionToken(handshake({ cookie: 'a=1; duel_session=abc%2E1', origin: 'https://meta.example' }), CONFIG), 'abc.1');
  assert.equal(socketSessionToken(handshake({ cookie: 'duel_session=abc', origin: 'http://meta.example:3000' }), CONFIG), 'abc');
});

test('cookie de origem estranha é ignorado (sequestro de WebSocket entre sites)', () => {
  assert.equal(socketSessionToken(handshake({ cookie: 'duel_session=abc', origin: 'https://evil.example' }), CONFIG), '');
});

test('cookie sem Origin é ignorado: navegadores sempre enviam Origin no handshake', () => {
  assert.equal(socketSessionToken(handshake({ cookie: 'duel_session=abc' }), CONFIG), '');
});

test('sem token nem cookie não há sessão', () => {
  assert.equal(socketSessionToken(handshake({ origin: 'https://meta.example' }), CONFIG), '');
});
