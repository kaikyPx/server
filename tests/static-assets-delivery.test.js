'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('server.js');

test('recursos que o diagnóstico exige existem no pacote do frontend (public/ do Vite)', () => {
  const list = server.match(/const requiredFrontendFiles = \[([\s\S]*?)\];/);
  assert.ok(list, 'lista requiredFrontendFiles deve existir');
  const files = [...list[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(files.includes('assets/metaduel-logo.svg'));
  for (const file of files) {
    // index.html é gerado pelo build (frontend/dist); o resto é servido de frontend/public
    if (file === 'index.html') { assert.ok(fs.existsSync(path.join(root, 'frontend/index.html'))); continue; }
    assert.ok(fs.existsSync(path.join(root, 'frontend/public', file)), `recurso ausente: ${file}`);
  }
  // o favicon que o index.html do React referencia também é servido localmente
  const html = read('frontend/index.html');
  for (const match of html.matchAll(/(?:href|src)="(\/assets\/[^"?#]+)"/g)) {
    assert.ok(fs.existsSync(path.join(root, 'frontend/public', match[1])), `index.html: recurso ausente ${match[1]}`);
  }
});

test('Express publica CSS, assets do React e uploads antes de CORS, APIs e autenticação', () => {
  const staticPosition = server.indexOf("app.use('/react-assets', express.static(frontendAssetsDirectory");
  const corsPosition = server.indexOf('app.use(cors({ origin: allowClientOrigin }))');
  const loginRoutePosition = server.indexOf("app.get('/login'");
  assert.ok(staticPosition >= 0, 'middleware de arquivos estáticos deve existir');
  assert.ok(staticPosition < corsPosition, 'arquivos devem ser entregues antes do CORS global');
  assert.ok(staticPosition < loginRoutePosition, 'arquivos devem ser entregues antes das rotas de autenticação');
  // build (dist) primeiro, com fallback para frontend/public em desenvolvimento
  for (const dir of ['css', 'assets']) {
    const dist = server.indexOf(`app.use('/${dir}', express.static(path.join(frontendDistDirectory, '${dir}'), publicStaticOptions))`);
    const pub = server.indexOf(`app.use('/${dir}', express.static(path.join(frontendPublicDirectory, '${dir}'), publicStaticOptions))`);
    assert.ok(dist >= 0 && pub > dist, `/${dir}: dist antes de public`);
    assert.ok(pub < corsPosition);
  }
  assert.match(server, /fallthrough: true/);
  assert.match(server, /app\.use\('\/uploads', express\.static\(uploadsDirectory/);
  assert.match(server, /Cache-Control', 'public, max-age=3600, must-revalidate'/);
  assert.match(server, /Cache-Control', 'public, max-age=31536000, immutable'/);
  assert.match(server, /app\.get\('\/index\.html'/, 'index.html deve continuar protegido pela rota de sessão');
  assert.ok(server.indexOf("app.get('/index.html'") > staticPosition);
});

test('uploads só entregam mídia e SVG enviado roda isolado', () => {
  const guard = server.slice(server.indexOf("app.use('/uploads', (req, res, next) => {"), server.indexOf("app.use('/uploads', express.static"));
  assert.match(guard, /\.\(\?:png\|jpe\?g\|webp\|gif\|avif\|svg\)\$/);
  assert.match(guard, /status\(404\)\.type\('text\/plain'\)/);
  assert.match(guard, /Content-Security-Policy', 'sandbox'/);
  assert.match(guard, /X-Content-Type-Options', 'nosniff'/);
});

test('assets inexistentes retornam 404 sem redirecionar para o HTML de login', () => {
  const fallback = server.indexOf("app.use(['/css', '/js', '/assets', '/react-assets', '/uploads'], (_req, res) => {");
  assert.ok(fallback >= 0, '404 de asset deve existir');
  assert.ok(fallback < server.indexOf("app.get('*'"), '404 de asset vem antes do fallback do React');
  assert.match(server.slice(fallback, fallback + 200), /status\(404\)\.type\('text\/plain'\)/);
  assert.doesNotMatch(server.slice(fallback, fallback + 200), /redirect\(302, '\/login'\)/);
});

test('diagnóstico de assets só responde ao administrador autenticado, sem MySQL', () => {
  assert.match(server, /app\.get\('\/health\/assets', requireDiagnosticsAdmin/);
  const handler = server.slice(server.indexOf("app.get('/health/assets'"), server.indexOf("app.get('/health/security'"));
  assert.match(handler, /getFrontendAssetStatus\(\)/);
  assert.match(handler, /service: 'metaduel-static-assets', version: APP_VERSION/);
  assert.doesNotMatch(handler, /pool|checkDatabase/);
});
