'use strict';
const {EQUIPMENT_COLUMNS,validKey,isEquipableKey,listItems} = require('./cosmetics.catalog');
const COLUMNS = Object.values(EQUIPMENT_COLUMNS);
function publicEquipment(row = {}) {
  const result = {};
  for (const [type, col] of Object.entries(EQUIPMENT_COLUMNS)) {
    const key = String(row[col] || '');
    result[col] = isEquipableKey(key,type) ? key : null;
  }
  return result;
}
function normalizeIds(ids, max = 80) {
  return [...new Set((ids || []).map(Number).filter(id => Number.isSafeInteger(id) && id > 0))].slice(0,max);
}
async function getPublicEquipment(ids, connection = null) {
  const valid = normalizeIds(ids);
  if (!valid.length) return {};
  const db = connection || require('../config/database').pool;
  const [rows] = await db.execute(
    `SELECT user_id, ${COLUMNS.join(', ')} FROM game_cosmetic_equipment WHERE user_id IN (${valid.map(()=>'?').join(',')})`, valid
  );
  // Carrega a lista de chaves novas apenas se o resultado não puder ser validado pelo catálogo em memória.
  if(rows.some(row=>Object.entries(EQUIPMENT_COLUMNS).some(([type,col])=>{const key=row[col];return key && validKey(key) && key.startsWith(type+'_') && !isEquipableKey(key,type)}))) await listItems(db,true);
  const result = {};
  for (const id of valid) result[id] = publicEquipment();
  for (const row of rows) result[Number(row.user_id)] = publicEquipment(row);
  return result;
}
module.exports = {publicEquipment, getPublicEquipment, normalizeIds};
