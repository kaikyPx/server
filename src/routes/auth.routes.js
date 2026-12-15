const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pool } = require('../config/database');
const { requireAuth, signToken, setAuthCookie, clearAuthCookie } = require('../middleware/auth');
const starterDecks = require('../services/starter-decks.service');
const initialAccounts = require('../services/initial-account-settings.service');
const legalAcceptance = require('../services/legal-acceptance.service');
const {ensureAdminBanlist} = require('../services/admin-banlist.service');
// Mesmo padrão público de nickname-policy.js; mantido local para preservar testes e rotas legadas isoladas.
const validNickname = name => typeof name === 'string' && /^(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)(?![\s\S])/.test(name);

const router = express.Router();
// Carregamento adiado para preservar compatibilidade com as rotas legadas e testes isolados.
const passwordSecurity = () => require('../services/password-security.service');
const passwordMail = () => require('../services/password-mail.service');
const AVATAR_LIMIT_BYTES = 512 * 1024;
const AVATAR_DIRECTORY = path.join(__dirname, '..', '..', 'public', 'uploads', 'avatars');
const AVATAR_PATH_PATTERN = /^\/uploads\/avatars\/[a-f0-9-]+\.(?:jpg|png|webp|gif)$/i;

function avatarPathToDisk(avatarUrl) {
  if (typeof avatarUrl !== 'string' || !AVATAR_PATH_PATTERN.test(avatarUrl)) return null;
  return path.join(AVATAR_DIRECTORY, path.basename(avatarUrl));
}

async function removeAvatarFile(avatarUrl) {
  const filePath = avatarPathToDisk(avatarUrl);
  if (!filePath) return;
  try { await fs.unlink(filePath); } catch (error) { if (error.code !== 'ENOENT') console.warn('Não foi possível remover avatar antigo:', error.message); }
}

async function saveAvatarData(dataUrl) {
  if (typeof dataUrl !== 'string') throw Object.assign(new Error('A foto enviada é inválida.'), { status: 400 });
  const match = dataUrl.match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) throw Object.assign(new Error('Use uma imagem PNG, JPG, WEBP ou GIF válida.'), { status: 400 });
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > AVATAR_LIMIT_BYTES) {
    throw Object.assign(new Error('A foto deve ter no máximo 512 KB.'), { status: 400 });
  }
  const isPng = mime === 'png' && buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = mime === 'jpeg' && buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = mime === 'webp' && buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  const isGif = mime === 'gif' && require('../services/avatar-gif').isSafeGif(buffer);
  if (!isPng && !isJpeg && !isWebp && !isGif) throw Object.assign(new Error('O conteúdo do arquivo não corresponde a uma imagem PNG, JPG, WEBP ou GIF válida (GIF: até 1024 × 1024 e 300 quadros, sujeito ao limite de composição).'), { status: 400 });

  const extension = mime === 'jpeg' ? 'jpg' : mime;
  const filename = `${crypto.randomUUID()}.${extension}`;
  await fs.mkdir(AVATAR_DIRECTORY, { recursive: true });
  await fs.writeFile(path.join(AVATAR_DIRECTORY, filename), buffer, { flag: 'wx' });
  return `/uploads/avatars/${filename}`;
}

function publicUser(row) {
  return {
    id: Number(row.id), username: row.username, email: row.email,
    avatarUrl: row.avatar_url || null, rating: Number(row.rating ?? 0),
    coins: Number(row.coins || 0), diamonds: Number(row.diamonds || 0), tournamentChips: Number(row.tournament_chips || 0), createdAt: row.created_at || null
  };
}

// Três modelos públicos editáveis, utilizados APÓS o cadastro no modal da página inicial.
router.get('/starter-options', async (_req,res,next) => {
  try { await ensureAdminBanlist(); res.set('Cache-Control','no-store'); res.json({options:await starterDecks.listTemplates()}); }
  catch(error){next(error)}
});

// Apenas o estado público, sem informações administrativas.
router.get('/registration-status', async (_req,res,next)=>{
  res.set('Cache-Control','no-store');
  try {res.json(await require('../services/public-registration.service').read(pool));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.post('/register', async (req, res, next) => {
  let connection;
  try {
    const form = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const username = String(form.username || '').trim();
    const email = String(form.email || '').trim().toLowerCase();
    const password = String(form.password || '');
    if (!legalAcceptance.validAcknowledgement(form)) {
      return res.status(400).json({error:'Leia e aceite os Termos de Uso e tome conhecimento da Política de Privacidade para criar a conta.'});
    }
    if (!validNickname(username)) {
      return res.status(400).json({ error: 'Nickname: Use duas letras ou 3 a 32 caracteres (letras, números e espaços simples entre palavras). Sem símbolos.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: 'A senha deve ter entre 8 e 72 caracteres.' });
    }
    await legalAcceptance.ensureSchema();
    const passwordHash = await bcrypt.hash(password, 12);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    await require('../services/public-registration.service').assertOpen(connection);
    // Confere inclusive diferenças apenas em maiúsculas/minúsculas. UNIQUE no banco
    // protege contra dois cadastros concorrentes que disputem o mesmo nickname.
    const [sameName] = await connection.execute('SELECT id FROM users WHERE LOWER(username)=LOWER(?) LIMIT 1', [username]);
    if (Array.isArray(sameName) && sameName.length) {
      throw Object.assign(new Error('Este nickname já está em uso.'), {status:409});
    }
    const initial = await initialAccounts.read(connection);
    const [result] = await require('../services/official-user-ids.service').insertUser(connection,
      'INSERT INTO users (username, email, password_hash, coins, diamonds, tournament_chips, rating) VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT s.initial_points FROM competitive_season_control c LEFT JOIN competitive_seasons s ON s.id=c.active_season_id WHERE c.id=1 FOR UPDATE),0))',
      [username, email, passwordHash, initial.coins, initial.diamonds, initial.chips]
    );
    if(form.referralCode != null && form.referralCode !== "") await require('../services/referrals.service').attribute(connection, Number(result.insertId), form.referralCode);
    await legalAcceptance.recordAcceptance(connection, Number(result.insertId));
    // A escolha acontecerá na home. Esta marcação bloqueia a entrega automática legada
    // e acompanha a conta mesmo se ela sair ou perder a conexão antes de escolher.
    await connection.execute('INSERT INTO user_reward_claims (user_id,reward_key) VALUES (?,?)',
      [Number(result.insertId), 'starter_choice_pending_01642']);
    const [createdRows] = await connection.execute(
      'SELECT id, username, email, avatar_url, rating, coins, diamonds, tournament_chips, created_at FROM users WHERE id=? LIMIT 1',
      [result.insertId]
    );
    const user = publicUser(createdRows[0] || {
      id: result.insertId, username, email, avatar_url: null, rating: 0, coins: initial.coins, diamonds: initial.diamonds, tournament_chips: initial.chips, created_at: new Date()
    });
    await connection.commit();
    const token = signToken(user);
    setAuthCookie(res, token);
    // Registra dia inicial da coorte sem afetar o cadastro quando analytics estiver indisponível.
    Promise.resolve().then(() => require('../services/pegasus-analytics-016136.service')
      .noteAuthenticated(user.id)).catch(() => {});
    return res.status(201).json({ token, user, starterChoicePending: true });
  } catch (error) {
    if(connection){try{await connection.rollback()}catch(_error){}}
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Este nome de usuário ou e-mail já está cadastrado.' });
    if(error.status)return res.status(error.status).json({error:error.message});
    next(error);
  } finally { if(connection)connection.release(); }
});

// A marcação pending é exclusiva de contas criadas a partir da v0.16.42.
// Contas antigas (com ou sem deck) não recebem o modal retroativamente.
router.get('/referrals', requireAuth, async (req,res,next)=>{
  try{res.set('Cache-Control','no-store');res.json(await require('../services/referrals.service').summary(pool,req.user.id));}catch(e){next(e);}
});
router.post('/referrals/code', requireAuth, async (req,res,next)=>{
  try{res.set('Cache-Control','no-store');res.json({code:await require('../services/referrals.service').getOrCreateCode(pool,req.user.id)});}catch(e){next(e);}
});

router.get('/starter-choice/status', requireAuth, async (req,res,next) => {
  try {
    const [claims] = await pool.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key IN (?,?)',
      [req.user.id, 'starter_choice_pending_01642', 'starter_choice_01641']
    );
    const keys = new Set(claims.map(row => row.reward_key));
    res.set('Cache-Control','no-store');
    res.json({pending: keys.has('starter_choice_pending_01642') && !keys.has('starter_choice_01641')});
  } catch(error) { next(error); }
});

router.post('/starter-choice', requireAuth, async (req,res,next) => {
  const starterSlot=Number(req.body?.starterSlot);
  if (![1,2,3].includes(starterSlot))return res.status(400).json({error:'Escolha um dos três decks iniciais.'});
  let connection;
  try {
    await ensureAdminBanlist();
    await starterDecks.ensureTemplates();
    connection=await pool.getConnection();
    await connection.beginTransaction();
    const [users]=await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[req.user.id]);
    if(!users.length)throw Object.assign(new Error('Conta não encontrada.'),{status:404});
    const [claims]=await connection.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key IN (?,?,?) FOR UPDATE',
      [req.user.id,'starter_choice_pending_01642','starter_choice_01641','starter_bundle']
    );
    const keys=new Set(claims.map(row=>row.reward_key));
    if(!keys.has('starter_choice_pending_01642') || keys.has('starter_choice_01641') || keys.has('starter_bundle'))
      throw Object.assign(new Error('O deck inicial já foi escolhido ou esta conta não possui uma escolha pendente.'),{status:409});
    const starterDeck=await starterDecks.grantStarterToNewUser(connection,req.user.id,starterSlot);
    await connection.execute('DELETE FROM user_reward_claims WHERE user_id=? AND reward_key=?',
      [req.user.id,'starter_choice_pending_01642']);
    await connection.commit();
    res.set('Cache-Control','no-store');
    res.status(201).json({ok:true,starterDeck});
  }catch(error){
    if(connection){try{await connection.rollback()}catch(_error){}}
    if(error.status)return res.status(error.status).json({error:error.message});
    next(error);
  }finally{if(connection)connection.release()}
});

router.post('/login', async (req, res, next) => {
  try {
    // O aceite é exclusivo do cadastro. Contas existentes entram com login e senha,
    // inclusive contas anteriores à publicação dos Termos 0.16.97.
    const form = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const login = String(form.login || '').trim();
    const password = String(form.password || '');
    if (!login || !password) return res.status(400).json({ error: 'Preencha usuário/e-mail e senha.' });
    const [rows] = await pool.execute(
      "SELECT id, username, email, avatar_url, password_hash, rating, coins, diamonds, tournament_chips, created_at, EXISTS(SELECT 1 FROM user_reward_claims WHERE user_id=users.id AND reward_key='pegasus_account_activation_v1') AS pegasus_activation_pending FROM users WHERE username = ? OR email = ? LIMIT 1",
      [login, login.toLowerCase()]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ error: 'Usuário/e-mail ou senha incorretos.' });
    }
    if(rows[0].pegasus_activation_pending){
      try { await require('../services/admin-account-create.service').activateAccount(rows[0],form); }
      catch(error){ if(error.status)return res.status(error.status).json({error:error.message}); throw error; }
    }
    const user = publicUser(rows[0]);
    const token = signToken(user, await passwordSecurity().getAuthVersion(user.id));
    setAuthCookie(res, token);
    // Métrica não crítica, sem atrasar autenticação ou guardar tokens.
    Promise.resolve().then(() => require('../services/pegasus-analytics-016136.service')
      .noteAuthenticated(user.id)).catch(() => {});
    return res.json({ token, user });
  } catch (error) { next(error); }
});

// Reset público: resultado genérico para não revelar se um e-mail existe na base.
const requestLimits = new Map();
function permitResetRequest(key, maximum, windowMs) {
  const now = Date.now();
  if (requestLimits.size > 4000) {
    for (const [id, value] of requestLimits) if (value.until <= now) requestLimits.delete(id);
    if (requestLimits.size > 4000) requestLimits.clear();
  }
  const previous = requestLimits.get(key);
  const value = previous && previous.until > now ? previous : { count: 0, until: now + windowMs };
  value.count += 1;
  requestLimits.set(key, value);
  return value.count <= maximum;
}
function apiPasswordError(res, next, error) {
  if (error.status) return res.status(error.status).json({error:error.message});
  return next(error);
}
function disconnectPasswordSessions(req, userId) {
  const io = req.app.get('io');
  if (!io?.sockets?.sockets) return;
  for (const socket of io.sockets.sockets.values()) {
    if (Number(socket.data?.userId) === Number(userId)) socket.disconnect(true);
  }
}
router.post('/password/forgot', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!permitResetRequest(`forgot:${req.ip}`, 6, 60*60*1000)) {
      return res.status(429).json({error:'Muitas solicitações. Tente novamente mais tarde.'});
    }
    // Falha clara se a entrega de e-mail não foi configurada; verificada antes da consulta ao usuário.
    passwordMail().mailConfiguration();
    const request = await passwordSecurity().createResetRequest(req.body?.email);
    if (request) {
      try { await passwordMail().sendRecoveryEmail(request.email,request.token); }
      catch (error) {
        await passwordSecurity().cancelResetRequest(request.tokenHash);
        console.error('[Recuperação de senha] Falha no envio de e-mail:', error.message);
        // Mensagem genérica também quando o serviço de envio falha, sem identificar a conta.
      }
    }
    return res.json({ok:true,message:passwordSecurity().RESET_SUCCESS_MESSAGE});
  } catch(error) { return apiPasswordError(res,next,error); }
});
router.post('/password/reset/validate', async (req, res, next) => {
  try {
    res.set('Cache-Control','no-store');
    if (!permitResetRequest(`validate:${req.ip}`, 30, 15*60*1000)) return res.status(429).json({error:'Muitas verificações. Tente novamente.'});
    const valid = await passwordSecurity().isResetTokenValid(req.body?.token);
    return res.json({valid});
  } catch (error) { return apiPasswordError(res,next,error); }
});
router.post('/password/reset', async (req, res, next) => {
  try {
    res.set('Cache-Control','no-store');
    if (!permitResetRequest(`reset:${req.ip}`, 15, 15*60*1000)) return res.status(429).json({error:'Muitas tentativas. Tente novamente mais tarde.'});
    const result = await passwordSecurity().finishResetRequest({token:req.body?.token,newPassword:req.body?.newPassword});
    clearAuthCookie(res);
    disconnectPasswordSessions(req, result.playerId);
    return res.json({ok:true,message:result.message});
  } catch(error) { return apiPasswordError(res,next,error); }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT id, username, email, avatar_url, rating, coins, diamonds, tournament_chips, created_at FROM users WHERE id = ?', [req.user.id]);
    if (!rows.length) return res.status(404).json({ error: 'Conta não encontrada.' });
    const user = publicUser(rows[0]);
    const token = req.authToken || signToken(user, req.user.sessionVersion);
    setAuthCookie(res, token);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ user, token });
    Promise.resolve().then(() => require('../services/pegasus-analytics-016136.service')
      .noteAuthenticated(user.id)).catch(() => {});
  } catch (error) { next(error); }
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true });
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  let newAvatarUrl = null;
  let uploadedNewAvatar = false;
  try {
    const username = String(req.body.username || '').trim();
    // Nesta rota o nickname é apenas consultado, não alterado.
    // Nomes antigos com '_' devem continuar permitindo troca da foto.
    const [currentRows] = await pool.execute(
      'SELECT id, username, email, avatar_url, rating, coins, diamonds, tournament_chips, created_at FROM users WHERE id=? LIMIT 1', [req.user.id]
    );
    if (!currentRows.length) return res.status(404).json({ error: 'Conta não encontrada.' });
    const current = currentRows[0];
    if (username !== current.username) return res.status(403).json({ error: 'A alteração de nickname agora é feita na Loja de Cosméticos.' });
    let avatarUrl = current.avatar_url || null;
    if (Object.prototype.hasOwnProperty.call(req.body, 'avatarData')) {
      if (req.body.avatarData === null || req.body.avatarData === '') avatarUrl = null;
      else {
        newAvatarUrl = await saveAvatarData(req.body.avatarData);
        uploadedNewAvatar = true;
        avatarUrl = newAvatarUrl;
      }
    }
    await pool.execute('UPDATE users SET username=?, avatar_url=? WHERE id=?', [username, avatarUrl, req.user.id]);
    const [updatedRows] = await pool.execute(
      'SELECT id, username, email, avatar_url, rating, coins, diamonds, tournament_chips, created_at FROM users WHERE id=? LIMIT 1', [req.user.id]
    );
    if (current.avatar_url && current.avatar_url !== avatarUrl) await removeAvatarFile(current.avatar_url);
    const user = publicUser(updatedRows[0]);
    const token = signToken(user, req.user.sessionVersion);
    setAuthCookie(res, token);
    res.json({ ok: true, token, user, message: 'Perfil atualizado com sucesso.' });
  } catch (error) {
    if (uploadedNewAvatar && newAvatarUrl) await removeAvatarFile(newAvatarUrl);
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Este nome de duelista já está em uso.' });
    next(error);
  }
});

module.exports = router;


// 0.16.137: alteração de e-mail requer a senha atual; nunca aceita pedido anônimo.
// Evita tentativa repetida de adivinhar senha com uma janela curta por usuário.
const emailChangeFailures=new Map();
router.patch('/profile/email', requireAuth, async (req,res,next)=>{
 const userId=Number(req.user.id),now=Date.now();
 const attempts=emailChangeFailures.get(userId);
 if(attempts && attempts.until>now && attempts.count>=5)return res.status(429).json({error:'Muitas tentativas. Aguarde 15 minutos para alterar o e-mail.'});
 try{
  const email=String(req.body?.email||'').trim().toLowerCase();
  const password=typeof req.body?.currentPassword==='string'?req.body.currentPassword:'';
  if(email.length>190||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({error:'Informe um e-mail válido.'});
  if(!password||password.length>1024)return res.status(400).json({error:'Informe sua senha atual.'});
  const [rows]=await pool.execute('SELECT email,password_hash FROM users WHERE id=? LIMIT 1',[userId]);
  if(!rows.length)return res.status(404).json({error:'Conta não encontrada.'});
  if(email===String(rows[0].email).toLowerCase())return res.status(400).json({error:'Escolha um e-mail diferente do atual.'});
  if(!await bcrypt.compare(password,rows[0].password_hash)){
   const record=attempts&&attempts.until>now?attempts:{count:0,until:now+15*60*1000};
   record.count++;emailChangeFailures.set(userId,record);
   return res.status(403).json({error:'Senha atual incorreta.'});
  }
  const [result]=await pool.execute('UPDATE users SET email=? WHERE id=? AND email=?',[email,userId,rows[0].email]);
  if(result.affectedRows!==1)return res.status(409).json({error:'Seu e-mail foi alterado em outra sessão. Atualize a página.'});
  emailChangeFailures.delete(userId);
  res.setHeader('Cache-Control','no-store');res.json({ok:true,email,message:'E-mail atualizado com sucesso.'});
 }catch(e){if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Este e-mail já está em uso.'});next(e)}
});
