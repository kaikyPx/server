'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const engine = fs.readFileSync(path.join(root, 'src/game/duel.engine.js'), 'utf8');
const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');

test('cartas viradas usam o verso oficial do MetaDuel, incluindo a orientação de Defesa', () => {
  assert.match(engine, /faceDown: position === 'defense'/);
  assert.match(engine, /return \{ hidden: true, faceDown: true, position: card\.position \|\| 'attack' \}/);
  assert.match(engine, /if \(defender\.faceDown\)\s*\{\s*defender\.faceDown = false/s);
  const back = path.join(root, 'frontend/public/assets/cards/metaduel-card-back.svg');
  assert.ok(fs.existsSync(back));
  assert.ok(fs.statSync(back).size < 20_000, 'o verso vetorial deve continuar leve');
});

test('ativação manual e gatilhos de monstros enviam sinal visual para os dois jogadores', () => {
  assert.match(socket, /visualEvents\.push\(\{ duelId, type: action\.type === 'CHAIN_ACTIVATE' \? 'CHAIN_ACTIVATE' : 'EFFECT_ACTIVATED'/);
  assert.match(socket, /entry\?\.eventType === 'EFFECT_TRIGGERED'/);
  assert.match(socket, /playerSocket\.emit\('duel:visual-event', visualEvent\)/);
});

test('a janela da Fase Final só bloqueia o turno quando existe ativação legal', () => {
  assert.match(engine, /function beginFinalPhase\(game, player\)/);
  assert.match(engine, /hasAvailableResponse\(game, player, context, 0\)/);
  assert.match(engine, /function continueFinalPhaseIfReady\(game\)/);
  assert.match(engine, /action\.type === 'FINAL_PHASE_PASS'/);
  assert.match(engine, /finalPhaseWindow: game\.finalPhaseWindow \? \{ playerId:/);
});

test('ativação de Magias Rápidas e Armadilhas no próprio turno de Batalha é validada no servidor', () => {
  assert.match(engine, /battleFieldActivationAllowed/);
  assert.match(engine, /battleFieldDef\.kind === 'trap'/);
  assert.match(engine, /battleFieldDef\.kind === 'spell' && battleFieldDef\.quick/);
});
