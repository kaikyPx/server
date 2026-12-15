const jwt = require('jsonwebtoken');

function tokenSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET ausente ou muito curto. Configure uma chave aleatória com pelo menos 32 caracteres no .env.');
  }
  return secret;
}

function signToken(user, authVersion = 0) {
  return jwt.sign({ sub: String(user.id), username: user.username, sv: Number(authVersion) }, tokenSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    issuer: 'duel-online-official-v1'
  });
}

function verifyToken(token) {
  return jwt.verify(token, tokenSecret(), { issuer: 'duel-online-official-v1' });
}

const AUTH_COOKIE_NAME = 'duel_session';
function getCookieValue(req, name = AUTH_COOKIE_NAME) {
  const cookieHeader = req.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(separator + 1).trim()); }
    catch (_error) { return ''; }
  }
  return '';
}
function authCookieOptions() {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${process.env.NODE_ENV === 'production' && process.env.LAN_MODE !== '1' ? '; Secure' : ''}`;
}
function setAuthCookie(res, token) {
  res.setHeader('Set-Cookie', `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; ${authCookieOptions()}`);
}
function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', `${AUTH_COOKIE_NAME}=; ${authCookieOptions().replace('Max-Age=604800', 'Max-Age=0')}`);
}
function getSessionClaims(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1] : getCookieValue(req);
  if (!token) return null;
  const claims = verifyToken(token);
  return { token, claims };
}
async function requireAuth(req, res, next) {
  let session;
  try { session = getSessionClaims(req); }
  catch (_error) { return res.status(401).json({ error: 'Sessão inválida ou expirada. Entre novamente.' }); }
  if (!session) return res.status(401).json({ error: 'Faça login para continuar.' });
  const id = Number(session.claims.sub);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(401).json({ error: 'Sessão inválida.' });
  try {
    if (!await require('../services/password-security.service').isSessionCurrent(session.claims)) {
      clearAuthCookie(res);
      return res.status(401).json({ error: 'Sua senha foi alterada. Entre novamente.' });
    }
    req.authToken = session.token;
    req.user = { id, username: session.claims.username, sessionVersion: Number(session.claims.sv ?? 0) };
    return next();
  } catch (error) { return next(error); }
}

module.exports = { requireAuth, signToken, verifyToken, getCookieValue, getSessionClaims, setAuthCookie, clearAuthCookie, AUTH_COOKIE_NAME };
