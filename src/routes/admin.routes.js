'use strict';
const {cardSearchPredicate}=require('../services/card-search.service');
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { isAllowedAdminWriteOrigin } = require('../middleware/admin-origin');
const { pool } = require('../config/database');
const { isRarityAdmin } = require('../services/card-rarity-admin.service');
const { ensureAdminBanlist, refreshAdminBanlist } = require('../services/admin-banlist.service');
const { getCardBanlistInfo, getOriginalCardBanlistInfo, STATUS_META } = require('../game/banlist');
const { createTournament, listPrizeCardOptions } = require('../services/tournament.service');
const { SITE_PAGES, SITE_KINDS, listSiteContent, createSiteContent, updateSiteContent, deleteSiteContent } = require('../services/site-content.service');
const { storePoster, MAX_POSTER_BYTES } = require('../services/site-poster-upload.service');
const { listHomeBanners,createHomeBanner,updateHomeBanner,deleteHomeBanner } = require('../services/home-banners.service');
const { listShopFeatured, replaceShopFeatured } = require('../services/shop-featured.service');
const {listStructureDecks,writeStructureDeck,deleteStructureDeck} = require('../services/shop-structures.service');
const {ensureGameCatalog} = require('../services/game-catalog.service');
const { ensureShopSingleSaleControls, listAdminSingleCardSales, updateSingleCardSale } = require('../services/shop-single-sale.service');
const commerce = () => require('../services/shop-commerce-controls.service');
const packEditor = () => require('../services/shop-pack-editor.service');
const boosterUploader = () => require('../services/booster-cover-upload.service');
const playerAdmin = require('../services/admin-players.service');
const router = express.Router();
router.use(requireAuth);
router.get('/access', (req,res) => { res.set('Cache-Control','no-store'); res.json({ canManage: isRarityAdmin(req.user.id) }); });
router.use((req,res,next) => isRarityAdmin(req.user.id) ? next() : res.status(403).json({error:'Acesso exclusivo ao administrador configurado em RARITY_ADMIN_USER_ID.'}));
router.use((req,res,next) => {
  res.set('Cache-Control','private, no-store');
  if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
    // Com TLS terminado no Nginx, o Origin externo é HTTPS, mas a conexão
    // Node.js local pode ser HTTP. Verificamos também CLIENT_ORIGIN explícito.
    if (!isAllowedAdminWriteOrigin(req)) return res.status(403).json({error:'Origem não autorizada para operações administrativas. Verifique CLIENT_ORIGIN no .env.'});
  }
  next();
});
router.use('/daily-news', require('./daily-news.routes').admin);
// Contas iniciais: mesma ACL Pegasus e validação de Origin acima.
router.get('/initial-accounts',async(_req,res,next)=>{try{res.json(await require('../services/initial-account-settings.service').read(pool));}catch(e){next(e);}});
router.put('/initial-accounts',async(req,res,next)=>{try{res.json(await require('../services/initial-account-settings.service').save(pool,req.body));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});
// Controle global de lançamento: mesma ACL e Origin do Pegasus, somente admin principal.
router.get('/registration-status',async(req,res,next)=>{
 if(!require('../services/launch-reset.service').primaryAdmin(req.user.id))return res.status(403).json({error:'Controle exclusivo do administrador principal.'});
 try{res.json(await require('../services/public-registration.service').read(pool));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}
});
router.put('/registration-status',async(req,res,next)=>{
 if(!require('../services/launch-reset.service').primaryAdmin(req.user.id))return res.status(403).json({error:'Controle exclusivo do administrador principal.'});
 try{res.json(await require('../services/public-registration.service').save(pool,req.body));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}
});
// Simulação somente leitura; nenhuma rota executa WIPE.
router.get('/launch-reset/preview', async (req,res,next)=>{
 const launch=require('../services/launch-reset.service');
 if(!launch.primaryAdmin(req.user.id))return res.status(403).json({error:'Simulação exclusiva do administrador principal.'});
 try{res.json(await launch.preview(pool,process.env,{testFinance:req.query.testFinance==='1'}));}catch(error){next(error);}
});
router.get('/engine-health', (_req,res)=>{try{res.json(require('../../engine/ocgcore/driver').health());}catch{res.status(503).json({ready:false});}});
// Release is applied offline through the audited CLI while duels are stopped.
router.get('/catalog-release', async (_req,res,next)=>{
 try {res.json({engine:'ocgcore',release:await require('../services/game-catalog.service').releaseStatus()});}catch(e){next(e);}
});
// Monitor em tempo quase real: vem apenas do Socket.IO e dos duelos ativos
// do processo, não de linhas antigas do banco. A ACL acima protege o endpoint.
router.get('/live', (req,res,next) => {
  try {
    const {getLiveMonitoringSnapshot}=require('../sockets/duel.socket');
    return res.json(getLiveMonitoringSnapshot(req.app.get('io')));
  } catch(error) { return next(error); }
});
// Indicadores de operação: acesso exclusivo Pegasus; consultas read-only em agregados.
router.get('/analytics',async(req,res,next)=>{
  try {const data=await require('../services/pegasus-analytics-016136.service').report(req.query.days);res.json(data);}
  catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
router.use(async (_req,_res,next) => { try { await ensureAdminBanlist(); next(); } catch(error) { next(error); } });

// Configuração de bots: mesma autenticação, ACL e Origin do Pegasus.
router.get('/bots',async(_req,res,next)=>{try{res.json(await require('../services/admin-bots.service').get());}catch(e){next(e);}});
router.put('/bots',async(req,res,next)=>{try{res.json({config:await require('../services/admin-bots.service').save(req.body)});}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});

// Correio: protegido pela ACL e validação Origin administrativas acima.
const mailAdmin=()=>require('../services/reward-mail.service');
const mailRun=fn=>async(req,res,next)=>{try{res.json(await fn(req));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}};
router.get('/reward-mail/options',mailRun(()=>mailAdmin().options()));
router.get('/reward-mail/players',mailRun(req=>mailAdmin().players(req.query.q)));
router.get('/reward-mail',mailRun(req=>mailAdmin().sent(req.query.page)));
router.post('/reward-mail',mailRun(async req=>{
 const result=await mailAdmin().send(req.user.id,req.body);
 if(!result.replayed)try{
  const io=req.app.get('io'),{userRoom,GLOBAL_ROOM}=require('../services/chat-realtime.service');
  if(io)io.to(req.body.all===true?GLOBAL_ROOM:[...new Set(req.body.userIds.map(Number))].map(userRoom)).emit('reward-mail:new',{});
 }catch(error){console.warn('[MAIL] Notificação em tempo real indisponível:',error.message);}
 return result;
}));

// Pantheon: mesma ACL, Origin e autenticação do Pegasus.
const pantheon=()=>require('../services/pantheon.service');
router.get('/pantheon',mailRun(req=>pantheon().hub(req.user.id,req.query.season)));
router.post('/pantheon',mailRun(req=>pantheon().startSeason(req.user.id,req.body)));
router.post('/pantheon/:id/rewards',mailRun(req=>pantheon().addReward(Number(req.params.id),req.user.id,req.body)));
router.delete('/pantheon/:id/rewards/:rewardId',mailRun(req=>pantheon().removeReward(Number(req.params.id),Number(req.params.rewardId))));
router.post('/pantheon/upload',express.raw({type:['image/png','image/svg+xml'],limit:'5mb'}),mailRun(req=>require('../services/pantheon-upload.service').upload(req.body,req.headers['content-type']?.split(';')[0])));

// Missões secretas: somente Pegasus, sem endpoints de progresso públicos.
const secretAdmin=()=>require('../services/secret-missions.service');
router.get('/secret-missions',mailRun(()=>secretAdmin().list()));
router.post('/secret-missions',mailRun(req=>secretAdmin().create(req.user.id,req.body)));
router.post('/secret-missions/:id/cancel',mailRun(req=>{
 const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)throw Object.assign(Error('Missão inválida.'),{status:400});
 return secretAdmin().cancel(id);
}));

// Passe de batalha: mesma ACL e Origin do Pegasus.
router.get('/battle-passes',async(_req,res,next)=>{try{res.json({passes:await require('../services/battle-pass.service').listAdmin()});}catch(e){next(e);}});
router.post('/battle-passes/preview',async(req,res,next)=>{try{res.json(await require('../services/battle-pass-preview.service').previewVisuals(pool,req.body?.levels));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});
router.post('/battle-passes',async(req,res,next)=>{try{res.json({pass:await require('../services/battle-pass.service').saveAdmin(req.body)});}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});
// Temporadas temáticas (0.16.141): mesma ACL do Pegasus e verificação de Origin acima.
const seasonAdmin=()=>require('../services/competitive-seasons-016141.service');
router.get('/seasons',async(_req,res,next)=>{
 try {const seasons=await seasonAdmin().listSeasons();const current=seasons.find(s=>s.status==='active')||null;
  res.json({seasons,current,prizes:current?await seasonAdmin().getPrizes(pool,current.id):[]});}
 catch(error){next(error);}
});
router.post('/seasons',async(req,res,next)=>{
 try {res.status(201).json(await seasonAdmin().startSeason(req.body,req.user.id));}
 catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.put('/seasons/:id/prizes',async(req,res,next)=>{
 try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Temporada inválida.'});
  res.json(await seasonAdmin().updatePrizes(id,req.body));
 }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.post('/seasons/trophy-upload',express.raw({type:['image/png','image/jpeg','image/webp'],limit:'5mb'}),async(req,res,next)=>{
 try {const url=await require('../services/admin-cosmetics.service').storeCosmeticImage(req.body,String(req.headers['content-type']||'').split(';')[0].trim());
  res.status(201).json({imageUrl:url});}
 catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.post('/seasons/:id/finish',async(req,res,next)=>{
 try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Temporada inválida.'});
  // Encerramento é irreversível e distribuí Ouro e Diamantes. Exigir confirmação explícita no corpo.
  if(req.body?.confirmation!=='ENCERRAR TEMPORADA')return res.status(400).json({error:'Confirmação de encerramento obrigatória.'});
  res.json(await seasonAdmin().finishSeason(id,{actorId:req.user.id}));
 }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
// Auditoria financeira exclusivamente administrativa. Não retorna tokens nem payloads de pagamento.
const finance=()=>require('../services/economy-security-016132.service');
router.get('/finance',async(req,res,next)=>{
 try {res.json(await finance().adminFinance({userId:req.query.userId||null,before:req.query.before||null,
   limit:50,status:req.query.status||'all'}));}
 catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
let lastFinanceReconcile=0;
router.post('/finance/reconcile',async(_req,res,next)=>{
 try {
  if(Date.now()-lastFinanceReconcile<60000)return res.status(429).json({error:'Nova conciliação disponível após 1 minuto.'});
  lastFinanceReconcile=Date.now();
  const payments=require('../services/mercadopago-diamonds.service');
  if(!payments.configured())return res.status(503).json({error:'Mercado Pago não configurado.'});
  const result=await payments.reconcileAllOrders();res.json({ok:true,...result});
 }catch(error){next(error);}
});


// Edita os três modelos iniciais (sem afetar decks já escolhidos pelos jogadores).
const starterAdmin = () => require('../services/starter-decks.service');
router.get('/starter-decks',async(_req,res,next)=>{try{
 await ensureGameCatalog();
 const [options,cardRows]=await Promise.all([
   starterAdmin().listTemplates(),
   pool.execute(`SELECT id,name,card_type,image_url,is_in_game FROM cards WHERE is_in_game=TRUE ORDER BY name LIMIT 2000`)
 ]);
 res.json({options,cards:cardRows[0].map(c=>({id:Number(c.id),name:c.name,type:c.card_type,imageUrl:c.image_url||null}))});
}catch(e){next(e)}});
router.put('/starter-decks/:slot',async(req,res,next)=>{try{
 res.json({ok:true,template:await starterAdmin().saveTemplate(req.params.slot,req.body)});
}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}});

// 0.16.152 — editor de missões coletivas de clã. Todas as rotas herdam
// requireAuth, ACL exclusiva de Pegasus, proteção de Origin e no-store acima.
const clanMissionAdmin = () => require('../services/clan-missions-016152.service');
router.get('/clan-missions',async(_req,res,next)=>{try{
 res.json({ok:true,missions:await clanMissionAdmin().list(pool,{includeInactive:true})});
}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});
router.post('/clan-missions',async(req,res,next)=>{try{
 res.status(201).json({ok:true,mission:await clanMissionAdmin().create(req.body,pool)});
}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});
router.put('/clan-missions/:key',async(req,res,next)=>{try{
 res.json({ok:true,mission:await clanMissionAdmin().update(req.params.key,req.body,pool)});
}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});

// Missões e calendário: a mesma permissão administrativa e proteção de Origin do Pegasus.
const missionAdmin = () => require('../services/mission-rewards.service');
const missionError=(res,next,error)=>error.status?res.status(error.status).json({error:error.message}):next(error);
router.get('/rewards/config',async(_req,res,next)=>{try{
 const [missions,calendar,cosmetics,cards,packs]=await Promise.all([
  missionAdmin().listMissions(pool,{includeInactive:true}),missionAdmin().configuredLoginCalendar(),
  pool.execute('SELECT item_key,name,type FROM game_cosmetic_catalog ORDER BY type,name'),
  pool.execute('SELECT id,name FROM cards WHERE is_in_game=1 ORDER BY name LIMIT 2000'),
  pool.execute('SELECT slug,name FROM card_packs WHERE is_active=1 ORDER BY name')
 ]);
 res.json({ok:true,missions,calendar,options:{cosmetics:cosmetics[0].map(row=>({key:row.item_key,name:row.name,type:row.type})),cards:cards[0].map(row=>({id:Number(row.id),name:row.name})),packs:packs[0]}});
}catch(error){next(error)}});
router.post('/rewards/missions',async(req,res,next)=>{try{res.status(201).json({ok:true,mission:await missionAdmin().saveMission(req.body)})}catch(e){missionError(res,next,e)}});
router.put('/rewards/missions/:id',async(req,res,next)=>{try{res.json({ok:true,mission:await missionAdmin().saveMission(req.body,req.params.id)})}catch(e){missionError(res,next,e)}});
router.put('/rewards/login/:day',async(req,res,next)=>{try{res.json({ok:true,...await missionAdmin().saveLoginDay(req.params.day,req.body)})}catch(e){missionError(res,next,e)}});
router.delete('/rewards/login/:day',async(req,res,next)=>{try{res.json({ok:true,...await missionAdmin().resetLoginDay(req.params.day)})}catch(e){missionError(res,next,e)}});

// Gerenciamento de cosméticos: protegido pela mesma autenticação e Origin do Pegasus.
// Preço auditável de alteração de nickname, editável pelo Pegasus.
router.get('/nickname-price',async(_req,res,next)=>{try{res.json({diamonds:await require('../game/nickname-economy').getRenamePrice(pool)})}catch(e){next(e)}});
router.put('/nickname-price',async(req,res,next)=>{try{res.json({ok:true,diamonds:await require('../game/nickname-economy').setRenamePrice(pool,req.body?.diamonds)})}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}});
const cosmeticAdmin = () => require('../services/admin-cosmetics.service');
router.get('/cosmetics',async (_req,res,next)=>{try{res.json({items:await cosmeticAdmin().listItems(null,true)})}catch(e){next(e)}});
router.post('/cosmetics',async(req,res,next)=>{try{const item=await cosmeticAdmin().writeItem(req.body);res.status(201).json({ok:true,item})}catch(e){if(e.status)return res.status(e.status).json({error:e.message});if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Esta chave já existe.'});next(e)}});
router.put('/cosmetics/:key',async(req,res,next)=>{try{const item=await cosmeticAdmin().writeItem(req.body,req.params.key);res.json({ok:true,item})}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}});
router.delete('/cosmetics/:key',async(req,res,next)=>{try{res.json(await cosmeticAdmin().disableItem(req.params.key))}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}});
router.post('/cosmetics/image',express.raw({type:['image/png','image/jpeg','image/webp'],limit:'5mb'}),async(req,res,next)=>{
 try{const imageUrl=await cosmeticAdmin().storeCosmeticImage(req.body,String(req.headers['content-type']||'').split(';')[0].trim());res.status(201).json({imageUrl})}
 catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}
});

// Gestão de jogadores: todos os endpoints abaixo reutilizam autenticação, ACL e proteção de origem.
router.get('/players', async (req,res,next) => {
  try { res.json(await playerAdmin.listPlayers({q:req.query.q, page:req.query.page})); }
  catch(error) { if(error.status===400)return res.status(400).json({error:error.message}); next(error); }
});
// Cadastro administrativo: ACL, Origin e sessão do Pegasus já foram validados acima.
router.post('/players', async (req,res,next) => {
  try { res.status(201).json(await require('../services/admin-account-create.service').createAccount(req.user.id,req.body)); }
  catch(error){ if(error.status)return res.status(error.status).json({error:error.message}); next(error); }
});
router.get('/players/:id', async (req,res,next) => {
  try { res.json(await playerAdmin.getPlayerDetail(req.params.id)); }
  catch(error) { if([400,404].includes(error.status))return res.status(error.status).json({error:error.message}); next(error); }
});
router.post('/players/:id/resources', async (req,res,next) => {
  try { res.json(await playerAdmin.adjustPlayerResources(req.user.id,req.params.id,req.body)); }
  catch(error) { if([400,404,409].includes(error.status))return res.status(error.status).json({error:error.message}); next(error); }
});

// Somente reescreve o hash: nenhuma rota consulta ou retorna a senha antiga do jogador.
router.post('/players/:id/password', async (req,res,next) => {
  try {
    const result=await require('../services/password-security.service').adminSetPassword({
      actorId:req.user.id, targetId:req.params.id, adminPassword:req.body?.adminPassword,
      newPassword:req.body?.newPassword, reason:req.body?.reason
    });
    const io=req.app.get('io');
    if (io?.sockets?.sockets) {
      for (const socket of io.sockets.sockets.values()) {
        if (Number(socket.data?.userId)===result.playerId) socket.disconnect(true);
      }
    }
    res.json(result);
  }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error)}
});

router.get('/overview', async (req,res,next) => {
  try {
    const days = Number(req.query.days || 30);
    if (![7,30,90].includes(days)) return res.status(400).json({error:'Período inválido.'});
    const [users,duels,catalog,tournaments,store,topCards,topPacks,topPurchased,trend] = await Promise.all([
      pool.execute(`SELECT COUNT(*) AS total, SUM(created_at >= UTC_TIMESTAMP()-INTERVAL ? DAY) AS new_users,
        SUM(rating>=3501) AS high_ranked FROM users`, [days]),
      pool.execute(`SELECT COUNT(*) AS total, SUM(status='finished') AS completed,
        SUM(status='active') AS active, SUM(ranked=1 AND status='finished') AS ranked,
        SUM(created_at>=UTC_TIMESTAMP()-INTERVAL ? DAY) AS recent,
        SUM(status='finished' AND created_at>=UTC_TIMESTAMP()-INTERVAL ? DAY) AS recent_finished
        FROM duels`,[days,days]),
      pool.execute('SELECT COUNT(*) AS total, SUM(is_in_game=TRUE) AS active FROM cards'),
      pool.execute(`SELECT COUNT(*) AS total, SUM(status='scheduled') AS scheduled,
        SUM(status='live') AS live, SUM(status='completed') AS completed FROM tournaments`),
      pool.execute(`SELECT action_type,COUNT(*) AS transactions, COALESCE(SUM(quantity),0) AS units,
        COALESCE(SUM(GREATEST(-coin_delta,0)),0) AS gold_spent,
        COALESCE(SUM(GREATEST(-diamond_delta,0)),0) AS diamonds_spent,
        COALESCE(SUM(GREATEST(-tournament_chip_delta,0)),0) AS chips_spent
        FROM user_economy_log WHERE action_type IN ('pack_opening','single_card_purchase','structure_deck_purchase')
        AND created_at>=UTC_TIMESTAMP()-INTERVAL ? DAY GROUP BY action_type ORDER BY transactions DESC`,[days]),
      pool.execute(`SELECT c.id,c.name,c.image_url, COUNT(DISTINCT dc.deck_id) AS decks,
        SUM(dc.quantity) AS copies FROM deck_cards dc JOIN cards c ON c.id=dc.card_id
        WHERE c.is_in_game=TRUE GROUP BY c.id,c.name,c.image_url
        ORDER BY decks DESC,copies DESC,c.id LIMIT 12`),
      pool.execute(`SELECT p.name,p.slug,COUNT(*) AS purchases,
        COALESCE(SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(e.details,'$.packQuantity')) AS UNSIGNED)),0) AS packs,
        COALESCE(SUM(GREATEST(-e.coin_delta,0)),0) AS gold_spent
        FROM user_economy_log e JOIN card_packs p ON p.id=e.pack_id
        WHERE e.action_type='pack_opening' AND e.created_at>=UTC_TIMESTAMP()-INTERVAL ? DAY
        GROUP BY p.id,p.name,p.slug ORDER BY purchases DESC LIMIT 8`,[days]),
      pool.execute(`SELECT c.id,c.name,c.image_url,SUM(e.quantity) AS copies, COUNT(*) AS orders
        FROM user_economy_log e JOIN cards c ON c.id=e.card_id
        WHERE e.action_type='single_card_purchase' AND e.created_at>=UTC_TIMESTAMP()-INTERVAL ? DAY
        GROUP BY c.id,c.name,c.image_url ORDER BY copies DESC LIMIT 10`,[days]),
      pool.execute(`SELECT DATE_FORMAT(created_at,'%Y-%m-%d') AS day,COUNT(*) AS total,
        SUM(status='finished') AS finished FROM duels
        WHERE created_at>=UTC_TIMESTAMP()-INTERVAL ? DAY
        GROUP BY DATE_FORMAT(created_at,'%Y-%m-%d') ORDER BY day ASC`,[days])
    ]);
    const num = v => Number(v || 0);
    const metric = rows => Object.fromEntries(Object.entries(rows[0] || {}).map(([k,v])=>[k,num(v)]));
    res.json({generatedAt:new Date().toISOString(),periodDays:days,
      players:metric(users[0]), duels:metric(duels[0]), cards:metric(catalog[0]), tournaments:metric(tournaments[0]),
      sales:store[0].map(row => ({type:row.action_type, transactions:num(row.transactions),units:num(row.units),goldSpent:num(row.gold_spent),diamondsSpent:num(row.diamonds_spent),chipsSpent:num(row.chips_spent)})),
      topCards:topCards[0].map(row=>({id:num(row.id),name:row.name,imageUrl:row.image_url,decks:num(row.decks),copies:num(row.copies)})),
      topPacks:topPacks[0].map(row=>({name:row.name,slug:row.slug,purchases:num(row.purchases),packs:num(row.packs),goldSpent:num(row.gold_spent)})),
      topPurchased:topPurchased[0].map(row=>({id:num(row.id),name:row.name,imageUrl:row.image_url,copies:num(row.copies),orders:num(row.orders)})),
      duelTrend:trend[0].map(row=>({day:row.day,total:num(row.total),finished:num(row.finished)}))
    });
  } catch(error) { next(error); }
});

router.get('/banlist/cards',async (req,res,next) => {
  try {
    const q=String(req.query.q||'').trim(),page=Number(req.query.page||1);
    if (q.length>100 || !Number.isSafeInteger(page)||page<1||page>100000) return res.status(400).json({error:'Busca ou página inválida.'});
    const match=await cardSearchPredicate(q);
    const where=`c.is_in_game=TRUE AND ${match.sql}`;
    const args=match.params;
    const [[count]]=await pool.execute(`SELECT COUNT(*) AS total FROM cards c WHERE ${where}`,args);
    const [rows]=await pool.execute(`SELECT c.id,c.name,c.image_url,c.card_type,o.status AS custom_status
      FROM cards c LEFT JOIN admin_banlist_overrides o ON o.card_id=c.id
      WHERE ${where} ORDER BY c.name,c.id LIMIT 30 OFFSET ?`,[...args,(page-1)*30]);
    res.json({total:Number(count.total),page,limit:30, statuses:Object.keys(STATUS_META), cards:rows.map(row=>{
      const current=getCardBanlistInfo(row.id,row.name),original=getOriginalCardBanlistInfo(row.id,row.name);
      return {id:Number(row.id),name:row.name,type:row.card_type,imageUrl:row.image_url,status:current.status,originalStatus:original.status,customized:row.custom_status!=null,locked:Number(row.id)===61740673};
    })});
  } catch(error) {next(error);}
});
router.put('/banlist/cards/:id',async (req,res,next) => {
  try {
    const id=Number(req.params.id),status=req.body?.status;
    if (!Number.isSafeInteger(id)||id<=0||!STATUS_META[status]) return res.status(400).json({error:'Carta ou status inválido.'});
    if (id===61740673&&status!=='forbidden') return res.status(400).json({error:'Imperial Order é proibida por política do MetaDuel.'});
    const [cards]=await pool.execute('SELECT id FROM cards WHERE id=? AND is_in_game=TRUE',[id]);
    if (!cards.length) return res.status(404).json({error:'Carta não habilitada.'});
    await pool.execute(`INSERT INTO admin_banlist_overrides(card_id,status,changed_by) VALUES(?,?,?)
      ON DUPLICATE KEY UPDATE status=VALUES(status),changed_by=VALUES(changed_by)`,[id,status,req.user.id]);
    await refreshAdminBanlist(); res.json({ok:true,id,status});
  } catch(error) {next(error);}
});
router.delete('/banlist/cards/:id',async (req,res,next) => {
  try {
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<=0) return res.status(400).json({error:'Carta inválida.'});
    await pool.execute('DELETE FROM admin_banlist_overrides WHERE card_id=?',[id]);
    await refreshAdminBanlist();res.json({ok:true,id,restored:true});
  } catch(error) {next(error);}
});
// 0.16.160: configurações de imagem independentes da existência de eventos.
router.get('/tournaments/category-banners', async (_req,res,next) => {
  try { res.json({banners:await require('../services/tournament-category-banners-016160.service').listCategoryBanners()}); }
  catch(error){next(error);}
});
router.put('/tournaments/category-banners/:category', async(req,res,next) => {
  try {
    const svc=require('../services/tournament-category-banners-016160.service');
    const category=svc.assertCategory(req.params.category);
    const bannerUrl=req.body?.bannerUrl;
    if(bannerUrl!==null)svc.assertBanner(bannerUrl);
    res.json(await svc.saveCategoryBanner(category,bannerUrl,req.user.id));
  }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});

router.get('/tournaments/cards',async (_req,res,next) => { try {res.json({cards:await listPrizeCardOptions()});} catch(error) {next(error);} });
router.post('/tournaments/banner-upload', express.raw({type:['image/png','image/jpeg','image/webp'],limit:MAX_POSTER_BYTES}),async (req,res,next)=>{
  try { const bannerUrl=await storePoster(req.body,req.headers['content-type']?.split(';')[0]?.trim());
    res.status(201).json({bannerUrl}); } catch(error){next(error);}
});
// 0.16.155 — troféus individuais do pódio; upload seguro e atualização auditada.
router.post('/tournaments/trophy-upload',express.raw({type:['image/png','image/jpeg','image/webp'],limit:MAX_POSTER_BYTES}),async(req,res,next)=>{
  try {const url=await require('../services/tournament-trophies-016155.service').storeTournamentTrophy(req.body,String(req.headers['content-type']||'').split(';')[0].trim());
    res.status(201).json({imageUrl:url});}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.put('/tournaments/:id/trophies',async(req,res,next)=>{
  try {res.json(await require('../services/tournament-trophies-016155.service').updateTrophies(Number(req.params.id),req.body?.images,req.user.id));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
// Banner editável para torneios já publicados (inclusive em andamento).
router.put('/tournaments/:id/banner',async (req,res,next)=>{
  try {
    const id=Number(req.params.id),bannerUrl=String(req.body?.bannerUrl||'').trim();
    if(!Number.isSafeInteger(id)||id<=0) return res.status(400).json({error:'Torneio inválido.'});
    if(!/^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(bannerUrl))
      return res.status(400).json({error:'Banner inválido. Envie a imagem primeiro.'});
    const [changed]=await pool.execute('UPDATE tournaments SET banner_url=? WHERE id=?',[bannerUrl,id]);
    if(!changed.affectedRows) return res.status(404).json({error:'Torneio não encontrado.'});
    res.json({ok:true,id,bannerUrl});
  }catch(error){next(error);}
});
router.post('/tournaments',async (req,res,next)=>{
  try {
    const tournament=await createTournament(req.user.id,req.body||{});
    res.status(201).json({ok:true,tournamentId:tournament.id,message:'Torneio criado no painel administrativo.'});
  } catch(error) {next(error);}
});
// Administração do circuito: o painel aplica ACL e proteção de Origin antes dessas rotas.
const tournamentHubAdmin = () => require('../services/tournament-hub-016153.service');
router.put('/tournaments/:id', async (req,res,next) => {
  try {res.json(await tournamentHubAdmin().updateTournament(Number(req.params.id),req.body||{},req.user.id));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.post('/tournaments/:id/cancel', async (req,res,next) => {
  try {if(req.body?.confirmation!=='CANCELAR TORNEIO')return res.status(400).json({error:'Confirme o cancelamento do torneio.'});
    res.json(await tournamentHubAdmin().cancelTournament(Number(req.params.id),req.body?.reason,req.user.id));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.delete('/tournaments/:id', async(req,res,next)=>{
  try {if(req.body?.confirmation!=='EXCLUIR TORNEIO')return res.status(400).json({error:'Confirmação de exclusão obrigatória.'});
    res.json(await tournamentHubAdmin().deleteEmptyTournament(Number(req.params.id),req.user.id));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.delete('/tournaments/:id/participants/:userId', async (req,res,next) => {
  try {res.json(await tournamentHubAdmin().removeParticipant(Number(req.params.id),Number(req.params.userId),req.body?.reason,req.user.id));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.post('/tournaments/:id/matches/:matchId/result', async (req,res,next) => {
  try {if(req.body?.confirmation!=='CONFIRMAR RESULTADO')return res.status(400).json({error:'Confirmação de resultado obrigatória.'});
    res.json(await tournamentHubAdmin().adminMatchResult(Number(req.params.id),Number(req.params.matchId),Number(req.body?.winnerId),req.body?.forfeit,req.body?.reason,req.user.id));}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.get('/tournaments/:id/audit', async(req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'ID inválido.'});
    const [rows]=await pool.execute(`SELECT a.id,a.action_type AS actionType,a.reason,a.details_json AS details,
      DATE_FORMAT(a.created_at,'%Y-%m-%dT%H:%i:%sZ') AS createdAt,u.username AS actor
      FROM tournament_admin_actions a JOIN users u ON u.id=a.actor_id WHERE a.tournament_id=? ORDER BY a.id DESC LIMIT 80`,[id]);
    res.json({actions:rows});}catch(error){next(error);}
});
// A vitrine comercial é uma seleção explícita de até 12 cartas; acesso exclusivo do administrador.
router.get('/shop-featured', async (_req,res,next) => {
  try { res.json({ items: await listShopFeatured(), maxItems:12 }); } catch(error){ next(error); }
});
router.put('/shop-featured', async (req,res,next) => {
  try { await replaceShopFeatured(req.body?.cardIds, req.user.id); res.json({ ok:true, items:await listShopFeatured() }); }
  catch(error){ if(error.status===400) return res.status(400).json({error:error.message}); next(error); }
});
// Controle comercial: loja e packs, sem alterar o status jogável ou cartas adquiridas.
router.get('/shop-single-sales', async (req,res,next) => {
  try { await ensureShopSingleSaleControls(); const result=await listAdminSingleCardSales({
    query:req.query.q||'', status:req.query.status||'all', year:req.query.year||'all', page:Number(req.query.page||1)
  });result.cards=await commerce().priceDetailsForAdmin(result.cards);res.json(result); } catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
router.put('/shop-single-sales/:id', async (req,res,next) => {
  try {
    const result=await updateSingleCardSale(Number(req.params.id),req.body?.enabled,req.user.id);
    res.json({ok:true,...result});
  } catch(error){if([400,404].includes(error.status))return res.status(error.status).json({error:error.message});next(error);}
});
// Loja Diamantes: controle de publicação; não cancela pedidos já abertos nem webhooks.
router.get('/diamond-shop',async(_req,res,next)=>{
  try{res.json({enabled:await commerce().isDiamondShopEnabled(),packages:require('../game/diamond-tiers').DIAMOND_PACKAGES,
    checkoutConfigured:require('../services/mercadopago-diamonds.service').configured()});}catch(error){next(error);}
});
router.put('/diamond-shop',async(req,res,next)=>{
  try{res.json({ok:true,...await commerce().setDiamondShopEnabled(req.body?.enabled,req.user.id)});}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
// Valores personalizados são independentes do botão existente de habilitar/desabilitar.
router.put('/shop-single-sales/:id/prices',async(req,res,next)=>{
  try{res.json({ok:true,...await commerce().setSingleCardPrices(Number(req.params.id),req.body?.priceGold,req.body?.priceDiamonds,req.user.id)});}
  catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
// Administração dos Decks Estruturais: inclui os dois decks iniciais após a migração automática.
router.get('/shop-structures/cards',async (req,res,next)=>{
  try {const q=String(req.query.q||'').trim();if(!q||q.length>100)return res.status(400).json({error:'Informe um nome ou ID com até 100 caracteres.'});
    const match=await cardSearchPredicate(q,{alias:''});
    const [rows]=await pool.execute(`SELECT id,name,card_type AS type,frame_type AS frameType,image_url AS imageUrl
      FROM cards WHERE is_in_game=TRUE AND ${match.sql} ORDER BY name,id LIMIT 40`,match.params);
    res.json({cards:rows.map(row=>({...row,id:Number(row.id)}))});
  }catch(error){next(error);}
});
router.get('/shop-structures',async (_req,res,next)=>{
  try {await ensureGameCatalog(); res.json({decks:await listStructureDecks(true)});} catch(error) {next(error);}
});
router.post('/shop-structures',async (req,res,next)=>{
  try {await ensureGameCatalog();const id=await writeStructureDeck(req.body);res.status(201).json({ok:true,id});}
  catch(error) {if([400,404].includes(error.status)) return res.status(error.status).json({error:error.message});next(error);}
});
router.put('/shop-structures/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Identificador inválido.'});
    await writeStructureDeck(req.body,id);res.json({ok:true,id});}
  catch(error) {if([400,404].includes(error.status)) return res.status(error.status).json({error:error.message});next(error);}
});
router.delete('/shop-structures/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Identificador inválido.'});
    await deleteStructureDeck(id);res.json({ok:true,id});}
  catch(error) {if([400,404].includes(error.status)) return res.status(error.status).json({error:error.message});next(error);}
});
// Upload de artes dos Estruturais — com a mesma ACL e controle de Origin do Pegasus.
router.post('/shop-structures/media-upload/:kind',express.raw({type:['image/png','image/jpeg','image/webp'],limit:5*1024*1024}),async(req,res,next)=>{
  try{
    const kind=String(req.params.kind||'');
    if(!['cover','deckbox','sleeve'].includes(kind))return res.status(400).json({error:'Tipo de imagem inválido.'});
    const mime=String(req.headers['content-type']||'').split(';')[0].trim();
    const imageUrl=kind==='cover'
      ? await boosterUploader().storeBoosterCover(req.body,mime)
      : await cosmeticAdmin().storeCosmeticImage(req.body,mime);
    res.status(201).json({imageUrl});
  }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
// Editor de boosters: gerencia boosters oficiais e personalizados, sem alterar o motor de duelo.
router.get('/shop-packs',async (_req,res,next)=>{
  try {res.json({packs:await packEditor().listAdminPacks()});}catch(error){next(error);}
});
router.get('/shop-packs/cards',async (req,res,next)=>{
  try {res.json({cards:await packEditor().searchPackCards(req.query.q)});}
  catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
router.post('/shop-packs',async (req,res,next)=>{
  try {const id=await packEditor().writePack(req.body,req.user.id);res.status(201).json({ok:true,id});}
  catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
router.put('/shop-packs/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);await packEditor().writePack(req.body,req.user.id,id);res.json({ok:true,id});}
  catch(error){if([400,404].includes(error.status))return res.status(error.status).json({error:error.message});next(error);}
});
router.delete('/shop-packs/:id',async (req,res,next)=>{
  try {res.json({ok:true,...await packEditor().deletePack(Number(req.params.id))});}
  catch(error){if([400,404,409].includes(error.status))return res.status(error.status).json({error:error.message});next(error);}
});
router.post('/shop-packs/cover-upload',express.raw({type:['image/png','image/jpeg','image/webp'],limit:5*1024*1024}),async (req,res,next)=>{
  try {const imageUrl=await boosterUploader().storeBoosterCover(req.body,req.headers['content-type']?.split(';')[0]?.trim());
    res.status(201).json({imageUrl});}
  catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
// Capas dos cabeçalhos de seções. Mesma ACL e validação de Origin do Pegasus.
const sectionCoverEditor = () => require('../services/section-heroes.service');
router.get('/section-heroes',async (_req,res,next)=>{
  try {res.json({pages:sectionCoverEditor().PAGES,defaults:sectionCoverEditor().DEFAULTS,items:await sectionCoverEditor().listSectionHeroes(false)});}
  catch(error){next(error);}
});
router.put('/section-heroes/:page',async(req,res,next)=>{
  try {res.json({ok:true,item:await sectionCoverEditor().saveSectionHero(req.params.page,req.body)});}
  catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
router.delete('/section-heroes/:page',async(req,res,next)=>{
  try {res.json({ok:true,removed:await sectionCoverEditor().resetSectionHero(req.params.page)});}
  catch(error){if(error.status===400)return res.status(400).json({error:error.message});next(error);}
});
// Publicações editáveis: listagem administrativa inclui rascunhos.
router.get('/site-content',async (_req,res,next)=>{
  try {res.json({pages:SITE_PAGES,types:SITE_KINDS,items:await listSiteContent(false)});}
  catch(error){next(error);}
});
router.post('/site-content',async (req,res,next)=>{
  try {const id=await createSiteContent(req.body,req.user.id);res.status(201).json({ok:true,id});}
  catch(error){next(error);}
});
router.put('/site-content/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'ID inválido.'});
    const updated=await updateSiteContent(id,req.body);if(!updated)return res.status(404).json({error:'Publicação não encontrada.'});
    res.json({ok:true,id});}catch(error){next(error);}
});
router.delete('/site-content/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'ID inválido.'});
    const deleted=await deleteSiteContent(id);if(!deleted)return res.status(404).json({error:'Publicação não encontrada.'});
    res.json({ok:true,id});}catch(error){next(error);}
});
// Banners da vitrine principal: as mesmas restrições de autenticação e origem da Central Administrativa.
router.get('/home-banners',async (_req,res,next)=>{
  try {res.json({items:await listHomeBanners(false)});} catch(error){next(error);}
});
router.post('/home-banners',async (req,res,next)=>{
  try {const id=await createHomeBanner(req.body,req.user.id);res.status(201).json({ok:true,id});} catch(error){next(error);}
});
router.put('/home-banners/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'ID inválido.'});
    if(!await updateHomeBanner(id,req.body))return res.status(404).json({error:'Banner não encontrado.'});
    res.json({ok:true,id});}catch(error){next(error);}
});
router.delete('/home-banners/:id',async (req,res,next)=>{
  try {const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'ID inválido.'});
    if(!await deleteHomeBanner(id))return res.status(404).json({error:'Banner não encontrado.'});
    res.json({ok:true,id});}catch(error){next(error);}
});
// Só a conta administradora pode enviar imagens. Não aceitar SVG, HTML ou nomes informados pelo cliente.
const posterRaw=express.raw({type:['image/png','image/jpeg','image/webp'],limit:MAX_POSTER_BYTES});
router.post('/site-content/upload',posterRaw,async (req,res,next)=>{
  try {const imageUrl=await storePoster(req.body,req.headers['content-type']?.split(';')[0]?.trim());
    res.status(201).json({imageUrl});}catch(error){next(error);}
});
module.exports=router;
