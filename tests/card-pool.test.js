'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CURATED_CARD_IDS, CURATED_SUMMON_CARD_IDS, CURATED_FUSION_MONSTER_IDS, CURATED_RITUAL_MONSTER_IDS, CURATED_RITUAL_SPELL_IDS, CURATED_PROCEDURE_MONSTER_IDS } = require('../src/game/card-pool');
const { PACK_CARDS } = require('../src/game/shop.rules');
const { supportedEffectCardIds, getEffectDefinitionByKey } = require('../src/game/effects.registry');
const { VALIDATED_EFFECT_KEYS } = require('../src/game/effect-coverage');
const { POLYMERIZATION_ID } = require('../src/game/card-eligibility');

const validatedEffectIds = [...VALIDATED_EFFECT_KEYS].flatMap(key => {
  const definition = getEffectDefinitionByKey(key);
  assert.ok(definition, `não existe definição para o efeito validado ${key}`);
  return definition.ids.map(Number);
});
const expectedApprovedIds = [...new Set([...validatedEffectIds, POLYMERIZATION_ID])].sort((a, b) => a - b);

test('whitelist inclui todas e somente as cartas com efeito validado e a regra dedicada de Polimerização', () => {
  assert.deepEqual([...CURATED_CARD_IDS].sort((a, b) => a - b), expectedApprovedIds);
  assert.ok(CURATED_CARD_IDS.includes(24094653), 'Polimerização deve continuar aprovada pela regra dedicada');
});

test('a whitelist manual contém apenas IDs positivos e únicos', () => {
  assert.equal(new Set(CURATED_CARD_IDS).size, CURATED_CARD_IDS.length);
  assert.ok(CURATED_CARD_IDS.every(id => Number.isSafeInteger(id) && id > 0));
});

test('cartas do pack não são autorizadas só por constarem do pack; as aprovadas dependem da whitelist ou da trilha de Monstros Normais', () => {
  const nonCuratedEffectIds = supportedEffectCardIds
    .filter(id => !expectedApprovedIds.includes(Number(id)))
    .map(Number);
  assert.ok(nonCuratedEffectIds.every(id => !CURATED_CARD_IDS.includes(id)));
  assert.ok(PACK_CARDS.some(card => CURATED_CARD_IDS.includes(Number(card.id))));
});

test('catálogo anual limita disponibilidade por primeira data TCG e suporte nativo, não por set legado', () => {
  const {planRelease,readIndex,playable}=require('../engine/ocgcore/catalog');
  const db=readIndex();
  const fixture=(id,date,type='Normal Monster')=>({id,name:db.get(id)?.name||'Ausente',type,misc_info:[{tcg_date:date}]});
  const cards=[fixture(46986414,'2002-03-08'),fixture(89631139,'2002-03-08'),fixture(55144522,'2003-01-01','Spell Card'),fixture(10000020,'2012-08-27','Effect Monster'),fixture(1,'2002-01-01'),fixture(10000110,'2002-01-01','Token')];
  assert.deepEqual(planRelease(cards,2002).accepted.map(x=>x.card.id),[46986414,89631139]);
  const p=planRelease(cards,2003);assert.deepEqual(p.accepted.map(x=>x.card.id),[46986414,89631139,55144522]);
  assert.ok(p.accepted.every(x=>playable(x.raw)));assert.deepEqual(p.excluded.map(x=>x.id),[1,10000110]);
  assert.ok(planRelease(cards,2012).accepted.some(x=>x.card.id===10000020));
  const source=fs.readFileSync(path.join(__dirname,'../src/services/game-catalog.service.js'),'utf8');
  assert.match(source,/is_in_game=TRUE/);assert.doesNotMatch(source,/getCardsBySet|isAllowedSetCard|UPDATE cards/i);
});


test('pool de procedimentos especiais usa IDs positivos, únicos e separados da whitelist de efeitos', () => {
  assert.equal(new Set(CURATED_SUMMON_CARD_IDS).size, CURATED_SUMMON_CARD_IDS.length);
  assert.ok(CURATED_SUMMON_CARD_IDS.every(id => Number.isSafeInteger(id) && id > 0));
  assert.deepEqual(CURATED_FUSION_MONSTER_IDS, [21175632, 5600127, 86099788, 17881964, 54541900, 63519819, 41462083, 54752875, 11901678, 45231177, 95144193, 25655502, 89112729, 28593363, 15237615, 51828629, 9653271, 19066538, 94905343, 99551425, 56907389, 74703140, 56413937, 2504891]);
  assert.deepEqual(CURATED_RITUAL_MONSTER_IDS, [49064413, 91782219, 4849037, 3627449, 99721536, 30243636]);
  assert.deepEqual(CURATED_RITUAL_SPELL_IDS, [94377247, 76806714, 43417563, 80811661, 43694075, 31066283, 41426869]);
  assert.deepEqual(CURATED_PROCEDURE_MONSTER_IDS, [25833572, 12206212, 63162310]);
  // Thousand-Eyes Restrict é simultaneamente Fusão com receita validada e monstro com efeito validado.
  const doubleApproved = CURATED_SUMMON_CARD_IDS.filter(id => CURATED_CARD_IDS.includes(id));
  assert.deepEqual(doubleApproved, [86099788, 63519819], 'Thousand-Eyes Restrict e The Last Warrior precisam das duas trilhas de validação');
});
