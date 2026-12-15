'use strict';
const { pool } = require('../config/database');
const CATEGORIES = Object.freeze(['weekly', 'monthly', 'flash', 'special']);
const BANNER_PATTERN = /^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/;
function assertCategory(value) {
  if (typeof value !== 'string' || !CATEGORIES.includes(value))
    throw Object.assign(new Error('Categoria de torneio inválida.'), {status: 400});
  return value;
}
function assertBanner(value) {
  if (typeof value !== 'string' || !BANNER_PATTERN.test(value))
    throw Object.assign(new Error('Imagem inválida. Envie PNG, JPG ou WebP pelo Pegasus.'), {status: 400});
  return value;
}
async function listCategoryBanners(db = pool) {
  const banners = Object.fromEntries(CATEGORIES.map(category => [category, null]));
  const [rows] = await db.execute('SELECT category, banner_url FROM tournament_category_banners');
  for (const row of rows) if (CATEGORIES.includes(row.category) && BANNER_PATTERN.test(String(row.banner_url || '')))
    banners[row.category] = row.banner_url;
  return banners;
}
async function saveCategoryBanner(category, bannerUrl, actorId, db = pool) {
  assertCategory(category);
  if (bannerUrl === null) {
    await db.execute('DELETE FROM tournament_category_banners WHERE category=?', [category]);
    return {ok:true, category, bannerUrl:null};
  }
  assertBanner(bannerUrl);
  await db.execute(`INSERT INTO tournament_category_banners(category,banner_url,updated_by)
    VALUES(?,?,?) ON DUPLICATE KEY UPDATE banner_url=VALUES(banner_url),updated_by=VALUES(updated_by)`,
    [category,bannerUrl,Number(actorId)]);
  return {ok:true,category,bannerUrl};
}
module.exports = { CATEGORIES, BANNER_PATTERN, assertCategory, assertBanner, listCategoryBanners, saveCategoryBanner };
