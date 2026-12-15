'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { buildRewardOpening } = require('../frontend/src/features/missions/components/reward-opening.ts');
const dailyCard = { id: 89631139, name: 'Blue-Eyes White Dragon', rarity: 'ultra rare', imageUrl: '/assets/card.jpg' };
const missionCard = { cardId: 46986414, name: 'Dark Magician', rarity: 'ultra rare' };
const randomCard = { cardId: 83764718, name: 'Monster Reborn', rarity: 'rare' };
const read = path => fs.readFileSync(require('node:path').join(__dirname, '..', path), 'utf8');

test('recompensa só de recursos não cria abertura vazia', () => {
  assert.deepEqual(buildRewardOpening(null), []);
});
test('login: preserva quantidade, capa, ordem e cópias recebidas nos boosters', () => {
  const cards = [dailyCard, dailyCard, dailyCard, dailyCard];
  const [step] = buildRewardOpening({ id: 8, name: 'LOB', coverImage: '/assets/pack.jpg', quantity: 2, cardsPerPack: 2 }, cards);
  assert.equal(step.pack.id, 8); assert.equal(step.pack.coverImage, '/assets/pack.jpg');
  assert.equal(step.cardsPerPack, 2); assert.equal(step.quantity, 2);
  assert.deepEqual(step.cards.map(c => c.id), cards.map(c => c.id));
  assert.equal(step.pack.priceCoins, 0); assert.equal(step.randomCards, false);
});
test('missão: normaliza cardId e mantém todas as cartas aleatórias em etapa separada', () => {
  const steps = buildRewardOpening({ name: 'MRD', quantity: 2 }, [missionCard, missionCard], [randomCard, randomCard]);
  assert.equal(steps.length, 2); assert.equal(steps[0].cardsPerPack, 1);
  assert.equal(steps[0].cards[0].id, missionCard.cardId);
  assert.equal(steps[1].randomCards, true); assert.equal(steps[1].pack, null);
  assert.deepEqual(steps[1].cards.map(c => c.id), [randomCard.cardId, randomCard.cardId]);
});
test('recompensa de carta aleatória sem booster revela somente resultados reais', () => {
  const steps = buildRewardOpening(null, [], [randomCard]);
  assert.equal(steps.length, 1); assert.equal(steps[0].cards[0].name, randomCard.name);
  assert.equal(steps[0].randomCards, true);
});
test('login e missões iniciam cerimônia exclusivamente após sucesso do resgate', () => {
  const daily = read('frontend/src/features/missions/components/DailyRewardModal.tsx');
  const missions = read('frontend/src/features/missions/pages/MissionsPage.tsx');
  assert.match(daily, /onSuccess: async \(res\) => \{[\s\S]*buildRewardOpening\(/);
  assert.match(daily, /setResultModalOpen\(steps.length === 0\)/);
  assert.match(daily, /if \(openingSteps.length === 1\) setResultModalOpen\(true\)/);
  assert.match(missions, /onSuccess: async \(res\) => \{[\s\S]*buildRewardOpening\(/);
  assert.match(missions, /queryKeys.collection.mine/);
  const sequence = read('frontend/src/features/missions/components/RewardOpeningSequence.tsx');
  assert.match(sequence, /dailyReward\s+rewardSource=/);
  assert.doesNotMatch(sequence, /apiClient|onBuyOneMore|mutate\(/);
});
test('revelação aleatória vira cada carta e permite pular sem comprar', () => {
  const modal = read('frontend/src/features/shop/components/PackOpeningModal.tsx');
  assert.match(modal, /setPhase\(randomCards \? 'ready' : 'revealed'\)/);
  assert.match(modal, /if \(dailyReward \|\| !pack \|\| !onBuyOneMore\) \{\s*onClose\(\)/);
  assert.match(modal, /onClick=\{goToSummary\}/);
});
test('servidor envia cartas por pacote e apresentação sem alterar a entrega', () => {
  const daily = read('src/routes/daily-rewards.routes.js');
  const missions = read('src/services/mission-rewards.service.js');
  assert.match(daily, /cardsPerPack = count/);
  assert.match(daily, /packCoverImage, cards, cardsPerPack, randomCardResults/);
  assert.match(missions, /Object.assign\(presentation,\{id:Number\(pack.id\),name:pack.name\|\|packSlug,coverImage:pack.cover_image_url\|\|null,cardsPerPack:count\}\)/);
  assert.match(missions, /await connection.commit\(\);\s*return \{ok:true,[\s\S]*packPresentation,wallet:/);
});
