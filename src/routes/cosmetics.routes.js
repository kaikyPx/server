'use strict';
const express = require('express');
const {pool} = require('../config/database');
const {requireAuth,signToken,setAuthCookie} = require('../middleware/auth');
const {EQUIPMENT_COLUMNS,listItems,validKey,ensureCatalogSeed} = require('../game/cosmetics.catalog');
const {getRenamePrice}=require('../game/nickname-economy');
const {validNickname}=require('../game/nickname-policy');
const {getPublicEquipment,normalizeIds,publicEquipment}=require('../game/cosmetics.appearance');
const router=express.Router();
// CSS das skins publicado na própria origem para funcionar com CSP style-src 'self'.
// As URLs só podem ser caminhos de imagens aprovadas pelo servidor e pelo Pegasus.
router.get('/skin.css', async(_req,res,next)=>{
 try {
  const items=await listItems(null,true);
  const css=[];
  for(const item of items){
   if(!validKey(item.key))continue;
   const key=item.key;
   if(item.type==='deckbox' && item.imageUrl) {css.push(`body.md-equipped-${key} #view-decks .deck-gallery-box:not([data-md-deckbox-key]){background-image:url('${item.imageUrl}')!important}`);css.push(`#view-decks .deck-gallery-box[data-md-deckbox-key="${key}"]{background-image:url('${item.imageUrl}')!important}`);}
   if(item.type==='color' && item.colorHex) {css.push(`[data-md-cosmetic-color="${key}"]{color:${item.colorHex}!important}`);css.push(`.md-preview-${key} .md-cosmetic-art{color:${item.colorHex};border-color:${item.colorHex}}`);css.push(`.md-preview-${key} .md-cosmetics-symbol,.md-preview-${key} .md-cosmetics-color-sample{color:${item.colorHex}}`);}
   if(item.type==='frame' && item.imageUrl) css.push(`.md-avatar-portrait[data-md-frame="${key}"]{--md-frame-custom-art:url('${item.imageUrl}');--md-frame-preview:url('${item.imageUrl}');}`);
  }
  res.set({'Content-Type':'text/css; charset=utf-8','Cache-Control':'public, max-age=30'}).send(css.join('\n'));
 }catch(e){next(e)}
});
router.use(requireAuth);
function err(status,message){return Object.assign(new Error(message),{status})}
async function getState(userId){
 const [[user]]=await pool.execute('SELECT id,username,coins,diamonds FROM users WHERE id=?',[userId]);
 if(!user)throw err(404,'Conta não encontrada.');
 const [inv]=await pool.execute('SELECT item_key FROM game_cosmetic_inventory WHERE user_id=?',[userId]);
 const [equip]=await pool.execute('SELECT deckbox_key,sleeve_key,playmat_key,frame_key,nickname_color FROM game_cosmetic_equipment WHERE user_id=?',[userId]);
 const allItems=await listItems(null,true); const owned=inv.map(i=>i.item_key);
 return {items:allItems.filter(i=>i.active||owned.includes(i.key)),renamePrice:await getRenamePrice(pool),renameCurrency:'diamonds',owned,equipped:equip[0]||{},username:user.username,coins:Number(user.coins),diamonds:Number(user.diamonds)};
}
router.get('/catalog',async(req,res,next)=>{try{res.setHeader('Cache-Control','no-store');res.json({items:await listItems(null,true)})}catch(e){next(e)}});
router.get('/',async(req,res,next)=>{try{res.setHeader('Cache-Control','no-store');res.json(await getState(req.user.id))}catch(e){next(e)}});
// Consulta autenticada em lotes para os nomes visíveis no React.
router.get('/clan-tags', async(req,res,next)=>{
 try {
  let keys;try{keys=JSON.parse(String(req.query.keys||'[]'));}catch{ return res.status(400).json({error:'Lista inválida.'}); }
  res.setHeader('Cache-Control','no-store');
  res.json({tags:await require('../services/player-clan-tags.service').getClanTags(pool,keys)});
 }catch(e){next(e)}
});
router.get('/appearance', async(req,res,next)=>{
 try {
  const values=String(req.query.ids||'').split(',');
  if(values.length>80 || values.some(v=>!/^[1-9]\d{0,12}$/.test(v))) return res.status(400).json({error:'Lista de IDs inválida (máximo 80).'});
  const ids=normalizeIds(values,80);
  res.setHeader('Cache-Control','no-store');
  res.json({appearances:await getPublicEquipment(ids)});
 }catch(e){next(e)}
});
router.get('/appearance/:id',async(req,res,next)=>{
 try {
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Jogador inválido.'});
  const [rows]=await pool.execute('SELECT deckbox_key,sleeve_key,playmat_key,frame_key,nickname_color FROM game_cosmetic_equipment WHERE user_id=?',[id]);
  res.setHeader('Cache-Control','no-store');
  await listItems(null,true);
  res.json({userId:id,equipped:publicEquipment(rows[0]||{})});
 }catch(e){next(e)}
});
router.post('/buy',async(req,res,next)=>{
 let cn;
 try {
  const key=String(req.body?.key||'');const currency=req.body?.currency==='diamonds'?'diamonds':'coins';
  if(!validKey(key))return res.status(400).json({error:'Cosmético inválido.'});
  cn=await pool.getConnection();await cn.beginTransaction();
  await ensureCatalogSeed(cn);
  const [items]=await cn.execute('SELECT item_key,type,price_coins,price_diamonds FROM game_cosmetic_catalog WHERE item_key=? AND is_active=1',[key]);
  const item=items[0];if(!item)throw err(404,'Cosmético indisponível na loja.');
  const price=Number(currency==='diamonds'?item.price_diamonds:item.price_coins);
  if(!Number.isSafeInteger(price)||price<=0)throw err(400,'Este item não está disponível nessa moeda.');
  const [[balance]]=await cn.execute('SELECT coins,diamonds FROM users WHERE id=? FOR UPDATE',[req.user.id]);
  if(!balance)throw err(404,'Conta não encontrada.');
  const [owned]=await cn.execute('SELECT item_key FROM game_cosmetic_inventory WHERE user_id=? AND item_key=?',[req.user.id,key]);
  if(owned.length)throw err(409,'Você já possui este cosmético.');
  if(Number(balance[currency])<price)throw err(400,currency==='diamonds'?'Diamantes insuficientes.':'Ouro insuficiente.');
  await cn.execute(`UPDATE users SET ${currency}=${currency}-? WHERE id=?`,[price,req.user.id]);
  await cn.execute('INSERT INTO game_cosmetic_inventory (user_id,item_key) VALUES (?,?)',[req.user.id,key]);
  await cn.commit();res.json({ok:true,message:'Cosmético adquirido.',state:await getState(req.user.id)});
 }catch(e){if(cn)try{await cn.rollback()}catch(_){};next(e)}finally{if(cn)cn.release()}
});
router.post('/equip',async(req,res,next)=>{
 let cn;
 try {
  const key=String(req.body?.key||'');if(!validKey(key))return res.status(400).json({error:'Cosmético inválido.'});
  cn=await pool.getConnection();await cn.beginTransaction();
  await ensureCatalogSeed(cn);
  // O item pode ter saído da vitrine, mas quem comprou continua podendo equipá-lo.
  const [matches]=await cn.execute('SELECT type FROM game_cosmetic_catalog WHERE item_key=?',[key]);
  const column=EQUIPMENT_COLUMNS[matches[0]?.type];if(!column)throw err(400,'Cosmético inválido.');
  const [owned]=await cn.execute('SELECT item_key FROM game_cosmetic_inventory WHERE user_id=? AND item_key=?',[req.user.id,key]);
  if(!owned.length)throw err(403,'Você precisa possuir o cosmético antes de equipá-lo.');
  await cn.execute('INSERT IGNORE INTO game_cosmetic_equipment (user_id) VALUES (?)',[req.user.id]);
  await cn.execute(`UPDATE game_cosmetic_equipment SET ${column}=? WHERE user_id=?`,[key,req.user.id]);
  await cn.commit();
  const state=await getState(req.user.id);
  req.app.get('io')?.publishCosmeticEquipment?.(req.user.id,state.equipped);
  res.json({ok:true,state});
 }catch(e){if(cn)try{await cn.rollback()}catch(_){};next(e)}finally{if(cn)cn.release()}
});
// Restaurar o visual padrão sem remover cosméticos do inventário.
router.post('/unequip',async(req,res,next)=>{
 let cn;
 try{
  const type=String(req.body?.type||'');const column=EQUIPMENT_COLUMNS[type];
  if(!column)return res.status(400).json({error:'Tipo de equipamento inválido.'});
  cn=await pool.getConnection();await cn.beginTransaction();
  await cn.execute('INSERT IGNORE INTO game_cosmetic_equipment(user_id) VALUES (?)',[req.user.id]);
  await cn.execute(`UPDATE game_cosmetic_equipment SET ${column}=NULL WHERE user_id=?`,[req.user.id]);
  await cn.commit();const state=await getState(req.user.id);
  req.app.get('io')?.publishCosmeticEquipment?.(req.user.id,state.equipped);
  res.json({ok:true,state});
 }catch(e){if(cn)try{await cn.rollback()}catch(_){};next(e)}finally{if(cn)cn.release()}
});
// Cada deck pertence ao usuário e pode usar um deckbox diferente, inclusive a opção Padrão.
router.put('/deckbox',async(req,res,next)=>{
 let cn;
 try{
  const deckId=Number(req.body?.deckId);const key=req.body?.key===null?null:String(req.body?.key||'');
  if(!Number.isSafeInteger(deckId)||deckId<=0)return res.status(400).json({error:'Deck inválido.'});
  if(key!==null&&!validKey(key))return res.status(400).json({error:'Deckbox inválida.'});
  cn=await pool.getConnection();await cn.beginTransaction();
  const [decks]=await cn.execute('SELECT id FROM decks WHERE id=? AND user_id=? FOR UPDATE',[deckId,req.user.id]);
  if(!decks.length)throw err(404,'Deck não pertence à sua conta.');
  if(key!==null){
   const [items]=await cn.execute("SELECT item_key FROM game_cosmetic_catalog WHERE item_key=? AND type='deckbox'",[key]);
   if(!items.length)throw err(400,'Este item não é uma Deckbox.');
   const [owned]=await cn.execute('SELECT item_key FROM game_cosmetic_inventory WHERE user_id=? AND item_key=?',[req.user.id,key]);
   if(!owned.length)throw err(403,'Compre a Deckbox antes de utilizá-la.');
  }
  await cn.execute('INSERT INTO game_deck_cosmetic_equipment(deck_id,user_id,deckbox_key) VALUES (?,?,?) ON DUPLICATE KEY UPDATE deckbox_key=VALUES(deckbox_key)',[deckId,req.user.id,key]);
  await cn.commit();res.json({ok:true,deckId,deckboxKey:key});
 }catch(e){if(cn)try{await cn.rollback()}catch(_){};next(e)}finally{if(cn)cn.release()}
});
router.post('/rename',async(req,res,next)=>{
 let cn;
 try {
  const name=String(req.body?.username||'').trim();
  if(!validNickname(name))return res.status(400).json({error:'Use duas letras ou 3 a 32 caracteres (letras, números e espaços simples entre palavras). Sem símbolos.'});
  cn=await pool.getConnection();await cn.beginTransaction();
  const [[current]]=await cn.execute('SELECT id,username,diamonds FROM users WHERE id=? FOR UPDATE',[req.user.id]);
  if(!current)throw err(404,'Conta não encontrada.');
  if(current.username.toLowerCase()===name.toLowerCase())throw err(400,'Escolha um nickname diferente.');
  const renamePrice=await getRenamePrice(cn,true);
  if(Number(current.diamonds)<renamePrice)throw err(400,'Diamantes insuficientes.');
  // users.username usa UNIQUE utf8mb4_unicode_ci: consulta e índice são case-insensitive.
  const [conflict]=await cn.execute('SELECT id FROM users WHERE username=? AND id<>? LIMIT 1',[name,req.user.id]);
  if(conflict.length)throw err(409,'Nickname indisponível.');
  await cn.execute('UPDATE users SET username=?,diamonds=diamonds-? WHERE id=?',[name,renamePrice,req.user.id]);
  await cn.execute('INSERT INTO game_nickname_change_log (user_id,old_name,new_name,cost_coins,cost_diamonds) VALUES (?,?,?,0,?)',[req.user.id,current.username,name,renamePrice]);
  await cn.commit();
  // Atualiza as credenciais mantendo a sessão existente.
  const token=signToken({id:req.user.id,username:name});setAuthCookie(res,token);
  res.json({ok:true,token,username:name,state:await getState(req.user.id)});
 }catch(e){if(cn)try{await cn.rollback()}catch(_){};if(e.code==='ER_DUP_ENTRY')return next(err(409,'Nickname indisponível.'));next(e)}finally{if(cn)cn.release()}
});
module.exports=router;
