'use strict';

const { pool } = require('../config/database');
const { POSTER_IMAGE_PATTERN } = require('./site-content.service');
const VIEWS = Object.freeze(['inicio','duelo','decks','loja','torneios','ranking','perfil','clans','colecao','cartas']);
let ready = false, pending = null;
const invalid = message => Object.assign(new Error(message), {status:400});

function normalizeTarget(value) {
  if (typeof value !== 'string' || value.length > 350 || /[\u0000-\u001f\u007f]/.test(value)) throw invalid('Link do botão inválido.');
  const target = value.trim();
  if (!target) return '';
  if (VIEWS.includes(target)) return target;
  try {
    const url = new URL(target);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.port || /[\u0000-\u001f\u007f]/.test(target)) throw Error('invalid');
    return url.href;
  } catch { throw invalid('Use uma página interna (ex.: loja) ou um link HTTPS válido.'); }
}
function normalizeHomeBanner(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw invalid('Banner inválido.');
  const string = (key,max) => {
    const s = payload[key] == null ? '' : payload[key];
    if (typeof s !== 'string' || s.length > max || /[\u0000-\u001f\u007f]/.test(s)) throw invalid(`Campo ${key} inválido.`);
    return s.trim();
  };
  const title = string('title',120), subtitle = string('subtitle',350), label = string('label',60), imageUrl = string('imageUrl',320);
  if (!imageUrl || !POSTER_IMAGE_PATTERN.test(imageUrl)) throw invalid('Envie uma imagem PNG, JPEG ou WebP pela biblioteca do site.');
  const primaryLabel = string('primaryLabel',48), primaryTarget = normalizeTarget(string('primaryTarget',350));
  const secondaryLabel = string('secondaryLabel',48), secondaryTarget = normalizeTarget(string('secondaryTarget',350));
  if (Boolean(primaryLabel) !== Boolean(primaryTarget) || Boolean(secondaryLabel) !== Boolean(secondaryTarget))
    throw invalid('Para cada botão, informe texto e destino juntos.');
  const sortOrder = Number(payload.sortOrder ?? 0);
  if (!Number.isSafeInteger(sortOrder) || sortOrder < -9999 || sortOrder > 9999) throw invalid('Ordem inválida.');
  if (typeof payload.published !== 'boolean') throw invalid('Indique se o banner está publicado.');
  return {title,subtitle,label,imageUrl,primaryLabel,primaryTarget,secondaryLabel,secondaryTarget,sortOrder,published:payload.published};
}
async function ensureHomeBanners() {
  if (ready) return;
  if (!pending) pending = pool.execute(`CREATE TABLE IF NOT EXISTS site_home_banners (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(120) NOT NULL DEFAULT '',
    subtitle VARCHAR(350) NOT NULL DEFAULT '',
    label VARCHAR(60) NOT NULL DEFAULT '',
    image_url VARCHAR(320) NOT NULL,
    primary_label VARCHAR(48) NOT NULL DEFAULT '',
    primary_target VARCHAR(350) NOT NULL DEFAULT '',
    secondary_label VARCHAR(48) NOT NULL DEFAULT '',
    secondary_target VARCHAR(350) NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    is_published TINYINT(1) NOT NULL DEFAULT 0,
    created_by BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_home_banners_public (is_published,sort_order,id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).then(()=>{ready=true;}).finally(()=>{pending=null;});
  return pending;
}
function mapRow(row) {
  return {id:Number(row.id),title:row.title,subtitle:row.subtitle,label:row.label,imageUrl:row.image_url,
    primaryLabel:row.primary_label,primaryTarget:row.primary_target,secondaryLabel:row.secondary_label,
    secondaryTarget:row.secondary_target,sortOrder:Number(row.sort_order),published:Boolean(row.is_published)};
}
async function listHomeBanners(onlyPublished=false) {
  await ensureHomeBanners();
  const [rows] = await pool.execute(`SELECT id,title,subtitle,label,image_url,primary_label,primary_target,
    secondary_label,secondary_target,sort_order,is_published FROM site_home_banners
    ${onlyPublished ? 'WHERE is_published=1' : ''} ORDER BY sort_order ASC,id DESC LIMIT 100`);
  return rows.map(mapRow);
}
async function createHomeBanner(payload,userId) {
  const b=normalizeHomeBanner(payload); await ensureHomeBanners();
  const [result]=await pool.execute(`INSERT INTO site_home_banners (title,subtitle,label,image_url,primary_label,primary_target,
    secondary_label,secondary_target,sort_order,is_published,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [b.title,b.subtitle,b.label,b.imageUrl,b.primaryLabel,b.primaryTarget,b.secondaryLabel,b.secondaryTarget,b.sortOrder,Number(b.published),userId]);
  return Number(result.insertId);
}
async function updateHomeBanner(id,payload) {
  const b=normalizeHomeBanner(payload); await ensureHomeBanners();
  const [result]=await pool.execute(`UPDATE site_home_banners SET title=?,subtitle=?,label=?,image_url=?,primary_label=?,
    primary_target=?,secondary_label=?,secondary_target=?,sort_order=?,is_published=? WHERE id=?`,
    [b.title,b.subtitle,b.label,b.imageUrl,b.primaryLabel,b.primaryTarget,b.secondaryLabel,b.secondaryTarget,b.sortOrder,Number(b.published),id]);
  return result.affectedRows>0;
}
async function deleteHomeBanner(id) {
  await ensureHomeBanners(); const [result]=await pool.execute('DELETE FROM site_home_banners WHERE id=?',[id]); return result.affectedRows>0;
}
module.exports={VIEWS,normalizeTarget,normalizeHomeBanner,ensureHomeBanners,listHomeBanners,createHomeBanner,updateHomeBanner,deleteHomeBanner};
