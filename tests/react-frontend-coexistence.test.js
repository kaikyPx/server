'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  getFrontendIndexPath,
  getFrontendStaticDir
} = require('../src/config/react-frontend');

const root = path.resolve(__dirname, '..');

test('react-frontend: localiza frontend/dist/index.html quando compilado', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'metaduel-react-'));
  try {
    assert.equal(getFrontendIndexPath(tmpDir), null);
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><div id="root"></div>');
    assert.equal(getFrontendIndexPath(tmpDir), path.join(tmpDir, 'index.html'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('react-frontend: server.js serve apenas o frontend React sem depender de chave no .env e mantém CSP estrita', () => {
  const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(serverSource, /app\.get\('\/react-health'/);
  assert.match(serverSource, /app\.get\('\/api\/legal\/meta'/);
  assert.match(serverSource, /frontendAssetsDirectory/);
  assert.match(serverSource, /sendReactApp/);
  assert.doesNotMatch(serverSource, /REACT_ENABLED_ROUTES/);
  assert.doesNotMatch(serverSource, /sendFrontendOrLegacy/);
  assert.match(serverSource, /scriptSrc: \["'self'"\]/);
  assert.doesNotMatch(serverSource, /'unsafe-inline'/);
  assert.doesNotMatch(serverSource, /'unsafe-eval'/);
});

test('react-frontend: assets e CSS ativos residem em frontend/public e legado foi removido de public/', () => {
  assert.ok(fs.existsSync(path.join(root, 'frontend', 'public', 'assets', 'metaduel-emblem.svg')));
  assert.ok(fs.existsSync(path.join(root, 'frontend', 'public', 'css', 'login.css')));
  assert.ok(fs.existsSync(path.join(root, 'frontend', 'public', 'css', 'metaduel-base-016128.css')));
  assert.ok(fs.existsSync(getFrontendStaticDir('css')));
  assert.ok(fs.existsSync(getFrontendStaticDir('assets')));
  assert.equal(fs.existsSync(path.join(root, 'public', 'index.html')), false);
  assert.equal(fs.existsSync(path.join(root, 'public', 'login.html')), false);
  assert.equal(fs.existsSync(path.join(root, 'public', 'admin.html')), false);
  assert.equal(fs.existsSync(path.join(root, 'public', 'js')), false);
  assert.equal(fs.existsSync(path.join(root, 'public', 'css')), false);
});

test('react-frontend: legal-documents.service expõe metadados públicos sanitizados', () => {
  const legal = require('../src/services/legal-documents.service');
  const meta = legal.getPublicMeta({
    LEGAL_OPERATOR_NAME: 'MetaDuel Studio',
    LEGAL_OPERATOR_DOCUMENT: '00.000.000/0001-00',
    LEGAL_PRIVACY_CONTACT_EMAIL: 'privacidade@metaduel.com'
  });
  assert.equal(meta.operatorName, 'MetaDuel Studio');
  assert.equal(meta.operatorDocument, '00.000.000/0001-00');
  assert.equal(meta.privacyContactEmail, 'privacidade@metaduel.com');
  assert.equal(meta.termsVersion, legal.TERMS_VERSION);

  const invalidEmailMeta = legal.getPublicMeta({ LEGAL_PRIVACY_CONTACT_EMAIL: '<script>' });
  assert.equal(invalidEmailMeta.privacyContactEmail, null);
});
