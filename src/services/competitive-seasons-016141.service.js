'use strict';
const {pool}=require('../config/database');
const {FLOOR_CTES}=require('../game/competitive-score-floor');
const {DURATION_DAYS,PRIZE_BRACKETS,THEMES,bracketForPosition,validateSeasonInput,httpError}=require('../game/season-rules-016141');

function sqlDate(value){const date=value instanceof Date?value:new Date(value);if(Number.isNaN(date.getTime()))throw Error('Data inválida.');return date.toISOString().slice(0,19).replace('T',' ');}
function outputSeason(row){
 if(!row)return null;
 const start=row.start_iso?new Date(row.start_iso):(row.starts_at instanceof Date?row.starts_at:new Date(String(row.starts_at).replace(' ','T')+'Z'));
 const end=row.end_iso?new Date(row.end_iso):(row.ends_at instanceof Date?row.ends_at:new Date(String(row.ends_at).replace(' ','T')+'Z'));
 return {id:Number(row.id),name:row.title,title:row.title,description:row.description||'',theme:row.theme,
  themeColor:THEMES[row.theme]?.color||THEMES.arcane.color,status:row.status,days:DURATION_DAYS,initialPoints:Number(row.initial_points??1000),
  startAt:start.toISOString(),endAt:end.toISOString(),finishedAt:row.finished_at?new Date(row.finished_at).toISOString():null};
}
async function listSeasons(db=pool,limit=12){const [rows]=await db.execute(`SELECT *, DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%sZ') AS start_iso,
 DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%sZ') AS end_iso FROM competitive_seasons ORDER BY id DESC LIMIT ?`, [Math.max(1,Math.min(30,limit))]);return rows.map(outputSeason);}
async function activeSeason(db=pool){const [[state]]=await db.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1');if(!state?.active_season_id)return null;const [[season]]=await db.execute(`SELECT *, DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%sZ') AS start_iso,
 DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%sZ') AS end_iso FROM competitive_seasons WHERE id=? AND status='active' LIMIT 1`,[state.active_season_id]);return season?outputSeason(season):null;}
async function checkRankedAvailability(db=pool){const season=await activeSeason(db);if(!season||Date.now()>=Date.parse(season.endAt))throw httpError('A temporada ranqueada está encerrada. Aguarde a próxima temporada; duelos casuais continuam disponíveis.',409);return season;}
async function lockActiveSeasonForDuel(connection){
 const [[state]]=await connection.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
 if(!state?.active_season_id)throw httpError('Não há temporada ranqueada ativa. Aguarde uma nova temporada.',409);
 const [[season]]=await connection.execute("SELECT id FROM competitive_seasons WHERE id=? AND status='active' AND ends_at>UTC_TIMESTAMP() LIMIT 1",[state.active_season_id]);
 if(!season)throw httpError('Esta temporada acabou. Novos duelos ranqueados aguardam a próxima.',409);
 return Number(season.id);
}
async function startSeason(payload,actorId,db=pool){
 const validated=validateSeasonInput(payload),cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[state]]=await cn.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
  if(!state)throw Error('Execute a migração 072 antes de iniciar temporadas.');
  if(state.active_season_id)throw httpError('Finalize a temporada atual antes de iniciar outra.',409);
  const [created]=await cn.execute(`INSERT INTO competitive_seasons
   (title,description,theme,status,starts_at,ends_at,created_by,initial_points)
   VALUES (?,?,?,'active',UTC_TIMESTAMP(),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),?,0)`,
   [validated.title,validated.description,validated.theme,actorId]);
  const id=Number(created.insertId);
  for(const bracket of validated.prizes){
   await cn.execute(`INSERT INTO competitive_season_prizes
    (season_id,bracket_code,position_from,position_to,gold,diamonds,trophy_title,trophy_image_url)
    VALUES (?,?,?,?,?,?,?,?)`,[id,bracket.code,bracket.from,bracket.to,bracket.gold,bracket.diamonds,bracket.trophyTitle,bracket.trophyImageUrl]);
  }
  // Novas temporadas iniciam em zero para todos, sem alterar resultados históricos.
  await cn.execute('UPDATE users SET rating=0 WHERE rating<>0');
  await cn.execute('UPDATE competitive_season_control SET active_season_id=? WHERE id=1',[id]);
  await cn.commit();return {ok:true,id};
 }catch(error){await cn.rollback();throw error;}finally{cn.release();}
}
async function getPrizes(db,seasonId){const [rows]=await db.execute('SELECT bracket_code AS code, position_from AS `from`, position_to AS `to`, gold, diamonds, trophy_title AS trophyTitle, trophy_image_url AS trophyImageUrl FROM competitive_season_prizes WHERE season_id=? ORDER BY position_from',[seasonId]);return rows.map(p=>({...p,gold:Number(p.gold),diamonds:Number(p.diamonds)}));}

// O rating persistido já contém o piso zero por resultado. Somente duelistas com ao menos 1 duelo ranqueado
// iniciado dentro dos 30 dias e cujo resultado foi confirmado no banco. A janela usa started_at
// para não descartar uma partida iniciada antes do fim e concluída enquanto se aguardava seu término.
async function liveStandings(db,season,{limit=null,cutoff=null,playerId=null}={}){
 const start=sqlDate(season.start_iso||season.startAt||season.starts_at),end=cutoff?sqlDate(cutoff):sqlDate(season.end_iso||season.endAt||season.ends_at);
 const sql=`SELECT u.id,u.username,u.avatar_url AS avatarUrl,u.rating,ce.nickname_color AS nicknameColor,
   COUNT(*) AS games,SUM(r.won) AS wins,COUNT(*)-SUM(r.won) AS losses,GREATEST(0,u.rating) AS seasonPoints
   FROM (
    SELECT d.player1_id AS player_id,IF(d.winner_id=d.player1_id,1,0) AS won,COALESCE(d.rating_change_p1,0) AS points
      FROM duels d WHERE d.ranked=TRUE AND d.status='finished' AND d.result_applied=TRUE
      AND d.winner_id IN(d.player1_id,d.player2_id) AND d.started_at>=? AND d.started_at<?
    UNION ALL
    SELECT d.player2_id AS player_id,IF(d.winner_id=d.player2_id,1,0) AS won,COALESCE(d.rating_change_p2,0) AS points
      FROM duels d WHERE d.ranked=TRUE AND d.status='finished' AND d.result_applied=TRUE
      AND d.winner_id IN(d.player1_id,d.player2_id) AND d.started_at>=? AND d.started_at<?
    UNION ALL
    SELECT b.user_id AS player_id,b.won,b.rating_change AS points FROM ranked_bot_matches b
      WHERE b.season_id=? AND b.status='finished' AND b.started_at>=? AND b.started_at<?
   ) r JOIN users u ON u.id=r.player_id
   LEFT JOIN game_cosmetic_equipment ce ON ce.user_id=u.id
   GROUP BY u.id,u.username,u.avatar_url,u.rating,ce.nickname_color
   ORDER BY seasonPoints DESC,wins DESC,games DESC,u.id ASC ${limit?'LIMIT ?':''}`;
 const params=[start,end,start,end,Number(season.id),start,end];
 // Rank the entire season before filtering the requested player, so positions outside the top 100 are exact.
 const [rows]=playerId!==null
  ? await db.execute(`SELECT * FROM (SELECT standings.*,ROW_NUMBER() OVER (ORDER BY seasonPoints DESC,wins DESC,games DESC,id ASC) AS placement FROM (${sql.replace(/ORDER BY seasonPoints DESC,wins DESC,games DESC,u.id ASC.*$/s,'')}) standings) ranked WHERE id=?`,[...params,playerId])
  : await db.execute(sql,limit?[...params,limit]:params);
 return rows.map((row,i)=>({rank:playerId!==null?Number(row.placement):i+1,id:Number(row.id),username:row.username,avatarUrl:row.avatarUrl||null,nicknameColor:row.nicknameColor||null,
  rating:Math.max(0,Number(row.rating)),seasonPoints:Math.max(0,Number(row.seasonPoints??0)),games:Number(row.games),wins:Number(row.wins),losses:Number(row.losses),
  winRate:row.games?Math.round(1000*Number(row.wins)/Number(row.games))/10:0}));
}
async function seasonLeaderboard(seasonId,{limit=100,db=pool}={}){
 const [[row]]=await db.execute(`SELECT *, DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%sZ') AS start_iso,
 DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%sZ') AS end_iso FROM competitive_seasons WHERE id=? LIMIT 1`,[seasonId]);
 if(!row)throw httpError('Temporada não encontrada.',404);
 const season=outputSeason(row);let players;
 if(row.status==='finished'){
  const [rows]=await db.execute(`SELECT s.placement AS placement,u.id,u.username,u.avatar_url AS avatarUrl,ce.nickname_color AS nicknameColor,s.rating_before AS rating,s.season_points AS seasonPoints,
   s.games,s.wins,s.losses FROM competitive_season_standings s
   JOIN users u ON u.id=s.user_id LEFT JOIN game_cosmetic_equipment ce ON ce.user_id=u.id
   WHERE s.season_id=? ORDER BY s.placement LIMIT ?`,[seasonId,limit]);
  players=rows.map(r=>({rank:Number(r.rank??r.placement),id:Number(r.id),username:r.username,avatarUrl:r.avatarUrl||null,nicknameColor:r.nicknameColor||null,
   rating:Math.max(0,Number(r.rating)),seasonPoints:Math.max(0,Number(r.seasonPoints)),games:Number(r.games),wins:Number(r.wins),losses:Number(r.losses),
   winRate:r.games?Math.round(1000*Number(r.wins)/Number(r.games))/10:0}));
 }else{players=await liveStandings(db,row,{limit});}
 const [totalRows]=await db.execute(row.status==='finished'
  ?'SELECT COUNT(*) AS total FROM competitive_season_standings WHERE season_id=?'
  :'SELECT COUNT(DISTINCT player_id) AS total FROM (SELECT player1_id AS player_id FROM duels WHERE ranked=1 AND status=\'finished\' AND result_applied=1 AND started_at>=? AND started_at<? UNION ALL SELECT player2_id AS player_id FROM duels WHERE ranked=1 AND status=\'finished\' AND result_applied=1 AND started_at>=? AND started_at<? UNION ALL SELECT user_id AS player_id FROM ranked_bot_matches WHERE season_id=? AND status=\'finished\') duelists',
  row.status==='finished'?[seasonId]:[sqlDate(row.start_iso||row.starts_at),sqlDate(row.end_iso||row.ends_at),sqlDate(row.start_iso||row.starts_at),sqlDate(row.end_iso||row.ends_at),seasonId]);
 return {season,players,limit,total:Number(totalRows[0]?.total||0)};
}
// Lifetime points independent of resets; preserve pre-floor net and apply nominal changes with a separate zero floor.
// A single statement ranks the whole population before limiting the visible rows.
async function generalLeaderboard({limit=100,playerId=null,db=pool}={}){
 const [rows]=await db.execute(`WITH results AS (
   SELECT d.player1_id AS player_id,CASE WHEN d.winner_id=d.player1_id THEN 1 ELSE 0 END AS won,
    COALESCE(d.rating_change_p1,0) AS old_points,CASE WHEN d.winner_id=d.player1_id THEN 30 ELSE -20 END AS new_points,
    d.finished_at,0 AS source_kind,d.id AS event_id
   FROM duels d WHERE d.ranked=TRUE AND d.status='finished' AND d.result_applied=TRUE AND d.winner_id IN(d.player1_id,d.player2_id)
   UNION ALL
   SELECT d.player2_id AS player_id,CASE WHEN d.winner_id=d.player2_id THEN 1 ELSE 0 END AS won,
    COALESCE(d.rating_change_p2,0) AS old_points,CASE WHEN d.winner_id=d.player2_id THEN 30 ELSE -20 END AS new_points,
    d.finished_at,0 AS source_kind,d.id AS event_id
   FROM duels d WHERE d.ranked=TRUE AND d.status='finished' AND d.result_applied=TRUE AND d.winner_id IN(d.player1_id,d.player2_id)
   UNION ALL
   SELECT b.user_id AS player_id,b.won,b.rating_change AS old_points,CASE WHEN b.won=1 THEN 10 ELSE -20 END AS new_points,
    b.finished_at,1 AS source_kind,b.history_id AS event_id FROM ranked_bot_matches b
   WHERE b.status='finished' AND b.won IN(0,1) AND b.rating_change IS NOT NULL
 )${FLOOR_CTES}, totals AS (
   SELECT player_id,points AS generalPoints,games,wins,losses FROM floor_scores
 ), ranked AS (
   SELECT u.id,u.username,u.avatar_url AS avatarUrl,u.rating,ce.nickname_color AS nicknameColor,t.generalPoints,t.games,t.wins,t.losses,
   ROW_NUMBER() OVER (ORDER BY t.generalPoints DESC,t.wins DESC,t.games DESC,u.id ASC) AS placement,
   COUNT(*) OVER () AS totalPlayers
   FROM totals t JOIN users u ON u.id=t.player_id LEFT JOIN game_cosmetic_equipment ce ON ce.user_id=u.id
 ) SELECT * FROM ranked WHERE placement<=? OR id=? ORDER BY placement`,[limit,playerId]);
 const mapped=rows.map(r=>({rank:Number(r.placement),id:Number(r.id),username:r.username,avatarUrl:r.avatarUrl||null,nicknameColor:r.nicknameColor||null,
   rating:Math.max(0,Number(r.rating)),generalPoints:Math.max(0,Number(r.generalPoints)),games:Number(r.games),wins:Number(r.wins),losses:Number(r.losses),
   winRate:r.games?Math.round(1000*Number(r.wins)/Number(r.games))/10:0}));
 return {players:mapped.filter(r=>r.rank<=limit),standing:mapped.find(r=>r.id===playerId)||null,total:Number(rows[0]?.totalPlayers||0)};
}
async function playerSeasonStanding(userId,seasonId,db=pool){
 const [[row]]=await db.execute(`SELECT *, DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%sZ') AS start_iso,
 DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%sZ') AS end_iso FROM competitive_seasons WHERE id=? LIMIT 1`,[seasonId]);
 if(!row)throw httpError('Temporada não encontrada.',404);
 let standing=null;
 if(row.status==='finished'){
  const [[r]]=await db.execute(`SELECT placement,season_points AS seasonPoints,games,wins,losses FROM competitive_season_standings WHERE season_id=? AND user_id=? LIMIT 1`,[seasonId,userId]);
  if(r)standing={rank:Number(r.placement),seasonPoints:Math.max(0,Number(r.seasonPoints)),games:Number(r.games),wins:Number(r.wins),losses:Number(r.losses),winRate:Number(r.games)?Math.round(1000*Number(r.wins)/Number(r.games))/10:0};
 }else{
  const [r]=await liveStandings(db,row,{playerId:userId});
  if(r)standing={rank:r.rank,seasonPoints:r.seasonPoints,games:r.games,wins:r.wins,losses:r.losses,winRate:r.winRate};
 }
 return {seasonId:Number(row.id),standing};
}
async function finishSeason(id,{actorId=null,automatic=false,db=pool}={}){
 const cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[control]]=await cn.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
  const [[season]]=await cn.execute(`SELECT *, DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%sZ') AS start_iso,
 DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%sZ') AS end_iso FROM competitive_seasons WHERE id=? FOR UPDATE`,[id]);
  if(!season)throw httpError('Temporada não encontrada.',404);
  if(season.status==='finished') {await cn.commit();return {ok:true,alreadyFinished:true,seasonId:Number(id)};}
  if(Number(control?.active_season_id)!==Number(id)||season.status!=='active')throw httpError('A temporada não está ativa.',409);
  const [[clock]]=await cn.execute("SELECT UTC_TIMESTAMP() AS currentTime, DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%dT%H:%i:%sZ') AS currentIso");
  const now=clock.currentIso?Date.parse(clock.currentIso):new Date(clock.currentTime).getTime();
  const plannedEnd=season.end_iso?Date.parse(season.end_iso):new Date(season.ends_at).getTime();
  if(automatic&&now<plannedEnd){
   await cn.commit();return {ok:false,notDue:true};
  }
  const cutoff=new Date(Math.min(now,plannedEnd));
  const [[live]]=await cn.execute(`SELECT COUNT(*) AS amount FROM duels WHERE ranked=1 AND status='active'
    AND started_at>=? AND started_at<?`,[sqlDate(season.start_iso||season.starts_at),sqlDate(cutoff)]);
  const [[liveBots]]=await cn.execute("SELECT COUNT(*) AS amount FROM ranked_bot_matches WHERE season_id=? AND status='active'",[id]);
  if(Number(live.amount)>0||Number(liveBots.amount)>0)throw httpError('Há duelos ranqueados ativos nesta temporada. Aguarde sua conclusão antes de distribuir os prêmios.',409);
  const standings=await liveStandings(cn,season,{cutoff});
  const prizes=await getPrizes(cn,id);
  if(prizes.length!==PRIZE_BRACKETS.length)throw Error('A premiação da temporada não está configurada integralmente.');
  // Todos os registros, créditos, reset e status são confirmados no MESMO COMMIT.
  // Em caso de exceção não há prêmio, troféu nem rebaixamento parcial.
  for(let off=0;off<standings.length;off+=250){
   const batch=standings.slice(off,off+250);
   const vals=batch.map(()=>'(?,?,?,?,?,?,?,?)').join(',');
   const params=batch.flatMap(p=>[id,p.id,p.rank,p.rating,p.seasonPoints,p.games,p.wins,p.losses]);
   await cn.execute(`INSERT INTO competitive_season_standings (season_id,user_id,placement,rating_before,season_points,games,wins,losses) VALUES ${vals}`,params);
  }
  const winners=standings.filter(p=>p.rank<=200);
  for(let off=0;off<winners.length;off+=100){
   const batch=winners.slice(off,off+100),params=[];
   for(const winner of batch){const bracket=bracketForPosition(winner.rank),prize=prizes.find(p=>p.code===bracket.code);
    if(!prize)throw Error('Faixa de prêmio ausente para posição '+winner.rank);
    params.push(id,winner.id,winner.rank,prize.code,prize.gold,prize.diamonds,prize.trophyTitle,prize.trophyImageUrl);
   }
   await cn.execute(`INSERT INTO competitive_season_awards
    (season_id,user_id,placement,bracket_code,gold,diamonds,trophy_title,trophy_image_url)
    VALUES ${batch.map(()=>'('+'?,'.repeat(7)+'?)').join(',')}`,params);
  }
  // Recibo único (season_id,user_id); log e saldo caminham juntos.
  await cn.execute(`UPDATE users u JOIN competitive_season_awards a ON a.user_id=u.id AND a.season_id=?
    SET u.coins=u.coins+a.gold,u.diamonds=u.diamonds+a.diamonds`,[id]);
  await cn.execute(`INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details)
   SELECT a.user_id,'season_prize',a.gold,a.diamonds,0,0,JSON_OBJECT('seasonId',a.season_id,'rank',a.placement,
    'diamonds',a.diamonds,'trophy',a.trophy_title) FROM competitive_season_awards a WHERE a.season_id=?`,[id]);
  const resetExpr='0';
  await cn.execute(`INSERT INTO competitive_season_rating_resets(season_id,user_id,before_rating,after_rating)
    SELECT ?,id,rating,${resetExpr} FROM users`,[id]);
  await cn.execute(`UPDATE users u JOIN competitive_season_rating_resets r ON r.season_id=? AND r.user_id=u.id
    SET u.rating=r.after_rating`,[id]);
  await cn.execute(`UPDATE competitive_seasons SET status='finished',ends_at=?,finished_at=UTC_TIMESTAMP(),finished_by=? WHERE id=?`,
   [sqlDate(cutoff),actorId,id]);
  await cn.execute('UPDATE competitive_season_control SET active_season_id=NULL WHERE id=1');
  await cn.commit();
  return {ok:true,seasonId:Number(id),classified:standings.length,awarded:winners.length,resetApplied:true};
 }catch(error){await cn.rollback();throw error;}finally{cn.release();}
}
async function autoFinishExpired(db=pool){
 const season=await activeSeason(db);if(!season||Date.now()<Date.parse(season.endAt))return {noAction:true};
 try{return await finishSeason(season.id,{automatic:true,db});}
 catch(e){if(e.status===409)return {deferred:true,reason:e.message};throw e;}
}
async function updatePrizes(seasonId,raw,db=pool){
 // Alterações permitidas apenas antes do encerramento, com estado serializado no MySQL.
 const cfg=validateSeasonInput({title:'Ajuste de premiações',theme:raw?.theme||'arcane',prizes:raw?.prizes});
 const cn=await db.getConnection();
 try {
  await cn.beginTransaction();
  const [[state]]=await cn.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
  if(Number(state?.active_season_id)!==Number(seasonId))throw httpError('Temporada não está ativa.',409);
  const [[season]]=await cn.execute("SELECT id FROM competitive_seasons WHERE id=? AND status='active' FOR UPDATE",[seasonId]);
  if(!season)throw httpError('Temporada já encerrada.',409);
  for(const prize of cfg.prizes){
   const [result]=await cn.execute(`UPDATE competitive_season_prizes SET gold=?,diamonds=?,trophy_title=?,trophy_image_url=?
     WHERE season_id=? AND bracket_code=?`,[prize.gold,prize.diamonds,prize.trophyTitle,prize.trophyImageUrl,seasonId,prize.code]);
   if(result.affectedRows!==1)throw Error('Faixa de premiação ausente: '+prize.code);
  }
  await cn.commit();return {ok:true};
 }catch(error){await cn.rollback();throw error;}finally{cn.release();}
}

async function playerAwards(userId,db=pool){const [rows]=await db.execute(`SELECT a.season_id AS seasonId,s.title AS seasonTitle,s.theme,a.placement,a.bracket_code AS bracket,
 a.gold,a.diamonds,a.trophy_title AS trophyTitle,a.trophy_image_url AS trophyImageUrl,a.awarded_at AS awardedAt
 FROM competitive_season_awards a JOIN competitive_seasons s ON s.id=a.season_id WHERE a.user_id=? ORDER BY a.season_id DESC LIMIT 30`,[userId]);
 return rows.map(row=>({...row,seasonId:Number(row.seasonId),placement:Number(row.placement),gold:Number(row.gold),diamonds:Number(row.diamonds)}));
}
module.exports={listSeasons,activeSeason,checkRankedAvailability,lockActiveSeasonForDuel,startSeason,getPrizes,
 liveStandings,seasonLeaderboard,generalLeaderboard,playerSeasonStanding,finishSeason,updatePrizes,autoFinishExpired,playerAwards,outputSeason,sqlDate};
