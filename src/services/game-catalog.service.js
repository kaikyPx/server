'use strict';
const {pool}=require('../config/database');
const {cardSearchPredicate}=require('./card-search.service');
const CARD_FIELDS=`id, name, card_type, frame_type, description, atk, def, level_value, race, attribute_value, archetype, first_tcg_date, image_url, source_url`;
async function releaseStatus(){
 try{const [[r]]=await pool.execute('SELECT max_year,eligible_count,excluded_count,updated_at FROM ocg_catalog_release WHERE id=1');return r||null;}
 catch(e){if(e.code==='ER_NO_SUCH_TABLE')return null;throw e;}
}
async function ensureGameCatalog(){
 const r=await releaseStatus();if(!r)throw Error('Catálogo OCGCore ainda não liberado. Execute npm run catalog:release -- --year 2002 --apply com o servidor parado.');
}
function mapCard(row) {
  return {
    id: Number(row.id), name: row.name, type: row.card_type, frameType: row.frame_type || null,
    description: row.description || '', atk: row.atk == null ? null : Number(row.atk),
    def: row.def == null ? null : Number(row.def), level: row.level_value == null ? null : Number(row.level_value),
    race: row.race || null, attribute: row.attribute_value || null, archetype: row.archetype || null,
    releaseDate: row.first_tcg_date ? (row.first_tcg_date instanceof Date ? row.first_tcg_date.toISOString().slice(0, 10) : String(row.first_tcg_date).slice(0, 10)) : null,
    imageUrl: row.image_url || null, imageLarge: row.image_url || null, sourceUrl: row.source_url || null,
    supportsEffect: true,
    supportedEffectDescription: null
  };
}

async function searchGameCards({ query = '', exactName = '', limit = 60, offset = 0 } = {}) {
  await ensureGameCatalog();
  const q = String(query || '').trim();
  const name = String(exactName || '').trim();
  const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  let where = 'is_in_game=TRUE';
  const params = [];
  if (name || q) {
    const match = await cardSearchPredicate(name || q, { alias: '', exact: Boolean(name), archetype: true });
    where += ` AND ${match.sql}`; params.push(...match.params);
  }
  const [rows] = await pool.execute(`SELECT ${CARD_FIELDS} FROM cards WHERE ${where} ORDER BY name ASC, id ASC LIMIT ? OFFSET ?`, [...params, safeLimit, safeOffset]);
  const [[totalRow]] = await pool.execute(`SELECT COUNT(*) AS amount FROM cards WHERE ${where}`, params);
  const [[catalogRow]] = await pool.execute('SELECT COUNT(*) AS amount FROM cards WHERE is_in_game=TRUE');
  return {
    data: rows.map(mapCard), total: Number(totalRow.amount || 0),
    totalInGame: Number(catalogRow.amount || 0), limit: safeLimit, offset: safeOffset
  };
}

module.exports = { ensureGameCatalog, searchGameCards, releaseStatus };
