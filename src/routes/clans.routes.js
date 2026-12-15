'use strict';

const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { MAX_CLAN_MEMBERS, hasPermission, contributionFor, canPromote } = require('../game/clan.rules');
const { normalizeClanChatMessage } = require('../game/clan-chat.rules');
const { publishClan } = require('../services/chat-realtime.service');
const { isAllowedAdminWriteOrigin } = require('../middleware/admin-origin');
const { MAX_CLAN_LOGO_BYTES, storeClanLogo } = require('../services/clan-logo-upload.service');
const {CLAN_CREATION_FEES, validCurrency, normalizeDisbandReason, confirmationText, makeDisbandToken, verifyDisbandToken} = require('../game/clan-lifecycle.rules');
const router = express.Router();
router.use(requireAuth);

router.get('/costs', (_req,res) => res.json({creationFees:CLAN_CREATION_FEES}));

function fail(status, message) { const error = new Error(message); error.status = status; return error; }
async function membership(userId, connection = pool) {
  const [rows] = await connection.execute(`SELECT cm.clan_id,cm.role,c.name,c.tag,c.coins_vault,c.diamonds_vault,c.chips_vault,c.rating_points
    FROM clan_members cm JOIN clans c ON c.id=cm.clan_id WHERE cm.user_id=? LIMIT 1`, [userId]);
  return rows[0] || null;
}
async function requirePermission(userId, permission, connection = pool, clanId = null) {
  const member = await membership(userId, connection);
  if (!member) throw fail(403, 'Você não pertence a um clan.');
  if (clanId !== null && Number(member.clan_id) !== Number(clanId)) throw fail(403, 'Você não administra este clan.');
  if (!hasPermission(member.role, permission)) throw fail(403, 'Seu cargo não permite realizar esta ação.');
  return member;
}

router.get('/ranking', async (_req, res, next) => {
  try {
    const [rows] = await pool.execute(`SELECT c.id,c.name,c.tag,c.description,c.emblem,c.logo_url,c.rating_points,c.created_at,
      COUNT(cm.user_id) AS member_count,MAX(CASE WHEN cm.role='leader' THEN u.username END) AS leader_name
      FROM clans c LEFT JOIN clan_members cm ON cm.clan_id=c.id LEFT JOIN users u ON u.id=cm.user_id
      GROUP BY c.id ORDER BY c.rating_points DESC,c.created_at ASC,c.id ASC LIMIT 100`);
    res.json({ clans: rows.map((r,i)=>({ rank:i+1,id:Number(r.id),name:r.name,tag:r.tag,description:r.description,emblem:r.emblem,logoUrl:r.logo_url||null,
      ratingPoints:Number(r.rating_points||0),memberCount:Number(r.member_count||0),leaderName:r.leader_name||'—',capacity:MAX_CLAN_MEMBERS,createdAt:r.created_at })) });
  } catch (e) { next(e); }
});

router.get('/mine', async (req,res,next) => {
  try {
    const member = await membership(req.user.id);
    if (!member) return res.json({ clan:null });
    res.json({ clan: await getClanDetails(Number(member.clan_id), req.user.id) });
  } catch(e) { next(e); }
});

router.get('/search', async (req,res,next) => {
  try {
    const term=String(req.query.q||'').trim().slice(0,60);
    if(term.length<2) return res.json({clans:[]});
    const clanId=/^\d+$/.test(term)?Number(term):0;
    const [rows]=await pool.execute(`SELECT c.id,c.name,c.tag,c.description,c.emblem,c.logo_url,c.rating_points,c.created_at,
      COUNT(cm.user_id) AS member_count,MAX(CASE WHEN cm.role='leader' THEN u.username END) AS leader_name
      FROM clans c LEFT JOIN clan_members cm ON cm.clan_id=c.id LEFT JOIN users u ON u.id=cm.user_id
      WHERE INSTR(LOWER(c.name),LOWER(?))>0 OR INSTR(LOWER(c.tag),LOWER(?))>0 OR c.id=?
      GROUP BY c.id ORDER BY c.rating_points DESC,c.id ASC LIMIT 25`,[term,term,clanId]);
    res.json({clans:rows.map(row=>({id:Number(row.id),name:row.name,tag:row.tag,description:row.description,
      emblem:row.emblem,logoUrl:row.logo_url||null,ratingPoints:Number(row.rating_points||0),memberCount:Number(row.member_count||0),
      capacity:MAX_CLAN_MEMBERS,leaderName:row.leader_name||'—',createdAt:row.created_at}))});
  }catch(e){next(e);}
});

router.get('/:id', async (req,res,next) => {
  try {
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<=0) return res.status(400).json({error:'Clan inválido.'});
    const clan=await getClanDetails(id,req.user.id);
    if(!clan) return res.status(404).json({error:'Clan não encontrado.'});
    res.json({clan});
  } catch(e) { next(e); }
});

async function getClanDetails(clanId, viewerId) {
  const [rows]=await pool.execute(`SELECT c.id,c.name,c.tag,c.description,c.emblem,c.logo_url,c.leader_id,c.coins_vault,c.diamonds_vault,c.chips_vault,c.rating_points,c.created_at,
    COUNT(cm.user_id) AS member_count FROM clans c LEFT JOIN clan_members cm ON cm.clan_id=c.id WHERE c.id=? GROUP BY c.id`,[clanId]);
  if(!rows.length) return null;
  const c=rows[0];
  const [members]=await pool.execute(`SELECT u.id,u.username,u.avatar_url,u.rating,cm.role,cm.earned_points,cm.joined_at
    FROM clan_members cm JOIN users u ON u.id=cm.user_id WHERE cm.clan_id=?
    ORDER BY cm.earned_points DESC, u.username ASC`,[clanId]);
  const own=members.find(m=>Number(m.id)===Number(viewerId));
  const canReview=own&&hasPermission(own.role,'review_applications');
  let requests=[];
  if(canReview) {
    const [r]=await pool.execute(`SELECT jr.id,jr.user_id,jr.message,jr.created_at,u.username,u.avatar_url,u.rating
      FROM clan_join_requests jr JOIN users u ON u.id=jr.user_id WHERE jr.clan_id=? AND jr.status='pending' ORDER BY jr.created_at`,[clanId]);
    requests=r.map(x=>({id:Number(x.id),userId:Number(x.user_id),username:x.username,avatarUrl:x.avatar_url,rating:Number(x.rating?? 0),message:x.message,createdAt:x.created_at}));
  }
  const trophies=await require('../services/clan-trophies.service').listClanTrophies(pool,clanId);
  const [history]=own&&hasPermission(own.role,'view_vault')?await pool.execute(`SELECT v.id,v.currency,v.amount,v.transaction_type,v.note,v.created_at,v.target_user_id,u.username AS target_username
    FROM clan_vault_transactions v LEFT JOIN users u ON u.id=v.target_user_id WHERE v.clan_id=? ORDER BY v.id DESC LIMIT 30`,[clanId]):[[]];
  return {id:Number(c.id),name:c.name,tag:c.tag,description:c.description,emblem:c.emblem,logoUrl:c.logo_url||null,leaderId:Number(c.leader_id),ratingPoints:Number(c.rating_points||0),
    memberCount:Number(c.member_count||0),capacity:MAX_CLAN_MEMBERS,createdAt:c.created_at,viewerRole:own?.role||null,
    vault:own?{coins:Number(c.coins_vault||0),diamonds:Number(c.diamonds_vault||0),tournamentChips:Number(c.chips_vault||0)}:null,
    members:members.map(m=>({id:Number(m.id),username:m.username,avatarUrl:m.avatar_url,rating:Number(m.rating?? 0),earnedPoints:Number(m.earned_points||0),role:m.role,joinedAt:m.joined_at,
      permissions:{manageMembers:own&&hasPermission(own.role,'manage_members'),manageRoles:own&&hasPermission(own.role,'manage_roles'),isSelf:Number(m.id)===Number(viewerId)} })),
    requests,trophies,
    vaultHistory:history.map(h=>({id:Number(h.id),currency:h.currency,amount:Number(h.amount),type:h.transaction_type,note:h.note,targetUserId:h.target_user_id?Number(h.target_user_id):null,targetUsername:h.target_username||null,createdAt:h.created_at}))};
}

// O chat só é legível e gravável por membros atuais do próprio clã.
router.get('/:id/chat', async (req,res,next)=>{
  try {
    const clanId=Number(req.params.id);
    if(!Number.isSafeInteger(clanId)||clanId<=0) throw fail(400,'Clan inválido.');
    const own=await membership(req.user.id);
    if(!own || Number(own.clan_id)!==clanId) throw fail(403,'Somente membros podem ler o chat deste clan.');
    const [rows]=await pool.execute(`SELECT msg.id,msg.user_id,msg.message,msg.created_at,u.username,u.avatar_url,ce.nickname_color
      FROM clan_chat_messages msg JOIN users u ON u.id=msg.user_id LEFT JOIN game_cosmetic_equipment ce ON ce.user_id=msg.user_id
      WHERE msg.clan_id=? ORDER BY msg.id DESC LIMIT 60`,[clanId]);
    res.setHeader('Cache-Control','no-store');
    res.json({messages:rows.reverse().map(m=>({id:Number(m.id),userId:Number(m.user_id),username:m.username,
      avatarUrl:m.avatar_url||null,message:m.message,createdAt:m.created_at,nicknameColor:m.nickname_color||null}))});
  }catch(e){next(e);}
});

router.post('/:id/chat', async (req,res,next)=>{
  try {
    const clanId=Number(req.params.id);
    if(!Number.isSafeInteger(clanId)||clanId<=0) throw fail(400,'Clan inválido.');
    const message=normalizeClanChatMessage(req.body?.message);
    if(!message) throw fail(400,'A mensagem deve ter de 1 a 400 caracteres e não pode conter controles.');
    const own=await membership(req.user.id);
    if(!own || Number(own.clan_id)!==clanId) throw fail(403,'Somente membros podem escrever no chat deste clan.');
    const [recent]=await pool.execute(`SELECT created_at FROM clan_chat_messages WHERE clan_id=? AND user_id=?
      ORDER BY id DESC LIMIT 1`,[clanId,req.user.id]);
    if(recent.length && Date.now()-new Date(recent[0].created_at).getTime()<2000)
      throw fail(429,'Envie uma mensagem por vez, com pelo menos 2 segundos de intervalo.');
    const [insert]=await pool.execute('INSERT INTO clan_chat_messages (clan_id,user_id,message) VALUES (?,?,?)',[clanId,req.user.id,message]);
    const published=await publishClan(req.app.get('io'),pool,{messageId:insert.insertId,clanId});
    res.status(201).json({ok:true,id:Number(insert.insertId),message:published});
  }catch(e){next(e);}
});

// Doação voluntária de Diamantes existentes na carteira pessoal. Nunca é um bônus
// automático nem cria Diamantes; ambas as mudanças ocorrem na mesma transação.
router.post('/:id/vault/donate', async(req,res,next)=>{
  let cn;
  try {
    const clanId=Number(req.params.id),amount=Number(req.body?.amount),currency=req.body?.currency;
    if(!Number.isSafeInteger(clanId)||clanId<=0||!Number.isSafeInteger(amount)||amount<=0||amount>100000000||currency!=='diamonds')
      throw fail(400,'Informe uma quantidade válida de Diamantes.');
    cn=await pool.getConnection(); await cn.beginTransaction();
    const own=await membership(req.user.id,cn);
    if(!own||Number(own.clan_id)!==clanId) throw fail(403,'Apenas membros podem doar ao cofre.');
    const [clans]=await cn.execute('SELECT id FROM clans WHERE id=? FOR UPDATE',[clanId]);
    if(!clans.length) throw fail(404,'Clan não encontrado.');
    const [wallet]=await cn.execute('SELECT diamonds FROM users WHERE id=? FOR UPDATE',[req.user.id]);
    if(!wallet.length||Number(wallet[0].diamonds||0)<amount) throw fail(400,'Diamantes insuficientes na sua carteira.');
    await cn.execute('UPDATE users SET diamonds=diamonds-? WHERE id=?',[amount,req.user.id]);
    await cn.execute('UPDATE clans SET diamonds_vault=diamonds_vault+? WHERE id=?',[amount,clanId]);
    await cn.execute(`INSERT INTO clan_vault_transactions (clan_id,actor_user_id,currency,amount,transaction_type,note)
      VALUES (?,?,'diamonds',?,'member_donation',?)`,[clanId,req.user.id,amount,'Doação voluntária de Diamantes pelo membro']);
    await cn.execute(`INSERT INTO user_economy_log (user_id,action_type,diamond_delta,quantity,details)
      VALUES (?,'clan_vault_donation',?,0,?)`,[req.user.id,-amount,JSON.stringify({clanId,currency,amount})]);
    await cn.commit();res.json({ok:true,message:'Diamantes transferidos ao cofre do clan.'});
  }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});

router.post('/', async (req,res,next)=>{
  const name=String(req.body?.name||'').trim(),tag=String(req.body?.tag||'').trim().toUpperCase(),description=String(req.body?.description||'').trim(),emblem=String(req.body?.emblem||'⚔').trim().slice(0,12);
  if(name.length<3||name.length>32) return res.status(400).json({error:'O nome deve ter entre 3 e 32 caracteres.'});
  if(!/^[A-Z0-9]{2,6}$/.test(tag)) return res.status(400).json({error:'A tag deve ter de 2 a 6 letras ou números.'});
  if(description.length>500) return res.status(400).json({error:'A descrição é muito longa.'});
  let cn;
  try {
    cn=await pool.getConnection(); await cn.beginTransaction();
    const currency=req.body?.currency;
    if(!validCurrency(currency)) throw fail(400,'Escolha pagar a fundação em Ouro ou Diamantes.');
    const amount=CLAN_CREATION_FEES[currency];
    // A mesma transação bloqueia a carteira, cobra o saldo e cria o clã.
    // Evita dupla cobrança ou clã gratuito em caso de falha/concorrência.
    const [wallet]=await cn.execute('SELECT coins,diamonds FROM users WHERE id=? FOR UPDATE',[req.user.id]);
    if(!wallet.length) throw fail(404,'Jogador não encontrado.');
    const [existing]=await cn.execute('SELECT user_id FROM clan_members WHERE user_id=? FOR UPDATE',[req.user.id]);
    if(existing.length) throw fail(409,'Você já faz parte de um clan.');
    if(Number(wallet[0][currency]||0)<amount) throw fail(400,`Saldo insuficiente: são necessários ${amount.toLocaleString('pt-BR')} ${currency==='coins'?'Ouro':'Diamantes'}.`);
    const [payment]=await cn.execute(`UPDATE users SET ${currency}=${currency}-? WHERE id=? AND ${currency}>=?`,[amount,req.user.id,amount]);
    if(payment.affectedRows!==1) throw fail(409,'O saldo da carteira mudou. Atualize a página e tente novamente.');
    const [insert]=await cn.execute('INSERT INTO clans (name,tag,description,emblem,leader_id) VALUES (?,?,?,?,?)',[name,tag,description,emblem,req.user.id]);
    await cn.execute("INSERT INTO clan_members (clan_id,user_id,role) VALUES (?,?,'leader')",[insert.insertId,req.user.id]);
    await cn.execute(`INSERT INTO user_economy_log (user_id,action_type,coin_delta,diamond_delta,quantity,details)
      VALUES (?,'clan_creation_fee',?,?,0,?)`,[req.user.id,currency==='coins'?-amount:0,currency==='diamonds'?-amount:0,
      JSON.stringify({clanId:Number(insert.insertId),currency,amount})]);
    await cn.commit(); res.status(201).json({ok:true,clanId:Number(insert.insertId),currency,amount});
  } catch(e) { if(cn) await cn.rollback().catch(()=>{}); if(e.code==='ER_DUP_ENTRY') e=fail(409,'Já existe um clan com esse nome ou tag.'); next(e); }
  finally { cn?.release(); }
});

// Etapa 1/2: aviso e justificativa; o token fica vinculado a líder, clã,
// tag e motivo, expira em 5 min e não autoriza excluir outro clã.
router.post('/:id/disband/prepare',async(req,res,next)=>{
  try {
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<=0) throw fail(400,'Clã inválido.');
    const reason=normalizeDisbandReason(req.body?.reason);
    if(!reason) throw fail(400,'Informe um motivo de 15 a 500 caracteres para desfazer o clã.');
    const own=await requirePermission(req.user.id,'manage_clan',pool,id);
    if(own.role!=='leader') throw fail(403,'Somente o líder pode desfazer este clã.');
    const [rows]=await pool.execute('SELECT id,name,tag,leader_id FROM clans WHERE id=?',[id]);
    if(!rows.length) throw fail(404,'Clã não encontrado.');
    const clan=rows[0];
    if(Number(clan.leader_id)!==Number(req.user.id)) throw fail(403,'Somente o líder registrado pode desfazer este clã.');
    res.setHeader('Cache-Control','no-store');
    res.json({ok:true,clanName:clan.name,confirmation:confirmationText(clan.tag),
      token:makeDisbandToken({clanId:id,userId:req.user.id,tag:clan.tag,reason}),expiresInSeconds:300});
  }catch(e){next(e);}
});

// Criação sob demanda da tabela de auditoria antes da transação. Não use DDL dentro
// da transação de exclusão (MySQL faria COMMIT implícito).
async function ensureClanDisbandAudit(){
  await pool.execute(`CREATE TABLE IF NOT EXISTS clan_disband_audit (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    clan_id BIGINT UNSIGNED NOT NULL,
    clan_name VARCHAR(32) NOT NULL,
    clan_tag VARCHAR(6) NOT NULL,
    leader_id BIGINT UNSIGNED NULL,
    reason VARCHAR(500) NOT NULL,
    member_count SMALLINT UNSIGNED NOT NULL,
    coins_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
    diamonds_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
    chips_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
    rating_points BIGINT NOT NULL DEFAULT 0,
    dissolved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_clan_disband_audit_leader (leader_id,dissolved_at),
    INDEX idx_clan_disband_audit_original (clan_id,dissolved_at),
    CONSTRAINT fk_clan_disband_audit_leader FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

// Etapa 2/2: a segunda confirmação escrita e o token assinado são obrigatórios.
// DELETE em clans remove as relações dependentes por ON DELETE CASCADE.
router.delete('/:id/disband',async(req,res,next)=>{
  let cn;
  try {
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<=0) throw fail(400,'Clã inválido.');
    const reason=normalizeDisbandReason(req.body?.reason);
    if(!reason) throw fail(400,'Informe um motivo de 15 a 500 caracteres.');
    if(typeof req.body?.confirmation!=='string'||!/^DESFAZER [A-Z0-9]{2,6}$/.test(req.body.confirmation))
      throw fail(400,'Digite a confirmação solicitada exatamente como exibida.');
    // Verifique o token antes de qualquer comando destrutivo.
    const tag=req.body.confirmation.slice('DESFAZER '.length);
    if(!verifyDisbandToken(req.body?.token,{clanId:id,userId:req.user.id,tag,reason}))
      throw fail(403,'Confirmação expirada ou inválida. Recomece a exclusão.');
    await ensureClanDisbandAudit();
    cn=await pool.getConnection();await cn.beginTransaction();
    const [user]=await cn.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[req.user.id]);
    if(!user.length) throw fail(404,'Jogador não encontrado.');
    const [rows]=await cn.execute('SELECT id,name,tag,leader_id,coins_vault,diamonds_vault,chips_vault,rating_points FROM clans WHERE id=? FOR UPDATE',[id]);
    if(!rows.length) throw fail(404,'Clã não encontrado ou já desfeito.');
    const clan=rows[0];
    if(Number(clan.leader_id)!==Number(req.user.id)||clan.tag!==tag)
      throw fail(403,'Somente o líder atual pode desfazer este clã.');
    const [membershipRows]=await cn.execute('SELECT role FROM clan_members WHERE clan_id=? AND user_id=?',[id,req.user.id]);
    if(membershipRows[0]?.role!=='leader') throw fail(403,'Você não é o líder deste clã.');
    const [[counts]]=await cn.execute('SELECT COUNT(*) AS n FROM clan_members WHERE clan_id=? FOR UPDATE',[id]);
    await cn.execute(`INSERT INTO clan_disband_audit
      (clan_id,clan_name,clan_tag,leader_id,reason,member_count,coins_vault,diamonds_vault,chips_vault,rating_points)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,[id,clan.name,clan.tag,req.user.id,reason,Number(counts.n||0),
      clan.coins_vault,clan.diamonds_vault,clan.chips_vault,clan.rating_points]);
    const [deleted]=await cn.execute('DELETE FROM clans WHERE id=?',[id]);
    if(deleted.affectedRows!==1) throw fail(409,'Não foi possível desfazer o clã.');
    await cn.commit();res.setHeader('Cache-Control','no-store');res.json({ok:true,message:'Clã desfeito permanentemente.'});
  }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});

router.patch('/:id',async(req,res,next)=>{
  try {
    const clanId=Number(req.params.id);
    await requirePermission(req.user.id,'manage_clan',pool,clanId);
    const name=String(req.body?.name||'').trim(),tag=String(req.body?.tag||'').trim().toUpperCase();
    const description=String(req.body?.description||'').trim(),emblem=String(req.body?.emblem||'⚔').trim().slice(0,12);
    if(name.length<3||name.length>32) throw fail(400,'O nome deve ter entre 3 e 32 caracteres.');
    if(!/^[A-Z0-9]{2,6}$/.test(tag)) throw fail(400,'A tag deve ter de 2 a 6 letras ou números.');
    if(description.length>500) throw fail(400,'A descrição é muito longa.');
    await pool.execute('UPDATE clans SET name=?,tag=?,description=?,emblem=? WHERE id=?',[name,tag,description,emblem,clanId]);
    res.json({ok:true});
  }catch(e){if(e.code==='ER_DUP_ENTRY') e=fail(409,'Já existe um clan com esse nome ou tag.');next(e);}
});

// Upload da logo próprio clã: apenas líder, origem autorizada, imagem assinada e nome aleatório.
const logoRaw = express.raw({ type: ['image/png','image/jpeg','image/webp'], limit: MAX_CLAN_LOGO_BYTES });
router.post('/:id/logo', logoRaw, async (req,res,next) => {
  try {
    if (!isAllowedAdminWriteOrigin(req)) throw fail(403,'Origem não autorizada.');
    const clanId=Number(req.params.id);
    if(!Number.isSafeInteger(clanId)||clanId<=0) throw fail(400,'Clã inválido.');
    await requirePermission(req.user.id,'manage_clan',pool,clanId);
    const logoUrl=await storeClanLogo(req.body,req.headers['content-type']?.split(';')[0]?.trim());
    await pool.execute('UPDATE clans SET logo_url=? WHERE id=?',[logoUrl,clanId]);
    res.status(201).json({ok:true,logoUrl});
  }catch(error){next(error);}
});

router.post('/:id/apply',async(req,res,next)=>{
  try {
    const id=Number(req.params.id); const message=String(req.body?.message||'').trim().slice(0,250);
    const current=await membership(req.user.id); if(current) throw fail(409,'Você já faz parte de um clan.');
    const [clans]=await pool.execute('SELECT id FROM clans WHERE id=?',[id]); if(!clans.length) throw fail(404,'Clan não encontrado.');
    const [count]=await pool.execute('SELECT COUNT(*) AS n FROM clan_members WHERE clan_id=?',[id]); if(Number(count[0].n)>=MAX_CLAN_MEMBERS) throw fail(409,'Este clan está lotado.');
    await pool.execute(`INSERT INTO clan_join_requests (clan_id,user_id,message,status) VALUES (?,?,?,'pending')
      ON DUPLICATE KEY UPDATE message=VALUES(message),status='pending',updated_at=CURRENT_TIMESTAMP`,[id,req.user.id,message]);
    res.json({ok:true,message:'Solicitação enviada aos responsáveis do clan.'});
  } catch(e) { next(e); }
});

router.post('/:id/requests/:requestId',async(req,res,next)=>{
  let cn;
  try {
    const clanId=Number(req.params.id),requestId=Number(req.params.requestId),decision=req.body?.decision;
    if(!['accept','reject'].includes(decision)) throw fail(400,'Decisão inválida.');
    cn=await pool.getConnection();await cn.beginTransaction();
    await requirePermission(req.user.id,'review_applications',cn,clanId);
    const [requests]=await cn.execute(`SELECT * FROM clan_join_requests WHERE id=? AND clan_id=? AND status='pending' FOR UPDATE`,[requestId,clanId]);
    if(!requests.length) throw fail(404,'Solicitação pendente não encontrada.');
    const target=Number(requests[0].user_id);
    if(decision==='accept') {
      const [lockedClan]=await cn.execute('SELECT id FROM clans WHERE id=? FOR UPDATE',[clanId]);
      if(!lockedClan.length) throw fail(404,'Clan não encontrado.');
      const [count]=await cn.execute('SELECT COUNT(*) AS n FROM clan_members WHERE clan_id=? FOR UPDATE',[clanId]);
      if(Number(count[0].n)>=MAX_CLAN_MEMBERS) throw fail(409,'O clan já atingiu o limite de 10 membros.');
      const [already]=await cn.execute('SELECT clan_id FROM clan_members WHERE user_id=? FOR UPDATE',[target]);
      if(already.length) throw fail(409,'Este jogador já entrou em outro clan.');
      await cn.execute("INSERT INTO clan_members (clan_id,user_id,role) VALUES (?,?,'recruit')",[clanId,target]);
    }
    await cn.execute('UPDATE clan_join_requests SET status=? WHERE id=?',[decision==='accept'?'accepted':'rejected',requestId]);
    await cn.commit();res.json({ok:true});
  } catch(e) {if(cn) await cn.rollback().catch(()=>{});next(e);} finally {cn?.release();}
});

router.post('/:id/members/:userId/role',async(req,res,next)=>{
  try {
    const clanId=Number(req.params.id),targetId=Number(req.params.userId),newRole=String(req.body?.role||'');
    if(!['vice_leader','officer','member','recruit'].includes(newRole)) throw fail(400,'Cargo inválido.');
    const actor=await requirePermission(req.user.id,'manage_roles',pool,clanId);
    const [targets]=await pool.execute('SELECT role FROM clan_members WHERE clan_id=? AND user_id=?',[clanId,targetId]);
    if(!targets.length) throw fail(404,'Membro não encontrado.');
    if(!canPromote(actor.role,targets[0].role,newRole)) throw fail(403,'Seu cargo não pode alterar este membro para esse cargo.');
    if(newRole==='vice_leader') {const [vices]=await pool.execute("SELECT COUNT(*) AS n FROM clan_members WHERE clan_id=? AND role='vice_leader'",[clanId]);if(Number(vices[0].n)>=2 && targets[0].role!=='vice_leader') throw fail(409,'O clan pode ter no máximo dois vice-líderes.');}
    await pool.execute('UPDATE clan_members SET role=? WHERE clan_id=? AND user_id=?',[newRole,clanId,targetId]);
    res.json({ok:true});
  } catch(e){next(e);}
});

router.delete('/:id/members/:userId',async(req,res,next)=>{
  let cn;
  try {
    const clanId=Number(req.params.id),targetId=Number(req.params.userId);
    cn=await pool.getConnection();await cn.beginTransaction();
    const actor=await requirePermission(req.user.id,'manage_members',cn,clanId);
    const [target]=await cn.execute('SELECT role FROM clan_members WHERE clan_id=? AND user_id=? FOR UPDATE',[clanId,targetId]);
    if(!target.length) throw fail(404,'Membro não encontrado.');
    if(target[0].role==='leader') throw fail(400,'O líder não pode ser removido do clan.');
    if(actor.role==='vice_leader'&&target[0].role==='vice_leader') throw fail(403,'Vice-líder não pode remover outro vice-líder.');
    if(targetId===Number(req.user.id)) throw fail(400,'Use a opção sair do clan para remover sua própria participação.');
    await cn.execute('DELETE FROM clan_members WHERE clan_id=? AND user_id=?',[clanId,targetId]);
    await cn.commit();res.json({ok:true});
  }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});

router.post('/:id/leave',async(req,res,next)=>{
  let cn;
  try {
    const clanId=Number(req.params.id);cn=await pool.getConnection();await cn.beginTransaction();
    const [rows]=await cn.execute('SELECT role FROM clan_members WHERE clan_id=? AND user_id=? FOR UPDATE',[clanId,req.user.id]);
    if(!rows.length) throw fail(404,'Você não é membro deste clan.');
    if(rows[0].role==='leader') throw fail(400,'O líder precisa transferir a liderança antes de sair.');
    await cn.execute('DELETE FROM clan_members WHERE clan_id=? AND user_id=?',[clanId,req.user.id]);
    await cn.execute("UPDATE clan_join_requests SET status='cancelled' WHERE clan_id=? AND user_id=? AND status='pending'",[clanId,req.user.id]);
    await cn.commit();res.json({ok:true});
  }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});

router.post('/:id/vault/distribute',async(req,res,next)=>{
  let cn;
  try {
    const clanId=Number(req.params.id),targetId=Number(req.body?.userId),amount=Math.floor(Number(req.body?.amount)),currency=req.body?.currency;
    if(!Number.isSafeInteger(targetId)||targetId<=0||!Number.isSafeInteger(amount)||amount<=0||!['coins','diamonds','tournament_chips'].includes(currency)) throw fail(400,'Informe moeda, membro e quantidade válidos.');
    const permission=currency==='coins'?'distribute_coins':currency==='diamonds'?'distribute_diamonds':'distribute_chips';
    cn=await pool.getConnection();await cn.beginTransaction();
    await requirePermission(req.user.id,permission,cn,clanId);
    const [clans]=await cn.execute('SELECT coins_vault,diamonds_vault,chips_vault FROM clans WHERE id=? FOR UPDATE',[clanId]);
    if(!clans.length) throw fail(404,'Clan não encontrado.');
    const [target]=await cn.execute('SELECT user_id FROM clan_members WHERE clan_id=? AND user_id=?',[clanId,targetId]);
    if(!target.length) throw fail(400,'A recompensa só pode ser distribuída a um membro deste clan.');
    const field=currency==='coins'?'coins_vault':currency==='diamonds'?'diamonds_vault':'chips_vault';
    const userField=currency==='coins'?'coins':currency==='diamonds'?'diamonds':'tournament_chips';
    const balance=Number(clans[0][field]||0);
    if(balance<amount) throw fail(400,'Saldo insuficiente no cofre do clan.');
    await cn.execute(`UPDATE clans SET ${field}=${field}-? WHERE id=?`,[amount,clanId]);
    await cn.execute(`UPDATE users SET ${userField}=${userField}+? WHERE id=?`,[amount,targetId]);
    await cn.execute(`INSERT INTO clan_vault_transactions (clan_id,actor_user_id,target_user_id,currency,amount,transaction_type,note) VALUES (?,?,?,?,?,'distribution',?)`,
      [clanId,req.user.id,targetId,currency,amount,`Distribuição por ${req.user.username}`]);
    await cn.execute(`INSERT INTO user_economy_log (user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details)
      VALUES (?,'clan_vault_distribution',?,?,?,0,?)`, [targetId,currency==='coins'?amount:0,currency==='diamonds'?amount:0,currency==='tournament_chips'?amount:0,
      JSON.stringify({clanId,actorUserId:Number(req.user.id),currency,amount})]);
    await cn.commit();res.json({ok:true,message:'Recurso distribuído com sucesso.'});
  }catch(e){if(cn)await cn.rollback().catch(()=>{});next(e);}finally{cn?.release();}
});

module.exports=router;
