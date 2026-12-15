'use strict';

const { normalizeConfiguredOrigins } = require('../config/network');

// Uma instalação HTTPS pode terminar o TLS no Nginx, enquanto o Express recebe
// HTTP em 127.0.0.1. Nesse cenário req.protocol é "http" sem trust proxy,
// embora o Origin do navegador seja "https://dominio". Não devemos relaxar
// a CSP, desligar a proteção CSRF nem confiar em X-Forwarded-* não verificado.
// CLIENT_ORIGIN é a origem pública explicitamente autorizada pelo operador.
function isAllowedAdminWriteOrigin(req, configuredOrigins = process.env.CLIENT_ORIGIN || '') {
  const origin = req.get('origin');
  // Compatibilidade com clientes não navegadores já autenticados por Bearer.
  if (!origin) return true;

  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) return false;

    const host = req.get('host');
    if (!host) return false;
    // Proxy reverso: somente origens configuradas explicitamente, nunca '*'.
    // Não se usam headers X-Forwarded-Host/Proto de clientes não confiáveis.
    const allowed = normalizeConfiguredOrigins(configuredOrigins);
    if (allowed.includes(origin)) return true;

    // Acesso direto (incluindo HTTP no ambiente LAN) mantém a regra same-origin.
    // Se o próprio domínio está configurado para HTTPS, não aceitamos um
    // downgrade HTTP só porque a conexão Nginx -> Node utiliza HTTP interno.
    const self = `${req.protocol}://${host}`;
    if (origin !== self) return false;
    if (parsed.protocol === 'http:' && allowed.some(value => {
      try { const url = new URL(value); return url.protocol === 'https:' && url.host === parsed.host; }
      catch (_) { return false; }
    })) return false;
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = { isAllowedAdminWriteOrigin };
