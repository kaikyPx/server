'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {stripTypeScriptTypes} = require('node:module');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const front = 'frontend/src/features/duel/';
const moduleSource = stripTypeScriptTypes(read(front+'utils/arenaVisualPreference.ts'));
const prefs = import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
test('mobile: padrão visual ligado; desktop preserva preferências e acessibilidade', async()=>{
  const m = await prefs;
  assert.equal(m.defaultLowFx(true,null,false,false),false);
  assert.equal(m.defaultLowFx(false,null,false,false),false);
  assert.equal(m.defaultLowFx(false,null,true,false),true);
  assert.equal(m.defaultLowFx(false,null,false,true),true);
  for (const mobile of [true,false]) {
    assert.equal(m.defaultLowFx(mobile,'on',false,false),false);
    assert.equal(m.defaultLowFx(mobile,'off',false,false),true);
  }
  assert.notEqual(m.visualPreferenceKey(true),m.visualPreferenceKey(false));
  assert.equal(m.visualPreferenceKey(false),'metaduel:arena-visual-effects:v1');
  const store=read(front+'store/duel.store.ts');
  assert.match(store,/const mobileVisualProfile = isMobileArenaDevice\(\)/);
  assert.match(store,/localStorage\.setItem\(VISUAL_FX_STORAGE_KEY, lowFx \? 'off' : 'on'\)/);
});
test('modo leve não mede zonas, não mantém faxineiro e reinicia snapshot ao religar efeitos',()=>{
  const motion=read(front+'components/DuelCardMotion.tsx');
  assert.match(motion,/if \(!motionAllowed\(lowFxRef.current\)\) \{\s*snapRef.current = null;\s*return;\s*\}/);
  assert.match(motion,/\}, \[duelState, lowFx\]\);/);
  assert.match(motion,/if \(lowFx\) return;\s*const id = window.setInterval/);
  assert.match(motion,/pendingRef.current = null;\s*snapRef.current = null;\s*clearAim\(\)/);
  assert.match(motion,/getAnimations\?\.\(\{ subtree: true \}\)\?\.forEach\(animation => animation.cancel\(\)\)/);
  assert.match(motion,/querySelectorAll<HTMLElement>\('\[data-md-motion\]'\)\.forEach\(showReal\)/);
});
test('seleções: uma consulta de nomes, carregamento tardio e sem clonar catálogo por carta declarada',()=>{
  const src=read(front+'ocgcore/PromptPanel.tsx');
  assert.equal((src.match(/useCardNames\(\)/g)||[]).length,1);
  assert.match(src,/loading="lazy" decoding="async"/);
  assert.match(src,/names=\{names\} fallbackName=\{c.name\}/);
  assert.doesNotMatch(src,/names=\{\{\.\.\.names/);
  assert.match(src,/code>0\?\(cardNames.name/);
  assert.match(src,/:'Carta oculta'/);
});
test('mobile: CSS específico não remove alvos, setas nem controles; recursos WebP existem',()=>{
  const css=read('frontend/public/css/duel-mobile-performance.css');
  assert.match(css,/@media \(any-pointer: coarse\) and \(max-width: 1180px\)/);
  assert.match(css,/\.md-arrow-line \{ stroke-dashoffset: 0 !important; \}/);
  assert.match(css,/\.md-arrow-head\) \{\s*animation: none !important;\s*opacity: 1 !important/);
  assert.doesNotMatch(css,/\.md-decision-controls|\.md-decision-scroll|\.zone\s*\{[^}]*display:\s*none/);
  const files=[...css.matchAll(/url\(['"]?(\/assets\/mobile\/[^)'"\s]+)['"]?\)/g)].map(x=>x[1]);
  assert.equal(new Set(files).size,12);
  for(const f of files){const bytes=fs.readFileSync(path.join(root,'frontend/public',f));assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<200000,f);}
  assert.match(read('frontend/src/lib/legacyStyles.ts'),/duel-mobile-performance\.css\?v=2/);
  const board=read(front+'components/DuelBoardView.tsx');
  assert.match(board,/<DuelTargetArrows\s*\/>/);
  assert.match(board,/<DuelChanceOverlay\s/);
  assert.match(read(front+'components/board/DuelSettingsMenu.tsx'),/toggleLowFx/);
});
