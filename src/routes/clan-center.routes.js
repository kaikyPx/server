'use strict';
// MetaDuel 0.16.147 - hub dos clãs; preserva todas as rotas legadas de /api/clans.
const express = require('express');
const {pool} = require('../config/database');
const {requireAuth} = require('../middleware/auth');
const {hasPermission,MAX_CLAN_MEMBERS} = require('../game/clan.rules');
const {clanId,clanText,levelForXP,weekStartUtc,WAR_DURATION_HOURS,WAR_INVITE_HOURS} = require('../game/clan-command.rules');
const clanMissions = require('../services/clan-missions-016152.service');
const {isAllowedAdminWriteOrigin} = require('../middleware/admin-origin');
const {MAX_CLAN_LOGO_BYTES,storeClanLogo} = require('../services/clan-logo-upload.service');
const {safeAvatar,connectedUserIds} = require('../services/chat-presence.service');
const {buildClanActivityFeed} = require('../game/clan-activity-feed');
const router = express.Router();
router.use(requireAuth);
const err=(status,message)=>Object.assign(new Error(message),{status});
const denyCache=res=>res.setHeader('Cache-Control','private, no-store');
const mysqlDate=d=>d.toISOString().slice(0,19).replace('T',' ');
async function member(db,userId,clanIdToCheck=0){
 const [rows]=await db.execute('SELECT clan_id,role FROM clan_members WHERE user_id=? LIMIT 1',[userId]);
 const row=rows[0];
 if(!row || (clanIdToCheck && Number(row.clan_id)!==clanIdToCheck))throw err(403,'Esta área é restrita aos membros do clã.');
 return {clanId:Number(row.clan_id),role:row.role};
}
async function manager(db,userId,clanIdToCheck,perm='manage_clan'){
 const m=await member(db,userId,clanIdToCheck);
 if(!hasPermission(m.role,perm))throw err(403,'Seu cargo não permite realizar esta ação.');
 return m;
}
async function closeExpiredWars(db){
 await db.execute(`UPDATE clan_wars SET status='completed',winner_clan_id=CASE
  WHEN challenger_score>defender_score THEN challenger_clan_id
  WHEN defender_score>challenger_score THEN defender_clan_id ELSE NULL END
  WHERE status='active' AND ends_at<=NOW()`);
 await db.execute(`UPDATE clan_wars SET status='cancelled'
   WHERE status='pending' AND created_at<DATE_SUB(NOW(), INTERVAL ${WAR_INVITE_HOURS} HOUR)`);
}
async function fetchCenter(userId,db,io){
 const m=await member(db,userId);
 const clanId=m.clanId;
 await closeExpiredWars(db);
 // execute() devolve [linhas, campos]: o clã é a primeira linha, não o array de linhas.
 const [[[clan]], [announcements], [activity], [joins], [deposits], [wars], [claims], [counts],missionSpecs]=await Promise.all([
  db.execute('SELECT experience,banner_url FROM clans WHERE id=?',[clanId]),
  db.execute(`SELECT a.id,a.message,a.pinned,a.created_at,a.author_id,u.username,u.avatar_url
    FROM clan_announcements a JOIN users u ON u.id=a.author_id
    WHERE a.clan_id=? ORDER BY a.pinned DESC,a.id DESC LIMIT 15`,[clanId]),
  db.execute(`SELECT a.id,a.event_type,a.description,a.created_at,a.actor_user_id,u.username
    FROM clan_activities a LEFT JOIN users u ON u.id=a.actor_user_id
    WHERE a.clan_id=? AND a.event_type NOT IN ('ranked_win','ranked_loss')
    ORDER BY a.id DESC LIMIT 35`,[clanId]),
  // Histórico real de entrada: usa joined_at inclusive para membros que entraram antes de 0.16.147.
  db.execute(`SELECT cm.user_id,cm.joined_at,u.username
    FROM clan_members cm JOIN users u ON u.id=cm.user_id
    WHERE cm.clan_id=? ORDER BY cm.joined_at DESC,cm.user_id DESC LIMIT 40`,[clanId]),
  // A origem financeira é o livro-caixa já existente: não gera novos créditos nem duplica eventos.
  db.execute(`SELECT v.id,v.actor_user_id,v.target_user_id,v.currency,v.amount,
      v.transaction_type,v.created_at,u.username,t.username AS target_username
    FROM clan_vault_transactions v
    LEFT JOIN users u ON u.id=v.actor_user_id
    LEFT JOIN users t ON t.id=v.target_user_id
    WHERE v.clan_id=? AND v.transaction_type IN ('member_donation','tournament_contribution','distribution')
    ORDER BY v.id DESC LIMIT 40`,[clanId]),
  db.execute(`SELECT w.id,w.challenger_clan_id,w.defender_clan_id,w.status,w.challenger_score,w.defender_score,
    w.winner_clan_id,w.created_at,w.starts_at,w.ends_at,c1.name AS challenger_name,c1.tag AS challenger_tag,
    c2.name AS defender_name,c2.tag AS defender_tag
    FROM clan_wars w JOIN clans c1 ON c1.id=w.challenger_clan_id JOIN clans c2 ON c2.id=w.defender_clan_id
    WHERE w.challenger_clan_id=? OR w.defender_clan_id=? ORDER BY w.id DESC LIMIT 15`,[clanId,clanId]),
  db.execute('SELECT mission_key,coins_awarded,created_at FROM clan_mission_claims WHERE clan_id=? AND week_start=?',[clanId,mysqlDate(weekStartUtc())]),
  db.execute(`SELECT event_type,COUNT(*) AS total FROM clan_activities
    WHERE clan_id=? AND created_at>=? AND event_type IN ('ranked_win','ranked_loss') GROUP BY event_type`,[clanId,mysqlDate(weekStartUtc())]),
  clanMissions.list(db)
 ]);
 if(!clan)throw err(404,'Clã não encontrado.');
 const countByType=Object.fromEntries(counts.map(r=>[r.event_type,Number(r.total||0)]));
 const wins=countByType.ranked_win||0,losses=countByType.ranked_loss||0;
 const claimed=new Set(claims.map(c=>c.mission_key));
 const online=new Set(connectedUserIds(io));
 return {clanId,capacity:MAX_CLAN_MEMBERS,experience:levelForXP(clan.experience),bannerUrl:/^\/uploads\/clan-logos\/[a-f0-9]{32}\.(png|jpg|webp)$/.test(clan.banner_url||'')?clan.banner_url:null,
   canAnnounce:hasPermission(m.role,'review_applications')||hasPermission(m.role,'manage_clan'),canManage:hasPermission(m.role,'manage_clan'),
   canWar:['leader','vice_leader'].includes(m.role),
   onlineMemberIds:[...online],
   announcements:announcements.map(a=>({id:Number(a.id),message:a.message,pinned:!!a.pinned,createdAt:a.created_at,authorId:Number(a.author_id),username:a.username,avatarUrl:safeAvatar(a.avatar_url)})),
   activities:buildClanActivityFeed({activities:activity,joins,deposits,limit:40}),
   wars:wars.map(w=>({id:Number(w.id),challengerId:Number(w.challenger_clan_id),defenderId:Number(w.defender_clan_id),challengerName:w.challenger_name,defenderName:w.defender_name,
      challengerTag:w.challenger_tag,defenderTag:w.defender_tag,challengerScore:Number(w.challenger_score),defenderScore:Number(w.defender_score),winnerId:w.winner_clan_id?Number(w.winner_clan_id):null,
      status:w.status,createdAt:w.created_at,startsAt:w.starts_at,endsAt:w.ends_at})),
   missions:missionSpecs.map(spec=>{const progress=clanMissions.progress(spec.metric,{wins,losses});return{key:spec.key,title:spec.title,description:spec.description,
      progress,target:spec.target,rewardCoins:spec.rewardCoins,claimed:claimed.has(spec.key),claimable:progress>=spec.target&&!claimed.has(spec.key)};}),
   weekly:{rankedMatches:wins+losses,rankedWins:wins,periodStart:weekStartUtc().toISOString()}};
}
router.get('/mine',async(req,res,next)=>{try{
 const [m]=await pool.execute('SELECT clan_id FROM clan_members WHERE user_id=? LIMIT 1',[req.user.id]);
 denyCache(res);res.json({center:m.length?await fetchCenter(req.user.id,pool,req.app.get('io')):null});
}catch(e){next(e);}});
router.get('/:id',async(req,res,next)=>{try{
 const id=clanId(req.params.id);if(!id)throw err(400,'Clã inválido.');
 await member(pool,req.user.id,id);denyCache(res);res.json({center:await fetchCenter(req.user.id,pool,req.app.get('io'))});
}catch(e){next(e);}});

router.post('/:id/announcements',async(req,res,next)=>{let cn;
 try{
  const id=clanId(req.params.id);if(!id)throw err(400,'Clã inválido.');
  const message=clanText(req.body?.message,400);if(!message)throw err(400,'Escreva um aviso de até 400 caracteres.');
  const pinned=req.body?.pinned===true?1:0;
  cn=await pool.getConnection();await cn.beginTransaction();
  const m=await member(cn,req.user.id,id);
  if(!hasPermission(m.role,'review_applications')&&!hasPermission(m.role,'manage_clan'))throw err(403,'Somente a liderança pode publicar avisos.');
  const [result]=await cn.execute('INSERT INTO clan_announcements (clan_id,author_id,message,pinned) VALUES (?,?,?,?)',[id,req.user.id,message,pinned]);
  await cn.execute('INSERT INTO clan_activities (clan_id,actor_user_id,event_type,description) VALUES (?, ?, ?, ?)',[id,req.user.id,'announcement','Novo aviso publicado no mural do clã']);
  await cn.commit();res.status(201).json({ok:true,id:Number(result.insertId)});
 }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});
router.delete('/:id/announcements/:announcementId',async(req,res,next)=>{try{
 const id=clanId(req.params.id),announcementId=clanId(req.params.announcementId);if(!id||!announcementId)throw err(400,'Aviso inválido.');
 const m=await member(pool,req.user.id,id);
 if(!hasPermission(m.role,'review_applications')&&!hasPermission(m.role,'manage_clan'))throw err(403,'Seu cargo não permite remover avisos.');
 const [result]=await pool.execute('DELETE FROM clan_announcements WHERE id=? AND clan_id=?',[announcementId,id]);
 if(!result.affectedRows)throw err(404,'Aviso não encontrado.');res.json({ok:true});
}catch(e){next(e);}});

const bannerRaw=express.raw({type:['image/png','image/jpeg','image/webp'],limit:MAX_CLAN_LOGO_BYTES});
router.post('/:id/banner',bannerRaw,async(req,res,next)=>{try{
 const id=clanId(req.params.id);if(!id)throw err(400,'Clã inválido.');
 if(!isAllowedAdminWriteOrigin(req))throw err(403,'Origem não autorizada.');
 await manager(pool,req.user.id,id);
 const url=await storeClanLogo(req.body,req.headers['content-type']?.split(';')[0]?.trim());
 await pool.execute('UPDATE clans SET banner_url=? WHERE id=?',[url,id]);
 res.status(201).json({ok:true,bannerUrl:url});
}catch(e){next(e);}});

router.post('/:id/missions/:key/claim',async(req,res,next)=>{let cn;
 try{
  const id=clanId(req.params.id);
  if(!id||!clanMissions.keyOk(req.params.key))throw err(400,'Missão inválida.');
  cn=await pool.getConnection();await cn.beginTransaction();
  await member(cn,req.user.id,id);
  const [[locked]]=await cn.execute('SELECT id FROM clans WHERE id=? FOR UPDATE',[id]);
  if(!locked)throw err(404,'Clã não encontrado.');
  // A regra é lida e bloqueada na transação para impedir inconsistências durante uma edição administrativa.
  const spec=await clanMissions.get(cn,req.params.key,{lock:true});
  if(!spec||!spec.active)throw err(404,'Esta missão não está disponível.');
  const start=mysqlDate(weekStartUtc());
  const [counts]=await cn.execute(`SELECT event_type,COUNT(*) AS total FROM clan_activities
      WHERE clan_id=? AND created_at>=? AND event_type IN ('ranked_win','ranked_loss') GROUP BY event_type`,[id,start]);
  const by=Object.fromEntries(counts.map(c=>[c.event_type,Number(c.total||0)]));
  const current=clanMissions.progress(spec.metric,{wins:by.ranked_win||0,losses:by.ranked_loss||0});
  if(current<spec.target)throw err(409,'O clã ainda não atingiu a meta da missão.');
  const [claim]=await cn.execute('INSERT IGNORE INTO clan_mission_claims (clan_id,week_start,mission_key,claimed_by,coins_awarded) VALUES (?,?,?,?,?)',[id,start,spec.key,req.user.id,spec.rewardCoins]);
  if(!claim.affectedRows)throw err(409,'Esta recompensa já foi resgatada pelo clã nesta semana.');
  await cn.execute('UPDATE clans SET coins_vault=coins_vault+? WHERE id=?',[spec.rewardCoins,id]);
  await cn.execute(`INSERT INTO clan_vault_transactions (clan_id,actor_user_id,currency,amount,transaction_type,note)
    VALUES (?,?,'coins',?,'admin_adjustment',?)`,[id,req.user.id,spec.rewardCoins,`Missão coletiva: ${spec.title}`]);
  await cn.execute('INSERT INTO clan_activities (clan_id,actor_user_id,event_type,description) VALUES (?,?,?,?)',[id,req.user.id,'mission_claim',`Recompensa de missão coletiva: +${spec.rewardCoins} Ouro no cofre`]);
  await cn.commit();res.json({ok:true,coinsAwarded:spec.rewardCoins});
 }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});

router.post('/:id/wars',async(req,res,next)=>{let cn;
 try{
  const id=clanId(req.params.id),rival=clanId(req.body?.rivalClanId);
  if(!id||!rival||id===rival)throw err(400,'Selecione outro clã válido para desafiar.');
  cn=await pool.getConnection();await cn.beginTransaction();
  await manager(cn,req.user.id,id,'manage_members');
  const [clans]=await cn.execute('SELECT id FROM clans WHERE id IN (?,?) ORDER BY id FOR UPDATE',[Math.min(id,rival),Math.max(id,rival)]);
  if(clans.length!==2)throw err(404,'O clã adversário não foi encontrado.');
  await closeExpiredWars(cn);
  const [busy]=await cn.execute(`SELECT id FROM clan_wars WHERE status IN ('pending','active') AND
    (challenger_clan_id IN (?,?) OR defender_clan_id IN (?,?)) LIMIT 1 FOR UPDATE`,[id,rival,id,rival]);
  if(busy.length)throw err(409,'Um dos clãs já está envolvido em uma guerra ou convite pendente.');
  const [insert]=await cn.execute('INSERT INTO clan_wars (challenger_clan_id,defender_clan_id,initiated_by) VALUES (?,?,?)',[id,rival,req.user.id]);
  await cn.execute('INSERT INTO clan_activities (clan_id,actor_user_id,event_type,description) VALUES (?,?,?,?)',[id,req.user.id,'war_requested',`Desafio de Guerra de Clãs enviado ao clã #${rival}`]);
  await cn.commit();res.status(201).json({ok:true,id:Number(insert.insertId),message:'Desafio enviado à liderança adversária.'});
 }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});
router.post('/:id/wars/:warId/respond',async(req,res,next)=>{let cn;
 try{
  const id=clanId(req.params.id),warId=clanId(req.params.warId),decision=req.body?.decision;
  if(!id||!warId||!['accept','decline','cancel'].includes(decision))throw err(400,'Resposta inválida.');
  cn=await pool.getConnection();await cn.beginTransaction();
  const actor=await member(cn,req.user.id,id);
  if(!['leader','vice_leader'].includes(actor.role))throw err(403,'Somente líder ou vice-líder pode responder a guerras.');
  const [rows]=await cn.execute('SELECT * FROM clan_wars WHERE id=? FOR UPDATE',[warId]);
  const war=rows[0];if(!war||war.status!=='pending')throw err(404,'Convite de guerra pendente não encontrado.');
  if(decision==='cancel' && Number(war.challenger_clan_id)!==id)throw err(403,'Apenas o clã desafiante pode cancelar.');
  if(decision!=='cancel' && Number(war.defender_clan_id)!==id)throw err(403,'Apenas o clã desafiado pode responder.');
  if(new Date(war.created_at).getTime()+WAR_INVITE_HOURS*3600000<=Date.now())throw err(409,'O convite de guerra expirou.');
  if(decision==='accept')await cn.execute(`UPDATE clan_wars SET status='active',starts_at=NOW(),ends_at=DATE_ADD(NOW(),INTERVAL ${WAR_DURATION_HOURS} HOUR) WHERE id=?`,[warId]);
  else await cn.execute('UPDATE clan_wars SET status=? WHERE id=?',[decision==='decline'?'declined':'cancelled',warId]);
  await cn.execute('INSERT INTO clan_activities (clan_id,actor_user_id,event_type,description) VALUES (?,?,?,?)',[id,req.user.id,'war_updated',decision==='accept'?'Guerra de Clãs iniciada (72 horas)':decision==='decline'?'Desafio de clã recusado':'Desafio de clã cancelado']);
  await cn.commit();res.json({ok:true,status:decision==='accept'?'active':decision==='decline'?'declined':'cancelled'});
 }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});
module.exports=router;
