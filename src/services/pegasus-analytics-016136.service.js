'use strict';
// Indicadores 0.16.136: leituras agregadas, sem PII, janelas UTC e sem armazenamento de tokens.
const { pool } = require('../config/database');
const { snapshot } = require('./pegasus-error-monitor-016136');
const VALID_PERIODS = new Set([7, 30, 90]);
const num = value => Number(value || 0);
const clean = row => Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [key, value === null ? null : typeof value === 'number' || typeof value === 'bigint' ? num(value) : value]));
function validateDays(value) {
  const days = Number(value ?? 30);
  if (!VALID_PERIODS.has(days)) throw Object.assign(new Error('Período inválido: escolha 7, 30 ou 90 dias.'), {status:400});
  return days;
}
const dailyCache = new Map();
let trackingWarningAt = 0;
async function noteAuthenticated(userId) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const day = new Date().toISOString().slice(0,10), key = `${id}:${day}`;
  if (dailyCache.has(key)) return;
  if (dailyCache.size > 30000) dailyCache.clear();
  dailyCache.set(key, true);
  try {
    await pool.execute(`INSERT INTO analytics_user_activity_daily (user_id,activity_day,first_seen_at)
      VALUES (?,UTC_DATE(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE user_id=user_id`, [id]);
  } catch (error) {
    dailyCache.delete(key); // Tenta novamente após a migração ou a recuperação do banco.
    if (Date.now() - trackingWarningAt > 600000) {
      trackingWarningAt = Date.now();
      console.warn('[Pegasus Analytics] Atividade não registrada (confira migração 070):', error.code || 'database_error');
    }
  }
}
async function report(daysInput) {
  const days = validateDays(daysInput);
  const query = (sql, args=[]) => pool.execute(sql, args).then(([rows])=>rows);
  const [players, active, retention, duels, duelTrend, results, sales, salesTrend, payments] = await Promise.all([
    query(`SELECT COUNT(*) total, SUM(created_at>=UTC_DATE()-INTERVAL ? DAY) newUsers,
      SUM(created_at>=UTC_DATE()-INTERVAL ? DAY AND created_at<UTC_DATE()-INTERVAL ? DAY) previousWindowNewUsers
      FROM users`,[days-1,days*2-1,days]),
    query(`SELECT COUNT(DISTINCT IF(activity_day=UTC_DATE(),user_id,NULL)) dau,
       COUNT(DISTINCT IF(activity_day>=UTC_DATE()-INTERVAL 6 DAY,user_id,NULL)) wau,
       COUNT(DISTINCT IF(activity_day>=UTC_DATE()-INTERVAL 29 DAY,user_id,NULL)) mau,
       COUNT(DISTINCT IF(activity_day>=UTC_DATE()-INTERVAL ? DAY,user_id,NULL)) periodActive
       FROM analytics_user_activity_daily WHERE activity_day>=UTC_DATE()-INTERVAL 89 DAY`,[days-1]),
    query(`SELECT COUNT(*) cohort,
      SUM(EXISTS(SELECT 1 FROM analytics_user_activity_daily a1
        WHERE a1.user_id=u.id AND a1.activity_day=DATE(u.created_at)+INTERVAL 1 DAY)) returnedD1,
      SUM(EXISTS(SELECT 1 FROM analytics_user_activity_daily a7
        WHERE a7.user_id=u.id AND a7.activity_day=DATE(u.created_at)+INTERVAL 7 DAY)) returnedD7,
      SUM(EXISTS(SELECT 1 FROM analytics_user_activity_daily a0
        WHERE a0.user_id=u.id AND a0.activity_day=DATE(u.created_at))) observedCreated
      FROM users u WHERE u.created_at>=UTC_DATE()-INTERVAL ? DAY
        AND u.created_at<UTC_DATE()-INTERVAL 7 DAY
        AND EXISTS (SELECT 1 FROM analytics_user_activity_daily a0
          WHERE a0.user_id=u.id AND a0.activity_day=DATE(u.created_at))`,[days]),
    query(`SELECT COUNT(*) started, SUM(status='finished') finished,
      SUM(status='abandoned') abandoned, SUM(ranked=1) ranked,
      SUM(status='finished' AND ranked=1) rankedFinished,
      AVG(IF(status='finished' AND started_at IS NOT NULL AND finished_at>=started_at,
      TIMESTAMPDIFF(SECOND,started_at,finished_at)/60,NULL)) avgMinutes,
      COUNT(DISTINCT player1_id) player1Distinct
      FROM duels WHERE created_at>=UTC_DATE()-INTERVAL ? DAY`,[days-1]),
    query(`SELECT DATE_FORMAT(created_at,'%Y-%m-%d') day, COUNT(*) started,SUM(status='finished') finished,
      SUM(ranked=1) ranked FROM duels WHERE created_at>=UTC_DATE()-INTERVAL ? DAY
      GROUP BY DATE_FORMAT(created_at,'%Y-%m-%d') ORDER BY day ASC`,[days-1]),
    query(`SELECT COUNT(*) completed, SUM(ranked=1) rankedCompleted,
      SUM(winner_id IS NULL) draws, SUM(ranked=0) casualCompleted
      FROM duels WHERE status='finished' AND finished_at>=UTC_DATE()-INTERVAL ? DAY`,[days-1]),
    query(`SELECT action_type AS actionType,COUNT(*) orders,
      COALESCE(SUM(quantity),0) units,
      COALESCE(SUM(GREATEST(-coin_delta,0)),0) gold,
      COALESCE(SUM(GREATEST(-diamond_delta,0)),0) diamonds,
      COALESCE(SUM(GREATEST(-tournament_chip_delta,0)),0) chips
      FROM user_economy_log WHERE created_at>=UTC_DATE()-INTERVAL ? DAY
      AND action_type IN ('pack_opening','single_card_purchase','structure_deck_purchase')
      GROUP BY action_type ORDER BY orders DESC`,[days-1]),
    query(`SELECT DATE_FORMAT(created_at,'%Y-%m-%d') day,COUNT(*) orders,
      COALESCE(SUM(GREATEST(-coin_delta,0)),0) gold,
      COALESCE(SUM(GREATEST(-diamond_delta,0)),0) diamonds
      FROM user_economy_log WHERE created_at>=UTC_DATE()-INTERVAL ? DAY
        AND action_type IN ('pack_opening','single_card_purchase','structure_deck_purchase')
      GROUP BY DATE_FORMAT(created_at,'%Y-%m-%d') ORDER BY day ASC`,[days-1]),
    query(`SELECT COUNT(*) orders, SUM(status='approved') approved,
      SUM(credited_at IS NOT NULL) credited,
      SUM(review_required=1) reviewRequired,
      COALESCE(SUM(IF(status='approved' AND credited_at IS NOT NULL,amount_cents,0)),0) creditedCents
      FROM diamond_payment_orders WHERE created_at>=UTC_DATE()-INTERVAL ? DAY`,[days-1])
  ]);
  return {
    generatedAt:new Date().toISOString(), days, timezone:'UTC',
    players:clean(players[0]), activity:clean(active[0]), retention:clean(retention[0]),
    duels:clean(duels[0]), results:clean(results[0]),
    duelTrend:duelTrend.map(x=>({...clean(x),day:String(x.day)})),
    sales:sales.map(clean), salesTrend:salesTrend.map(x=>({...clean(x),day:String(x.day)})),
    payments:clean(payments[0]), errors:snapshot(),
    methodology:{
      activity:'DAU/WAU/MAU são contas autenticadas registradas diariamente desde a instalação da versão 0.16.136; não representam presença simultânea.',
      retention:'D1 e D7: coorte de usuários cadastrados e observados no dia do cadastro, com pelo menos 7 dias completos. Histórico anterior à instrumentação não é reconstituído.',
      sales:'Consumo de moedas virtuais no histórico de compras; não é receita em reais. Receita em reais considera apenas recargas aprovadas e creditadas, antes de taxas ou estornos.',
      errors:'Erros agregados em memória desde o início deste processo Node.js; reiniciar o PM2 zera os contadores.'
    }
  };
}
module.exports={ report, noteAuthenticated, validateDays };
