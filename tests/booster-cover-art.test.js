'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const { BOOSTER_COVER_ART, getBoosterCover } = require('../src/game/booster-cover-art');
const root = path.resolve(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'src/services/shop.service.js'), 'utf8');

const covers = Object.entries(BOOSTER_COVER_ART);

test('oito coleções têm capas locais com slugs estáveis e arte válida', () => {
  assert.equal(covers.length, 8);
  for (const [slug, asset] of covers) {
    assert.match(asset, /^\/assets\/packs\/[a-z0-9-]+\.(?:jpg|svg)$/);
    const filename = path.join(root, 'frontend/public', asset);
    const content = fs.readFileSync(filename);
    if (asset.endsWith('.svg')) {
      assert.ok(content.length > 1500, `${slug}: SVG original não pode estar vazio`);
      assert.match(content.toString('utf8'), /<svg[\s>]/);
    } else {
      assert.ok(content.length > 100000, `${slug} precisa de uma arte real`);
      // Compatibilidade VPS: algumas capas legadas .jpg contêm PNG legítimo.
      // Validar o formato real, sem rejeitar uma arte válida por causa da extensão.
      const isJpeg = content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff;
      const isPng = content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        && content.readUInt32BE(8) === 13
        && content.subarray(12, 16).toString('ascii') === 'IHDR'
        && content.readUInt32BE(16) > 0 && content.readUInt32BE(20) > 0
        && content.subarray(content.length - 8, content.length - 4).toString('ascii') === 'IEND';
      assert.ok(isJpeg || isPng, `${slug}: a capa precisa conter imagem JPEG ou PNG válida`);
    }
    assert.equal(getBoosterCover(slug, '/assets/old-card.png'), asset);
  }
  assert.equal(getBoosterCover('not-installed', '/assets/old-card.png'), '/assets/old-card.png');
});

test('as capas são aplicadas no MySQL e também sobre covers antigos retornados pela consulta', () => {
  for (const slugVar of ['SET_SLUG', 'MRD_SET_SLUG', 'SRL_SET_SLUG', 'TP1_SET_SLUG', 'TP2_SET_SLUG', 'TP3_SET_SLUG', 'PSV_SET_SLUG', 'LON_SET_SLUG'])
    assert.match(service, new RegExp(`const cover = getBoosterCover\\(${slugVar}\\)`));
  assert.match(service, /coverImage: getBoosterCover\(row.slug, row.cover_image_url\)/);
  assert.match(service, /cover_image_url=COALESCE\(VALUES\(cover_image_url\), card_packs.cover_image_url\)/);
});

