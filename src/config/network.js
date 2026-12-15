'use strict';

const os = require('node:os');

function normalizeConfiguredOrigins(value = '') {
  return String(value)
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)
    .map(origin => {
      try { return new URL(origin).origin; }
      catch (_error) { return origin.replace(/\/$/, ''); }
    });
}

function isPrivateIpv4(hostname) {
  const parts = String(hostname).split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  return a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    a === 127;
}

function isLocalHostname(hostname) {
  const host = String(hostname).toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
    host === '::1' || host.startsWith('fc') || host.startsWith('fd') ||
    host.startsWith('fe80:') || isPrivateIpv4(host);
}

function isAllowedClientOrigin(origin, configuredOrigins = []) {
  // Non-browser clients (health checks, CLI, internal requests) do not send Origin.
  if (!origin) return true;
  const configured = Array.isArray(configuredOrigins) ? configuredOrigins : normalizeConfiguredOrigins(configuredOrigins);
  if (configured.includes('*') || configured.includes(origin)) return true;

  let parsed;
  try { parsed = new URL(origin); }
  catch (_error) { return false; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return false;
  if (configured.includes(parsed.origin)) return true;
  return isLocalHostname(parsed.hostname);
}

function isLanHostHeader(hostHeader) {
  if (!hostHeader) return false;
  try {
    const hostname = new URL(`http://${String(hostHeader)}`).hostname;
    return isLocalHostname(hostname);
  } catch (_error) {
    return false;
  }
}

function getLanIPv4Addresses(networkInterfaces = os.networkInterfaces()) {
  const addresses = new Set();
  for (const entries of Object.values(networkInterfaces || {})) {
    for (const entry of entries || []) {
      const isIPv4 = entry.family === 'IPv4' || entry.family === 4;
      if (!isIPv4 || entry.internal || !isPrivateIpv4(entry.address)) continue;
      if (entry.address.startsWith('127.')) continue;
      addresses.add(entry.address);
    }
  }
  return [...addresses].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
}

module.exports = {
  normalizeConfiguredOrigins,
  isPrivateIpv4,
  isLocalHostname,
  isAllowedClientOrigin,
  isLanHostHeader,
  getLanIPv4Addresses
};
