'use strict';
const bcrypt = require('bcryptjs');
const {pool} = require('../config/database');
const initial = require('./initial-account-settings.service');
const legal = require('./legal-acceptance.service');
const security = require('./password-security.service');
const {isRarityAdmin} = require('../game/card-rarity-editor');
const PENDING = 'pegasus_account_activation_v1';
const error = (message,status=400) => Object.assign(new Error(message),{status});
function validate(form){
 if(!form || typeof form!=='object'||Array.isArray(form))throw error('Informe os dados da conta.');
 const username=typeof form.username==='string'?form.username.trim():'';
 const email=typeof form.email==='string'?form.email.trim().toLowerCase():'';
 if(!/^(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)(?![\s\S])/.test(username))throw error('Nickname: Use duas letras ou 3 a 32 caracteres (letras, números e espaços simples entre palavras). Sem símbolos.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>190)throw error('Informe um e-mail válido.');
 const password=security.validateNewPassword(form.password);
 if(password!==form.confirmPassword)throw error('As senhas temporárias precisam ser iguais.');
 if(typeof form.adminPassword!=='string'||!form.adminPassword||form.adminPassword.length>256)throw error('Confirme sua senha administrativa.');
 if(form.adminPassword===password)throw error('Não utilize a senha administrativa como senha temporária.');
 const reason=typeof form.reason==='string'?form.reason.trim():'';
 if(reason.length<5||reason.length>200)throw error('Informe um motivo de 5 a 200 caracteres.');
 if(form.authorized!==true)throw error('Confirme que está autorizado a cadastrar esta conta.');
 return {username,email,password,adminPassword:form.adminPassword,reason};
}
async function transaction(db,fn){const cn=await db.getConnection();try{await cn.beginTransaction();const result=await fn(cn);await cn.commit();return result;}catch(e){try{await cn.rollback();}catch{}throw e;}finally{cn.release();}}
async function createAccount(actorId,body,db=pool,deps={bcrypt,initial,legal,security,isRarityAdmin}){
 if(!deps.isRarityAdmin(actorId))throw error('Acesso exclusivo ao Pegasus.',403);
 const f=validate(body);
 // Verify administrator before hashing another password or creating a row.
 const [actors]=await db.execute('SELECT id,password_hash FROM users WHERE id=?',[actorId]);
 if(!actors.length||!await deps.bcrypt.compare(f.adminPassword,actors[0].password_hash))throw error('Sua senha de administrador está incorreta.',403);
 await deps.legal.ensureSchema();await deps.security.ensurePasswordSecuritySchema(db);
 const hash=await deps.bcrypt.hash(f.password,12);
 try{return await transaction(db,async cn=>{
  await require('./official-user-ids.service').cursor(cn); // Lock the shared sequence before administrator rows.
  const [locked]=await cn.execute('SELECT id,password_hash FROM users WHERE id=? FOR UPDATE',[actorId]);
  if(!locked.length||locked[0].password_hash!==actors[0].password_hash||!deps.isRarityAdmin(actorId))throw error('Credenciais administrativas alteradas. Tente novamente.',403);
  const [duplicates]=await cn.execute('SELECT id FROM users WHERE LOWER(username)=LOWER(?) OR LOWER(email)=LOWER(?) LIMIT 1',[f.username,f.email]);
  if(duplicates.length)throw error('Este nickname ou e-mail já está cadastrado.',409);
  const balances=await deps.initial.read(cn);
  const [r]=await require('./official-user-ids.service').insertUser(cn,'INSERT INTO users (username, email, password_hash, coins, diamonds, tournament_chips, rating) VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT s.initial_points FROM competitive_season_control c LEFT JOIN competitive_seasons s ON s.id=c.active_season_id WHERE c.id=1 FOR UPDATE),0))',[f.username,f.email,hash,balances.coins,balances.diamonds,balances.chips],deps.isRarityAdmin);
  const id=Number(r.insertId);
  if(!Number.isSafeInteger(id)||id<=0||deps.isRarityAdmin(id))throw error('ID reservado para administração. Revise a configuração administrativa.',409);
  await cn.execute('INSERT INTO user_reward_claims (user_id,reward_key) VALUES (?,?),(?,?)',[id,'starter_choice_pending_01642',id,PENDING]);
  await cn.execute("INSERT INTO user_password_change_audit (target_user_id,actor_user_id,change_method,reason) VALUES (?,?,'admin_create',?)",[id,actorId,f.reason]);
  return {ok:true,id,username:f.username,email:f.email,balances,activationPending:true};
 });}catch(e){if(e.code==='ER_DUP_ENTRY')throw error('Este nickname ou e-mail já está cadastrado.',409);throw e;}
}
async function activateAccount(row,form,db=pool,deps={bcrypt,legal,security}){
 if(!row.pegasus_activation_pending)return;
 if(!deps.legal.validAcknowledgement(form)||typeof form.activationPassword!=='string'||!form.activationPassword)throw error('Primeiro acesso: aceite os Termos e a Política de Privacidade e defina sua senha pessoal.',428);
 const password=deps.security.validateNewPassword(form.activationPassword);
 if(await deps.bcrypt.compare(password,row.password_hash))throw error('Escolha uma senha diferente da senha temporária.');
 await deps.legal.ensureSchema();await deps.security.ensurePasswordSecuritySchema(db);
 const hash=await deps.bcrypt.hash(password,12);
 await transaction(db,async cn=>{
  const [users]=await cn.execute('SELECT id,password_hash FROM users WHERE id=? FOR UPDATE',[row.id]);
  if(!users.length||users[0].password_hash!==row.password_hash)throw error('A senha foi alterada. Entre novamente.',409);
  const [claims]=await cn.execute('SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? FOR UPDATE',[row.id,PENDING]);
  if(!claims.length)throw error('A conta já foi ativada. Entre novamente.',409);
  await deps.legal.recordAcceptance(cn,Number(row.id));
  await cn.execute('UPDATE users SET password_hash=? WHERE id=?',[hash,row.id]);
  await cn.execute('DELETE FROM user_reward_claims WHERE user_id=? AND reward_key=?',[row.id,PENDING]);
  await cn.execute("INSERT INTO user_password_change_audit (target_user_id,actor_user_id,change_method,reason) VALUES (?,?,'first_access',?)",[row.id,row.id,'Ativação de conta cadastrada pelo Pegasus']);
 });
}
module.exports={createAccount,activateAccount,validate,PENDING};
