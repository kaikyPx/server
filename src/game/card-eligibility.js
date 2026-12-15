'use strict';

const { getEffectDefinition } = require('./effects.registry');
const { SHOP_SINGLE_ONLY_IDS, isShopSingleOnlyCard } = require('./shop-single-only-cards');
const { IMPLEMENTED_EFFECT_KEYS, VALIDATED_EFFECT_KEYS } = require('./effect-coverage');
const { PACK_CARDS } = require('./shop.rules');
const { CLASSIC_CUTOFF, validReleaseDate } = require('./classic-release');
const { CURATED_FUSION_MONSTER_IDS, CURATED_RITUAL_MONSTER_IDS, CURATED_RITUAL_SPELL_IDS, CURATED_PROCEDURE_MONSTER_IDS } = require('./card-pool');
const { PACK_CARD_NAMES, FUSION_MONSTER_NAMES } = require('./legend-blue-eyes-pack');
const { YUGI_DECK_CARD_NAMES } = require('./starter-deck-yugi');
const { KAIBA_DECK_CARD_NAMES } = require('./starter-deck-kaiba');
const { JOEY_DECK_CARD_NAMES } = require('./starter-deck-joey');
const { PEGASUS_DECK_CARD_NAMES } = require('./starter-deck-pegasus');
const { METAL_RAIDERS_VALIDATED_EFFECT_NAMES } = require('./metal-raiders-pack');
const { TOURNAMENT_PACK_CARD_NAMES } = require('./tournament-pack');
const { TOURNAMENT_PACK_2_NAMES } = require('./tournament-pack-2');
const { TOURNAMENT_PACK_3_NAMES } = require('./tournament-pack-3');
const { CARD_NAMES: PSV_CARD_NAMES } = require('./pharaohs-servant');
const { SPELL_RULER_CARD_NAMES, SPELL_RULER_CATALOG_CARD_IDS } = require('./spell-ruler-pack');
const { CARD_NAMES: LON_CARD_NAMES, VERIFIED_NORMAL_IDS: LON_NORMAL_IDS, VERIFIED_FUSION_IDS: LON_FUSION_IDS } = require('./labyrinth-of-nightmare');
const { verifiedClassicNormalFallback, isCatalogRepairNormalName } = require('./classic-normal-date-recovery');
const NORMALIZE = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const LOB_CARD_NAMES = new Set(PACK_CARD_NAMES.map(NORMALIZE));
const LOB_FUSION_NAMES = new Set(FUSION_MONSTER_NAMES.map(NORMALIZE));
const YUGI_CARD_NAMES = new Set(YUGI_DECK_CARD_NAMES.map(NORMALIZE));
const KAIBA_CARD_NAMES = new Set(KAIBA_DECK_CARD_NAMES.map(NORMALIZE));
const JOEY_CARD_NAMES = new Set(JOEY_DECK_CARD_NAMES.map(NORMALIZE));
const PEGASUS_CARD_NAMES = new Set(PEGASUS_DECK_CARD_NAMES.map(NORMALIZE));
const MRD_VALIDATED_EFFECT_NAMES = new Set(METAL_RAIDERS_VALIDATED_EFFECT_NAMES.map(NORMALIZE));
const TOURNAMENT_PACK_NAMES = new Set(TOURNAMENT_PACK_CARD_NAMES.map(NORMALIZE));
const TOURNAMENT_PACK_2_NAME_SET = new Set(TOURNAMENT_PACK_2_NAMES.map(NORMALIZE));
const TOURNAMENT_PACK_3_NAME_SET = new Set(TOURNAMENT_PACK_3_NAMES.map(NORMALIZE));
const PSV_NAMES = new Set(PSV_CARD_NAMES.map(NORMALIZE));
const LON_NAMES = new Set(LON_CARD_NAMES.map(NORMALIZE));
const LON_CANONICAL_NORMAL_BY_NAME = new Map(Object.entries(LON_NORMAL_IDS).map(([name,id])=>[NORMALIZE(name),id]));
const LON_CANONICAL_NORMAL_IDS = new Set(Object.values(LON_NORMAL_IDS));
const LON_CANONICAL_FUSION_IDS = new Set(Object.values(LON_FUSION_IDS));
const SPELL_RULER_NAMES = new Set(SPELL_RULER_CARD_NAMES.map(NORMALIZE));
const SPELL_RULER_CATALOG_ID_SET = new Set(SPELL_RULER_CATALOG_CARD_IDS);
const SPELL_RULER_NORMAL_MONSTER_IDS = new Set([7892180, 29692206, 56789759]);

// Polimerização usa uma regra dedicada de Invocação-Fusão, coberta por testes de motor.
const POLYMERIZATION_ID = 24094653;
const FALLBACK_CLASSIC_IDS = new Set([
  ...PACK_CARDS.map(card => Number(card.id)),
  ...require('./effects.registry').supportedEffectCardIds.map(Number),
  ...CURATED_FUSION_MONSTER_IDS,
  ...LON_CANONICAL_NORMAL_IDS,
  ...CURATED_PROCEDURE_MONSTER_IDS,
  POLYMERIZATION_ID
]);

function typeOf(card) {
  return String(card?.card_type ?? card?.type ?? '').trim();
}

function cardIdOf(card) {
  const id = Number(card?.id ?? card?.card_id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function releaseDateOf(card) {
  const raw = card?.first_tcg_date ?? card?.firstTcgDate ?? card?.releaseDate;
  if (raw instanceof Date && Number.isFinite(raw.getTime())) return raw.toISOString().slice(0, 10);
  return validReleaseDate(raw);
}

function isClassicEligible(card) {
  const date = releaseDateOf(card);
  if (cardIdOf(card) === 10000020 && NORMALIZE(card?.name) === 'slifer the sky dragon' && /effect monster/i.test(typeOf(card))) return true;
  if (cardIdOf(card) === 10000010 && NORMALIZE(card?.name) === 'the winged dragon of ra' && /effect monster/i.test(typeOf(card))) return true;
  if (cardIdOf(card) === 10000000 && NORMALIZE(card?.name) === 'obelisk the tormentor' && /effect monster/i.test(typeOf(card))) return true;
  if (date) return date <= CLASSIC_CUTOFF;
  // As 38 impressões verificadas exigem SEMPRE ID + nome + tipo correto no fallback.
  if (isNormalMonster(card) && isCatalogRepairNormalName(card?.name)) return verifiedClassicNormalFallback(card);
  // Só usa fallback para IDs conhecidos no projeto; outros precisam de data TCG válida.
  return verifiedClassicNormalFallback(card) || FALLBACK_CLASSIC_IDS.has(cardIdOf(card)) || LOB_CARD_NAMES.has(NORMALIZE(card?.name)) || YUGI_CARD_NAMES.has(NORMALIZE(card?.name)) || KAIBA_CARD_NAMES.has(NORMALIZE(card?.name)) || JOEY_CARD_NAMES.has(NORMALIZE(card?.name)) || PEGASUS_CARD_NAMES.has(NORMALIZE(card?.name)) || MRD_VALIDATED_EFFECT_NAMES.has(NORMALIZE(card?.name)) || TOURNAMENT_PACK_NAMES.has(NORMALIZE(card?.name)) || SPELL_RULER_NAMES.has(NORMALIZE(card?.name)) || TOURNAMENT_PACK_2_NAME_SET.has(NORMALIZE(card?.name)) || TOURNAMENT_PACK_3_NAME_SET.has(NORMALIZE(card?.name)) || PSV_NAMES.has(NORMALIZE(card?.name)) || LON_NAMES.has(NORMALIZE(card?.name));
}

function isNormalMonster(card) {
  const type = typeOf(card);
  return /\bnormal monster\b/i.test(type) && !/token|skill card|rush duel|maximum monster/i.test(type);
}

// A aprovação em lote exige uma data TCG verificável: sem data, não é possível provar
// que a carta foi lançada até 31/12/2003, mesmo que seja um Monstro Normal.
function isVerifiedClassicNormalMonster(card) {
  if (!isNormalMonster(card)) return false;
  const date = releaseDateOf(card);
  return Boolean(date && date <= CLASSIC_CUTOFF);
}

function definitionMatchesCardType(definition, type) {
  if (!definition || !type) return false;
  if (definition.kind === 'spell') return /spell/i.test(type);
  if (definition.kind === 'trap') return /trap/i.test(type);
  if (definition.kind === 'monster') return /monster/i.test(type);
  return false;
}

function hasImplementedEffect(card) {
  const id = cardIdOf(card);
  if (!id) return false;
  const definition = getEffectDefinition({ id, name: card?.name });
  return Boolean(definition && IMPLEMENTED_EFFECT_KEYS.has(definition.key) && definitionMatchesCardType(definition, typeOf(card)));
}

function hasValidatedEffect(card) {
  const id = cardIdOf(card);
  if (!id) return false;
  // Esta exceção usa o caminho de Invocação-Fusão dedicado e testado em duel.engine.test.js.
  if (id === POLYMERIZATION_ID) return /spell/i.test(typeOf(card));
  const definition = getEffectDefinition({ id, name: card?.name });
  // PSV: apenas o passcode real da carta ganha aprovação, nunca um alias de nome.
  // O antigo ID 42431843 pertence a Ancient Brain; apenas o espadachim canônico recebe este efeito.
  // LON: nunca promover outro ID ao usar o nome de um efeito implementado.
  const lonPasscodes = { dark_necrofear:31829185, spirit_elimination:69832741, supply:44072894, bait_doll:7165085, destiny_board:94212438, spirit_message_i:31893528, spirit_message_n:67287533, spirit_message_a:94772232, spirit_message_l:30170981, card_of_safe_return:57953380, summoner_of_illusions:14644902, fusion_gate:33550694, de_fusion:95286165, ekibyo_drakmord:69954399, collected_power:7565547, fairy_box:21598948, chosen_one:21888494, blind_destruction:32015116, jam_breeding_machine:21770260, dreamsprite:8687195, jam_defender:21558682, revival_jam:31709826, riryoku_field:70344351, dark_spirit_of_the_silent:93599951, mask_of_restrict:29549364, the_last_warrior_from_another_planet:86099788, maryokutai:71466592, gilasaurus:45894482, jowgen_the_spiritualist:41855169, skull_lair:6733059, fairy_guardian:22419772, bazoo_the_soul_eater:40133511, kycoo_the_ghost_destroyer:88240808, lady_panther:38480590, crimson_sentry:28358902, the_forgiving_maiden:84080938, return_of_the_doomed:19827717, the_unfriendly_amazon:65475294, scroll_of_bewitchment:10352095, tornado_bird:71283180, miracle_dig:6343408, aqua_spirit:40916023, garuda_the_wind_spirit:12800777, spirit_of_flames:13522325, the_rock_spirit:76305638, soul_of_purity_and_light:77527210, deal_of_phantom:69122763, destruction_punch:5616412, the_emperors_holiday:68400115, lady_assailant_of_flames:90147755, fire_sorcerer:27132350, nuvia_the_wicked:12953226, zombyra_the_dark:88472456, mask_of_dispel:20765952, hysteric_fairy:21297224, amazoness_archer:91869203, royal_command:33950246, tornado_wall:18605135, spiritualism:15866454, mask_of_brutality:82432018, mask_of_the_accursed:56948373, dragonic_attack:32437102, cyclon_laser:5494820, graverobbers_retribution:33737664, cure_mermaid:85802526, spirit_of_the_breeze:53530069, dancing_fairy:90925163, darklord_marie:57579381, fire_princess:64752646, lightning_blade:55226821, offerings_to_the_doomed:19230407, jar_of_greed:83968380, infinite_cards:94163677,
    the_dark_door:30606547, vengeful_bog_spirit:95220856, mask_of_weakness:57882509,
    mage_power:83746708, united_we_stand:56747793 };
  if (lonPasscodes[definition?.key] && id !== lonPasscodes[definition.key]) return false;
  if (definition?.key === 'the_little_swordsman_of_aile' && id !== 25109950) return false;
  if (definition?.key === 'needle_worm' && id !== 81843628) return false;
  if (definition?.key === 'anti_raigeki' && id !== 42364257) return false;
  if (definition?.key === 'major_riot' && id !== 9074847) return false;
  if (definition?.key === 'magical_hats' && id !== 81210420) return false;
  if (definition?.key === 'prohibition' && id !== 43711255) return false;
  if (definition?.key === 'shift' && id !== 59560625) return false;
  if (definition?.key === 'parasite_paracide' && id !== 27911549) return false;
  if (definition?.key === 'thousand_eyes_restrict' && id !== 63519819) return false;
  if (definition?.key === 'morphing_jar_2' && id !== 79106360) return false;
  if (definition?.key === 'graverobber' && id !== 61705417) return false;
  return Boolean(definition
    && IMPLEMENTED_EFFECT_KEYS.has(definition.key)
    && VALIDATED_EFFECT_KEYS.has(definition.key)
    && definitionMatchesCardType(definition, typeOf(card)));
}

function hasValidatedSummonMechanic(card) {
  const id = cardIdOf(card);
  const type = typeOf(card);
  if (!id || !type) return false;
  // Fusões/Rituais seguem regras de procedimento; Gate Guardian usa procedimento próprio de tributos, com validação separada.
  if (CURATED_FUSION_MONSTER_IDS.includes(id) || LOB_FUSION_NAMES.has(NORMALIZE(card?.name))) return /^fusion monster$/i.test(type);
  // Monstros de Ritual com efeito (por exemplo, Relinquished) entram pela whitelist
  // de efeitos validados; esta trilha continua reservada aos Rituais sem efeito.
  if (CURATED_RITUAL_MONSTER_IDS.includes(id)) return /^ritual monster$/i.test(type);
  if (CURATED_RITUAL_SPELL_IDS.includes(id)) return /spell/i.test(type);
  // Gate Guardian e Wall Shadow são Monstros de Efeito com procedimentos dedicados.
  if (CURATED_PROCEDURE_MONSTER_IDS.includes(id)) return /^effect monster$/i.test(type);
  return false;
}

function isApprovedGameCard(card) {
  if (!card || !cardIdOf(card) || !isClassicEligible(card)) return false;
  // IDs avulsos reservados não podem ser habilitados com um tipo falsificado.
  if (SHOP_SINGLE_ONLY_IDS.includes(cardIdOf(card)) && !isShopSingleOnlyCard(card)) return false;
  // Imperial Order é colecionável no booster PSV, mas continua PROIBIDA em
  // Main/Extra/Side Deck (banlist 0 cópias). Não registramos efeito jogável.
  // Somente o passcode canônico pode ser habilitado; nunca habilitar aliases por nome.
  if (cardIdOf(card) === 61740673 && NORMALIZE(card.name) === 'imperial order') return /trap/i.test(typeOf(card));
  if (NORMALIZE(card.name) === 'imperial order') return false;
  // As cinco cartas FINAL nunca podem entrar como Monstros Normais nem mudar seu tipo.
  if ([94212438,31893528,67287533,94772232,30170981].includes(cardIdOf(card))) {
    if (cardIdOf(card) === 94212438 ? !/trap/i.test(typeOf(card)) : !/spell/i.test(typeOf(card))) return false;
  }
  // 0.16.92: IDs canonicos dos Normais LON; o mesmo nome com ID inventado
  // nao pode ser liberado por compatibilidade de nomes da colecao.
  const lonNormalId=LON_CANONICAL_NORMAL_BY_NAME.get(NORMALIZE(card.name));
  if (lonNormalId && (cardIdOf(card)!==lonNormalId || !isNormalMonster(card))) return false;
  if (LON_CANONICAL_NORMAL_IDS.has(cardIdOf(card)) && !isNormalMonster(card)) return false;
  if (NORMALIZE(card.name)==='st joan' && (cardIdOf(card)!==21175632 || !/^fusion monster$/i.test(typeOf(card)))) return false;
  if (LON_CANONICAL_FUSION_IDS.has(cardIdOf(card)) && !/^fusion monster$/i.test(typeOf(card))) return false;
  // Monstros Normais não precisam de handler. Para os três passcodes que estavam
  // ausentes, exigimos data TCG verificável; mantemos compatibilidade dos catálogos legados.
  if (isNormalMonster(card)) {
    const id = cardIdOf(card);
    if (SPELL_RULER_NORMAL_MONSTER_IDS.has(id) && SPELL_RULER_CATALOG_ID_SET.has(id)) {
      return isVerifiedClassicNormalMonster(card);
    }
    return true;
  }
  // Cartas com procedimentos dedicados precisam ter o ID e o tipo explicitamente validados.
  if (cardIdOf(card) === 63519819) return hasValidatedEffect(card) && hasValidatedSummonMechanic(card);
  if (hasValidatedSummonMechanic(card)) return true;
  // Os demais candidatos precisam de handler, teste comportamental e whitelist manual.
  return hasValidatedEffect(card);
}

module.exports = {
  POLYMERIZATION_ID,
  isClassicEligible,
  isNormalMonster,
  isVerifiedClassicNormalMonster,
  hasImplementedEffect,
  hasValidatedEffect,
  hasValidatedSummonMechanic,
  isApprovedGameCard
};
