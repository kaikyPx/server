'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { parseFusionRecipe, validateFusionMaterials, validateRitualSpell } = require('../src/game/summon.rules');
const { CURATED_FUSION_MONSTER_IDS, CURATED_RITUAL_MONSTER_IDS, CURATED_RITUAL_SPELL_IDS } = require('../src/game/card-pool');
const { hasValidatedSummonMechanic, isApprovedGameCard } = require('../src/game/card-eligibility');

function card(id, name, type = 'Normal Monster', options = {}) {
  return { id, name, type, atk: options.atk ?? 1000, def: options.def ?? 1000, level: options.level ?? 4,
    description: options.description ?? '', race: options.race ?? 'Warrior', attribute: options.attribute ?? 'LIGHT', imageUrl: null, ...options };
}
function createFixture() {
  const game = createGame({ duelId: 4801, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' },
    deck1: Array.from({ length: 40 }, (_, i) => card(i + 1, `A${i}`)),
    deck2: Array.from({ length: 40 }, (_, i) => card(i + 101, `B${i}`)) });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  return game;
}
function polymerization() {
  return card(24094653, 'Polymerization', 'Spell Card', { level: 0, atk: 0, def: 0,
    description: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' });
}

const fusionCases = [
  { id: 41462083, name: 'Thousand Dragon', description: '"Time Wizard" + "Baby Dragon"', materials: ['Time Wizard', 'Baby Dragon'] },
  { id: 54752875, name: 'Twin-Headed Thunder Dragon', description: '"Thunder Dragon" + "Thunder Dragon"', materials: ['Thunder Dragon', 'Thunder Dragon'] },
  { id: 11901678, name: 'Black Skull Dragon', description: '"Summoned Skull" + "Red-Eyes Black Dragon"', materials: ['Summoned Skull', 'Red-Eyes Black Dragon'] },
  { id: 45231177, name: 'Flame Swordsman', description: '"Flame Manipulator" + "Masaki the Legendary Swordsman"', materials: ['Flame Manipulator', 'Masaki the Legendary Swordsman'] },
  { id: 51001, name: 'Charubin the Fire Knight', description: '"Monster Egg" + "Hinotama Soul"', materials: ['Monster Egg', 'Hinotama Soul'] },
  { id: 51002, name: 'Darkfire Dragon', description: '"Firegrass" + "Petit Dragon"', materials: ['Firegrass', 'Petit Dragon'] },
  { id: 51003, name: 'Dragoness the Wicked Knight', description: '"Armaill" + "One-Eyed Shield Dragon"', materials: ['Armaill', 'One-Eyed Shield Dragon'] },
  { id: 51004, name: 'Flame Ghost', description: '"Skull Servant" + "Dissolverock"', materials: ['Skull Servant', 'Dissolverock'] },
  { id: 51005, name: 'Flower Wolf', description: '"Silver Fang" + "Darkworld Thorns"', materials: ['Silver Fang', 'Darkworld Thorns'] },
  { id: 51006, name: 'Fusionist', description: '"Petit Angel" + "Mystical Sheep #2"', materials: ['Petit Angel', 'Mystical Sheep #2'] },
  { id: 51007, name: 'Karbonala Warrior', description: '"M-Warrior #1" + "M-Warrior #2"', materials: ['M-Warrior #1', 'M-Warrior #2'] },
  { id: 51008, name: 'Metal Dragon', description: '"Lesser Dragon" + "Steel Ogre Grotto #1"', materials: ['Lesser Dragon', 'Steel Ogre Grotto #1'] },
  { id: 51009, name: 'Gaia the Dragon Champion', description: '"Gaia the Fierce Knight" + "Curse of Dragon"', materials: ['Gaia the Fierce Knight', 'Curse of Dragon'] },
  { id: 25655502, name: 'Bickuribox', description: '"Crass Clown" + "Dream Clown"', materials: ['Crass Clown', 'Dream Clown'] },
  { id: 89112729, name: 'Cyber Saurus', description: '"Blast Juggler" + "Two-Headed King Rex"', materials: ['Blast Juggler', 'Two-Headed King Rex'] },
  { id: 28593363, name: 'Deepsea Shark', description: '"Bottom Dweller" + "Tongyo"', materials: ['Bottom Dweller', 'Tongyo'] },
  { id: 15237615, name: 'Empress Judge', description: "\"Queen\'s Double\" + \"Hibikime\"", materials: ["Queen's Double", 'Hibikime'] },
  { id: 51828629, name: 'Giltia the D. Knight', description: '"Guardian of the Labyrinth" + "Protector of the Throne"', materials: ['Guardian of the Labyrinth', 'Protector of the Throne'] },
  { id: 9653271, name: 'Kaminari Attack', description: '"Ocubeam" + "Mega Thunderball"', materials: ['Ocubeam', 'Mega Thunderball'] },
  { id: 19066538, name: 'Roaring Ocean Snake', description: '"Mystic Lamp" + "Hyosube"', materials: ['Mystic Lamp', 'Hyosube'] },
  { id: 94905343, name: 'Rabid Horseman', description: '"Battle Ox" + "Mystic Horseman"', materials: ['Battle Ox', 'Mystic Horseman'] },
  { id: 99551425, name: 'Labyrinth Tank', description: '"Giga-Tech Wolf" + "Cannon Soldier"', materials: ['Giga-Tech Wolf', 'Cannon Soldier'] },
  { id: 56907389, name: 'Musician King', description: '"Witch of the Black Forest" + "Lady of Faith"', materials: ['Witch of the Black Forest', 'Lady of Faith'] },
  { id: 74703140, name: 'Punished Eagle', description: '"Blue-Winged Crown" + "Niwatori"', materials: ['Blue-Winged Crown', 'Niwatori'] },
  { id: 2504891, name: 'Skull Knight', description: '"Tainted Wisdom" + "Ancient Brain"', materials: ['Tainted Wisdom', 'Ancient Brain'] },
  { id: 95144193, name: 'Kwagar Hercules', description: '"Kuwagata α" + "Hercules Beetle"', materials: ['Kuwagata α', 'Hercules Beetle'] }
];

test('as receitas de Fusão aprovadas são interpretáveis e recusam materiais incompatíveis', () => {
  for (const id of [41462083, 54752875, 11901678, 45231177]) assert.ok(CURATED_FUSION_MONSTER_IDS.includes(id), `mantém a Fusão clássica ${id}`);
  assert.equal(fusionCases.length, 26, 'inclui Kwagar Hercules do TP1 e as receitas de Fusão já aprovadas');
  for (const item of fusionCases) {
    const fusion = card(item.id, item.name, 'Fusion Monster', { description: item.description, level: 7 });
    const materials = item.materials.map((name, index) => card(5000 + index, name, 'Normal Monster'));
    assert.ok(parseFusionRecipe(fusion), `${item.name} tem receita cadastrada`);
    assert.equal(validateFusionMaterials(fusion, materials).ok, true, `${item.name} aceita os materiais corretos`);
    assert.equal(validateFusionMaterials(fusion, [card(5999, 'Material incompatível')]).ok, false, `${item.name} recusa material incorreto`);
  }
});

test('TP1-003: Kwagar Hercules está aprovado para o Extra Deck e aceita só Kuwagata α + Hercules Beetle', () => {
  const kwagar = card(95144193, 'Kwagar Hercules', 'Fusion Monster', {
    card_type: 'Fusion Monster', first_tcg_date: '2002-09-01', level: 6, atk: 1900, def: 1700,
    description: '"Kuwagata α" + "Hercules Beetle"'
  });
  assert.ok(CURATED_FUSION_MONSTER_IDS.includes(95144193), 'passcode oficial na lista de procedimentos de Fusão');
  assert.equal(hasValidatedSummonMechanic(kwagar), true);
  assert.equal(isApprovedGameCard(kwagar), true, 'Kwagar Hercules passa pela aprovação de catálogo');
  assert.equal(validateFusionMaterials(kwagar, [card(4101, 'Kuwagata α'), card(4102, 'Hercules Beetle')]).ok, true);
  assert.equal(validateFusionMaterials(kwagar, [card(4101, 'Kuwagata α'), card(4103, 'Giant Flea')]).ok, false);
});

test('Thousand Dragon pode ser Invocado por Fusão no duelo com Polimerização e os dois materiais corretos', () => {
  const game = createFixture();
  const p = game.players[11];
  p.extraDeck = [card(41462083, 'Thousand Dragon', 'Fusion Monster', { level: 7, atk: 2400, def: 2000,
    description: '"Time Wizard" + "Baby Dragon"' })];
  p.hand = [polymerization(), card(5001, 'Time Wizard'), card(5002, 'Baby Dragon')];
  const result = applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(p.extraDeck.length, 0);
  assert.equal(p.field.monsters.find(Boolean).id, 41462083);
  assert.equal(p.field.monsters.find(Boolean).summonMethod, 'fusion');
  assert.equal(p.graveyard.length, 3, 'Polimerização e os dois materiais vão ao Cemitério');
});

test('as outras Fusões aprovadas também são Invocadas pelo motor com os materiais cadastrados', () => {
  for (const item of fusionCases.slice(1)) {
    const game = createFixture();
    const p = game.players[11];
    p.extraDeck = [card(item.id, item.name, 'Fusion Monster', { level: 7, atk: 2000, def: 2000,
      description: item.description })];
    p.hand = [polymerization(), ...item.materials.map((name, index) => card(5100 + index, name, 'Normal Monster'))];
    const result = applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
      materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'attack' });
    assert.equal(result.ok, true, `${item.name}: ${result.reason}`);
    assert.equal(p.field.monsters.find(Boolean)?.id, item.id);
    assert.equal(p.field.monsters.find(Boolean)?.summonMethod, 'fusion');
    assert.equal(p.extraDeck.length, 0);
    assert.equal(p.graveyard.length, 3);
  }
});

test('Magias de Ritual continuam válidas com descrição em português e destino fixo por ID', () => {
  const cases = [
    { spell: card(76806714, 'Turtle Oath', 'Spell Card', { description: 'Este card é usado para Invocar por Ritual o monstro Tartaruga Caranguejo.' }),
      correct: card(91782219, 'Crab Turtle', 'Ritual Monster', { level: 8 }),
      wrong: card(4849037, 'Performance of Sword', 'Ritual Monster', { level: 6 }) },
    { spell: card(43417563, 'Commencement Dance', 'Spell Card', { description: 'Esta carta permite uma Invocação-Ritual do Monstro Guerreiro do Som.' }),
      correct: card(4849037, 'Performance of Sword', 'Ritual Monster', { level: 6 }),
      wrong: card(91782219, 'Crab Turtle', 'Ritual Monster', { level: 8 }) },
    { spell: card(80811661, 'Hamburger Recipe', 'Spell Card', { description: 'Use esta carta para Invocar por Ritual Hungry Burger.' }),
      correct: card(30243636, 'Hungry Burger', 'Ritual Monster', { level: 6 }),
      wrong: card(91782219, 'Crab Turtle', 'Ritual Monster', { level: 8 }) },
    { spell: card(41426869, 'Black Illusion Ritual', 'Spell Card', { description: 'Use esta carta para Invocar por Ritual Relinquished.' }),
      correct: card(64631466, 'Relinquished', 'Ritual Effect Monster', { level: 1 }),
      wrong: card(4849037, 'Performance of Sword', 'Ritual Monster', { level: 6 }) }
  ];
  for (const item of cases) {
    assert.equal(validateRitualSpell(item.spell, item.correct).ok, true);
    assert.equal(validateRitualSpell(item.spell, item.wrong).ok, false);
  }
});

test('as Magias de Ritual só aceitam seu Monstro de Ritual designado', () => {
  const pairs = [
    { monster: card(91782219, 'Crab Turtle', 'Ritual Monster', { level: 8 }), spell: card(76806714, 'Turtle Oath', 'Spell Card', {
      description: 'This card is used to Ritual Summon "Crab Turtle". You must also offer monsters whose total Level Stars equal 8 or more from your hand or field.' }) },
    { monster: card(4849037, 'Performance of Sword', 'Ritual Monster', { level: 6 }), spell: card(43417563, 'Commencement Dance', 'Spell Card', {
      description: 'This card is used to Ritual Summon "Performance of Sword". You must also offer monsters whose total Level Stars equal 6 or more from your hand or field.' }) },
    { monster: card(30243636, 'Hungry Burger', 'Ritual Monster', { level: 6 }), spell: card(80811661, 'Hamburger Recipe', 'Spell Card', {
      description: 'This card is used to Ritual Summon "Hungry Burger". You must also offer monsters whose total Level Stars equal 6 or more from your hand or field.' }) },
    { monster: card(64631466, 'Relinquished', 'Ritual Effect Monster', { level: 1 }), spell: card(41426869, 'Black Illusion Ritual', 'Spell Card', {
      description: 'This card is used to Ritual Summon "Relinquished". You must also offer monsters whose total Level Stars equal 1 or more from your hand or field.' }) }
  ];
  assert.equal(CURATED_RITUAL_MONSTER_IDS.length, 6, 'Relinquished é validado pela trilha de efeito, não pelo pool de Ritual sem efeito');
  assert.equal(CURATED_RITUAL_SPELL_IDS.length, 7);
  for (const pair of pairs) {
    assert.equal(validateRitualSpell(pair.spell, pair.monster).ok, true);
    const wrong = card(69999, 'Outro Ritual', 'Ritual Monster', { level: 6 });
    assert.equal(validateRitualSpell(pair.spell, wrong).ok, false);
  }
});

test('Crab Turtle pode ser Invocado por Ritual com Turtle Oath e níveis suficientes', () => {
  const game = createFixture();
  const p = game.players[11];
  p.hand = [
    card(91782219, 'Crab Turtle', 'Ritual Monster', { level: 8, atk: 2550, def: 2500 }),
    card(76806714, 'Turtle Oath', 'Spell Card', { level: 0, atk: 0, def: 0,
      description: 'This card is used to Ritual Summon "Crab Turtle". You must also offer monsters whose total Level Stars equal 8 or more from the field or your hand.' }),
    card(6010, 'Tributo Nível 8', 'Normal Monster', { level: 8 })
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(p.field.monsters.find(Boolean).id, 91782219);
  assert.equal(p.field.monsters.find(Boolean).summonMethod, 'ritual');
  assert.ok(p.graveyard.some(item => item.id === 76806714));
  assert.ok(p.graveyard.some(item => item.id === 6010));
});

test('Performance of Sword pode ser Invocado por Ritual com Commencement Dance', () => {
  const game = createFixture();
  const p = game.players[11];
  p.hand = [
    card(4849037, 'Performance of Sword', 'Ritual Monster', { level: 6, atk: 1950, def: 1850 }),
    card(43417563, 'Commencement Dance', 'Spell Card', { level: 0, atk: 0, def: 0,
      description: 'This card is used to Ritual Summon "Performance of Sword". You must also offer monsters whose total Level Stars equal 6 or more from the field or your hand.' }),
    card(6020, 'Material Nível 3 A', 'Normal Monster', { level: 3 }),
    card(6021, 'Material Nível 3 B', 'Normal Monster', { level: 3 })
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }, { source: 'hand', index: 3 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(p.field.monsters.find(Boolean)?.id, 4849037);
  assert.equal(p.field.monsters.find(Boolean)?.summonMethod, 'ritual');
  assert.ok(p.graveyard.some(item => item.id === 43417563));
  assert.ok(p.graveyard.some(item => item.id === 6020));
  assert.ok(p.graveyard.some(item => item.id === 6021));
});



test('as doze Fusões MRD aprovadas estão na whitelist de procedimentos e usam passcodes distintos', () => {
  const mrdFusionIds = [25655502, 89112729, 28593363, 15237615, 51828629, 9653271, 19066538, 94905343, 99551425, 56907389, 74703140, 2504891];
  for (const id of mrdFusionIds) assert.ok(CURATED_FUSION_MONSTER_IDS.includes(id), `ID ${id} está na whitelist de Fusão`);
  assert.equal(new Set(CURATED_FUSION_MONSTER_IDS).size, CURATED_FUSION_MONSTER_IDS.length, 'não há passcodes duplicados na whitelist de Fusões');
});

test('o manifesto MRD enumera os 15 Monstros de Fusão do set, incluindo Cyber Saurus', () => {
  const { FUSION_MONSTER_NAMES } = require('../src/game/metal-raiders-pack');
  const expected = ['Black Skull Dragon', 'Roaring Ocean Snake', 'Deepsea Shark', 'Kaminari Attack', 'Empress Judge',
    'Rabid Horseman', 'Labyrinth Tank', 'Bickuribox', 'Cyber Saurus', 'Giltia the D. Knight', 'Musician King',
    'Punished Eagle', 'Twin-Headed Thunder Dragon', 'Thousand Dragon', 'Skull Knight'];
  assert.equal(FUSION_MONSTER_NAMES.length, expected.length);
  assert.equal(new Set(FUSION_MONSTER_NAMES).size, expected.length, 'sem nomes duplicados no manifesto de Fusões MRD');
  for (const name of expected) assert.ok(FUSION_MONSTER_NAMES.includes(name), `${name} consta do manifesto MRD`);
});
