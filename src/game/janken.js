'use strict';

const { randomInt } = require('node:crypto');
const JANKEN_CHOICES = Object.freeze(['rock', 'paper', 'scissors']);
const JANKEN_CHOICE_DURATION_MS = 20_000;
const JANKEN_TURN_DECISION_MS = 25_000;

function selectExpiredJankenChoices(playerIds, choices, pick = () => JANKEN_CHOICES[randomInt(JANKEN_CHOICES.length)]) {
  const result = { ...choices };
  const autoSelectedUserIds = [];
  for (const playerId of playerIds) {
    if (isJankenChoice(result[playerId])) continue;
    const choice = pick(playerId);
    if (!isJankenChoice(choice)) throw new Error('Jogada automática inválida.');
    result[playerId] = choice;
    autoSelectedUserIds.push(Number(playerId));
  }
  return { choices: result, autoSelectedUserIds };
}

function isJankenChoice(choice) {
  return JANKEN_CHOICES.includes(choice);
}

// Returns 0 for a tie, 1 when the first choice wins, and 2 when the second wins.
function resolveJanken(firstChoice, secondChoice) {
  if (!isJankenChoice(firstChoice) || !isJankenChoice(secondChoice)) return null;
  if (firstChoice === secondChoice) return 0;
  const firstWins = (firstChoice === 'rock' && secondChoice === 'scissors')
    || (firstChoice === 'paper' && secondChoice === 'rock')
    || (firstChoice === 'scissors' && secondChoice === 'paper');
  return firstWins ? 1 : 2;
}

module.exports = { JANKEN_CHOICES, JANKEN_CHOICE_DURATION_MS, JANKEN_TURN_DECISION_MS, isJankenChoice, resolveJanken, selectExpiredJankenChoices };
