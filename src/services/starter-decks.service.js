'use strict';
const {pool}=require('../config/database');
const {SLOTS,DEFAULTS,buildDefaultCards,validateStarterPayload}=require('../game/starter-deck-choice.rules');
const {getCardBanlistInfo}=require('../game/banlist');
const {isExtraDeckMonster}=require('./ygoprodeck.service');
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
const BASE_FIELDS='c.id,c.name,c.card_type,c.frame_type,c.race,c.attribute_value,c.image_url,c.atk,c.def,c.level_value,c.is_in_game';

// Primeiro acesso após a migração: materializa listas aprovadas, para que o administrador
// possa editá-las e cada novo jogador veja sempre as mesmas três opções.
async function ensureTemplates(){
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  for(const entry of DEFAULTS)await connection.execute(
   'INSERT IGNORE INTO starter_deck_templates (slot,name,description) VALUES (?,?,?)',[entry.slot,entry.name,entry.description]);
  const [slots]=await connection.execute('SELECT slot,cover_card_id FROM starter_deck_templates WHERE slot IN (1,2,3) ORDER BY slot FOR UPDATE');
  const [sizes]=await connection.execute('SELECT slot,COUNT(*) AS total FROM starter_deck_template_cards WHERE slot IN (1,2,3) GROUP BY slot');
  const filled=new Set(sizes.filter(r=>Number(r.total)>0).map(r=>Number(r.slot)));
  if(filled.size<3){
   const [rows]=await connection.execute(`SELECT ${BASE_FIELDS} FROM cards c WHERE c.is_in_game=TRUE ORDER BY c.id`);
   for(const slot of slots){
    if(filled.has(Number(slot.slot)))continue;
    const choice=DEFAULTS.find(c=>c.slot===Number(slot.slot));
    const cards=buildDefaultCards(rows,choice);
    const cover=cards.map(c=>rows.find(r=>Number(r.id)===c.cardId)).find(r=>r&&/monster/i.test(r.card_type));
    for(const card of cards)await connection.execute('INSERT INTO starter_deck_template_cards (slot,card_id,quantity,deck_section) VALUES (?,?,?,?)',[choice.slot,card.cardId,card.quantity,card.section]);
    await connection.execute('UPDATE starter_deck_templates SET cover_card_id=? WHERE slot=?',[cover?.id||cards[0].cardId,choice.slot]);
   }
  }
  await connection.commit();
 }catch(e){try{await connection.rollback()}catch{}throw e}
 finally{connection.release()}
}
async function listTemplates(){
 await ensureTemplates();
 const [templates]=await pool.execute('SELECT slot,name,description,cover_card_id FROM starter_deck_templates WHERE slot IN (1,2,3) ORDER BY slot');
 const [cardRows]=await pool.execute(`SELECT tc.slot,tc.card_id,tc.deck_section,tc.quantity,${BASE_FIELDS}
  FROM starter_deck_template_cards tc JOIN cards c ON c.id=tc.card_id WHERE tc.slot IN (1,2,3)
  ORDER BY tc.slot,FIELD(tc.deck_section,'main','extra','side'),c.name`);
 return templates.map(t=>{
  const cards=cardRows.filter(c=>Number(c.slot)===Number(t.slot)).map(c=>({cardId:Number(c.card_id),section:c.deck_section,quantity:Number(c.quantity),name:c.name,type:c.card_type,frameType:c.frame_type,imageUrl:c.image_url||null,atk:c.atk,def:c.def,level:c.level_value,eligible:Boolean(c.is_in_game)&&getCardBanlistInfo(c.id,c.name).status!=='forbidden'&&((c.deck_section==='extra')===isExtraDeckMonster(c)||c.deck_section==='side')}));
  const cover=cards.find(c=>c.cardId===Number(t.cover_card_id))||cards.find(c=>/monster/i.test(c.type))||cards[0];
  return {slot:Number(t.slot),name:t.name,description:t.description,coverCardId:Number(t.cover_card_id)||null,coverImageUrl:cover?.imageUrl||null,cards,total:cards.reduce((n,c)=>n+c.quantity,0),available:cards.length>0&&cards.every(c=>c.eligible)};
 });
}
async function saveTemplate(slot,body){
 const id=Number(slot);if(!SLOTS.includes(id))throw bad('Escolha um dos três modelos iniciais.');
 await ensureTemplates();
 const given=Array.isArray(body?.cards)?body.cards:[];
 const ids=[...new Set(given.map(c=>Number(c.cardId)).filter(v=>Number.isSafeInteger(v)&&v>0))];
 if(ids.length>90)throw bad('O modelo tem cartas demais.');
 const [rows]=ids.length?await pool.execute(`SELECT ${BASE_FIELDS} FROM cards c WHERE c.id IN (${ids.map(()=>'?').join(',')})`,ids):[[]];
 const checked=validateStarterPayload(body,rows);
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  await connection.execute('SELECT slot FROM starter_deck_templates WHERE slot=? FOR UPDATE',[id]);
  await connection.execute('UPDATE starter_deck_templates SET name=?,description=?,cover_card_id=? WHERE slot=?',[checked.name,checked.description,checked.coverCardId,id]);
  await connection.execute('DELETE FROM starter_deck_template_cards WHERE slot=?',[id]);
  for(const card of checked.cards)await connection.execute('INSERT INTO starter_deck_template_cards (slot,card_id,quantity,deck_section) VALUES (?,?,?,?)',[id,card.cardId,card.quantity,card.section]);
  await connection.commit();
 }catch(e){try{await connection.rollback()}catch{}throw e}
 finally{connection.release()}
 return {slot:id,name:checked.name,counts:checked.counts};
}
// Recebe a mesma conexão/transação do cadastro. Nenhuma conta parcialmente
// cadastrada e nenhum deck parcialmente concedido sobrevivem a uma falha.
async function grantStarterToNewUser(connection,userId,slot){
 const id=Number(slot);if(!SLOTS.includes(id))throw bad('Escolha um dos três decks iniciais antes de criar a conta.');
 const [templates]=await connection.execute('SELECT slot,name FROM starter_deck_templates WHERE slot=? FOR UPDATE',[id]);
 if(!templates.length)throw bad('O deck escolhido não está disponível.');
 const [rows]=await connection.execute(`SELECT tc.card_id,tc.quantity,tc.deck_section,${BASE_FIELDS}
  FROM starter_deck_template_cards tc JOIN cards c ON c.id=tc.card_id WHERE tc.slot=?`,[id]);
 const payload={name:templates[0].name,description:'',cards:rows.map(r=>({cardId:r.card_id,quantity:r.quantity,section:r.deck_section}))};
 const valid=validateStarterPayload(payload,rows);
 const [created]=await connection.execute('INSERT INTO decks (user_id,name,is_active) VALUES (?,?,TRUE)',[userId,valid.name]);
 const deckId=Number(created.insertId);
 for(const card of valid.cards){
  await connection.execute(`INSERT INTO user_cards (user_id,card_id,rarity,quantity) VALUES (?,?,'common',?)
    ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity)`,[userId,card.cardId,card.quantity]);
  await connection.execute('INSERT INTO deck_cards (deck_id,card_id,quantity,deck_section) VALUES (?,?,?,?)',[deckId,card.cardId,card.quantity,card.section]);
 }
 await connection.execute('INSERT INTO user_reward_claims (user_id,reward_key) VALUES (?,?)',[userId,'starter_bundle']);
 // Marcador exclusivo das contas com escolha; impede que o fallback legado gere outro deck grátis após exclusão.
 await connection.execute('INSERT INTO user_reward_claims (user_id,reward_key) VALUES (?,?)',[userId,'starter_choice_01641']);
 await connection.execute(`INSERT INTO user_economy_log (user_id,action_type,coin_delta,quantity,details) VALUES (?,'starter_bundle_claim',0,?,?)`,[userId,valid.cards.reduce((n,c)=>n+c.quantity,0),JSON.stringify({deckId,starterSlot:id,cards:valid.cards})]);
 return {id:deckId,name:valid.name,slot:id};
}
module.exports={ensureTemplates,listTemplates,saveTemplate,grantStarterToNewUser};
