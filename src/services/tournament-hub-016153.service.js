'use strict';
const { normalizeEntryFee, readEntryFee, refundEntryFees } = require('./tournament-entry-fee.service');
const { normalizeRequiredPatent } = require('../game/tournament-patent');
// Central competitiva: leitura pública autenticada e edição administrativa auditável.
const {pool} = require('../config/database');
const {broadcastTournamentUpdate,applyTournamentMatchResult} = require('./tournament.service');
const {activeSeason,listSeasons} = require('./competitive-seasons-016141.service');
const CATEGORIES = Object.freeze({weekly:'Semanal',monthly:'Mensal',flash:'Modo Blitz',special:'Especial'});
const POINTS = Object.freeze({champion:100,runner_up:60,third_place:30,eliminated:5,active:0,registered:0,no_show:0});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const utc=value=>new Date(value).toISOString().slice(0,19).replace('T',' ');
const goodId=id=>Number.isSafeInteger(Number(id))&&Number(id)>0?Number(id):null;
function validateCategory(category){if(!Object.hasOwn(CATEGORIES,category))throw fail('Categoria de torneio inválida.');return category;}
function validateRules(value){const rulesText=String(value??'').trim();if(rulesText.length>6000)throw fail('Regulamento limitado a 6.000 caracteres.');return rulesText;}
function validatePrizeChanges(prizes){
 if(!Array.isArray(prizes)||prizes.length!==3)throw fail('Informe os prêmios das três colocações.');
 return prizes.map((p,i)=>{
  const placement=Number(p.placement),coins=Number(p.coins),chips=Number(p.chips),diamonds=Number(p.diamonds||0),cardId=goodId(p.cardId);
  if(placement!==i+1||![coins,chips,diamonds].every(Number.isSafeInteger)||coins<0||coins>50000||chips<0||chips>1000||diamonds<0||diamonds>10000||!cardId)throw fail('Prêmios inválidos. Verifique valores, posições e cartas.');
  const cosmeticKey=String(p.cosmeticKey||'').trim();
  if(cosmeticKey&&!/^[a-z0-9_]{1,64}$/.test(cosmeticKey))throw fail('Cosmético inválido.');
  return {placement,coins,chips,diamonds,cardId,cosmeticKey:cosmeticKey||null};
 });
}
const BASE_RULES = 'Inscrição gratuita ou com taxa indicada no evento. Cancelamentos antes do início ou do evento devolvem a taxa; ausência e derrota em torneio realizado não dão reembolso. Deck próprio com 40 a 60 cartas no Main Deck. Formato MD1, eliminatória simples, banlist específica do evento. Check-in obrigatório apenas quando indicado. O pareamento ocorre no início. Não comparecimento pode gerar W.O. após o prazo do sistema. Conduta antidesportiva é passível de penalidade pela administração.';
async function getTournamentHub(userId,db=pool){
 const season=await activeSeason(db);
 const seasons=await listSeasons(db,8);
 const [champions,upcoming,myMatches,myAwards]=await Promise.all([
  db.execute(`SELECT u.id AS userId,u.username,u.avatar_url AS avatarUrl,ce.frame_key AS frameKey,COUNT(*) AS titles,MAX(t.finished_at) AS lastWin,
      (SELECT prize.trophy_image_url FROM tournament_participants cp
        JOIN tournaments ct ON ct.id=cp.tournament_id AND ct.status='completed'
        JOIN tournament_prizes prize ON prize.tournament_id=ct.id AND prize.placement=1
        WHERE cp.user_id=u.id AND cp.status='champion'
        ORDER BY ct.finished_at DESC,ct.id DESC LIMIT 1) AS trophyImage
    FROM tournament_participants tp JOIN tournaments t ON t.id=tp.tournament_id AND t.status='completed'
    JOIN users u ON u.id=tp.user_id
    LEFT JOIN game_cosmetic_equipment ce ON ce.user_id=u.id
    WHERE tp.status='champion'
    GROUP BY u.id,u.username,u.avatar_url,ce.frame_key ORDER BY titles DESC,lastWin DESC,u.id ASC`),
  db.execute(`SELECT t.id,t.title,t.category,t.status,t.max_players,
    DATE_FORMAT(t.starts_at,'%Y-%m-%dT%H:%i:%sZ') AS startsAt,
    (SELECT COUNT(*) FROM tournament_participants p WHERE p.tournament_id=t.id) AS participants
    FROM tournaments t WHERE t.status IN ('scheduled','live') ORDER BY CASE WHEN t.status='live' THEN 0 ELSE 1 END,t.starts_at ASC LIMIT 18`),
  db.execute(`SELECT m.id AS matchId,t.id AS tournamentId,t.title AS tournamentTitle,t.status AS tournamentStatus,
    m.status AS matchStatus,m.duel_id AS duelId,m.round_no AS roundNumber,
    u.username AS opponentName, u.id AS opponentId
    FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id
    LEFT JOIN users u ON u.id=CASE WHEN m.player1_id=? THEN m.player2_id ELSE m.player1_id END
    WHERE t.status='live' AND m.status IN ('ready','starting','active') AND (m.player1_id=? OR m.player2_id=?)
    ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'starting' THEN 1 ELSE 2 END,m.ready_at ASC LIMIT 12`,[userId,userId,userId]),
  db.execute(`SELECT t.id AS tournamentId,t.title,t.category,p.status AS placement,
    DATE_FORMAT(t.finished_at,'%Y-%m-%dT%H:%i:%sZ') AS finishedAt,
    pr.coins,pr.chips,pr.diamonds,
    IF(r.user_id IS NOT NULL,1,0) AS delivered
    FROM tournament_participants p JOIN tournaments t ON t.id=p.tournament_id AND t.status='completed'
    LEFT JOIN tournament_prizes pr ON pr.tournament_id=t.id AND pr.placement=CASE p.status WHEN 'champion' THEN 1 WHEN 'runner_up' THEN 2 WHEN 'third_place' THEN 3 ELSE 0 END
    LEFT JOIN tournament_prize_receipts r ON r.tournament_id=t.id AND r.user_id=p.user_id
    WHERE p.user_id=? ORDER BY t.finished_at DESC,t.id DESC LIMIT 20`,[userId])
 ]);
 let standings=[],mySeasonPoints=0;
 if(season){
  const seasonStart=utc(season.startAt),seasonEnd=utc(season.endAt);
  const baseSql=`SELECT p.user_id AS userId,u.username,u.avatar_url AS avatarUrl,
    SUM(CASE p.status WHEN 'champion' THEN 100 WHEN 'runner_up' THEN 60 WHEN 'third_place' THEN 30 WHEN 'eliminated' THEN 5 ELSE 0 END) AS points,
    SUM(p.status='champion') AS titles,COUNT(*) AS events
    FROM tournament_participants p JOIN tournaments t ON t.id=p.tournament_id AND t.status='completed'
    JOIN users u ON u.id=p.user_id WHERE t.finished_at>=? AND t.finished_at<?
    GROUP BY p.user_id,u.username,u.avatar_url`;
  const [ranking]=await db.execute(`SELECT * FROM (${baseSql}) s ORDER BY points DESC,titles DESC,events DESC,userId ASC LIMIT 30`,[seasonStart,seasonEnd]);
  standings=ranking.map((p,i)=>({rank:i+1,userId:Number(p.userId),username:p.username,avatarUrl:p.avatarUrl||null,points:Number(p.points),titles:Number(p.titles),events:Number(p.events)}));
  const [mine]=await db.execute(`SELECT points FROM (${baseSql}) s WHERE userId=?`,[seasonStart,seasonEnd,userId]);
  mySeasonPoints=Number(mine[0]?.points||0);
 }
 return {categories:CATEGORIES,generalRules:BASE_RULES,season,previousSeasons:seasons.filter(s=>s.status==='finished'),
  seasonRules:'PT: 100 pelo título, 60 pelo vice, 30 pelo 3º lugar e 5 por eliminação. Somente competições encerradas durante a temporada contam. Os PT não alteram o Score Points do ranqueado.',
  mySeasonPoints,standings,
  champions:champions[0].map(r=>({userId:Number(r.userId),username:r.username,avatarUrl:r.avatarUrl||null,frameKey:r.frameKey||null,titles:Number(r.titles),lastWin:r.lastWin,trophyImage:require('./tournament-trophy-url-016155').displayedTrophy(1,r.trophyImage)})),
  calendar:upcoming[0].map(r=>({id:Number(r.id),title:r.title,category:r.category,status:r.status,startsAt:r.startsAt,participants:Number(r.participants),maxPlayers:Number(r.max_players)})),
  myMatches:myMatches[0].map(r=>({matchId:Number(r.matchId),tournamentId:Number(r.tournamentId),title:r.tournamentTitle,matchStatus:r.matchStatus,duelId:r.duelId==null?null:Number(r.duelId),round:Number(r.roundNumber),opponentId:r.opponentId==null?null:Number(r.opponentId),opponentName:r.opponentName||'A definir'})),
  myAwards:myAwards[0].map(r=>({tournamentId:Number(r.tournamentId),title:r.title,category:r.category,placement:r.placement,finishedAt:r.finishedAt,delivered:Boolean(r.delivered),coins:Number(r.coins||0),chips:Number(r.chips||0),diamonds:Number(r.diamonds||0)}))};
}
async function updateTournament(id,body,actorId,db=pool){
 if(!goodId(id))throw fail('ID inválido.');
 const cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[t]]=await cn.execute('SELECT * FROM tournaments WHERE id=? FOR UPDATE',[id]);
  if(!t)throw fail('Torneio não encontrado.',404);
  if(t.status!=='scheduled'||new Date(t.starts_at).getTime()<=Date.now())throw fail('Apenas torneios agendados, antes da hora prevista, podem ser editados.',409);
  const title=String(body.title||'').trim(),description=String(body.description||'').trim(),category=validateCategory(String(body.category||'')),rulesText=validateRules(body.rulesText);
  if (Object.hasOwn(body,'requiredAttribute')) throw fail('O atributo é fixado na publicação do torneio.',409);
  if (t.category === 'special' && category !== 'special') {
   const [rules] = await cn.execute('SELECT rules_json FROM tournament_banlists WHERE tournament_id=?',[id]);
   const snapshot = require('../game/tournament-banlist').parseTournamentBanlist(rules[0]?.rules_json);
   if (snapshot?.requiredAttribute) throw fail('Torneios de atributo devem permanecer na categoria Especial.',409);
  }
  const startsAt=new Date(body.startsAt),maxPlayers=Number(body.maxPlayers),checkinRequired=body.checkinRequired===true;
  if(title.length<4||title.length>100||description.length>500)throw fail('Título ou descrição inválidos.');
  if(!Number.isFinite(startsAt.getTime())||startsAt.getTime()<Date.now()+300000)throw fail('A data deve estar no mínimo 5 minutos no futuro.');
  if(![4,8,16,32,64].includes(maxPlayers))throw fail('Quantidade de vagas inválida.');
  const [[registered]]=await cn.execute('SELECT COUNT(*) AS total FROM tournament_participants WHERE tournament_id=?',[id]);
  const previousPatent = normalizeRequiredPatent(t.required_patent);
  const requiredPatent = Object.hasOwn(body,'requiredPatent') ? normalizeRequiredPatent(body.requiredPatent) : previousPatent;
  if(requiredPatent !== previousPatent && Number(registered.total)>0) throw fail('A patente exigida não pode ser alterada enquanto houver inscrições.',409);
  const previousFee = readEntryFee(t);
  const fee = Object.hasOwn(body,'entryFee') ? normalizeEntryFee(body.entryFee) : previousFee;
  if ((fee.currency !== previousFee.currency || fee.amount !== previousFee.amount) && Number(registered.total)>0) throw fail('A taxa de inscrição não pode ser alterada enquanto houver inscritos.',409);
  if(maxPlayers<Number(registered.total))throw fail('Vagas menores que o total de inscritos.',409);
  const prizes=body.prizes===undefined?null:validatePrizeChanges(body.prizes);
  if(prizes){
   if(new Set(prizes.map(p=>p.cardId)).size!==3)throw fail('Use três cartas de premiação diferentes.');
   const [cards]=await cn.execute('SELECT id FROM cards WHERE is_in_game=1 AND id IN (?,?,?)',prizes.map(p=>p.cardId));
   if(cards.length!==3)throw fail('Todas as cartas de prêmio precisam estar habilitadas.');
   const cosmeticKeys=prizes.map(p=>p.cosmeticKey).filter(Boolean);
   if(cosmeticKeys.length){const [cosmetics]=await cn.query(`SELECT item_key FROM game_cosmetic_catalog WHERE item_key IN (${cosmeticKeys.map(()=>'?').join(',')})`,cosmeticKeys);
    if(new Set(cosmetics.map(c=>c.item_key)).size!==new Set(cosmeticKeys).size)throw fail('Cosmético de prêmio não cadastrado.');}
  }
  await cn.execute('UPDATE tournaments SET title=?,description=?,category=?,rules_text=?,starts_at=?,max_players=?,checkin_required=?,entry_fee_currency=?,entry_fee_amount=?,required_patent=? WHERE id=?',
   [title,description,category,rulesText,utc(startsAt),maxPlayers,checkinRequired?1:0,fee.currency,fee.amount,requiredPatent,id]);
  if(utc(startsAt)!==utc(t.starts_at)||Boolean(t.checkin_required)!==checkinRequired)
    await cn.execute('UPDATE tournament_participants SET checked_in_at=NULL WHERE tournament_id=?',[id]);
  if(prizes){for(const prize of prizes)await cn.execute('UPDATE tournament_prizes SET coins=?,chips=?,diamonds=?,cosmetic_key=?,card_id=? WHERE tournament_id=? AND placement=?',
   [prize.coins,prize.chips,prize.diamonds,prize.cosmeticKey,prize.cardId,id,prize.placement]);}
  await cn.execute('INSERT INTO tournament_admin_actions(tournament_id,actor_id,action_type,details_json) VALUES (?,?,?,?)',
   [id,actorId,'edit',JSON.stringify({category,maxPlayers,requiredPatent,entryFee:fee,startsAt:startsAt.toISOString(),prizesUpdated:Boolean(prizes)})]);
  await cn.commit();broadcastTournamentUpdate(id);return {ok:true,id};
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
async function cancelTournament(id,reason,actorId,db=pool){
 if(!goodId(id))throw fail('ID inválido.');
 reason=String(reason||'').trim();if(reason.length<8||reason.length>250)throw fail('Informe o motivo do cancelamento (8 a 250 caracteres).');
 const cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[t]]=await cn.execute('SELECT id,status FROM tournaments WHERE id=? FOR UPDATE',[id]);
  if(!t)throw fail('Torneio não encontrado.',404);
  if(!['scheduled','live'].includes(t.status))throw fail('Apenas torneios agendados ou ao vivo podem ser cancelados.',409);
  if(t.status==='live'){
   const [[active]]=await cn.execute("SELECT COUNT(*) AS total FROM tournament_matches WHERE tournament_id=? AND status IN ('starting','active')",[id]);
   if(Number(active.total))throw fail('Há duelos em andamento. Aguarde terminarem antes de cancelar.',409);
  }
  const [[paid]]=await cn.execute('SELECT COUNT(*) AS total FROM tournament_prize_receipts WHERE tournament_id=?',[id]);
  if(Number(paid.total))throw fail('Já existem prêmios entregues. Não é possível cancelar.',409);
  await refundEntryFees(cn,id);
  await cn.execute("UPDATE tournaments SET status='cancelled',cancellation_reason=?,finished_at=UTC_TIMESTAMP() WHERE id=?",[reason,id]);
  await cn.execute("UPDATE tournament_matches SET status='cancelled' WHERE tournament_id=? AND status IN ('pending','ready')",[id]);
  await cn.execute('INSERT INTO tournament_admin_actions(tournament_id,actor_id,action_type,reason) VALUES (?,?,?,?)',[id,actorId,'cancel',reason]);
  await cn.commit();broadcastTournamentUpdate(id);return {ok:true,id};
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
async function deleteEmptyTournament(id,actorId,db=pool){
 if(!goodId(id))throw fail('ID inválido.');
 const cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[t]]=await cn.execute('SELECT id,status,title FROM tournaments WHERE id=? FOR UPDATE',[id]);
  if(!t)throw fail('Torneio não encontrado.',404);
  if(!['scheduled','cancelled'].includes(t.status))throw fail('Não é permitido excluir torneios iniciados ou históricos.',409);
  const [[participants]]=await cn.execute('SELECT COUNT(*) AS total FROM tournament_participants WHERE tournament_id=?',[id]);
  const [[matches]]=await cn.execute('SELECT COUNT(*) AS total FROM tournament_matches WHERE tournament_id=?',[id]);
  if(Number(participants.total)||Number(matches.total))throw fail('Torneios com inscrições ou partidas devem ser mantidos no histórico. Use Cancelar.',409);
  await cn.execute('INSERT INTO tournament_admin_actions(tournament_id,actor_id,action_type,details_json) VALUES (?,?,?,?)',
   [id,actorId,'delete',JSON.stringify({title:t.title,status:t.status})]);
  await cn.execute('DELETE FROM tournaments WHERE id=?',[id]);
  await cn.commit();broadcastTournamentUpdate(id);return {ok:true,id};
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
async function removeParticipant(id,userId,reason,actorId,db=pool){
 if(!goodId(id)||!goodId(userId))throw fail('ID inválido.');reason=String(reason||'Remoção administrativa').trim().slice(0,250);
 const cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[t]]=await cn.execute('SELECT status FROM tournaments WHERE id=? FOR UPDATE',[id]);
  if(!t)throw fail('Torneio não encontrado.',404);
  if(t.status!=='scheduled')throw fail('Remoção de inscrição permitida somente antes do início.',409);
  await refundEntryFees(cn,id,userId);
  const [removed]=await cn.execute('DELETE FROM tournament_participants WHERE tournament_id=? AND user_id=?',[id,userId]);
  if(!removed.affectedRows)throw fail('Jogador não inscrito.',404);
  await cn.execute('INSERT INTO tournament_admin_actions(tournament_id,actor_id,action_type,reason,details_json) VALUES (?,?,?,?,?)',
   [id,actorId,'remove_participant',reason,JSON.stringify({userId})]);
  await cn.commit();broadcastTournamentUpdate(id);return {ok:true,id};
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
async function adminMatchResult(id,matchId,winnerId,forfeit,reason,actorId,db=pool){
 if(!goodId(id)||!goodId(matchId)||!goodId(winnerId))throw fail('IDs inválidos.');
 reason=String(reason||'').trim();if(reason.length<8||reason.length>250)throw fail('Justifique o resultado manual (8 a 250 caracteres).');
 const cn=await db.getConnection();
 try{
  await cn.beginTransaction();
  const [[match]]=await cn.execute('SELECT tournament_id FROM tournament_matches WHERE id=? FOR UPDATE',[matchId]);
  if(!match||Number(match.tournament_id)!==Number(id))throw fail('Confronto não pertence ao torneio.',404);
  await applyTournamentMatchResult(cn,{tournamentMatchId:matchId,duelId:null,winnerId,administrative:true,forfeit:Boolean(forfeit)});
  await cn.execute('INSERT INTO tournament_admin_actions(tournament_id,actor_id,action_type,reason,details_json) VALUES (?,?,?,?,?)',
   [id,actorId,forfeit?'forfeit':'manual_result',reason,JSON.stringify({matchId,winnerId})]);
  await cn.commit();broadcastTournamentUpdate(id);return {ok:true,id,matchId};
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
module.exports={CATEGORIES,POINTS,BASE_RULES,validateCategory,validateRules,validatePrizeChanges,getTournamentHub,updateTournament,cancelTournament,deleteEmptyTournament,removeParticipant,adminMatchResult};
