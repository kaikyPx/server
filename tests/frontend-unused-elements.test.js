'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../frontend');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const board = read('src/features/duel/components/DuelBoardView.tsx');
const shell = read('src/app/layouts/GameShellLayout.tsx');
test('shell: elementos ocultos não montados, logo principal preservado', () => {
  assert.doesNotMatch(shell, /className="ambient ambient-[ab]"|className="brand-emblem"/);
  assert.match(shell, /className="brand-logo md-sidebar-brand-logo"/);
  assert.match(shell, /metaduel-logo-prata-transparente\.png/);
  assert.match(shell, /<Outlet\s*\/>/);
});
test('perfil mobile: consulta exclusiva da navegação não roda na arena', () => {
  assert.match(shell, /enabled: Boolean\(user\?\.id\) && isMobilePortrait && !isInDuelArena/);
  assert.match(shell, /<MobileBottomNav/);
  assert.match(shell, /startAppearanceSync\(\)/);
});
test('arena compacta: não monta painel oculto; desktop conserva o painel', () => {
  assert.match(board, /\(orientation: landscape\) and \(max-width: 1100px\) and \(max-height: 500px\), \(orientation: portrait\) and \(max-width: 767px\)/);
  for (const name of ['duel-mobile-landscape-016187.css','duel-mobile-portrait-016190.css']) assert.match(read('public/css/'+name), /\.duel-bottom-grid\s*\{\s*display:\s*none\s*!important/);
  assert.match(board, /\{!isPhoneLayout \? \(\s*<DuelBottomPanels[^>]+\/>\s*\) : null\}/);
  assert.match(board, /<DuelSettingsMenu/);
  assert.match(board, /<DuelClockBadge\s*\/>/);
  assert.match(board, /<DuelTargetArrows\s*\/>/);
});
test('cenários: apenas camada ativa é montada; single/split preservados', () => {
  assert.match(board, /sceneCount === 2 \? 'split' : sceneCount === 1 \? 'single' : 'none'/);
  assert.match(board, /\{sceneCount > 0 \? \(\s*<div id="md-field-scene-art"/);
  for (const [side, scene] of [['own','ownScene'],['opponent','opponentScene']]) assert.ok(board.includes(`{${scene} ? <div className="md-field-scene-layer" data-side="${side}" data-scene={${scene}} /> : null}`));
  assert.match(board, /data-md-field-background=\{sceneMode\}/);
  assert.match(board, /<DuelPlaymatSurfaces/);
});
test('favicon local leve: PNG 64x64, menos de 16 KiB; original preservado', () => {
  assert.match(read('index.html'), /type="image\/png" sizes="64x64" href="\/assets\/metaduel-favicon-64\.png"/);
  const png = fs.readFileSync(path.join(root,'public/assets/metaduel-favicon-64.png'));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),64); assert.equal(png.readUInt32BE(20),64);
  assert.ok(png.length < 16384);
  assert.ok(fs.existsSync(path.join(root,'public/assets/metaduel-emblem.svg')));
});
