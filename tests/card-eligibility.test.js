'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  POLYMERIZATION_ID,
  isClassicEligible,
  isNormalMonster,
  isVerifiedClassicNormalMonster,
  hasImplementedEffect,
  hasValidatedEffect,
  hasValidatedSummonMechanic,
  isApprovedGameCard
} = require('../src/game/card-eligibility');

const { IMPLEMENTED_EFFECT_KEYS, VALIDATED_EFFECT_KEYS } = require('../src/game/effect-coverage');

const classic = { first_tcg_date: '2002-01-01' };

test('monstro Normal clássico é aprovado mesmo sem registro de efeito', () => {
  const card = { id: 123456, name: 'Guerreiro de Teste', card_type: 'Normal Monster', ...classic };
  assert.equal(isNormalMonster(card), true);
  assert.equal(hasImplementedEffect(card), false);
  assert.equal(isApprovedGameCard(card), true);
});

test('monstro Normal depois de 2003 continua fora do catálogo clássico', () => {
  assert.equal(isApprovedGameCard({ id: 123456, card_type: 'Normal Monster', first_tcg_date: '2004-01-01' }), false);
});

test('lote de Monstros Normais só aceita tipos normais e datas TCG verificáveis até 2003', () => {
  assert.equal(isVerifiedClassicNormalMonster({ id: 101, card_type: 'Normal Monster', first_tcg_date: '2003-12-31' }), true);
  assert.equal(isVerifiedClassicNormalMonster({ id: 102, card_type: 'Normal Monster', first_tcg_date: '2004-01-01' }), false);
  assert.equal(isVerifiedClassicNormalMonster({ id: 103, card_type: 'Effect Monster', first_tcg_date: '2003-01-01' }), false);
  assert.equal(isVerifiedClassicNormalMonster({ id: 104, card_type: 'Normal Monster', first_tcg_date: null }), false);
  assert.equal(isVerifiedClassicNormalMonster({ id: 105, card_type: 'Token', first_tcg_date: '2003-01-01' }), false);
});

test('monstro de efeito clássico sem implementação não é aprovado', () => {
  const card = { id: 999999, card_type: 'Effect Monster', first_tcg_date: '2002-01-01' };
  assert.equal(isClassicEligible(card), true);
  assert.equal(hasImplementedEffect(card), false);
  assert.equal(isApprovedGameCard(card), false);
});

test('efeitos adicionais de Metal Raiders só são aprovados com a família implementada e validada', () => {
  for (const [id, name] of [
    [93889755, 'Crass Clown'], [47683339, 'Dream Clown'],
    [28725004, 'Tainted Wisdom'], [25109950, 'The Little Swordsman of Aile']
  ]) {
    const card = { id, name, card_type: 'Effect Monster', first_tcg_date: null };
    assert.equal(hasImplementedEffect(card), true, `${name}: handler implementado`);
    assert.equal(hasValidatedEffect(card), true, `${name}: testes e whitelist`);
    assert.equal(isApprovedGameCard(card), true, `${name}: liberada no catálogo`);
  }
});

test('efeitos explicitamente registrados são aprovados se o tipo da carta corresponde', () => {
  assert.equal(isApprovedGameCard({ id: 55144522, card_type: 'Spell Card', ...classic }), true);
  assert.equal(isApprovedGameCard({ id: 44095762, card_type: 'Trap Card', ...classic }), true);
  assert.equal(isApprovedGameCard({ id: 26202165, card_type: 'Effect Monster', ...classic }), true);
});

test('MRD: a família de Magias de Equipamento só libera as quatro cartas após cobertura de teste', () => {
  for (const [id, name] of [
    [73003, 'Germ Infection'], [73012, 'Paralyzing Potion'],
    [73024, 'Ring of Magnetism'], [73032, 'Stim-Pack']
  ]) {
    const card = { id, name, card_type: 'Spell Card', first_tcg_date: null };
    assert.equal(hasImplementedEffect(card), true, `${name}: handler implementado`);
    assert.equal(hasValidatedEffect(card), true, `${name}: teste comportamental e whitelist`);
    assert.equal(isApprovedGameCard(card), true, `${name}: elegível para catálogo MRD`);
  }
});

test('não aprova uma carta registrada com tipo incompatível nem uma Magia sem efeito implementado', () => {
  assert.equal(isApprovedGameCard({ id: 55144522, card_type: 'Effect Monster', ...classic }), false);
  assert.equal(isApprovedGameCard({ id: 123456789, name: 'Unregistered LOB-like Spell', card_type: 'Spell Card', ...classic }), false);
});

test('Polimerização é aprovada por ter regra de Invocação-Fusão implementada', () => {
  assert.equal(isApprovedGameCard({ id: POLYMERIZATION_ID, card_type: 'Spell Card', ...classic }), true);
});

test('carta sem data só usa exceção de catálogo explícita e cartas fora da janela são rejeitadas', () => {
  assert.equal(isApprovedGameCard({ id: 55144522, card_type: 'Spell Card', first_tcg_date: null }), true);
  assert.equal(isApprovedGameCard({ id: 999999, card_type: 'Normal Monster', first_tcg_date: null }), false);
  assert.equal(isApprovedGameCard({ id: 55144522, card_type: 'Spell Card', first_tcg_date: '2004-01-01' }), false);
});

test('Monstro Normal conhecido do manifesto também exige data TCG verificável', () => {
  const card = { id: 7892180, name: 'Psychic Kappa', card_type: 'Normal Monster', first_tcg_date: null };
  assert.equal(isClassicEligible(card), true, 'manifesto reconhece o set');
  assert.equal(isApprovedGameCard(card), false, 'a aprovação final exige data verificável');
});

test('a lista explícita de aprovação corresponde às definições registradas e aos handlers do motor', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { effectCatalog, getEffectDefinitionByKey } = require('../src/game/effects.registry');
  const engine = fs.readFileSync(path.join(__dirname, '../src/game/duel.engine.js'), 'utf8');
  assert.deepEqual(new Set(effectCatalog().map(effect => effect.key)), IMPLEMENTED_EFFECT_KEYS);
  for (const effect of effectCatalog()) {
    const definition = getEffectDefinitionByKey(effect.key);
    if (effect.key === 'destiny_board' || /^spirit_message_[inal]$/.test(effect.key)) {
      assert.match(engine, /function lonFinalPlaceDuringOpponentEnd/, 'faltou posicionamento automatico de FINAL');
      assert.match(engine, /function lonFinalCleanup/, 'faltou limpeza quando uma peca FINAL sai');
      assert.match(engine, /lonFinalValidMessage/, 'faltou vedar ativacao manual das letras');
    } else if (effect.key === 'fusion_gate') {
      assert.match(engine, /viaFusionGate/);
      assert.match(engine, /FUSION_SUMMON/);
      assert.match(engine, /'banished'/);
    } else if (effect.key === 'the_fiend_megacyber') {
      const summonRules = fs.readFileSync(path.join(__dirname, '../src/game/summon.rules.js'), 'utf8');
      assert.match(summonRules, /the fiend megacyber/);
      assert.match(engine, /getEffectDefinition\(taken\)\?\.key === 'the_fiend_megacyber'/);
    } else if (['lady_panther','crimson_sentry','the_forgiving_maiden','return_of_the_doomed'].includes(effect.key)) {
      assert.match(engine, new RegExp(`case '${effect.key}'`));
      assert.match(engine, /lonBattleDestroyedInOwnGraveyard/);
    } else if (effect.key === 'the_unfriendly_amazon') {
      assert.match(engine, /function openNextLonAmazonUpkeep/);
      assert.match(engine, /lon_unfriendly_amazon_upkeep/);
      assert.match(engine, /sendFieldMonsterToDestination\(game,player.id,found.index,'graveyard',\{destroyed:false\}\)/);
    } else if (effect.key === 'scroll_of_bewitchment') {
      assert.match(engine, /function lonEffectiveMonsterAttribute/);
      assert.match(engine, /case 'scroll_of_bewitchment'/);
      assert.match(engine, /lon_scroll_attribute/);
    } else if (['cure_mermaid', 'spirit_of_the_breeze', 'dancing_fairy', 'darklord_marie', 'fire_princess'].includes(effect.key)) {
      assert.match(engine, /function processLonStandbyEffects/, `faltou processador LON para ${effect.key}`);
      assert.match(engine, /function gainLifePoints/, `faltou registrar eventos de cura para ${effect.key}`);
    } else if (['spirit_of_flames','the_rock_spirit','soul_of_purity_and_light'].includes(effect.key)) {
      assert.match(engine, /LON_SPIRIT_SUMMON/, `faltou procedimento de Invocação Especial em ${effect.key}`);
      assert.match(engine, new RegExp(effect.key), `faltou efeito contínuo de ${effect.key}`);
      assert.match(engine, /LON_BANISH_SUMMONS/, `faltou validação de custo de ${effect.key}`);
    } else if (['nuvia_the_wicked', 'zombyra_the_dark', 'mask_of_dispel'].includes(effect.key)) {
      const snippets = {
        nuvia_the_wicked: [/normalSummonedMonster/, /nuvia_the_wicked/, /effectiveMonsterStats/],
        zombyra_the_dark: [/lonZombyraBattleLoss/, /zombyra_the_dark/, /cannot attack directly|não pode atacar diretamente/],
        mask_of_dispel: [/lonDispelTargetInstanceId/, /case 'mask_of_dispel'/, /processLonStandbyEffects/]
      };
      for (const pattern of snippets[effect.key]) assert.match(engine, pattern, `faltou o handler de ${effect.key}`);
    } else if (effect.key === 'lightning_blade') {
      assert.match(engine, /case 'lightning_blade'/);
      assert.match(engine, /lightning_blade.*equippedToInstanceId/s);
    } else if (effect.key === 'offerings_to_the_doomed') {
      assert.match(engine, /case 'offerings_to_the_doomed'/);
      assert.match(engine, /player.psvSkipNextDraw = true/);
    } else if (['fairy_meteor_crush', 'jinzo', 'buster_blader', 'the_legendary_fisherman', 'deepsea_warrior', 'gravity_bind', 'insect_barrier', 'hayabusa_knight', 'goblin_attack_force', 'mad_sword_beast'].includes(effect.key)) {
      assert.match(engine, new RegExp(effect.key), `faltou mecânica de ${effect.key}`);
    } else if (effect.key === 'sangan' || effect.key === 'witch_of_the_black_forest') {
      assert.match(engine, /resolveClassicGraveyardTrigger/);
    } else if (effect.key === 'dragon_seeker') {
      assert.match(engine, /resolveDragonSeekerSummonTrigger/, 'Dragon Seeker necessita de gatilho Normal\/Virar e escolha de alvo');
      assert.match(engine, /tp2_dragon_seeker_target/, 'Dragon Seeker precisa resolver seleção de Dragão');
    } else if (effect.key === 'mystical_sheep_1') {
      const summonRules = fs.readFileSync(path.join(__dirname, '../src/game/summon.rules.js'), 'utf8');
      assert.match(summonRules, /30451366/, 'Mystical Sheep #1 precisa integrar a substituição de Fusão');
    } else if (effect.timing === 'flip') {
      assert.match(engine, /resolveFlipEffectTrigger/ , `faltou o gatilho de Virar de ${effect.key}`);
    } else if (effect.key === 'spear_cretin') {
      assert.match(engine, /queueSpearCretinGraveyardTrigger/, 'faltou enfileirar Spear Cretin ao chegar ao Cemitério depois de ser virado');
      assert.match(engine, /resolveSpearCretinGraveyardTrigger/, 'faltou resolver os alvos próprios de Spear Cretin');
      assert.match(engine, /pendingChoice.*spear_cretin_target|spear_cretin_target/, 'faltou abrir a escolha de Cemitério de Spear Cretin');
    } else if (['ameba', 'griggle'].includes(effect.key)) {
      assert.match(engine, /queueSpellRulerControlShiftTrigger/, `faltou enfileirar a mudança de controle para ${effect.key}`);
      assert.match(engine, /resolveSpellRulerControlShiftTrigger/, `faltou resolver o efeito de mudança de controle para ${effect.key}`);
      assert.match(engine, /spellRulerControlShiftEffectUsed/, `faltou limitar ${effect.key} a uma ativação por período face-up`);
    } else if (['electric_snake', 'minar', 'penguin_knight'].includes(effect.key)) {
      assert.match(engine, /queueSpellRulerReactiveGraveyardTrigger/, `faltou enfileirar o movimento de Cemitério para ${effect.key}`);
      assert.match(engine, /resolveSpellRulerReactiveGraveyardTrigger/, `faltou resolver o gatilho reativo para ${effect.key}`);
      assert.match(engine, /fromZone === 'hand'|fromZone === 'deck'/, `faltou distinguir a zona de origem de ${effect.key}`);
      assert.match(engine, /effectControllerId/, `faltou verificar o controlador do efeito para ${effect.key}`);
    } else if (effect.timing === 'battleDamage') {
      assert.match(engine, /resolveBattleDamageTriggers/, `faltou o gatilho de dano de batalha de ${effect.key}`);
    } else if (effect.timing === 'positionChange') {
      assert.match(engine, /resolvePositionChangeEffect/, `faltou o gatilho de mudança de posição de ${effect.key}`);
    } else if (effect.key === 'the_unhappy_maiden') {
      assert.match(engine, /unhappyMaidenDestroyedInBattle/, 'faltou o gatilho de fim da Fase de Batalha de The Unhappy Maiden');
    } else if (['larvae_moth', 'great_moth'].includes(effect.key)) {
      assert.match(engine, /MOTH_EVOLUTION_SUMMON/, `faltou o procedimento de evolução para ${effect.key}`);
      assert.match(engine, /cocoonEquippedTurn/, `faltou a contagem de turnos de Cocoon para ${effect.key}`);
    } else if (definition?.fusionMaterialSubstitute) {
      const summonRules = fs.readFileSync(path.join(__dirname, '../src/game/summon.rules.js'), 'utf8');
      assert.match(summonRules, /isFusionMaterialSubstitute/, `faltou suporte de substituição de material para ${effect.key}`);
      assert.match(summonRules, /validateFusionMaterials/, `faltou validar a receita de Fusão para ${effect.key}`);
    } else if (definition?.directAttack) {
      assert.match(engine, /getEffectDefinition\(attacker\)\?\.directAttack/, `faltou suporte de ataque direto para ${effect.key}`);
    } else if (definition?.attackLpCost) {
      assert.match(engine, /getEffectDefinition\(attacker\)\?\.attackLpCost/, `faltou suporte genérico ao custo de ataque para ${effect.key}`);
    } else if (effect.key === 'jirai_gumo') {
      assert.match(engine, /getEffectDefinition\(attacker\)\?\.key === 'jirai_gumo'/, 'faltou o gatilho de moeda de Jirai Gumo ao declarar ataque');
      assert.match(engine, /jirai_gumo_coin_call/, 'faltou a resolução da escolha cara/coroa de Jirai Gumo');
    } else if (effect.key === 'gearfried_the_iron_knight') {
      assert.match(engine, /function triggerGearfriedEquipDestruction/, 'Gearfried precisa destruir os Equipamentos ao serem equipados');
      assert.match(engine, /triggerGearfriedEquipDestruction\(game, hit.card.instanceId\)/, 'Gearfried deve ser ativado na resolução de Equipamentos');
    } else if (effect.key === 'electric_lizard') {
      assert.match(engine, /getEffectDefinition\(defender\)\?\.key === 'electric_lizard'/, 'faltou a regra de restrição de ataque de Electric Lizard');
    } else if (effect.key === 'pumpking') {
      assert.match(engine, /processMetalRaidersStandbyEffects/, 'faltou processar os incrementos de Pumpking na Fase de Preparação');
      assert.match(engine, /effectiveMonsterStats/, 'faltou aplicar o bônus contínuo de Pumpking nas estatísticas efetivas');
    } else if (effect.key === 'steel_scorpion') {
      assert.match(engine, /getEffectDefinition\(defender\)\?\.key === 'steel_scorpion'/, 'faltou marcar o atacante durante o combate com Steel Scorpion');
      assert.match(engine, /resolveSteelScorpionDelayedDestructions/, 'faltou resolver a destruição na Fase Final correspondente');
    } else if (effect.key === 'insect_soldiers_of_the_sky') {
      assert.match(engine, /insectDamageStepBonus/, 'faltou aplicar o bônus temporário de 1000 ATK contra VENTO');
      assert.match(engine, /lonEffectiveMonsterAttribute\(game, defender\) === 'wind'|normalizeAttribute\(defender\.attribute \|\| ''\) === 'wind'/, 'faltou restringir o bônus ao atributo VENTO');
    } else if (effect.key === 'mushroom_man_2') {
      assert.match(engine, /processMushroomManStandbyEffects/, 'faltou cobrar 300 LP na Fase de Preparação do controlador');
      assert.match(engine, /case 'mushroom_man_2'/, 'faltou o procedimento de transferência de controle na resolução');
      assert.match(engine, /pay500Control/, 'faltou validar e cobrar o custo de 500 LP');
    } else if (effect.key === 'gravekeepers_servant') {
      assert.match(engine, /getEffectDefinition\(item\)\?\.key === 'gravekeepers_servant'/, 'faltou exigir o envio do topo do Deck por cada Servant ativo');
      assert.match(engine, /isBanisherOfTheLightActive/, 'faltou impedir o envio se Banisher substituir o Cemitério');
    } else if (effect.key === 'toll') {
      assert.match(engine, /activeContinuousEffectCount\(game, 'toll'\)/, 'faltou acumular as cópias de Toll no custo do ataque');
    } else if (effect.key === 'messenger_of_peace') {
      assert.match(engine, /openNextMessengerOfPeaceUpkeepChoice/, 'faltou processar a manutenção de Messenger of Peace na Fase de Preparação');
      assert.match(engine, /activeContinuousEffectCount\(game, 'messenger_of_peace'\)/, 'faltou bloquear ataques por ATK atual de 1500 ou mais');
    } else if (effect.key === 'banisher_of_the_light') {
      assert.match(engine, /isBanisherOfTheLightActive/, 'faltou substituir envio ao Cemitério por banimento');
      assert.match(engine, /sendFieldMonstersToDestinationAsBatch/, 'faltou tratar destruições simultâneas com Banisher');
    } else if (['giant_rat', 'ufo_turtle', 'mother_grizzly', 'flying_kamakiri_1', 'shining_angel', 'mystic_tomato', 'giant_germ', 'nimble_momonga'].includes(effect.key)) {
      assert.match(engine, /queueSpellRulerBattleRecruiterTrigger/, `faltou enfileirar a destruição por batalha para ${effect.key}`);
      assert.match(engine, /resolveSpellRulerBattleRecruiterTrigger/, `faltou resolver o gatilho de batalha para ${effect.key}`);
      assert.match(engine, /destroyedByBattle: true/, `faltou distinguir destruição por batalha para ${effect.key}`);
      assert.match(engine, /resolveSpellRulerDeckChoice/, `faltou a seleção de cartas do Deck para ${effect.key}`);
    } else if (['senju_of_the_thousand_hands', 'sonic_bird'].includes(effect.key)) {
      assert.match(engine, /queuePuppeteerSummonTrigger/, `faltou reconhecer Invocação Normal/por Virar para ${effect.key}`);
      assert.match(engine, /spell_ruler_ritual_search/, `faltou enfileirar a busca de Ritual para ${effect.key}`);
      assert.match(engine, /resolveSpellRulerRitualSearchTrigger/, `faltou resolver a busca de Ritual para ${effect.key}`);
    } else if (effect.key === 'kiseitai') {
      assert.match(engine, /psvKiseitaiEquip/, 'Kiseitai precisa equipar durante a batalha');
      assert.match(engine, /processPsvStandbyEffects/, 'Kiseitai precisa recuperar LP na Preparação adversária');
    } else if (effect.key === 'invitation_to_a_dark_sleep') {
      assert.match(engine, /psv_invitation_target/, 'faltou janela de escolha de alvo do Invitation to a Dark Sleep');
      assert.match(engine, /psvInvitationTargetInstanceId/, 'faltou bloqueio de ataque do alvo do Invitation to a Dark Sleep');
    } else if (effect.key === 'vampire_baby') {
      assert.match(engine, /openPsvVampireBattleEndChoice/, 'faltou gatilho de fim da Fase de Batalha de Vampire Baby');
      assert.match(engine, /psv_vampire_baby/, 'faltou a escolha opcional de reviver uma vítima');
    } else if (effect.key === 'cockroach_knight') {
      assert.match(engine, /queueCockroachKnightTrigger/, 'faltou enfileirar o gatilho quando Cockroach Knight chega ao Cemitério');
      assert.match(engine, /resolveCockroachKnightTrigger/, 'faltou resolver o retorno de Cockroach Knight ao topo do Deck');
      assert.match(engine, /trigger\?\.type === 'cockroach_knight'/, 'faltou processar o gatilho pendente de Cockroach Knight');
    } else if (effect.key === 'boar_soldier') {
      assert.match(engine, /getEffectDefinition\(card\)\?\.flipSummonOnly/, 'faltou restringir Boar Soldier às Invocações por Virar e impedir Invocação-Especial');
      assert.match(engine, /destroyOnNormalSummon/, 'faltou destruir Boar Soldier quando Invocado Normalmente face-up');
    } else if (effect.key === 'dark_zebra') {
      assert.match(engine, /processSpellRulerStandbyEffects/, 'faltou verificar Dark Zebra na Fase de Preparação');
      assert.match(engine, /getEffectDefinition\(monster\)\?\.key !== 'dark_zebra'/, 'faltou identificar Dark Zebra no processamento da Preparação');
      assert.match(engine, /controlledCards\.length !== 1/, 'faltou verificar se Dark Zebra é a única carta controlada no campo');
    } else if (effect.key === 'dreamsprite') {
      assert.match(engine, /lonDreamspriteRedirectChoices/, 'faltou redirecionar ataque de Dreamsprite');
      assert.match(engine, /lon_dreamsprite_redirect/, 'faltou escolha do defensor para Dreamsprite');
    } else if (effect.key === 'jam_defender') {
      assert.match(engine, /lonRevivalJamCandidates/, 'faltou validar Revival Jam no campo');
      assert.match(engine, /lonJamDefenderAttackKey/, 'faltou registrar redirecionamento de Jam Defender');
    } else if (effect.key === 'revival_jam') {
      assert.match(engine, /lon_revival_jam_cost/, 'faltou escolha do custo do Revival Jam');
      assert.match(engine, /lonRevivalJamDueTurn/, 'faltou retorno adiado do Revival Jam');
    } else if (effect.key === 'gilasaurus') {
      assert.match(engine, /resolveLonGilasaurusTrigger/, 'faltou resolver o gatilho de Gilasaurus');
      assert.match(engine, /lon_gilasaurus_revival/, 'faltou painel de escolha do adversario para Gilasaurus');
    } else if (['aqua_spirit','garuda_the_wind_spirit'].includes(effect.key)) {
      assert.match(engine, /function openNextLonSpiritPhaseChoice/, 'faltou a janela opcional dos espíritos');
      assert.match(engine, /lon_spirit_phase_position/, 'faltou a escolha de alvo das fases adversárias');
    } else if (definition?.perHandCardPenalty) {
      assert.match(engine, /perHandCardPenalty/, `faltou aplicar penalidade por carta na mão para ${effect.key}`);
      assert.match(engine, /isSkillDrainActive\(game\)/, `faltou respeitar Skill Drain para ${effect.key}`);
    } else if (effect.key === 'dark_necrofear') {
      assert.match(engine, /function lonNecrofearOpenEndPhaseChoice/, 'faltou a escolha de equipar Dark Necrofear na Fase Final');
      assert.match(engine, /lonNecrofearReturnControl/, 'faltou devolver o controle quando Necrofear deixa o campo');
    } else if (effect.key === 'karate_man') {
      assert.match(engine, /case 'karate_man'/, 'faltou a ativação manual de Karate Man');
      assert.match(engine, /resolveKarateManEndPhaseDestructions/, 'faltou destruir Karate Man na Fase Final');
    } else if (effect.key === 'kotodama') {
      assert.match(engine, /function applyKotodamaFieldRule/, 'faltou a regra contínua de Kotodama para nomes repetidos');
    } else if (effect.key === 'ceremonial_bell') {
      assert.match(engine, /const ceremonialBellActive/, 'faltou revelar as duas mãos enquanto Ceremonial Bell estiver ativa');
    } else if (definition?.boostAttribute || definition?.penaltyAttribute) {
      assert.match(engine, /auraDef\.boostAttribute/, `faltou aura de atributo para ${effect.key}`);
    } else if (definition?.perHandCardBonus) {
      assert.match(engine, /perHandCardBonus/, `faltou bônus pela mão para ${effect.key}`);
    } else if (definition?.perGraveyardMonsterBonus) {
      assert.match(engine, /perGraveyardMonsterBonus/, `faltou bônus por monstros no Cemitério para ${effect.key}`);
    } else if (definition?.perEquippedSpellBonus) {
      assert.match(engine, /perEquippedSpellBonus/, `faltou bônus por Magia de Equipamento para ${effect.key}`);
    } else if (definition?.perFaceUpPlantBonus) {
      assert.match(engine, /perFaceUpPlantBonus/, `faltou bônus por monstro Planta face-up para ${effect.key}`);
    } else if (definition?.partnerCardName) {
      assert.match(engine, /partnerCardName/, `faltou bônus por parceiro para ${effect.key}`);
    } else {
      assert.ok(engine.includes(`case '${effect.key}'`), `faltou o handler de ${effect.key}`);
    }
  }
});


test('efeito registrado sem teste comportamental não libera carta no catálogo', () => {
  const darkBribe = { id: 77538567, card_type: 'Trap Card', first_tcg_date: '2002-01-01' };
  assert.equal(hasImplementedEffect(darkBribe), true);
  assert.equal(hasValidatedEffect(darkBribe), false);
  assert.equal(isApprovedGameCard(darkBribe), false);
  assert.ok([...VALIDATED_EFFECT_KEYS].every(key => IMPLEMENTED_EFFECT_KEYS.has(key)));
});

test('Buraco Armadilha é aprovado após os testes da condição personalizada de Invocação Normal em Ataque', () => {
  const trapHole = { id: 4206964, name: 'Trap Hole', card_type: 'Trap Card', first_tcg_date: '2002-01-01' };
  assert.equal(hasImplementedEffect(trapHole), true);
  assert.equal(hasValidatedEffect(trapHole), true, 'o efeito só responde à Invocação Normal em Ataque com a face para cima');
  assert.equal(isApprovedGameCard(trapHole), true);
});

test('Polimerização tem aprovação especial porque a Invocação-Fusão possui testes de comportamento', () => {
  assert.equal(hasValidatedEffect({ id: POLYMERIZATION_ID, card_type: 'Spell Card', ...classic }), true);
  const fs = require('node:fs');
  const path = require('node:path');
  const engineTests = fs.readFileSync(path.join(__dirname, 'duel.engine.test.js'), 'utf8');
  assert.match(engineTests, /Invocação-Fusão consome Magia e materiais válidos/);
});


test('cada efeito autorizado tem um teste comportamental nominal na suíte', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  let behaviorTests = fs.readFileSync(path.join(__dirname, 'effects.chain.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'tp1-lp-spells.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'tp1-automatic-monster-effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'tp1-final-effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'lob-pack.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'effect-card-choice.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'starter-deck-yugi-effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'starter-deck-kaiba-effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'lob-pack.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-pack.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-guardian-trio.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-moth-evolution.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-combat-hand.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-counter-traps.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-jirai-blast.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-castle-pumpking.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-gate-guardian-steel-scorpion.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'mrd-final-cards.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'tp1-attribute-equip.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'tp1-fusion-substitute.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-pack.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-toon.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-ritual.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-control.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-hand-control.effects.test.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-equip-manipulation.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-battle-control.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-deck-recruiters.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-reactive.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-combat-modifiers.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'spell-ruler-remaining.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'starter-deck-joey.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'starter-deck-pegasus.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'tp2-pack-and-effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'tp3-pack-and-effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-pack-and-effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-continuous-upkeep.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-equip-battle.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-umi-protected-monsters.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-revelation-position.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-flip-targets.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-standby-control.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-special-summons.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-endphase-extermination.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-field-control.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-recovery-recycling.effects.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-special-revival-collectible.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-audit-next-01564.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-damage-response-01564.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-coin-deck-01565.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-discard-spells-01566.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-spell-suppression-01567.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-monster-control-revival-01568.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-continuous-negation-01569.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-backrow-destruction-01570.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-type-zones-01571.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-tribe-sword-01572.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-draw-grave-01573.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-kiseitai-forced-01574.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-graverobber-01575.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-morphing-jar2-01575.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-parasite-thousandeyes-01576.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-shift-01577.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-prohibition-01577.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'psv-major-riot-magical-hats-01578.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'dds-singles-01613.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'slifer-sky-dragon-01647.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'obelisk-tormentor-01649.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'winged-dragon-of-ra-01650.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-pack-and-effects-01653.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-healing-and-targets-01654.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-equips-and-traps-01658.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-tribute-control-bounce-01659.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-flip-combat-linked-01660.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-battle-traps-01662.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-spirits-01663.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-phase-spirits-01664.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-banish-and-flip-01665.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-attribute-upkeep-01666.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-battle-recovery-01667.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-grave-banishing-01668.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-grave-traps-01669.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-special-summons-01670.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-locks-01671.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-response-traps-01672.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-battle-redirection-01673.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-slime-fusion-01674.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-ritual-dice-01684.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-chance-effects-01685.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-equip-transfer-01686.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-fusion-gate-01687.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-revival-illusion-01688.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-final-01689.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-material-bait-01690.test.js'), 'utf8');
  behaviorTests += '\n' + fs.readFileSync(path.join(__dirname, 'lon-necrofear-elimination-01691.test.js'), 'utf8');
  const testTitleByKey = {
    dark_necrofear: /Necrofear destruida em batalha abre alvo controlado pelo dono/,
    spirit_elimination: /Spirit Elimination substitui custo de Bazoo por monstros de campo/,
    supply: /Supply recebe escolha de dois materiais físicos enviados por Polymerization/,
    bait_doll: /Bait Doll força Jar of Greed ativada no turno correto, comprando 1/,
    destiny_board: /Destiny Board: quatro Fases Finais rivais completam FINAL e geram vitória/,
    spirit_message_i: /Destiny Board: coloca I na Fase Final rival, primeiro da mão/,
    spirit_message_n: /Destiny Board: quatro Fases Finais rivais completam FINAL e geram vitória/,
    spirit_message_a: /Destiny Board: quatro Fases Finais rivais completam FINAL e geram vitória/,
    spirit_message_l: /Destiny Board: quatro Fases Finais rivais completam FINAL e geram vitória/,
    card_of_safe_return: /Card of Safe Return: reviver do proprio Cemiterio oferece compra opcional/,
    summoner_of_illusions: /Summoner of Illusions: oferece outro monstro como Tributo e Invoca Fusion/,
    fusion_gate: /Fusion Gate: fusao com materiais banidos e sem consumir o Campo/,
    de_fusion: /De-Fusion: devolve Fusao ao Extra e recupera materiais originais do Cemiterio/ ,
    ekibyo_drakmord: /Ekibyo Drakmord: a segunda Fase Final posterior destrói o monstro/,
    collected_power: /Collected Power: transfere Equipamentos válidos e destrói os incompatíveis/,
    fairy_box: /Fairy Box: acerto na moeda zera ATK do atacante/,
    chosen_one: /Chosen One: acerto de 1 em 3 Invoca monstro em Ataque/,
    blind_destruction: /Blind Destruction: dado 4 destrói monstros face-up/,
    dreamsprite: /Dreamsprite: obriga o defensor a selecionar outro monstro/,
    jam_breeding_machine: /Jam Breeding Machine ativa da mao, permanece continua e bloqueia Invocacoes/,
    jam_defender: /Jam Defender: só responde a ataque rival dirigido/,
    revival_jam: /Revival Jam: ao ser destruído por batalha/,
    riryoku_field:/Riryoku Field: nega Magia Equipamento que escolhe precisamente 1 monstro/,
    dark_spirit_of_the_silent:/Dark Spirit: seleciona atacante alternativo, resolve combate/,
    maryokutai:/Maryokutai: nega Magia adversaria durante turno adversario/,
    mask_of_restrict:/Mask of Restrict: bloqueia Invocacao-Tributo sem consumir mao/,
    the_last_warrior_from_another_planet:/The Last Warrior: Fusao valida destroi somente monstros proprios/,
    gilasaurus:/Gilasaurus: especial da mao mesmo com descricao traduzida\/ausente; opponent escolhe do proprio Cemiterio/,
    jowgen_the_spiritualist:/Jowgen: destrói todos os monstros Invocados especialmente, inclusive em Defesa face-down, preserva Normais/,
    skull_lair: /Skull Lair: Armadilha se ativa, permanece e paga custo exato/,
    fairy_guardian: /Fairy Guardian: alvo enviado por carta adversária é recuperado/,
    bazoo_the_soul_eater: /Bazoo: paga custo de banimento antes/,
    kycoo_the_ghost_destroyer: /Kycoo: banimento opcional apos dano/,
    lady_panther: /Lady Panther: devolve monstro destruído em batalha ao topo/,
    crimson_sentry: /Crimson Sentry: devolve monstro destruído em batalha ao fundo/,
    the_forgiving_maiden: /The Forgiving Maiden: recupera monstro destruído em batalha à mão/,
    return_of_the_doomed: /Return of the Doomed: descarta Monstro e recupera na Fase Final/,
    the_unfriendly_amazon: /Amazona: manutenção obrigatória escolhe outro monstro/,
    scroll_of_bewitchment: /Scroll: escolha de atributo antes do consumo/,
    tornado_bird: /Tornado Bird: seleciona exatamente 2 magias/,
    miracle_dig: /Miracle Dig: com 5 monstros oferece escolha/,
    aqua_spirit: /Aqua Spirit: escolha opcional na Preparação/,
    garuda_the_wind_spirit: /Garuda: escolhe alvo na Fase Final/,
    spirit_of_flames: /Spirit of Flames: banir FOGO escolhido/,
    the_rock_spirit: /The Rock Spirit: bônus durante a Battle Phase/,
    soul_of_purity_and_light: /Soul of Purity and Light: bane exatamente 2 LUZ/,
    lady_assailant_of_flames: /Lady Assailant of Flames: ao Virar bane exatamente 3 cartas/,
    fire_sorcerer: /Fire Sorcerer: ao Virar bane duas cartas diferentes/,
    nuvia_the_wicked: /Nuvia: destrói a si mesma ao ser Invocada Normalmente/,
    zombyra_the_dark: /Zombyra: após destruir monstro em combate perde 200 ATK/,
    mask_of_dispel: /Mask of Dispel: liga à Magia face-up/,
    hysteric_fairy: /Hysteric Fairy custa exatamente dois monstros/,
    amazoness_archer: /Amazoness Archer pode tributar duas cópias aliadas/,
    royal_command: /Royal Command ativa de armadilha baixada/,
    tornado_wall: /Tornado Wall impede somente dano direto/,
    spiritualism: /Spiritualism devolve armadilha rival à mão/,
    deal_of_phantom: /Deal of Phantom: fixa bonus de ataque/,
    destruction_punch: /Destruction Punch: calcula dano antes/,
    the_emperors_holiday: /The Emperor's Holiday: suprime bonus de Equipamentos/,
    mask_of_brutality: /Mask of Brutality: equipa qualquer monstro/,
    mask_of_the_accursed: /Mask of the Accursed: monstro rival equipado não ataca/,
    dragonic_attack: /Dragonic Attack: Guerreiro vira Dragão/,
    cyclon_laser: /Cyclon Laser: equipa apenas Gradius/,
    graverobbers_retribution: /Graverobber's Retribution: conta só monstros banidos/,
    cure_mermaid: /Cure Mermaid recupera 800 PV/,
    spirit_of_the_breeze: /Spirit of the Breeze: 1000 PV/,
    dancing_fairy: /Dancing Fairy somente em Defesa/,
    darklord_marie: /Darklord Marie: cada cópia/,
    fire_princess: /Fire Princess: cada cura da família/,
    lightning_blade: /Lightning Blade: só equipa Guerreiro/,
    offerings_to_the_doomed: /Offerings to the Doomed destrói monstro/,
    mage_power: /LON: Mage Power e United We Stand recalculam bônus dinamicamente/,
    united_we_stand: /LON: Mage Power e United We Stand recalculam bônus dinamicamente/,
    jar_of_greed: /LON: Jar of Greed compra exatamente uma carta/,
    infinite_cards: /LON: Infinite Cards impede descarte de mão/,
    the_dark_door: /LON: The Dark Door impede ataque de segundo monstro/,
    vengeful_bog_spirit: /LON: Vengeful Bog Spirit impede ataque no turno da Invocação/,
    mask_of_weakness: /LON: Mask of Weakness reduz ATK do atacante/,
    the_winged_dragon_of_ra: /Rá: exige exatamente 3 Tributos/,
    obelisk_the_tormentor: /Obelisk: exige três Tributos/,
    slifer_the_sky_dragon: /Slifer: exige exatamente 3 tributos/,
    salamandra: /DDS: Salamandra equipa somente monstro FOGO e aplica \+700 ATK/,
    acid_trap_hole: /DDS: Acid Trap Hole oferece apenas monstros em Defesa virados para baixo/,
    gryphon_wing: /SDP: Gryphon Wing nega Harpie’s Feather Duster adversária/,
    penguin_soldier: /SDJ: Penguin Soldier seleciona até dois monstros/,
    scapegoat: /SDJ: Scapegoat invoca quatro fichas em Defesa/,
    major_riot: /Major Riot responde a Wall of Illusion/,
    magical_hats: /Magical Hats embaralha 2 Magias/,
    shift: /Shift redireciona ataque para segundo monstro/,
    prohibition: /Prohibition impede invocar e baixar cartas declaradas/,
    parasite_paracide: /Parasite: FLIP transfere para o Deck rival/,
    thousand_eyes_restrict: /Thousand-Eyes: absorve rival uma vez/,
    graverobber: /Graverobber exige Magia no Cemitério adversário/,
    morphing_jar_2: /devolve monstros de ambos ao Deck, escava até a quantidade de monstros/ ,
    kiseitai: /Kiseitai troca de zona no ataque/,
    forced_requisition: /Forced Requisition responde a descarte real por Card Destruction/,
    appropriate: /Appropriate abre janela após compra extra/,
    michizure: /Michizure responde ao envio de monstro do campo/,
    the_regulation_of_tribe: /Regulation impede ataque por Tipo/,
    sword_hunter: /Sword Hunter equipa a vítima no fim da Batalha/,
    gust: /Gust abre janela apenas após Magia destruída/,
    driving_snow: /Driving Snow responde à destruição rival de Armadilha/,
    mystic_probe: /Mystic Probe nega Magia Contínua ativa/,
    metal_detector: /Metal Detector suspende Gravity Bind/,
    invitation_to_a_dark_sleep: /Invitation: Invocação por Virar abre escolha privada/,
    vampire_baby: /Vampire Baby: apenas marca vítimas realmente destruídas por batalha/,
    armored_glass: /Armored Glass: responde à ativação de Equipamento/,
    world_suppression: /World Suppression: responde a Magia de Campo aberta na zona/,
    type_zero_magic_crusher: /Crusher: descarta apenas a Magia escolhida/,
    magic_drain: /Magic Drain: sem Magia na mão do lançador/, 
    gamble: /Gamble acerto de moeda compra até cinco cartas/,
    drill_bug: /Drill Bug, após dano direto, permite selecionar Parasite Paracide/,
    numinous_healer: /Numinous Healer soma 500 por cópia/,
    attack_and_receive: /Attack and Receive causa 700/,
    lightforce_sword: /Lightforce Sword bane exatamente uma carta/,
    chain_destruction: /Chain Destruction remove apenas cópias/,
    cold_wave: /Cold Wave só ativa no começo da MP1/,
    insect_imitation: /Insect Imitation tem handler aprovado e escolhe Inseto/,
    the_shallow_grave: /The Shallow Grave seleciona um monstro por jogador/,
    backup_soldier: /Backup Soldier recupera escolha de 1 a 3 monstros/,
    monster_recovery: /Monster Recovery devolve o monstro e a mão/,
    shadow_of_eyes: /Shadow of Eyes: ativa apenas na resposta ao Set/,
    earthshaker: /Earthshaker: controlador escolhe dois atributos, oponente seleciona/,
    infinite_dismissal: /Infinite Dismissal: destrói Normal Summon de Nível 3/,
    nobleman_of_extermination: /Nobleman of Extermination: baniu Armadilha colocada/,
    bubonic_vermin: /Bubonic Vermin: Invoca outra cópia/,
    the_fiend_megacyber: /The Fiend Megacyber: Invocação Especial/,
    solomons_lawbook: /Solomon ativada na armadilha colocada/,
    inspection: /Inspection paga 500 LP e revela somente uma carta/,
    bite_shoes: /Bite Shoes muda um monstro rival/,
    bombardment_beetle: /Bombardment Beetle destrói monstro de efeito escondido/,
    the_eye_of_truth: /The Eye of Truth: concede 1000 LP/,
    respect_play: /Respect Play: revela somente a mão/,
    light_of_intervention: /Light of Intervention: colocar monstro em defesa/, 
    the_legendary_fisherman: /The Legendary Fisherman: Umi impede selecionar ataque/,
    deepsea_warrior: /Deepsea Warrior: Fissure ignora o monstro imune/,
    seven_completed: /7 Completed: escolhe ATK ou DEF e equipa apenas Máquina/,
    gearfried_the_iron_knight: /Gearfried the Iron Knight: destrói Equipamentos/,
    mirror_wall: /Mirror Wall: reduz pela metade o ATK/,
    solemn_wishes: /Solemn Wishes: recupera 500 por evento de compra/,
    burning_land: /Burning Land: destrói as duas Magias de Campo/,
    minor_goblin_official: /Minor Goblin Official: pode ativar com 3000 LP/,
    nobleman_of_crossout: /PSV: Nobleman of Crossout bane alvo colocado/,
    premature_burial: /PSV: Premature Burial cobra 800 LP/,
    fairy_meteor_crush: /PSV: Fairy Meteor Crush equipa/,
    time_seal: /PSV: Time Seal faz o oponente pular/,
    skull_invitation: /PSV: Skull Invitation cobra 300 LP/,
    limiter_removal: /PSV: Limiter Removal dobra ATK/,
    jinzo: /PSV: Jinzo cancela janelas/,
    buster_blader: /PSV: Buster Blader soma Dragões/,
    ceasefire: /PSV: Ceasefire revela Defesas/,
    gift_of_the_mystical_elf: /PSV: Gift of The Mystical Elf cura/,
    gravity_bind: /PSV: Gravity Bind impede/,
    insect_barrier: /PSV: Insect Barrier bloqueia/,
    rain_of_mercy: /PSV: Rain of Mercy recupera/,
    enchanted_javelin: /PSV: Enchanted Javelin recupera/,
    hayabusa_knight: /PSV: Hayabusa Knight pode atacar/,
    goblin_attack_force: /PSV: Goblin Attack Force muda/,
    mad_sword_beast: /PSV: Mad Sword Beast causa dano/,
    four_starred_ladybug_of_doom: /PSV: 4-Starred Ladybug destrói/,
    needle_worm: /TP3: Needle Worm vira e envia exatamente cinco cartas/,
    anti_raigeki: /TP3: Anti Raigeki nega Raigeki adversário e destrói monstros rivais/,
    morphing_jar: /TP2: Morphing Jar descarta as mãos dos dois e compra 5 para cada um ao virar/,
    dragon_seeker: /TP2: Dragon Seeker, ao ser Invocado normalmente, oferece Dragão aberto como alvo e destrói o escolhido/,
    mystical_sheep_1: /TP2: novos Rituais e Fusão mantêm receitas corretas, sem materiais inventados/,
    exile_of_the_wicked: /TP2: Exile of the Wicked destrói Demônios dos dois lados, preserva outros tipos/,
    call_of_the_grave: /TP2: Call of the Grave responde somente a Monster Reborn adversário e impede a ressurreição/,
    soul_of_the_pure: /TP2: Soul of the Pure recupera exatamente 800 LP/,
    pot_of_greed: /Pote da Ganância resolve automaticamente/,
    dark_hole: /Buraco Negro destrói todos os monstros no campo/,
    white_hole: /TP1: White Hole protege os monstros do controlador de Dark Hole sem negar a resolução/,
    cockroach_knight: /TP1: Cockroach Knight retorna ao topo do Deck após destruição ou descarte, ao fim da corrente/,
    raigeki: /Raigeki destrói os monstros do oponente/,
    monster_reborn: /Monstro Renascido valida alvo/,
    mystical_space_typhoon: /Tufão Espacial Místico destrói o alvo/,
    call_of_the_haunted: /Chamado dos Assombrados responde à Magia/,
    sakuretsu_armor: /Armadura Sakuretsu destrói o atacante/,
    mirror_force: /Força Espelho abre uma janela/,
    magic_cylinder: /Cilindro Mágico cancela o ataque/,
    negate_attack: /Negar Ataque cancela o ataque e encerra a Fase de Batalha/,
    exiled_force: /efeito ativado em um monstro exige alvo válido/,
    harpies_feather_duster: /Vassoura de Penas da Harpia destrói/,
    heavy_storm: /Tempestade Pesada destrói Magias e Armadilhas de ambos os lados/,
    fissure: /Fissura escolhe o monstro adversário com menor ATK/,
    smashing_ground: /Terremoto Devastador escolhe o monstro adversário com maior DEF/,
    upstart_goblin: /Duende Ganancioso compra uma carta e concede 1000 LP ao oponente/,
    solemn_judgment: /Julgamento Solene paga metade/,
    fake_trap: /MRD: Fake Trap substitui a própria destruição e protege Armadilhas contra Tempestade Pesada/,
    elegant_egotist: /MRD: Elegant Egotist escolhe Harpie Lady Sisters da mão ou do Deck e faz Invocação-Especial/,
    magic_jammer: /MRD: Magic Jammer descarta a carta escolhida, nega e destrói a Magia ativada/,
    seven_tools_of_the_bandit: /MRD: Seven Tools of the Bandit paga 1000 LP e nega a ativação de uma Armadilha/,
    horn_of_heaven: /MRD: Horn of Heaven tributa um monstro próprio e nega a Invocação Normal rival/,
    skill_drain: /Skill Drain nega o efeito de um monstro/,
    torrential_tribute: /Tributo Torrencial responde à Invocação/,
    book_of_moon: /Livro da Lua coloca um monstro face-up em Defesa virado para baixo/,
    giant_trunade: /Grande Trunada devolve Magias e Armadilhas às mãos em vez de destruí-las/,
    dark_factory_mass_production: /Fábrica Sombria abre a seleção e recupera os dois Monstros Normais escolhidos/,
    dust_tornado: /Tornado de Poeira destrói a Magia\/Armadilha alvo/,
    ring_of_destruction: /Anel da Destruição só responde no turno rival e destrói monstro elegível, causando dano aos dois/,
    graceful_charity: /Caridade Graciosa compra três cartas e descarta as duas escolhidas pelo jogador/,
    tribute_to_the_doomed: /Tributo aos Condenados paga o descarte e destrói o monstro-alvo/,
    card_destruction: /Destruição de Cartas descarta as mãos/,
    sangan: /Sangan abre a seleção de monstros/,
    witch_of_the_black_forest: /Bruxa da Floresta Negra abre a seleção de monstros/,
    trap_hole: /LOB: Buraco Armadilha (?:só responde à Invocação Normal com a face para cima em Ataque|não responde à Invocação por Virar)/,
    final_flame: /LOB: efeitos de dano direto aplicam os valores corretos/,
    tremendous_fire: /MRD: Tremendous Fire causa 1000 de dano a cada duelista/,
    time_wizard: /MRD: Time Wizard resolve cara contra o campo rival e coroa contra o próprio campo/,
    barrel_dragon: /MRD: Barrel Dragon destrói o alvo com pelo menos duas caras em três lançamentos/,
    catapult_turtle: /MRD: Catapult Turtle oferece outro monstro como Tributo e causa metade do ATK dele/,
    shield_and_sword: /MRD: Shield & Sword troca os atributos originais dos monstros que estavam face-up ao resolver/,
    mask_of_darkness: /MRD: Máscara das Trevas recupera uma Armadilha escolhida no Cemitério após ser revelada/,
    magician_of_faith: /MRD: Magician of Faith recupera uma Magia escolhida do Cemitério após ser virada/,
    princess_of_tsurugi: /MRD: Princess of Tsurugi causa 500 de dano por Magia\/Armadilha que o oponente controla/,
    immortal_of_thunder: /MRD: The Immortal of Thunder ganha 3000 LP e cobra a penalidade ao chegar ao Cemitério/,
    white_magical_hat: /MRD: White Magical Hat descarta uma carta da mão rival depois de causar dano de batalha/,
    masked_sorcerer: /MRD: Masked Sorcerer compra uma carta quando causa dano de batalha/,
    the_bistro_butcher: /MRD: The Bistro Butcher faz o oponente comprar duas cartas após dano de batalha/,
    cannon_soldier: /MRD: Cannon Soldier pode tributar repetidamente monstros aliados para causar 500 de dano/,
    block_attack: /MRD: Block Attack muda para Defesa um monstro rival em Ataque/,
    share_the_pain: /MRD: Share the Pain deixa cada duelista escolher e tributar seu próprio monstro/,
    soul_release: /MRD: Soul Release baneia as cartas selecionadas em ambos os Cemitérios/,
    the_cheerful_coffin: /MRD: The Cheerful Coffin permite descartar até três monstros escolhidos da mão/,
    robbin_goblin: /MRD: Robbin' Goblin faz o oponente descartar após o dano de batalha de um monstro aliado/,
    sword_of_deep_seated: /MRD: Sword of Deep-Seated equipa qualquer monstro e volta ao topo do Deck quando enviada ao Cemitério/,
    germ_infection: /MRD: Germ Infection reduz 300 ATK durante a Fase de Apoio do monstro equipado, exceto se for Máquina/,
    paralyzing_potion: /MRD: Paralyzing Potion impede monstros não-Máquina equipados de atacar/,
    ring_of_magnetism: /MRD: Ring of Magnetism restringe ataques ao monstro aliado equipado e reduz seus atributos/,
    stim_pack: /MRD: Stim-Pack dá 700 ATK e reduz 200 ATK a cada Fase de Apoio do controlador da Magia/,
    sanga_of_the_thunder: /MRD: Sanga, Kazejin e Suijin compartilham o efeito rápido que zera o ATK apenas durante o cálculo de dano/,
    kazejin: /MRD: Sanga, Kazejin e Suijin compartilham o efeito rápido que zera o ATK apenas durante o cálculo de dano/,
    suijin: /MRD: Sanga, Kazejin e Suijin compartilham o efeito rápido que zera o ATK apenas durante o cálculo de dano/,
    mystic_lamp: /MRD: as cinco famílias de monstros que atacam diretamente ignoram monstros rivais/,
    leghul: /MRD: as cinco famílias de monstros que atacam diretamente ignoram monstros rivais/,
    ooguchi: /MRD: as cinco famílias de monstros que atacam diretamente ignoram monstros rivais/,
    jinzo_7: /MRD: as cinco famílias de monstros que atacam diretamente ignoram monstros rivais/,
    rainbow_flower: /MRD: as cinco famílias de monstros que atacam diretamente ignoram monstros rivais/,
    hoshiningen: /MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo/,
    star_boy: /MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo/,
    little_chimera: /MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo/,
    milus_radiant: /MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo/,
    bladefly: /MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo/,
    witchs_apprentice: /MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo/,
    muka_muka: /MRD: Muka Muka ganha 300 ATK\/DEF por carta na mão e Shadow Ghoul ganha 100 ATK por monstro no Cemitério/,
    shadow_ghoul: /MRD: Muka Muka ganha 300 ATK\/DEF por carta na mão e Shadow Ghoul ganha 100 ATK por monstro no Cemitério/,
    lava_battleguard: /MRD: Lava Battleguard e Swamp Battleguard recebem \+500 ATK quando o parceiro está face-up/,
    swamp_battleguard: /MRD: Lava Battleguard e Swamp Battleguard recebem \+500 ATK quando o parceiro está face-up/,
    crass_clown: /MRD: Crass Clown devolve um monstro rival à mão quando muda de Defesa para Ataque/,
    dream_clown: /MRD: Dream Clown destrói um monstro rival quando muda de Ataque para Defesa/,
    tainted_wisdom: /MRD: Tainted Wisdom embaralha o Deck quando muda de Ataque para Defesa/,
    the_little_swordsman_of_aile: /MRD: The Little Swordsman of Aile tributa outro monstro e ganha 700 ATK/,
    big_eye: /MRD: Big Eye permite reorganizar cinco cartas do topo em ordem de compra escolhida/,
    yado_karu: /MRD: Yado Karu devolve a mão ao Deck, embaralha e compra a mesma quantidade/,
    dragon_piper: /MRD: Dragon Piper destrói Dragon Capture Jar face-up e muda Dragões face-up para Ataque/,
    the_unhappy_maiden: /MRD: The Unhappy Maiden encerra a Fase de Batalha quando destruída em batalha/,
    hinotama: /LOB: efeitos de dano direto aplicam os valores corretos/,
    sparks: /LOB: efeitos de dano direto aplicam os valores corretos/,
    blue_medicine: /TP1: Blue Medicine recupera exatamente 400 LP/,
    raimei: /TP1: Raimei causa exatamente 300 LP de dano ao oponente/,
    goblins_secret_remedy: /LOB: cartas de recuperação restauram os LP corretos/,
    red_medicine: /LOB: cartas de recuperação restauram os LP corretos/,
    remove_trap: /LOB: Remove Trap destrói apenas uma Armadilha virada para cima/,
    gravedigger_ghoul: /LOB: Gravedigger Ghoul abre a seleção e bane até dois monstros escolhidos do Cemitério rival/,
    stop_defense: /LOB: Stop Defense vira para cima o monstro rival em Defesa/,
    two_pronged_attack: /LOB: Two-Pronged Attack destrói exatamente dois monstros próprios e um rival selecionados/,
    swords_of_revealing_light: /LOB: Swords of Revealing Light revela monstros e bloqueia ataques/,
    dragon_capture_jar: /LOB: Dragon Capture Jar fixa Dragões em Defesa/,
    forest: /LOB: Magias de Campo aplicam o bônus correto por Raça/,
    mountain: /LOB: Magias de Campo aplicam o bônus correto por Raça/,
    sogen: /LOB: Magias de Campo aplicam o bônus correto por Raça/,
    umi: /LOB: Magias de Campo aplicam o bônus correto por Raça/,
    wasteland: /LOB: Magias de Campo aplicam o bônus correto por Raça/,
    yami: /LOB: Magias de Campo aplicam o bônus correto por Raça/,
    beast_fangs: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    book_of_secret_arts: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    dark_energy: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    dragon_treasure: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    electro_whip: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    follow_wind: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    laser_cannon_armor: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    legendary_sword: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    machine_conversion_factory: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    mystical_moon: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    power_of_kaishin: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    raise_body_heat: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    silver_bow_and_arrow: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    vile_germs: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    violet_crystal: /LOB: Equipamentos dão bônus apenas à Raça correta/,
    man_eater_bug: /LOB: efeitos de Virar resolvem pelos eventos corretos/,
    armed_ninja: /LOB: efeitos de Virar resolvem pelos eventos corretos/,
    hane_hane: /LOB: efeitos de Virar resolvem pelos eventos corretos/,
    reaper_of_the_cards: /LOB: efeitos de Virar resolvem pelos eventos corretos/,
    exodia_piece: /LOB: reunir as cinco partes de Exodia encerra o duelo/,
    change_of_heart: /Yugi: Change of Heart toma o controle/,
    soul_exchange: /Yugi: Soul Exchange obriga usar o monstro rival escolhido como tributo/,
    de_spell: /Yugi: De-Spell destrói Magia colocada/,
    dian_keto_cure_master: /Yugi: Dian Keto the Cure Master recupera exatamente 1000 LP/,
    last_will: /Yugi: Last Will abre escolha e Invoca do Deck um monstro com até 1500 ATK/,
    sword_of_dark_destruction: /Yugi: Sword of Dark Destruction modifica ATK e DEF/,
    castle_walls: /Yugi: Castle Walls aumenta DEF em 500/,
    reinforcements_trap: /Yugi: Reinforcements aumenta ATK em 500/,
    reverse_trap: /Yugi: Reverse Trap inverte os modificadores de ATK\/DEF/,
    waboku: /Yugi: Waboku impede dano de batalha e destruição dos monstros do controlador/,
    ultimate_offering: /Yugi: Ultimate Offering cobra 500 LP por cada Invocação\/Colocação que concede/,
    wall_of_illusion: /Yugi: Wall of Illusion devolve para a mão o atacante que permanece no campo/,
    the_stern_mystic: /Yugi: The Stern Mystic mostra uma janela privada de 2 segundos com todas as cartas colocadas/,
    invigoration: /Kaiba: Invigoration equipa um monstro TERRA com \+400 ATK e -200 DEF/,
    elfs_light: /TP1: cada equipamento concede \+400 ATK e -200 DEF somente ao atributo correto/,
    steel_shell: /TP1: cada equipamento concede \+400 ATK e -200 DEF somente ao atributo correto/,
    burning_spear: /TP1: cada equipamento concede \+400 ATK e -200 DEF somente ao atributo correto/,
    gust_fan: /TP1: cada equipamento concede \+400 ATK e -200 DEF somente ao atributo correto/,
    goddess_with_the_third_eye: /TP1: os três substitutos de material de Fusão podem substituir apenas um material nomeado/,
    beastking_of_the_swamps: /TP1: os três substitutos de material de Fusão podem substituir apenas um material nomeado/,
    versago_the_destroyer: /TP1: os três substitutos de material de Fusão podem substituir apenas um material nomeado/,
    patrol_robo: /TP1: Patrol Robo só ativa na Fase de Preparação e revela privadamente uma carta colocada elegível/,
    wodan_the_resident_of_the_forest: /TP1: Wodan ganha \+100 ATK por cada Planta face-up em qualquer campo, não conta monstros colocados e recalcula dinamicamente/,
    ookazi: /Kaiba: Ookazi causa 800 de dano direto/,
    the_inexperienced_spy: /Kaiba: The Inexperienced Spy revela em particular apenas uma carta aleatória/,
    ancient_telescope: /Kaiba: Ancient Telescope mostra em particular até cinco cartas/,
    just_desserts: /Kaiba: Just Desserts causa 500 de dano por monstro rival/,
    the_flute_of_summoning_dragon: /Kaiba: The Flute of Summoning Dragon escolhe e Invoca por Invocação-Especial/,
    lord_of_d: /Kaiba: Lord of D\. impede os dois duelistas de escolher Dragões como alvos/,
    mysterious_puppeteer: /Kaiba: Mysterious Puppeteer ganha 500 LP quando outro monstro/,
    the_wicked_worm_beast: /Kaiba: The Wicked Worm Beast retorna à mão na Fase Final/,
    cocoon_of_evolution: /MRD: família Cocoon\/Petit Moth valida equipagem, estatísticas e turnos exatos de evolução/,
    larvae_moth: /MRD: família Cocoon\/Petit Moth valida equipagem, estatísticas e turnos exatos de evolução/,
    great_moth: /MRD: família Cocoon\/Petit Moth valida equipagem, estatísticas e turnos exatos de evolução/,
    queens_double: /MRD: Queen's Double pode atacar diretamente mesmo quando o oponente controla monstros/,
    dark_elf: /MRD: Dark Elf paga 1000 LP ao declarar ataque e recusa o ataque se não pode pagar/,
    electric_lizard: /MRD: Electric Lizard impede o atacante não-Zumbi no turno seguinte de seu controlador/,
    kuriboh: /MRD: Kuriboh é descartado da mão para impedir dano de batalha de ataque rival/,
    thunder_dragon: /MRD: Thunder Dragon descarta a si mesmo e busca até duas cópias no Deck/,
    jirai_gumo: /MRD: Jirai Gumo asks the controller to call the coin before tossing and resolves a correct call/,
    blast_juggler: /MRD: Blast Juggler tributes itself and destroys exactly two selected face-up monsters with ATK up to 1000/,
    castle_of_dark_illusions: /MRD: Castle of Dark Illusions boosts face-up Zombies on flip and gains one 200-point increment per eligible Standby Phase/,
    pumpking: /MRD: Pumpking gains 100 ATK\/DEF while Castle is face-up and resets its counted bonus when Castle leaves/,
    steel_scorpion: /MRD: Steel Scorpion marca não-Máquina que o ataca e destrói na Fase Final do segundo turno posterior do atacante/,
    insect_soldiers_of_the_sky: /MRD: Insect Soldiers of the Sky gains 1000 ATK only while attacking a WIND monster during damage calculation/,
    mushroom_man_2: /MRD: Mushroom Man #2 pays 500 LP at its controller's own End Phase and permanently transfers control/,
    gaia_power: /Spell Ruler: as seis Magias de Campo concedem \+500 ATK e -400 DEF apenas ao atributo correspondente/,
    luminous_spark: /Spell Ruler: as seis Magias de Campo concedem \+500 ATK e -400 DEF apenas ao atributo correspondente/,
    molten_destruction: /Spell Ruler: as seis Magias de Campo concedem \+500 ATK e -400 DEF apenas ao atributo correspondente/,
    rising_air_current: /Spell Ruler: as seis Magias de Campo concedem \+500 ATK e -400 DEF apenas ao atributo correspondente/,
    umiiruka: /Spell Ruler: as seis Magias de Campo concedem \+500 ATK e -400 DEF apenas ao atributo correspondente/,
    mystic_plasma_zone: /Spell Ruler: as seis Magias de Campo concedem \+500 ATK e -400 DEF apenas ao atributo correspondente/,
    axe_of_despair: /Spell Ruler: Axe of Despair permite tributar um monstro para voltar ao topo do Deck/,
    megamorph: /Spell Ruler: Megamorph dobra o ATK quando seus LP são menores e reduz pela metade caso contrário/,
    black_pendant: /Spell Ruler: Black Pendant causa 500 de dano quando é enviado do campo ao Cemitério/,
    horn_of_light: /Spell Ruler: Horn of Light paga 500 LP opcionalmente e retorna ao topo do Deck/,
    horn_of_the_unicorn: /Spell Ruler: Horn of the Unicorn retorna ao topo do Deck quando deixa o campo/,
    malevolent_nuzzler: /Spell Ruler: Malevolent Nuzzler permite recusar o custo de 500 LP e permanecer no Cemitério/,
    rush_recklessly: /Spell Ruler: Rush Recklessly aumenta ATK em 700 até o fim do turno/,
    chorus_of_sanctuary: /Spell Ruler: Chorus of Sanctuary aumenta a DEF dos monstros face-up até o fim do turno/,
    maha_vailo: /Spell Ruler: Maha Vailo ganha 500 ATK por Magia de Equipamento anexada/,
    cyber_jar: /Spell Ruler: Cyber Jar destrói todos os monstros, revela até cinco cartas de cada Deck e distribui monstros de Nível 4 ou menos/,
    hiros_shadow_scout: /Spell Ruler: Hiro's Shadow Scout faz o oponente comprar três cartas, revela-as e envia todas as Magias ao Cemitério/,
    weather_report: /Spell Ruler: Weather Report destrói Espadas da Luz Reveladora do oponente e concede uma segunda Fase de Batalha/,
    invader_of_the_throne: /Spell Ruler: Invader of the Throne troca o controle com um monstro adversário escolhido/,
    spear_cretin: /Spell Ruler: Spear Cretin revive 1 monstro de cada Cemitério quando vai ao Cemitério depois de ser virado/,
    toon_world: /Spell Ruler Toon: Toon World cobra 1000 LP na ativação e permanece como Magia Contínua/,
    toon_mermaid: /Spell Ruler Toon: Toon Mermaid exige Toon World, não exige Tributo e entra face-up/,
    toon_summoned_skull: /Spell Ruler Toon: Toon Summoned Skull exige exatamente 1 Tributo próprio/,
    manga_ryu_ran: /Spell Ruler Toon: Manga Ryu-Ran e Blue-Eyes Toon Dragon exigem exatamente 2 Tributos próprios/,
    blue_eyes_toon_dragon: /Spell Ruler Toon: Manga Ryu-Ran e Blue-Eyes Toon Dragon exigem exatamente 2 Tributos próprios/,
    relinquished: /Relinquished: absorve um monstro rival como Equipamento e copia ATK\/DEF originais/,
    snatch_steal: /Spell Ruler control: Snatch Steal assume o controle/,
    spellbinding_circle: /Spell Ruler control: Spellbinding Circle bloqueia ataques/,
    darkness_approaches: /Spell Ruler control: Darkness Approaches descarta duas cartas escolhidas/,
    confiscation: /Spell Ruler hand control: Confiscation inspeciona a mão do oponente em privado/,
    delinquent_duo: /Spell Ruler hand control: Delinquent Duo descarta 1 aleatória e depois 1 escolhida/,
    the_forceful_sentry: /Spell Ruler hand control: The Forceful Sentry devolve a carta escolhida da mão ao Deck/,
    chain_energy: /Spell Ruler hand control: Chain Energy cobra cada cópia ativa por Invocação Normal/,
    tailor_of_the_fickle: /Tailor of the Fickle passa pela escolha do Equipamento e do novo alvo compatível/,
    fairys_hand_mirror: /Fairy's Hand Mirror redireciona uma Magia adversária de um monstro para outro alvo legal/,
    eternal_rest: /Eternal Rest destrói todos os monstros equipados nos dois campos/,
    gravekeepers_servant: /Gravekeeper's Servant envia a carta do topo do Deck antes do ataque/,
    toll: /Toll acumula cada cópia ativa e cobra 500 LP por ataque/,
    messenger_of_peace: /Messenger of Peace impede ataque com ATK atual igual ou superior a 1500/,
    banisher_of_the_light: /Banisher of the Light baneia monstros e Magias enviados ao Cemitério/,
    giant_rat: /Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500/,
    ufo_turtle: /Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500/,
    mother_grizzly: /Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500/,
    flying_kamakiri_1: /Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500/,
    shining_angel: /Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500/,
    mystic_tomato: /Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500/,
    giant_germ: /Spell Ruler deck recruiters: Giant Germ causa 500 de dano e pode Invocar vários Giant Germs/,
    nimble_momonga: /Spell Ruler deck recruiters: Nimble Momonga recupera 1000 LP e pode Invocar cópias/,
    senju_of_the_thousand_hands: /Spell Ruler deck recruiters: Senju busca um Monstro de Ritual após Invocação Normal/,
    sonic_bird: /Spell Ruler deck recruiters: Sonic Bird busca uma Magia de Ritual após Invocação por Virar/,
    ameba: /Spell Ruler reactive effects: Ameba causa 2000 de dano ao adversário quando Snatch Steal muda seu controle/,
    griggle: /Spell Ruler reactive effects: Griggle recupera 3000 LP do controlador anterior quando é transferido ao rival/,
    electric_snake: /Spell Ruler reactive effects: Electric Snake compra 2 quando Confiscation a descarta da mão rival/,
    minar: /Spell Ruler reactive effects: Minar causa 1000 de dano quando é descartado por Delinquent Duo/,
    penguin_knight: /Spell Ruler reactive effects: Penguin Knight recicla o Cemitério ao ser enviado do Deck por/,
    boar_soldier: /Spell Ruler combat modifiers: Boar Soldier só é legal por Invocação por Virar; Normal face-up é destruído e Especial é recusada/,
    dark_zebra: /Spell Ruler combat modifiers: Dark Zebra muda para Defesa na Preparação apenas se for a única carta controlada/,
    flash_assailant: /Spell Ruler combat modifiers: Flash Assailant perde 400 ATK\/DEF por carta na mão de seu controlador/,
    karate_man: /Spell Ruler combat modifiers: Karate Man dobra o ATK original uma vez por turno e é destruído na Fase Final/,
    jigen_bakudan: /Spell Ruler remaining: Jigen Bakudan tributa a si mesmo na Preparação e destrói os outros monstros próprios/,
    curse_of_fiend: /Spell Ruler remaining: Curse of Fiend troca as posições de todos os monstros face-up na Preparação/,
    painful_choice: /Spell Ruler remaining: Painful Choice deixa o adversário escolher uma das cinco cartas reveladas/,
    final_destiny: /Spell Ruler remaining: Final Destiny exige cinco descartes como custo antes de destruir o campo/,
    ceremonial_bell: /Spell Ruler remaining: Ceremonial Bell revela as duas mãos enquanto permanecer face-up/,
    kotodama: /Spell Ruler remaining: Kotodama destrói todos os monstros face-up com nomes repetidos/,
    eatgaboon: /Spell Ruler remaining: Eatgaboon destrói apenas Invocação Normal rival que atende ao limite de 500/,
    house_of_adhesive_tape: /Spell Ruler remaining: House of Adhesive Tape destrói apenas Invocação Normal rival que atende ao limite de 500/,
    snake_fang: /Spell Ruler remaining: Snake Fang reduz DEF em 500 até o fim do turno/,
    the_reliable_guardian: /Spell Ruler remaining: The Reliable Guardian concede 700 DEF ao monstro escolhido/,
    dna_surgery: /DNA Surgery escolhe Tipo e só afeta monstros face-up/,
    ground_collapse: /Ground Collapse bloqueia zonas distintas dos dois duelistas/,
    dimensionhole: /Dimensionhole bane o próprio monstro, reserva a zona/,
    magical_labyrinth: /Spell Ruler procedure: Magical Labyrinth só equipa Labyrinth Wall e tributa para Invocar Wall Shadow do Deck/
  };
  assert.deepEqual(new Set(Object.keys(testTitleByKey)), VALIDATED_EFFECT_KEYS);
  for (const [key, title] of Object.entries(testTitleByKey)) {
    assert.match(behaviorTests, title, `VALIDATED_EFFECT_KEYS contém ${key}, mas falta teste comportamental`);
  }
});


test('os três substitutos de material de Fusão TP1 são aprovados apenas após testes comportamentais', () => {
  const substitutes = [
    [53493204, 'Goddess with the Third Eye'],
    [99426834, 'Beastking of the Swamps'],
    [50259460, 'Versago the Destroyer']
  ];
  const { CURATED_CARD_IDS } = require('../src/game/card-pool');
  for (const [id, name] of substitutes) {
    const candidate = { id, name, card_type: 'Effect Monster', first_tcg_date: '2002-09-01' };
    assert.equal(hasImplementedEffect(candidate), true, `${name} tem regra implementada`);
    assert.equal(hasValidatedEffect(candidate), true, `${name} tem teste comportamental`);
    assert.equal(isApprovedGameCard(candidate), true, `${name} pode entrar no catálogo TP1`);
    assert.ok(CURATED_CARD_IDS.includes(id), `${name} tem ID explicitamente liberado`);
    assert.equal(isApprovedGameCard({ ...candidate, first_tcg_date: '2004-01-01' }), false, `${name} rejeita lançamento posterior ao corte clássico`);
  }
});

test('Fusões clássicas são aprovadas apenas com tipo Fusion Monster e data TCG válida', () => {
  const fusionIds = [41462083, 54752875, 11901678, 45231177, 25655502, 89112729, 28593363, 15237615, 51828629, 9653271, 19066538, 94905343, 99551425, 56907389, 74703140, 2504891];
  for (const id of fusionIds) {
    const card = { id, card_type: 'Fusion Monster', first_tcg_date: '2002-06-26' };
    assert.equal(hasValidatedSummonMechanic(card), true, `Fusão ${id}`);
    assert.equal(isApprovedGameCard(card), true, `Fusão ${id}`);
  }
  assert.equal(isApprovedGameCard({ id: 41462083, card_type: 'Fusion Effect Monster', first_tcg_date: '2002-06-26' }), false);
  assert.equal(isApprovedGameCard({ id: 41462083, card_type: 'Fusion Monster', first_tcg_date: '2004-01-01' }), false);
});


test('as seis Fusões MRD antes bloqueadas agora são aprovadas por ID e tipo após validar suas receitas', () => {
  const cards = [
    [19066538, 'Roaring Ocean Snake'], [94905343, 'Rabid Horseman'], [99551425, 'Labyrinth Tank'],
    [56907389, 'Musician King'], [74703140, 'Punished Eagle'], [2504891, 'Skull Knight']
  ];
  for (const [id, name] of cards) {
    const candidate = { id, name, card_type: 'Fusion Monster', first_tcg_date: '2002-06-26' };
    assert.equal(hasValidatedSummonMechanic(candidate), true, `${name} tem procedimento validado`);
    assert.equal(isApprovedGameCard(candidate), true, `${name} pode entrar no catálogo MRD`);
    assert.equal(isApprovedGameCard({ ...candidate, card_type: 'Fusion Effect Monster' }), false, `${name} rejeita tipo divergente`);
    assert.equal(isApprovedGameCard({ ...candidate, first_tcg_date: '2004-01-01' }), false, `${name} rejeita lançamento fora do corte clássico`);
  }
  assert.equal(isApprovedGameCard({ id: 990501, name: 'Fusão MRD não validada', card_type: 'Fusion Monster', first_tcg_date: '2002-06-26' }), false,
    'cartas de Fusão sem ID curado continuam bloqueadas');
});

test('Monstros de Ritual sem efeito e suas Magias dedicadas são aprovados pela regra de Invocação-Ritual', () => {
  for (const id of [91782219, 4849037, 30243636]) {
    const card = { id, card_type: 'Ritual Monster', first_tcg_date: '2002-09-16' };
    assert.equal(hasValidatedSummonMechanic(card), true, `Ritual ${id}`);
    assert.equal(isApprovedGameCard(card), true, `Ritual ${id}`);
  }
  for (const id of [76806714, 43417563, 80811661, 41426869]) {
    assert.equal(isApprovedGameCard({ id, card_type: 'Spell Card', first_tcg_date: '2002-09-16' }), true, `Magia de Ritual ${id}`);
  }
  const relinquished = { id: 64631466, name: 'Relinquished', card_type: 'Ritual Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(relinquished), true, 'Relinquished tem efeito próprio coberto por handler e testes');
  assert.equal(isApprovedGameCard(relinquished), true, 'Relinquished é liberado pela trilha de efeito validado, não pela lista de Rituais sem efeito');
});


test('o manifesto LOB contém 126 nomes únicos e aprova cartas do conjunto pelo nome oficial', () => {
  const { PACK_CARD_NAMES, SET_NAME, FUSION_MONSTER_NAMES } = require('../src/game/legend-blue-eyes-pack');
  assert.equal(SET_NAME, 'Legend of Blue Eyes White Dragon');
  assert.equal(PACK_CARD_NAMES.length, 126);
  assert.equal(new Set(PACK_CARD_NAMES).size, 126);
  assert.equal(isApprovedGameCard({ id: 990001, name: 'Final Flame', card_type: 'Spell Card' }), true);
  assert.equal(isApprovedGameCard({ id: 990002, name: 'Blue-Eyes White Dragon', card_type: 'Normal Monster' }), true);
  assert.equal(FUSION_MONSTER_NAMES.length, 10);
  for (const [index, name] of FUSION_MONSTER_NAMES.entries()) {
    const fusion = { id: 990100 + index, name, card_type: 'Fusion Monster' };
    assert.equal(hasValidatedSummonMechanic(fusion), true, `${name} deve usar a regra dedicada de Fusão`);
    assert.equal(isApprovedGameCard(fusion), true, `${name} deve ficar disponível no catálogo`);
    assert.equal(hasValidatedSummonMechanic({ ...fusion, card_type: 'Fusion Effect Monster' }), false, `${name} não deve ser liberado com tipo incompatível`);
  }
});
