'use strict';
// Editor Pegasus de missões coletivas. Somente dados do banco definem as regras em produção.
// O registro de resgate continua vinculado à chave estável + semana para evitar crédito repetido.
const {pool} = require('../config/database');
const METRICS = Object.freeze(['ranked_duels', 'ranked_wins']);
const error = (status, message) => Object.assign(new Error(message), {status});
const keyOk = value => typeof value === 'string' && /^[a-z][a-z0-9_]{2,31}$/.test(value);
function intIn(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
function normalize(body, {newMission = false} = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw error(400, 'Informe os dados da missão.');
  const key = body.key;
  if (newMission && !keyOk(key)) throw error(400, 'Identificador: use 3 a 32 letras minúsculas, números ou _. Deve começar por letra.');
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!title || [...title].length > 100 || /[\u0000-\u001f\u007f]/.test(title)) throw error(400, 'Título deve ter de 1 a 100 caracteres.');
  if (!description || [...description].length > 250 || /[\u0000-\u001f\u007f]/.test(description)) throw error(400, 'Descrição deve ter de 1 a 250 caracteres.');
  if (!METRICS.includes(body.metric)) throw error(400, 'Objetivo permitido: duelos ou vitórias ranqueadas.');
  if (!intIn(body.target, 1, 10000)) throw error(400, 'Meta deve estar entre 1 e 10.000.');
  if (!intIn(body.rewardCoins, 1, 1000000)) throw error(400, 'Prêmio deve estar entre 1 e 1.000.000 de Ouro.');
  if (!intIn(body.sortOrder, -10000, 10000)) throw error(400, 'Ordem inválida.');
  if (typeof body.active !== 'boolean') throw error(400, 'Informe se a missão está ativa.');
  return {key, title, description, metric:body.metric, target:body.target, rewardCoins:body.rewardCoins,
    sortOrder:body.sortOrder, active:body.active};
}
function fromRow(row) {
  return {key:row.mission_key,title:row.title,description:row.description,metric:row.metric,
    target:Number(row.target),rewardCoins:Number(row.reward_coins),sortOrder:Number(row.sort_order),active:!!row.active};
}
function dbError(e) {
  if (e?.code === 'ER_NO_SUCH_TABLE') throw error(503, 'Execute a migração 076_clan_mission_editor_016152.sql antes de usar as missões de clã.');
  throw e;
}
async function list(db=pool,{includeInactive=false}={}) {
  try {
    const [rows] = await db.execute(`SELECT mission_key,title,description,metric,target,reward_coins,sort_order,active
      FROM clan_mission_definitions ${includeInactive?'':'WHERE active=1'} ORDER BY sort_order,mission_key`);
    return rows.map(fromRow);
  } catch(e) { dbError(e); }
}
async function get(db,key,{lock=false}={}) {
  if (!keyOk(key)) return null;
  try {
    const [rows] = await db.execute(`SELECT mission_key,title,description,metric,target,reward_coins,sort_order,active
      FROM clan_mission_definitions WHERE mission_key=? ${lock?'FOR UPDATE':''}`, [key]);
    return rows.length ? fromRow(rows[0]) : null;
  } catch(e) { dbError(e); }
}
async function create(body,db=pool) {
  const m=normalize(body,{newMission:true});
  try {
    await db.execute(`INSERT INTO clan_mission_definitions
      (mission_key,title,description,metric,target,reward_coins,sort_order,active)
      VALUES (?,?,?,?,?,?,?,?)`,[m.key,m.title,m.description,m.metric,m.target,m.rewardCoins,m.sortOrder,m.active?1:0]);
    return m;
  } catch(e) { if(e?.code==='ER_DUP_ENTRY')throw error(409,'Já existe uma missão com esse identificador.'); dbError(e); }
}
async function update(key,body,db=pool) {
  if (!keyOk(key)) throw error(400,'Identificador da missão inválido.');
  const m=normalize(body);
  try {
    const [result]=await db.execute(`UPDATE clan_mission_definitions
      SET title=?,description=?,metric=?,target=?,reward_coins=?,sort_order=?,active=? WHERE mission_key=?`,
    [m.title,m.description,m.metric,m.target,m.rewardCoins,m.sortOrder,m.active?1:0,key]);
    // Alguns drivers informam 0 affectedRows quando os valores não mudaram.
    if (!result.affectedRows && !await get(db,key)) throw error(404,'Missão não encontrada.');
    return {...m,key};
  } catch(e) { dbError(e); }
}
function progress(metric,{wins=0,losses=0}={}) {
  return metric==='ranked_duels' ? wins+losses : metric==='ranked_wins' ? wins : 0;
}
module.exports={METRICS,keyOk,normalize,list,get,create,update,progress};
