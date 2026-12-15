'use strict';
const { randomUUID } = require('node:crypto');
const { POSTER_IMAGE_PATTERN } = require('./site-content.service');
const { pool } = require('../config/database');
const MAX_NEWS = 10;
const zone = 'America/Fortaleza';
const bad = message => Object.assign(new Error(message), { status: 400 });
function dayKey(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function validateDay(day) {
  if (typeof day !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(day)) throw bad('Data inválida.');
  const date = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) throw bad('Data inválida.');
  return day;
}
function validateSlot(slot) {
  if (!Number.isInteger(slot) || slot < 1 || slot > MAX_NEWS) throw bad(`Escolha uma posição de 1 a ${MAX_NEWS}.`);
  return slot;
}
function normalize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Publicação inválida.');
  const day = validateDay(input.day), slot = validateSlot(input.slot);
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 120 || /[\x00-\x1f\x7f]/.test(title)) throw bad('Informe um título de até 120 caracteres.');
  const imageUrl = input.imageUrl;
  if (typeof imageUrl !== 'string' || !POSTER_IMAGE_PATTERN.test(imageUrl)) throw bad('Envie uma imagem pelo Pegasus.');
  if (typeof input.published !== 'boolean') throw bad('Selecione rascunho ou publicado.');
  return { day, slot, title, imageUrl, published: input.published };
}
const DDL = [
`CREATE TABLE IF NOT EXISTS daily_news_posts (
  news_day DATE NOT NULL,
  news_slot TINYINT UNSIGNED NOT NULL DEFAULT 1,
  title VARCHAR(120) NOT NULL,
  image_url VARCHAR(320) NOT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  revision CHAR(36) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (news_day, news_slot)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
`CREATE TABLE IF NOT EXISTS daily_news_views (
  user_id BIGINT UNSIGNED NOT NULL,
  news_day DATE NOT NULL,
  viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dismissed TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, news_day),
  CONSTRAINT fk_daily_news_views_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
];
// MySQL 8: one atomic ALTER preserves all existing posts as slot 1.
// Old automatic views are not explicit dismissals. Keep their rows and opt-in default 0.
async function migrateSchema(db) {
  for (const sql of DDL) await db.execute(sql);
  const [posts] = await db.execute('SHOW COLUMNS FROM daily_news_posts');
  if (!posts.some(c => c.Field === 'news_slot')) {
    await db.execute(`ALTER TABLE daily_news_posts ADD COLUMN news_slot TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER news_day,
      DROP PRIMARY KEY, ADD PRIMARY KEY (news_day, news_slot)`);
  }
  const [keys] = await db.execute("SHOW INDEX FROM daily_news_posts WHERE Key_name='PRIMARY'");
  if (keys.sort((a,b)=>a.Seq_in_index-b.Seq_in_index).map(k=>k.Column_name).join(',') !== 'news_day,news_slot') {
    throw new Error('Chave de notícias incompatível; confira a migração.');
  }
  const [views] = await db.execute('SHOW COLUMNS FROM daily_news_views');
  if (!views.some(c => c.Field === 'dismissed')) {
    await db.execute('ALTER TABLE daily_news_views ADD COLUMN dismissed TINYINT(1) NOT NULL DEFAULT 0 AFTER viewed_at');
  }
}
let ready;
function ensureDailyNews() {
  if (!ready) ready = migrateSchema(pool).catch(e => { ready = undefined; throw e; });
  return ready;
}
function map(row) {
  return { day: row.day, slot: Number(row.news_slot), title: row.title, imageUrl: row.image_url, published: Boolean(row.is_published), revision: row.revision };
}
const fields = "DATE_FORMAT(p.news_day,'%Y-%m-%d') AS day,p.news_slot,p.title,p.image_url,p.is_published,p.revision";
async function adminGet(db, day) {
  const [rows] = await db.execute(`SELECT ${fields} FROM daily_news_posts p WHERE p.news_day=? ORDER BY p.news_slot`, [validateDay(day)]);
  return rows.map(map);
}
async function adminSave(db, input) {
  const data = normalize(input), revision = randomUUID();
  await db.execute(`INSERT INTO daily_news_posts (news_day,news_slot,title,image_url,is_published,revision) VALUES (?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE title=VALUES(title),image_url=VALUES(image_url),is_published=VALUES(is_published),revision=VALUES(revision)`,
    [data.day,data.slot,data.title,data.imageUrl,Number(data.published),revision]);
  return { ...data, revision };
}
async function adminDisable(db, day, slot) {
  await db.execute('UPDATE daily_news_posts SET is_published=0,revision=? WHERE news_day=? AND news_slot=?', [randomUUID(),validateDay(day),validateSlot(slot)]);
}
async function offer(db, userId, day = dayKey()) {
  const [rows] = await db.execute(`SELECT ${fields} FROM daily_news_posts p WHERE p.news_day=? AND p.is_published=1
    AND NOT EXISTS (SELECT 1 FROM daily_news_views v WHERE v.user_id=? AND v.news_day=p.news_day AND v.dismissed=1)
    ORDER BY p.news_slot LIMIT ${MAX_NEWS}`, [day,userId]);
  return { day, items: rows.map(map) };
}
async function dismiss(db, userId, input, today = dayKey()) {
  // Never accept a date from the client for another day or a user id from the body.
  if (!input || input.day !== today) return false;
  await db.execute(`INSERT INTO daily_news_views (user_id,news_day,dismissed) VALUES (?,?,1)
    ON DUPLICATE KEY UPDATE dismissed=1`, [userId,today]);
  return true;
}
module.exports = { MAX_NEWS, dayKey, validateDay, validateSlot, normalize, DDL, migrateSchema, ensureDailyNews, adminGet, adminSave, adminDisable, offer, dismiss };
