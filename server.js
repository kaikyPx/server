require('dotenv').config();
// Impede reinício durante a manutenção offline de lançamento.
if (require('node:fs').existsSync(require('node:path').join(__dirname,'.launch-reset.lock'))) {
  console.error('Manutenção de lançamento em andamento; servidor não iniciado.');
  process.exit(1);
}

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { version: APP_VERSION } = require('./package.json');
const { getLanIPv4Addresses, normalizeConfiguredOrigins, isAllowedClientOrigin, isLanHostHeader } = require('./src/config/network');
const {
  frontendAssetsDirectory,
  frontendDistDirectory,
  frontendPublicDirectory,
  getFrontendIndexPath,
  getFrontendStaticDir
} = require('./src/config/react-frontend');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { Server } = require('socket.io');
const { checkDatabase, pool } = require('./src/config/database');
const cardsRouter = require('./src/routes/cards.routes');
const authRouter = require('./src/routes/auth.routes');
const decksRouter = require('./src/routes/decks.routes');
const collectionRouter = require('./src/routes/collection.routes');
const shopRouter = require('./src/routes/shop.routes');
const diamondTopupsRouter = require('./src/routes/diamond-topups.routes');
const socialChatRouter = require('./src/routes/social-chat.routes');
const cosmeticsRouter = require('./src/routes/cosmetics.routes');
const dailyRewardsRouter = require('./src/routes/daily-rewards.routes');
const missionsRouter = require('./src/routes/missions.routes');
const rankingRouter = require('./src/routes/ranking.routes');
const competitiveRouter = require('./src/routes/competitive.routes');
const duelLobbyRouter = require('./src/routes/duel-lobby.routes');
const profilesRouter = require('./src/routes/profiles.routes');
const profileShowcaseRouter = require('./src/routes/profile-showcase.routes');
const tournamentsRouter = require('./src/routes/tournaments.routes');
const clansRouter = require('./src/routes/clans.routes');
const homeRouter = require('./src/routes/home.routes');
const raritiesRouter = require('./src/routes/rarities.routes');
const adminRouter = require('./src/routes/admin.routes');
const { ensureAdminBanlist } = require('./src/services/admin-banlist.service');
const { ensureSiteContent } = require('./src/services/site-content.service');
const { ensureHomeBanners } = require('./src/services/home-banners.service');
const { isRarityAdmin } = require('./src/services/card-rarity-admin.service');
const tournamentService = require('./src/services/tournament.service');
const { registerDuelSocketHandlers, launchTournamentMatch } = require('./src/sockets/duel.socket');
const { getSessionClaims } = require('./src/middleware/auth');
const { ensureGameCatalog } = require('./src/services/game-catalog.service');
const { ensureStoreCatalog } = require('./src/services/shop.service');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.warn('AVISO: defina JWT_SECRET no arquivo .env com pelo menos 32 caracteres antes de usar autenticação.');
}

const app = express();
app.disable('x-powered-by');
app.disable('etag'); // Não publicar fingerprints de versão de respostas dinâmicas.
// Confie no proxy somente quando ele estiver na própria máquina (Nginx).
app.set('trust proxy', 'loopback');

const uploadsDirectory = path.join(__dirname, 'public', 'uploads');
const requiredFrontendFiles = [
  'index.html',
  'css/login.css',
  'css/metaduel-base-016128.css',
  'css/metaduel-extended-016128.css',
  'assets/metaduel-logo.svg',
  'assets/metaduel-emblem.svg'
];
function getFrontendAssetStatus() {
  return Object.fromEntries(requiredFrontendFiles.map(file => [
    `/${file.replace(/\\/g, '/')}`,
    fs.existsSync(path.join(frontendDistDirectory, file)) || fs.existsSync(path.join(frontendPublicDirectory, file))
  ]));
}

const securityDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", 'https://fonts.googleapis.com'],
  // O Deck Lab cria previews PNG locais usando URL.createObjectURL(blob).
  // Autorizar blob: apenas em imagens mantém scripts e conexões restritos.
  imgSrc: ["'self'", 'data:', 'blob:', 'https://images.ygoprodeck.com'],
  connectSrc: ["'self'", 'ws:', 'wss:'],
  fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
  objectSrc: ["'none'"]
};

// Helmet inclui upgrade-insecure-requests em sua política padrão. Em uma LAN
// HTTP isso força CSS, JS e imagens para https://, quebrando todos os assets
// porque o servidor local não termina TLS.
const secureWebHelmet = helmet({
  contentSecurityPolicy: {
    directives: {
      ...securityDirectives,
      ...(process.env.NODE_ENV === 'production' ? { upgradeInsecureRequests: [] } : {})
    }
  }
});
const lanWebHelmet = helmet({
  contentSecurityPolicy: {
    directives: {
      ...securityDirectives,
      upgradeInsecureRequests: null
    }
  },
  crossOriginOpenerPolicy: false,
  originAgentCluster: false,
  hsts: false
});
app.use((req, res, next) => {
  const isLanRequest = process.env.LAN_MODE === '1' || isLanHostHeader(req.headers.host);
  return (isLanRequest ? lanWebHelmet : secureWebHelmet)(req, res, next);
});

// CSS consolidado pré-comprimido (servido a partir de frontend/dist/css ou frontend/public/css).
const precompressedCss = Object.freeze({
  '/css/metaduel-base-016128.css': 'metaduel-base-016128.css',
  '/css/metaduel-extended-016128.css': 'metaduel-extended-016128.css'
});
app.get(Object.keys(precompressedCss), (req, res, next) => {
  if (!/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) return next();
  const fileName = precompressedCss[req.path];
  if (!fileName) return next();
  const cssDir = getFrontendStaticDir('css');
  const original = path.join(cssDir, fileName);
  const compressed = `${original}.gz`;
  try {
    const baseInfo = fs.statSync(original);
    const gzipInfo = fs.statSync(compressed);
    if (gzipInfo.mtimeMs + 1000 < baseInfo.mtimeMs) return next();
  } catch (_) { return next(); }
  res.set('Content-Type', 'text/css; charset=UTF-8');
  res.set('Content-Encoding', 'gzip');
  res.set('Vary', 'Accept-Encoding');
  res.set('Cache-Control', 'public, max-age=3600');
  return res.sendFile(compressed, { etag: true }, error => { if (error && !require('./src/services/http-abort').isCanceledFileTransfer(error)) next(error); });
});

const publicStaticOptions = {
  index: false,
  fallthrough: true,
  setHeaders(res, filePath) {
    if (/\.(?:css|js|svg|png|jpe?g|webp|woff2?)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
    }
  }
};

// Assets estáticos do frontend React (dist/ + fallback public/ para desenvolvimento)
app.use('/react-assets', express.static(frontendAssetsDirectory, {
  index: false,
  fallthrough: true,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}));
app.use('/css', express.static(path.join(frontendDistDirectory, 'css'), publicStaticOptions));
app.use('/css', express.static(path.join(frontendPublicDirectory, 'css'), publicStaticOptions));
app.use('/assets', express.static(path.join(frontendDistDirectory, 'assets'), publicStaticOptions));
app.use('/assets', express.static(path.join(frontendPublicDirectory, 'assets'), publicStaticOptions));

// Uploads públicos: somente mídia. Bloqueia .env, backups, dumps, logs e scripts.
app.use('/uploads', (req, res, next) => {
  const requested = decodeURIComponent(req.path || '');
  if (!/\.(?:png|jpe?g|webp|gif|avif|svg)$/i.test(requested) || /(?:^|\/)[.]/.test(requested)) {
    return res.status(404).type('text/plain').send('Recurso não encontrado.');
  }
  if (/\.svg$/i.test(requested)) {
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }
  res.setHeader('Cache-Control', 'public, max-age=300');
  return next();
});
app.use('/uploads', express.static(uploadsDirectory, { ...publicStaticOptions, setHeaders(res) { res.setHeader('Cache-Control', 'public, max-age=300'); } }));

const configuredClientOrigins = normalizeConfiguredOrigins(process.env.CLIENT_ORIGIN || 'http://localhost:3000');
function allowClientOrigin(origin, callback) {
  if (isAllowedClientOrigin(origin, configuredClientOrigins)) return callback(null, true);
  return callback(new Error('Origem não autorizada. Use o endereço local exibido pelo servidor ou configure CLIENT_ORIGIN.'));
}
app.use(cors({ origin: allowClientOrigin }));
app.use(express.json({ limit: '1mb' }));
const port = Number(process.env.PORT || 3000);
const host = String(process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';

async function hasValidWebSession(req) {
  let session;
  try { session = getSessionClaims(req); }
  catch (_error) { return false; }
  if (!session) return false;
  return require('./src/services/password-security.service').isSessionCurrent(session.claims);
}
function sendNoStore(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Cookie');
}
function sendReactApp(res, next) {
  const reactIndex = getFrontendIndexPath();
  if (!reactIndex) {
    return res.status(503).type('text/plain').send('Frontend React não compilado. Execute `npm run build:frontend`.');
  }
  return res.sendFile(reactIndex, error => { if (error && !require('./src/services/http-abort').isCanceledFileTransfer(error)) next(error); });
}

// Diagnóstico de desenvolvimento desativado: nunca servir esta página publicamente.
app.get('/react-health', (_req, res) => {
  sendNoStore(res);
  return res.status(404).type('text/plain').send('Página não encontrada.');
});

// Documentos legais abertos mesmo sem sessão.
const legalDocuments = require('./src/services/legal-documents.service');
for (const route of Object.keys(legalDocuments.DOCUMENTS)) {
  app.get(route, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    return sendReactApp(res, next);
  });
  app.get(`${route}.html`, (_req, res) => res.redirect(302, route));
}
app.get('/login.html', (_req, res) => res.redirect(302, '/login'));
app.get('/login', (_req, res, next) => {
  sendNoStore(res);
  return sendReactApp(res, next);
});
app.get('/', async (req, res, next) => {
  try {
    if (!await hasValidWebSession(req)) return res.redirect(302, '/login');
    sendNoStore(res);
    return sendReactApp(res, next);
  } catch (error) { return next(error); }
});
app.get(['/admin', '/admin.html'], (_req, res) => res.status(404).type('text/plain').send('Página não encontrada.'));
app.get('/pegasus', async (req, res, next) => {
  let session;
  try { session = getSessionClaims(req); } catch (_error) { return res.redirect(302, '/login'); }
  try {
    if (!session || !await require('./src/services/password-security.service').isSessionCurrent(session.claims)) return res.redirect(302, '/login');
    if (!isRarityAdmin(Number(session.claims.sub))) return res.status(403).type('text/plain').send('Acesso restrito ao administrador.');
    sendNoStore(res);
    return sendReactApp(res, next);
  } catch (error) { return next(error); }
});
app.get('/raridades', async (req, res, next) => {
  let session;
  try { session = getSessionClaims(req); } catch (_error) { return res.redirect(302, '/login'); }
  try {
    if (!session || !await require('./src/services/password-security.service').isSessionCurrent(session.claims)) return res.redirect(302, '/login');
    if (!isRarityAdmin(Number(session.claims.sub))) return res.status(403).type('text/plain').send('Área exclusiva do administrador de raridades. Configure RARITY_ADMIN_USER_ID.');
    sendNoStore(res);
    return sendReactApp(res, next);
  } catch (error) { return next(error); }
});
app.get('/index.html', (_req, res) => res.redirect(302, '/'));

// A API pública não expõe mapa de rotas, tecnologias, versões nem endereços internos.
app.get('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.get('/api/legal/meta', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=600');
  return res.json(legalDocuments.getPublicMeta());
});

async function requireDiagnosticsAdmin(req, res, next) {
  try {
    const session = getSessionClaims(req);
    if (!session || !await require('./src/services/password-security.service').isSessionCurrent(session.claims)) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }
    if (!isRarityAdmin(Number(session.claims.sub))) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return next();
  } catch (_error) { return res.status(404).json({ error: 'Rota não encontrada.' }); }
}
app.get('/health/assets', requireDiagnosticsAdmin, (_req, res) => {
  const assets = getFrontendAssetStatus();
  const missing = Object.entries(assets).filter(([, exists]) => !exists).map(([url]) => url);
  res.status(missing.length ? 503 : 200).json({
    ok: missing.length === 0, service: 'metaduel-static-assets', version: APP_VERSION,
    frontendAssets: assets, missing, socketIoClient: '/socket.io/socket.io.js'
  });
});
app.get('/health/security', requireDiagnosticsAdmin, (req, res) => {
  const csp = String(res.getHeader('Content-Security-Policy') || '');
  res.json({
    ok: true,
    host: req.headers.host || null,
    lanHttp: process.env.LAN_MODE === '1' || isLanHostHeader(req.headers.host),
    upgradeInsecureRequests: /(?:^|;\s*)upgrade-insecure-requests(?:;|$)/i.test(csp),
    crossOriginOpenerPolicy: res.getHeader('Cross-Origin-Opener-Policy') || null,
    originAgentCluster: res.getHeader('Origin-Agent-Cluster') || null,
    strictTransportSecurity: res.getHeader('Strict-Transport-Security') || null
  });
});
app.get('/health', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await checkDatabase();
    return res.status(200).json({ ok: true, service: 'metaduel' });
  } catch (_error) {
    return res.status(503).json({ ok: false, service: 'metaduel' });
  }
});

app.use('/api/rarities', raritiesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/cards', cardsRouter);
app.use('/api/auth', authRouter);
app.get('/api/deck-share-art/:id', require('./src/services/deck-share-art.service').sendDeckShareCardArt);
app.use('/api/decks', decksRouter);
app.use('/api/collection', collectionRouter);
app.use('/api/diamond-topups', diamondTopupsRouter);
app.use('/api/shop', shopRouter);
app.use('/api/chat', socialChatRouter);
app.use('/api/cosmetics', cosmeticsRouter);
app.use('/api/daily-rewards', dailyRewardsRouter);
app.use('/api/missions', missionsRouter);
app.use('/api/battle-pass', require('./src/routes/battle-pass.routes'));
app.use('/api/reward-mail', require('./src/routes/reward-mail.routes'));
app.use('/api/ranking', rankingRouter);
app.use('/api/pantheon', require('./src/routes/pantheon.routes'));
app.use('/api/competitive', competitiveRouter);
app.get('/api/duel/health', (_req,res)=>{try{const ready=require('./engine/ocgcore/driver').health().ready;res.status(ready?200:503).json({ready});}catch{res.status(503).json({ready:false});}});
app.use('/api/duel-lobby', duelLobbyRouter);
app.use('/api/profiles', require('./src/routes/profile-identity.routes'));
app.use('/api/profiles', profilesRouter);
app.use('/api/profile-showcase', profileShowcaseRouter);
app.use('/api/tournaments', tournamentsRouter);
app.use('/api/clans', clansRouter);
app.use('/api/clan-center', require('./src/routes/clan-center.routes'));
app.use('/api/home', homeRouter);

// Asset inexistente retorna 404 real, nunca HTML.
app.use(['/css', '/js', '/assets', '/react-assets', '/uploads'], (_req, res) => {
  res.status(404).type('text/plain').send('Recurso não encontrado.');
});
app.get('*', async (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
    return res.status(404).json({ error: 'Rota não encontrada.' });
  }
  try {
    if (!await hasValidWebSession(req)) return res.redirect(302, '/login');
    sendNoStore(res);
    return sendReactApp(res, next);
  } catch (error) { return next(error); }
});

app.use((err, _req, res, _next) => {
  if (require('./src/services/http-abort').isCanceledHttpRequest(err, _req, res)) return;
  console.error('[API]', err);
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
  const publicStatus = status >= 500 ? (status === 503 ? 503 : 500) : status;
  try { require('./src/services/pegasus-error-monitor-016136').record(publicStatus, _req); } catch (_) { /* telemetria nunca bloqueia API */ }
  const safeClientMessages = {
    400: 'Solicitação inválida.', 401: 'Autenticação necessária.',
    403: 'Acesso não autorizado.', 404: 'Rota não encontrada.',
    405: 'Operação não permitida.', 409: 'Operação não concluída.',
    413: 'Arquivo ou solicitação muito grande.', 429: 'Muitas tentativas. Tente novamente mais tarde.',
    500: 'Não foi possível concluir a operação.', 503: 'Serviço temporariamente indisponível.'
  };
  if (res.destroyed || _req.socket?.destroyed) return;
  if (res.headersSent) return _next(err);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(publicStatus).json({ error: safeClientMessages[publicStatus] || 'Não foi possível concluir a operação.' });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: allowClientOrigin, methods: ['GET', 'POST', 'PUT', 'DELETE'] }
});
app.set('io', io);
registerDuelSocketHandlers(io);
require('./src/services/chat-realtime.service').registerChatSocketHandlers(io);
tournamentService.setTournamentBroadcaster(tournamentId => {
  io.to('tournaments:public').emit('tournament:update', { tournamentId, at: new Date().toISOString() });
});

server.listen(port, host, async () => {
  const chatRealtime = require('./src/services/chat-realtime.service');
  require('./src/services/chat-retention.service').startChatRetention({
    db: pool, notify: () => chatRealtime.notifyHistoryChanged(io)
  });
  console.log(`MetaDuel v${APP_VERSION} iniciado na porta ${port} (host: ${host}).`);
  const assetStatus = getFrontendAssetStatus();
  const missingAssets = Object.entries(assetStatus).filter(([, exists]) => !exists).map(([url]) => url);
  console.log(`[FRONTEND] ${Object.keys(assetStatus).length - missingAssets.length}/${Object.keys(assetStatus).length} arquivos essenciais do React prontos.`);
  if (missingAssets.length) console.error(`[FRONTEND] Arquivos ausentes: ${missingAssets.join(', ')} (execute npm run build:frontend).`);
  if (process.env.LAN_MODE === '1') console.log('Modo LAN ativo: HTTP local e cookies compatíveis com dispositivos da sub-rede. Não encaminhe esta porta para a internet.');
  console.log(`Acesso neste computador: http://localhost:${port}`);
  if (host === '0.0.0.0' || host === '::') {
    const lanAddresses = getLanIPv4Addresses();
    if (lanAddresses.length) {
      console.log('Acesso pela rede local (use um destes endereços nos outros dispositivos):');
      for (const address of lanAddresses) console.log(`  http://${address}:${port}`);
    } else {
      console.log('Nenhum endereço IPv4 privado foi detectado. Confira se o computador está conectado à rede.');
    }
  } else {
    console.log('AVISO: HOST não está em 0.0.0.0; outros dispositivos da rede podem não conseguir acessar o jogo.');
  }
  try {
    await checkDatabase();
    console.log('MySQL: conectado.');
    await require('./src/services/ranked-bot.service').initialize();
    await ensureGameCatalog();
    await ensureAdminBanlist();
    await ensureSiteContent();
    await ensureHomeBanners();
    await require('./src/services/shop-single-sale.service').ensureShopSingleSaleControls();
    await ensureStoreCatalog();
    await require('./src/services/mercadopago-diamonds.service').ensurePaymentsTable();
    await require('./src/services/economy-security-016132.service').ensureEconomySecurity();
    require('./src/services/pantheon.service').start({db:pool,notify:userId=>io.to(chatRealtime.userRoom(userId)).emit('reward-mail:new',{})});
    require('./src/services/secret-missions.service').start({db:pool,notify:({userId})=>io.to(chatRealtime.userRoom(userId)).emit('reward-mail:new',{})});
    const diamondPayments = require('./src/services/mercadopago-diamonds.service');
    if (diamondPayments.configured()) {
      const reconcileDiamonds = () => diamondPayments.reconcileAllOrders()
        .catch(error => console.error('[DIAMANTES] Reconciliação:', error.message));
      void reconcileDiamonds();
      const paymentsTimer = setInterval(reconcileDiamonds, 90 * 1000);
      paymentsTimer.unref?.();
    }
    const seasonalScheduler = () => require('./src/services/competitive-seasons-016141.service').autoFinishExpired()
      .then(result => { if (result?.ok) console.log('[TEMPORADAS] Encerramento e prêmios confirmados:', result.seasonId, result.awarded); })
      .catch(error => console.error('[TEMPORADAS] Falha ao finalizar temporada:', error.message));
    void seasonalScheduler();
    const seasonTimer = setInterval(seasonalScheduler, 120000); seasonTimer.unref?.();
    await tournamentService.runTournamentScheduler(io, launchTournamentMatch).catch(error => console.error('Scheduler de torneios:', error.message));
    const tournamentTimer = setInterval(() => {
      tournamentService.runTournamentScheduler(io, launchTournamentMatch).catch(error => console.error('Scheduler de torneios:', error.message));
    }, 5000);
    tournamentTimer.unref?.();
  } catch (error) {
    console.error('MySQL/catálogo/loja indisponível. Confira a configuração do banco e as migrações:', error.message);
  }
});
