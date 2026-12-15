'use strict';
// O valor real não desce abaixo de zero; a perda efetiva pode ser menor que a nominal.
function applyScoreDelta(points, delta) { return Math.max(0, Math.max(0, Number(points)) + Number(delta)); }
// SQL: manter o saldo líquido anterior à adoção do piso (mínimo zero), depois
// aplicar cada mudança na ordem de confirmação. O mínimo acumulado recupera
// precisamente as perdas descartadas quando o jogador estava no piso.
// `results`: player_id, won, old_points, new_points, finished_at, source_kind, event_id.
// Usamos o ID como desempate estável para resultados no mesmo segundo.
const FLOOR_CTES = `, floor_events AS (
  SELECT r.*, CASE WHEN r.finished_at >= c.activated_at THEN 1 ELSE 0 END AS after_floor
  FROM results r CROSS JOIN competitive_score_floor_control c WHERE c.id=1
 ), floor_running AS (
  SELECT e.*, SUM(CASE WHEN after_floor=0 THEN old_points ELSE 0 END) OVER (PARTITION BY player_id) AS old_net,
   SUM(CASE WHEN after_floor=1 THEN new_points ELSE 0 END) OVER (PARTITION BY player_id ORDER BY finished_at,source_kind,event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_new
  FROM floor_events e
 ), floor_totals AS (
  SELECT player_id, GREATEST(0,MAX(old_net)) AS base_points,
   SUM(CASE WHEN after_floor=1 THEN new_points ELSE 0 END) AS new_net,
   MIN(running_new) AS low_point, COUNT(*) AS games,SUM(won) AS wins,COUNT(*)-SUM(won) AS losses,
   MAX(finished_at) AS reached_at,MAX(event_id) AS last_duel
  FROM floor_running GROUP BY player_id
 ), floor_scores AS (
  SELECT t.*, base_points+new_net-LEAST(0,base_points+low_point) AS points FROM floor_totals t
 )`;
module.exports={applyScoreDelta,FLOOR_CTES};
