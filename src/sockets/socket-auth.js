'use strict';

const { getCookieValue } = require('../middleware/auth');
const { isAllowedClientOrigin, normalizeConfiguredOrigins } = require('../config/network');

// O frontend React não lê o JWT (cookie HttpOnly `duel_session`), então o handshake
// pode chegar só com o cookie. Como o navegador anexa o cookie a qualquer WebSocket
// para este host, o cookie só vale quando o Origin é confiável: origem configurada,
// host local ou o próprio host do servidor. O token explícito do legado continua valendo.
function socketSessionToken(handshake, configuredOrigins = process.env.CLIENT_ORIGIN || 'http://localhost:3000') {
  const explicit = handshake?.auth?.token;
  if (typeof explicit === 'string' && explicit) return explicit;

  const headers = handshake?.headers || {};
  const cookieToken = getCookieValue({ headers });
  if (!cookieToken) return '';

  const origin = typeof headers.origin === 'string' ? headers.origin : '';
  if (!origin) return '';
  let parsed;
  try { parsed = new URL(origin); }
  catch (_error) { return ''; }
  if (parsed.origin !== origin || !['http:', 'https:'].includes(parsed.protocol)) return '';
  const sameHost = typeof headers.host === 'string' && parsed.host === headers.host;
  if (sameHost || isAllowedClientOrigin(origin, normalizeConfiguredOrigins(configuredOrigins))) return cookieToken;
  return '';
}

module.exports = { socketSessionToken };
