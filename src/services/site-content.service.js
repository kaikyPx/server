'use strict';

const { pool } = require('../config/database');

const SITE_PAGES = Object.freeze(['inicio','loja','torneios','ranking','perfil','decks','duelo','clans','colecao','cartas']);
const SITE_KINDS = Object.freeze(['poster','noticia','aviso','home-news','home-roadmap']);
const SITE_VIEWS = Object.freeze(['', ...SITE_PAGES]);
const POSTER_IMAGE_PATTERN = /^\/uploads\/site-posters\/[0-9a-f]{32}\.(?:png|jpg|webp)$/;
let ready = false, pending = null;

async function ensureSiteContent() {
  if (ready) return;
  if (!pending) pending = pool.execute(`CREATE TABLE IF NOT EXISTS site_content_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    page_key VARCHAR(24) NOT NULL,
    content_type VARCHAR(12) NOT NULL,
    title VARCHAR(120) NOT NULL,
    body VARCHAR(1200) NOT NULL DEFAULT '',
    label VARCHAR(60) NOT NULL DEFAULT '',
    image_url VARCHAR(320) NOT NULL DEFAULT '',
    action_label VARCHAR(48) NOT NULL DEFAULT '',
    action_view VARCHAR(24) NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    is_published TINYINT(1) NOT NULL DEFAULT 0,
    created_by BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_site_content_published (is_published,page_key,sort_order)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).then(() => {ready = true;}).finally(() => {pending = null;});
  return pending;
}

function normalizeSiteContent(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Object.assign(new Error('Dados de conteúdo inválidos.'), {status:400});
  const plain = (key, max) => {
    const value = payload[key] == null ? '' : payload[key];
    if (typeof value !== 'string' || value.length > max || (key === 'body' ? /[\u0000-\u0009\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value)) throw Object.assign(new Error(`Campo ${key} inválido (máximo ${max} caracteres).`), {status:400});
    return value.trim();
  };
  const pageKey = plain('pageKey',24), type = plain('type',12);
  if (!SITE_PAGES.includes(pageKey) || !SITE_KINDS.includes(type) || (type.startsWith('home-') && pageKey !== 'inicio')) throw Object.assign(new Error('Página ou tipo não permitido.'), {status:400});
  const title = plain('title',120), body = plain('body',1200), label = plain('label',60), imageUrl = plain('imageUrl',320), actionLabel = plain('actionLabel',48), actionView = plain('actionView',24);
  if (!title) throw Object.assign(new Error('Informe um título.'), {status:400});
  if (imageUrl && !POSTER_IMAGE_PATTERN.test(imageUrl)) throw Object.assign(new Error('Use uma imagem enviada pela biblioteca do site.'), {status:400});
  if (type === 'poster' && !imageUrl) throw Object.assign(new Error('Selecione uma imagem para o pôster.'), {status:400});
  if (!SITE_VIEWS.includes(actionView)) throw Object.assign(new Error('Destino de botão inválido.'), {status:400});
  if (actionView && !actionLabel || !actionView && actionLabel) throw Object.assign(new Error('Preencha o botão e o destino juntos.'), {status:400});
  const order = Number(payload.sortOrder ?? 0);
  if (!Number.isSafeInteger(order) || order < -9999 || order > 9999) throw Object.assign(new Error('Ordem inválida.'), {status:400});
  if (typeof payload.published !== 'boolean') throw Object.assign(new Error('Selecione publicado ou rascunho.'), {status:400});
  return { pageKey, type, title, body, label, imageUrl, actionLabel, actionView, sortOrder:order, published:payload.published };
}

function rowToContent(row) {
  return {id:Number(row.id),pageKey:row.page_key,type:row.content_type,title:row.title,body:row.body,label:row.label,
    imageUrl:row.image_url,actionLabel:row.action_label,actionView:row.action_view,sortOrder:Number(row.sort_order),
    published:Boolean(row.is_published),createdAt:row.created_at,updatedAt:row.updated_at};
}

async function listSiteContent(publishedOnly = false) {
  await ensureSiteContent();
  const [rows] = await pool.execute(`SELECT id,page_key,content_type,title,body,label,image_url,action_label,action_view,
    sort_order,is_published,created_at,updated_at FROM site_content_items ${publishedOnly ? 'WHERE is_published=1' : ''}
    ORDER BY page_key ASC,sort_order ASC,id DESC LIMIT 300`);
  return rows.map(rowToContent);
}

async function createSiteContent(payload,userId) {
  const data=normalizeSiteContent(payload);await ensureSiteContent();
  const [result]=await pool.execute(`INSERT INTO site_content_items
    (page_key,content_type,title,body,label,image_url,action_label,action_view,sort_order,is_published,created_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [data.pageKey,data.type,data.title,data.body,data.label,data.imageUrl,data.actionLabel,data.actionView,data.sortOrder,Number(data.published),userId]);
  return Number(result.insertId);
}
async function updateSiteContent(id,payload) {
  const data=normalizeSiteContent(payload);await ensureSiteContent();
  const [result]=await pool.execute(`UPDATE site_content_items SET page_key=?,content_type=?,title=?,body=?,label=?,image_url=?,action_label=?,action_view=?,sort_order=?,is_published=? WHERE id=?`,
    [data.pageKey,data.type,data.title,data.body,data.label,data.imageUrl,data.actionLabel,data.actionView,data.sortOrder,Number(data.published),id]);
  return result.affectedRows > 0;
}
async function deleteSiteContent(id) {
  await ensureSiteContent();const [result]=await pool.execute('DELETE FROM site_content_items WHERE id=?',[id]);return result.affectedRows > 0;
}

module.exports={SITE_PAGES,SITE_KINDS,POSTER_IMAGE_PATTERN,normalizeSiteContent,ensureSiteContent,listSiteContent,createSiteContent,updateSiteContent,deleteSiteContent};
