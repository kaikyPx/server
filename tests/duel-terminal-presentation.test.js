'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../frontend/node_modules/typescript');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const front='frontend/src/features/duel/';
const load = name => {
  const compiled = ts.transpileModule(read(front+name), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod = {exports:{}};new Function('exports','module',compiled)(mod.exports,mod);return mod.exports;
};
const { FINAL_FIELD_MS, hasLethalFinalField, EXODIA_PIECES } = load('utils/terminalPresentation.ts');
const {isExodiaWin} = load('utils/resultCondition.ts');
const state = (status, a, b) => ({status,players:{1:{lifePoints:a},2:{lifePoints:b}}});
test('pausa visual exatamente 2000ms para derrota de qualquer lado',()=>{
  assert.equal(FINAL_FIELD_MS,2000);assert.equal(hasLethalFinalField(state('finished',0,8000)),true);assert.equal(hasLethalFinalField(state('finished',8000,0)),true);assert.equal(hasLethalFinalField(state('finished',0,0)),true);
});
test('sem atraso por PV durante partida ativa, por desistência com PV positivos ou snapshot ausente',()=>{
  assert.equal(hasLethalFinalField(state('active',0,8000)),false);assert.equal(hasLethalFinalField(state('finished',100,8000)),false);assert.equal(hasLethalFinalField(null),false);
});
test('somente valores numéricos válidos contam como PV',()=>{
  for(const bad of [null,undefined,'0',NaN,Infinity,-Infinity])assert.equal(hasLethalFinalField(state('finished',bad,8000)),false);
});
test('cinco IDs canônicos, sem duplicação, pés até cabeça',()=>{
  assert.deepEqual(EXODIA_PIECES.map(p=>[p.id,p.slot]),[[8124921,'right-leg'],[44519536,'left-leg'],[70903634,'right-arm'],[7902349,'left-arm'],[33396948,'head']]);assert.equal(new Set(EXODIA_PIECES.map(p=>p.id)).size,5);
});
test('cerimônia especial depende da condição oficial, não do nome do jogador',()=>{
  assert.equal(isExodiaWin({status:'finished',winnerId:1,winCondition:'EXODIA'}),true);assert.equal(isExodiaWin({status:'finished',winnerId:1,winCondition:'DUEL_WIN',finishReason:'Exodia'}),false);assert.equal(isExodiaWin({status:'active',winnerId:1,winCondition:'EXODIA'}),false);assert.equal(isExodiaWin({status:'finished',winnerId:null,winCondition:'EXODIA'}),false);
});
test('tela mantém tabuleiro montado e cronômetro é estável diante de pacotes repetidos',()=>{
  const s=read(front+'pages/DuelPage.tsx');assert.match(s,/\[phase, finalField, duelId\]/);assert.match(s,/window\.clearTimeout\(timer\)/);assert.match(s,/phase === 'board' \|\| phase === 'ended'/);assert.match(s,/<DuelBoardView onAction=\{sendAction\} \/>\s*\{showResult \? <DuelResultCeremony key=\{duelId\}/);
});
test('ações não são enviadas quando servidor encerrou duelo',()=>{
  assert.match(read(front+'hooks/useDuelArena.ts'),/const sendAction = useCallback[\s\S]*?if \(!state \|\| state\.status !== 'active'\) return;[\s\S]*?'duel:action'/);
});
test('lethal não gera faixa de resultado e movimentos finais seguem sendo processados',()=>{
  const s=read(front+'components/DuelVisualOverlays.tsx');assert.match(s,/duelState\.status === 'finished' && !hasLethalFinalField\(duelState\)/);assert.match(s,/if \(previous\.status !== 'finished' && hasLethalFinalField\(duelState\)\) clearAll\(\);[\s\S]*?pulseCoreMovements/);
});
test('modo leve revela peças; movimento reduzido conserva visibilidade',()=>{
  const css=read(front+'styles/exodia-assembly.css');assert.match(css,/body\.md-low-fx #exodia-win-overlay \.md-exodia-card \{ animation:md-exodia-reveal/);assert.match(css,/prefers-reduced-motion: reduce[\s\S]*?opacity:1/);assert.match(css,/md-exodia-card--head.*--join-delay: 2\.75s/);
});
test('imagens por ID da carta revelada com fallback de mesma origem',()=>{
  const s=read(front+'components/DuelResultCeremony.tsx');assert.match(s,/new Map\(revealed\.map/);assert.match(s,/EXODIA_PIECES\.map/);assert.match(s,/`\/api\/deck-share-art\/\$\{piece\.id\}`/);assert.match(s,/card\?\.imageUrl \|\| fallback/);assert.match(s,/else img\.hidden = true/);
});
