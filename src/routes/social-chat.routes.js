'use strict';
const express = require('express');
const {pool} = require('../config/database');
const {requireAuth} = require('../middleware/auth');
const {normalizeClanChatMessage} = require('../game/clan-chat.rules');
const {hasPermission,MAX_CLAN_MEMBERS} = require('../game/clan.rules');
const {isRarityAdmin} = require('../services/card-rarity-admin.service');
const {isAllowedAdminWriteOrigin} = require('../middleware/admin-origin');
const router=express.Router();
router.use(requireAuth);
const normalize = message => normalizeClanChatMessage(message);
const id = value => {const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:0;};
const error=(status,message)=>Object.assign(new Error(message),{status});
const noStore=res=>res.setHeader('Cache-Control','no-store');
const safeAvatar=require('../services/chat-presence.service').safeAvatar;
const realtime=require('../services/chat-realtime.service');
const publicMessage=m=>({id:Number(m.id),userId:Number(m.user_id),username:m.username,avatarUrl:safeAvatar(m.avatar_url),message:m.message,createdAt:m.created_at,nicknameColor:m.nickname_color||null});

router.get('/online',async(req,res,next)=>{try{
 const snapshot=await require('../services/chat-presence.service').listOnlinePlayers(req.app.get('io'),pool);
 noStore(res);res.json(snapshot);
}catch(e){next(e)}});
router.get('/channels',async(req,res,next)=>{
 try {
  const [rows]=await pool.execute('SELECT cm.clan_id,c.name,c.tag,cm.role FROM clan_members cm JOIN clans c ON c.id=cm.clan_id WHERE cm.user_id=? LIMIT 1',[req.user.id]);
  noStore(res);
  res.json({channels:[{id:'global',label:'Geral'},...(rows.length?[{id:'clan',label:'Clã',clanId:Number(rows[0].clan_id)}]:[]),{id:'announcements',label:'Anúncios'},{id:'private',label:'Privado'}],canAnnounce:isRarityAdmin(req.user.id),myClan:rows.length?{id:Number(rows[0].clan_id),name:rows[0].name,tag:rows[0].tag,role:rows[0].role,canInvite:hasPermission(rows[0].role,'invite_members')||hasPermission(rows[0].role,'manage_members')}:null});
 } catch(e){next(e)}
});
router.get('/global',async(req,res,next)=>{
 try {
  const [rows]=await pool.execute(`SELECT m.id,m.user_id,m.message,m.created_at,u.username,u.avatar_url,
    eq.nickname_color FROM game_global_chat_messages m
    JOIN users u ON u.id=m.user_id LEFT JOIN game_cosmetic_equipment eq ON eq.user_id=m.user_id
    ORDER BY m.id DESC LIMIT 70`);
  noStore(res);res.json({messages:rows.reverse().map(publicMessage)});
 }catch(e){next(e)}
});
router.post('/global',async(req,res,next)=>{
 try {
  const message=normalize(req.body?.message);
  if(!message)return res.status(400).json({error:'Mensagem inválida (1 a 400 caracteres).'});
  const [rows]=await pool.execute('SELECT created_at FROM game_global_chat_messages WHERE user_id=? ORDER BY id DESC LIMIT 1',[req.user.id]);
  if(rows.length && Date.now()-new Date(rows[0].created_at).getTime()<3000)
    return res.status(429).json({error:'Aguarde 3 segundos antes de enviar outra mensagem.'});
  const [insert]=await pool.execute('INSERT INTO game_global_chat_messages (user_id,message) VALUES (?,?)',[req.user.id,message]);
  const published=await realtime.publishGlobal(req.app.get('io'),pool,insert.insertId);
  res.status(201).json({ok:true,id:Number(insert.insertId),message:published});
 }catch(e){next(e)}
});

// Privado: acesso estritamente restrito aos participantes.
router.get('/private/:userId',async(req,res,next)=>{try{
 const other=id(req.params.userId);if(!other||other===req.user.id)throw error(400,'Escolha outro duelista.');
 const [players]=await pool.execute('SELECT id,username,avatar_url FROM users WHERE id=?',[other]);
 if(!players.length)throw error(404,'Duelista não encontrado.');
 const [rows]=await pool.execute(`SELECT m.id,m.sender_id AS user_id,m.message,m.created_at,u.username,u.avatar_url,eq.nickname_color
 FROM game_private_chat_messages m JOIN users u ON u.id=m.sender_id
 LEFT JOIN game_cosmetic_equipment eq ON eq.user_id=m.sender_id
 WHERE (m.sender_id=? AND m.recipient_id=?) OR (m.sender_id=? AND m.recipient_id=?)
 ORDER BY m.id DESC LIMIT 70`,[req.user.id,other,other,req.user.id]);
 noStore(res);res.json({participant:{id:other,username:players[0].username,avatarUrl:safeAvatar(players[0].avatar_url)},messages:rows.reverse().map(publicMessage)});
}catch(e){next(e)}});
router.post('/private/:userId',async(req,res,next)=>{try{
 const other=id(req.params.userId);if(!other||other===req.user.id)throw error(400,'Destinatário inválido.');
 const message=normalize(req.body?.message);if(!message)throw error(400,'Mensagem inválida (1 a 400 caracteres).');
 const [user]=await pool.execute('SELECT id FROM users WHERE id=?',[other]);if(!user.length)throw error(404,'Destinatário não encontrado.');
 const [recent]=await pool.execute('SELECT created_at FROM game_private_chat_messages WHERE sender_id=? ORDER BY id DESC LIMIT 1',[req.user.id]);
 if(recent.length && Date.now()-new Date(recent[0].created_at).getTime()<3000)throw error(429,'Aguarde 3 segundos antes de enviar outra mensagem.');
 const [insert]=await pool.execute('INSERT INTO game_private_chat_messages (sender_id,recipient_id,message) VALUES (?,?,?)',[req.user.id,other,message]);
 // Entrega somente às rooms pessoais dos dois participantes.
 const published=await realtime.publishPrivate(req.app.get('io'),pool,{messageId:insert.insertId,senderId:req.user.id,recipientId:other});
 res.status(201).json({ok:true,id:Number(insert.insertId),message:published});
}catch(e){next(e)}});
router.get('/private',async(req,res,next)=>{try{
 const [rows]=await pool.execute(`SELECT u.id,u.username,u.avatar_url,MAX(m.id) AS last_message_id,
 MAX(m.created_at) AS last_message_at FROM game_private_chat_messages m
 JOIN users u ON u.id=IF(m.sender_id=?,m.recipient_id,m.sender_id)
 WHERE m.sender_id=? OR m.recipient_id=? GROUP BY u.id,u.username,u.avatar_url
 ORDER BY last_message_id DESC LIMIT 40`,[req.user.id,req.user.id,req.user.id]);
 noStore(res);res.json({conversations:rows.map(r=>({id:Number(r.id),username:r.username,avatarUrl:safeAvatar(r.avatar_url),lastMessageAt:r.last_message_at}))});
}catch(e){next(e)}});

router.get('/announcements',async(req,res,next)=>{try{
 const [rows]=await pool.execute(`SELECT a.id,a.author_id AS user_id,a.title,a.message,a.created_at,u.username,u.avatar_url
 FROM game_chat_announcements a JOIN users u ON u.id=a.author_id ORDER BY a.id DESC LIMIT 40`);
 noStore(res);res.json({messages:rows.reverse().map(m=>({...publicMessage(m),title:m.title}))});
}catch(e){next(e)}});
router.post('/announcements',async(req,res,next)=>{try{
 if(!isRarityAdmin(req.user.id)||!isAllowedAdminWriteOrigin(req))throw error(403,'Somente administradores autorizados podem publicar anúncios.');
 const title=String(req.body?.title||'').trim();const message=normalize(req.body?.message);
 if(!title||title.length>120||/[\u0000-\u001f\u007f]/.test(title)||!message)throw error(400,'Informe título (até 120 caracteres) e mensagem (até 400 caracteres).');
 const [result]=await pool.execute('INSERT INTO game_chat_announcements (author_id,title,message) VALUES (?,?,?)',[req.user.id,title,message]);
 const published=await realtime.publishAnnouncement(req.app.get('io'),pool,result.insertId);
 res.status(201).json({ok:true,id:Number(result.insertId),message:published});
}catch(e){next(e)}});

router.get('/invites',async(req,res,next)=>{try{
 const [rows]=await pool.execute(`SELECT i.id,i.clan_id,c.name AS clan_name,c.tag AS clan_tag,u.username AS sender_name,i.updated_at
 FROM game_clan_invites i JOIN clans c ON c.id=i.clan_id JOIN users u ON u.id=i.sender_id
 WHERE i.recipient_id=? AND i.status='pending' ORDER BY i.updated_at DESC LIMIT 30`,[req.user.id]);
 noStore(res);res.json({invites:rows.map(r=>({id:Number(r.id),clanId:Number(r.clan_id),clanName:r.clan_name,clanTag:r.clan_tag,senderName:r.sender_name,createdAt:r.updated_at}))});
}catch(e){next(e)}});
router.post('/invites',async(req,res,next)=>{try{
 const target=id(req.body?.userId);if(!target||target===req.user.id)throw error(400,'Selecione outro jogador.');
 const [own]=await pool.execute('SELECT cm.clan_id,cm.role FROM clan_members cm WHERE cm.user_id=? LIMIT 1',[req.user.id]);
 if(!own.length||!(hasPermission(own[0].role,'manage_members')||hasPermission(own[0].role,'invite_members')))throw error(403,'Seu cargo não permite convidar jogadores.');
 const [targetRows]=await pool.execute('SELECT id FROM users WHERE id=?',[target]);if(!targetRows.length)throw error(404,'Jogador não encontrado.');
 const [joined]=await pool.execute('SELECT clan_id FROM clan_members WHERE user_id=?',[target]);if(joined.length)throw error(409,'Este jogador já está em um clã.');
 const [count]=await pool.execute('SELECT COUNT(*) AS total FROM clan_members WHERE clan_id=?',[own[0].clan_id]);
 if(Number(count[0].total)>=MAX_CLAN_MEMBERS)throw error(409,'O clã está lotado.');
 await pool.execute(`INSERT INTO game_clan_invites (clan_id,sender_id,recipient_id,status)
 VALUES (?,?,?,'pending') ON DUPLICATE KEY UPDATE sender_id=VALUES(sender_id),status='pending',updated_at=CURRENT_TIMESTAMP`,[own[0].clan_id,req.user.id,target]);
 await realtime.notifyClanInvite(req.app.get('io'),target);
 res.status(201).json({ok:true});
}catch(e){next(e)}});
router.post('/invites/:inviteId/respond',async(req,res,next)=>{
 let connection;try{
 const inviteId=id(req.params.inviteId),decision=String(req.body?.decision||'');
 if(!inviteId||!['accept','decline'].includes(decision))throw error(400,'Resposta inválida.');
 connection=await pool.getConnection();await connection.beginTransaction();
 const [rows]=await connection.execute(`SELECT clan_id,recipient_id,status FROM game_clan_invites WHERE id=? FOR UPDATE`,[inviteId]);
 if(!rows.length||Number(rows[0].recipient_id)!==req.user.id||rows[0].status!=='pending')throw error(404,'Convite não encontrado ou já respondido.');
 if(decision==='accept'){
  const [joined]=await connection.execute('SELECT clan_id FROM clan_members WHERE user_id=? FOR UPDATE',[req.user.id]);
  if(joined.length)throw error(409,'Você já pertence a um clã.');
  const [clans]=await connection.execute('SELECT id FROM clans WHERE id=? FOR UPDATE',[rows[0].clan_id]);
  if(!clans.length)throw error(404,'O clã não existe mais.');
  const [count]=await connection.execute('SELECT COUNT(*) AS total FROM clan_members WHERE clan_id=? FOR UPDATE',[rows[0].clan_id]);
  if(Number(count[0].total)>=MAX_CLAN_MEMBERS)throw error(409,'O clã atingiu o limite de membros.');
  await connection.execute("INSERT INTO clan_members (clan_id,user_id,role) VALUES (?,?,'recruit')",[rows[0].clan_id,req.user.id]);
  await connection.execute("UPDATE game_clan_invites SET status='declined' WHERE recipient_id=? AND status='pending' AND id<>?",[req.user.id,inviteId]);
  await connection.execute("UPDATE clan_join_requests SET status='cancelled' WHERE user_id=? AND status='pending'",[req.user.id]);
 }
 await connection.execute('UPDATE game_clan_invites SET status=? WHERE id=?',[decision==='accept'?'accepted':'declined',inviteId]);
 await connection.commit();res.json({ok:true});
 }catch(e){if(connection)await connection.rollback().catch(()=>{});next(e);}finally{connection?.release();}
});
module.exports=router;
