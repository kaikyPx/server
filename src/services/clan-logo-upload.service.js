'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { validatePoster } = require('./site-poster-upload.service');
const MAX_CLAN_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_DIR = path.join(__dirname, '..', '..', 'public', 'uploads', 'clan-logos');
const validClanLogoUrl = value => typeof value === 'string' && /^\/uploads\/clan-logos\/[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(value);
async function storeClanLogo(bytes, mime) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_CLAN_LOGO_BYTES) {
    throw Object.assign(new Error('A logo deve ter até 2 MB.'), { status: 400 });
  }
  const ext = validatePoster(bytes, mime);
  await fs.mkdir(LOGO_DIR, { recursive: true });
  const filename = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(LOGO_DIR, filename), bytes, { flag: 'wx', mode: 0o644 });
  return `/uploads/clan-logos/${filename}`;
}
module.exports = { MAX_CLAN_LOGO_BYTES, validClanLogoUrl, storeClanLogo };
