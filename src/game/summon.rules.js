'use strict';

// Regras reutilizáveis para a versão 0.4.0. O texto da API nunca é executado como código.
// Quando uma receita de Fusão não puder ser interpretada com segurança, a invocação é recusada.

function text(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}

function typeOf(card) { return text(card?.type); }
function descriptionOf(card) { return text(card?.description ?? card?.desc); }
function nameOf(card) { return text(card?.name); }
function isMonsterCard(card) { return typeOf(card).includes('monster'); }
function isFusionMonster(card) { return isMonsterCard(card) && typeOf(card).includes('fusion'); }
function isRitualMonster(card) { return isMonsterCard(card) && typeOf(card).includes('ritual'); }
function isExtraDeckMonster(card) { return isMonsterCard(card) && /(fusion|synchro|xyz|link)/.test(typeOf(card)); }
function isSpellCard(card) { return typeOf(card).includes('spell'); }
const RITUAL_SPELL_TARGETS = Object.freeze({
  '76806714': 'crab turtle',
  '43417563': 'performance of sword',
  '80811661': 'hungry burger',
  '41426869': 'relinquished',
  '43694075': 'skull guardian',
  '31066283': 'dokurorider',
  '94377247': 'the masked beast' // LON-016: Curse of the Masked Beast -> LON-001
});
function normalizedCardId(card) { return String(card?.id ?? card?.cardId ?? '').replace(/^0+/, ''); }

// TP1 contém três monstros cujo efeito substitui exatamente um material de Fusão
// mencionado pelo nome. A lista é curada por passcode; texto de descrição nunca
// habilita substituição por si só.
const FUSION_MATERIAL_SUBSTITUTE_IDS = new Set(['53493204', '99426834', '50259460', '30451366']);
const FUSION_MATERIAL_SUBSTITUTE_NAMES = new Set([
  'goddess with the third eye',
  'beastking of the swamps',
  'versago the destroyer',
  'mystical sheep #1'
]);
function isFusionMaterialSubstitute(card) {
  const id = normalizedCardId(card);
  return FUSION_MATERIAL_SUBSTITUTE_IDS.has(id) || FUSION_MATERIAL_SUBSTITUTE_NAMES.has(nameOf(card));
}
function isNamedSubstituteRequirement(requirement) {
  const name = text(requirement?.nameIncludes);
  return [...FUSION_MATERIAL_SUBSTITUTE_NAMES].some(substituteName => name === substituteName || name.includes(substituteName));
}
function isFusionSpell(card) {
  if (!isSpellCard(card)) return false;
  // Fusion Gate e uma Magia de Campo, NAO uma Magia de Fusao descartavel.
  if (normalizedCardId(card) === '33550694' || /field|campo/.test(typeOf(card)) && /spell|magia/.test(typeOf(card))
    || text(card?.race) === 'field' || text(card?.race) === 'campo') return false;
  const n = nameOf(card), d = descriptionOf(card);
  return n.includes('polymerization') || n.includes('polimerizacao') || n === 'fusion' || n.includes('fusion substitute') ||
    /fusion summon/.test(d) || /invocacao.{0,25}fusao/.test(d);
}
function isRitualSpell(card) {
  if (!isSpellCard(card)) return false;
  if (Object.prototype.hasOwnProperty.call(RITUAL_SPELL_TARGETS, normalizedCardId(card))) return true;
  const n = nameOf(card), d = descriptionOf(card);
  return n.includes('ritual') || /ritual/.test(d) || /invocacao.{0,30}ritual|invocar.{0,25}ritual|por ritual/.test(d);
}

// Receitas manuais para cartas cuja descrição da API não possui uma linha de materiais legível.
// Amplie este objeto com cuidado; as regras aqui são autoritativas para o motor.
const FUSION_RECIPE_OVERRIDES = {
  'st. joan': [{count:1,nameIncludes:'the forgiving maiden',cardId:84080938},{count:1,nameIncludes:'darklord marie',cardId:57579381}],
  'humanoid worm drake': [{count:1,nameIncludes:'worm drake',cardId:73216412},{count:1,nameIncludes:'humanoid slime',cardId:46821314}],
  'the last warrior from another planet': [{ count:1,nameIncludes:'zombyra the dark',cardId:88472456 },{ count:1,nameIncludes:'maryokutai',cardId:71466592 }],
  'blue-eyes ultimate dragon': [{ count: 3, nameIncludes: 'blue-eyes white dragon' }],
  'dark paladin': [{ count: 1, nameIncludes: 'dark magician' }, { count: 1, nameIncludes: 'buster blader' }],
  'gaia the dragon champion': [{ count: 1, nameIncludes: 'gaia the fierce knight' }, { count: 1, nameIncludes: 'curse of dragon' }],
  'thousand-eyes restrict': [{ count: 1, nameIncludes: 'relinquished' }, { count: 1, nameIncludes: 'thousand-eyes idol' }],
  'thousand dragon': [{ count: 1, nameIncludes: 'time wizard' }, { count: 1, nameIncludes: 'baby dragon' }],
  'twin-headed thunder dragon': [{ count: 2, nameIncludes: 'thunder dragon' }],
  'black skull dragon': [{ count: 1, nameIncludes: 'summoned skull' }, { count: 1, nameIncludes: 'red-eyes black dragon' }],
  'flame swordsman': [{ count: 1, nameIncludes: 'flame manipulator' }, { count: 1, nameIncludes: 'masaki the legendary swordsman' }],
  'charubin the fire knight': [{ count: 1, nameIncludes: 'monster egg' }, { count: 1, nameIncludes: 'hinotama soul' }],
  'darkfire dragon': [{ count: 1, nameIncludes: 'firegrass' }, { count: 1, nameIncludes: 'petit dragon' }],
  'dragoness the wicked knight': [{ count: 1, nameIncludes: 'armaill' }, { count: 1, nameIncludes: 'one-eyed shield dragon' }],
  'flame ghost': [{ count: 1, nameIncludes: 'skull servant' }, { count: 1, nameIncludes: 'dissolverock' }],
  'flower wolf': [{ count: 1, nameIncludes: 'silver fang' }, { count: 1, nameIncludes: 'darkworld thorns' }],
  'fusionist': [{ count: 1, nameIncludes: 'petit angel' }, { count: 1, nameIncludes: 'mystical sheep #2' }],
  'karbonala warrior': [{ count: 1, nameIncludes: 'm-warrior #1' }, { count: 1, nameIncludes: 'm-warrior #2' }],
  'metal dragon': [{ count: 1, nameIncludes: 'lesser dragon' }, { count: 1, nameIncludes: 'steel ogre grotto #1' }],
  // TP1-003: Kwagar Hercules exige os dois Monstros Normais nomeados.
  'kwagar hercules': [{ count: 1, nameIncludes: 'kuwagata α' }, { count: 1, nameIncludes: 'hercules beetle' }],
  // Receitas de Fusão MRD verificadas no banco oficial da Konami.
  'bickuribox': [{ count: 1, nameIncludes: 'crass clown' }, { count: 1, nameIncludes: 'dream clown' }],
  'cyber saurus': [{ count: 1, nameIncludes: 'blast juggler' }, { count: 1, nameIncludes: 'two-headed king rex' }],
  'deepsea shark': [{ count: 1, nameIncludes: 'bottom dweller' }, { count: 1, nameIncludes: 'tongyo' }],
  'empress judge': [{ count: 1, nameIncludes: "queen's double" }, { count: 1, nameIncludes: 'hibikime' }],
  'giltia the d. knight': [{ count: 1, nameIncludes: 'guardian of the labyrinth' }, { count: 1, nameIncludes: 'protector of the throne' }],
  'kaminari attack': [{ count: 1, nameIncludes: 'ocubeam' }, { count: 1, nameIncludes: 'mega thunderball' }],
  // Receitas restantes de Fusão MRD, confirmadas na base oficial TCG da Konami.
  'roaring ocean snake': [{ count: 1, nameIncludes: 'mystic lamp' }, { count: 1, nameIncludes: 'hyosube' }],
  'rabid horseman': [{ count: 1, nameIncludes: 'battle ox' }, { count: 1, nameIncludes: 'mystic horseman' }],
  'labyrinth tank': [{ count: 1, nameIncludes: 'giga-tech wolf' }, { count: 1, nameIncludes: 'cannon soldier' }],
  'musician king': [{ count: 1, nameIncludes: 'witch of the black forest' }, { count: 1, nameIncludes: 'lady of faith' }],
  'punished eagle': [{ count: 1, nameIncludes: 'blue-winged crown' }, { count: 1, nameIncludes: 'niwatori' }],
  'skull knight': [{ count: 1, nameIncludes: 'tainted wisdom' }, { count: 1, nameIncludes: 'ancient brain' }],
  'warrior of tradition': [{ count: 1, nameIncludes: 'sonic maid' }, { count: 1, nameIncludes: 'beautiful headhuntress' }]
};

// LON 01663: restrições de Invocação por banimento, verificadas no servidor.
// A escolha e o pagamento do custo acontecem atomicamente em duel.engine.js.
const LON_BANISH_SUMMONS = Object.freeze({
  31829185: {race:'fiend',count:3}, // Dark Necrofear
  40916023: {attribute:'water',count:1}, // Aqua Spirit
  12800777: {attribute:'wind',count:1}, // Garuda the Wind Spirit
  13522325: {attribute:'fire',count:1}, // Spirit of Flames
  76305638: {attribute:'earth',count:1}, // The Rock Spirit
  77527210: {attribute:'light',count:2}  // Soul of Purity and Light
});
function canSelfSpecialSummon(card, player, opponent) {
  if (!isMonsterCard(card)) return { ok: false, reason: 'A carta selecionada não é um monstro.' };
  if (LON_BANISH_SUMMONS[Number(card.id)]) return {ok:false,reason:'Este monstro exige a Invocação-Especial por banimento no Cemitério (procedimento dedicado).'};
  if (Number(card.id) === 45894482) return {ok:true}; // ID oficial, texto pode estar localizado.
  if (Number(card.id) === 10000010) return {ok:false,reason:'O Dragão Alado de Rá não pode ser Invocado por Invocação-Especial.'};
  if (isExtraDeckMonster(card) || isRitualMonster(card)) {
    return { ok: false, reason: 'Esta carta precisa de sua mecânica específica de invocação (Fusão, Sincro, Xyz, Link ou Ritual).' };
  }
  const d = descriptionOf(card);
  // PSV: este procedimento é por condição de campo, independente da tradução
  // de texto retornada pela API; nunca aceitar outro monstro por nome parecido.
  if (nameOf(card) === 'the fiend megacyber') {
    const ownCount = player.field.monsters.filter(Boolean).length;
    const oppCount = opponent.field.monsters.filter(Boolean).length;
    return oppCount - ownCount >= 2
      ? { ok: true }
      : { ok: false, reason: 'The Fiend Megacyber exige que o oponente controle pelo menos 2 monstros a mais que você.' };
  }
  const saysSelfSummonFromHand = /special summon this card.{0,80}from your hand|special summon this card \(from your hand\)|this card can be special summoned from your hand|you can special summon this card.{0,80}hand/.test(d) ||
    /invocacao[- ]especial.{0,60}(da sua mao|da mao)|invoque.{0,35}invocacao[- ]especial.{0,35}(da sua mao|da mao)|este card pode ser invocado.{0,35}invocacao[- ]especial.{0,35}(da sua mao|da mao)|invocar este card por invocacao[- ]especial.{0,35}(da sua mao|da mao)|voce pode invocar.{0,35}este card.{0,35}invocacao[- ]especial.{0,35}(da sua mao|da mao)/.test(d);
  const saysSelfSummon = saysSelfSummonFromHand;
  if (!saysSelfSummon) {
    return { ok: false, reason: 'Esta versão só permite Invocação Especial de monstros cuja própria descrição declare uma condição de auto-invocação reconhecida. Efeitos de outras cartas serão adicionados na próxima etapa.' };
  }
  const ownCount = player.field.monsters.filter(Boolean).length;
  const oppCount = opponent.field.monsters.filter(Boolean).length;
  const condNoMonsters = /you control no monsters|you control no monster|if you control no monsters|if you control no monster|se voce nao controla nenhum monstro|se voce nao controlar monstros|voce nao controla monstros/.test(d);
  if (condNoMonsters && ownCount !== 0) return { ok: false, reason: 'A condição desta carta exige que você não controle monstros.' };
  const condOpponentMonster = /if your opponent controls a monster|if your opponent controls at least 1 monster|se seu oponente controla um monstro|se seu oponente controlar um monstro/.test(d);
  if (condOpponentMonster && oppCount === 0) return { ok: false, reason: 'A condição desta carta exige que o oponente controle um monstro.' };
  const condOpponentMore = /if your opponent controls more monsters than you do|if your opponent has more monsters than you do|se seu oponente controla mais monstros do que voce/.test(d);
  if (condOpponentMore && oppCount <= ownCount) return { ok: false, reason: 'A condição desta carta exige que o oponente controle mais monstros que você.' };

  // Falhar de forma segura quando a carta tem uma condição condicional que o MVP ainda não reconhece.
  const hasConditionalText = /\bif\b|\bwhile\b|\bwhen\b|\bunless\b|\bse\b|\benquanto\b/.test(d);
  const condOwnMonster = /if you control a monster|if you control at least 1 monster|se voce controla um monstro|se voce controlar um monstro/.test(d);
  if (condOwnMonster && ownCount === 0) return { ok: false, reason: 'A condição desta carta exige que você controle um monstro.' };
  const knownCondition = condNoMonsters || condOpponentMonster || condOpponentMore || condOwnMonster;
  if (hasConditionalText && !knownCondition) {
    return { ok: false, reason: 'A condição específica desta Invocação Especial ainda não está cadastrada no motor de regras.' };
  }
  return { ok: true };
}

function parseFusionRequirement(segment) {
  let raw = String(segment || '').trim();
  const countMatch = raw.match(/^(\d+)\s*(\+)?\s*(.*)$/);
  let count = 1;
  const minimum = Boolean(countMatch?.[2]);
  if (countMatch) { count = Number(countMatch[1]); raw = countMatch[3].trim(); }
  const withMinimum = requirement => minimum ? { ...requirement, minimum: true } : requirement;
  if (!raw || /same type|same attribute|different attributes|different types|different names|different attributes|same name/.test(text(raw))) return null;
  const quoteMatch = raw.match(/["“']([^"”']+)["”']/);
  const quotedName = quoteMatch ? quoteMatch[1].trim() : null;
  const cleaned = text(raw.replace(/["“”']/g, ''));
  const hasMonsterWord = /\bmonsters?\b/.test(cleaned);
  if (quotedName && hasMonsterWord) return withMinimum({ count, nameIncludes: text(quotedName) });
  if (quotedName && !hasMonsterWord) return withMinimum({ count, nameIncludes: text(quotedName) });
  if (hasMonsterWord) {
    const typeWord = ['normal','effect','ritual','fusion','synchro','xyz','link','pendulum'].find(value => text(raw).includes(value));
    if (typeWord) return withMinimum({ count, typeIncludes: `${typeWord} monster` });
    const stripped = cleaned.replace(/\b(normal|effect|ritual|fusion|synchro|xyz|link|pendulum|flip|toon|spirit|union|gemini|tuner|token)\b/g, '').replace(/\bmonsters?\b/g, '').replace(/\bwith\b.*$/g, '').trim();
    if (!stripped || stripped === 'any') return withMinimum({ count, kind: 'monster' });
    const race = ['dragon','warrior','spellcaster','fiend','fairy','beast-warrior','beast','winged beast','insect','dinosaur','fish','sea serpent','reptile','machine','thunder','aqua','pyro','rock','plant','psychic','wyrm','cyberse','divine-beast'].find(value => stripped.includes(value));
    if (race) return withMinimum({ count, race });
    const attribute = ['dark','light','earth','water','fire','wind','divine'].find(value => stripped === value || stripped === `${value} attribute`);
    if (attribute) return withMinimum({ count, attribute });
    return null;
  }
  // Sem a palavra monster, trate cada ingrediente como nome específico da carta.
  if (cleaned.length > 1 && cleaned.length < 120) return withMinimum({ count, nameIncludes: cleaned });
  return null;
}

function parseFusionRecipe(card) {
  const id=Number(card?.id ?? card?.card_id);
  const override = id===21175632 ? FUSION_RECIPE_OVERRIDES['st. joan']
    : id===86099788 ? FUSION_RECIPE_OVERRIDES['the last warrior from another planet'] : FUSION_RECIPE_OVERRIDES[nameOf(card)];
  if (override) return override.map(item => ({ ...item }));
  const d = String(card?.description ?? card?.desc ?? '').trim();
  // YGOPRODeck normalmente coloca os materiais na primeira linha, antes do texto de efeito.
  const firstLine = d.split(/\r?\n/)[0].trim();
  if (!firstLine) return null;
  // Separadores de ingredientes são tratados como ' + '; o '+' colado ao número (ex.: '2+ monsters') indica quantidade mínima.
  const rawSegments = firstLine.split(/\s+\+\s+/);
  const segments = rawSegments.map(part => parseFusionRequirement(part));
  if (segments.some(part => !part)) return null;
  if (segments.length === 1 && !/^\d+\s/.test(firstLine) && !/["“']/.test(firstLine)) return null;
  if (segments.length === 1 && !segments[0].nameIncludes && !segments[0].race && !segments[0].attribute && !segments[0].typeIncludes && !segments[0].kind) return null;
  return segments;
}

function matchesFusionRequirement(card, requirement) {
  if (!isMonsterCard(card)) return false;
  // Para esta receita, o passcode verificado identifica cada material mesmo em PT-BR.
  if (requirement.cardId && Number(card?.id ?? card?.card_id) !== Number(requirement.cardId)) return false;
  if (requirement.nameIncludes && !requirement.cardId && !nameOf(card).includes(requirement.nameIncludes)) return false;
  if (requirement.race && text(card.race) !== requirement.race) return false;
  if (requirement.attribute && text(card.attribute) !== requirement.attribute) return false;
  if (requirement.typeIncludes && !typeOf(card).includes(requirement.typeIncludes)) return false;
  return true;
}

function validateFusionMaterials(fusionCard, materials) {
  const recipe = parseFusionRecipe(fusionCard);
  if (!recipe) return { ok: false, reason: `A receita de materiais de ${fusionCard.name} não pôde ser interpretada com segurança. Cadastre a receita em src/game/summon.rules.js antes de usar essa Fusão.` };
  const requiredCount = recipe.reduce((sum, item) => sum + item.count, 0);
  const hasMinimumGroup = recipe.some(item => item.minimum);
  if ((!hasMinimumGroup && materials.length !== requiredCount) || (hasMinimumGroup && materials.length < requiredCount)) {
    return { ok: false, reason: `${fusionCard.name} exige ${hasMinimumGroup ? 'pelo menos' : 'exatamente'} ${requiredCount} material(is) segundo a receita importada.` };
  }
  const requirements = recipe.flatMap(item => Array.from({ length: item.count }, () => ({ ...item, count: 1 })));

  // Primeiro tenta a receita literal. Só se ela falhar tenta a substituição; assim,
  // um substituto usado como material nomeado da própria receita continua sendo válido.
  function findAssignment(allowSubstitution) {
    const used = new Set();
    function assign(reqIndex, substitutionUsed) {
      if (reqIndex >= requirements.length) return { used: new Set(used), substitutionUsed };
      const req = requirements[reqIndex];
      for (let idx = 0; idx < materials.length; idx++) {
        if (used.has(idx)) continue;
        const material = materials[idx];
        if (matchesFusionRequirement(material, req)) {
          used.add(idx);
          const result = assign(reqIndex + 1, substitutionUsed);
          if (result) return result;
          used.delete(idx);
        }
        // As cartas TP1 só substituem um ingrediente explicitamente nomeado.
        // O restante dos materiais tem de corresponder exatamente, e nunca se pode
        // substituir um requisito que já seja outro Monstro Substituto.
        if (allowSubstitution && !substitutionUsed && req.nameIncludes && !isNamedSubstituteRequirement(req)
          && isFusionMaterialSubstitute(material) && !matchesFusionRequirement(material, req)) {
          used.add(idx);
          const result = assign(reqIndex + 1, true);
          if (result) return result;
          used.delete(idx);
        }
      }
      return null;
    }
    return assign(0, false);
  }

  const assignment = findAssignment(false) || findAssignment(true);
  if (!assignment) return { ok: false, reason: `Os materiais selecionados não correspondem à receita de ${fusionCard.name}. É permitido substituir apenas um material nomeado e os demais devem ser corretos.` };
  if (hasMinimumGroup) {
    const extraMaterials = materials.filter((_card, index) => !assignment.used.has(index));
    const minimumRules = recipe.filter(item => item.minimum);
    if (extraMaterials.some(card => !minimumRules.some(rule => matchesFusionRequirement(card, rule)))) {
      return { ok: false, reason: `Os materiais adicionais também precisam cumprir o requisito de ${fusionCard.name}.` };
    }
  }
  return { ok: true, substitutionUsed: assignment.substitutionUsed };
}

function validateRitualSpell(spell, ritualMonster) {
  if (!isRitualSpell(spell)) return { ok: false, reason: 'Selecione uma Magia de Ritual válida na mão.' };
  if (!isRitualMonster(ritualMonster)) return { ok: false, reason: 'O monstro escolhido não possui o tipo Ritual.' };
  const d = descriptionOf(spell);
  const targetName = nameOf(ritualMonster);
  const knownTarget = RITUAL_SPELL_TARGETS[normalizedCardId(spell)];
  // As Magias de Ritual clássicas têm destino fixo; validar por ID não depende da tradução exibida.
  const maskedBeastMatch = normalizedCardId(spell) === '94377247'
    && normalizedCardId(ritualMonster) === '49064413';
  if (knownTarget && !(normalizedCardId(spell) === '94377247' ? maskedBeastMatch : targetName.includes(knownTarget))) {
    return { ok: false, reason: 'Esta Magia de Ritual exige um monstro específico; o alvo selecionado não corresponde ao monstro designado.' };
  }
  const ritualPhrase = /ritual summon|ritual summon 1|invocacao.{0,20}ritual|invocar.{0,25}ritual|por ritual|\britual\b/.test(d);
  if (!knownTarget && !ritualPhrase && !nameOf(spell).includes('ritual')) {
    return { ok: false, reason: 'A Magia selecionada não descreve uma Invocação-Ritual reconhecida.' };
  }
  // Texto genérico em português pode não ter o formato inglês de citação. A regra dedicada
  // acima cobre as Magias históricas suportadas; para outras cartas só valida texto reconhecido.
  if (!knownTarget && ritualPhrase && /ritual summon.{0,100}/.test(d)) {
    const firstRitualClause = d.match(/ritual summon.{0,140}/);
    const clause = firstRitualClause?.[0] || '';
    const quotedTargets = [...clause.matchAll(/["']([^"']+)["']/g)].map(match => text(match[1]));
    if (quotedTargets.length && !quotedTargets.some(requiredName => targetName.includes(requiredName))) {
      return { ok: false, reason: 'Esta Magia de Ritual parece exigir um monstro específico; o alvo selecionado não corresponde ao nome indicado.' };
    }
  }
  return { ok: true };
}

module.exports = {
  text, isMonsterCard, isFusionMonster, isRitualMonster, isExtraDeckMonster,
  isSpellCard, isFusionSpell, isRitualSpell, LON_BANISH_SUMMONS, canSelfSpecialSummon,
  parseFusionRecipe, validateFusionMaterials, validateRitualSpell, FUSION_RECIPE_OVERRIDES, RITUAL_SPELL_TARGETS,
  isFusionMaterialSubstitute, FUSION_MATERIAL_SUBSTITUTE_IDS
};
