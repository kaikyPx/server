'use strict';
const {FLOOR_CTES}=require('./competitive-score-floor');
const CLASSES=Object.freeze([
 {key:'beginner',name:'Duelista Iniciante',min:0},
 {key:'gladiator',name:'Gladiador de Batalhas',min:20},
 {key:'hunter',name:'Caçador de Raridades',min:50},
 {key:'elite',name:'Duelista de Elite',min:90},
 {key:'shadow',name:'Duelista das Sombras',min:140},
 {key:'relic',name:'Mestre das Relíquias',min:200},
 {key:'pharaoh',name:'Faraó Lendário',min:260},
 {key:'king',name:'Rei dos Jogos',min:300}
]);
function classFor(points,placement){if(placement===1&&points>=300)return CLASSES[7];return CLASSES.slice(0,-1).reverse().find(c=>points>=c.min)||CLASSES[0];}
function qualifies(rule,p){return rule.class_key?p.class_key===rule.class_key:p.placement>=rule.placement_from&&p.placement<=rule.placement_to;}
// Preserve existing scores. Only confirmed matches at or after activation use new rules.
const WIN_POINTS_SQL="CASE WHEN d.finished_at >= c.activated_at THEN CASE WHEN d.tournament_match_id IS NULL THEN 2 ELSE 3 END ELSE 1 END";
const LOSS_POINTS_SQL="CASE WHEN d.tournament_match_id IS NULL THEN -1 ELSE 0 END";
const BOT_POINTS_SQL="CASE WHEN b.won=1 THEN 1 ELSE -3 END";
const PVP_ELIGIBLE_SQL=`d.status='finished' AND d.result_applied=1 AND d.player1_id<>d.player2_id AND d.winner_id IN (d.player1_id,d.player2_id) AND ((d.ranked=1 AND d.tournament_match_id IS NULL) OR (d.finished_at>=c.activated_at AND d.tournament_match_id IS NOT NULL AND EXISTS (SELECT 1 FROM tournament_matches tm WHERE tm.id=d.tournament_match_id AND tm.duel_id=d.id AND tm.status='completed' AND tm.winner_id=d.winner_id)))`;
const BOT_ELIGIBLE_SQL="b.status='finished' AND b.won IN (0,1) AND b.finished_at>=c.activated_at";
const LIVE_SQL=`WITH bounds AS (SELECT ? AS starts_at, ? AS ends_at),
 eligible AS (SELECT d.id,d.player1_id,d.player2_id,d.winner_id,d.finished_at,(${WIN_POINTS_SQL}) AS win_points,(${LOSS_POINTS_SQL}) AS loss_points FROM duels d CROSS JOIN pantheon_score_control c CROSS JOIN bounds z WHERE c.id=1 AND ${PVP_ELIGIBLE_SQL} AND d.finished_at>=z.starts_at AND d.finished_at<z.ends_at),
 results AS (SELECT player1_id AS player_id,CASE WHEN winner_id=player1_id THEN 1 ELSE 0 END AS won,CASE WHEN winner_id=player1_id THEN 1 ELSE -1 END AS old_points,CASE WHEN winner_id=player1_id THEN win_points ELSE loss_points END AS new_points,finished_at,0 AS source_kind,id AS event_id FROM eligible UNION ALL SELECT player2_id,CASE WHEN winner_id=player2_id THEN 1 ELSE 0 END,CASE WHEN winner_id=player2_id THEN 1 ELSE -1 END,CASE WHEN winner_id=player2_id THEN win_points ELSE loss_points END,finished_at,0,id FROM eligible UNION ALL SELECT b.user_id,b.won,0,(${BOT_POINTS_SQL}),b.finished_at,1,b.history_id FROM ranked_bot_matches b CROSS JOIN pantheon_score_control c CROSS JOIN bounds z WHERE c.id=1 AND ${BOT_ELIGIBLE_SQL} AND b.finished_at>=z.starts_at AND b.finished_at<z.ends_at)${FLOOR_CTES},
 totals AS (SELECT player_id AS user_id,points,wins,losses,reached_at,last_duel FROM floor_scores),
 ordered AS (SELECT user_id,points,wins,losses,ROW_NUMBER() OVER(ORDER BY points DESC,wins DESC,reached_at ASC,last_duel ASC,user_id ASC) AS placement FROM totals)
 SELECT o.*,CASE WHEN placement=1 AND points>=300 THEN 'king' WHEN points>=260 THEN 'pharaoh' WHEN points>=200 THEN 'relic' WHEN points>=140 THEN 'shadow' WHEN points>=90 THEN 'elite' WHEN points>=50 THEN 'hunter' WHEN points>=20 THEN 'gladiator' ELSE 'beginner' END AS class_key FROM ordered o`;
module.exports={CLASSES,classFor,qualifies,LIVE_SQL,WIN_POINTS_SQL,LOSS_POINTS_SQL,BOT_POINTS_SQL,PVP_ELIGIBLE_SQL,BOT_ELIGIBLE_SQL};
