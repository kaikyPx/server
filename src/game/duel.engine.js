function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function createPlayer(user, cards) {
  return {
    id: Number(user.id), username: user.username, avatarUrl: user.avatarUrl || null, cosmetics: user.cosmetics || {}, lifePoints: 8000,
    deck: shuffle(withInstances(cards, user.id, 'main')), hand: [], graveyard: [], banished: [],
    field: { monsters: Array(5).fill(null), spells: Array(5).fill(null), fieldSpell: null },
    normalSummoned: false
  };
}

const { isMonsterCard, isFusionMonster, isRitualMonster, isSpellCard, isFusionSpell, isRitualSpell, canSelfSpecialSummon, LON_BANISH_SUMMONS, validateFusionMaterials, validateRitualSpell, parseFusionRecipe } = require('./summon.rules');

const PHASES = ['DRAW', 'STANDBY', 'MAIN1', 'BATTLE', 'MAIN2', 'END'];
const PHASE_LABELS = { DRAW: 'Fase de Compra', STANDBY: 'Fase de Preparação', MAIN1: 'Fase Principal 1', BATTLE: 'Fase de Batalha', MAIN2: 'Fase Principal 2', END: 'Fase Final' };
const ACTIVATION_REVEAL_DELAY_MS = 700;
const STERN_MYSTIC_REVEAL_DURATION_MS = 2000;
const PRIVATE_CARD_REVEAL_DURATION_MS = 3000;
const MAX_HAND_SIZE = 6;

// 0.16.99: o resultado aleatorio continua exclusivo do servidor. O cliente
// recebe apenas dados PUBLICOS de apresentacao, sem recalcular a moeda/dado.
function markChanceAnimation(game, kind, outcomes, card, player) {
  const entry = game?.log?.[game.log.length - 1];
  if (!entry || !['coin', 'dice'].includes(kind)) return;
  const values = Array.isArray(outcomes) ? outcomes : [outcomes];
  if (values.length < 1 || values.length > 3 || values.some(value =>
    kind === 'coin' ? !['heads', 'tails'].includes(value) : !Number.isInteger(value) || value < 1 || value > 6)) return;
  game.chanceAnimationSerial = (Number(game.chanceAnimationSerial) || 0) + 1;
  entry.chanceRoll = {
    id: `${game.duelId}-${game.chanceAnimationSerial}`, kind, outcomes: values,
    cardId: Number(card?.id) || null, cardName: String(card?.name || 'Efeito de carta'),
    playerId: Number(player?.id) || null, at: Date.now()
  };
}

function createGame({ duelId, user1, user2, deck1, deck2, extraDeck1 = [], extraDeck2 = [], ranked = false, ratingBefore = {} }) {
  const first = createPlayer(user1, deck1);
  const second = createPlayer(user2, deck2);
  first.extraDeck = withInstances(extraDeck1, user1.id, 'extra');
  second.extraDeck = withInstances(extraDeck2, user2.id, 'extra');
  for (let i = 0; i < 5; i++) {
    if (first.deck.length) first.hand.push(first.deck.pop());
    if (second.deck.length) second.hand.push(second.deck.pop());
  }
  const game = {
    // DRAW e STANDBY são fases automáticas neste protótipo: o turno já começa em MAIN1.
    duelId: Number(duelId), status: 'active', turn: 1, phase: 'MAIN1', winCondition: null, ranked: Boolean(ranked), ratingBefore: { ...ratingBefore }, ratingChanges: null, ratingAfter: null,
    playerOrder: [first.id, second.id], activePlayerId: first.id,
    players: { [first.id]: first, [second.id]: second },
    chain: null, pendingTriggers: [], pendingChoice: null, pendingResolution: null, pendingActivationReveal: null, pendingSternMysticReveal: null, pendingPrivateCardReveal: null, pendingOfferingSummon: null, pendingOfferingSummonContext: null, pendingOfferingCombatContext: null, pendingSpearCretinResolution: null, extraBattlePhase: null, finalPhaseWindow: null, pendingMessengerUpkeepQueue: null, standbyWindowOpen: false, banisherReplacementSuppressed: false,
    log: [{ message: 'O duelo começou. Cada jogador comprou 5 cartas. As fases DP (Compra) e SP (Preparação) passam automaticamente; o turno começa na MP1. No primeiro turno, o jogador inicial não compra carta.' }]
  };
  checkExodiaWinCondition(game);
  return game;
}


// LON 0.16.54: cada evento real de cura aciona uma vez cada Fire Princess face-up
// do beneficiário. Custos, reembolsos de ações inválidas e alteração de PV não são cura.
function gainLifePoints(game, beneficiary, amount) {
  const gain = Math.max(0, Number(amount) || 0);
  if (!beneficiary || !gain) return 0;
  beneficiary.lifePoints += gain;
  if (game.status !== 'active' || isSkillDrainActive(game)) return gain;
  const opponent = game.players[Number(opponentIdFor(game, beneficiary.id))];
  if (!opponent) return gain;
  for (const monster of beneficiary.field.monsters) {
    if (!monster || monster.faceDown || Number(monster.id) !== 64752646
      || getEffectDefinition(monster)?.key !== 'fire_princess') continue;
    opponent.lifePoints -= 500;
    game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(beneficiary.id),cardId:64752646,
      cardName:monster.name,message:`Fire Princess: ${beneficiary.username} recuperou PV; ${opponent.username} sofreu 500 de dano.`});
  }
  finishIfLifePointsReachedZero(game);
  return gain;
}

// LON 0.16.54: cura na Fase de Preparação (e Marie no Cemitério).
// A verificação de ID impede que nomes traduzidos/falsos acionem outro efeito.
function processLonStandbyEffects(game, standbyPlayerId) {
  const player = game.players[Number(standbyPlayerId)];
  if (!player || game.status !== 'active') return;
  // LON 0.16.84: uma rolagem obrigatoria por copia de Blind Destruction
  // ativa na Preparacao PROPRIA. Monstros face-down nao possuem Nivel publico.
  // Nao executa enquanto Jinzo/efeito continuo de Armadilha estiver negando.
  for (const trap of [...player.field.spells]) {
    if (!trap || Number(trap.id) !== 32015116 || trap.faceDown || !trap.activated
      || getEffectDefinition(trap)?.key !== 'blind_destruction'
      || isPsvJinzoActive(game) || isPsvContinuousEffectSuppressed(game, trap)) continue;
    // O resultado fica no log e e aplicado atomicamente pelo servidor.
    const rolled = Math.floor(Math.random() * 6) + 1;
    let destroyed = 0;
    for (const id of game.playerOrder) {
      const holder = game.players[id];
      for (let slot = 0; slot < holder.field.monsters.length; slot++) {
        const monster = holder.field.monsters[slot];
        const level = Number(monster?.level ?? monster?.level_value ?? 0);
        if (!monster || monster.faceDown || level < 1 || !(rolled === 6 ? level >= 6 : level === rolled)) continue;
        if (sendFieldMonsterToDestination(game, id, slot, 'graveyard', {destroyed:true, destroyedByEffectControllerId:player.id})) destroyed++;
      }
    }
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:32015116,
      cardName:trap.name,message:`Blind Destruction: dado ${rolled}; ${destroyed} monstro(s) destruido(s) em ambos os campos.`});
    markChanceAnimation(game, 'dice', rolled, trap, player);
    if (game.status !== 'active') return;
  }
  // 0.16.74: cada Maquina ativa cria uma Ficha de Limo a cada Preparacao propria.
  // A restricao de Invocacao vale mesmo quando as Zonas estao ocupadas.
  for (const machine of player.field.spells) {
    if (!machine || Number(machine.id)!==21770260 || machine.faceDown || !machine.activated
      || getEffectDefinition(machine)?.key!=='jam_breeding_machine'
      || isPsvContinuousEffectSuppressed(game,machine)) continue;
    const slot=firstPsvFreeZone(game,player);
    if (slot<0 || lonSummonBlockReason(game)) {
      game.log.push({message:'Jam Breeding Machine: Ficha de Limo nao Invocada (zona cheia ou bloqueio de Invocacao).'});
      continue;
    }
    const token={id:0,name:'Slime Token',type:'Token Monster',card_type:'Token Monster',race:'Aqua',attribute:'WATER',level:1,
      atk:500,def:500,isToken:true,ownerId:Number(player.id),instanceId:makeChoiceId(game,'slime-token',slot),
      faceDown:false,position:'attack',summonMethod:'special',summonedThisTurn:true,
      specialSummonedThisTurn:true,hasAttacked:false,positionChangedThisTurn:false};
    player.field.monsters[slot]=token;
    player.joeySummonedThisTurn=true;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:21770260,cardName:machine.name,
      message:`Jam Breeding Machine: ${player.username} Invocou 1 Ficha de Limo em Ataque (ATK 500/DEF 500).`});
    const context={kind:'summon',playerId:Number(player.id),slot,instanceId:token.instanceId,
      summonMethod:'special',position:'attack',faceDown:false,card:{id:0,name:token.name,atk:500,faceDown:false}};
    // Nunca sobrescrever uma janela de resposta já aberta por outra Ficha.
    if (!game.chain) openResponseWindow(game,context,opponentIdFor(game,player.id));
  }
  // Revival Jam: custo ja pago no evento de destruição; esta etapa apenas
  // resolve o retorno programado da propria copia que continua no Cemiterio.
  for (let index=player.graveyard.length-1;index>=0;index--) {
    const corpse=player.graveyard[index];
    if (Number(corpse?.id)!==31709826 || getEffectDefinition(corpse)?.key!=='revival_jam'
      || !Number.isInteger(Number(corpse.lonRevivalJamDueTurn))
      || Number(corpse.lonRevivalJamDueTurn)>Number(game.turn)) continue;
    delete corpse.lonRevivalJamDueTurn;
    const slot=firstPsvFreeZone(game,player);
    if (slot<0 || lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id) || !canReviveFromGraveyard(corpse)) {
      game.log.push({message:'Revival Jam: o retorno nao foi possivel (zona ocupada ou Invocacao-Especial impedida).'});
      continue;
    }
    player.graveyard.splice(index,1);
    const summoned={...makeSummonedMonster(corpse,player,'defense','special'),faceDown:false,
      ownerId:Number(corpse.ownerId ?? player.id),summonMethod:'effect',specialSummonedThisTurn:true};
    player.field.monsters[slot]=summoned;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:31709826,
      message:`Revival Jam: ${player.username} Invocou ${summoned.name} em Defesa na Fase de Preparacao.`});
    const stats=effectiveMonsterStats(game,summoned);
    const context={kind:'summon',playerId:Number(player.id),slot,instanceId:summoned.instanceId,
      summonMethod:'special',position:'defense',faceDown:false,card:{id:summoned.id,name:summoned.name,atk:stats.atk,faceDown:false}};
    openResponseWindow(game,context,opponentIdFor(game,player.id));
  }
  if (!isSkillDrainActive(game)) {
    for (const monster of player.field.monsters) {
      if (!monster || monster.faceDown) continue;
      const key = getEffectDefinition(monster)?.key;
      const gain = key === 'cure_mermaid' && Number(monster.id) === 85802526 ? 800
        : key === 'spirit_of_the_breeze' && Number(monster.id) === 53530069 && monster.position === 'attack' ? 1000
        : key === 'dancing_fairy' && Number(monster.id) === 90925163 && monster.position === 'defense' ? 1000 : 0;
      if (!gain) continue;
      gainLifePoints(game, player, gain);
      game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(player.id),cardId:Number(monster.id),cardName:monster.name,
        message:`${monster.name}: ${player.username} recuperou ${gain} PV na Fase de Preparação.`});
      if (game.status !== 'active') return;
    }
  }
  // Duas famílias de Preparação: dano do Equipamento e dano por monstros banidos.
  for (const id of game.playerOrder) {
    const controller = game.players[id];
    for (const card of controller.field.spells) {
      if (!card || card.faceDown || !card.activated) continue;
      const key = getEffectDefinition(card)?.key;
      if (key === 'mask_of_dispel' && Number(id) === Number(player.id) && Number(card.id) === 20765952
        && !isPsvContinuousEffectSuppressed(game,card)) {
        const targetId=card.lonDispelTargetInstanceId;
        const live=game.playerOrder.map(ownerId=>{
          const owner=game.players[ownerId];
          const spell=owner.field.spells.find(item=>item?.instanceId===targetId)
            || (owner.field.fieldSpell?.instanceId===targetId?owner.field.fieldSpell:null);
          return spell && !spell.faceDown && isSpellCardOnly(spell) ? {owner,spell}:null;
        }).find(Boolean);
        if (live) {
          live.owner.lifePoints-=500;
          game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(id),cardId:20765952,cardName:card.name,
            message:`Mask of Dispel: ${live.owner.username} sofreu 500 de dano por ${live.spell.name}.`});
        }
      } else if (key === 'mask_of_the_accursed' && Number(id) === Number(player.id)
        && Number(card.id) === 56948373 && !psvEquipEffectsSuppressed(game)) {
        const equipped = findMonsterByInstanceId(game, card.equippedToInstanceId);
        if (!equipped) continue;
        equipped.player.lifePoints -= 500;
        game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(id),cardId:Number(card.id),cardName:card.name,
          message:`Mask of the Accursed: ${equipped.player.username} sofreu 500 de dano.`});
      } else if (key === 'graverobbers_retribution' && Number(id) === Number(player.id)
        && Number(card.id) === 33737664 && !isPsvJinzoActive(game)
        && !isPsvContinuousEffectSuppressed(game, card)) {
        const victim = game.players[Number(opponentIdFor(game,id))];
        const banishedMonsters = victim.banished.filter(item => isMonster(item)).length;
        const damage = 100 * banishedMonsters;
        victim.lifePoints -= damage;
        if (damage) game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(id),cardId:Number(card.id),cardName:card.name,
          message:`Graverobber's Retribution: ${victim.username} sofreu ${damage} de dano por ${banishedMonsters} monstro(s) banidos.`});
      }
      if (game.status === 'active') finishIfLifePointsReachedZero(game);
      if (game.status !== 'active') return;
    }
  }
  for (const monster of player.graveyard) {
    if (Number(monster?.id) !== 57579381 || getEffectDefinition(monster)?.key !== 'darklord_marie') continue;
    gainLifePoints(game,player,200);
    game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(player.id),cardId:57579381,cardName:monster.name,
      message:`${monster.name}: ${player.username} recuperou 200 PV do Cemitério.`});
    if (game.status !== 'active') return;
  }
  // 01685: a manutencao da Fairy Box e OPCIONAL por copia (pagar 500 PV ou destruir).
  // A fila nao sobrepoe escolhas antigas da Standby (Messenger/Mirror Wall etc).
  game.lonFairyBoxUpkeepQueue = player.field.spells.filter(card => card && card.instanceId
    && Number(card.id) === 21598948 && !card.faceDown && card.activated
    && getEffectDefinition(card)?.key === 'fairy_box' && !isPsvJinzoActive(game)
    && !isPsvContinuousEffectSuppressed(game,card)).map(card => ({playerId:Number(player.id),instanceId:card.instanceId}));
}

// 01685 — fila de manutencao (uma copia por vez; sem auto-pagamento silencioso).
function lonNextFairyBoxUpkeep(game) {
  if (game.pendingChoice || game.chain || game.status !== 'active') return false;
  const queue=game.lonFairyBoxUpkeepQueue || [];
  while(queue.length){
    const next=queue.shift();
    const player=game.players[Number(next.playerId)];
    if(!player)continue;
    const card=player.field.spells.find(item => item && item.instanceId===next.instanceId
      && Number(item.id)===21598948 && !item.faceDown && item.activated
      && getEffectDefinition(item)?.key==='fairy_box');
    if(!card || isPsvJinzoActive(game) || isPsvContinuousEffectSuppressed(game,card))continue;
    const candidates=[];
    if(Number(player.lifePoints)>500) candidates.push({choiceId:makeChoiceId(game,'lon-fairy-pay',0),option:'pay',
      ownerId:Number(player.id),card:{id:0,name:'Pagar 500 PV e manter Fairy Box',type:'Opcao de manutencao'}});
    candidates.push({choiceId:makeChoiceId(game,'lon-fairy-destroy',1),option:'destroy',
      ownerId:Number(player.id),card:{id:0,name:'Destruir Fairy Box',type:'Opcao de manutencao'}});
    game.pendingChoice={id:makeChoiceId(game,'lon-fairy-upkeep',candidates.length),type:'lon_fairy_box_upkeep',
      playerId:Number(player.id),sourceCard:{...card},sourceInstanceId:card.instanceId,
      prompt:'Fairy Box: na sua Fase de Preparacao, pague 500 PV ou destrua esta carta.',candidates};
    return true;
  }
  game.lonFairyBoxUpkeepQueue=null;
  return false;
}
function lonOpenFairyBoxCoin(game, attackingPlayerId, attackerSlot, targetSlot, attackerInstanceId, targetInstanceId, combatContext) {
  if(game.phase!=='BATTLE' || game.status!=='active')return false;
  const defender=game.players[Number(opponentIdFor(game,attackingPlayerId))];
  const processed=combatContext.lonFairyBoxProcessed ||= [];
  const box=defender?.field.spells.find(card=>card && Number(card.id)===21598948
    && card.instanceId && !processed.includes(card.instanceId) && !card.faceDown && card.activated
    && getEffectDefinition(card)?.key==='fairy_box' && !isPsvJinzoActive(game)
    && !isPsvContinuousEffectSuppressed(game,card));
  if(!box)return false;
  game.pendingChoice={id:makeChoiceId(game,'lon-fairy-coin',2),type:'lon_fairy_box_coin',
    playerId:Number(defender.id),sourceCard:{...box},sourceInstanceId:box.instanceId,
    combat:{attackingPlayerId:Number(attackingPlayerId),attackerSlot:Number(attackerSlot),targetSlot,
      attackerInstanceId,targetInstanceId,context:combatContext},
    prompt:'Fairy Box: escolha Cara ou Coroa para a moeda. Se acertar, o ATK do atacante vira 0 ate o fim da Fase de Batalha.',
    candidates:[{choiceId:makeChoiceId(game,'lon-heads',0),option:'heads',ownerId:Number(defender.id),card:{id:0,name:'Cara',type:'Moeda'}},
      {choiceId:makeChoiceId(game,'lon-tails',1),option:'tails',ownerId:Number(defender.id),card:{id:0,name:'Coroa',type:'Moeda'}}]};
  return true;
}

// Nomes públicos dos sets são usados na escolha: nunca revelar nomes
// obtidos das mãos/decks ocultos dos duelistas para o adversário.
const PSV_PUBLIC_CARD_NAMES = [...new Set([
  ...require('./pharaohs-servant').CARD_NAMES,
  ...require('./legend-blue-eyes-pack').PACK_CARD_NAMES,
  ...require('./metal-raiders-pack').METAL_RAIDERS_CARD_NAMES,
  ...require('./spell-ruler-pack').SPELL_RULER_CARD_NAMES,
  ...require('./tournament-pack').TOURNAMENT_PACK_CARD_NAMES,
  ...require('./tournament-pack-2').TOURNAMENT_PACK_2_NAMES,
  ...require('./starter-deck-yugi').YUGI_DECK_CARD_NAMES,
  ...require('./starter-deck-kaiba').KAIBA_DECK_CARD_NAMES,
  ...require('./starter-deck-joey').JOEY_DECK_CARD_NAMES,
  ...require('./starter-deck-pegasus').PEGASUS_DECK_CARD_NAMES
].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'en'));
function psvCardProhibited(game, card) {
  if (!card || !game) return false;
  const name = normalizeEffectText(card.name);
  return game.playerOrder.some(id=>game.players[id].field.spells.some(spell=>
    spell && spell.activated && !spell.faceDown && getEffectDefinition(spell)?.key === 'prohibition'
    && !isPsvContinuousEffectSuppressed(game,spell)
    && normalizeEffectText(spell.psvDeclaredName) === name
    && !(card.instanceId && spell.psvProtectedInstanceIds?.includes(card.instanceId))));
}
function psvProhibitionResetExemption(game, card) {
  if (!card?.instanceId) return;
  for (const id of game.playerOrder) for (const spell of game.players[id].field.spells) {
    if (getEffectDefinition(spell)?.key === 'prohibition' && spell.psvProtectedInstanceIds)
      spell.psvProtectedInstanceIds = spell.psvProtectedInstanceIds.filter(instanceId => instanceId !== card.instanceId);
  }
}
// PSV v0.15.71: zone restrictions are derived from live, face-up cards.
// No saved hard lock survives when Ground Collapse leaves the field.
function isPsvMonsterZoneBlocked(game, playerId, slot) {
  if (!game || slot < 0 || slot > 4) return true;
  const holder = game.players[Number(playerId)];
  if (!holder) return true;
  if (holder.psvDimensionholeSlots?.some(item => Number(item.slot) === Number(slot))) return true;
  return game.playerOrder.some(id => game.players[id].field.spells.some(card => card && card.activated && !card.faceDown
    && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'ground_collapse'
    && card.psvBlockedZones?.some(zone => Number(zone.playerId) === Number(playerId) && Number(zone.slot) === Number(slot))));
}
function firstPsvFreeZone(game, player, reusable = []) {
  if (!player) return -1;
  return player.field.monsters.findIndex((card, slot) => (card === null || reusable.includes(slot))
    && !isPsvMonsterZoneBlocked(game, player.id, slot));
}
const PSV_MONSTER_TYPES = ['aqua','beast','beast-warrior','creator god','cyberse','dinosaur','divine-beast','dragon','fairy','fiend','fish','insect','machine','plant','psychic','pyro','reptile','rock','sea serpent','spellcaster','thunder','warrior','winged beast','wyrm','zombie'];
function psvEffectiveMonsterRace(game, card) {
  const natural = normalizeRace(card?.race || '');
  if (card && !card.faceDown && !isSkillDrainActive(game) && game?.playerOrder?.some(id =>
    game.players[id]?.field?.monsters?.some(host => host && !host.faceDown && host.psvParasiteHostId === Number(id)
      && getEffectDefinition(host)?.key === 'parasite_paracide' && game.players[id].field.monsters.includes(card)))) return 'insect';
  if (!card || card.faceDown || !isMonster(card) || isPsvJinzoActive(game)) return natural;
  let declared = null, order = -Infinity;
  for (const id of game.playerOrder) for (const trap of game.players[id].field.spells) {
    if (!trap || trap.faceDown || !trap.activated || isPsvContinuousEffectSuppressed(game, trap)
      || getEffectDefinition(trap)?.key !== 'dna_surgery' || !trap.psvDeclaredType) continue;
    if (Number(trap.psvDeclaredSequence || 0) >= order) { order = Number(trap.psvDeclaredSequence || 0); declared = trap.psvDeclaredType; }
  }
  if (declared) return declared;
  if (!psvEquipEffectsSuppressed(game) && game?.playerOrder?.some(id =>
    game.players[id]?.field?.spells?.some(equip => equip && !equip.faceDown && equip.activated
      && equip.equippedToInstanceId === card.instanceId && Number(equip.id) === 32437102
      && getEffectDefinition(equip)?.key === 'dragonic_attack'))) return 'dragon';
  return natural;
}
// LON 0.16.66 — mudança de Atributo derivada exclusivamente de Equipamentos
// ativos. Não altera o Atributo original da carta nem deixa resíduos na saída
// do campo, após Mystical Space Typhoon ou enquanto Holiday nega Equipamentos.
function lonEffectiveMonsterAttribute(game, monster) {
  const original = normalizeAttribute(monster?.attribute || '');
  if (!monster || monster.faceDown || !monster.instanceId || psvEquipEffectsSuppressed(game)
    || isPsvUmiMonsterSpellImmune(game, monster)) return original;
  let selected = null;
  for (const id of game?.playerOrder || []) for (const equip of game.players[id]?.field?.spells || []) {
    if (!equip || equip.faceDown || !equip.activated || equip.equippedToInstanceId !== monster.instanceId
      || Number(equip.id) !== 10352095 || getEffectDefinition(equip)?.key !== 'scroll_of_bewitchment') continue;
    const attribute = normalizeAttribute(equip.lonDeclaredAttribute);
    if (!['dark','light','earth','water','fire','wind','divine'].includes(attribute)) continue;
    if (!selected || Number(equip.lonAttributeOrder) >= selected.order) selected = { attribute, order:Number(equip.lonAttributeOrder || 0) };
  }
  return selected?.attribute || original;
}
function processPsvDimensionholeReturn(game, player) {
  const pending = Array.isArray(player?.psvDimensionholeSlots) ? player.psvDimensionholeSlots : [];
  for (const item of [...pending]) {
    if (Number(game.turn) < Number(item.returnTurn)) continue;
    player.psvDimensionholeSlots.splice(player.psvDimensionholeSlots.indexOf(item), 1);
    const owner = game.players[Number(item.ownerId)] || player;
    const banishedIdx = owner.banished.findIndex(card => card.instanceId === item.instanceId);
    if (banishedIdx < 0) continue;
    if (player.field.monsters[item.slot] !== null) {
      game.log.push({message:'Dimensionhole: a zona de retorno não estava livre; o monstro permanece banido.'});
      continue;
    }
    const [card] = owner.banished.splice(banishedIdx,1);
    player.field.monsters[item.slot] = { ...card, faceDown:Boolean(item.faceDown), position:item.position,
      summonedThisTurn:false, hasAttacked:false, positionChangedThisTurn:false };
    game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Dimensionhole',message:`Dimensionhole: ${card.name} retornou à sua zona original.`});
  }
}
const GATE_GUARDIAN_ID = 25833572;
function isGateGuardianCard(card) {
  const name = normalizeEffectText(card?.name);
  return Number(card?.id ?? card?.card_id) === GATE_GUARDIAN_ID
    || ['gate guardian', 'guardiao do portao', 'guardiao do portal'].includes(name);
}
function gateGuardianComponentKey(card) {
  const effectKey = getEffectDefinition(card)?.key;
  if (['sanga_of_the_thunder', 'kazejin', 'suijin'].includes(effectKey)) return effectKey;
  const name = normalizeEffectText(card?.name);
  if (['sanga of the thunder', 'sanga do trovao'].includes(name)) return 'sanga_of_the_thunder';
  if (name === 'kazejin') return 'kazejin';
  if (name === 'suijin') return 'suijin';
  return null;
}
function getGateGuardianTributeSlots(player) {
  const found = { sanga_of_the_thunder: -1, kazejin: -1, suijin: -1 };
  (player?.field?.monsters || []).forEach((card, slot) => {
    if (!card || card.faceDown) return;
    const key = gateGuardianComponentKey(card);
    if (key && found[key] < 0) found[key] = slot;
  });
  return Object.values(found).every(slot => slot >= 0) ? Object.values(found) : null;
}
// LON 0.16.91 — substituicao exclusiva: monstros do campo, jamais mistura com Cemitério.
function lonSpiritEliminationActive(game,player) {
  return Boolean(player && Number(player.lonSpiritEliminationTurn)===Number(game.turn));
}
function lonBanishCostCardMatches(game,card,rule) {
  if(!card || !isMonster(card))return false;
  if(rule.race)return normalizeRace(psvEffectiveMonsterRace(game,card))===rule.race;
  if(rule.attribute)return normalizeAttribute(card.attribute)===rule.attribute;
  return true;
}

// Spirit Elimination: escolha de custo no campo (apenas monstros face-up) ou no Cemitério,
// sem permitir misturar as duas zonas. Candidatos são resolvidos novamente no servidor.
function lonSpiritBanishCostCandidates(game, player, sourceToKeep=null) {
  const field=lonSpiritEliminationActive(game,player);
  const cards=field?player.field.monsters:player.graveyard;
  return cards.flatMap((item,index)=>{
    if(!item || !isMonster(item) || (field && (item.faceDown || item===sourceToKeep))
       || (!field && Number(item.ownerId ?? player.id)!==Number(player.id)))return [];
    const zone=field?'monster':'graveyard';
    return [{card:item,ownerId:Number(player.id),zone,index,slot:field?index:undefined,
      ref:{ownerId:Number(player.id),zone,...(field?{slot:index}:{index}),...(item.instanceId?{instanceId:item.instanceId}:{})}}];
  });
}
function lonSpiritBanishCostValid(game,player,live,expectedField) {
  const zone=expectedField?'monster':'graveyard';
  return live.every(hit=>hit && hit.zone===zone && Number(hit.player.id)===Number(player.id)
    && isMonster(hit.card) && (expectedField?!hit.card.faceDown:Number(hit.card.ownerId??player.id)===Number(player.id)))
    && new Set(live.map(hit=>hit.card.instanceId||`${hit.zone}:${hit.index}`)).size===live.length;
}
function lonSpiritPayBanishCost(game,player,live,field) {
  // Todos os alvos já foram verificados antes desta operação.
  for(const hit of [...live].sort((a,b)=>b.index-a.index)){
    if(field)sendFieldMonsterToDestination(game,player.id,hit.index,'banished',{destroyed:false});
    else {
      const [removed]=player.graveyard.splice(hit.index,1);
      player.banished.push({...removed,faceDown:false});
    }
  }
}
function lonNecrofearCanEndPhase(game,owner,card) {
  return Boolean(Number(card?.id)===31829185 && getEffectDefinition(card)?.key==='dark_necrofear'
    && Number(card.lonNecrofearDestroyedTurn)===Number(game.turn)
    && Number(card.ownerId)===Number(owner.id) && Number(card.lonNecrofearHandledTurn)!==Number(game.turn)
    && !owner.field.spells.every(Boolean)
    && firstPsvFreeZone(game,owner)>=0 && !psvEquipEffectsSuppressed(game));
}
function lonNecrofearOpenEndPhaseChoice(game) {
  if(game.pendingChoice)return false;
  for(const id of game.playerOrder) {
    const owner=game.players[id],enemy=game.players[opponentIdFor(game,id)];
    if(!owner||!enemy)continue;
    for(const card of owner.graveyard) {
      if(!lonNecrofearCanEndPhase(game,owner,card))continue;
      const candidates=enemy.field.monsters.flatMap((monster,slot)=>monster&&!monster.faceDown
        && !isObeliskProtectedFromTarget(game,monster) && !isDragonProtectedByLordOfD(game,monster,owner.id)
        ? [{choiceId:makeChoiceId(game,'lon-necrofear-target',slot),card:{...monster},ownerId:Number(enemy.id),
            ref:{ownerId:Number(enemy.id),zone:'monster',slot,...(monster.instanceId?{instanceId:monster.instanceId}:{})}}] : []);
      if(!candidates.length){card.lonNecrofearHandledTurn=Number(game.turn);continue;}
      card.lonNecrofearHandledTurn=Number(game.turn);
      game.pendingChoice={id:makeChoiceId(game,'lon-necrofear-end',candidates.length),type:'lon_necrofear_end_equip',
        playerId:Number(owner.id),sourceCard:{...card},sourceInstanceId:card.instanceId,
        prompt:'Dark Necrofear: escolha 1 monstro adversário com a face para cima para equipar e tomar controle.',
        candidates,canDecline:false};
      return true;
    }
  }
  return false;
}
function lonNecrofearReturnControl(game,equip) {
  if(!equip?.lonNecrofearEquip || !equip.equippedToInstanceId)return;
  const found=findMonsterByInstanceId(game,equip.equippedToInstanceId);
  if(!found || found.card.lonNecrofearLeavingField || found.card.lonNecrofearEquipId!==equip.instanceId)return;
  const original=game.players[Number(found.card.lonNecrofearOriginalControllerId)];
  if(!original)return;
  const prev=found.player;
  if(Number(prev.id)===Number(original.id)){
    delete found.card.lonNecrofearEquipId;delete found.card.lonNecrofearOriginalControllerId;
    delete found.card.lonNecrofearOriginalSlot;return;
  }
  const pref=Number(found.card.lonNecrofearOriginalSlot);
  let slot=Number.isInteger(pref)&&pref>=0&&pref<5&&original.field.monsters[pref]===null&&!isPsvMonsterZoneBlocked(game,original.id,pref)?pref:firstPsvFreeZone(game,original);
  if(slot<0){sendFieldMonsterToDestination(game,prev.id,found.slot,'graveyard',{destroyed:true});return;}
  prev.field.monsters[found.slot]=null;
  delete found.card.lonNecrofearEquipId;delete found.card.lonNecrofearOriginalControllerId;
  delete found.card.lonNecrofearOriginalSlot;
  original.field.monsters[slot]=found.card;
  queueSpellRulerControlShiftTrigger(game,found.card,prev,original);
}
function lonNecrofearReconcileControl(game){
  const suppressed=psvEquipEffectsSuppressed(game);
  for(const id of game.playerOrder) {
    const holder=game.players[id];
    for(const equip of holder.field.spells) {
      if(!equip?.lonNecrofearEquip || !equip.equippedToInstanceId)continue;
      const found=findMonsterByInstanceId(game,equip.equippedToInstanceId);
      if(!found||found.card.lonNecrofearEquipId!==equip.instanceId)continue;
      const wanted=game.players[suppressed?Number(found.card.lonNecrofearOriginalControllerId):Number(holder.id)];
      if(!wanted || Number(found.player.id)===Number(wanted.id))continue;
      const slot=firstPsvFreeZone(game,wanted);
      if(slot<0)continue;
      found.player.field.monsters[found.slot]=null;
      wanted.field.monsters[slot]=found.card;
      queueSpellRulerControlShiftTrigger(game,found.card,found.player,wanted);
    }
  }
}

function isMainDeckNormalSummon(card) {
  if (LON_BANISH_SUMMONS[Number(card?.id)]) return false;
  const type = String(card.type || '').toLowerCase();
  const effectKey = getEffectDefinition(card)?.key;
  // Larvae Moth, Great Moth, Gate Guardian e Harpie Lady Sisters só podem usar procedimentos próprios.
  if (['larvae_moth', 'great_moth'].includes(effectKey) || isGateGuardianCard(card) || isHarpieLadySistersCard(card)
    || Number(card?.id) === 63162310 || normalizeEffectText(card?.name) === 'wall shadow') return false;
  return type.includes('monster') && !/(fusion|synchro|xyz|link|ritual)/.test(type);
}

function isFieldSpellCard(card) {
  if (!card || !/(spell|magia)/i.test(String(card.type || ''))) return false;
  return /^(field|campo)$/i.test(String(card.race || '').trim()) || /\bfield spell\b|magia de campo/i.test(String(card.type || ''));
}
function isSpellOrTrap(card) {
  const type = String(card.type || '').toLowerCase();
  return card?.isEquipSpell === true || type.includes('spell') || type.includes('trap') || type.includes('magia') || type.includes('armadilha');
}
function isSpellCardOnly(card) {
  const type = String(card?.type || '').toLowerCase();
  return (card?.isEquipSpell === true || /spell|magia/.test(type)) && !/trap|armadilha/.test(type);
}
function isTrapCardOnly(card) {
  const type = String(card?.type || '').toLowerCase();
  return /trap|armadilha/.test(type);
}

// PSV-019/020: a negação temporária não destrói nem desativa a carta no campo.
function psvEquipEffectsSuppressed(game) {
  return Number(game?.psvArmoredGlassTurn) === Number(game?.turn)
    || isPsvActiveContinuousTrap(game, 'the_emperors_holiday');
}
function psvFieldSpellSuppressed(game, card) {
  const entry = game?.psvWorldSuppression;
  return Boolean(card && entry && Number(entry.turn) === Number(game.turn)
    && ((entry.instanceId && card.instanceId === entry.instanceId)
      || (!entry.instanceId && Number(card.id) === Number(entry.cardId)
        && Number(card.ownerId) === Number(entry.ownerId))));
}
function isPsvContinuousEffectSuppressed(game, card) {
  if (!game || !card) return false;
  const subtype = `${card.race || ''} ${card.type || ''}`;
  if (!/continuous|cont[ií]nu[oa]/i.test(subtype)) return false;
  if (isSpellCardOnly(card)) return Number(game.psvMysticProbeTurn) === Number(game.turn);
  if (isTrapCardOnly(card)) return Number(game.psvMetalDetectorTurn) === Number(game.turn);
  return false;
}
function isEquipEffectCard(card) {
  return Boolean(card && ((getEffectDefinition(card)?.equip)
    || /\bequip\b|equipamento/i.test(`${card.type || ''} ${card.race || ''}`)));
}
// Somente Magias Normais podem ser ativadas no mesmo turno em que foram baixadas.
// No catálogo YGOPRODeck, o subtipo costuma estar em `race` (Normal, Quick-Play,
// Continuous, Equip, Field ou Ritual), enquanto `type` pode ser apenas "Spell Card".
function isNormalSpellCard(card) {
  if (!isSpellCardOnly(card)) return false;
  const subtype = `${String(card?.type || '')} ${String(card?.race || '')}`
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return !/(quick[\s-]*play|quickplay|continuous|equip|field|ritual|counter)/i.test(subtype);
}

function fakeTrapPotentialTargets(game, playerId, destructiveLink, responseCard = null) {
  if (!game || playerId == null || !destructiveLink || Number(destructiveLink.playerId) === Number(playerId)) return [];
  const owner = game.players[Number(playerId)];
  if (!owner) return [];
  const key = String(destructiveLink.effectKey || '');
  let candidates = [];
  if (key === 'heavy_storm' || key === 'harpies_feather_duster') {
    candidates = owner.field.spells.filter(Boolean);
  } else if (['mystical_space_typhoon', 'dust_tornado', 'remove_trap'].includes(key)) {
    const found = resolveCardRef(game, destructiveLink.target);
    if (found?.zone === 'spell' && Number(found.player.id) === Number(playerId)) candidates = [found.card];
  }
  // Fake Trap não pode proteger a si própria; precisa haver ao menos outra Armadilha
  // cuja destruição seria substituída. Magias continuam resolvendo normalmente.
  const responseInstanceId = responseCard?.instanceId || null;
  return candidates.filter(card => isTrapCardOnly(card)
    && (!responseInstanceId || card.instanceId !== responseInstanceId)
    && (responseInstanceId || card !== responseCard));
}
function fakeTrapProtectsCard(context, playerId, card) {
  if (!isTrapCardOnly(card) || !card?.instanceId) return false;
  const protectedIds = context?.fakeTrapProtectedInstanceIdsByPlayer?.[String(Number(playerId))];
  return Array.isArray(protectedIds) && protectedIds.includes(card.instanceId);
}
function hasLegalOfferingSummon(game, player) {
  if (!game || !player || Number(player.lifePoints) <= 500) return false;
  const ownFieldCount = (player.field?.monsters || []).filter(Boolean).length;
  let soulExchangeAvailable = false;
  if (Number(player.soulExchangeTurn) === Number(game.turn) && player.soulExchangeTarget) {
    const target = resolveCardRef(game, { ownerId: Number(player.soulExchangeTarget.ownerId), zone: 'monster',
      slot: player.soulExchangeTarget.slot, instanceId: player.soulExchangeTarget.instanceId });
    soulExchangeAvailable = Boolean(target && Number(target.player.id) !== Number(player.id));
  }
  return (player.hand || []).some(card => {
    if (!isMainDeckNormalSummon(card)) return false;
    const level = Number(card.level || 0);
    const required = level >= 7 ? 2 : level >= 5 ? 1 : 0;
    const ownRequired = Math.max(0, required - (soulExchangeAvailable && required > 0 ? 1 : 0));
    if (ownFieldCount < ownRequired) return false;
    // É possível liberar uma zona ao Tributar, ou utilizar uma zona atualmente vazia.
    return ownFieldCount < 5 || ownRequired > 0;
  });
}
function fail(reason) { return { ok: false, reason }; }
function succeeds(extra = {}) { return { ok: true, ...extra }; }

function takeFromHand(player, handIndex) {
  return player.hand.splice(handIndex, 1)[0];
}
function finishGame(game, winnerId, reason) {
  game.status = 'finished';
  game.winnerId = winnerId == null ? null : Number(winnerId);
  game.finishReason = reason;
  game.log.push({ message: reason, winnerId: game.winnerId });
}

function returnTemporaryControlAtEndOfTurn(game, turnPlayer) {
  for (const controllerId of game.playerOrder) {
    const controller = game.players[controllerId];
    for (let slot = 0; slot < controller.field.monsters.length; slot++) {
      const monster = controller.field.monsters[slot];
      if (!monster || Number(monster.controlExpiresPlayerId) !== Number(turnPlayer.id)
        || Number(monster.controlExpiresAtTurn) !== Number(game.turn)) continue;
      const originalController = game.players[Number(monster.controlOriginalControllerId)];
      controller.field.monsters[slot] = null;
      if (originalController) {
        const preferred = Number(monster.controlOriginalSlot);
        const returnSlot = Number.isInteger(preferred) && preferred >= 0 && preferred < 5 && !originalController.field.monsters[preferred]
          ? preferred : firstPsvFreeZone(game, originalController);
        if (returnSlot >= 0) {
          const returned = { ...monster };
          for (const key of ['controlOriginalControllerId', 'controlOriginalSlot', 'controlExpiresAtTurn', 'controlExpiresPlayerId']) delete returned[key];
          controller.field.monsters[slot] = null;
          originalController.field.monsters[returnSlot] = returned;
          queueSpellRulerControlShiftTrigger(game, returned, controller, originalController);
          game.log.push({ message: `${monster.name} retornou ao controle de ${originalController.username} no fim do turno.` });
          continue;
        }
      }
      const owner = game.players[Number(monster.ownerId)] || originalController || controller;
      monster.snatchStealLeavingField = true;
      removeEquipsForMonster(game, monster.instanceId);
      const returned = { ...monster, faceDown: false };
      for (const key of ['controlOriginalControllerId', 'controlOriginalSlot', 'controlExpiresAtTurn', 'controlExpiresPlayerId', 'snatchStealOriginalControllerId', 'snatchStealOriginalSlot', 'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField']) delete returned[key];
      moveCardToGraveyard(game, owner, returned);
      game.log.push({ message: `${monster.name} não pôde retornar ao campo por falta de zona livre e foi enviado ao Cemitério de ${owner.username}.` });
    }
  }
}

function findMonsterByInstanceId(game, instanceId) {
  if (!instanceId) return null;
  for (const id of game.playerOrder) {
    const owner = game.players[id];
    for (let slot = 0; slot < owner.field.monsters.length; slot++) {
      const card = owner.field.monsters[slot];
      if (card && card.instanceId === instanceId) return { player: owner, slot, card };
    }
  }
  return null;
}

function clearSnatchStealMarkers(card) {
  const clean = { ...card };
  for (const key of ['snatchStealOriginalControllerId', 'snatchStealOriginalSlot',
    'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField']) delete clean[key];
  return clean;
}

// LON: quando The Emperor's Holiday começa/termina a negação, Snatch Steal
// perde/recupera o efeito sem ser destruída. O monstro mantém o mesmo instanceId.
function reconcileLonSnatchControl(game) {
  const suppressed = psvEquipEffectsSuppressed(game);
  for (const controllerId of game.playerOrder || []) {
    const owner = game.players[controllerId];
    for (const equip of [...owner.field.spells]) {
      if (!equip || equip.faceDown || !equip.activated || !equip.equippedToInstanceId
        || getEffectDefinition(equip)?.key !== 'snatch_steal') continue;
      const found = findMonsterByInstanceId(game,equip.equippedToInstanceId);
      if (!found || found.card.snatchStealEquipInstanceId !== equip.instanceId) continue;
      const originalId = Number(found.card.snatchStealOriginalControllerId);
      if (!game.players[originalId]) continue;
      const expectedController = suppressed ? originalId : Number(owner.id);
      if (Number(found.player.id) === expectedController) continue;
      const target = game.players[expectedController];
      const originalSlot = Number(found.card.snatchStealOriginalSlot);
      let slot = suppressed && Number.isInteger(originalSlot) && originalSlot >= 0 && originalSlot < 5
        && target.field.monsters[originalSlot] === null && !isPsvMonsterZoneBlocked(game,target.id,originalSlot)
        ? originalSlot : firstPsvFreeZone(game,target);
      if (slot < 0) {
        sendFieldMonsterToDestination(game,found.player.id,found.slot,'graveyard',{destroyed:true});
        game.log.push({message:'Snatch Steal: sem zona livre para devolver o controle, o monstro equipado foi destruído.'});
        continue;
      }
      found.player.field.monsters[found.slot] = null;
      target.field.monsters[slot] = found.card;
      queueSpellRulerControlShiftTrigger(game,found.card,found.player,target);
      game.log.push({eventType:'EFFECT_RESOLVED',cardName:equip.name,
        message:`The Emperor's Holiday: ${found.card.name} passou ao controle de ${target.username} enquanto o Equipamento ${suppressed?'esta negado':'voltou a funcionar'}.`});
    }
  }
}

// Snatch Steal devolve o monstro ao controlador que o tinha antes da equipagem.
// Se a carta equipada já está saindo do campo, o equipamento não deve devolvê-la.
function returnSnatchStealMonster(game, equipCard) {
  if (!equipCard?.equippedToInstanceId) return false;
  const found = findMonsterByInstanceId(game, equipCard.equippedToInstanceId);
  if (!found || found.card.snatchStealLeavingField
    || found.card.snatchStealEquipInstanceId !== equipCard.instanceId) return false;
  const originalControllerId = Number(found.card.snatchStealOriginalControllerId);
  const snatchControllerId = Number(found.card.snatchStealControllerId);
  if (Number(found.player.id) !== snatchControllerId) {
    for (const key of ['snatchStealOriginalControllerId', 'snatchStealOriginalSlot',
      'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField']) delete found.card[key];
    return false;
  }
  const original = game.players[originalControllerId];
  if (!original) {
    for (const key of ['snatchStealOriginalControllerId', 'snatchStealOriginalSlot',
      'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField']) delete found.card[key];
    return false;
  }
  const preferredSlot = Number(found.card.snatchStealOriginalSlot);
  let returnSlot = Number.isInteger(preferredSlot) && preferredSlot >= 0 && preferredSlot < 5
    && original.field.monsters[preferredSlot] === null && !isPsvMonsterZoneBlocked(game, original.id, preferredSlot) ? preferredSlot : -1;
  if (returnSlot < 0) returnSlot = firstPsvFreeZone(game, original);
  const returned = clearSnatchStealMarkers(found.card);
  if (returnSlot < 0) {
    game.log.push({ message: `Snatch Steal deixou o campo, mas ${original.username} não tinha uma Zona de Monstros livre; ${returned.name} foi destruído.` });
    sendFieldMonsterToDestination(game, found.player.id, found.slot, 'graveyard', { destroyed: true });
    return true;
  }
  const previousController = found.player;
  found.player.field.monsters[found.slot] = null;
  original.field.monsters[returnSlot] = returned;
  queueSpellRulerControlShiftTrigger(game, returned, previousController, original);
  game.log.push({ eventType: 'EFFECT_RESOLVED', cardName: equipCard.name,
    message: `${equipCard.name} deixou o campo; ${returned.name} retornou ao controle de ${original.username}.` });
  return true;
}

function isMonsterBlockedBySpellbindingCircle(game, monster) {
  if (!monster?.instanceId) return false;
  return Boolean(game?.playerOrder?.some(id => game.players[id]?.field?.spells?.some(card => card
    && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'spellbinding_circle'
    && card.linkedMonsterInstanceId === monster.instanceId)));
}

function clearSpellbindingLinkForMonster(game, monsterInstanceId, destroyed = false) {
  if (!monsterInstanceId) return;
  for (const id of game.playerOrder || []) {
    const controller = game.players[id];
    for (let slot = 0; slot < (controller?.field?.spells?.length || 0); slot++) {
      const trap = controller.field.spells[slot];
      if (!trap || getEffectDefinition(trap)?.key !== 'spellbinding_circle'
        || trap.linkedMonsterInstanceId !== monsterInstanceId) continue;
      if (destroyed) {
        sendFieldSpellToGraveyard(game, controller.id, slot);
        game.log.push({ eventType: 'EFFECT_TRIGGERED', cardName: trap.name,
          message: `${trap.name}: o monstro que estava preso foi destruído; a Armadilha também foi enviada ao Cemitério.` });
      } else {
        delete trap.linkedMonsterInstanceId;
      }
    }
  }
}

// O motor passa DP/SP automaticamente, mas resolve aqui os efeitos contínuos que
// precisam acontecer durante a Fase de Apoio antes de entrar na MP1.
function processEquipStandbyEffects(game, standbyPlayerId) {
  const standbyPlayer = game.players[Number(standbyPlayerId)];
  if (!standbyPlayer) return;
  for (const controllerId of game.playerOrder) {
    const equipController = game.players[controllerId];
    for (const equip of equipController.field.spells) {
      if (!equip || equip.faceDown || !equip.activated || !equip.equippedToInstanceId) continue;
      if (psvEquipEffectsSuppressed(game)) continue;
      const def = getEffectDefinition(equip);
      const data = def && EQUIP_SPELL_EFFECTS[def.key];
      if (def?.key === 'snatch_steal') {
        const beneficiaryId = opponentIdFor(game, equipController.id);
        if (Number(standbyPlayer.id) === Number(beneficiaryId)
          && Number(equip.lastSnatchStealGainTurn) !== Number(game.turn)
          && findMonsterByInstanceId(game, equip.equippedToInstanceId)) {
          gainLifePoints(game, standbyPlayer, 1000);
          equip.lastSnatchStealGainTurn = Number(game.turn);
          game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(standbyPlayer.id), cardName: equip.name,
            message: `${equip.name}: ${standbyPlayer.username} ganhou 1000 LP durante sua Fase de Preparação.` });
        }
        continue;
      }
      if (!data?.atkLossPerStandby || !data.standbyPhasePlayer) continue;
      const target = findMonsterByInstanceId(game, equip.equippedToInstanceId);
      if (!target || target.card.faceDown) continue;
      if (data.nonMachineOnly && psvEffectiveMonsterRace(game, target.card) === 'machine') continue;
      const shouldTick = data.standbyPhasePlayer === 'equippedMonster'
        ? Number(target.player.id) === Number(standbyPlayer.id)
        : data.standbyPhasePlayer === 'equipController' && Number(equipController.id) === Number(standbyPlayer.id);
      if (!shouldTick || Number(equip.lastStandbyLossTurn) === Number(game.turn)) continue;
      equip.standbyAtkLoss = Number(equip.standbyAtkLoss || 0) + Number(data.atkLossPerStandby);
      equip.lastStandbyLossTurn = Number(game.turn);
      game.log.push({ message: `${data.name}: ${target.card.name} perde ${Number(data.atkLossPerStandby)} ATK durante a Fase de Apoio de ${standbyPlayer.username}. Perda acumulada por este equipamento: ${equip.standbyAtkLoss} ATK.` });
    }
  }
}

function hasFaceUpCastleOfDarkIllusions(game) {
  return Boolean(game?.playerOrder?.some(id => game.players[id]?.field?.monsters?.some(monster =>
    monster && !monster.faceDown && getEffectDefinition(monster)?.key === 'castle_of_dark_illusions')));
}

function resetPumpkingProgressIfNoCastle(game) {
  if (hasFaceUpCastleOfDarkIllusions(game)) return false;
  for (const id of game?.playerOrder || []) {
    for (const monster of game.players[id]?.field?.monsters || []) {
      if (!monster || getEffectDefinition(monster)?.key !== 'pumpking') continue;
      monster.pumpkingStandbyCount = 0;
      delete monster.pumpkingLastStandbyTurn;
    }
  }
  return true;
}

function addCastleZombieBonus(game, amount = 200) {
  let affected = 0;
  for (const id of game.playerOrder) {
    for (const monster of game.players[id].field.monsters) {
      if (!monster || monster.faceDown || psvEffectiveMonsterRace(game, monster) !== 'zombie') continue;
      monster.castleOfDarkIllusionsAtkBonus = Number(monster.castleOfDarkIllusionsAtkBonus || 0) + amount;
      monster.castleOfDarkIllusionsDefBonus = Number(monster.castleOfDarkIllusionsDefBonus || 0) + amount;
      affected++;
    }
  }
  return affected;
}

// Standby effects in Metal Raiders are resolved as each player's automatic SP begins.
// Castle applies a stat increase to the Zombie monsters currently face-up; Pumpking's own
// accumulated increase is conditional and resets when no face-up Castle remains.
function processMetalRaidersStandbyEffects(game, standbyPlayerId) {
  const standbyPlayer = game.players[Number(standbyPlayerId)];
  if (!standbyPlayer) return;
  for (const castle of standbyPlayer.field.monsters) {
    if (!castle || castle.faceDown || getEffectDefinition(castle)?.key !== 'castle_of_dark_illusions'
      || !castle.castleOfDarkIllusionsActive || Number(castle.castleOfDarkIllusionsLastStandbyTurn) === Number(game.turn)) continue;
    const ticks = Number(castle.castleOfDarkIllusionsStandbyCount || 0);
    if (ticks >= 4) continue;
    castle.castleOfDarkIllusionsStandbyCount = ticks + 1;
    castle.castleOfDarkIllusionsLastStandbyTurn = Number(game.turn);
    const affected = addCastleZombieBonus(game, 200);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(standbyPlayer.id), cardId: Number(castle.id), cardName: castle.name,
      message: `${castle.name}: na Fase de Preparação ${castle.castleOfDarkIllusionsStandbyCount}/4, aumentou ATK/DEF em 200 para ${affected} Zumbi(s) face-up.` });
  }

  if (!hasFaceUpCastleOfDarkIllusions(game)) {
    resetPumpkingProgressIfNoCastle(game);
    return;
  }
  for (const pumpking of standbyPlayer.field.monsters) {
    if (!pumpking || pumpking.faceDown || getEffectDefinition(pumpking)?.key !== 'pumpking'
      || Number(pumpking.pumpkingLastStandbyTurn) === Number(game.turn)) continue;
    const ticks = Number(pumpking.pumpkingStandbyCount || 0);
    if (ticks >= 4) continue;
    pumpking.pumpkingStandbyCount = ticks + 1;
    pumpking.pumpkingLastStandbyTurn = Number(game.turn);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(standbyPlayer.id), cardId: Number(pumpking.id), cardName: pumpking.name,
      message: `${pumpking.name}: ganhou 100 ATK/DEF na Fase de Preparação (${pumpking.pumpkingStandbyCount}/4) enquanto Castle of Dark Illusions está face-up.` });
  }
}

function processMushroomManStandbyEffects(game, standbyPlayerId) {
  const controller = game.players[Number(standbyPlayerId)];
  if (!controller || game.status !== 'active') return;
  for (const monster of controller.field.monsters) {
    if (!monster || monster.faceDown || getEffectDefinition(monster)?.key !== 'mushroom_man_2') continue;
    controller.lifePoints -= 300;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(monster.id), cardName: monster.name,
      message: `${monster.name}: ${controller.username} perdeu 300 LP na Fase de Preparação por controlar este monstro face-up.` });
    if (controller.lifePoints <= 0) {
      finishIfLifePointsReachedZero(game);
      return;
    }
  }
}

function processSpellRulerStandbyEffects(game, standbyPlayerId) {
  const controller = game.players[Number(standbyPlayerId)];
  if (!controller || isSkillDrainActive(game)) return;
  for (let slot = 0; slot < controller.field.monsters.length; slot++) {
    const monster = controller.field.monsters[slot];
    if (!monster || monster.faceDown || getEffectDefinition(monster)?.key !== 'dark_zebra') continue;
    // O texto exige que Dark Zebra seja a única carta que o controlador possui no campo.
    const controlledCards = [
      ...controller.field.monsters,
      ...controller.field.spells,
      controller.field.fieldSpell
    ].filter(Boolean);
    if (controlledCards.length !== 1 || controlledCards[0].instanceId !== monster.instanceId) continue;
    const changed = (monster.position || 'attack') !== 'defense';
    monster.position = 'defense';
    monster.faceDown = false;
    // A restrição vale durante todo o turno em que sua regra automática da SP foi verificada.
    monster.positionChangedThisTurn = true;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(monster.id), cardName: monster.name,
      message: changed
        ? `${monster.name}: era a única carta de ${controller.username} no campo durante a Fase de Preparação e foi automaticamente colocado em Defesa. Sua posição não pode ser alterada neste turno.`
        : `${monster.name}: era a única carta de ${controller.username} no campo durante a Fase de Preparação; sua posição permanece em Defesa e não pode ser alterada neste turno.` });
  }
}

// Kotodama é uma regra contínua: assim que o estado do campo estabiliza,
// todos os monstros face-up com um nome repetido são destruídos.
function applyKotodamaFieldRule(game) {
  if (!game || isSkillDrainActive(game)) return 0;
  const active = game.playerOrder.some(id => game.players[id].field.monsters.some(card =>
    card && !card.faceDown && getEffectDefinition(card)?.key === 'kotodama'));
  if (!active) return 0;
  const groups = new Map();
  for (const ownerId of game.playerOrder) {
    const owner = game.players[ownerId];
    owner.field.monsters.forEach((card, slot) => {
      if (!card || card.faceDown) return;
      const key = normalizeEffectText(card.name);
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ownerId: Number(owner.id), slot, instanceId: card.instanceId, name: card.name });
    });
  }
  const duplicates = [...groups.values()].filter(group => group.length > 1).flat();
  duplicates.sort((a, b) => a.ownerId === b.ownerId ? b.slot - a.slot : a.ownerId - b.ownerId);
  let destroyed = 0;
  for (const entry of duplicates) {
    const owner = game.players[entry.ownerId];
    const current = owner?.field?.monsters?.[entry.slot];
    if (!current || (entry.instanceId && current.instanceId !== entry.instanceId) || current.faceDown) continue;
    sendFieldMonsterToDestination(game, owner.id, entry.slot, 'graveyard');
    destroyed++;
  }
  if (destroyed) game.log.push({ eventType: 'EFFECT_TRIGGERED', cardName: 'Kotodama',
    message: `Kotodama: destruiu ${destroyed} monstro(s) face-up que compartilhavam nome com outro monstro no campo.` });
  return destroyed;
}

function resolveKarateManEndPhaseDestructions(game, turn) {
  let destroyed = 0;
  for (const controllerId of game.playerOrder) {
    const controller = game.players[controllerId];
    for (let slot = 0; slot < controller.field.monsters.length; slot++) {
      const monster = controller.field.monsters[slot];
      if (!monster || getEffectDefinition(monster)?.key !== 'karate_man'
        || Number(monster.karateManDestroyAtTurn) !== Number(turn)) continue;
      sendFieldMonsterToDestination(game, controller.id, slot, 'graveyard', { destroyed: true });
      destroyed++;
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(monster.id), cardName: monster.name,
        message: `${monster.name}: foi destruído durante a Fase Final porque seu efeito de dobrar o ATK original foi utilizado neste turno.` });
    }
  }
  return destroyed;
}

// PSV: cada evento de compra (inclusive compras simultâneas) concede exatamente
// 500 LP por Solemn Wishes ativa; adicionar/buscar cartas à mão não é compra.
function triggerPsvDrawEffects(game, player, drawnCount, regularTurnDraw = false) {
  if (!game || !player || drawnCount <= 0 || game.status !== 'active') return;
  const activeWishes = player.field.spells.filter(card => card && !card.faceDown && card.activated
    && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'solemn_wishes');
  // Appropriate responde apenas a compras feitas fora de uma Draw Phase.
  // O evento inicial permite ativar a Armadilha, mas NÃO concede duas cartas nessa ativação.
  if (!regularTurnDraw && game.phase !== 'DRAW' && !isPsvJinzoActive(game)) {
    game.psvDrawResponseQueue ||= [];
    for (const id of game.playerOrder) {
      if (Number(id) === Number(player.id)) continue;
      const controller = game.players[id];
      const active = controller.field.spells.filter(card => card && !card.faceDown && card.activated
        && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'appropriate');
      if (active.length && Number(game.psvAppropriateDepth || 0) < 30) {
        game.psvAppropriateDepth = Number(game.psvAppropriateDepth || 0) + 1;
        for (const trap of active) {
          if (!controller.deck.length) break;
          drawPsvAware(game, controller, 2);
          game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(id),cardName:trap.name,
            message:`Appropriate: ${controller.username} comprou até duas cartas pela compra adversária fora da Draw Phase.`});
        }
        game.psvAppropriateDepth--;
      }
      if (controller.field.spells.some(card => card && card.faceDown && getEffectDefinition(card)?.key === 'appropriate')) {
        game.psvDrawResponseQueue.push({playerId:Number(id),drawPlayerId:Number(player.id)});
      }
    }
  }
  if (!activeWishes.length || isPsvJinzoActive(game)) return;
  // Cada Solemn Wishes é um evento de recuperação independente (Fire Princess ativa por evento).
  for (const wish of activeWishes) gainLifePoints(game, player, 500);
  game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardName: 'Solemn Wishes',
    message: `Solemn Wishes: ${player.username} comprou ${drawnCount} carta(s) em um evento e recuperou ${activeWishes.length * 500} LP (${activeWishes.length} carta(s) ativa(s)).` });
}
function isPsvColdWaveLock(game) {
  return Boolean(game?.psvColdWave && Number(game.turn) < Number(game.psvColdWave.turn) + 2);
}
// Mantém as cartas banidas pela Espada Força da Luz no monte de banidas do
// dono, sem revelar a identidade ao adversário. Só devolve na 4ª Standby.
function advancePsvLightforceStandby(game, standbyPlayer) {
  for (const item of [...(game.psvLightforceCards || [])]) {
    if (Number(item.ownerId) !== Number(standbyPlayer.id)) continue;
    item.standbysRemaining -= 1;
    if (item.standbysRemaining > 0) continue;
    const owner = game.players[Number(item.ownerId)];
    const index = owner?.banished?.findIndex(card => card.instanceId === item.instanceId) ?? -1;
    if (index >= 0) {
      const [card] = owner.banished.splice(index, 1);
      delete card.psvLightforceHidden;
      delete card.faceDown;
      owner.hand.push(card);
      game.log.push({ message: 'Lightforce Sword: uma carta banida temporariamente retornou à mão de seu dono.' });
    }
    game.psvLightforceCards.splice(game.psvLightforceCards.indexOf(item), 1);
  }
}
function drawPsvAware(game, player, count = 1, regularTurnDraw = false) {
  let drawn = 0;
  while (drawn < count && player.deck.length) {
    const card = player.deck.pop(); drawn++;
    if (card?.psvParasiteInOpponentDeck && Number(card.psvParasiteInOpponentDeck) === Number(player.id)) {
      const slot = firstPsvFreeZone(game, player);
      if (slot >= 0) {
        delete card.psvParasiteInOpponentDeck;
        player.field.monsters[slot] = { ...card, ownerId:Number(card.ownerId), position:'defense', faceDown:false,
          summonedThisTurn:true, specialSummonedThisTurn:true, hasAttacked:false, positionChangedThisTurn:false, psvParasiteHostId:Number(player.id) };
        player.lifePoints -= 1000;
        game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(player.id),cardName:'Parasite Paracide',
          message:`Parasite Paracide: ${player.username} comprou o Parasita, Invocou-o em Defesa e recebeu 1000 de dano.`});
      } else {
        delete card.psvParasiteInOpponentDeck;
        player.hand.push(card);
        game.log.push({message:'Parasite Paracide: sem Zona de Monstros livre, foi para a mão sem dano.'});
      }
    } else player.hand.push(card);
  }
  triggerPsvDrawEffects(game, player, drawn, regularTurnDraw);
  return drawn;
}
// PSV: estas Armadilhas só aplicam efeitos se estiverem face-up, resolvidas
// e não estiverem negadas por Jinzo. A leitura por jogador também usa a mesma regra.
function isPsvActiveContinuousTrap(game, key, controllerId = null) {
  if (!game || isPsvJinzoActive(game)) return false;
  return game.playerOrder.some(id => (controllerId != null && Number(id) !== Number(controllerId)) ? false
    : game.players[id].field.spells.some(card => card && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === key));
}
function isPsvLightInterventionActive(game) {
  return isPsvActiveContinuousTrap(game, 'light_of_intervention');
}

// Efeitos contínuos ativam automaticamente na Fase de Preparação de cada jogador.
// Armadilhas ficam suprimidas pelo Jinzo, Magias permanecem funcionais.
function processPsvStandbyEffects(game, standbyPlayerId) {
  const standbyPlayer = game.players[Number(standbyPlayerId)];
  if (!standbyPlayer || game.status !== 'active') return;
  // Kiseitai é uma Magia de Equipamento enquanto está anexada ao atacante.
  // O ganho pertence ao dono original e ocorre na Standby do adversário que ataca.
  for (const id of game.playerOrder) {
    if (Number(id) === Number(standbyPlayer.id)) continue;
    const owner = game.players[id];
    for (const equip of owner.field.spells) {
      if (!equip || !equip.psvKiseitaiEquip || equip.faceDown || !equip.activated) continue;
      const attached = findMonsterByInstanceId(game, equip.equippedToInstanceId);
      if (!attached || Number(attached.player.id) !== Number(standbyPlayer.id)) continue;
      const amount = Math.floor(Math.max(0, effectiveMonsterStats(game, attached.card).atk) / 2);
      gainLifePoints(game, owner, amount);
      game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(owner.id),cardName:'Kiseitai',
        message:`Kiseitai: ${owner.username} recuperou ${amount} LP na Preparação do atacante.`});
    }
  }
  for (const id of game.playerOrder) {
    const controller = game.players[id];
    for (const activeCard of controller.field.spells) {
      if (!activeCard || activeCard.faceDown || !activeCard.activated) continue;
      if (isPsvContinuousEffectSuppressed(game, activeCard)) continue;
      const key = getEffectDefinition(activeCard)?.key;
      if (key === 'the_eye_of_truth' && !isPsvJinzoActive(game) && Number(id) !== Number(standbyPlayer.id)
        && standbyPlayer.hand.some(isSpellCardOnly)) {
        gainLifePoints(game, standbyPlayer, 1000);
        game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(standbyPlayer.id), cardId: Number(activeCard.id), cardName: activeCard.name,
          message: `The Eye of Truth: ${standbyPlayer.username} mostrou uma Magia na mão e recuperou 1000 LP.` });
      } else if (key === 'burning_land') {
        standbyPlayer.lifePoints -= 500;
        game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(standbyPlayer.id), cardId: Number(activeCard.id), cardName: activeCard.name,
          message: `Burning Land: ${standbyPlayer.username} sofreu 500 de dano na Fase de Preparação.` });
      } else if (key === 'minor_goblin_official' && Number(id) !== Number(standbyPlayer.id) && !isPsvJinzoActive(game)) {
        standbyPlayer.lifePoints -= 500;
        game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(standbyPlayer.id), cardId: Number(activeCard.id), cardName: activeCard.name,
          message: `Minor Goblin Official: ${standbyPlayer.username} sofreu 500 de dano na sua Fase de Preparação.` });
      }
      if (standbyPlayer.lifePoints <= 0) { finishIfLifePointsReachedZero(game); return; }
    }
  }
}

function clearMetalRaidersFieldBonuses(card) {
  if (!card) return;
  for (const key of ['castleOfDarkIllusionsAtkBonus', 'castleOfDarkIllusionsDefBonus',
    'castleOfDarkIllusionsActive', 'castleOfDarkIllusionsStandbyCount', 'castleOfDarkIllusionsLastStandbyTurn',
    'pumpkingStandbyCount', 'pumpkingLastStandbyTurn']) delete card[key];
}

// Depois da Fase Final, o próximo jogador compra; a Fase de Preparação só é aberta quando Blast Juggler ou Patrol Robo precisam de uma janela de efeito elegível.
// LON 0.16.64: efeitos opcionais que ocorrem DURANTE fases do adversário.
// As fases automáticas do MetaDuel precisam pausar para o controlador escolher
// um alvo ou recusar. Cada cópia de monstro recebe uma única oportunidade.
function lonSpiritCanChangePosition(game, monster) {
  if (!monster || monster.faceDown || !['attack','defense'].includes(monster.position || 'attack')) return false;
  if (Number(monster.lonAquaLockedTurn) === Number(game.turn)) return false;
  if (isThousandEyesRestrictionActive(game, monster) || isMonsterBlockedBySpellbindingCircle(game, monster)) return false;
  const dragonCapture = game.playerOrder.some(id => game.players[id].field.spells.some(item =>
    item && !item.faceDown && item.activated && !isPsvContinuousEffectSuppressed(game,item)
      && getEffectDefinition(item)?.key === 'dragon_capture_jar'));
  if (dragonCapture && psvEffectiveMonsterRace(game,monster) === 'dragon') return false;
  return true;
}
function lonSpiritPhaseQueue(game, phase) {
  const ownerId = Number(opponentIdFor(game, game.activePlayerId));
  const owner = game.players[ownerId];
  const active = game.players[Number(game.activePlayerId)];
  if (!owner || !active || isSkillDrainActive(game)) return [];
  const expected = phase === 'STANDBY' ? 'aqua_spirit' : 'garuda_the_wind_spirit';
  const passcode = phase === 'STANDBY' ? 40916023 : 12800777;
  if (!active.field.monsters.some(monster => lonSpiritCanChangePosition(game, monster))) return [];
  return owner.field.monsters.filter(monster => monster && !monster.faceDown && Number(monster.id) === passcode
      && getEffectDefinition(monster)?.key === expected && monster.instanceId)
    .map(monster => ({playerId:ownerId, sourceInstanceId:monster.instanceId, phase, turn:Number(game.turn)}));
}
function openNextLonSpiritPhaseChoice(game, phase) {
  if (game.pendingChoice || game.status !== 'active' || isSkillDrainActive(game)) return false;
  const name = phase === 'STANDBY' ? 'lonAquaPhaseQueue' : 'lonGarudaPhaseQueue';
  const queue = Array.isArray(game[name]) ? game[name] : [];
  const expected = phase === 'STANDBY' ? 'aqua_spirit' : 'garuda_the_wind_spirit';
  const id = phase === 'STANDBY' ? 40916023 : 12800777;
  while (queue.length) {
    const entry = queue.shift();
    if (Number(entry.turn) !== Number(game.turn) || Number(entry.playerId) === Number(game.activePlayerId)) continue;
    const controller = game.players[Number(entry.playerId)];
    const active = game.players[Number(game.activePlayerId)];
    const source = controller?.field.monsters.find(monster => monster && !monster.faceDown
      && monster.instanceId === entry.sourceInstanceId && Number(monster.id) === id
      && getEffectDefinition(monster)?.key === expected);
    if (!source || !active || isSkillDrainActive(game)) continue;
    const candidates = active.field.monsters.flatMap((monster,slot) => lonSpiritCanChangePosition(game,monster)
      ? [{choiceId:makeChoiceId(game,'lon-spirit-position',slot),ref:{ownerId:Number(active.id),zone:'monster',slot,
           ...(monster.instanceId ? {instanceId:monster.instanceId}: {})},card:{...monster},ownerId:Number(active.id)}]
      : []);
    if (!candidates.length) continue;
    game.pendingChoice = {id:makeChoiceId(game,'lon-spirit-phase',candidates.length),
      type:'lon_spirit_phase_position',playerId:Number(controller.id),sourceInstanceId:entry.sourceInstanceId,
      effectKey:expected,phaseKey:phase,sourceCard:{...source},
      prompt:phase === 'STANDBY' ? 'Aqua Spirit: escolha um monstro adversário face-up para mudar de posição e bloqueá-lo nesta Fase de Preparação, ou recuse.'
        : 'Garuda the Wind Spirit: escolha um monstro adversário face-up para mudar de posição nesta Fase Final, ou recuse.',
      canDecline:true,declineLabel:'Não ativar este efeito',candidates};
    game.phase=phase;
    game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(controller.id),cardId:id,
      cardName:source.name,message:`${source.name}: ${controller.username} pode escolher um monstro adversário na ${PHASE_LABELS[phase]}.`});
    return true;
  }
  game[name]=null;
  return false;
}

function lonBattleDestroyedInOwnGraveyard(game, player, monster) {
  return Boolean(game && player && monster && isMonster(monster)
    && Number(monster.ownerId ?? player.id) === Number(player.id)
    && Number(monster.lonBattleDestroyedTurn) === Number(game.turn));
}
function lonReturnBattleDestroyedAtEnd(game) {
  const entries = Array.isArray(game.lonDoomedReturnQueue) ? game.lonDoomedReturnQueue : [];
  game.lonDoomedReturnQueue = [];
  for (const item of entries) {
    if (Number(item.turn) !== Number(game.turn)) continue;
    const owner = game.players[Number(item.playerId)];
    const index = owner?.graveyard.findIndex(card => card.instanceId && card.instanceId === item.instanceId
      && lonBattleDestroyedInOwnGraveyard(game, owner, card)) ?? -1;
    if (index < 0) continue; // Alvo deixou o Cemitério antes da Fase Final.
    const [card] = owner.graveyard.splice(index, 1);
    delete card.lonBattleDestroyedTurn;
    owner.hand.push({ ...card, faceDown:false });
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(owner.id),cardId:19827717,
      cardName:'Return of the Doomed',message:`Return of the Doomed: ${card.name} voltou à mão de ${owner.username} na Fase Final.`});
  }
}
// LON 0.16.86 — Equipamento com destruição no segundo turno posterior do controlador.
function getLonEquipCards(game) {
  return (game?.playerOrder || []).flatMap(id => (game.players[id]?.field?.spells || []).flatMap((card, slot) =>
    card && !card.faceDown && card.activated && card.equippedToInstanceId
      && (getEffectDefinition(card)?.equip || card.isEquipSpell || card.relinquishedEquip || card.psvSwordHunterEquip || card.psvKiseitaiEquip)
      ? [{instanceId:card.instanceId,ownerId:Number(id),slot}] : []));
}
function findLonEquipById(game, instanceId) {
  for (const id of game?.playerOrder || []) {
    const owner=game.players[id];
    const slot=owner.field.spells.findIndex(card=>card?.instanceId===instanceId);
    if (slot>=0) return {player:owner,slot,card:owner.field.spells[slot]};
  }
  return null;
}
function resetLonEkibyoTimer(game, equip, monster) {
  if (!equip || getEffectDefinition(equip)?.key!=='ekibyo_drakmord') return;
  const current=findMonsterByInstanceId(game, monster.instanceId);
  equip.lonEkibyoLastControllerId=Number(current?.player.id ?? monster.ownerId);
  equip.lonEkibyoResetTurn=Number(game.turn);
  equip.lonEkibyoCompletedTurns=0;
}
function refreshLonEkibyoControlTimers(game) {
  for (const {instanceId} of getLonEquipCards(game)) {
    const found=findLonEquipById(game,instanceId);
    if (!found || getEffectDefinition(found.card)?.key!=='ekibyo_drakmord') continue;
    const attached=findMonsterByInstanceId(game, found.card.equippedToInstanceId);
    if (!attached) continue;
    if (Number(found.card.lonEkibyoLastControllerId)!==Number(attached.player.id))
      resetLonEkibyoTimer(game,found.card,attached.card);
  }
}
function resolveLonEkibyoEndOfTurn(game, endingPlayer) {
  refreshLonEkibyoControlTimers(game);
  for (const {instanceId} of getLonEquipCards(game)) {
    const found=findLonEquipById(game,instanceId);
    if (!found || getEffectDefinition(found.card)?.key!=='ekibyo_drakmord') continue;
    const equip=found.card;
    const attached=findMonsterByInstanceId(game,equip.equippedToInstanceId);
    if (!attached || Number(attached.player.id)!==Number(endingPlayer.id)) continue;
    if (Number(equip.lonEkibyoResetTurn)===Number(game.turn)) continue;
    equip.lonEkibyoCompletedTurns=Math.min(2,Number(equip.lonEkibyoCompletedTurns||0)+1);
    if (equip.lonEkibyoCompletedTurns<2 || psvEquipEffectsSuppressed(game)) continue;
    // Retornar à mão somente após verificar que o monstro foi destruído.
    equip.lonEkibyoReturning=true;
    const monster=attached.card;
    sendFieldMonsterToDestination(game,attached.player.id,attached.slot,'graveyard',{destroyed:true});
    const remaining=findMonsterByInstanceId(game,monster.instanceId);
    const current=findLonEquipById(game,instanceId);
    if (remaining || !current) {if (current) delete current.card.lonEkibyoReturning;continue;}
    current.player.field.spells[current.slot]=null;
    const owner=game.players[Number(equip.ownerId)] || current.player;
    const returned={...equip,faceDown:false,activated:false};
    for (const key of ['equippedToInstanceId','continuous','lonEkibyoLastControllerId','lonEkibyoResetTurn',
      'lonEkibyoCompletedTurns','lonEkibyoReturning','activationPending','setTurn']) delete returned[key];
    owner.hand.push(returned);
    game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(current.player.id),cardId:Number(equip.id),cardName:equip.name,
      message:`Ekibyo Drakmord: ${monster.name} foi destruído no fim do segundo turno de seu controlador e a Magia retornou à mão do dono.`});
  }
}
function canLonEquipTransfer(game, equipped, target) {
  const equip=equipped?.card, targetMonster=target?.card;
  if (!equip || !targetMonster || targetMonster.faceDown || isObeliskProtectedFromTarget(game,targetMonster)
    || isDragonProtectedByLordOfD(game,targetMonster,equipped.player.id)) return false;
  const key=getEffectDefinition(equip)?.key;
  if (equip.psvKiseitaiEquip || equip.relinquishedEquip) return false;
  if (equip.psvSwordHunterEquip) return getEffectDefinition(targetMonster)?.key==='sword_hunter';
  const data=EQUIP_SPELL_EFFECTS[key];
  if (!data) return false;
  if (data.ownSideOnly && Number(target.player.id)!==Number(equipped.player.id)) return false;
  if (data.equipOnlyToName && normalizeEffectText(targetMonster.name)!==normalizeEffectText(data.equipOnlyToName)) return false;
  if (key==='snatch_steal') return Number(target.player.id)!==Number(equipped.player.id)
    && firstPsvFreeZone(game,equipped.player)>=0;
  if (data.attribute && normalizeAttribute(targetMonster.attribute)!==normalizeAttribute(data.attribute)) return false;
  if (data.race && psvEffectiveMonsterRace(game,targetMonster)!==normalizeRace(data.race)) return false;
  return Boolean(data.any || data.attribute || data.race);
}
// LON 0.16.89: 'FINAL' — condição de vitória de Destiny Board.
// Não consulta texto de carta nem aceita nomes passados pelo cliente: somente passcodes TCG.
const LON_FINAL_ORDER = Object.freeze([31893528,67287533,94772232,30170981]);
const LON_FINAL_IDS = new Set([94212438,...LON_FINAL_ORDER]);
function lonFinalIsCard(card) {return Boolean(card && LON_FINAL_IDS.has(Number(card.id)));}
function lonFinalValidMessage(card) {return Boolean(card && LON_FINAL_ORDER.includes(Number(card.id)) &&
  getEffectDefinition(card)?.key===`spirit_message_${'inal'[LON_FINAL_ORDER.indexOf(Number(card.id))]}`);}
function lonFinalCleanup(game,controller) {
  // A regra remove TODAS as mensagens e tábuas do mesmo controlador quando qualquer uma sai.
  // Ao remover outra carta não deve disparar recursivamente a limpeza.
  if (!controller || game.lonFinalCleaning) return 0;
  game.lonFinalCleaning = true;
  let removed=0;
  try {
    for (let slot=0;slot<5;slot++) {
      if (!lonFinalIsCard(controller.field.spells[slot])) continue;
      if (sendFieldSpellToGraveyard(game,controller.id,slot)) removed++;
    }
  } finally {game.lonFinalCleaning=false;}
  if (removed) game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(controller.id),cardId:94212438,
    message:`Destiny Board: ${removed} carta(s) FINAL restantes foram enviadas ao Cemitério porque uma peça deixou o campo.`});
  return removed;
}
function lonFinalPlaceDuringOpponentEnd(game,turnPlayer) {
  // O efeito apenas coloca UMA letra por Tábua ativa, uma vez em cada Fase Final adversária.
  // Jinzo/Metal Detector suprimem a Armadilha; zonas ocupadas impedem a colocação.
  for (const controllerId of game.playerOrder) {
    if (Number(controllerId)===Number(turnPlayer.id)) continue;
    const controller=game.players[controllerId];
    const boards=controller.field.spells.filter(card=>card && Number(card.id)===94212438 &&
      getEffectDefinition(card)?.key==='destiny_board' && !card.faceDown && card.activated &&
      !isPsvContinuousEffectSuppressed(game,card) && !isPsvJinzoActive(game));
    for (const board of boards) {
      if (Number(board.lonFinalLastTurn)===Number(game.turn)) continue;
      const nextIndex=LON_FINAL_ORDER.findIndex(id=>!controller.field.spells.some(card=>
        card && Number(card.id)===id && lonFinalValidMessage(card) && !card.faceDown && card.activated));
      if (nextIndex<0) { game.winCondition='destiny_board';
        finishGame(game,controller.id,`${controller.username} venceu com Destiny Board: FINAL completo.`);
        return true;
      }
      const slot=controller.field.spells.findIndex(item=>!item);
      if (slot<0) continue;
      const nextId=LON_FINAL_ORDER[nextIndex];
      let index=controller.hand.findIndex(item=>Number(item.id)===nextId && lonFinalValidMessage(item));
      let place;
      let origin;
      if (index>=0) {place=controller.hand.splice(index,1)[0];origin='mao';}
      else {
        index=controller.deck.findIndex(item=>Number(item.id)===nextId && lonFinalValidMessage(item));
        if (index<0) continue;
        place=controller.deck.splice(index,1)[0];origin='Deck';shuffle(controller.deck);
      }
      controller.field.spells[slot]={...place,ownerId:Number(place.ownerId??controller.id),
        faceDown:false,activated:true,continuous:true,setTurn:Number(game.turn),lonFinalPlacedByBoard:true};
      board.lonFinalLastTurn=Number(game.turn);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(controller.id),cardId:nextId,
        cardName:place.name,message:`Destiny Board: Mensagem ${'INAL'[nextIndex]} colocada da ${origin} na Zona de Magias/Armadilhas.`});
      if (LON_FINAL_ORDER.every(id=>controller.field.spells.some(card=>card && Number(card.id)===id &&
            lonFinalValidMessage(card) && !card.faceDown && card.activated))
          && controller.field.spells.some(card=>card && Number(card.id)===94212438 && !card.faceDown && card.activated)) {
        game.winCondition='destiny_board';
        finishGame(game,controller.id,`${controller.username} venceu com Destiny Board: FINAL completo.`);
        return true;
      }
    }
  }
  return false;
}
function finishTurn(game, player) {
  if(lonNecrofearOpenEndPhaseChoice(game))return succeeds({choicePending:true,effectKey:'dark_necrofear'});
  if (lonFinalPlaceDuringOpponentEnd(game,player)) return succeeds({winnerId:game.winnerId,winCondition:game.winCondition});
  resolveLonIllusionEndPhase(game);
  resolveLonEkibyoEndOfTurn(game, player);
  // Bazoo: +300 por banido permanece ate o FIM do turno do oponente.
  for(const id of game.playerOrder) for(const monster of game.players[id].field.monsters) {
    if (!monster || !monster.lonBazooBonus) continue;
    if (Number(monster.lonBazooExpiryPlayerId)===Number(player.id)
      && Number(monster.lonBazooExpiryTurn)<=Number(game.turn)) {
      delete monster.lonBazooBonus;
      delete monster.lonBazooExpiryTurn;
      delete monster.lonBazooExpiryPlayerId;
    }
  }
  lonReturnBattleDestroyedAtEnd(game);
  resolveSliferAtEndPhase(game);
  // Infinite Dismissal: ao terminar a Fase Final, destrua apenas monstros
  // invocados Normalmente ou por Virar neste turno (não os que foram Colocados
  // ou Invocados por Invocação-Especial). Jinzo nega o efeito contínuo.
  if (isPsvContinuousActive(game, 'infinite_dismissal')) {
    for (const id of game.playerOrder) for (let slot = 0; slot < 5; slot++) {
      const monster = game.players[id].field.monsters[slot];
      if (!monster || Number(monster.psvNormalOrFlipSummonedTurn) !== Number(game.turn)
        || Number(monster.level || 0) > 3 || Number(monster.level || 0) < 1) continue;
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(id), cardName: 'Infinite Dismissal',
        message: `Infinite Dismissal: ${monster.name} de Nível ${monster.level} foi destruído na Fase Final.` });
      sendFieldMonsterToDestination(game, id, slot, 'graveyard', { destroyed: true });
    }
  }

  // PSV: Limiter Removal destrói as Máquinas afetadas ao fim deste turno,
  // mesmo que a Magia tenha sido ativada durante uma janela de resposta.
  for (const id of game.playerOrder) for (let slot = 0; slot < 5; slot++) {
    const monster = game.players[id].field.monsters[slot];
    if (monster && Number(monster.psvLimiterUntilTurn) === Number(game.turn)) {
      sendFieldMonsterToDestination(game, id, slot, 'graveyard', { destroyed: true });
    }
  }
  returnTemporaryControlAtEndOfTurn(game, player);
  // Graverobber: Magia emprestada que não foi ativada volta ao Cemitério de seu dono
  // mesmo se o duelista a tiver Baixado. Sem essa limpeza, a carta seria roubada definitivamente.
  for (const id of game.playerOrder) {
    const borrower = game.players[id];
    for (let i = borrower.hand.length - 1; i >= 0; i--) {
      const candidate = borrower.hand[i];
      if (!candidate?.psvBorrowedByGraverobber || Number(candidate.psvGraverobberTurn) !== Number(game.turn)) continue;
      borrower.hand.splice(i, 1);
      const owner = game.players[Number(candidate.ownerId)] || borrower;
      const returned = {...candidate}; delete returned.psvBorrowedByGraverobber; delete returned.psvGraverobberTurn;
      moveCardToGraveyard(game, owner, returned);
    }
    for (let slot = 0; slot < borrower.field.spells.length; slot++) {
      const candidate = borrower.field.spells[slot];
      if (candidate?.psvBorrowedByGraverobber && candidate.faceDown && Number(candidate.psvGraverobberTurn) === Number(game.turn))
        sendFieldSpellToGraveyard(game, borrower.id, slot);
    }
    const field = borrower.field.fieldSpell;
    if (field?.psvBorrowedByGraverobber && field.faceDown && Number(field.psvGraverobberTurn) === Number(game.turn))
      sendFieldZoneSpellToGraveyard(game, borrower.id);
  }
  if (game.extraBattlePhase && Number(game.extraBattlePhase.playerId) === Number(player.id)
    && Number(game.extraBattlePhase.turn) === Number(game.turn)) game.extraBattlePhase = null;
  for (const id of game.playerOrder) {
    const endingPlayer = game.players[id];
    if (Number(endingPlayer.lastWillActiveTurn) === Number(game.turn)) { delete endingPlayer.lastWillActiveTurn; delete endingPlayer.lastWillSourceCard; }
    if (Number(endingPlayer.soulExchangeTurn) === Number(game.turn)) {
      delete endingPlayer.soulExchangeTurn;
      delete endingPlayer.soulExchangeTarget;
    }
    if (Number(endingPlayer.cannotBattleTurn) === Number(game.turn)) delete endingPlayer.cannotBattleTurn;
  }
  game.finalPhaseWindow = null;
  game.lonGarudaPhaseQueue = null;
  game.lonAquaPhaseQueue = null;
  const lonInfiniteCardsActive = game.playerOrder.some(id => game.players[id].field.spells.some(spell =>
    spell && !spell.faceDown && spell.activated && getEffectDefinition(spell)?.key === 'infinite_cards'));
  if (!lonInfiniteCardsActive && player.hand.length > MAX_HAND_SIZE) {
    const excess = player.hand.length - MAX_HAND_SIZE;
    const candidates = player.hand.map((card, index) => ({
      choiceId: makeChoiceId(game, 'hand-limit-discard-card', index),
      ref: { ownerId: Number(player.id), zone: 'hand', index, ...(card.instanceId ? { instanceId: card.instanceId } : {}) },
      card: { ...card }, ownerId: Number(player.id), hidden: false
    }));
    game.pendingChoice = {
      id: makeChoiceId(game, 'hand-limit-discard', candidates.length), type: 'hand_limit_discard',
      playerId: Number(player.id), sourceCard: { id: 0, name: 'Limite de mão', type: 'Regra do duelo' },
      prompt: `Você tem ${player.hand.length} cartas na mão. Selecione exatamente ${excess} carta(s) para descartar ao Cemitério. O limite é ${MAX_HAND_SIZE} cartas.`,
      minSelect: excess, maxSelect: excess, candidates
    };
    game.log.push({ message: `${player.username} excedeu o limite de ${MAX_HAND_SIZE} cartas na mão e deve descartar ${excess} carta(s) para o Cemitério.` });
    return succeeds({ handLimitDiscardRequired: true, requiredDiscards: excess });
  }
  // Espadas da Luz Reveladora conta apenas os turnos concluídos do oponente
  // de quem controla a magia; o turno de quem a ativou não reduz o contador.
  for (const controllerId of game.playerOrder) {
    const controller = game.players[controllerId];
    for (let slot = 0; slot < controller.field.spells.length; slot++) {
      const item = controller.field.spells[slot];
      if (!item || item.faceDown || getEffectDefinition(item)?.key !== 'swords_of_revealing_light'
        || Number(player.id) === Number(controller.id)) continue;
      const fallbackRemaining = Math.max(1, Math.ceil((Number(item.expiresAtTurn || (game.turn + 6)) - Number(game.turn)) / 2));
      const currentRemaining = Number.isFinite(Number(item.swordsTurnsRemaining))
        ? Number(item.swordsTurnsRemaining) : fallbackRemaining;
      if (currentRemaining <= 1) {
        item.swordsTurnsRemaining = 0;
        sendFieldSpellToGraveyard(game, controller.id, slot);
        game.log.push({ message: 'Espadas da Luz Reveladora completou os três turnos do oponente e foi enviada ao Cemitério.' });
      } else {
        item.swordsTurnsRemaining = currentRemaining - 1;
      }
    }
  }

  // Gamble: o turno pulado não possui Compra/Preparação/Principal/Batalha/Final.
  // Avançar diretamente duas contagens preserva a alternância e as durações
  // baseadas em turnos, sem criar compra nem abrir janelas ao duelista punido.
  let nextId = game.playerOrder.find(id => id !== player.id);
  const skipped = game.players[nextId];
  if (skipped?.psvSkipNextTurn) {
    skipped.psvSkipNextTurn = false;
    game.turn += 1;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(skipped.id), cardName: 'Gamble',
      message: `Gamble: ${skipped.username} pulou todo o seu próximo turno.` });
    nextId = Number(player.id);
  }
  const next = game.players[nextId];
  player.normalSummoned = false;
  next.normalSummoned = false;
  player.joeySummonedThisTurn = false;
  next.joeySummonedThisTurn = false;
  game.activePlayerId = nextId;
  game.turn += 1;
  // Solomon's Lawbook suprime TODA a próxima Standby do controlador,
  // inclusive manutenções e efeitos automáticos; não suprime a compra.
  processPsvDimensionholeReturn(game, next);
  const skipStandby = next.psvSkipNextStandby === true;
  next.psvSkipNextStandby = false;
  game.lonAquaPhaseQueue = skipStandby ? null : lonSpiritPhaseQueue(game,'STANDBY');
  if (!skipStandby) {
    advancePsvLightforceStandby(game, next);
    checkExodiaWinCondition(game);
    if (game.status !== 'active') return succeeds();
    processEquipStandbyEffects(game, nextId);
    processMetalRaidersStandbyEffects(game, nextId);
    processMushroomManStandbyEffects(game, nextId);
  }
  if (game.status !== 'active') return succeeds();
  const hasBlastJugglerStandbyEffect = next.field.monsters.some(monster => monster && !monster.faceDown && getEffectDefinition(monster)?.key === 'blast_juggler');
  const opponentHasSetCard = [
    ...player.field.monsters, ...player.field.spells, player.field.fieldSpell
  ].some(item => item && item.faceDown && Number(item.ownerId ?? player.id) === Number(player.id));
  const hasPatrolRoboStandbyEffect = !isSkillDrainActive(game)
    && next.field.monsters.some(monster => monster && !monster.faceDown && getEffectDefinition(monster)?.key === 'patrol_robo')
    && opponentHasSetCard;
  const hasJigenBakudanStandbyEffect = !isSkillDrainActive(game)
    && next.field.monsters.some(monster => monster && !monster.faceDown
      && getEffectDefinition(monster)?.key === 'jigen_bakudan' && monster.jigenBakudanArmed === true);
  const hasCurseOfFiendStandbyEffect = next.hand.some(card => getEffectDefinition(card)?.key === 'curse_of_fiend')
    || next.field.spells.some(card => card && card.faceDown
      && getEffectDefinition(card)?.key === 'curse_of_fiend' && Number(card.setTurn ?? game.turn) < Number(game.turn));
  const hasStandbyEffect = !skipStandby && (hasBlastJugglerStandbyEffect || hasPatrolRoboStandbyEffect
    || hasJigenBakudanStandbyEffect || hasCurseOfFiendStandbyEffect);
  game.standbyWindowOpen = Boolean(hasStandbyEffect);
  game.phase = hasStandbyEffect ? 'STANDBY' : 'MAIN1';
  // Os marcadores são do turno atual, não do dono original do monstro.
  // Limpe os dois campos para que um monstro roubado por Troca de Corações
  // não herde bloqueios de ataque/posição do turno anterior.
  for (const id of game.playerOrder) {
    const controller = game.players[id];
    for (const monster of controller.field.monsters) if (monster) {
      monster.hasAttacked = false;
      monster.psvAttackCount = 0;
      monster.positionChangedThisTurn = false;
      monster.summonedThisTurn = false;
    }
  }
  if (!skipStandby) processSpellRulerStandbyEffects(game, nextId);
  const skipDraw = next.psvSkipNextDraw === true;
  next.psvSkipNextDraw = false;
  if (!skipDraw && !next.deck.length) {
    finishGame(game, player.id, `${next.username} perdeu: não há cartas para comprar.`);
    return succeeds();
  }
  if (!skipDraw) drawPsvAware(game, next, 1, true);
  checkExodiaWinCondition(game);
  if (game.status !== 'active') return succeeds();
  if (!skipStandby) processPsvStandbyEffects(game, nextId);
  if (game.status !== 'active') return succeeds();
  if (!skipStandby) processLonStandbyEffects(game, nextId);
  if (game.status !== 'active') return succeeds();
  // A inspeção é uma escolha opcional POR CÓPIA durante a Standby adversária.
  // Se houver manutenção, a escolha é aberta depois dela, sem perder prioridade.
  game.pendingPsvInspectionQueue = skipStandby ? null : game.playerOrder
    .filter(id => Number(id) !== Number(nextId))
    .flatMap(id => game.players[id].field.spells.filter(card => card && !card.faceDown && card.activated
      && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'inspection')
      .map(card => ({ controllerId: Number(id), instanceId: card.instanceId })));
  const messengerUpkeepPending = !skipStandby && queuePsvRegulationUpkeep(game, next);
  if (!game.pendingChoice && !skipStandby) lonNextFairyBoxUpkeep(game);
  const mirrorWallUpkeepPending = !messengerUpkeepPending && Boolean(game.pendingChoice?.type === 'psv_mirror_wall_upkeep');
  if (skipDraw) game.log.push({ message: `Time Seal: ${next.username} pulou a Fase de Compra deste turno.` });
  if (skipStandby) game.log.push({ message: `Solomon's Lawbook: ${next.username} pulou integralmente a Fase de Preparação.` });
  game.log.push({ message: messengerUpkeepPending
    ? `A Fase Final (EP) de ${player.username} foi concluída. Turno ${game.turn}: ${next.username} comprou 1 carta e deve resolver a manutenção de Messenger of Peace na Fase de Preparação.`
    : mirrorWallUpkeepPending ? `Turno ${game.turn}: ${next.username} possui uma escolha pendente da Fase de Preparação.`
    : hasStandbyEffect
      ? `A Fase Final (EP) de ${player.username} foi concluída. Turno ${game.turn}: ${next.username} comprou 1 carta e entrou na Fase de Preparação para resolver efeitos elegíveis de monstros como Blast Juggler ou Patrol Robo.`
      : `A Fase Final (EP) de ${player.username} foi concluída. Turno ${game.turn}: ${next.username} comprou 1 carta; DP e SP passaram automaticamente e o jogador entrou na MP1.` });
  if (!game.pendingChoice && !skipStandby) openNextLonSpiritPhaseChoice(game,'STANDBY');
  return succeeds();
}

function finalPhaseContext(player) {
  return { kind: 'endPhase', playerId: Number(player.id), sourcePlayerId: Number(player.id), chainLinks: 0 };
}

function resolveSteelScorpionDelayedDestructions(game, endingPlayer) {
  if (!game || !endingPlayer) return;
  const currentTurn = Number(game.turn);
  for (const controllerId of game.playerOrder) {
    const controller = game.players[controllerId];
    for (let slot = 0; slot < controller.field.monsters.length; slot++) {
      const monster = controller.field.monsters[slot];
      if (!monster || !Array.isArray(monster.steelScorpionMarks)) continue;
      const dueMarks = monster.steelScorpionMarks.filter(mark => Number(mark.duePlayerId) === Number(endingPlayer.id)
        && Number(mark.dueTurn) <= currentTurn);
      if (!dueMarks.length) continue;
      monster.steelScorpionMarks = monster.steelScorpionMarks.filter(mark => !(Number(mark.duePlayerId) === Number(endingPlayer.id)
        && Number(mark.dueTurn) <= currentTurn));
      const ownerName = game.players[Number(monster.ownerId)]?.username || controller.username;
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(endingPlayer.id), cardId: Number(monster.id), cardName: monster.name,
        message: `Steel Scorpion: ${monster.name}, que não é Máquina e atacou Steel Scorpion anteriormente, foi destruído na Fase Final do segundo turno posterior.` });
      sendFieldMonsterToDestination(game, controller.id, slot, 'graveyard', { destroyed: true });
      game.log.push({ message: `${monster.name} foi enviado ao Cemitério de ${ownerName} pelo efeito atrasado de Steel Scorpion.` });
    }
  }
}

// A Fase Final dá oportunidade de ativação ao jogador do turno e, quando ele passa ou
// termina suas opções, ao oponente. O servidor mantém a prioridade para impedir ações fora da janela.
function beginFinalPhase(game, player) {
  if (!game || !player || Number(game.activePlayerId) !== Number(player.id)) return fail('Somente o duelista ativo pode abrir a Fase Final.');
  if (game.phase === 'BATTLE') { psvMagicalHatsBattleEnd(game); resolvePsvGoblinBattleEnd(game, player.id); }
  game.phase = 'END';
  resolveSteelScorpionDelayedDestructions(game, player);
  resolveKarateManEndPhaseDestructions(game, game.turn);
  // The Wicked Worm Beast retorna obrigatoriamente à mão durante a Fase Final do controlador.
  for (let slot = 0; slot < player.field.monsters.length; slot++) {
    const monster = player.field.monsters[slot];
    if (monster && !monster.faceDown && getEffectDefinition(monster)?.key === 'the_wicked_worm_beast') {
      sendMonsterToOwnerHand(game, player, slot);
    }
  }
  game.lonGarudaPhaseQueue = lonSpiritPhaseQueue(game,'END');
  if (openNextLonSpiritPhaseChoice(game,'END')) return succeeds({choicePending:true,effectKey:'garuda_the_wind_spirit'});
  return openFinalPhaseResponseWindow(game,player);
}

function openFinalPhaseResponseWindow(game, player) {
  const opponent = game.players[opponentIdFor(game, player.id)];
  const context = finalPhaseContext(player);
  game.finalPhaseWindow = {
    playerId: Number(player.id), turnPlayerId: Number(player.id), turn: Number(game.turn),
    lastPassedPlayerId: null, lastActivatorId: null
  };
  if (hasAvailableResponse(game, player, context, 0)) {
    game.log.push({ message: `${player.username} entrou na Fase Final. Há uma ativação disponível; escolha um efeito ou passe a prioridade.` });
    return succeeds({ finalPhaseWindow: true });
  }

  // Sem ações para o jogador do turno, ele passa automaticamente e o adversário recebe prioridade.
  game.finalPhaseWindow.lastPassedPlayerId = Number(player.id);
  if (opponent && hasAvailableResponse(game, opponent, context, 0)) {
    game.finalPhaseWindow.playerId = Number(opponent.id);
    game.log.push({ message: `${player.username} não tem ativações legais na Fase Final. A janela foi aberta para ${opponent.username}.` });
    return succeeds({ finalPhaseWindow: true });
  }

  game.finalPhaseWindow = null;
  game.log.push({ message: `${player.username} e ${opponent?.username || 'o oponente'} não têm ativações legais na Fase Final; o turno será encerrado automaticamente.` });
  return finishTurn(game, player);
}

function passFinalPhaseWindow(game, player) {
  const window = game.finalPhaseWindow;
  if (!window || game.phase !== 'END' || Number(window.playerId) !== Number(player.id)) {
    return fail('Não há janela de ativação da Fase Final para você.');
  }
  const turnPlayer = game.players[Number(window.turnPlayerId ?? game.activePlayerId)];
  const otherId = opponentIdFor(game, player.id);
  const other = game.players[otherId];
  const context = finalPhaseContext(turnPlayer);
  game.log.push({ message: `${player.username} passou a prioridade na Fase Final.` });

  // Dois passes consecutivos encerram a Fase Final. A ativação de um efeito zera esse marcador.
  if (Number(window.lastPassedPlayerId) === Number(otherId)) {
    game.finalPhaseWindow = null;
    game.log.push({ message: `Os dois duelistas passaram sem novas ativações. A Fase Final foi concluída.` });
    return finishTurn(game, turnPlayer);
  }

  window.lastPassedPlayerId = Number(player.id);
  window.lastActivatorId = null;
  if (other && hasAvailableResponse(game, other, context, 0)) {
    window.playerId = Number(other.id);
    game.log.push({ message: `${other.username} recebeu prioridade para ativar uma interação na Fase Final.` });
    return succeeds({ finalPhaseWindow: true });
  }

  // O outro duelista não tem interação legal disponível e, portanto, passa automaticamente.
  game.finalPhaseWindow = null;
  game.log.push({ message: `Não há outras ativações legais na Fase Final. O turno de ${turnPlayer.username} foi encerrado.` });
  return finishTurn(game, turnPlayer);
}

function continueFinalPhaseIfReady(game) {
  if (!game?.finalPhaseWindow || game.chain || game.pendingChoice || game.status !== 'active') return;
  const window = game.finalPhaseWindow;
  const turnPlayer = game.players[Number(window.turnPlayerId ?? game.activePlayerId)];
  if (!turnPlayer || Number(game.activePlayerId) !== Number(turnPlayer.id) || Number(game.turn) !== Number(window.turn)) {
    game.finalPhaseWindow = null;
    return;
  }
  const context = finalPhaseContext(turnPlayer);

  // Depois de uma ativação/resolução, a prioridade passa primeiro ao outro duelista.
  if (window.lastActivatorId != null) {
    const activatorId = Number(window.lastActivatorId);
    const activator = game.players[activatorId];
    const next = game.players[opponentIdFor(game, activatorId)];
    window.lastActivatorId = null;
    window.lastPassedPlayerId = null;
    if (next && hasAvailableResponse(game, next, context, 0)) {
      window.playerId = Number(next.id);
      game.log.push({ message: `${next.username} recebeu prioridade após a resolução do efeito na Fase Final.` });
      return;
    }
    if (activator && hasAvailableResponse(game, activator, context, 0)) {
      window.playerId = Number(activator.id);
      return;
    }
    game.finalPhaseWindow = null;
    game.log.push({ message: `Não restam ativações legais para nenhum duelista na Fase Final. O turno foi encerrado.` });
    finishTurn(game, turnPlayer);
    return;
  }

  const responder = game.players[Number(window.playerId)];
  if (responder && hasAvailableResponse(game, responder, context, 0)) return;
  if (!responder) { game.finalPhaseWindow = null; return; }
  // Se a última opção do jogador se tornou inválida, tratamos isso como um passe automático.
  passFinalPhaseWindow(game, responder);
}

function isMainPhase(game) { return ['MAIN1', 'MAIN2'].includes(game.phase); }
// Quick-Play Spells may be activated directly from the hand during the
// controller's own Battle Phase, but never during the opponent's turn.
// The shared Spell/Trap Zone capacity is validated by activateEffect itself.
function canActivateQuickSpellFromHandInBattle(game, player, card) {
  const def = getEffectDefinition(card);
  return Boolean(game && player && card && game.phase === 'BATTLE'
    && Number(game.activePlayerId) === Number(player.id)
    && def?.kind === 'spell' && def.quick && !isFieldSpellCard(card));
}
function validPosition(position) { return position === 'attack' || position === 'defense'; }
function freeMonsterZone(player, reusableSlots = [], game = null) {
  return game ? firstPsvFreeZone(game, player, reusableSlots)
    : player.field.monsters.findIndex((card, slot) => card === null || reusableSlots.includes(slot));
}
function validateMaterialSelection(player, selections, excludedHandIndices = [], minimum = 2) {
  if (!Array.isArray(selections) || selections.length < minimum || selections.length > 5) {
    return { ok: false, reason: `Selecione de ${minimum} a 5 monstro(s) como material(is).` };
  }
  const usedKeys = new Set();
  const materials = [];
  for (const selection of selections) {
    if (!selection || !['hand', 'field'].includes(selection.source)) return { ok: false, reason: 'Origem de material inválida.' };
    const index = Number(selection.index ?? selection.slot);
    if (!Number.isInteger(index) || index < 0) return { ok: false, reason: 'Índice de material inválido.' };
    const key = `${selection.source}:${index}`;
    if (usedKeys.has(key)) return { ok: false, reason: 'Um material não pode ser selecionado duas vezes.' };
    usedKeys.add(key);
    let card;
    if (selection.source === 'hand') {
      if (index >= player.hand.length || excludedHandIndices.includes(index)) return { ok: false, reason: 'Um material da mão é inválido ou está reservado para outra função.' };
      card = player.hand[index];
    } else {
      if (index > 4) return { ok: false, reason: 'Zona de material inválida.' };
      card = player.field.monsters[index];
    }
    if (!card || !isMonsterCard(card)) return { ok: false, reason: 'Todos os materiais precisam ser monstros válidos.' };
    materials.push({ selection: { source: selection.source, index }, card });
  }
  return { ok: true, materials };
}
function removeHandIndices(player, indexes) {
  const removed = new Map();
  [...new Set(indexes)].sort((a, b) => b - a).forEach(index => removed.set(index, player.hand.splice(index, 1)[0]));
  return removed;
}
function sendMaterialsToGraveyard(game, player, materials) {
  for (const item of materials) {
    const owner=game.players[Number(item.card.ownerId??player.id)]||player;
    if (item.selection.source === 'field') sendFieldMonsterToDestination(game, player.id, item.selection.index, 'graveyard', { destroyed: false });
    else moveCardToGraveyard(game, owner, item.card, { ownerId: Number(item.card.ownerId || player.id) });
    // Só uma Fusão que realmente enviou este exemplar ao Cemitério o credencia para Supply.
    const gyCard=owner.graveyard.find(card=>card.instanceId && card.instanceId===item.card.instanceId);
    if (gyCard) gyCard.lonFusionSentAsMaterial=true;
  }
}
function makeSummonedMonster(card, player, position, method) {
  // Controla a restrição de Scapegoat mesmo se o monstro deixar o campo neste turno.
  if (!(method === 'normal' && position === 'defense')) player.joeySummonedThisTurn = true;
  return { ...card, sliferAttackLoss:0, sliferSummonProcessed:false, position, hasAttacked: false, positionChangedThisTurn: false, summonedThisTurn: true,
    specialSummonedThisTurn: method !== 'normal', faceDown: position === 'defense', ownerId: player.id, summonMethod: method,
    properlySummoned: true };
}

const { getEffectDefinition, normalize: normalizeEffectText, normalizeRace, normalizeAttribute } = require('./effects.registry');
const { FIELD_SPELL_EFFECTS, EQUIP_SPELL_EFFECTS } = require('./legend-blue-eyes-pack');
let instanceSequence = 0;

function activeChainEnergyCount(game) {
  let count = 0;
  for (const id of game?.playerOrder || []) {
    const player = game.players?.[Number(id)];
    if (!player?.field) continue;
    for (const card of [...(player.field.spells || []), player.field.fieldSpell]) {
      if (card && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'chain_energy') count++;
    }
  }
  return count;
}

function activeContinuousEffectCount(game, effectKey) {
  let count = 0;
  for (const id of game?.playerOrder || []) {
    const player = game.players?.[Number(id)];
    if (!player?.field) continue;
    for (const card of [...(player.field.spells || []), player.field.fieldSpell]) {
      if (card && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === effectKey) count++;
    }
  }
  return count;
}

function activeBanisherCards(game) {
  if (!game || game.banisherReplacementSuppressed || isSkillDrainActive(game)) return [];
  const active = [];
  for (const id of game.playerOrder || []) {
    const player = game.players?.[Number(id)];
    for (let slot = 0; slot < (player?.field?.monsters?.length || 0); slot++) {
      const card = player.field.monsters[slot];
      if (card && !card.faceDown && getEffectDefinition(card)?.key === 'banisher_of_the_light') {
        active.push({ playerId: Number(player.id), slot, instanceId: card.instanceId || null, card });
      }
    }
  }
  return active;
}

function isBanisherOfTheLightActive(game) {
  return activeBanisherCards(game).length > 0;
}

// The Regulation of Tribe: cada cópia mantém seu próprio Tributo de Standby.
// Escolhas são resolvidas no servidor, antes das demais manutenções.
function openNextPsvRegulationUpkeep(game, player) {
  const queue=Array.isArray(game.pendingPsvRegulationUpkeepQueue)?game.pendingPsvRegulationUpkeepQueue:[];
  while(queue.length){
    const instanceId=queue.shift();
    const slot=player.field.spells.findIndex(card=>card && card.instanceId===instanceId && !card.faceDown && card.activated
      && !isPsvJinzoActive(game) && !isPsvContinuousEffectSuppressed(game,card)
      && getEffectDefinition(card)?.key==='the_regulation_of_tribe');
    if(slot<0) continue;
    const card=player.field.spells[slot];
    const choices=player.field.monsters.flatMap((monster,index)=>monster? [{
      choiceId:makeChoiceId(game,'psv-tribe-tribute',index),option:'tribute',ownerId:Number(player.id),
      ref:{ownerId:Number(player.id),zone:'monster',slot:index,instanceId:monster.instanceId},card:monster
    }]:[]);
    if(!choices.length){sendFieldSpellToGraveyard(game,player.id,slot);
      game.log.push({message:'The Regulation of Tribe foi destruída porque seu controlador não possuía monstros para tributar.'});continue;}
    choices.push({choiceId:makeChoiceId(game,'psv-tribe-destroy',5),option:'destroy',ownerId:Number(player.id),
      card:{id:0,name:'Destruir The Regulation of Tribe',type:'Escolha de manutenção'}});
    game.pendingChoice={id:makeChoiceId(game,'psv-tribe-upkeep',choices.length),type:'psv_regulation_upkeep',
      playerId:Number(player.id),sourceInstanceId:instanceId,sourceCard:{...card},
      prompt:'The Regulation of Tribe: ofereça um monstro seu como Tributo para manter a Armadilha ou destrua a Armadilha.',candidates:choices};
    game.phase='STANDBY';return true;
  }
  game.pendingPsvRegulationUpkeepQueue=null;
  return queueMessengerOfPeaceUpkeep(game,player);
}
function queuePsvRegulationUpkeep(game,player){
  const cards=player.field.spells.filter(card=>card && card.instanceId && !card.faceDown && card.activated
    && !isPsvJinzoActive(game) && !isPsvContinuousEffectSuppressed(game,card)
    && getEffectDefinition(card)?.key==='the_regulation_of_tribe');
  if(!cards.length)return queueMessengerOfPeaceUpkeep(game,player);
  game.pendingPsvRegulationUpkeepQueue=cards.map(card=>card.instanceId);
  return openNextPsvRegulationUpkeep(game,player);
}
function openNextMessengerOfPeaceUpkeepChoice(game, player) {
  const queue = Array.isArray(game?.pendingMessengerUpkeepQueue) ? game.pendingMessengerUpkeepQueue : [];
  while (queue.length) {
    const entry = queue.shift();
    const slot = player.field.spells.findIndex(card => card && !card.faceDown && card.activated
      && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'messenger_of_peace'
      && (entry.instanceId ? card.instanceId === entry.instanceId : Number(card.id) === Number(entry.cardId)));
    if (slot < 0) continue;
    const messenger = player.field.spells[slot];
    if (Number(player.lifePoints) <= 100) {
      sendFieldSpellToGraveyard(game, player.id, slot);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(messenger.id), cardName: messenger.name,
        message: `${messenger.name}: ${player.username} não tinha mais de 100 LP para pagar a manutenção; a carta foi destruída.` });
      continue;
    }
    const candidates = [
      { choiceId: makeChoiceId(game, 'messenger-of-peace-pay', 0), option: 'pay', ownerId: Number(player.id), card: { id: 0, name: 'Pagar 100 LP', type: 'Opção de manutenção' } },
      { choiceId: makeChoiceId(game, 'messenger-of-peace-destroy', 1), option: 'destroy', ownerId: Number(player.id), card: { id: 0, name: 'Destruir Messenger of Peace', type: 'Opção de manutenção' } }
    ];
    game.pendingChoice = {
      id: makeChoiceId(game, 'messenger-of-peace-upkeep', candidates.length), type: 'messenger_of_peace_upkeep',
      playerId: Number(player.id), sourceCard: { ...messenger }, messengerInstanceId: messenger.instanceId || null,
      messengerCardId: Number(messenger.id), prompt: `Fase de Preparação: pague 100 LP para manter ${messenger.name} ou destrua esta carta.`, candidates
    };
    game.phase = 'STANDBY';
    return true;
  }
  game.pendingMessengerUpkeepQueue = null;
  // O segundo tipo de manutenção começa somente após todas as cópias de
  // Messenger of Peace, sem substituir uma escolha pendente do jogador.
  return queuePsvMirrorWallUpkeep(game, player);
}

function queueMessengerOfPeaceUpkeep(game, player) {
  const cards = (player?.field?.spells || []).filter(card => card && !card.faceDown && card.activated
    && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'messenger_of_peace');
  if (!cards.length) {
    game.pendingMessengerUpkeepQueue = null;
    return queuePsvMirrorWallUpkeep(game, player);
  }
  game.pendingMessengerUpkeepQueue = cards.map(card => ({ instanceId: card.instanceId || null, cardId: Number(card.id) }));
  return openNextMessengerOfPeaceUpkeepChoice(game, player);
}

function openNextMirrorWallUpkeepChoice(game, player) {
  const queue = Array.isArray(game.pendingMirrorWallUpkeepQueue) ? game.pendingMirrorWallUpkeepQueue : [];
  while (queue.length) {
    const instanceId = queue.shift();
    const slot = player.field.spells.findIndex(card => card && !card.faceDown && card.activated
      && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'mirror_wall' && card.instanceId === instanceId);
    if (slot < 0) continue;
    const wall = player.field.spells[slot];
    if (Number(player.lifePoints) <= 2000) {
      sendFieldSpellToGraveyard(game, player.id, slot);
      game.log.push({ message: `${wall.name}: não há mais de 2000 LP para pagar a manutenção; a carta foi destruída.` });
      continue;
    }
    game.pendingChoice = { id: makeChoiceId(game, 'mirror-wall-upkeep', 2), type: 'psv_mirror_wall_upkeep',
      playerId: Number(player.id), sourceCard: { ...wall }, wallInstanceId: instanceId,
      prompt: 'Mirror Wall: pague 2000 LP para manter a Armadilha ou destrua esta carta.',
      candidates: [
        { choiceId: makeChoiceId(game, 'mirror-wall-pay', 0), option: 'pay', ownerId: Number(player.id), card: { id: 0, name: 'Pagar 2000 LP', type: 'Opção de manutenção' } },
        { choiceId: makeChoiceId(game, 'mirror-wall-destroy', 1), option: 'destroy', ownerId: Number(player.id), card: { id: 0, name: 'Destruir Mirror Wall', type: 'Opção de manutenção' } }
      ] };
    game.phase = 'STANDBY';
    return true;
  }
  game.pendingMirrorWallUpkeepQueue = null;
  if (openNextPsvInspectionChoice(game)) return true;
  game.phase = game.standbyWindowOpen ? 'STANDBY' : 'MAIN1';
  return false;
}
function queuePsvMirrorWallUpkeep(game, player) {
  const walls = player.field.spells.filter(card => card && !card.faceDown && card.activated
    && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'mirror_wall' && card.instanceId);
  if (!walls.length) { game.pendingMirrorWallUpkeepQueue = null;
    if (openNextPsvInspectionChoice(game)) return true;
    game.phase = game.standbyWindowOpen ? 'STANDBY' : 'MAIN1'; return false; }
  game.pendingMirrorWallUpkeepQueue = walls.map(card => card.instanceId);
  return openNextMirrorWallUpkeepChoice(game, player);
}
// Inspection: opção privada no início da Standby adversária, uma vez por carta
// ativa. Nunca revela o conteúdo da mão ao dono do turno nem em logs públicos.
// LON 0.16.58: a manutenção de Mask of Brutality permite pagar ou destruir,
// uma decisão por Equipamento, após outras escolhas já abertas na Preparação.
function openNextLonBrutalityUpkeep(game, player) {
  const queue = Array.isArray(game.pendingLonBrutalityUpkeepQueue) ? game.pendingLonBrutalityUpkeepQueue : [];
  while (queue.length) {
    const instanceId = queue.shift();
    const slot = player.field.spells.findIndex(card => card && card.instanceId === instanceId
      && card.activated && !card.faceDown && card.equippedToInstanceId
      && Number(card.id) === 82432018 && getEffectDefinition(card)?.key === 'mask_of_brutality');
    if (slot < 0) continue;
    const equip = player.field.spells[slot];
    if (!findMonsterByInstanceId(game, equip.equippedToInstanceId) || psvEquipEffectsSuppressed(game)) continue;
    if (Number(player.lifePoints) <= 1000) {
      sendFieldSpellToGraveyard(game, player.id, slot);
      game.log.push({eventType:'EFFECT_TRIGGERED', playerId:Number(player.id), cardName:equip.name,
        message:'Mask of Brutality: sem PV suficientes para pagar 1000; Equipamento destruído.'});
      continue;
    }
    game.pendingChoice = { id:makeChoiceId(game,'lon-brutality-upkeep',2),type:'lon_brutality_upkeep',
      playerId:Number(player.id),sourceCard:{...equip},equipInstanceId:instanceId,
      prompt:'Mask of Brutality: pagar 1000 PV para manter a Magia ou destruí-la?',
      candidates:[
        {choiceId:makeChoiceId(game,'lon-brutality-pay',0), option:'pay',ownerId:Number(player.id),card:{id:0,name:'Pagar 1000 PV',type:'Manutenção'}},
        {choiceId:makeChoiceId(game,'lon-brutality-destroy',1),option:'destroy',ownerId:Number(player.id),card:{id:0,name:'Destruir Mask of Brutality',type:'Manutenção'}}
      ]};
    game.phase='STANDBY';
    return true;
  }
  game.pendingLonBrutalityUpkeepQueue=null;
  return queueLonAmazonUpkeep(game,player);
}
function queueLonBrutalityUpkeep(game, player) {
  if (!player) return false;
  const cards=player.field.spells.filter(card => card && card.instanceId && !card.faceDown
    && card.activated && card.equippedToInstanceId && Number(card.id) === 82432018
    && getEffectDefinition(card)?.key === 'mask_of_brutality');
  if (!cards.length) { game.pendingLonBrutalityUpkeepQueue=null;return queueLonAmazonUpkeep(game,player); }
  game.pendingLonBrutalityUpkeepQueue=cards.map(card => card.instanceId);
  return openNextLonBrutalityUpkeep(game, player);
}
// LON 0.16.66: manutenção obrigatória, cópia por cópia, somente na própria
// Preparação. Tributos de outros efeitos não quitam este custo.
function openNextLonAmazonUpkeep(game,player) {
  const queue=Array.isArray(game.pendingLonAmazonUpkeepQueue)?game.pendingLonAmazonUpkeepQueue:[];
  while(queue.length) {
    const instanceId=queue.shift();
    const slot=player.field.monsters.findIndex(card=>card && card.instanceId===instanceId
      && !card.faceDown && Number(card.id)===65475294
      && getEffectDefinition(card)?.key==='the_unfriendly_amazon');
    if(slot<0 || isSkillDrainActive(game))continue;
    const source=player.field.monsters[slot];
    const choices=player.field.monsters.flatMap((card,index)=>card && index!==slot ? [{
      choiceId:makeChoiceId(game,'lon-amazon-tribute',index),ownerId:Number(player.id),
      ref:{ownerId:Number(player.id),zone:'monster',slot:index,instanceId:card.instanceId},card
    }]:[]);
    if(!choices.length) {
      sendFieldMonsterToDestination(game,player.id,slot,'graveyard',{destroyed:true});
      game.log.push({eventType:'EFFECT_RESOLVED',cardId:65475294,cardName:source.name,
        message:`${source.name} foi destruída: não existe outro monstro para oferecer como Tributo.`});
      continue;
    }
    game.pendingChoice={id:makeChoiceId(game,'lon-amazon-upkeep',choices.length),type:'lon_unfriendly_amazon_upkeep',
      playerId:Number(player.id),sourceCard:{...source},sourceInstanceId:instanceId,
      prompt:'The Unfriendly Amazon: escolha outro monstro seu para oferecer como Tributo. Se não puder tributar, a Amazona será destruída.',
      candidates:choices};
    game.phase='STANDBY';return true;
  }
  game.pendingLonAmazonUpkeepQueue=null;
  // Ao terminar manutenção obrigatória, mantenha efeitos opcionais de Aqua
  // Spirit que devem abrir durante esta mesma Preparação adversária.
  if (!game.pendingChoice && openNextLonSpiritPhaseChoice(game,'STANDBY')) return true;
  game.phase=game.standbyWindowOpen?'STANDBY':'MAIN1';return false;
}
function queueLonAmazonUpkeep(game,player){
  const cards=player.field.monsters.filter(card=>card && !card.faceDown && Number(card.id)===65475294
    && getEffectDefinition(card)?.key==='the_unfriendly_amazon');
  game.pendingLonAmazonUpkeepQueue=cards.map(card=>card.instanceId);
  return openNextLonAmazonUpkeep(game,player);
}
function openNextPsvInspectionChoice(game) {
  const queue = Array.isArray(game.pendingPsvInspectionQueue) ? game.pendingPsvInspectionQueue : [];
  while (queue.length) {
    const entry = queue.shift();
    const controller = game.players[Number(entry.controllerId)];
    const opponent = game.players[Number(game.activePlayerId)];
    const spell = controller?.field.spells.find(card => card && card.instanceId === entry.instanceId
      && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'inspection');
    if (!spell || !opponent || controller.id === opponent.id || controller.lifePoints <= 500 || !opponent.hand.length) continue;
    game.pendingChoice = { id: makeChoiceId(game, 'psv-inspection', 1), type: 'psv_inspection',
      playerId: Number(controller.id), controllerId: Number(controller.id), sourceInstanceId: spell.instanceId,
      sourceCard: { ...spell }, canDecline: true, declineLabel: 'Não inspecionar',
      prompt: 'Inspection: pagar 500 LP para olhar 1 carta aleatória da mão adversária?',
      candidates: [{ choiceId: makeChoiceId(game, 'psv-inspection-pay', 0), option: 'inspect',
        ownerId: Number(controller.id), card: { id: 0, name: 'Pagar 500 LP e inspecionar', type: 'Escolha de efeito' } }]
    };
    game.phase = 'STANDBY';
    return true;
  }
  game.pendingPsvInspectionQueue = null;
  return queueLonBrutalityUpkeep(game, game.players[Number(game.activePlayerId)]);
}
function chainEnergyCost(game, actionCount = 1) {
  const copies = activeChainEnergyCount(game);
  return { copies, actionCount: Math.max(0, Number(actionCount) || 0), cost: copies * 500 * Math.max(0, Number(actionCount) || 0) };
}

function payChainEnergy(game, player, actionCount = 1, actionLabel = 'realizar esta ação') {
  const payment = chainEnergyCost(game, actionCount);
  if (!payment.cost) return { ok: true, ...payment };
  if (!player || Number(player.lifePoints) <= payment.cost) {
    game.log.push({ message: `${player?.username || 'O duelista'} não pôde ${actionLabel}: Chain Energy exige ${payment.cost} LP (${payment.copies} cópia(s) ativa(s) × 500 LP × ${payment.actionCount} ação(ões)).` });
    return { ok: false, ...payment };
  }
  player.lifePoints -= payment.cost;
  game.log.push({ eventType: 'CHAIN_ENERGY_PAID', playerId: Number(player.id), cardName: 'Chain Energy',
    message: `${player.username} pagou ${payment.cost} LP por Chain Energy para ${actionLabel}. (${payment.copies} × 500 LP × ${payment.actionCount})` });
  return { ok: true, ...payment };
}

function withInstances(cards, ownerId, zoneName) {
  return (cards || []).map(card => ({ ...card, instanceId: card.instanceId || `${ownerId}-${zoneName}-${++instanceSequence}` }));
}
function opponentIdFor(game, playerId) { return game.playerOrder.find(id => Number(id) !== Number(playerId)); }
// LON 01668: Kycoo impede somente o adversario de banir CARTAS DO CEMITERIO.
// Banimentos de campo, mao e Deck nao sofrem essa restricao.
function lonKycooPreventsGraveBanish(game, actorId) {
  if (!game || isSkillDrainActive(game)) return false;
  return game.playerOrder.some(id => Number(id) !== Number(actorId)
    && game.players[id].field.monsters.some(card => card && !card.faceDown
      && Number(card.id) === 88240808 && getEffectDefinition(card)?.key === 'kycoo_the_ghost_destroyer'));
}
// LON 01669: alvo de Skull Lair é monstro face-up de Nível positivo e
// exatamente tantos monstros do Cemitério devem ser banidos como custo.
function lonSkullTargets(game, player) {
  const fieldCost=lonSpiritEliminationActive(game,player);
  const available=lonSpiritBanishCostCandidates(game,player).length;
  if (!available || (!fieldCost && lonKycooPreventsGraveBanish(game,player.id)) || isPsvJinzoActive(game)) return [];
  return game.playerOrder.flatMap(id=>game.players[id].field.monsters.flatMap((card,slot)=>{
    const level=Number(card?.level ?? card?.level_value);
    return card && isMonster(card) && !card.faceDown && Number.isInteger(level) && level>0
      && level<=available && !isObeliskProtectedFromTarget(game,card)
      && !isDragonProtectedByLordOfD(game,card,player.id)
      && !isPsvUmiImmuneToEffect(game,card,{key:'skull_lair',kind:'trap'})
      ? [{card,ownerId:Number(id),slot,ref:{ownerId:Number(id),zone:'monster',slot,...(card.instanceId?{instanceId:card.instanceId}:{})}}] : [];
  }));
}
function isMonster(card) { return card?.psvMagicalHat === true || /monster/i.test(String(card?.type || '')); }
function isToonMonster(card) { return Boolean(getEffectDefinition(card)?.toonMonster || /toon/i.test(`${card?.type || ''} ${card?.archetype || ''}`)); }
function hasActiveToonWorld(player) { return Boolean(player?.field?.spells?.some(card => card && !card.faceDown && card.activated && getEffectDefinition(card)?.key === 'toon_world')); }
function cardType(card) { return normalizeEffectText(card?.type); }
function isHarpieLadyCard(card) {
  return ['harpie lady', 'dama harpia'].includes(normalizeEffectText(card?.name));
}
function isHarpieLadySistersCard(card) {
  return Number(card?.id ?? card?.card_id) === 12206212
    || ['harpie lady sisters', 'irmas de lady harpia'].includes(normalizeEffectText(card?.name));
}
function hasFaceUpHarpieLady(player) {
  return Boolean(player?.field?.monsters?.some(card => card && !card.faceDown && isHarpieLadyCard(card)));
}
function effectByKey(key) {
  // Look up by a representative card is intentionally avoided; keys are resolved through the registry export.
  const { getEffectDefinitionByKey } = require('./effects.registry');
  return getEffectDefinitionByKey(key);
}
function isEligibleTrapHoleSummon(context) {
  return Boolean(context
    && context.kind === 'summon'
    && context.summonMethod === 'normal'
    && context.position === 'attack'
    && context.faceDown !== true
    && context.card?.faceDown !== true
    && Number(context.card?.atk || 0) >= 1000);
}
function isNegatableHornSummon(context, playerId) {
  if (!context || context.kind !== 'summon' || Number(context.playerId) === Number(playerId)) return false;
  // Horn of Heaven não pode negar um monstro colocado com a face para baixo.
  // O fallback de position cobre contextos legados anteriores ao campo faceDown.
  const facedown = context.faceDown === true || context.card?.faceDown === true
    || (context.position === 'defense' && context.faceDown !== false && context.card?.faceDown !== false);
  return !facedown;
}
function lonRiryokuFieldTargetedSpell(game, chain = game.chain) {
  const previous = chain?.links?.at(-1);
  if (!previous || previous.negated || previous.effectKey === 'spiritualism' || !isSpellCardOnly(previous.card)
    || !previous.target || Array.isArray(previous.target?.targets) || previous.target?.targets != null) return null;
  const sourceDef = effectByKey(previous.effectKey);
  // Só monstros no campo. Monstros no Cemitério ou Magias alvo não satisfazem o gatilho.
  if (!sourceDef || sourceDef.kind !== 'spell' ||
    !['monster','anyMonster','ownMonster','opponentMonster','opponentAttackMonster','opponentDefenseMonster'].includes(sourceDef.target)) return null;
  const hit = resolveCardRef(game, previous.target);
  if (!hit || hit.zone !== 'monster' || !isMonster(hit.card)) return null;
  return previous;
}
function lonOtherAttackerCandidates(game, playerId, context = game.chain?.context) {
  if (!context || context.kind !== 'attack' || Number(context.playerId) === Number(playerId)) return [];
  const attacker = resolveCardRef(game, {ownerId: context.playerId, zone:'monster',
    slot:context.attackerSlot, instanceId:context.attackerInstanceId});
  if (!attacker || attacker.card.faceDown) return [];
  const opponent = game.players[Number(context.playerId)];
  if (!opponent) return [];
  return opponent.field.monsters.map((card,slot)=>({card,slot}))
    .filter(({card})=>card && isMonster(card) && !card.faceDown && card.instanceId !== attacker.card.instanceId
      && !isObeliskProtectedFromTarget(game,card))
    .map(({card,slot})=>({ownerId:Number(opponent.id),card,
      ref:{ownerId:Number(opponent.id),zone:'monster',slot,...(card.instanceId?{instanceId:card.instanceId}:{})}}));
}
function lonRevivalJamCandidates(game, playerId, context = game.chain?.context) {
  if (!context || context.kind !== 'attack' || Number(context.playerId) === Number(playerId)
    || context.targetSlot == null || context.attackCancelled) return [];
  const player=game.players[Number(playerId)];
  const attacked=player && resolveCardRef(game,{ownerId:Number(playerId),zone:'monster',slot:context.targetSlot,instanceId:context.targetInstanceId});
  if (!attacked || attacked.zone!=='monster' || Number(attacked.player.id)!==Number(playerId)) return [];
  return player.field.monsters.flatMap((card,slot) => card && !card.faceDown && slot!==Number(context.targetSlot)
    && Number(card.id)===31709826 && getEffectDefinition(card)?.key==='revival_jam'
    && !isObeliskProtectedFromTarget(game,card)
    ? [{card,ownerId:Number(playerId),slot,ref:{ownerId:Number(playerId),zone:'monster',slot,...(card.instanceId?{instanceId:card.instanceId}:{})}}] : []);
}
function lonDreamspriteRedirectChoices(game, context) {
  if (!context || context.kind!=='attack' || context.targetSlot==null || context.lonDreamspriteRedirected || isSkillDrainActive(game)) return [];
  const ownerId=Number(opponentIdFor(game,context.playerId));
  const defender=game.players[ownerId]?.field.monsters[Number(context.targetSlot)];
  if (!defender || Number(defender.id)!==8687195 || getEffectDefinition(defender)?.key!=='dreamsprite'
    || (context.targetInstanceId && defender.instanceId!==context.targetInstanceId)) return [];
  return game.players[ownerId].field.monsters.flatMap((card,slot) => card && slot!==Number(context.targetSlot)
    ? [{card,ownerId,slot,ref:{ownerId,zone:'monster',slot,...(card.instanceId?{instanceId:card.instanceId}:{})}}] : []);
}
function lonOpenDreamspriteChoice(game, context) {
  const available=lonDreamspriteRedirectChoices(game,context);
  if (!available.length) return false;
  const ownerId=Number(opponentIdFor(game,context.playerId));
  const defender=game.players[ownerId].field.monsters[Number(context.targetSlot)];
  game.pendingChoice={id:makeChoiceId(game,'lon-dreamsprite',available.length),type:'lon_dreamsprite_redirect',
    playerId:ownerId,sourceCard:{...defender},sourceInstanceId:defender.instanceId,
    prompt:'Dreamsprite: escolha outro monstro seu para receber obrigatoriamente este ataque.',
    attackContext:context,candidates:available.map((entry,i)=>({choiceId:makeChoiceId(game,'lon-dreamsprite-choice',i),
      ref:entry.ref,card:{...entry.card},ownerId,hidden:false}))};
  return true;
}
function lonContinueAttackAfterRedirect(game, context) {
  const opponentId=opponentIdFor(game,context.playerId);
  const opened=openResponseWindow(game,context,opponentId);
  if (!opened) {
    resolveCombat(game,context.playerId,context.attackerSlot,context.targetSlot,context.attackerInstanceId,context.targetInstanceId,context);
    resolvePendingTriggers(game);
  }
  return opened;
}
function effectContextCanRespond(game, def, context, playerId, responseCard = null) {
  if (!context) return false;
  if (context.kind === 'psvDiscard' && Number(context.chainLinks || 0) === 0) {
    return def.key === 'forced_requisition' && Number(context.playerId) === Number(playerId);
  }
  if (context.kind === 'psvMonsterReturned' && Number(context.chainLinks || 0) === 0)
    return def.key === 'major_riot' && Number(context.playerId) === Number(playerId);
  if (def.key === 'major_riot') return false;
  if (def.key === 'riryoku_field') return Number(context.chainLinks || 0) > 0 && Boolean(lonRiryokuFieldTargetedSpell(game));
  if (def.key === 'dark_spirit_of_the_silent') return lonOtherAttackerCandidates(game,playerId,context).length > 0;
  if (def.key === 'jam_defender') return lonRevivalJamCandidates(game,playerId,context).length > 0
    && responseCard?.lonJamDefenderAttackKey !== `${game.turn}:${context.attackerInstanceId}:${context.attackCount}`;
  if (def.key === 'magical_hats') return game.phase === 'BATTLE'
    && Number(game.activePlayerId) !== Number(playerId)
    && firstPsvFreeZone(game,game.players[playerId]) >= 0
    && game.players[playerId].field.monsters.some(card=>card && !/token/i.test(String(card.type||'')))
    && game.players[playerId].field.monsters.filter((card,slot)=>!card && !isPsvMonsterZoneBlocked(game,playerId,slot)).length >= 2
    && game.players[playerId].deck.filter(isSpellOrTrap).length >= 2 && !isPsvLightInterventionActive(game);
  if (def.key === 'destruction_punch') {
    if (context?.kind !== 'attack' || Number(context.playerId) === Number(playerId)) return false;
    const defender = resolveCardRef(game, { ownerId:playerId, zone:'monster', slot:context.targetSlot, instanceId:context.targetInstanceId });
    const attacker = resolveCardRef(game, { ownerId:context.playerId, zone:'monster', slot:context.attackerSlot, instanceId:context.attackerInstanceId });
    return Boolean(defender && attacker && Number(defender.player.id) === Number(playerId)
      && defender.card.position === 'defense'
      && effectiveMonsterStats(game, defender.card).def > effectiveMonsterStats(game, attacker.card).atk);
  }
  if (def.key === 'shift') return psvShiftCandidates(game,playerId,game.chain || {context,links:[]}).length > 0;
  if (def.key === 'forced_requisition') return false;
  if (context.kind === 'psvDraw' && Number(context.chainLinks || 0) === 0) {
    return def.key === 'appropriate' && Number(context.playerId) === Number(playerId)
      && Number(context.drawPlayerId) !== Number(playerId) && game.phase !== 'DRAW';
  }
  if (context.kind === 'psvMonsterGrave' && Number(context.chainLinks || 0) === 0) {
    return def.key === 'michizure' && Number(context.playerId) === Number(playerId)
      && game.playerOrder.some(id => game.players[id].field.monsters.some(Boolean));
  }
  if (['appropriate','michizure'].includes(def.key)) return false;
  if (context.kind === 'backrowDestroyed' && Number(context.chainLinks || 0) === 0) {
    return Number(context.playerId) === Number(playerId)
      && (def.key === 'gust' && context.destroyedKind === 'spell'
        || def.key === 'driving_snow' && context.destroyedKind === 'trap');
  }
  if (['gust', 'driving_snow'].includes(def.key)) return false;
  // Uma janela criada pelo dano só autoriza as duas Armadilhas que pedem
  // explicitamente um evento de dano; pagar LP como custo nunca abre a janela.
  if (context.kind === 'damage' && Number(context.chainLinks || 0) === 0) {
    return ['numinous_healer', 'attack_and_receive'].includes(def.key)
      && Number(context.playerId) === Number(playerId) && Number(context.amount) > 0;
  }
  if (['numinous_healer', 'attack_and_receive'].includes(def.key)) {
    return context.kind === 'damage' && Number(context.playerId) === Number(playerId)
      && Number(context.amount) > 0;
  }
  if (def.key === 'call_of_the_grave') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0
      && top?.effectKey === 'monster_reborn' && Number(top.playerId) !== Number(playerId);
  }
  if (def.key === 'anti_raigeki') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || game.chain?.links?.length || 0) > 0
      && top?.effectKey === 'raigeki' && Number(top.playerId) !== Number(playerId);
  }
  if (def.key === 'white_hole') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || game.chain?.links?.length || 0) > 0
      && top?.effectKey === 'dark_hole' && Number(top.playerId) !== Number(playerId);
  }
  if (['mystic_probe', 'metal_detector'].includes(def.key)) {
    const top = game.chain?.links?.at(-1);
    if (context.kind !== 'effect' || Number(context.chainLinks || 0) <= 0 || !top?.card) return false;
    const sourceCard = top.card;
    const continuous = /continuous|cont[ií]nu[oa]/i.test(`${sourceCard.race || ''} ${sourceCard.type || ''}`);
    return continuous && (def.key === 'mystic_probe' ? isSpellCardOnly(sourceCard) : isTrapCardOnly(sourceCard));
  }
  if (def.key === 'armored_glass') {
    const top = game.chain?.links?.at(-1);
    // O gatilho é uma ativação de Equipamento que de fato equipará um monstro.
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0
      && Boolean(top?.card && isSpellCardOnly(top.card) && isEquipEffectCard(top.card));
  }
  if (def.key === 'world_suppression') {
    if (context.kind === 'fieldSpell') {
      const active = game.players[Number(context.playerId)]?.field?.fieldSpell;
      return Boolean(active && !active.faceDown && isFieldSpellCard(active)
        && (!context.instanceId || active.instanceId === context.instanceId));
    }
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0
      && Boolean(top?.card && isFieldSpellCard(top.card));
  }
  if (def.key === 'magic_drain') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0 && isSpellCardOnly(top?.card)
      && Number(top?.playerId) !== Number(playerId);
  }
  if (def.key === 'gryphon_wing') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0
      && top?.effectKey === 'harpies_feather_duster' && Number(top.playerId) !== Number(playerId);
  }
  if (def.key === 'magic_jammer') {
    const top = game.chain?.links?.at(-1);
    // A corrente pode ter começado por uma Invocação/ataque. O último elo importa.
    return Number(context.chainLinks || 0) > 0 && isSpellCardOnly(top?.card);
  }
  if (def.key === 'seven_tools_of_the_bandit') {
    const top = game.chain?.links?.at(-1);
    // Seven Tools pode responder a Armadilhas encadeadas a eventos (ex.: Trap Hole após Invocação).
    return Number(context.chainLinks || 0) > 0 && isTrapCardOnly(top?.card);
  }
  if (def.key === 'fake_trap') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0
      && fakeTrapPotentialTargets(game, playerId, top, responseCard).length > 0;
  }
  if (def.key === 'horn_of_heaven') return isNegatableHornSummon(context, playerId);
  if (def.key === 'chain_destruction') return context.kind === 'summon' && context.faceDown !== true
    && Number.isFinite(Number(context.card?.atk)) && Number(context.card.atk) <= 2000
    && Boolean(resolveCardRef(game, { ownerId:context.playerId, zone:'monster', slot:context.slot, instanceId:context.instanceId })?.card);
  if (def.key === 'shadow_of_eyes') return context.kind === 'summon'
    && Number(context.playerId) !== Number(playerId) && context.faceDown === true
    && context.summonMethod === 'normal' && context.position === 'defense'
    && Boolean(resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId })?.card?.faceDown);
  if (def.key === 'trap_hole') return context.kind === 'summon'
    && Number(context.playerId) !== Number(playerId)
    && isEligibleTrapHoleSummon(context);
  if (['eatgaboon', 'house_of_adhesive_tape'].includes(def.key)) {
    if (context.kind !== 'summon' || Number(context.playerId) === Number(playerId)
      || context.summonMethod !== 'normal' || context.faceDown === true) return false;
    const value = def.key === 'eatgaboon'
      ? Number(context.card?.atk ?? context.summonedAtk ?? 0)
      : Number(context.card?.def ?? context.summonedDef ?? 0);
    return value <= 500;
  }
  if (def.key === 'destruction_punch') return responseTargetExists(game,def,context,playerId);
  if (def.timing === 'setMonster') return false;
  if (def.timing === 'attack') return context.kind === 'attack' && Number(context.playerId) !== Number(playerId);
  if (def.timing === 'summon') return context.kind === 'summon' && Number(context.playerId) !== Number(playerId) && (def.key === 'torrential_tribute' || (['normal', 'flip'].includes(context.summonMethod) && Number(context.card?.atk || 0) >= 1000));
  if (def.timing === 'negate') return ['effect', 'summon'].includes(context.kind) && (context.kind !== 'effect' || (context.chainLinks || 0) > 0);
  if (def.timing === 'any') return true;
  return false;
}
// Shift (PSV-067): atacar e selecionar por Magia/Armadilha exigem
// exatamente um alvo original sob controle do usuário de Shift.
function psvShiftCandidates(game, playerId, chain = game.chain) {
  if (!chain || Number(playerId) === Number(chain.context?.playerId) && chain.context?.kind === 'attack') return [];
  const context = chain.context;
  const top = chain.links?.at(-1);
  let original = null;
  let allowed = null;
  if (top && ['spell','trap'].includes(effectByKey(top.effectKey)?.kind) && top.target && !Array.isArray(top.target?.targets)) {
    original = resolveCardRef(game, top.target);
    const def = effectByKey(top.effectKey);
    if (Number(top.playerId) === Number(playerId) || !original || original.zone !== 'monster'
      || Number(original.player.id) !== Number(playerId)) return [];
    // Check legal targets using the *original* effect's targeting restrictions.
    const caster = game.players[Number(top.playerId)];
    allowed = effectTargetCandidates(game, caster, { ...def, sourceInstanceId:top.sourceCard?.instanceId || null });
  } else if (!top && context?.kind === 'attack' && context.targetSlot != null) {
    original = resolveCardRef(game, {ownerId:opponentIdFor(game,context.playerId),zone:'monster',slot:context.targetSlot,instanceId:context.targetInstanceId});
    if (!original || Number(original.player.id) !== Number(playerId)) return [];
    allowed = game.players[Number(playerId)].field.monsters.map((card,slot)=> card ? ({card,ref:{ownerId:Number(playerId),zone:'monster',slot,instanceId:card.instanceId}}) : null).filter(Boolean);
  } else return [];
  if (!original || !isMonster(original.card)) return [];
  return (allowed || []).filter(item => item.ref?.zone === 'monster'
    && Number(item.ref.ownerId) === Number(playerId)
    && item.card?.instanceId !== original.card.instanceId
    && (!item.card?.instanceId || item.ref.instanceId === item.card.instanceId)
    && (context?.kind !== 'attack' || !isPsvFishermanUntargetableForBattle(game,item.card)))
    .map(item => ({...item,choiceId:item.choiceId || makeChoiceId(game,'psv-shift-target',item.ref.slot),
      ownerId:Number(playerId),card:{...item.card}}));
}
function fairyHandMirrorTargetCandidates(game, responsePlayerId, originalLink = null) {
  const top = originalLink || game.chain?.links?.at(-1);
  if (!top || Number(top.playerId) === Number(responsePlayerId) || !isSpellCardOnly(top.card)
    || !top.target || Array.isArray(top.target?.targets)) return [];
  const originalDef = effectByKey(top.effectKey);
  const fieldMonsterTargets = new Set(['monster', 'anyMonster', 'ownMonster', 'opponentMonster', 'opponentAttackMonster', 'opponentDefenseMonster']);
  if (!originalDef || originalDef.kind !== 'spell' || !fieldMonsterTargets.has(originalDef.target)) return [];
  const originalTarget = resolveCardRef(game, top.target);
  if (!originalTarget || originalTarget.zone !== 'monster' || !isMonster(originalTarget.card)) return [];
  const caster = game.players[Number(top.playerId)];
  if (!caster) return [];
  const candidates = effectTargetCandidates(game, caster, { ...originalDef, sourceInstanceId: top.sourceCard?.instanceId || null });
  return candidates.filter(candidate => candidate.ref?.zone === 'monster'
    && !(originalTarget.card.instanceId && candidate.ref.instanceId === originalTarget.card.instanceId)
    && !(originalTarget.card.instanceId && candidate.card?.instanceId === originalTarget.card.instanceId));
}
function tailorEquipTargetCandidates(game, equipFound) {
  if (!equipFound || equipFound.zone !== 'spell' || !equipFound.card || equipFound.card.faceDown
    || !equipFound.card.activated || !equipFound.card.equippedToInstanceId) return [];
  const equipDef = getEffectDefinition(equipFound.card);
  const currentTarget = findMonsterByInstanceId(game, equipFound.card.equippedToInstanceId);
  const controller = game.players[Number(equipFound.player.id)];
  if (!equipDef?.equip || !currentTarget || currentTarget.card.faceDown || !controller) return [];
  return effectTargetCandidates(game, controller, { ...equipDef, sourceInstanceId: equipFound.card.instanceId || null })
    .filter(candidate => candidate.ref?.zone === 'monster'
      && candidate.card?.instanceId !== currentTarget.card.instanceId
      && candidate.ref?.instanceId !== currentTarget.card.instanceId);
}

function canCardRespond(game, def, context, playerId, speed, responseCard = null) {
  if (!def || Number(def.speed) < Number(speed || 0)) return false;
  if (def.kind === 'trap' && isPsvJinzoActive(game)) return false;
  if (def.kind === 'trap') return effectContextCanRespond(game, def, context, playerId, responseCard);
  if (def.quick && def.kind === 'spell') return true;
  if (def.quick && def.kind === 'monster') return true;
  return false;
}
function responseTargetExists(game, def, context, playerId = null, responseCard = null) {
  if (context?.kind === 'effect' && game.chain?.links?.at(-1)?.effectKey === 'spiritualism'
    && ['solemn_judgment','magic_jammer','magic_drain','dark_bribe'].includes(def.key)) return false;
  if (def.key === 'destruction_punch') {
    if (context?.kind !== 'attack' || Number(context.playerId) === Number(playerId)) return false;
    const defender = resolveCardRef(game, { ownerId:playerId, zone:'monster', slot:context.targetSlot, instanceId:context.targetInstanceId });
    const attacker = resolveCardRef(game, { ownerId:context.playerId, zone:'monster', slot:context.attackerSlot, instanceId:context.attackerInstanceId });
    return Boolean(defender && attacker && Number(defender.player.id) === Number(playerId)
      && defender.card.position === 'defense'
      && effectiveMonsterStats(game, defender.card).def > effectiveMonsterStats(game, attacker.card).atk);
  }
  if (def.key === 'shift') return psvShiftCandidates(game,playerId,game.chain || {context,links:[]}).length > 0;
  if (def.key === 'riryoku_field') return Boolean(lonRiryokuFieldTargetedSpell(game));
  if (def.key === 'dark_spirit_of_the_silent') return lonOtherAttackerCandidates(game,playerId,context).length > 0;
  if (def.key === 'shadow_of_eyes') return effectContextCanRespond(game, def, context, playerId);
  if (['eatgaboon', 'house_of_adhesive_tape'].includes(def.key)) return Boolean(getContextTarget(game, context, def));
  if (def.key === 'fairys_hand_mirror') {
    return Boolean(context?.kind === 'effect' && Number(context?.chainLinks || game.chain?.links?.length || 0) > 0
      && fairyHandMirrorTargetCandidates(game, playerId).length > 0);
  }
  if (def.key === 'call_of_the_grave') {
    const top = game.chain?.links?.at(-1);
    return Boolean(context?.kind === 'effect' && Number(context?.chainLinks || 0) > 0
      && top?.effectKey === 'monster_reborn' && Number(top.playerId) !== Number(playerId));
  }
  if (def.key === 'anti_raigeki') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || game.chain?.links?.length || 0) > 0
      && top?.effectKey === 'raigeki' && Number(top.playerId) !== Number(playerId);
  }
  if (def.key === 'white_hole') {
    const top = game.chain?.links?.at(-1);
    return Boolean(context?.kind === 'effect' && Number(context?.chainLinks || game.chain?.links?.length || 0) > 0
      && top?.effectKey === 'dark_hole' && Number(top.playerId) !== Number(playerId));
  }
  if (def.key === 'fake_trap') {
    const top = game.chain?.links?.at(-1);
    return Boolean(context?.kind === 'effect' && Number(context?.chainLinks || game.chain?.links?.length || 0) > 0
      && top && fakeTrapPotentialTargets(game, playerId, top, responseCard).length > 0);
  }
  if (def.key === 'magic_drain') {
    const top = game.chain?.links?.at(-1);
    return context.kind === 'effect' && Number(context.chainLinks || 0) > 0 && isSpellCardOnly(top?.card)
      && Number(top?.playerId) !== Number(playerId);
  }
  if (def.key === 'gryphon_wing') {
    const top = game.chain?.links?.at(-1);
    return Boolean(context.kind === 'effect' && Number(context.chainLinks || game.chain?.links?.length || 0) > 0
      && top?.effectKey === 'harpies_feather_duster' && Number(top.playerId) !== Number(playerId));
  }
  if (def.key === 'magic_jammer') {
    const top = game.chain?.links?.at(-1);
    const owner = playerId == null ? null : game.players[Number(playerId)];
    return Boolean(Number(context?.chainLinks || game.chain?.links?.length || 0) > 0
      && top && isSpellCardOnly(top.card) && owner?.hand?.length);
  }
  if (def.key === 'seven_tools_of_the_bandit') {
    const top = game.chain?.links?.at(-1);
    const owner = playerId == null ? null : game.players[Number(playerId)];
    return Boolean(Number(context?.chainLinks || game.chain?.links?.length || 0) > 0
      && top && isTrapCardOnly(top.card) && Number(owner?.lifePoints || 0) > 1000);
  }
  if (def.key === 'horn_of_heaven') {
    const owner = playerId == null ? null : game.players[Number(playerId)];
    const summoned = context?.kind === 'summon'
      ? resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId })
      : null;
    return Boolean(isNegatableHornSummon(context, playerId) && summoned && !summoned.card.faceDown
      && owner?.field?.monsters?.some(card => card && isMonster(card)));
  }
  if (def.key === 'ultimate_offering') {
    const owner = playerId == null ? null : game.players[Number(playerId)];
    return Boolean(owner && game.phase === 'BATTLE' && Number(game.activePlayerId) !== Number(owner.id)
      && hasLegalOfferingSummon(game, owner));
  }
  if (def.target === 'deSpellTarget') {
    return game.playerOrder.some(id => {
      const owner = game.players[id];
      return owner.field.spells.some(card => card && (card.faceDown || isSpellCardOnly(card)))
        || Boolean(owner.field.fieldSpell && isSpellCardOnly(owner.field.fieldSpell));
    });
  }
  if (def.key === 'ring_of_destruction') {
    if (playerId == null || Number(game.activePlayerId) === Number(playerId)) return false;
    const rival = game.players[opponentIdFor(game, playerId)];
    return Boolean(rival?.field?.monsters?.some(card => card && !card.faceDown && isMonster(card)
      && Number(card.atk || 0) <= Number(rival.lifePoints || 0)));
  }
  if (def.target === 'opponentSpellTrap') {
    const rival = game.players[opponentIdFor(game, playerId)];
    return Boolean(rival && (rival.field.spells.some(card => card && isSpellOrTrap(card))
      || (rival.field.fieldSpell && isSpellOrTrap(rival.field.fieldSpell))));
  }
  if (def.target === 'opponentMonster') {
    const rival = game.players[opponentIdFor(game, playerId)];
    return Boolean(rival?.field?.monsters?.some(card => card && isMonster(card)
      && (def.key !== 'ring_of_destruction' || (!card.faceDown && Number(card.atk || 0) <= Number(rival.lifePoints || 0)))));
  }
  if (def.key === 'fairy_guardian') return Boolean(game.players[Number(playerId)]?.graveyard?.some(card =>
    isSpellCardOnly(card) && card.lonOpponentSpellSentTurn != null
    && Number(card.lonOpponentSpellSentTurn)===Number(game.turn)));
  if (def.key === 'miracle_dig') return Boolean(game.players[Number(playerId)]?.banished?.filter(card => isMonster(card) && Number(card.ownerId ?? playerId) === Number(playerId)).length >= 5);
  if (def.target === 'faceDownDefenseMonster') return game.playerOrder.some(id =>
    game.players[id].field.monsters.some(card => card && isMonster(card) && card.faceDown && card.position === 'defense'));
  if (def.target === 'none') return true;
  if (def.target === 'context') {
    if (def.key === 'trap_hole') return Boolean(getContextTarget(game, context, def));
    if (['mirror_force', 'sakuretsu_armor', 'magic_cylinder', 'negate_attack', 'dimensional_prison', 'mask_of_weakness', 'destruction_punch'].includes(def.key)) return Boolean(getContextTarget(game, context, def));
    if (['white_hole', 'anti_raigeki'].includes(def.key)) return responseTargetExists(game, def, context, playerId, responseCard);
    if (def.key === 'solemn_judgment') {
      if (context?.kind === 'summon') return Boolean(resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId }));
      const top = game.chain?.links?.at(-1);
      return context?.kind === 'effect' && Boolean(top && isSpellOrTrap(top.card));
    }
    if (def.key === 'dark_bribe') {
      const top = game.chain?.links?.at(-1);
      return context?.kind === 'effect' && Boolean(top && /spell|trap/i.test(top.card?.type || ''));
    }
    if (def.key === 'gryphon_wing') return responseTargetExists(game, def, context, playerId, responseCard);
    if (['magic_jammer', 'seven_tools_of_the_bandit', 'magic_drain'].includes(def.key)) {
      const top = game.chain?.links?.at(-1);
      return Boolean(Number(context?.chainLinks || game.chain?.links?.length || 0) > 0 && top
        && (['magic_jammer', 'magic_drain'].includes(def.key) ? isSpellCardOnly(top.card) : isTrapCardOnly(top.card)));
    }
    if (def.key === 'horn_of_heaven') {
      const summoned = context?.kind === 'summon'
        ? resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId })
        : null;
      return Boolean(isNegatableHornSummon(context, playerId) && summoned && !summoned.card.faceDown);
    }
    return true;
  }
  if (def.target === 'monster') return game.playerOrder.some(id => game.players[id].field.monsters.some(card => card && !card.faceDown));
  if (def.target === 'spellTrap') return game.playerOrder.some(id => game.players[id].field.spells.some(Boolean) || Boolean(game.players[id].field.fieldSpell));
  if (def.target === 'graveyardMonster') {
    const owners = def.key === 'call_of_the_haunted' ? [Number(playerId)] : game.playerOrder;
    if (def.key === 'call_of_the_haunted' && !game.players[Number(playerId)]?.field.monsters.some(slot => slot === null)) return false;
    return owners.some(id => game.players[id]?.graveyard.some(canReviveFromGraveyard));
  }
  return true;
}
const GUARDIAN_DAMAGE_EFFECT_KEYS = new Set(['sanga_of_the_thunder', 'kazejin', 'suijin']);
function guardianDamageCanRespond(game, player, card, slot, context) {
  const def = getEffectDefinition(card);
  if (!def || !GUARDIAN_DAMAGE_EFFECT_KEYS.has(def.key) || !context || context.kind !== 'attack') return false;
  if (Number(context.playerId) === Number(player.id) || context.targetSlot == null || Number(context.targetSlot) !== Number(slot)) return false;
  const target = player.field.monsters[Number(slot)];
  if (!target || target.faceDown || target.guardianDamageEffectUsed) return false;
  if (context.targetInstanceId && target.instanceId && context.targetInstanceId !== target.instanceId) return false;
  if (card.instanceId && target.instanceId && card.instanceId !== target.instanceId) return false;
  return getEffectDefinition(target)?.key === def.key;
}
function cardCanRespondFromZone(game, player, card, source, slot, context, topSpeed) {
  if (!card) return false;
  if (psvCardProhibited(game,card)) return false;
  if (context?.kind === 'backrowDestroyed' && Number(context.chainLinks || 0) === 0
    && !['gust', 'driving_snow'].includes(getEffectDefinition(card)?.key)) return false;
  const def = getEffectDefinition(card);
  // Um Set não é uma Invocação: somente Shadow of Eyes pode iniciar
  // a corrente de resposta. Outros efeitos podem encadear depois.
  if (context?.kind === 'summon' && context?.faceDown === true
    && context?.position === 'defense' && Number(context.chainLinks || 0) === 0
    && def?.key !== 'shadow_of_eyes') return false;
  if (source === 'monster' && def?.key === 'mushroom_man_2') {
    const window = game.finalPhaseWindow;
    const opponent = game.players[opponentIdFor(game, player.id)];
    return Boolean(!card.faceDown && game.phase === 'END' && context?.kind === 'endPhase'
      && window && Number(window.playerId) === Number(player.id)
      && Number(window.turnPlayerId) === Number(player.id) && Number(game.activePlayerId) === Number(player.id)
      && player.field.monsters[slot]?.instanceId === card.instanceId && Number(player.lifePoints) > 500
      && opponent?.field?.monsters?.some(monster => monster === null));
  }
  if (!def || !canCardRespond(game, def, context, player.id, topSpeed, card)) return false;
  if (def.key === 'maryokutai') {
    const top = game.chain?.links?.at(-1);
    if (lonMaskOfRestrictActive(game) || Number(game.activePlayerId) === Number(player.id)
      || !top || Number(top.playerId) === Number(player.id) || !isSpellCardOnly(top.card)
      || Number(context?.chainLinks || 0) === 0 || context.kind !== 'effect') return false;
  }
  // O texto atual de Ring of Destruction só permite ativá-la durante o turno rival.
  if (def.key === 'ring_of_destruction' && Number(game.activePlayerId) === Number(player.id)) return false;
  if (def.key === 'minor_goblin_official' && Number(game.players[opponentIdFor(game, player.id)]?.lifePoints || 0) > 3000) return false;
  if (isPsvColdWaveLock(game) && ['spell', 'trap'].includes(def.kind)) return false;
  if (def.key === 'lightforce_sword' && !game.players[opponentIdFor(game, player.id)]?.hand?.length) return false;
  if (def.key === 'type_zero_magic_crusher' && card.activated && !card.faceDown && !player.hand.some(isSpellCardOnly)) return false;
  if (def.key === 'gamble' && (player.hand.length > 2 || Number(game.players[opponentIdFor(game, player.id)]?.hand?.length ?? 0) < 6)) return false;
  if (source === 'hand') {
    if (def.key === 'kuriboh') {
      if (!(def.quick && context.kind === 'attack' && Number(context.playerId) !== Number(player.id)
        && Number(game.activePlayerId) !== Number(player.id))) return false;
    } else {
      if (!(def.kind === 'spell' && def.quick && Number(game.activePlayerId) === Number(player.id))) return false;
      if (!isFieldSpellCard(card) && player.field.spells.every(Boolean)) return false;
    }
  } else if (source === 'spell') {
    if (Number(card.setTurn ?? game.turn) >= Number(game.turn)) return false;
    if (def.key === 'ultimate_offering') {
      if (game.phase !== 'BATTLE' || Number(game.activePlayerId) === Number(player.id)
        || !hasLegalOfferingSummon(game, player)) return false;
      if (game.chain?.links?.some(link => link.effectKey === 'ultimate_offering' && link.card?.instanceId === card.instanceId)) return false;
      if (card.faceDown) { if (def.kind !== 'trap') return false; }
      else if (!card.activated) return false;
    } else {
      if (card.activated && def.continuous && !['type_zero_magic_crusher','skull_lair','jam_defender'].includes(def.key)) return false;
      if (card.faceDown) {
        if (!['trap', 'spell'].includes(def.kind)) return false;
      } else if (!(def.quick && (def.kind === 'spell' || ['type_zero_magic_crusher','skull_lair','jam_defender'].includes(def.key)))) return false;
    }
  } else if (source === 'monster') {
    if (!def.quick || def.kind !== 'monster' || card.faceDown) return false;
    if (GUARDIAN_DAMAGE_EFFECT_KEYS.has(def.key)) {
      if (!guardianDamageCanRespond(game, player, card, slot, context)) return false;
    } else if (card.effectUsedTurn === game.turn) return false;
  }
  if (def.target === 'context') {
    if (['trap_hole', 'eatgaboon', 'house_of_adhesive_tape', 'mirror_force', 'sakuretsu_armor', 'magic_cylinder', 'negate_attack', 'dimensional_prison', 'mask_of_weakness', 'destruction_punch'].includes(def.key) && !getContextTarget(game, context, def)) return false;
    if (['solemn_judgment', 'dark_bribe', 'magic_jammer', 'magic_drain', 'seven_tools_of_the_bandit', 'horn_of_heaven', 'fake_trap', 'gryphon_wing', 'riryoku_field'].includes(def.key)
      && !responseTargetExists(game, def, context, player.id, card)) return false;
  } else if (!responseTargetExists(game, def, context, player.id)) return false;
  return true;
}
function hasAvailableResponse(game, player, context, topSpeed = 0) {
  if (!player || !context) return false;
  if (player.hand.some(card => cardCanRespondFromZone(game, player, card, 'hand', null, context, topSpeed))) return true;
  if (player.field.spells.some((card, slot) => cardCanRespondFromZone(game, player, card, 'spell', slot, context, topSpeed))) return true;
  return player.field.monsters.some((card, slot) => cardCanRespondFromZone(game, player, card, 'monster', slot, context, topSpeed));
}
function openResponseWindow(game, context, priorityPlayerId) {
  if (context?.kind === 'summon' && context.faceDown !== true
    && ['special','effect','fusion','ritual'].includes(context.summonMethod)) {
    const m=game.players[Number(context.playerId)]?.field?.monsters?.[Number(context.slot)];
    if (m && (!context.instanceId || m.instanceId === context.instanceId)) queueLonLastWarriorTrigger(game,m);
  }
  if (context?.kind === 'summon' && context.faceDown !== true && Number.isInteger(Number(context.slot))) {
    resolveSliferSummonPenalty(game, context.playerId, Number(context.slot));
    const summoned = game.players[Number(context.playerId)]?.field?.monsters?.[Number(context.slot)];
    if (!summoned || (context.instanceId && summoned.instanceId !== context.instanceId)) return false;
    // Slifer's Tribute Summon is never negatable and opens no activation window.
    if (context.summonMethod === 'normal' && ['slifer_the_sky_dragon','obelisk_the_tormentor','the_winged_dragon_of_ra'].includes(getEffectDefinition(summoned)?.key)) return false;
  }
  // Colocar um monstro não é Invocação. A única resposta especial
  // permitida para esse evento é Shadow of Eyes; sem ela, não abra janela.
  const responder = game.players[Number(priorityPlayerId)];
  if (context?.kind === 'summon' && context.summonMethod === 'normal'
    && context.faceDown === true && context.position === 'defense'
    && !responder?.field?.spells?.some((card, slot) => getEffectDefinition(card)?.key === 'shadow_of_eyes'
      && cardCanRespondFromZone(game, responder, card, 'spell', slot, context, 0))) return false;
  const responseContext = { ...context, chainLinks: 0 };
  // Caso o rival não tenha resposta, o próprio invocador ainda pode ativar
  // Chain Destruction sobre um monstro que acabou de Invocar.
  const summoner = game.players[Number(context.playerId)];
  const selfChainDestruction = context.kind === 'summon' && context.faceDown !== true
    && summoner?.field?.spells?.some((item, slot) => getEffectDefinition(item)?.key === 'chain_destruction'
      && cardCanRespondFromZone(game, summoner, item, 'spell', slot, responseContext, 0));
  const responding = responder && hasAvailableResponse(game, responder, responseContext, 0)
    ? responder : selfChainDestruction ? summoner : null;
  if (!responding) return false;
  game.chain = { id: `${game.duelId}-${game.turn}-${Date.now()}`, context: responseContext, links: [], priorityPlayerId: responding.id, consecutivePasses: 0 };
  game.log.push({ message: context.kind === 'attack'
    ? `Janela de resposta aberta: ${responding.username} possui uma resposta válida ao ataque.`
    : context.kind === 'damage'
      ? `Janela de resposta ao dano aberta: ${responding.username} pode responder aos ${Number(context.amount) || 0} LP perdidos.`
      : context.kind === 'backrowDestroyed'
        ? `Janela de resposta à destruição de ${context.destroyedKind === 'spell' ? 'Magia' : 'Armadilha'} aberta para ${responding.username}.`
        : `Janela de resposta aberta: ${responding.username} possui uma resposta válida à Invocação.` });
  return true;
}
function resolveCardRef(game, ref) {
  if (!ref || typeof ref !== 'object') return null;
  const player = game.players[Number(ref.ownerId)];
  if (!player) return null;
  let list;
  let index = -1;
  if (ref.zone === 'monster') {
    list = player.field.monsters;
    index = Number(ref.slot);
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return null;
    const card = list[index];
    if (!card || (ref.instanceId && card.instanceId !== ref.instanceId)) return null;
    return { player, card, list, index, zone: 'monster' };
  }
  if (ref.zone === 'spell') {
    list = player.field.spells;
    index = Number(ref.slot);
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return null;
    const card = list[index];
    if (!card || (ref.instanceId && card.instanceId !== ref.instanceId)) return null;
    return { player, card, list, index, zone: 'spell' };
  }
  if (ref.zone === 'fieldSpell') {
    const card = player.field.fieldSpell;
    if (!card || (ref.instanceId && card.instanceId !== ref.instanceId)) return null;
    return { player, card, list: null, index: -1, zone: 'fieldSpell' };
  }
  if (ref.zone === 'graveyard' || ref.zone === 'deck' || ref.zone === 'hand' || ref.zone === 'banished') {
    list = player[ref.zone];
    if (!Array.isArray(list)) return null;
    index = ref.instanceId ? list.findIndex(card => card.instanceId === ref.instanceId) : Number(ref.index);
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return null;
    const card = list[index];
    if (!card || (ref.instanceId && card.instanceId !== ref.instanceId)) return null;
    return { player, card, list, index, zone: ref.zone };
  }
  return null;
}
function validateTwoProngedAttackTargets(game, target, playerId) {
  const refs = Array.isArray(target?.targets) ? target.targets : [];
  if (refs.length !== 3) return { ok: false, reason: 'Two-Pronged Attack exige selecionar 2 monstros seus e 1 monstro do oponente.' };
  const selected = [];
  const seen = new Set();
  for (const ref of refs) {
    const found = resolveCardRef(game, ref);
    if (!found || found.zone !== 'monster' || !isMonster(found.card)) {
      return { ok: false, reason: 'Todos os alvos de Two-Pronged Attack precisam ser monstros ainda no campo.' };
    }
    if (isDragonProtectedByLordOfD(game, found.card, playerId)) return { ok: false, reason: 'Lord of D. impede que monstros Dragão no campo sejam escolhidos como alvo por efeitos.' };
    const key = found.card.instanceId ? `i:${found.card.instanceId}` : `${found.player.id}:${found.index}`;
    if (seen.has(key)) return { ok: false, reason: 'Two-Pronged Attack exige três monstros diferentes.' };
    seen.add(key);
    selected.push(found);
  }
  const ownCount = selected.filter(found => Number(found.player.id) === Number(playerId)).length;
  const opponentCount = selected.filter(found => Number(found.player.id) !== Number(playerId)).length;
  if (ownCount !== 2 || opponentCount !== 1) {
    return { ok: false, reason: 'Escolha exatamente 2 monstros seus e 1 monstro do oponente.' };
  }
  return { ok: true, target: { targets: selected.map(found => ({ ownerId: found.player.id, zone: 'monster', slot: found.index, instanceId: found.card.instanceId })) } };
}
function validateEffectMultiTargets(game, target, kind, playerId) {
  const refs = Array.isArray(target?.targets) ? target.targets : [];
  const min = kind === 'ownBanishedMonstersTriple' ? 3 : ['twoProngedAttack', 'blastJugglerTargets'].includes(kind) ? (kind === 'twoProngedAttack' ? 3 : 2) : 1;
  const max = kind === 'ownBanishedMonstersTriple' ? 3 : ['twoProngedAttack', 'blastJugglerTargets'].includes(kind) ? (kind === 'twoProngedAttack' ? 3 : 2) : kind === 'shareThePain' ? 2 : ['graveyardMonsterMulti', 'graveyardCardMulti'].includes(kind) ? 5 : 3;
  if (refs.length < min || refs.length > max) return { ok: false, reason: `Selecione entre ${min} e ${max} alvos válidos.` };
  const selected = [];
  const seen = new Set();
  for (const ref of refs) {
    const found = resolveCardRef(game, ref);
    if (!found) return { ok: false, reason: 'Uma das cartas escolhidas não está mais na zona esperada.' };
    const id = found.card.instanceId ? `i:${found.card.instanceId}` : `${found.player.id}:${found.zone}:${found.index}`;
    if (seen.has(id)) return { ok: false, reason: kind === 'twoProngedAttack' ? 'Two-Pronged Attack exige três monstros diferentes.' : 'Não é possível escolher a mesma carta mais de uma vez.' };
    seen.add(id);
    if (kind === 'ownBanishedMonstersTriple') {
      if (found.zone !== 'banished' || Number(found.player.id) !== Number(playerId) || !isMonster(found.card)
        || Number(found.card.ownerId ?? playerId) !== Number(playerId)) return {ok:false,reason:'Miracle Dig exige 3 monstros seus banidos diferentes.'};
    } else if (kind === 'twoProngedAttack' || kind === 'shareThePain') {
      if (found.zone !== 'monster' || !isMonster(found.card)) return { ok: false, reason: 'Todos os alvos precisam ser monstros no campo.' };
    } else if (kind === 'graveyardMonsterMulti') {
      if (found.zone !== 'graveyard' || !isMonster(found.card)) return { ok: false, reason: 'Este efeito só pode escolher monstros nos Cemitérios.' };
    } else if (kind === 'graveyardCardMulti') {
      if (found.zone !== 'graveyard') return { ok: false, reason: 'Soul Release só pode escolher cartas nos Cemitérios.' };
    } else if (kind === 'handMonsterMulti') {
      if (found.zone !== 'hand' || Number(found.player.id) !== Number(playerId) || !isMonster(found.card)) return { ok: false, reason: 'The Cheerful Coffin só pode escolher monstros da sua mão.' };
    } else if (kind === 'blastJugglerTargets') {
      if (found.zone !== 'monster' || !isMonster(found.card) || found.card.faceDown || effectiveMonsterStats(game, found.card).atk > 1000) {
        return { ok: false, reason: 'Blast Juggler exige exatamente 2 monstros face-up com ATK atual de 1000 ou menos.' };
      }
    }
    selected.push(found);
  }
  if (kind === 'twoProngedAttack') {
    const own = selected.filter(found => Number(found.player.id) === Number(playerId)).length;
    if (own !== 2 || selected.length - own !== 1) return { ok: false, reason: 'Escolha exatamente 2 monstros seus e 1 do oponente.' };
  }
  if (kind === 'shareThePain') {
    const own = selected.filter(found => Number(found.player.id) === Number(playerId)).length;
    if (own !== 1 || selected.length - own !== 1) return { ok: false, reason: 'Share the Pain exige 1 monstro seu e 1 monstro do oponente.' };
  }
  return { ok: true, target: { targets: refs.map(ref => ({ ...ref })) } };
}
function validateTarget(game, target, kind, playerId = null) {
  if (kind === 'none' || kind === 'context') return { ok: true, target: null };
  const found = resolveCardRef(game, target);
  if (!found) return { ok: false, reason: 'Selecione um alvo válido; a carta pode ter mudado de zona.' };
  if (kind === 'lonRevivalJam' && (!lonRevivalJamCandidates(game,playerId).some(row =>
    Number(row.ref.ownerId)===Number(found.player.id) && Number(row.ref.slot)===Number(found.index)
    && (!row.ref.instanceId || row.ref.instanceId===found.card.instanceId))))
    return {ok:false,reason:'Jam Defender exige Revival Jam valido e face-up no seu campo.'};
  if (kind === 'lonOtherAttacker' && (!lonOtherAttackerCandidates(game,playerId).some(row =>
    Number(row.ref.ownerId) === Number(found.player.id) && Number(row.ref.slot) === Number(found.index)
    && (!row.ref.instanceId || row.ref.instanceId === found.card.instanceId)))) {
    return {ok:false,reason:'Dark Spirit of the Silent exige outro monstro adversario com a face para cima.'};
  }
  if (kind === 'faceUpSpell' && (!['spell','fieldSpell'].includes(found.zone)
    || found.card.faceDown || !isSpellCardOnly(found.card)))
    return {ok:false,reason:'Mask of Dispel exige uma Magia com a face para cima no campo.'};
  if (kind === 'faceDownDefenseMonster' &&
    (found.zone !== 'monster' || !isMonster(found.card) || !found.card.faceDown || found.card.position !== 'defense')) {
    return { ok: false, reason: 'Acid Trap Hole exige um monstro em Posição de Defesa com a face para baixo.' };
  }
  if (kind === 'patrolRoboTarget' && (!['monster', 'spell', 'fieldSpell'].includes(found.zone)
    || Number(found.player.id) === Number(playerId) || !found.card.faceDown
    || Number(found.card.ownerId ?? found.player.id) !== Number(found.player.id))) {
    return { ok: false, reason: 'Patrol Robo exige uma carta colocada com a face para baixo pelo oponente.' };
  }
  if (kind === 'psvShiftTarget' && (!psvShiftCandidates(game,playerId).some(entry => entry.ref?.instanceId === found.card.instanceId)
      || found.zone !== 'monster' || Number(found.player.id) !== Number(playerId))) return {ok:false,reason:'Shift exige outro monstro seu que seja um alvo legal.'};
  if (kind === 'lonOpponentSentSpell' && (found.zone !== 'graveyard'
    || Number(found.player.id) !== Number(playerId) || !isSpellCardOnly(found.card)
    || found.card.lonOpponentSpellSentTurn == null
    || Number(found.card.lonOpponentSpellSentTurn) !== Number(game.turn)))
    return {ok:false,reason:'Fairy Guardian exige uma Magia que o adversário enviou ao seu Cemitério por efeito neste turno.'};
  if (kind === 'opponentGraveyardSpell' && (found.zone !== 'graveyard' || Number(found.player.id) === Number(playerId)
    || !isSpellCardOnly(found.card))) return { ok:false, reason:'Graverobber exige 1 Magia no Cemitério adversário.' };
  if (kind === 'opponentHandCard' && (found.zone !== 'hand' || Number(found.player.id) === Number(playerId))) return { ok: false, reason: 'Selecione uma carta que ainda esteja na mão do oponente.' };
  if (kind === 'fusionMonster' && (found.zone !== 'monster' || found.card.faceDown || !isFusionMonster(found.card)))
    return {ok:false,reason:'De-Fusion exige 1 Monstro de Fusao face-up no campo.'};
  if (kind === 'monster' && (found.zone !== 'monster' || !isMonster(found.card) || found.card.faceDown)) return { ok: false, reason: 'O alvo precisa ser um monstro com a face para cima no campo.' };
  if (kind === 'anyMonster' && (found.zone !== 'monster' || !isMonster(found.card))) return { ok: false, reason: 'O alvo precisa ser um monstro no campo.' };
  if (kind === 'ownMonster' && (found.zone !== 'monster' || !isMonster(found.card) || Number(found.player.id) !== Number(playerId))) return { ok: false, reason: 'O alvo precisa ser outro monstro que você controla.' };
  if (kind === 'opponentMonster' && (found.zone !== 'monster' || !isMonster(found.card) || Number(found.player.id) === Number(playerId))) return { ok: false, reason: 'O alvo precisa ser um monstro no campo do oponente.' };
  if (kind === 'opponentAttackMonster' && (found.zone !== 'monster' || !isMonster(found.card) || Number(found.player.id) === Number(playerId) || (found.card.position || 'attack') !== 'attack')) return { ok: false, reason: 'O alvo precisa ser um monstro do oponente em Posição de Ataque.' };
  if (kind === 'opponentDefenseMonster' && Number(found.player.id) === Number(playerId)) return { ok: false, reason: 'O alvo precisa ser um monstro em Posição de Defesa do oponente.' };
  if (found.zone === 'monster' && isObeliskProtectedFromTarget(game, found.card) && !['none','context'].includes(kind)) return {ok:false,reason:'Obelisco, o Atormentador não pode ser escolhido como alvo de efeitos.'};
  if (['monster', 'anyMonster', 'fusionMonster', 'opponentMonster', 'opponentAttackMonster', 'opponentDefenseMonster'].includes(kind) && isDragonProtectedByLordOfD(game, found.card, playerId)) return { ok: false, reason: 'Lord of D. impede que monstros Dragão no campo sejam escolhidos como alvo por efeitos.' };
  if (kind === 'setSpellTrap' && (found.zone !== 'spell' || !isSpellOrTrap(found.card) || !found.card.faceDown)) return { ok: false, reason: 'O alvo precisa ser uma Magia/Armadilha colocada com a face para baixo.' };
  if (kind === 'deSpellTarget' && (!['spell', 'fieldSpell'].includes(found.zone)
    || !(found.card.faceDown || isSpellCardOnly(found.card)))) return { ok: false, reason: 'De-Spell exige uma Magia com a face para cima ou uma Magia/Armadilha colocada.' };
  if (kind === 'opponentDefenseMonster' && (found.zone !== 'monster' || !isMonster(found.card) || (found.card.position || 'attack') !== 'defense')) return { ok: false, reason: 'O alvo precisa ser um monstro em Posição de Defesa.' };
  if (kind === 'spellTrap' && (!['spell', 'fieldSpell'].includes(found.zone) || !isSpellOrTrap(found.card))) return { ok: false, reason: 'O alvo precisa ser uma Magia/Armadilha no campo.' };
  if (kind === 'faceUpTrap' && (found.zone !== 'spell' || !/trap/i.test(found.card.type || '') || found.card.faceDown)) return { ok: false, reason: 'O alvo precisa ser uma Armadilha com a face para cima na Zona de Magias/Armadilhas.' };
  if (kind === 'ownBattleDestroyedMonster' && (found.zone !== 'graveyard'
    || Number(found.player.id) !== Number(playerId)
    || !lonBattleDestroyedInOwnGraveyard(game, found.player, found.card)))
    return {ok:false,reason:'Selecione um monstro seu destruído e enviado ao Cemitério em batalha neste turno.'};
  if (kind === 'graveyardMonster' && (found.zone !== 'graveyard' || !isMonster(found.card))) return { ok: false, reason: 'O alvo precisa ser um monstro em um Cemitério.' };
  return { ok: true, target: { ownerId: found.player.id, zone: found.zone, slot: ['monster', 'spell'].includes(found.zone) ? found.index : undefined,
    index: ['graveyard', 'deck', 'hand'].includes(found.zone) ? found.index : undefined, instanceId: found.card.instanceId } };
}
function getContextTarget(game, context, def) {
  if (def.key === 'trap_hole' && isEligibleTrapHoleSummon(context)) {
    const target = resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId });
    if (!target || target.card.faceDown || (target.card.position || 'attack') !== 'attack') return null;
    return { ownerId: target.player.id, zone: 'monster', slot: target.index, instanceId: target.card.instanceId };
  }
  if (context?.kind === 'attack' && ['mirror_force', 'sakuretsu_armor', 'magic_cylinder', 'negate_attack', 'dimensional_prison', 'mask_of_weakness', 'destruction_punch'].includes(def.key)) {
    const target = resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.attackerSlot, instanceId: context.attackerInstanceId });
    return target ? { ownerId: target.player.id, zone: 'monster', slot: target.index, instanceId: target.card.instanceId } : null;
  }
  if (['eatgaboon', 'house_of_adhesive_tape'].includes(def.key) && context?.kind === 'summon'
    && context.summonMethod === 'normal' && context.faceDown !== true) {
    const target = resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId });
    if (!target || target.card.faceDown) return null;
    const stats = effectiveMonsterStats(game, target.card);
    const stat = def.key === 'eatgaboon' ? Number(stats.atk || 0) : Number(stats.def || 0);
    if (stat > 500) return null;
    return { ownerId: target.player.id, zone: 'monster', slot: target.index, instanceId: target.card.instanceId };
  }
  return null;
}
function discardSpellSource(game, link) {
  const player = game.players[Number(link.playerId)];
  if (!player || !link.sourceCard) return;
  if (link.effectKey==='bait_doll' && Number(link.sourceCard.id)===7165085) {
    const slot=player.field.spells.findIndex(card=>card?.instanceId===link.sourceCard.instanceId);
    if(slot>=0)player.field.spells[slot]=null;
    const owner=game.players[Number(link.sourceCard.ownerId??player.id)]||player;
    const alreadyMoved=[...owner.graveyard,...owner.banished,...owner.deck].some(card=>card?.instanceId===link.sourceCard.instanceId);
    if(!link.sourceAlreadyMoved && !alreadyMoved) {
      const returned={...link.sourceCard,activated:false,faceDown:false};
      delete returned.activationPending;delete returned.setTurn;
      if (link.negated) {
        moveCardToGraveyard(game,owner,returned,{ownerId:Number(owner.id)});
      } else {
        owner.deck.push(returned);shuffle(owner.deck);
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:7165085,
          message:'Bait Doll foi embaralhada no Deck, em vez de enviada ao Cemitério.'});
      }
    }
    return;
  }
  if (link.sourceZone === 'hand') {
    // In the live server flow, a Spell activated from hand is temporarily placed
    // face-up in its real S/T zone so both duelists can see it before resolution.
    if (link.activationPreviewZone === 'spell') {
      const slot = player.field.spells.findIndex(card => card?.instanceId === link.sourceCard.instanceId);
      if (slot >= 0) player.field.spells[slot] = null;
    } else if (link.activationPreviewZone === 'fieldSpell'
      && player.field.fieldSpell?.instanceId === link.sourceCard.instanceId) {
      player.field.fieldSpell = null;
    }
    const owner = game.players[Number(link.sourceCard.ownerId)] || player;
    if (!link.sourceAlreadyMoved && !owner.graveyard.some(card => card.instanceId && card.instanceId === link.sourceCard.instanceId)) {
      moveCardToGraveyard(game, owner, link.sourceCard, { ownerId: owner.id });
    }
  } else if (link.sourceZone === 'spell') {
    const slot = player.field.spells.findIndex(card => card && card.instanceId === link.sourceCard.instanceId);
    if (slot >= 0) player.field.spells[slot] = null;
    const owner = game.players[Number(link.sourceCard.ownerId)] || player;
    if (!link.sourceAlreadyMoved && !owner.graveyard.some(card => card.instanceId && card.instanceId === link.sourceCard.instanceId)) {
      moveCardToGraveyard(game, owner, link.sourceCard, { ownerId: Number(link.sourceCard.ownerId || player.id) });
    }
  }
}
function queueCockroachKnightTrigger(game, card, owner) {
  if (!game || !owner || getEffectDefinition(card)?.key !== 'cockroach_knight') return;
  game.pendingTriggers ||= [];
  const key = card.instanceId ? String(card.instanceId) : `cockroach-${Number(card.id)}-${Number(owner.id)}`;
  if (game.pendingTriggers.some(trigger => trigger?.type === 'cockroach_knight' && trigger.key === key)) return;
  game.pendingTriggers.push({ type: 'cockroach_knight', key, card: { ...card }, ownerId: Number(owner.id) });
}
function queueSpellRulerEquipRecycleTrigger(game, card, owner) {
  const effectKey = getEffectDefinition(card)?.key;
  if (!game || !card || !owner || !['axe_of_despair', 'horn_of_light', 'malevolent_nuzzler'].includes(effectKey)) return;
  game.pendingTriggers ||= [];
  const instanceKey = card.instanceId ? String(card.instanceId) : `${Number(card.id)}:${Number(owner.id)}`;
  if (game.pendingTriggers.some(trigger => trigger?.type === 'spell_ruler_equip_recycle'
    && trigger.instanceKey === instanceKey)) return;
  game.pendingTriggers.push({ type: 'spell_ruler_equip_recycle', effectKey, instanceKey,
    card: { ...card }, ownerId: Number(owner.id) });
}
function resolveSpellRulerEquipRecycleTrigger(game, trigger) {
  const owner = game.players[Number(trigger?.ownerId)];
  if (!owner || !trigger?.card) return;
  const cardInGraveyard = owner.graveyard.find(card => trigger.instanceKey
    ? (card.instanceId ? String(card.instanceId) === trigger.instanceKey : `${Number(card.id)}:${Number(card.ownerId ?? owner.id)}` === trigger.instanceKey)
    : Number(card.id) === Number(trigger.card.id));
  if (!cardInGraveyard) return;
  const common = { type: 'effect_multi_choice', playerId: Number(owner.id), sourceCard: { ...cardInGraveyard },
    effectKey: trigger.effectKey, canDecline: true };
  if (trigger.effectKey === 'axe_of_despair') {
    const candidates = owner.field.monsters.map((card, index) => card ? ({
      choiceId: makeChoiceId(game, 'axe-of-despair-tribute', index),
      ref: { ownerId: Number(owner.id), zone: 'monster', slot: index, ...(card.instanceId ? { instanceId: card.instanceId } : {}) },
      card: { ...card }, ownerId: Number(owner.id), hidden: false
    }) : null).filter(Boolean);
    if (!candidates.length) return;
    game.pendingChoice = { ...common, id: makeChoiceId(game, 'axe-of-despair-recycle', candidates.length),
      filterKey: 'spell_ruler_equip_recycle_tribute', prompt: 'Axe of Despair: você pode oferecer 1 monstro que controla como Tributo para devolver esta carta ao topo do seu Deck.',
      declineLabel: 'Não ativar · manter no Cemitério', minSelect: 1, maxSelect: 1, candidates };
  } else {
    if (Number(owner.lifePoints) <= 500) return;
    const candidate = { choiceId: makeChoiceId(game, `${trigger.effectKey}-pay-500`, 0),
      card: { id: `optional-cost-${trigger.effectKey}`, name: 'Pagar 500 LP', type: 'Custo opcional' },
      ownerId: Number(owner.id), hidden: false, label: 'Pagar 500 LP e devolver esta carta ao topo do Deck' };
    game.pendingChoice = { ...common, id: makeChoiceId(game, `${trigger.effectKey}-recycle`, 1),
      filterKey: 'spell_ruler_equip_recycle_pay_lp', prompt: `${cardInGraveyard.name}: você pode pagar 500 LP para devolver esta carta ao topo do seu Deck.`,
      declineLabel: 'Não pagar · manter no Cemitério', minSelect: 1, maxSelect: 1, candidates: [candidate] };
  }
  game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(cardInGraveyard.id), cardName: cardInGraveyard.name,
    message: `${cardInGraveyard.name}: seu efeito opcional de retorno ao topo do Deck está disponível para ${owner.username}.` });
}
function returnSpellRulerEquipToDeck(owner, card) {
  const index = owner.graveyard.findIndex(candidate => card.instanceId
    ? candidate?.instanceId === card.instanceId
    : Number(candidate?.id) === Number(card.id) && getEffectDefinition(candidate)?.key === getEffectDefinition(card)?.key);
  if (index < 0) return false;
  const [returned] = owner.graveyard.splice(index, 1);
  const clean = { ...returned, faceDown: false, activated: false };
  for (const key of ['equippedToInstanceId', 'equippedByInstanceId', 'continuous', 'setTurn', 'isEquipSpell',
    'relinquishedEquip', 'relinquishedCopiedAtk', 'relinquishedCopiedDef', 'temporaryAtkBonus', 'temporaryDefBonus',
    'temporaryStatsUntilTurn']) delete clean[key];
  owner.deck.push(clean); // deck.pop() draws from the end of this engine's Deck.
  return true;
}

function queueSpellRulerReactiveGraveyardTrigger(game, card, owner, context = {}) {
  if (!game || !card || !owner || !context.byCardEffect || context.effectControllerId == null
    || Number(context.effectControllerId) === Number(owner.id)) return;
  const effectKey = getEffectDefinition(card)?.key;
  const validFromZone = (effectKey === 'electric_snake' || effectKey === 'minar')
    ? context.fromZone === 'hand'
    : effectKey === 'penguin_knight' ? context.fromZone === 'deck' : false;
  if (!validFromZone) return;
  game.pendingTriggers ||= [];
  const instanceKey = card.instanceId ? String(card.instanceId) : `${Number(card.id)}:${Number(owner.id)}`;
  if (game.pendingTriggers.some(trigger => trigger?.type === 'spell_ruler_reactive_graveyard'
    && trigger.instanceKey === instanceKey)) return;
  game.pendingTriggers.push({ type: 'spell_ruler_reactive_graveyard', effectKey, instanceKey,
    card: { ...card }, ownerId: Number(owner.id), effectControllerId: Number(context.effectControllerId), fromZone: context.fromZone });
}
function moveCardToGraveyard(game, owner, card, extra = {}) {
  if (!owner || !card) return null;
  // Contexto transitório de movimento é consumido aqui e nunca armazenado no objeto da carta.
  const { effectControllerId = null, fromZone = null, byCardEffect = false, ...cardExtra } = extra || {};
  const moved = { ...card, ...cardExtra, ownerId: Number(card.ownerId ?? owner.id), faceDown: false };
  delete moved.lonFusionSentAsMaterial;
  // Só um descarte real da mão abre a janela; busca, devolução, material de
  // Fusão e cartas enviadas do Deck não são descartes. Descartes forçados
  // pelo próprio efeito não criam nova cadeia de requisições.
  if (fromZone === 'hand' && !extra.psvForcedDiscard && game.status === 'active') {
    game.psvHandDiscardEvents ||= [];
    game.psvHandDiscardEvents.push({playerId:Number(owner.id), count:1});
  }
  if (isBanisherOfTheLightActive(game)) {
    owner.banished.push(moved);
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(owner.id), cardId: Number(moved.id), cardName: moved.name,
      message: `${moved.name || 'A carta'} foi banida em vez de ser enviada ao Cemitério pelo efeito de Banisher of the Light.` });
    return null;
  }
  // LON 01669: proveniência somente de movimento real por efeito rival; o marcador
  // não se transfere para outro turno, outra entrada no Cemitério ou outro dono.
  delete moved.lonOpponentSpellSentTurn;
  if (isSpellCardOnly(moved) && byCardEffect && Number.isFinite(Number(effectControllerId))
      && effectControllerId !== null && Number(effectControllerId) !== Number(owner.id))
    moved.lonOpponentSpellSentTurn = Number(game.turn);
  owner.graveyard.push(moved);
  const skullInvitations = game.playerOrder.reduce((count, id) => count + game.players[id].field.spells.filter(item =>
    item && !item.faceDown && item.activated && !isPsvContinuousEffectSuppressed(game, item) && getEffectDefinition(item)?.key === 'skull_invitation').length, 0);
  if (skullInvitations && !isPsvJinzoActive(game)) {
    owner.lifePoints -= skullInvitations * 300;
    game.log.push({ message: `Skull Invitation: ${owner.username} sofreu ${skullInvitations * 300} de dano porque uma carta sua foi enviada ao Cemitério.` });
    finishIfLifePointsReachedZero(game);
  }
  queueCockroachKnightTrigger(game, moved, owner);
  queueSpellRulerReactiveGraveyardTrigger(game, moved, owner, { effectControllerId, fromZone, byCardEffect });
  return moved;
}
function queueSpellRulerControlShiftTrigger(game, card, previousController, newController) {
  if (!game || !card || card.faceDown || !previousController || !newController
    || Number(previousController.id) === Number(newController.id)) return;
  const effectKey = getEffectDefinition(card)?.key;
  if (!['ameba', 'griggle'].includes(effectKey)) return;
  const expectedOpponentId = Number(opponentIdFor(game, previousController.id));
  if (Number(newController.id) !== expectedOpponentId || card.spellRulerControlShiftEffectUsed) return;
  game.pendingTriggers ||= [];
  const instanceKey = card.instanceId ? String(card.instanceId) : `${Number(card.id)}:${Number(card.ownerId ?? previousController.id)}`;
  if (game.pendingTriggers.some(trigger => trigger?.type === 'spell_ruler_control_shift' && trigger.instanceKey === instanceKey)) return;
  card.spellRulerControlShiftEffectUsed = true;
  game.pendingTriggers.push({ type: 'spell_ruler_control_shift', effectKey, instanceKey,
    card: { ...card }, previousControllerId: Number(previousController.id), newControllerId: Number(newController.id) });
}
function resolveSpellRulerReactiveGraveyardTrigger(game, trigger) {
  const owner = game.players[Number(trigger?.ownerId)];
  const rival = owner && game.players[Number(opponentIdFor(game, owner.id))];
  if (!owner || !rival || !trigger?.card) return;
  const index = owner.graveyard.findIndex(card => trigger.instanceKey
    ? (card.instanceId ? String(card.instanceId) === trigger.instanceKey : `${Number(card.id)}:${Number(card.ownerId ?? owner.id)}` === trigger.instanceKey)
    : Number(card.id) === Number(trigger.card.id));
  if (index < 0) return;
  if (Number(trigger.effectControllerId) === Number(owner.id)) return;
  if (trigger.effectKey === 'electric_snake' && trigger.fromZone === 'hand') {
    const drawn = drawPsvAware(game, owner, 2);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(trigger.card.id), cardName: trigger.card.name,
      message: `${trigger.card.name}: foi descartado da mão pelo efeito do adversário; ${owner.username} comprou ${drawn} de 2 cartas obrigatórias.` });
    if (drawn < 2) finishGame(game, rival.id, `${owner.username} perdeu: não havia cartas suficientes no Deck para comprar 2 por Electric Snake.`);
  } else if (trigger.effectKey === 'minar' && trigger.fromZone === 'hand') {
    rival.lifePoints -= 1000;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(trigger.card.id), cardName: trigger.card.name,
      message: `${trigger.card.name}: foi descartado da mão pelo efeito do adversário; ${rival.username} perdeu 1000 LP.` });
    finishIfLifePointsReachedZero(game);
  } else if (trigger.effectKey === 'penguin_knight' && trigger.fromZone === 'deck') {
    const recycled = owner.graveyard.splice(0);
    owner.deck.push(...recycled);
    shuffle(owner.deck);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(trigger.card.id), cardName: trigger.card.name,
      message: `${trigger.card.name}: foi enviado do Deck ao Cemitério pelo efeito do adversário; ${recycled.length} carta(s) do Cemitério foram embaralhadas de volta no Deck.` });
  }
}
function resolveSpellRulerControlShiftTrigger(game, trigger) {
  const found = findMonsterByInstanceId(game, trigger?.card?.instanceId);
  const previousController = game.players[Number(trigger?.previousControllerId)];
  const newController = game.players[Number(trigger?.newControllerId)];
  if (!found || !previousController || !newController || Number(found.player.id) !== Number(newController.id)
    || found.card.faceDown || getEffectDefinition(found.card)?.key !== trigger.effectKey) return;
  if (isSkillDrainActive(game)) {
    game.log.push({ message: `${found.card.name}: o efeito de mudança de controle foi negado por Skill Drain.` });
    return;
  }
  if (trigger.effectKey === 'ameba') {
    newController.lifePoints -= 2000;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(previousController.id), cardId: Number(found.card.id), cardName: found.card.name,
      message: `${found.card.name}: seu controle mudou para o oponente; ${newController.username} recebeu 2000 de dano.` });
    finishIfLifePointsReachedZero(game);
  } else if (trigger.effectKey === 'griggle') {
    gainLifePoints(game, previousController, 3000);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(previousController.id), cardId: Number(found.card.id), cardName: found.card.name,
      message: `${found.card.name}: seu controle mudou para o oponente; ${previousController.username} recuperou 3000 LP.` });
  }
}
function resolveCockroachKnightTrigger(game, trigger) {
  const owner = game.players[Number(trigger?.ownerId)];
  if (!owner) return;
  const index = owner.graveyard.findIndex(card => trigger.card?.instanceId
    ? card?.instanceId === trigger.card.instanceId
    : Number(card?.id) === Number(trigger.card?.id) && getEffectDefinition(card)?.key === 'cockroach_knight');
  if (index < 0) return;
  const [card] = owner.graveyard.splice(index, 1);
  const returned = clearMonsterFieldState({ ...card, faceDown: false });
  for (const key of ['effectUsedTurn', 'guardianDamageEffectUsed', 'immortalThunderFlipped', 'activated', 'activationPending']) delete returned[key];
  owner.deck.push(returned);
  game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(card.id), cardName: card.name,
    message: `${card.name}: foi enviado ao Cemitério e retornou ao topo do Deck de ${owner.username}.` });
}
function queueClassicGraveyardTrigger(game, card, owner) {
  const id = Number(card?.id);
  if (![26202165, 78010363].includes(id) || !game || !owner) return;
  game.pendingTriggers ||= [];
  game.pendingTriggers.push({ card: { ...card }, ownerId: Number(owner.id) });
}
function queueSpellRulerBattleRecruiterTrigger(game, card, owner) {
  const def = getEffectDefinition(card);
  if (!game || !card || !owner || !def || (!def.battleRecruiterAttribute && !def.battleSwarm)) return;
  game.pendingTriggers ||= [];
  game.pendingTriggers.push({ type: 'spell_ruler_battle_recruiter', effectKey: def.key,
    card: { ...card }, ownerId: Number(owner.id) });
}

function queueLastWillTrigger(game, controller, sentCard) {
  if (!game || !controller || !sentCard || Number(sentCard.ownerId ?? controller.id) !== Number(controller.id)
    || Number(controller.lastWillActiveTurn) !== Number(game.turn)
    || Number(controller.lastWillUsedTurn) === Number(game.turn)) return;
  const candidates = controller.deck.filter(card => isMonster(card) && Number(card.atk) <= 1500);
  if (!candidates.length || !controller.field.monsters.some(card => card === null)) {
    controller.lastWillUsedTurn = Number(game.turn);
    game.log.push({ message: `Last Will: ${controller.username} não tinha alvo elegível no Deck ou Zona de Monstros livre.` });
    return;
  }
  controller.lastWillUsedTurn = Number(game.turn);
  game.pendingTriggers ||= [];
  game.pendingTriggers.push({ type: 'last_will', playerId: Number(controller.id), sentCard: { id: sentCard.id, name: sentCard.name } });
}
function makeChoiceId(game, type, index) {
  return `${game.duelId}-${game.turn}-${game.log.length}-${type}-${index}`;
}
function openDeckSearchChoice(game, player, sourceCard, candidates, filterKey, prompt, trigger = false) {
  if (!Array.isArray(candidates) || candidates.length === 0) return false;
  const type = 'deck_search';
  game.pendingChoice = {
    id: makeChoiceId(game, type, candidates.length), type, playerId: Number(player.id),
    sourceCard: { ...sourceCard }, prompt, filterKey,
    candidates: candidates.map((card, index) => ({ choiceId: makeChoiceId(game, type, index), card, ownerId: Number(player.id), ref: { ownerId: Number(player.id), zone: 'deck', index, ...(card.instanceId ? { instanceId: card.instanceId } : {}) }, deckInstanceId: card.instanceId || null, deckIndex: index }))
  };
  game.log.push({ eventType: trigger ? 'EFFECT_TRIGGERED' : 'CARD_SEARCH_CHOICE', playerId: Number(player.id), cardId: Number(sourceCard.id), cardName: sourceCard.name,
    message: `${sourceCard.name}: ${player.username} deve escolher 1 carta válida do Deck para adicionar à mão.` });
  return true;
}

function normalMonster(card) {
  return isMonster(card) && /normal monster/i.test(String(card?.type || '')) && !/effect|ritual|fusion|synchro|xyz|link/i.test(String(card?.type || ''));
}
function targetPrompt(def) {
  const prompts = {
    monster_recovery: 'Escolha um monstro seu para embaralhar no Deck com sua mão.',
    monster_reborn: 'Escolha um monstro que possa ser Invocado de qualquer Cemitério.',
    call_of_the_haunted: 'Escolha um monstro válido do seu Cemitério.',
    mystical_space_typhoon: 'Escolha uma Magia/Armadilha no campo para destruir.',
    dust_tornado: 'Escolha uma Magia/Armadilha controlada pelo oponente para destruir.',
    book_of_moon: 'Escolha um monstro com a face para cima para colocar em Defesa com a face para baixo.',
    ring_of_destruction: 'Durante o turno do oponente, escolha um monstro dele com a face para cima e ATK não superior aos LP dele.',
    tribute_to_the_doomed: 'Escolha um monstro no campo para destruir.',
    cannon_soldier: 'Escolha outro monstro seu para oferecer como Tributo e causar 500 de dano ao oponente.',
    block_attack: 'Escolha um monstro do oponente em Posição de Ataque para mudar para Defesa.',
    share_the_pain: 'Escolha 1 monstro seu e 1 monstro do oponente; ambos serão oferecidos como Tributo.',
    soul_release: 'Escolha de 1 a 5 cartas em qualquer Cemitério para banir.',
    miracle_dig: 'Escolha exatamente 3 dos seus monstros banidos para devolver ao Cemitério.',
    the_cheerful_coffin: 'Escolha de 1 a 3 monstros da sua mão para descartar.',
    change_of_heart: 'Escolha 1 monstro controlado pelo oponente para controlar até o fim deste turno.',
    soul_exchange: 'Escolha 1 monstro controlado pelo oponente para usar como tributo neste turno.',
    de_spell: 'Escolha 1 Magia com a face para cima ou 1 Magia/Armadilha colocada. Cartas colocadas serão reveladas pelo efeito.',
    sword_of_dark_destruction: 'Escolha um monstro DARK com a face para cima para equipar.',
    salamandra: 'Escolha um monstro FOGO com a face para cima para equipar.',
    acid_trap_hole: 'Escolha um monstro em Defesa com a face para baixo.',
    axe_of_despair: 'Escolha um monstro com a face para cima para equipar Axe of Despair (+1000 ATK).',
    megamorph: 'Escolha um monstro com a face para cima para equipar Megamorph.',
    black_pendant: 'Escolha um monstro com a face para cima para equipar Black Pendant (+500 ATK).',
    horn_of_light: 'Escolha um monstro com a face para cima para equipar Horn of Light (+800 DEF).',
    horn_of_the_unicorn: 'Escolha um monstro com a face para cima para equipar Horn of the Unicorn (+700 ATK/DEF).',
    malevolent_nuzzler: 'Escolha um monstro com a face para cima para equipar Malevolent Nuzzler (+700 ATK).',
    rush_recklessly: 'Escolha 1 monstro com a face para cima para receber +700 ATK até o fim do turno.',
    germ_infection: 'Escolha um monstro com a face para cima para reduzir progressivamente seu ATK, exceto durante Fases de Apoio de monstros Máquina.',
    paralyzing_potion: 'Escolha um monstro com a face para cima; se não for Máquina, ele não poderá atacar.',
    ring_of_magnetism: 'Escolha um monstro seu com a face para cima. Ele perde 500 ATK/DEF e passa a atrair os ataques rivais.',
    stim_pack: 'Escolha um monstro com a face para cima para receber +700 ATK e perder 200 ATK a cada sua Fase de Apoio.',
    castle_walls: 'Escolha 1 monstro com a face para cima para receber +500 DEF até o fim do turno.',
    reinforcements_trap: 'Escolha 1 monstro com a face para cima para receber +500 ATK até o fim do turno.',
    stop_defense: 'Escolha um monstro do oponente em Posição de Defesa.',
    remove_trap: 'Escolha uma Armadilha com a face para cima para destruir.',
    two_pronged_attack: 'Escolha exatamente 2 monstros seus e 1 monstro do oponente.',
    barrel_dragon: 'Escolha 1 monstro controlado pelo oponente para testar com três lançamentos de moeda.',
    catapult_turtle: 'Escolha 1 outro monstro que você controla para oferecer como Tributo e causar metade do ATK dele em dano.',
    exiled_force: 'Escolha um monstro no campo para destruir.',
    beast_fangs: 'Escolha um monstro Besta com a face para cima para equipar.',
    book_of_secret_arts: 'Escolha um monstro Mago com a face para cima para equipar.',
    dark_energy: 'Escolha um monstro Demônio com a face para cima para equipar.',
    dragon_treasure: 'Escolha um monstro Dragão com a face para cima para equipar.',
    electro_whip: 'Escolha um monstro Trovão com a face para cima para equipar.',
    follow_wind: 'Escolha um monstro Besta Alada com a face para cima para equipar.',
    laser_cannon_armor: 'Escolha um monstro Inseto com a face para cima para equipar.',
    legendary_sword: 'Escolha um monstro Guerreiro com a face para cima para equipar.',
    machine_conversion_factory: 'Escolha um monstro Máquina com a face para cima para equipar.',
    mystical_moon: 'Escolha um monstro Besta-Guerreira com a face para cima para equipar.',
    power_of_kaishin: 'Escolha um monstro Aqua com a face para cima para equipar.',
    raise_body_heat: 'Escolha um monstro Dinossauro com a face para cima para equipar.',
    silver_bow_and_arrow: 'Escolha um monstro Fada com a face para cima para equipar.',
    vile_germs: 'Escolha um monstro Planta com a face para cima para equipar.',
    violet_crystal: 'Escolha um monstro Zumbi com a face para cima para equipar.',
    invigoration: 'Escolha um monstro TERRA com a face para cima para equipar.',
    the_inexperienced_spy: 'Escolha uma carta da mão do oponente para olhar em particular.',
    patrol_robo: 'Escolha uma carta colocada com a face para baixo pelo oponente para olhar em particular.',
    blast_juggler: 'Escolha exatamente 2 monstros com a face para cima no campo, cada um com ATK atual de 1000 ou menos.',
    relinquished: 'Escolha 1 monstro controlado pelo oponente para equipar a Relinquished. O monstro equipado será tratado como Magia de Equipamento.',
    snatch_steal: 'Escolha 1 monstro com a face para cima controlado pelo oponente para equipar e assumir o controle.',
    spellbinding_circle: 'Escolha 1 monstro com a face para cima controlado pelo oponente; ele não poderá atacar nem mudar sua posição de batalha.',
    darkness_approaches: 'Escolha 1 monstro com a face para cima no campo para mudar para Defesa com a face para baixo.',
    tailor_of_the_fickle: 'Escolha 1 Card de Equipamento com a face para cima e atualmente equipado a um monstro. Depois, escolha outro alvo correto para transferi-lo.',
    fairys_hand_mirror: 'Escolha outro monstro no campo que seja um alvo apropriado para a Magia do oponente; a Magia será redirecionada para ele.',
    confiscation: 'Confiscation: veja a mão do oponente em particular e escolha 1 carta para descartar no Cemitério dele.',
    graverobber: 'Graverobber: escolha 1 Magia no Cemitério adversário para utilizar neste turno.',
    the_forceful_sentry: 'The Forceful Sentry: veja a mão do oponente em particular e escolha 1 carta para devolver ao Deck dele; o Deck será embaralhado.',
    lady_panther: 'Escolha um monstro seu destruído em batalha neste turno para voltar ao topo do Deck.',
    crimson_sentry: 'Escolha um monstro seu destruído em batalha neste turno para voltar ao fundo do Deck.',
    the_forgiving_maiden: 'Escolha um monstro seu destruído em batalha neste turno para recuperar à mão.',
    return_of_the_doomed: 'Escolha um monstro seu destruído em batalha neste turno para recuperar na Fase Final.'
  };
  return prompts[def?.key] || 'Escolha uma das cartas válidas para resolver este efeito.';
}
function effectTargetCandidates(game, player, def) {
  const candidates = [];
  const add = (owner, zone, slot, card) => {
    if (!owner || !card || (def.sourceInstanceId && card.instanceId === def.sourceInstanceId)) return;
    if (zone === 'monster' && (isPsvUmiImmuneToEffect(game, card, def) || (def.key !== 'share_the_pain' && isObeliskProtectedFromTarget(game, card)))) return;
    const index = zone === 'graveyard' || zone === 'banished' ? slot : undefined;
    const ref = { ownerId: Number(owner.id), zone,
      ...(zone === 'monster' || zone === 'spell' ? { slot } : {}),
      ...(zone === 'graveyard' || zone === 'hand' || zone === 'banished' ? { index: slot } : {}),
      ...(card.instanceId ? { instanceId: card.instanceId } : {}) };
    const privateHandInspection = ['confiscation', 'the_forceful_sentry'].includes(def.key);
    candidates.push({ choiceId: makeChoiceId(game, 'effect-target', candidates.length), ref,
      card: { ...card }, ownerId: Number(owner.id), hidden: (zone === 'hand' && Number(owner.id) !== Number(player.id) && !privateHandInspection) || Boolean(card.faceDown && Number(owner.id) !== Number(player.id)) });
  };
  const normalizedRace = normalizeRace;
  const normalizedAttribute = normalizeAttribute;
  if (def.target === 'lonRevivalJam') {
    for (const candidate of lonRevivalJamCandidates(game,player.id)) add(game.players[candidate.ownerId],'monster',candidate.slot,candidate.card);
  } else if (def.target === 'lonOtherAttacker') {
    for (const candidate of lonOtherAttackerCandidates(game, player.id)) {
      add(game.players[candidate.ownerId],'monster',candidate.ref.slot,candidate.card);
    }
  } else if (def.target === 'lonOpponentSentSpell') {
    player.graveyard.forEach((card,index) => {
      if (isSpellCardOnly(card) && Number(card.lonOpponentSpellSentTurn) === Number(game.turn)
        && card.lonOpponentSpellSentTurn != null) add(player,'graveyard',index,card);
    });
  } else if (def.target === 'psvShiftTarget') {
    candidates.push(...psvShiftCandidates(game,player.id));
  } else if (def.target === 'tailorEquipCard') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.spells.forEach((card, slot) => {
        if (!card || card.faceDown || !card.activated || !card.equippedToInstanceId || !getEffectDefinition(card)?.equip) return;
        const equippedMonster = findMonsterByInstanceId(game, card.equippedToInstanceId);
        if (!equippedMonster || equippedMonster.card.faceDown) return;
        add(owner, 'spell', slot, card);
      });
    }
  } else if (def.target === 'fairyHandMirrorTarget') {
    candidates.push(...fairyHandMirrorTargetCandidates(game, player.id));
  } else if (def.target === 'patrolRoboTarget') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.field.monsters.forEach((card, slot) => {
      if (card && card.faceDown && Number(card.ownerId ?? rival.id) === Number(rival.id)) add(rival, 'monster', slot, card);
    });
    rival.field.spells.forEach((card, slot) => {
      if (card && card.faceDown && Number(card.ownerId ?? rival.id) === Number(rival.id)) add(rival, 'spell', slot, card);
    });
    const fieldSpell = rival.field.fieldSpell;
    if (fieldSpell && fieldSpell.faceDown && Number(fieldSpell.ownerId ?? rival.id) === Number(rival.id)) add(rival, 'fieldSpell', -1, fieldSpell);
  } else if (def.target === 'opponentGraveyardSpell') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.graveyard.forEach((card, index) => { if (isSpellCardOnly(card)) add(rival, 'graveyard', index, card); });
  } else if (def.target === 'opponentHandCard') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.hand.forEach((card, index) => { if (card) add(rival, 'hand', index, card); });
  } else if (def.target === 'opponentMonster') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.field.monsters.forEach((card, slot) => {
      if (!card || !isMonster(card) || isDragonProtectedByLordOfD(game, card, player.id)) return;
      if (['snatch_steal', 'spellbinding_circle'].includes(def.key) && card.faceDown) return;
      if (def.key === 'ring_of_destruction' && (card.faceDown || Number(card.atk || 0) > Number(rival.lifePoints || 0))) return;
      add(rival, 'monster', slot, card);
    });
  } else if (def.target === 'ownMonster') {
    player.field.monsters.forEach((card, slot) => {
      if (!card || !isMonster(card) || card.instanceId === def.sourceInstanceId) return;
      if (def.key === 'monster_recovery' && Number(card.ownerId ?? player.id) !== Number(player.id)) return;
      if (def.key === 'cocoon_of_evolution' && (card.faceDown || normalizeEffectText(card.name) !== 'petit moth')) return;
      add(player, 'monster', slot, card);
    });
  } else if (def.target === 'faceUpSpell') {
    for (const id of game.playerOrder) {
      const owner=game.players[id];
      owner.field.spells.forEach((card,slot)=>{
        if (card && !card.faceDown && isSpellCardOnly(card) && card.instanceId !== def.sourceInstanceId)
          add(owner,'spell',slot,card);
      });
      if (owner.field.fieldSpell && !owner.field.fieldSpell.faceDown && isSpellCardOnly(owner.field.fieldSpell)
        && owner.field.fieldSpell.instanceId !== def.sourceInstanceId)
        add(owner,'fieldSpell',-1,owner.field.fieldSpell);
    }
  } else if (def.target === 'opponentSpellTrap') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.field.spells.forEach((card, slot) => { if (card && isSpellOrTrap(card)) add(rival, 'spell', slot, card); });
    if (rival.field.fieldSpell && isSpellOrTrap(rival.field.fieldSpell)) add(rival, 'fieldSpell', -1, rival.field.fieldSpell);
  } else if (def.target === 'fusionMonster') {
    for (const id of game.playerOrder) {
      const holder=game.players[id];
      holder.field.monsters.forEach((card,slot)=>{
        if (card && !card.faceDown && isFusionMonster(card) && !isDragonProtectedByLordOfD(game,card,player.id))
          add(holder,'monster',slot,card);
      });
    }
  } else if (def.target === 'monster' || def.target === 'anyMonster' || def.target === 'twoProngedAttack') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.monsters.forEach((card, slot) => {
        if (!card || (def.target === 'monster' && (card.faceDown || !isMonster(card))) ||
            (def.target === 'anyMonster' && !isMonster(card)) || (def.target === 'twoProngedAttack' && !isMonster(card))) return;
        if (def.key === 'nobleman_of_crossout' && !card.faceDown) return;
        if (!['fissure', 'smashing_ground'].includes(def.key) && isDragonProtectedByLordOfD(game, card, player.id)) return;
        if (def.equip) {
          const equipData = EQUIP_SPELL_EFFECTS[def.key];
          const compatible = Boolean(equipData?.any) || (def.attribute ? normalizedAttribute(card.attribute) === normalizedAttribute(def.attribute) : normalizedRace(card.race) === normalizedRace(def.race));
          if (!compatible || (equipData?.ownSideOnly && Number(owner.id) !== Number(player.id))) return;
          if (equipData?.equipOnlyToName && normalizeEffectText(card.name) !== normalizeEffectText(equipData.equipOnlyToName)) return;
        }
        add(owner, 'monster', slot, card);
      });
    }
  } else if (def.target === 'faceDownDefenseMonster') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.monsters.forEach((card, slot) => {
        if (card && isMonster(card) && card.faceDown && card.position === 'defense') add(owner, 'monster', slot, card);
      });
    }
  } else if (def.target === 'opponentDefenseMonster') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.field.monsters.forEach((card, slot) => {
      if (card && (card.position || 'attack') === 'defense') add(rival, 'monster', slot, card);
    });
  } else if (def.target === 'opponentAttackMonster') {
    const rival = game.players[opponentIdFor(game, player.id)];
    rival.field.monsters.forEach((card, slot) => {
      if (card && isMonster(card) && !card.faceDown && (card.position || 'attack') === 'attack'
        && !isDragonProtectedByLordOfD(game, card, player.id)) add(rival, 'monster', slot, card);
    });
  } else if (def.target === 'shareThePain') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.monsters.forEach((card, slot) => { if (card && isMonster(card)) add(owner, 'monster', slot, card); });
    }
  } else if (def.target === 'ownBanishedMonstersTriple') {
    player.banished.forEach((card,index) => {
      if (card && isMonster(card) && Number(card.ownerId ?? player.id) === Number(player.id)) add(player,'banished',index,card);
    });
  } else if (def.target === 'graveyardMonsterMulti') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.graveyard.forEach((card, index) => { if (card && isMonster(card)) add(owner, 'graveyard', index, card); });
    }
  } else if (def.target === 'graveyardCardMulti') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.graveyard.forEach((card, index) => { if (card) add(owner, 'graveyard', index, card); });
    }
  } else if (def.target === 'handMonsterMulti') {
    player.hand.forEach((card, index) => { if (card && isMonster(card)) add(player, 'hand', index, card); });
  } else if (def.target === 'blastJugglerTargets') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.monsters.forEach((card, slot) => {
        if (!card || !isMonster(card) || card.faceDown || effectiveMonsterStats(game, card).atk > 1000) return;
        add(owner, 'monster', slot, card);
      });
    }
  } else if (def.target === 'setSpellTrap') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.spells.forEach((card, slot) => { if (card?.faceDown && card.instanceId !== def.sourceInstanceId) add(owner, 'spell', slot, card); });
    }
  } else if (def.target === 'deSpellTarget') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.spells.forEach((card, slot) => {
        if (!card || card.instanceId === def.sourceInstanceId || !(card.faceDown || isSpellCardOnly(card))) return;
        add(owner, 'spell', slot, card);
      });
      const fieldSpell = owner.field.fieldSpell;
      if (fieldSpell && fieldSpell.instanceId !== def.sourceInstanceId && isSpellCardOnly(fieldSpell)) add(owner, 'fieldSpell', -1, fieldSpell);
    }
  } else if (def.target === 'spellTrap' || def.target === 'faceUpTrap') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.spells.forEach((card, slot) => {
        if (!card || card.instanceId === def.sourceInstanceId) return;
        if (def.target === 'faceUpTrap' && (!/trap/i.test(String(card.type || '')) || card.faceDown)) return;
        add(owner, 'spell', slot, card);
      });
      if (def.target === 'spellTrap' && owner.field.fieldSpell && owner.field.fieldSpell.instanceId !== def.sourceInstanceId) {
        add(owner, 'fieldSpell', -1, owner.field.fieldSpell);
      }
    }
  } else if (def.target === 'ownBattleDestroyedMonster') {
    player.graveyard.forEach((card,index) => {
      if (lonBattleDestroyedInOwnGraveyard(game, player, card)) add(player, 'graveyard', index, card);
    });
  } else if (def.target === 'graveyardMonster') {
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      if (['call_of_the_haunted', 'premature_burial'].includes(def.key) && Number(owner.id) !== Number(player.id)) continue;
      owner.graveyard.forEach((card, index) => {
        if (!isMonster(card) || !canReviveFromGraveyard(card)) return;
        add(owner, 'graveyard', index, card);
      });
    }
  }
  return candidates;
}
function openEffectTargetChoice(game, player, card, def, candidates, action, asChainResponse = false) {
  if (!Array.isArray(candidates) || !candidates.length) return false;
  const multi = ['ownBanishedMonstersTriple','twoProngedAttack', 'shareThePain', 'graveyardMonsterMulti', 'graveyardCardMulti', 'handMonsterMulti', 'blastJugglerTargets'].includes(def.target);
  const ownCount = candidates.filter(candidate => Number(candidate.ownerId) === Number(player.id)).length;
  const opponentCount = candidates.length - ownCount;
  if (def.target === 'twoProngedAttack' && (ownCount < 2 || opponentCount < 1)) return false;
  if (def.target === 'shareThePain' && (ownCount < 1 || opponentCount < 1)) return false;
  const type = multi ? 'effect_multi_target' : 'effect_target';
  const resumeAction = { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
    ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }),
    ...(action.costCardRef ? { costCardRef: action.costCardRef } : {}),
    ...(action.psvMode ? { psvMode: action.psvMode } : {}) };
  const minSelect = def.target === 'ownBanishedMonstersTriple' ? 3 : def.target === 'twoProngedAttack' ? 3 : def.target === 'blastJugglerTargets' ? 2 : 1;
  const maxSelect = def.target === 'ownBanishedMonstersTriple' ? 3 : def.target === 'twoProngedAttack' ? 3 : def.target === 'blastJugglerTargets' ? 2 : def.target === 'shareThePain' ? 2 : ['graveyardMonsterMulti', 'graveyardCardMulti'].includes(def.target) ? 5 : def.target === 'handMonsterMulti' ? 3 : 1;
  game.pendingChoice = { id: makeChoiceId(game, type, candidates.length), type, playerId: Number(player.id),
    sourceCard: { ...card }, effectKey: def.key, prompt: targetPrompt(def), minSelect, maxSelect,
    resumeAction, candidates };
  game.log.push({ eventType: 'EFFECT_TARGET_CHOICE', playerId: Number(player.id), cardId: Number(card.id), cardName: card.name,
    message: `${card.name}: ${player.username} deve escolher ${multi ? 'os alvos do efeito' : 'um alvo válido'} no painel de cartas.` });
  return true;
}
function openEffectCostChoice(game, player, sourceCard, candidates, prompt, resumeAction, filterKey) {
  if (!Array.isArray(candidates) || !candidates.length) return false;
  game.pendingChoice = {
    id: makeChoiceId(game, 'effect-cost-choice', candidates.length), type: 'effect_cost_choice', playerId: Number(player.id),
    sourceCard: { ...sourceCard }, effectKey: filterKey, prompt, resumeAction,
    candidates: candidates.map((entry, index) => ({
      choiceId: makeChoiceId(game, 'effect-cost-choice-candidate', index),
      ref: entry.ref || { ownerId: Number(player.id), zone: entry.zone, ...(entry.index !== undefined ? { index: entry.index } : {}), ...(entry.card?.instanceId ? { instanceId: entry.card.instanceId } : {}) },
      card: { ...(entry.card || entry) }, ownerId: Number(entry.ownerId || player.id), hidden: false
    }))
  };
  game.log.push({ eventType: 'EFFECT_COST_CHOICE', playerId: Number(player.id), cardId: Number(sourceCard.id), cardName: sourceCard.name,
    message: `${sourceCard.name}: ${player.username} deve escolher a carta que será descartada como custo.` });
  return true;
}

function openEffectMultiChoice(game, player, sourceCard, effectKey, candidates, prompt, minSelect, maxSelect, filterKey, resumeAction = null) {
  if (!Array.isArray(candidates) || candidates.length < minSelect) return false;
  const mapped = candidates.map((entry, index) => ({
    choiceId: makeChoiceId(game, `effect-choice-${effectKey}`, index),
    ref: entry.ref || { ownerId: Number(entry.ownerId || player.id), zone: entry.zone, ...(entry.slot !== undefined ? { slot: entry.slot } : {}), ...(entry.index !== undefined ? { index: entry.index } : {}), ...(entry.card?.instanceId ? { instanceId: entry.card.instanceId } : {}) },
    card: { ...(entry.card || entry) }, ownerId: Number(entry.ownerId || player.id), hidden: false
  }));
  game.pendingChoice = { id: makeChoiceId(game, 'effect-multi-choice', mapped.length), type: 'effect_multi_choice', playerId: Number(player.id),
    sourceCard: { ...sourceCard }, effectKey, filterKey, prompt, minSelect, maxSelect,
    ...(resumeAction ? { resumeAction: { ...resumeAction } } : {}), candidates: mapped };
  game.log.push({ eventType: 'EFFECT_CARD_CHOICE', playerId: Number(player.id), cardId: Number(sourceCard.id), cardName: sourceCard.name,
    message: `${sourceCard.name}: ${player.username} deve selecionar ${minSelect === maxSelect ? String(minSelect) : `até ${maxSelect}`} carta(s) no painel.` });
  return true;
}

function resolveClassicGraveyardTrigger(game, trigger) {
  const card = trigger?.card;
  const owner = game.players[Number(trigger?.ownerId)];
  const id = Number(card?.id);
  if (![26202165, 78010363].includes(id) || !owner) return;
  const isSangan = id === 26202165;
  const candidates = owner.deck.filter(candidate => isMonster(candidate) && Number(isSangan ? candidate.atk : candidate.def) <= 1500);
  if (!candidates.length) {
    game.log.push({ message: `${card.name}: não havia monstro elegível no Deck para adicionar à mão.` });
    return;
  }
  openDeckSearchChoice(game, owner, card, candidates, isSangan ? 'sangan' : 'witch_of_the_black_forest',
    isSangan ? 'Escolha 1 monstro com 1500 ATK ou menos para adicionar à mão.' : 'Escolha 1 monstro com 1500 DEF ou menos para adicionar à mão.', true);
}
function queueFlipEffectTrigger(game, card, controller) {
  if (!game || !card || !controller) return;
  const def = getEffectDefinition(card);
  if (['ameba', 'griggle'].includes(def?.key)) delete card.spellRulerControlShiftEffectUsed;
  if (def?.key === 'jigen_bakudan') {
    if (!isSkillDrainActive(game)) {
      card.jigenBakudanArmed = true;
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: foi revelado. Na sua próxima Fase de Preparação, você poderá oferecê-lo como Tributo para destruir os outros monstros que controla e causar metade do ATK original total como dano.` });
    }
    return;
  }
  if (!def || !def.triggerOnly) return;
  // Spear Cretin não ativa ao virar; a condição do seu efeito de Cemitério
  // é simplesmente ter sido virado para cima antes de ser enviado ao Cemitério.
  if (def.key === 'spear_cretin') {
    card.spearCretinWasFlipped = true;
    return;
  }
  if (def.timing !== 'flip') return;
  game.pendingTriggers ||= [];
  // Evita duplicar o mesmo evento se várias cartas revelarem o monstro na mesma resolução.
  if (game.pendingTriggers.some(trigger => trigger?.type === 'flip' && trigger.card?.instanceId && trigger.card.instanceId === card.instanceId)) return;
  game.pendingTriggers.push({ type: 'flip', card: { ...card }, ownerId: Number(controller.id) });
}
function queuePositionChangeEffect(game, card, controller, fromPosition, toPosition) {
  if (!game || !card || !controller || card.faceDown || isSkillDrainActive(game)) return;
  const def = getEffectDefinition(card);
  if (!def || !['crass_clown', 'dream_clown', 'tainted_wisdom'].includes(def.key)) return;
  const from = fromPosition || 'attack';
  const to = toPosition || 'attack';
  const matches = (def.key === 'crass_clown' && from === 'defense' && to === 'attack')
    || (['dream_clown', 'tainted_wisdom'].includes(def.key) && from === 'attack' && to === 'defense');
  if (!matches) return;
  game.pendingTriggers ||= [];
  game.pendingTriggers.push({ type: 'position_change', effectKey: def.key, card: { ...card },
    ownerId: Number(controller.id), fromPosition: from, toPosition: to });
}
function queuePuppeteerSummonTrigger(game, summonedCard, summonMethod) {
  if (!summonedCard || summonedCard.faceDown || !['normal', 'flip'].includes(summonMethod)) return;
  game.pendingTriggers ||= [];
  const playerId = Number(game.activePlayerId);
  game.pendingTriggers.push({ type: 'classic_normal_or_flip_summon', playerId,
    instanceId: summonedCard.instanceId, summonMethod, cardName: summonedCard.name });
  const effectKey = getEffectDefinition(summonedCard)?.key;
  if (effectKey === 'dragon_seeker') {
    game.pendingTriggers.push({ type: 'tp2_dragon_seeker', playerId,
      card: { ...summonedCard }, summonMethod });
  }
  if (['senju_of_the_thousand_hands', 'sonic_bird'].includes(effectKey)) {
    game.pendingTriggers.push({ type: 'spell_ruler_ritual_search', effectKey, playerId,
      instanceId: summonedCard.instanceId, card: { ...summonedCard }, summonMethod });
  }
}

function resolveDragonSeekerSummonTrigger(game, trigger) {
  const player = game.players[Number(trigger.playerId)];
  if (!player || isSkillDrainActive(game)) return;
  const candidates = [];
  for (const id of game.playerOrder) {
    const owner = game.players[id];
    owner.field.monsters.forEach((item, slot) => {
      if (!item || item.faceDown || psvEffectiveMonsterRace(game, item) !== 'dragon'
        || isDragonProtectedByLordOfD(game, item, player.id)) return;
      candidates.push({ choiceId: makeChoiceId(game, 'tp2-dragon', candidates.length),
        card: { ...item }, ownerId: Number(owner.id),
        ref: { ownerId: Number(owner.id), zone: 'monster', slot,
          ...(item.instanceId ? { instanceId: item.instanceId } : {}) } });
    });
  }
  if (!candidates.length) {
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(trigger.card.id), cardName: trigger.card.name,
      message: `${trigger.card.name}: nenhum Dragão face-up elegível no campo.` });
    return;
  }
  game.pendingChoice = { id: makeChoiceId(game, 'tp2-dragon-choice', candidates.length),
    type: 'tp2_dragon_seeker_target', effectKey: 'dragon_seeker', playerId: Number(player.id),
    sourceCard: { ...trigger.card }, prompt: 'Dragon Seeker: escolha 1 monstro Dragão com a face para cima para destruir.', candidates };
}

function flipEffectCandidates(game, controller, effectKey) {
  const candidates = [];
  const push = (owner, zone, slot, card, fieldZone = false) => {
    if (!card) return;
    candidates.push({
      choiceId: makeChoiceId(game, 'flip-target', candidates.length),
      card, ownerId: Number(owner.id), ref: { ownerId: Number(owner.id), zone, ...(zone === 'fieldSpell' ? {} : zone === 'graveyard' ? { index: slot } : { slot }), ...(card.instanceId ? { instanceId: card.instanceId } : {}) },
      fieldZone
    });
  };
  if (effectKey === 'bite_shoes') {
    // Pode escolher qualquer monstro face-up (inclusive a própria Bite Shoes).
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.monsters.forEach((card, slot) => {
        if (card && !card.faceDown && !isDragonProtectedByLordOfD(game, card, controller.id)) push(owner, 'monster', slot, card);
      });
    }
  } else if (effectKey === 'bombardment_beetle') {
    const rival = game.players[Number(opponentIdFor(game, controller.id))];
    rival?.field.monsters.forEach((card, slot) => {
      if (card && card.faceDown && card.position === 'defense') push(rival, 'monster', slot, card);
    });
  } else if (effectKey === 'invader_of_the_throne') {
    const rival = game.players[Number(opponentIdFor(game, controller.id))];
    rival?.field.monsters.forEach((card, slot) => {
      if (card && isMonster(card)) push(rival, 'monster', slot, card);
    });
  } else if (effectKey === 'mask_of_darkness') {
    controller.graveyard.forEach((card, index) => {
      if (card && /trap|armadilha/i.test(String(card.type || ''))) push(controller, 'graveyard', index, card);
    });
  } else if (effectKey === 'magician_of_faith') {
    controller.graveyard.forEach((card, index) => {
      if (card && /spell|magia/i.test(String(card.type || '')) && !/trap|armadilha/i.test(String(card.type || ''))) push(controller, 'graveyard', index, card);
    });
  } else if (['man_eater_bug', 'hane_hane', 'penguin_soldier'].includes(effectKey)) {
    for (const ownerId of game.playerOrder) {
      const owner = game.players[ownerId];
      owner.field.monsters.forEach((card, slot) => {
        if (card && !isDragonProtectedByLordOfD(game, card, controller.id)) push(owner, 'monster', slot, card);
      });
    }
  } else {
    const trapOnly = effectKey === 'reaper_of_the_cards';
    for (const ownerId of game.playerOrder) {
      const owner = game.players[ownerId];
      owner.field.spells.forEach((card, slot) => {
        // Trap Master inspects Set cards: the real type is not known to the selecting player until resolution.
        if (card && (!trapOnly || card.faceDown || /trap/i.test(String(card.type || '')))) push(owner, 'spell', slot, card);
      });
      const fieldSpell = owner.field.fieldSpell;
      if (fieldSpell && (!trapOnly || fieldSpell.faceDown || /trap/i.test(String(fieldSpell.type || '')))) push(owner, 'fieldSpell', -1, fieldSpell, true);
    }
  }
  return candidates;
}
function showPrivateCardReveal(game, player, sourceCard, subtitle, cards) {
  const startedAt = Date.now();
  const revealId = `${game.duelId}-${game.turn}-${startedAt}-${game.log.length}-private`;
  game.pendingPrivateCardReveal = {
    id: revealId,
    playerId: Number(player.id),
    cardName: sourceCard?.name || 'Cartas reveladas',
    kicker: 'REVELAÇÃO PRIVADA',
    subtitle: String(subtitle || 'Estas cartas ficam visíveis apenas para você por 3 segundos.'),
    cards: (Array.isArray(cards) ? cards : []).map(item => ({
      id: item?.id ?? null,
      name: item?.name || 'Carta',
      type: item?.type || '',
      imageUrl: item?.imageUrl || null,
      ownerId: item?.ownerId == null ? null : Number(item.ownerId),
      ownerName: item?.ownerName || '',
      zoneLabel: item?.zoneLabel || ''
    })),
    startedAt,
    expiresAt: startedAt + PRIVATE_CARD_REVEAL_DURATION_MS
  };
}

function resolvePositionChangeEffect(game, trigger) {
  const card = trigger?.card;
  const controller = game.players[Number(trigger?.ownerId)];
  const def = effectByKey(trigger?.effectKey);
  if (!card || !controller || !def || isSkillDrainActive(game)) return;
  const sourceOnField = controller.field.monsters.find(item => item && item.instanceId === card.instanceId && !item.faceDown);
  if (!sourceOnField) return;
  if (def.key === 'tainted_wisdom') {
    shuffle(controller.deck);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: embaralhou o Deck de ${controller.username} ao mudar de Ataque para Defesa.` });
    return;
  }
  const rival = game.players[Number(opponentIdFor(game, controller.id))];
  const candidates = rival.field.monsters.map((target, slot) => ({ target, slot }))
    .filter(entry => entry.target && isMonster(entry.target) && !isDragonProtectedByLordOfD(game, entry.target, controller.id))
    .map((entry, index) => ({ choiceId: makeChoiceId(game, 'position-effect-target', index), card: { ...entry.target },
      ownerId: Number(rival.id), hidden: Boolean(entry.target.faceDown),
      ref: { ownerId: Number(rival.id), zone: 'monster', slot: entry.slot, ...(entry.target.instanceId ? { instanceId: entry.target.instanceId } : {}) } }));
  if (!candidates.length) {
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: seu efeito de mudança de posição foi ativado, mas o oponente não controla monstros válidos.` });
    return;
  }
  game.pendingChoice = { id: makeChoiceId(game, 'position-effect-target', candidates.length), type: 'position_effect_target',
    playerId: Number(controller.id), sourceCard: { ...card }, effectKey: def.key,
    prompt: def.key === 'crass_clown' ? 'Crass Clown: escolha 1 monstro do oponente para devolver à mão.'
      : 'Dream Clown: escolha 1 monstro do oponente para destruir.', candidates };
  game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
    message: `${card.name}: o efeito de mudança de posição foi ativado; ${controller.username} deve escolher um monstro do oponente.` });
}

// Cyber Jar: cada duelista escolhe a posição dos próprios monstros revelados.
// O texto permite especificamente Ataque aberto OU Defesa com a face para baixo.
function openNextCyberJarPositionChoice(game) {
  const state = game.pendingCyberJar;
  if (!state) return false;
  while (state.queue.length) {
    const entry = state.queue[0];
    const player = game.players[Number(entry.playerId)];
    if (!player || firstPsvFreeZone(game, player) < 0) {
      if (player) player.hand.push({...entry.card, faceDown:false});
      state.queue.shift();
      continue;
    }
    const card = { ...entry.card };
    game.pendingChoice = {
      id: makeChoiceId(game, 'cyber-jar-position', game.log.length + state.queue.length),
      type: 'cyber_jar_position', playerId: Number(player.id), sourceCard: { ...state.sourceCard },
      prompt: `Cyber Jar: escolha Ataque (face para cima) ou Defesa (face para baixo) para ${card.name}.`,
      candidates: [
        {choiceId:'attack', option:'attack', label:'ATAQUE · Face para cima', card, ownerId:Number(player.id)},
        {choiceId:'defense', option:'defense', label:'DEFESA · Face para baixo', card, ownerId:Number(player.id)}
      ]
    };
    game.log.push({eventType:'SPECIAL_SUMMON_POSITION_CHOICE', playerId:Number(player.id),
      cardName:'Cyber Jar', message:`Cyber Jar: ${player.username} está escolhendo a posição de um monstro revelado.`});
    return true;
  }
  game.pendingCyberJar = null;
  return false;
}
function resolveCyberJarFlipEffect(game, controller, card) {
  const destructionTargets = [];
  for (const ownerId of game.playerOrder) {
    const owner = game.players[ownerId];
    for (let slot = owner.field.monsters.length - 1; slot >= 0; slot--) {
      if (owner.field.monsters[slot]) destructionTargets.push({playerId:Number(owner.id),slot});
    }
  }
  sendFieldMonstersToDestinationAsBatch(game, destructionTargets, 'graveyard');
  const queue = [];
  const summaries = [];
  // A revelação é realizada para os dois duelistas antes de qualquer escolha
  // e os monstros elegíveis permanecem reservados até a Invocação.
  for (const ownerId of game.playerOrder) {
    const owner = game.players[ownerId];
    const revealed = [];
    while (revealed.length < 5 && owner.deck.length) revealed.push(owner.deck.pop());
    let eligible = 0, kept = 0;
    for (const revealedCard of revealed) {
      const canSummon = isMainDeckNormalSummon(revealedCard)
        && !getEffectDefinition(revealedCard)?.flipSummonOnly
        && (!isToonMonster(revealedCard) || revealedCard.properlySummoned === true)
        && Number(revealedCard.level) >= 1 && Number(revealedCard.level) <= 4;
      if (canSummon) { queue.push({playerId:Number(owner.id),card:revealedCard}); eligible++; }
      else { owner.hand.push({...revealedCard,faceDown:false}); kept++; }
    }
    summaries.push(`${owner.username}: revelou ${revealed.length}, ${eligible} monstro(s) aguardando posição, ${kept} carta(s) para a mão`);
  }
  game.log.push({eventType:'FLIP_EFFECT',playerId:Number(controller.id),cardId:Number(card.id),cardName:card.name,
    message:`Cyber Jar: destruiu ${destructionTargets.length} monstro(s); ${summaries.join(' · ')}.`});
  if (queue.length) {
    game.pendingCyberJar = {sourceCard:{...card},queue};
    openNextCyberJarPositionChoice(game);
  }
}

// PSV-040: o número de cartas a escavar conta somente MONSTROS enviados
// aos respectivos Decks Principais (nunca Fusões/Deck Extra ou Tokens).
// Todo retorno ao Deck passa pela limpeza central de vínculos e Equipamentos.
function resolvePsvMorphingJar2FlipEffect(game, controller, source) {
  const returnedToMain = new Map(game.playerOrder.map(id => [Number(id), 0]));
  const occupied = [];
  for (const id of game.playerOrder) {
    const field = game.players[id].field.monsters;
    for (let slot = 0; slot < field.length; slot++) if (field[slot]) occupied.push({ playerId:Number(id), slot });
  }
  for (const {playerId, slot} of occupied) {
    const controlled = game.players[playerId].field.monsters[slot];
    if (!controlled) continue;
    const owner = game.players[Number(controlled.ownerId)] || game.players[playerId];
    const type = String(controlled.type || '').toLowerCase();
    const token = /token/.test(type);
    const extraDeck = /(fusion|synchro|xyz|link) monster/.test(type);
    const returned = sendFieldMonsterToDestination(game, playerId, slot, 'deck', { destroyed:false });
    if (!returned) continue;
    const index = owner.deck.findIndex(item => item.instanceId === controlled.instanceId);
    if (token || extraDeck) {
      if (index >= 0) {
        const [removed] = owner.deck.splice(index, 1);
        if (extraDeck) { owner.extraDeck ||= []; owner.extraDeck.push(removed); }
      }
    } else if (index >= 0) returnedToMain.set(Number(owner.id), Number(returnedToMain.get(Number(owner.id)) || 0) + 1);
  }
  for (const id of game.playerOrder) shuffle(game.players[id].deck);
  const results = [];
  // Primeiro escavar ambos os Decks; depois Invocar/mandar ao Cemitério.
  const excavatedByPlayer = new Map();
  for (const id of game.playerOrder) {
    const player = game.players[id];
    const required = Number(returnedToMain.get(Number(id)) || 0);
    const cards = [];
    let monsterCount = 0;
    while (monsterCount < required && player.deck.length) {
      const found = player.deck.pop();
      cards.push(found);
      if (isMonster(found)) monsterCount++;
    }
    excavatedByPlayer.set(Number(id), cards);
  }
  for (const id of game.playerOrder) {
    const player = game.players[id];
    const cards = excavatedByPlayer.get(Number(id));
    const summoned = [], sent = [];
    for (const revealed of cards) {
      const canSummon = isMonster(revealed) && isMainDeckNormalSummon(revealed)
        && !getEffectDefinition(revealed)?.flipSummonOnly
        && (!isToonMonster(revealed) || revealed.properlySummoned === true)
        && Number(revealed.level) >= 1 && Number(revealed.level) <= 4;
      const slot = canSummon ? firstPsvFreeZone(game, player) : -1;
      if (slot >= 0) {
        const monster = makeSummonedMonster(revealed, player, 'defense', 'special');
        monster.faceDown = !isPsvLightInterventionActive(game);
        player.field.monsters[slot] = monster;
        summoned.push(revealed.name);
      } else {
        moveCardToGraveyard(game, game.players[Number(revealed.ownerId)] || player, revealed,
          {fromZone:'deck', effectControllerId:Number(controller.id), byCardEffect:true});
        sent.push(revealed.name);
      }
    }
    results.push(`${player.username}: ${returnedToMain.get(Number(id))} devolvido(s), ${cards.length} escavada(s), ${summoned.length} Invocado(s), ${sent.length} enviado(s) ao Cemitério`);
  }
  game.log.push({ eventType:'FLIP_EFFECT', playerId:Number(controller.id), cardId:Number(source.id), cardName:source.name,
    message:`${source.name}: ${results.join(' · ')}.` });
  checkExodiaWinCondition(game);
}

function resolveHiroShadowScoutFlipEffect(game, controller, card) {
  const opponent = game.players[Number(opponentIdFor(game, controller.id))];
  if (!opponent) return;
  const revealed = [];
  while (revealed.length < 3 && opponent.deck.length) revealed.push(opponent.deck.pop());
  const discarded = [];
  const kept = [];
  for (const drawnCard of revealed) {
    if (isSpellCardOnly(drawnCard)) {
      moveCardToGraveyard(game, game.players[Number(drawnCard.ownerId)] || opponent, drawnCard, { ownerId: Number(drawnCard.ownerId ?? opponent.id) });
      discarded.push(drawnCard.name || 'Magia');
    } else {
      opponent.hand.push({ ...drawnCard, faceDown: false });
      kept.push(drawnCard.name || 'Carta');
    }
  }
  game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
    message: `${card.name}: ${opponent.username} comprou ${revealed.length} carta(s) e ambos revelaram: [${revealed.map(item => item.name || 'Carta').join(', ') || 'nenhuma'}]. Magias enviadas ao Cemitério: [${discarded.join(', ') || 'nenhuma'}]. Demais cartas permaneceram na mão: [${kept.join(', ') || 'nenhuma'}].` });
  checkExodiaWinCondition(game);
}

function resolveWeatherReportFlipEffect(game, controller, card) {
  const opponent = game.players[Number(opponentIdFor(game, controller.id))];
  if (!opponent) return;
  let destroyed = 0;
  for (let slot = opponent.field.spells.length - 1; slot >= 0; slot--) {
    const item = opponent.field.spells[slot];
    if (!item || item.faceDown || getEffectDefinition(item)?.key !== 'swords_of_revealing_light') continue;
    if (sendFieldSpellToGraveyard(game, opponent.id, slot)) destroyed++;
  }
  if (destroyed > 0) {
    const battleTurn = Number(game.activePlayerId) === Number(controller.id) ? Number(game.turn) : Number(game.turn) + 1;
    game.extraBattlePhase = { playerId: Number(controller.id), turn: battleTurn, used: false, sourceCard: { id: card.id, name: card.name } };
  }
  game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
    message: `${card.name}: destruiu ${destroyed} Espada(s) da Luz Reveladora face-up do oponente.${destroyed ? ` ${controller.username} poderá realizar uma segunda Fase de Batalha no ${Number(game.activePlayerId) === Number(controller.id) ? 'turno atual' : 'próximo turno'}.` : ' Como nenhuma foi destruída, não foi concedida outra Fase de Batalha.'}` });
}

function continueSpearCretinResolution(game) {
  const state = game.pendingSpearCretinResolution;
  if (!state) return;
  while (state.cursor < state.playerIds.length) {
    const playerId = Number(state.playerIds[state.cursor++]);
    const player = game.players[playerId];
    if (!player) continue;
    const freeSlot = firstPsvFreeZone(game, player) >= 0;
    const candidates = player.graveyard.filter(canReviveFromGraveyard);
    if (!freeSlot || !candidates.length) {
      game.log.push({ message: `Spear Cretin: ${player.username} não tinha monstro elegível no próprio Cemitério ou Zona de Monstros livre; não Invocou.` });
      continue;
    }
    const mapped = candidates.map((candidate, index) => ({
      choiceId: makeChoiceId(game, 'spear-cretin-target', index), card: { ...candidate }, ownerId: Number(player.id), hidden: false,
      ref: { ownerId: Number(player.id), zone: 'graveyard', index: player.graveyard.findIndex(item => item?.instanceId === candidate.instanceId), ...(candidate.instanceId ? { instanceId: candidate.instanceId } : {}) }
    }));
    game.pendingChoice = { id: makeChoiceId(game, 'spear-cretin-target', mapped.length), type: 'spear_cretin_target',
      playerId: Number(player.id), sourceCard: { ...state.sourceCard }, effectKey: 'spear_cretin',
      prompt: `Spear Cretin: escolha 1 monstro do seu Cemitério para Invocar por Invocação-Especial em Defesa com a face para ${isPsvLightInterventionActive(game) ? 'cima (Light of Intervention)' : 'baixo'}.`, candidates: mapped };
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardId: Number(state.sourceCard.id), cardName: state.sourceCard.name,
      message: `Spear Cretin: ${player.username} deve escolher 1 monstro do próprio Cemitério para Invocar por Invocação-Especial.` });
    return;
  }
  game.pendingSpearCretinResolution = null;
  if (game.pendingResolution) resumePendingChainResolution(game);
  else resolvePendingTriggers(game);
}

function queueSpearCretinGraveyardTrigger(game, card, owner) {
  if (!game || !card || !owner || getEffectDefinition(card)?.key !== 'spear_cretin' || !card.spearCretinWasFlipped) return;
  game.pendingTriggers ||= [];
  game.pendingTriggers.push({ type: 'spear_cretin', card: { ...card }, ownerId: Number(owner.id) });
}

function resolveSpearCretinGraveyardTrigger(game, trigger) {
  const sourceCard = trigger?.card;
  if (!sourceCard) return;
  const activeId = Number(game.activePlayerId);
  const playerIds = [activeId, ...game.playerOrder.filter(id => Number(id) !== activeId)];
  game.pendingSpearCretinResolution = { sourceCard: { ...sourceCard }, playerIds, cursor: 0 };
  continueSpearCretinResolution(game);
}

// LON 0.16.88: Summoner of Illusions nao realiza uma Invocacao-Fusao.
// Por isso, a Fusao temporaria nao e marcada como propriamente Invocada.
function lonSummonerFusionCandidates(player) {
  return (player?.extraDeck || []).map((card,index)=>({card,index}))
    .filter(({card})=>isFusionMonster(card) && !/must (?:first |only )?be fusion summoned|cannot be special summoned|deve ser invocado por fusao|so pode ser invocado por fusao/i
      .test(String(card.desc || card.description || '')));
}
function lonSummonerCanResolve(game,player) {
  return !lonSummonBlockReason(game) && !lonJamBreedingActive(game,player.id)
    && !lonMaskOfRestrictActive(game) && lonSummonerFusionCandidates(player).length > 0;
}
function lonSummonerChoice(game,player,source) {
  if (!lonSummonerCanResolve(game,player)) return false;
  const available=player.field.monsters.map((card,slot)=>({card,slot}))
    .filter(({card,slot})=>card && card.instanceId!==source.instanceId && !isPsvMonsterZoneBlocked(game,player.id,slot));
  if (!available.length) return false;
  game.pendingChoice={id:makeChoiceId(game,'lon-summoner-tribute',game.log.length),
    type:'lon_summoner_tribute',playerId:Number(player.id),effectKey:'summoner_of_illusions',
    sourceCard:{...source},
    prompt:'Summoner of Illusions: escolha outro monstro seu para oferecer como Tributo e Invocar uma Fusao do Extra Deck.',
    candidates:available.map(({card,slot},i)=>({choiceId:makeChoiceId(game,'summoner-cost',i),card:{...card},
      ref:{ownerId:Number(player.id),zone:'monster',slot,...(card.instanceId?{instanceId:card.instanceId}:{})},ownerId:Number(player.id)}))};
  return true;
}
function resolveLonIllusionEndPhase(game) {
  for (const id of game.playerOrder) {
    for (let slot=0;slot<5;slot++) {
      const monster=game.players[id].field.monsters[slot];
      if (!monster || Number(monster.lonIllusionDestroyTurn)!==Number(game.turn)) continue;
      const name=monster.name;
      sendFieldMonsterToDestination(game,id,slot,'graveyard',{destroyed:true,
        destroyedByEffectControllerId:Number(monster.lonIllusionControllerId ?? id)});
      game.log.push({eventType:'EFFECT_RESOLVED',cardId:14644902,playerId:Number(id),
        message:`Summoner of Illusions: ${name} foi destruido na Fase Final deste turno.`});
    }
  }
}
function resolveLonSafeReturnTrigger(game,trigger) {
  const player=game.players[Number(trigger.playerId)];
  const source=player?.field.spells.find(card=>card && card.instanceId===trigger.sourceInstanceId
    && Number(card.id)===57953380 && getEffectDefinition(card)?.key==='card_of_safe_return'
    && card.activated && !card.faceDown && !isPsvContinuousEffectSuppressed(game,card));
  if (!source || !player.deck.length) return;
  game.pendingChoice={id:makeChoiceId(game,'lon-safe-return',game.log.length),type:'lon_safe_return_draw',
    playerId:Number(player.id),sourceCard:{...source},sourceInstanceId:source.instanceId,
    canDecline:true,declineLabel:'Nao comprar',prompt:'Card of Safe Return: comprar 1 carta por um monstro Invocado do proprio Cemiterio?',
    candidates:[{choiceId:'draw',option:'draw',label:'Comprar 1 carta',ownerId:Number(player.id),card:{id:57953380,name:'Comprar 1 carta',type:'Spell Card'}}]};
}

function resolveFlipEffectTrigger(game, trigger) {
  const card = trigger?.card;
  const controller = game.players[Number(trigger?.ownerId)];
  const def = getEffectDefinition(card);
  if (!card || !controller || !def) return;
  if (isPsvActiveContinuousTrap(game,'royal_command')) {
    game.log.push({eventType:'FLIP_EFFECT_NEGATED',playerId:Number(controller.id),cardId:Number(card.id),cardName:card.name,
      message:`Royal Command negou o efeito de Virar de ${card.name}.`});
    return;
  }
  if (isSkillDrainActive(game)) {
    game.log.push({ eventType: 'FLIP_EFFECT_NEGATED', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: o Efeito de Virar foi negado por Skill Drain.` });
    return;
  }
  if (def.key==='supply' && Number(card.id)===44072894) {
    const available=controller.graveyard.map((item,index)=>({item,index}))
      .filter(({item})=>isMonster(item) && item.lonFusionSentAsMaterial===true);
    if (available.length<2) {
      game.log.push({eventType:'FLIP_EFFECT',playerId:Number(controller.id),cardId:44072894,
        message:'Supply: não existem dois materiais de Fusão elegíveis no seu Cemitério.'});
      return;
    }
    game.pendingChoice={id:makeChoiceId(game,'lon-supply',available.length),type:'lon_supply_materials',
      playerId:Number(controller.id),sourceCard:{...card},minSelect:2,maxSelect:2,
      prompt:'Supply: escolha exatamente 2 materiais enviados ao seu Cemitério por Invocação-Fusão.',
      candidates:available.map(({item,index},i)=>({choiceId:makeChoiceId(game,'supply-material',i),
        ownerId:Number(controller.id),card:{...item},
        ref:{ownerId:Number(controller.id),zone:'graveyard',index,...(item.instanceId?{instanceId:item.instanceId}:{})}}))};
    return;
  }
  if (def.key === 'summoner_of_illusions' && Number(card.id)===14644902) {
    if (!lonSummonerChoice(game,controller,card))
      game.log.push({message:'Summoner of Illusions: nao havia Tributo e Fusao elegiveis ou a Invocacao estava impedida.'});
    return;
  }
  if (def.key === 'bubonic_vermin') {
    const slot = firstPsvFreeZone(game, controller);
    const sameName = value => normalizeEffectText(value?.name) === 'bubonic vermin' && isMonster(value);
    const possible = controller.deck.map((item, index) => ({ item, index })).filter(({ item }) => sameName(item));
    if (slot < 0 || !possible.length) {
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: sem outra cópia no Deck ou sem Zona de Monstros livre.` });
      return;
    }
    game.pendingChoice = { id: makeChoiceId(game, 'psv-bubonic', possible.length), type: 'psv_bubonic_vermin',
      playerId: Number(controller.id), sourceCard: { ...card }, effectKey: def.key, canDecline: true,
      declineLabel: 'Não Invocar', prompt: 'Bubonic Vermin: escolha uma cópia do Deck para Invocar por Invocação-Especial em Defesa, ou recuse.',
      candidates: possible.map(({ item, index }, i) => ({ choiceId: makeChoiceId(game, 'psv-bubonic-card', i), card: { ...item },
        ownerId: Number(controller.id), ref: { ownerId: Number(controller.id), zone: 'deck', index, ...(item.instanceId ? { instanceId: item.instanceId } : {}) },
        deckInstanceId: item.instanceId ?? null })) };
    return;
  }
  if (def.key === 'four_starred_ladybug_of_doom') {
    const opponent = game.players[Number(opponentIdFor(game, controller.id))];
    const targets = opponent.field.monsters.map((monster, slot) => monster && !monster.faceDown && Number(monster.level) === 4
      ? { playerId: Number(opponent.id), slot } : null).filter(Boolean);
    sendFieldMonstersToDestinationAsBatch(game, targets, 'graveyard');
    game.log.push({ message: `${card.name}: destruiu ${targets.length} monstro(s) de Nível 4 com a face para cima controlados pelo oponente.` });
    return;
  }
  if (def.key === 'parasite_paracide') {
    const rival = game.players[Number(opponentIdFor(game, controller.id))];
    const found = controller.field.monsters.findIndex(monster => monster && monster.instanceId === card.instanceId);
    if (!rival || found < 0) return;
    const moved = sendFieldMonsterToDestination(game, controller.id, found, 'deck', {destroyed:false});
    if (!moved) return;
    const owner = game.players[Number(card.ownerId ?? controller.id)] || controller;
    const index = owner.deck.findIndex(monster => monster?.instanceId === card.instanceId);
    if (index < 0) return;
    const [parasite] = owner.deck.splice(index, 1);
    rival.deck.push({...parasite, ownerId:Number(owner.id), psvParasiteInOpponentDeck:Number(rival.id)});
    shuffle(rival.deck);
    game.log.push({eventType:'FLIP_EFFECT',playerId:Number(controller.id),cardName:card.name,
      message:'Parasite Paracide foi embaralhado com a face para cima no Deck do oponente.'});
    return;
  }
  if (def.key === 'morphing_jar_2') {
    resolvePsvMorphingJar2FlipEffect(game, controller, card);
    return;
  }
  // LON v0.16.60 — duas cartas FLIP compartilham a família de banimento + dano.
  if (def.key === 'lady_assailant_of_flames' || def.key === 'fire_sorcerer') {
    const lady = def.key === 'lady_assailant_of_flames';
    const pool = lady ? controller.deck : controller.hand;
    const required = lady ? 3 : 2;
    if (pool.length < required) {
      game.log.push({eventType:'FLIP_EFFECT',playerId:Number(controller.id),cardId:Number(card.id),cardName:card.name,
        message:`${card.name}: não havia ${required} cartas necessárias para ativar o efeito.`});
      return;
    }
    const banished = [];
    for (let i=0;i<required;i++) {
      const index = lady ? pool.length - 1 : Math.floor(Math.random()*pool.length);
      const [moved] = pool.splice(index,1);
      const originalOwner = game.players[Number(moved.ownerId ?? controller.id)] || controller;
      originalOwner.banished.push({...moved,ownerId:Number(originalOwner.id),faceDown:false});
      banished.push(moved);
    }
    const rival=game.players[Number(opponentIdFor(game,controller.id))];
    rival.lifePoints-=800;
    game.log.push({eventType:'FLIP_EFFECT',playerId:Number(controller.id),cardId:Number(card.id),cardName:card.name,
      message:`${card.name}: ${required} carta(s) foram banidas de ${lady?'seu Deck':'sua mão'}; ${rival.username} sofreu 800 de dano.`});
    finishIfLifePointsReachedZero(game);
    return;
  }
  if (def.key === 'needle_worm') {
    const rival = game.players[Number(opponentIdFor(game, controller.id))];
    const count = Math.min(5, rival.deck.length);
    for (let index = 0; index < count; index++) {
      const top = rival.deck.shift();
      moveCardToGraveyard(game, rival, top, { fromZone: 'deck', byCardEffect: true, effectControllerId: Number(controller.id) });
    }
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: enviou ${count} carta(s) do topo do Deck adversário ao Cemitério.` });
    return;
  }
  if (def.key === 'morphing_jar') {
    // Descartes e compras são sincronizados: ninguém compra antes de ambos descartarem.
    const players = game.playerOrder.map(id => game.players[id]);
    for (const affected of players) {
      const discarded = affected.hand.splice(0);
      for (const item of discarded) moveCardToGraveyard(game, affected, item,
        { fromZone: 'hand', byCardEffect: true, effectControllerId: Number(controller.id) });
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(affected.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: ${affected.username} descartou ${discarded.length} carta(s) da mão.` });
    }
    const shortages = [];
    for (const affected of players) {
      const drawn = drawPsvAware(game, affected, 5);
      if (drawn < 5) shortages.push(affected);
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(affected.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: ${affected.username} comprou ${drawn}/5 cartas.` });
    }
    if (shortages.length === 2) finishGame(game, null, 'Empate: ambos não tinham 5 cartas para Morphing Jar.');
    else if (shortages.length === 1) finishGame(game, opponentIdFor(game, shortages[0].id),
      `${shortages[0].username} perdeu por não conseguir comprar 5 cartas com Morphing Jar.`);
    else checkExodiaWinCondition(game);
    return;
  }
  if (def.key === 'cyber_jar') {
    resolveCyberJarFlipEffect(game, controller, card);
    return;
  }
  if (def.key === 'hiros_shadow_scout') {
    resolveHiroShadowScoutFlipEffect(game, controller, card);
    return;
  }
  if (def.key === 'weather_report') {
    resolveWeatherReportFlipEffect(game, controller, card);
    return;
  }
  if (def.key === 'invader_of_the_throne') {
    if (game.phase === 'BATTLE') {
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: seu Efeito de Virar não pode ser ativado durante a Fase de Batalha.` });
      return;
    }
    const candidates = flipEffectCandidates(game, controller, def.key);
    if (!candidates.length) {
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: o oponente não controla monstros para trocar o controle.` });
      return;
    }
    game.pendingChoice = { id: makeChoiceId(game, 'invader-target', candidates.length), type: 'invader_of_the_throne_target',
      playerId: Number(controller.id), sourceCard: { ...card }, effectKey: def.key,
      prompt: 'Invader of the Throne: escolha 1 monstro que o oponente controla para trocar o controle com esta carta.', candidates };
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: ${controller.username} deve escolher 1 monstro do oponente para trocar o controle.` });
    return;
  }
  if (def.key === 'castle_of_dark_illusions') {
    const liveCastle = findMonsterByInstanceId(game, card.instanceId);
    if (liveCastle && !liveCastle.card.faceDown) {
      liveCastle.card.castleOfDarkIllusionsActive = true;
      liveCastle.card.castleOfDarkIllusionsStandbyCount = 0;
      delete liveCastle.card.castleOfDarkIllusionsLastStandbyTurn;
    }
    const affected = addCastleZombieBonus(game, 200);
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: aumentou ATK/DEF em 200 para ${affected} Zumbi(s) face-up; incrementos futuros exigem que este Castelo permaneça face-up.` });
    return;
  }
  if (def.key === 'dragon_piper') {
    let destroyedJars = 0;
    for (const ownerId of game.playerOrder) {
      const owner = game.players[ownerId];
      for (let slot = 0; slot < owner.field.spells.length; slot++) {
        const jar = owner.field.spells[slot];
        if (jar && !jar.faceDown && getEffectDefinition(jar)?.key === 'dragon_capture_jar') {
          if (sendFieldSpellToGraveyard(game, owner.id, slot)) destroyedJars++;
        }
      }
    }
    let changedDragons = 0;
    if (destroyedJars > 0) {
      for (const ownerId of game.playerOrder) {
        const owner = game.players[ownerId];
        owner.field.monsters.forEach(monster => {
          if (!monster || monster.faceDown || psvEffectiveMonsterRace(game, monster) !== 'dragon') return;
          if ((monster.position || 'attack') !== 'attack' && Number(monster.lonAquaLockedTurn) !== Number(game.turn)) {
            monster.position = 'attack';
            monster.positionChangedThisTurn = true;
            changedDragons++;
          }
        });
      }
    }
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: destruiu ${destroyedJars} Dragon Capture Jar(s); ${destroyedJars > 0 ? `${changedDragons} Dragão(ões) face-up mudou(ram) para Ataque` : 'nenhum Dragão mudou de posição porque nenhum Jar foi destruído'}.` });
    return;
  }
  if (def.key === 'the_stern_mystic') {
    // Captura as identidades em um payload privado para o controlador do monstro.
    // As cartas continuam com a face para baixo no estado real, então a revelação
    // visual temporária não vaza para o oponente nem dispara outros Efeitos de Virar.
    const revealed = [];
    const addRevealedCard = (owner, item, zone, slot = null) => {
      if (!item?.faceDown) return;
      revealed.push({ id: item.id, name: item.name, type: item.type || '', imageUrl: item.imageUrl || null,
        ownerId: Number(owner.id), ownerName: owner.username, zone, slot,
        zoneLabel: zone === 'monster' ? 'Monstro' : zone === 'fieldSpell' ? 'Magia de Campo' : 'Magia/Armadilha' });
    };
    for (const id of game.playerOrder) {
      const owner = game.players[id];
      owner.field.monsters.forEach((item, slot) => addRevealedCard(owner, item, 'monster', slot));
      owner.field.spells.forEach((item, slot) => addRevealedCard(owner, item, 'spell', slot));
      addRevealedCard(owner, owner.field.fieldSpell, 'fieldSpell');
    }
    const startedAt = Date.now();
    const revealId = `${game.duelId}-${game.turn}-${startedAt}-${game.log.length}`;
    game.pendingSternMysticReveal = { id: revealId, playerId: Number(controller.id), cardName: card.name,
      cards: revealed, startedAt, expiresAt: startedAt + STERN_MYSTIC_REVEAL_DURATION_MS };
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: revelou temporariamente as cartas colocadas no campo por 2 segundos; nenhum outro Efeito de Virar foi ativado.` });
    return;
  }
  if (def.key === 'tornado_bird') {
    const candidates = flipEffectCandidates(game,controller,def.key).filter(entry =>
      ['spell','fieldSpell'].includes(entry.ref.zone) && isSpellOrTrap(entry.card));
    if (candidates.length < 2) {
      game.log.push({eventType:'FLIP_EFFECT',playerId:Number(controller.id),cardId:Number(card.id),cardName:card.name,
        message:'Tornado Bird: nao havia duas Magias/Armadilhas no campo; o efeito nao foi ativado.'});
      return;
    }
    openEffectMultiChoice(game,controller,card,def.key,candidates,
      'Tornado Bird: escolha exatamente 2 Magias/Armadilhas do campo para devolver aos donos.',2,2,'lon_tornado_bird_bounce');
    return;
  }
  if (def.key === 'penguin_soldier') {
    const candidates = flipEffectCandidates(game, controller, 'penguin_soldier');
    if (candidates.length) {
      openEffectMultiChoice(game, controller, card, def.key, candidates,
        'Penguin Soldier: escolha 1 ou 2 monstros para devolver à mão dos respectivos donos.',
        1, Math.min(2, candidates.length), 'penguin_soldier_bounce');
      if (game.pendingChoice) game.pendingChoice.canDecline = true;
    }
    return;
  }
  if (def.key === 'big_eye') {
    const count = Math.min(5, controller.deck.length);
    if (!count) {
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: não havia cartas no Deck para reorganizar.` });
      return;
    }
    const start = controller.deck.length - count;
    const candidates = controller.deck.slice(start).reverse().map((deckCard, index) => ({
      card: { ...deckCard }, ownerId: Number(controller.id), zone: 'deck',
      ref: { ownerId: Number(controller.id), zone: 'deck', index: controller.deck.length - 1 - index,
        ...(deckCard.instanceId ? { instanceId: deckCard.instanceId } : {}) }
    }));
    openEffectMultiChoice(game, controller, card, def.key, candidates,
      `Big Eye: selecione as ${count} cartas do topo e clique nelas na ordem em que devem ficar (primeira selecionada será comprada primeiro).`,
      count, count, 'big_eye_order');
    return;
  }
  if (def.key === 'yado_karu') {
    const count = controller.hand.length;
    if (!count) {
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: não havia cartas na mão para devolver ao Deck; nenhuma carta foi comprada.` });
      return;
    }
    const candidates = controller.hand.map((handCard, index) => ({
      card: { ...handCard }, ownerId: Number(controller.id), zone: 'hand',
      ref: { ownerId: Number(controller.id), zone: 'hand', index, ...(handCard.instanceId ? { instanceId: handCard.instanceId } : {}) }
    }));
    openEffectMultiChoice(game, controller, card, def.key, candidates,
      `Yado Karu: selecione todas as ${count} carta(s) da sua mão para devolvê-las ao Deck. Depois de embaralhar, você comprará ${count} carta(s).`,
      count, count, 'yado_karu_return');
    return;
  }
  if (def.key === 'princess_of_tsurugi') {
    const rival = game.players[opponentIdFor(game, controller.id)];
    const count = rival.field.spells.filter(Boolean).length + (rival.field.fieldSpell ? 1 : 0);
    const damage = count * 500;
    rival.lifePoints -= damage;
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: causou ${damage} de dano ao oponente por ${count} Magia(s)/Armadilha(s) que ele controla.` });
    finishIfLifePointsReachedZero(game);
    return;
  }
  if (def.key === 'immortal_of_thunder') {
    gainLifePoints(game, controller, 3000);
    const current = controller.field.monsters.find(item => item?.instanceId === card.instanceId);
    if (current) current.immortalThunderFlipped = true;
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: ${controller.username} ganhou 3000 LP; se esta carta for enviada ao Cemitério após ser revelada, perderá 5000 LP.` });
    return;
  }
  if (['bite_shoes', 'bombardment_beetle'].includes(def.key)) {
    const candidates = flipEffectCandidates(game, controller, def.key);
    if (!candidates.length) {
      game.log.push({ eventType:'FLIP_EFFECT', playerId:Number(controller.id), cardId:Number(card.id),
        cardName:card.name, message:`${card.name}: nenhum monstro elegível para seu Efeito de Virar.` });
      return;
    }
    game.pendingChoice = { id:makeChoiceId(game, 'psv-flip-target', candidates.length), type:'psv_flip_target',
      playerId:Number(controller.id), sourceCard:{ ...card }, effectKey:def.key,
      prompt:def.key === 'bite_shoes'
        ? 'Bite Shoes: escolha um monstro com a face para cima para mudar sua posição de batalha.'
        : 'Bombardment Beetle: escolha um monstro adversário colocado em Defesa para inspecionar.', candidates };
    game.log.push({ eventType:'EFFECT_TRIGGERED', playerId:Number(controller.id), cardId:Number(card.id), cardName:card.name,
      message:`${card.name}: ${controller.username} está escolhendo um alvo para o Efeito de Virar.` });
    return;
  }
  const eligible = flipEffectCandidates(game, controller, def.key);
  if (!eligible.length) {
    game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: o Efeito de Virar foi ativado após a batalha, mas não havia alvos válidos quando resolveu.` });
    return;
  }
  game.pendingChoice = {
    id: makeChoiceId(game, 'flip-target', eligible.length), type: 'flip_target', playerId: Number(controller.id),
    sourceCard: { ...card }, effectKey: def.key,
    prompt: ({ man_eater_bug: 'Escolha 1 monstro no campo para destruir.', armed_ninja: 'Escolha 1 Magia/Armadilha no campo para destruir.',
      reaper_of_the_cards: 'Escolha 1 Armadilha no campo para destruir.', hane_hane: 'Escolha 1 monstro no campo para devolver à mão do dono.',
      mask_of_darkness: 'Escolha 1 Armadilha do seu Cemitério para adicionar à mão.',
      magician_of_faith: 'Escolha 1 Magia do seu Cemitério para adicionar à mão.' })[def.key] || 'Escolha um alvo válido.',
    candidates: eligible
  };
  game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(controller.id), cardId: Number(card.id), cardName: card.name,
    message: `${card.name}: o Efeito de Virar foi ativado após a resolução da batalha. ${controller.username} deve escolher um alvo.` });
}
function openPsvShallowGraveChoice(game, sourceCard, controllerId, selections = {}) {
  const controller = game.players[Number(controllerId)];
  if (!controller) return false;
  const candidates = controller.graveyard.map((card, index) => ({card, index}))
    .filter(({card}) => canReviveFromGraveyard(card))
    .map(({card,index}, i) => ({choiceId:makeChoiceId(game, 'shallow-grave', i),
      ref:{ownerId:Number(controller.id),zone:'graveyard',index,...(card.instanceId ? {instanceId:card.instanceId}: {})},
      card:{ ...card },ownerId:Number(controller.id),hidden:false}));
  if (!candidates.length || (firstPsvFreeZone(game, controller) < 0)) return false;
  game.pendingChoice = {id:makeChoiceId(game,'psv-shallow-grave',candidates.length),
    type:'psv_shallow_grave',playerId:Number(controller.id),sourceCard:{...sourceCard},
    selections:{...selections},prompt:'The Shallow Grave: escolha 1 monstro do seu Cemitério para Invocar em Defesa.',candidates};
  return true;
}
// PSV: Major Riot abre escolhas consecutivas, sem revelar mão do adversário.
function psvRiotNextChoice(game) {
  const state = game.psvMajorRiotPending;
  if (!state) return false;
  while (state.index < state.order.length) {
    const player = game.players[state.order[state.index]];
    const available = player?.hand.map((card,index)=>({card,index})).filter(({card})=>
      isMainDeckNormalSummon(card) && !psvCardProhibited(game,card) && !card.psvMagicalHat) || [];
    const free = player?.field.monsters.filter((card,slot)=>!card && !isPsvMonsterZoneBlocked(game,player.id,slot)).length || 0;
    if (state.remaining[player.id] > 0 && free > 0 && available.length) {
      game.pendingChoice = { id:makeChoiceId(game,'psv-major-riot',available.length),type:'psv_major_riot_summon',
        playerId:Number(player.id),sourceCard:{ id:9074847,name:'Major Riot',type:'Trap Card' },
        prompt:`Major Riot: escolha um monstro da sua mão para Invocar em Defesa face-down (${state.remaining[player.id]} restante(s)).`,
        candidates:available.map(({card,index})=>({choiceId:makeChoiceId(game,'psv-major-riot-hand',index),
          ref:{ownerId:Number(player.id),zone:'hand',index,...(card.instanceId?{instanceId:card.instanceId}:{})},
          card:{...card},ownerId:Number(player.id),hidden:false})) };
      return true;
    }
    state.index++;
  }
  game.psvMajorRiotPending = null;
  return false;
}
function psvMagicalHatsBattleEnd(game) {
  for (const id of game.playerOrder) {
    const player = game.players[id];
    for (let slot=0;slot<5;slot++) {
      const card = player.field.monsters[slot];
      if (!card || !card.psvMagicalHat) continue;
      sendFieldMonsterToDestination(game,id,slot,'graveyard',{destroyed:true});
      game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Magical Hats',message:'Magical Hats: uma carta falsa foi destruída no fim da Fase de Batalha.'});
    }
    for (const card of player.field.monsters) if(card?.psvMagicalHatOriginal) delete card.psvMagicalHatOriginal;
  }
}
// A posição de uma Invocação-Especial por efeito sem restrição explícita só é
// escolhida quando o efeito realmente vai resolver. A escolha é privada para
// o controlador e interrompe a corrente sem permitir novas ações do duelo.
function openSpecialSummonPositionChoice(game, player, sourceCard, effectKey, targets, options = {}) {
  const queue = (Array.isArray(targets) ? targets : []).filter(Boolean).map(ref => ({ ...ref }));
  const first = queue.length ? resolveCardRef(game, queue[0]) : null;
  if (!first || !isMonster(first.card)) return false;
  const card = { ...first.card };
  game.pendingChoice = {
    id: makeChoiceId(game, 'special-summon-position', game.log.length + queue.length),
    type: 'special_summon_position', playerId: Number(player.id),
    sourceCard: { ...sourceCard }, effectKey, summonQueue: queue, summonOptions: { ...options },
    prompt: effectKey === 'insect_imitation'
      ? `Escolha como Invocar ${card.name}: Ataque com a face para cima ou Defesa com a face para baixo (texto clássico).`
      : `Escolha como Invocar ${card.name} por Invocação-Especial: Ataque ou Defesa, ambos com a face para cima.`,
    candidates: ['attack', 'defense'].map(position => ({
      choiceId: position, option: position,
      label: position === 'attack' ? 'ATAQUE · Face para cima'
        : effectKey === 'insect_imitation' ? 'DEFESA · Face para baixo' : 'DEFESA · Face para cima',
      card, ref: queue[0], ownerId: Number(player.id), hidden: false
    }))
  };
  game.log.push({ eventType: 'SPECIAL_SUMMON_POSITION_CHOICE', playerId: Number(player.id),
    cardId: Number(sourceCard?.id), cardName: sourceCard?.name,
    message: `${sourceCard?.name || 'Efeito'}: ${player.username} está escolhendo a posição de Invocação-Especial.` });
  return true;
}
function finishSpecialSummonPositionChoice(game) {
  if (game.pendingResolution) resumePendingChainResolution(game);
  else resolvePendingTriggers(game);
  finishIfLifePointsReachedZero(game);
}
function resolvePendingChoice(game, player, action, options = {}) {
  const pending = game.pendingChoice;
  if (!pending) return fail('Não há uma escolha pendente para resolver.');
  if (Number(pending.playerId) !== Number(player.id)) return fail('Esta escolha pertence ao outro duelista.');
  if (pending.type==='attack_replay') {
    const context=pending.attackContext;
    const holder=game.players[Number(pending.playerId)];
    const attacker=holder?.field?.monsters?.[Number(context?.attackerSlot)];
    if (!attacker || (context.attackerInstanceId && attacker.instanceId!==context.attackerInstanceId)) {
      game.pendingChoice=null;
      game.log.push({message:'Replay de ataque cancelado: o monstro atacante deixou o campo.'});
      resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,attackCancelled:true});
    }
    if (action.decline===true) {
      game.pendingChoice=null;
      game.log.push({message:`${holder.username} cancelou o replay de ataque com ${attacker.name}; o ataque permanece consumido.`});
      resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,attackCancelled:true});
    }
    const option=pending.candidates.find(candidate=>String(candidate.choiceId)===String(action.choiceId));
    if (!option) return fail('Escolha um alvo valido para continuar o ataque, ou cancele.');
    const legal=attackReplayTargets(game,context).find(target=>target.targetSlot===option.replaySlot
      && target.targetInstanceId===option.replayInstanceId);
    if (!legal) return fail('O alvo de replay nao esta mais disponivel. Selecione outra opcao ou cancele o ataque.');
    game.pendingChoice=null;
    const replayContext={...context,opponentMonsterSnapshot:opponentMonsterSnapshot(game,context.playerId),
      targetSlot:legal.targetSlot,targetInstanceId:legal.targetInstanceId};
    game.log.push({message:`${holder.username} confirmou o replay de ${attacker.name}: ${legal.monster?.name||'ataque direto'}.`});
    resolveCombat(game,context.playerId,context.attackerSlot,legal.targetSlot,
      context.attackerInstanceId,legal.targetInstanceId,replayContext);
    if (!game.pendingChoice) resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,attackReplay:true});
  }
  if(pending.type==='lon_necrofear_end_equip'){
    if(action.decline===true)return fail('Dark Necrofear exige escolher um alvo elegível.');
    const option=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    const owner=game.players[Number(pending.playerId)];
    const monster=option && resolveCardRef(game,option.ref);
    const gyIndex=owner?.graveyard.findIndex(card=>card.instanceId===pending.sourceInstanceId
      && Number(card.id)===31829185 && Number(card.lonNecrofearDestroyedTurn)===Number(game.turn));
    const enemy=game.players[Number(opponentIdFor(game,owner?.id))];
    const spellSlot=owner?.field.spells.findIndex(item=>item===null);
    const monsterZone=firstPsvFreeZone(game,owner);
    if(!owner || !enemy || !option || !monster || monster.zone!=='monster'
      || Number(monster.player.id)!==Number(enemy.id) || monster.card.faceDown
      || (option.ref.instanceId && monster.card.instanceId!==option.ref.instanceId)
      || gyIndex<0 || spellSlot<0 || monsterZone<0
      || isObeliskProtectedFromTarget(game,monster.card) || isDragonProtectedByLordOfD(game,monster.card,owner.id))
      return fail('Necrofear: a carta, o alvo ou uma zona necessária não está disponível.');
    const [card]=owner.graveyard.splice(gyIndex,1);
    owner.field.spells[spellSlot]={...card,type:'Spell Card',card_type:'Spell Card',race:'Equip',
      isEquipSpell:true,activated:true,faceDown:false,continuous:true,
      equippedToInstanceId:monster.card.instanceId,lonNecrofearEquip:true};
    const stolen=monster.card;
    stolen.lonNecrofearEquipId=card.instanceId;
    stolen.lonNecrofearOriginalControllerId=Number(enemy.id);
    stolen.lonNecrofearOriginalSlot=Number(monster.index);
    enemy.field.monsters[monster.index]=null;
    owner.field.monsters[monsterZone]=stolen;
    queueSpellRulerControlShiftTrigger(game,stolen,enemy,owner);
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(owner.id),cardId:31829185,
      message:`Dark Necrofear equipou ${stolen.name} e transferiu o controle para ${owner.username}.`});
    const turnPlayer=game.players[Number(game.activePlayerId)];
    finishTurn(game,turnPlayer);
    return succeeds({choiceResolved:true,controlChanged:true});
  }
  if(pending.type==='lon_bait_forced_target') {
    if(action.decline===true)return fail('A ativação da Armadilha é obrigatória sob Bait Doll.');
    const id=String(action.choiceId??action.choiceIds?.[0]??'');
    const option=pending.candidates.find(row=>String(row.choiceId)===id);
    const holder=game.players[Number(pending.controllerId)];
    const target=option?.ref && resolveCardRef(game,option.ref);
    if(!option || !target || target.card.instanceId!==option.ref.instanceId)return fail('Alvo da Armadilha não está disponível.');
    game.pendingChoice=null;
    const resolved=lonBaitDollResolveForcedTrap(game,pending,option.ref);
    if(!resolved){
      const idx=holder?.field.spells.findIndex(item=>item?.instanceId===pending.trapInstanceId);
      if(idx>=0)sendFieldSpellToGraveyard(game,holder.id,idx);
      game.log.push({message:'Bait Doll: Armadilha com ativação ilegal foi destruída.'});
    }
    if(!game.pendingChoice && game.pendingResolution)resumePendingChainResolution(game);
    else if(!game.pendingChoice)resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,forcedTrapResolved:resolved});
  }
  if(pending.type==='lon_supply_materials') {
    const ids=action.choiceIds;
    if(!Array.isArray(ids) || ids.length!==2 || new Set(ids.map(String)).size!==2)
      return fail('Supply exige a escolha de exatamente dois materiais diferentes.');
    const chosen=ids.map(id=>pending.candidates.find(row=>String(row.choiceId)===String(id)));
    if(chosen.some(row=>!row))return fail('Seleção de Supply inválida.');
    const indexes=chosen.map(row=>player.graveyard.findIndex(item=>item.instanceId && item.instanceId===row.ref.instanceId
      && Number(item.id)===Number(row.card.id) && item.lonFusionSentAsMaterial===true));
    if(indexes.some(i=>i<0)||new Set(indexes).size!==2)return fail('Os materiais de Fusão não estão mais no Cemitério.');
    for(const index of indexes.sort((a,b)=>b-a)) {
      const [item]=player.graveyard.splice(index,1);
      delete item.lonFusionSentAsMaterial;
      player.hand.push({...item,faceDown:false,activated:false});
    }
    game.pendingChoice=null;
    game.log.push({eventType:'FLIP_EFFECT',playerId:Number(player.id),cardId:44072894,
      message:'Supply devolveu dois materiais de Fusão do Cemitério à mão.'});
    if(game.pendingResolution)resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,recovered:2});
  }
  if (pending.type === 'lon_safe_return_draw') {
    if (action.decline===true) {
      game.pendingChoice=null;resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,declined:true});
    }
    if (String(action.choiceId ?? action.choiceIds?.[0])!=='draw') return fail('Escolha comprar ou recusar.');
    const source=player.field.spells.find(card=>card && card.instanceId===pending.sourceInstanceId
      && Number(card.id)===57953380 && card.activated && !card.faceDown
      && getEffectDefinition(card)?.key==='card_of_safe_return' && !isPsvContinuousEffectSuppressed(game,card));
    if (!source || !player.deck.length) return fail('Card of Safe Return nao esta ativa ou o Deck esta vazio.');
    game.pendingChoice=null;
    drawPsvAware(game,player,1);
    game.log.push({eventType:'EFFECT_RESOLVED',cardId:57953380,playerId:Number(player.id),
      message:`Card of Safe Return: ${player.username} comprou 1 carta depois de Invocar do Cemiterio.`});
    checkExodiaWinCondition(game);resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,cardsDrawn:1});
  }
  if (pending.type === 'lon_summoner_tribute') {
    if (action.decline===true) return fail('Summoner of Illusions: o Tributo e obrigatorio quando o efeito pode resolver.');
    const id=String(action.choiceId ?? action.choiceIds?.[0] ?? '');
    const choice=pending.candidates.find(item=>String(item.choiceId)===id);
    if (!choice) return fail('Escolha um monstro valido como Tributo.');
    const slot=Number(choice.ref?.slot),monster=player.field.monsters[slot];
    if (!monster || monster.instanceId!==choice.ref.instanceId || monster.instanceId===pending.sourceCard.instanceId
      || !lonSummonerCanResolve(game,player))return fail('Summoner of Illusions: Tributo ou Invocacao invalidos.');
    if (firstPsvFreeZone(game,player)<0 && slot<0) return fail('Nao ha Zona de Monstros livre.');
    sendFieldMonsterToDestination(game,player.id,slot,'graveyard',{destroyed:false});
    game.pendingChoice=null;
    const list=lonSummonerFusionCandidates(player);
    if (!list.length || firstPsvFreeZone(game,player)<0) return succeeds({choiceResolved:true,costPaid:true});
    game.pendingChoice={id:makeChoiceId(game,'lon-summoner-fusion',game.log.length),
      type:'lon_summoner_fusion',playerId:Number(player.id),effectKey:'summoner_of_illusions',
      sourceCard:{...pending.sourceCard},
      prompt:'Summoner of Illusions: escolha um Monstro de Fusao do Extra Deck para Invocar (sera destruido nesta Fase Final).',
      candidates:list.map(({card,index},i)=>({choiceId:makeChoiceId(game,'summoner-fusion',i),
        card:{...card},ownerId:Number(player.id),ref:{ownerId:Number(player.id),zone:'extra',index,
          ...(card.instanceId?{instanceId:card.instanceId}:{})}}))};
    return succeeds({choiceResolved:true,costPaid:true,moreChoices:true});
  }
  if (pending.type === 'lon_summoner_fusion') {
    if (action.decline===true) return fail('Summoner of Illusions: escolha a Fusao para concluir o efeito.');
    const id=String(action.choiceId ?? action.choiceIds?.[0] ?? '');
    const choice=pending.candidates.find(item=>String(item.choiceId)===id);
    const extraIndex=player.extraDeck.findIndex(card=>card?.instanceId===choice?.ref?.instanceId);
    const card=player.extraDeck[extraIndex];
    if (!choice || extraIndex<0 || !isFusionMonster(card) || !lonSummonerFusionCandidates(player).some(v=>v.index===extraIndex)
      || lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id) || firstPsvFreeZone(game,player)<0)
      return fail('A Fusao escolhida nao pode ser Invocada.');
    const slot=firstPsvFreeZone(game,player),[fusion]=player.extraDeck.splice(extraIndex,1);
    const summoned={...makeSummonedMonster(fusion,player,'attack','special'),faceDown:false,position:'attack',
      properlySummoned:false,summonMethod:'effect',lonIllusionDestroyTurn:Number(game.turn),
      lonIllusionControllerId:Number(player.id)};
    player.field.monsters[slot]=summoned;
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:14644902,
      message:`Summoner of Illusions: ${player.username} Invocou ${summoned.name} do Extra Deck. Sera destruido na Fase Final.`});
    const context={kind:'summon',playerId:Number(player.id),slot,instanceId:summoned.instanceId,
      summonMethod:'special',position:'attack',faceDown:false,card:{id:summoned.id,name:summoned.name,atk:summoned.atk}};
    const opened=openResponseWindow(game,context,opponentIdFor(game,player.id));
    if (!opened) resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,specialSummon:true,slot,chainOpened:opened});
  }
  if (pending.type === 'lon_de_fusion_materials') {
    const chosen=pending.candidates.find(item=>Array.isArray(action.choiceIds) && action.choiceIds.length===1
      && String(item.choiceId)===String(action.choiceIds[0]));
    if (!chosen) return fail('Escolha Invocar materiais ou recusar.');
    game.pendingChoice=null;
    let summonedCount=0;
    if (chosen?.option==='summon' && !lonSummonBlockReason(game) && !lonJamBreedingActive(game,player.id)) {
      const mats=Array.isArray(pending.materials)?pending.materials:[];
      const refs=mats.map(m=>player.graveyard.findIndex(card=>card.instanceId && card.instanceId===m.instanceId
        && Number(card.id)===Number(m.id)));
      const free=player.field.monsters.map((m,i)=>!m&&!isPsvMonsterZoneBlocked(game,player.id,i)?i:-1).filter(i=>i>=0);
      if (mats.length>0 && refs.every(index=>index>=0) && new Set(refs).size===refs.length && free.length>=refs.length) {
        // Retire em indices descendentes para nao deslocar referencias dos outros materiais.
        const taken=new Map();
        [...refs].sort((a,b)=>b-a).forEach(index=>taken.set(index,player.graveyard.splice(index,1)[0]));
        for (let i=0;i<refs.length;i++) {
          const card=taken.get(refs[i]),zone=free[i];
          player.field.monsters[zone]={...makeSummonedMonster(card,player,'attack','special'),faceDown:false,
            position:'attack',ownerId:Number(card.ownerId??player.id),summonMethod:'effect'};
          summonedCount++;
        }
        game.log.push({eventType:'EFFECT_RESOLVED',cardName:'De-Fusion',playerId:Number(player.id),
          message:`De-Fusion: ${player.username} Invocou ${summonedCount} materiais originais do Cemiterio.`});
        const lastSlot=free[refs.length-1];const last=player.field.monsters[lastSlot];
        openResponseWindow(game,{kind:'summon',playerId:Number(player.id),slot:lastSlot,
          instanceId:last.instanceId,summonMethod:'special',position:'attack',card:{id:last.id,name:last.name,atk:last.atk}},opponentIdFor(game,player.id));
      }
    }
    if (!summonedCount) game.log.push({message:'De-Fusion: os materiais nao foram Invocados.'});
    // De-Fusion interrope a resolucao da corrente durante a escolha; retome-a
    // para nao deixar pendingResolution preso e bloquear efeitos subsequentes.
    if (game.pendingResolution) resumePendingChainResolution(game);
    else if (!game.chain) resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,materialSummons:summonedCount});
  }
  if (pending.type === 'lon_fairy_box_upkeep') {
    const owner=game.players[Number(pending.playerId)];
    const slot=owner?.field.spells.findIndex(card=>card && card.instanceId===pending.sourceInstanceId
      && Number(card.id)===21598948 && !card.faceDown && card.activated && getEffectDefinition(card)?.key==='fairy_box');
    if(slot==null || slot<0) return fail('Fairy Box deixou o campo antes da manutencao.');
    const selected=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    if(!selected || !['pay','destroy'].includes(selected.option))return fail('Escolha pagar 500 PV ou destruir Fairy Box.');
    if(selected.option==='pay' && Number(owner.lifePoints)<=500)return fail('Nao ha PV suficientes para pagar 500 PV.');
    if(selected.option==='pay')owner.lifePoints-=500;
    else sendFieldSpellToGraveyard(game,owner.id,slot);
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(owner.id),cardId:21598948,
      message:`Fairy Box: ${selected.option==='pay'?`${owner.username} pagou 500 PV para manter a Armadilha`:'o controlador optou por destruir a Armadilha'}.`});
    lonNextFairyBoxUpkeep(game);
    return succeeds({choiceResolved:true,upkeep:true,paid:selected.option==='pay'});
  }
  if (pending.type === 'lon_fairy_box_coin') {
    const pick=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    if(!pick || !['heads','tails'].includes(pick.option))return fail('Fairy Box: escolha Cara ou Coroa.');
    const c=pending.combat;
    const attacker=game.players[Number(c.attackingPlayerId)]?.field.monsters[Number(c.attackerSlot)];
    const source=player.field.spells.find(card=>card && card.instanceId===pending.sourceInstanceId
      && Number(card.id)===21598948 && !card.faceDown && card.activated
      && getEffectDefinition(card)?.key==='fairy_box');
    if(!c || !attacker || (c.attackerInstanceId && c.attackerInstanceId!==attacker.instanceId))
      return fail('O atacante deixou o campo, impossibilitando continuar o combate.');
    const currentContext=c.context || {};
    currentContext.lonFairyBoxProcessed ||= [];
    if(!currentContext.lonFairyBoxProcessed.includes(pending.sourceInstanceId))
      currentContext.lonFairyBoxProcessed.push(pending.sourceInstanceId);
    const effective=source && !isPsvJinzoActive(game) && !isPsvContinuousEffectSuppressed(game,source);
    let correct=false, landed='';
    if(effective){
      landed=Math.random()<.5?'heads':'tails';
      correct=landed===pick.option;
      if(correct)attacker.lonFairyBoxZeroTurn=Number(game.turn);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:21598948,
        message:`Fairy Box: ${player.username} escolheu ${pick.option==='heads'?'Cara':'Coroa'}, resultado ${landed==='heads'?'Cara':'Coroa'}; ${correct?'ATK do atacante vira 0 ate o fim da Batalha':'o ataque continua com ATK normal'}.`});
      markChanceAnimation(game, 'coin', landed, source, player);
    }
    game.pendingChoice=null;
    resolveCombat(game,c.attackingPlayerId,c.attackerSlot,c.targetSlot,c.attackerInstanceId,c.targetInstanceId,currentContext);
    if(!game.pendingChoice)resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,coinCorrect:correct,coinResolved:Boolean(effective),choicePending:Boolean(game.pendingChoice)});
  }
  if (pending.type === 'lon_chosen_one_position') {
    const selected=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    if(!selected || !['attack','defense'].includes(selected.option))return fail('Chosen One: escolha Ataque ou Defesa.');
    game.pendingChoice=null;
    return applyAction(game,player.id,{...pending.resumeAction,lonChosenOnePosition:selected.option},options);
  }
  if (pending.type === 'lon_dreamsprite_redirect') {
    const context=pending.attackContext;
    const choices=lonDreamspriteRedirectChoices(game,context);
    const selected=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    const legal=selected && choices.find(entry=>entry.ref.instanceId===selected.ref?.instanceId
      && entry.slot===Number(selected.ref?.slot));
    if (!legal || !context || Number(player.id)!==Number(opponentIdFor(game,context.playerId)))
      return fail('Dreamsprite: o monstro de destino nao esta mais disponivel.');
    context.targetSlot=legal.slot;context.targetInstanceId=legal.card.instanceId || null;
    context.lonDreamspriteRedirected=true;
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:8687195,
      message:`Dreamsprite: ${player.username} redirecionou o ataque para ${legal.card.name}.`});
    const chainOpened=lonContinueAttackAfterRedirect(game,context);
    return succeeds({choiceResolved:true,chainOpened,attackRedirected:true});
  }
  if (pending.type === 'lon_revival_jam_cost') {
    if (action.decline===true) {
      game.pendingChoice=null;resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,declined:true});
    }
    const picked=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    const corpse=player.graveyard.find(item=>item.instanceId===pending.sourceInstanceId && Number(item.id)===31709826);
    if (!picked || picked.option!=='pay' || !corpse || Number(player.lifePoints)<=1000)
      return fail('Revival Jam: o monstro nao esta no Cemiterio ou nao ha PV suficientes para o custo.');
    player.lifePoints-=1000;
    corpse.lonRevivalJamDueTurn=Number(game.turn)+(Number(game.activePlayerId)===Number(player.id)?2:1);
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_COST',playerId:Number(player.id),cardId:31709826,
      message:`Revival Jam: ${player.username} pagou 1000 PV; a Invocacao ocorrerá na proxima Preparacao propria.`});
    resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,paidLifePoints:1000});
  }
  if (pending.type === 'lon_gilasaurus_revival') {
    if (action.decline===true) {
      game.pendingChoice=null;
      game.log.push({message:`Gilasaurus: ${player.username} recusou Invocar do Cemiterio.`});
      resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,declined:true});
    }
    const chosen=pending.candidates.find(entry=>String(entry.choiceId)===String(action.choiceId));
    const found=chosen && resolveCardRef(game,chosen.ref);
    const zone=firstPsvFreeZone(game,player);
    if (!chosen || !found || found.zone!=='graveyard' || Number(found.player.id)!==Number(player.id)
      || !canReviveFromGraveyard(found.card) || !validPosition(chosen.position) || zone<0
      || lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id)) return fail('Gilasaurus: alvo, zona ou condicao de Invocacao-Especial invalida.');
    const [revived]=player.graveyard.splice(found.index,1);
    const summoned={...makeSummonedMonster(revived,player,chosen.position,'special'),faceDown:false,
      ownerId:Number(revived.ownerId ?? player.id),summonMethod:'effect'};
    player.field.monsters[zone]=summoned;
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:45894482,
      message:`Gilasaurus: ${player.username} Invocou ${summoned.name} do seu Cemiterio em ${chosen.position==='attack'?'Ataque':'Defesa'}.`});
    // Trata Invocacao como evento publico para janelas de resposta (Trap Hole etc).
    const stats=effectiveMonsterStats(game,summoned);
    const context={kind:'summon',playerId:Number(player.id),slot:zone,instanceId:summoned.instanceId,
      summonMethod:'special',position:summoned.position,faceDown:false,
      card:{id:summoned.id,name:summoned.name,atk:stats.atk,faceDown:false}};
    const chainOpened=openResponseWindow(game,context,opponentIdFor(game,player.id));
    if(!chainOpened)resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,specialSummon:true,slot:zone,chainOpened});
  }
  if (pending.type === 'lon_scroll_attribute') {
    const chosen=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    if (!chosen || !['dark','light','earth','water','fire','wind','divine'].includes(chosen.attribute))
      return fail('Escolha um Atributo válido para Scroll of Bewitchment.');
    game.pendingChoice=null;
    const result=applyAction(game,player.id,{...pending.resumeAction,lonDeclaredAttribute:chosen.attribute},options);
    return {...result,choiceResolved:true};
  }
  if (pending.type === 'lon_spirit_phase_position') {
    const phase = pending.phaseKey;
    const expected = phase === 'STANDBY' ? 'aqua_spirit' : 'garuda_the_wind_spirit';
    const expectedId = phase === 'STANDBY' ? 40916023 : 12800777;
    const declining = action.decline === true;
    const chosen = declining ? null : pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!declining && !chosen) return fail('Escolha um monstro do oponente ou recuse o efeito de fase.');
    if (phase !== 'STANDBY' && phase !== 'END') return fail('Fase do Espírito inválida.');
    if (Number(game.activePlayerId) === Number(player.id) || game.phase !== phase)
      return fail('O efeito do Espírito só pode ser usado na fase indicada do adversário.');
    const source = player.field.monsters.find(monster => monster && !monster.faceDown
      && monster.instanceId === pending.sourceInstanceId && Number(monster.id) === expectedId
      && getEffectDefinition(monster)?.key === expected);
    if (!declining && (!source || isSkillDrainActive(game))) return fail('O Espírito não está disponível para resolver o efeito.');
    let target = null;
    if (!declining) {
      const hit = resolveCardRef(game,chosen.ref);
      if (!hit || hit.zone !== 'monster' || Number(hit.player.id) !== Number(game.activePlayerId)
        || !lonSpiritCanChangePosition(game,hit.card)) return fail('O monstro escolhido deixou de ser um alvo válido.');
      target = hit.card;
    }
    game.pendingChoice = null;
    if (source) source.lonSpiritPositionUsedTurn = Number(game.turn);
    if (target) {
      const old = target.position || 'attack';
      target.position = old === 'attack' ? 'defense' : 'attack';
      target.positionChangedThisTurn = true;
      if (phase === 'STANDBY') target.lonAquaLockedTurn = Number(game.turn);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:expectedId,
        cardName:source?.name || pending.sourceCard?.name,
        message:`${source?.name || pending.sourceCard?.name}: ${target.name} mudou para ${target.position === 'attack' ? 'Ataque' : 'Defesa'}${phase === 'STANDBY' ? ' e não poderá mudar de posição durante este turno' : ''}.`});
      queuePositionChangeEffect(game,target,game.players[Number(game.activePlayerId)],old,target.position);
      resolvePendingTriggers(game);
    } else {
      game.log.push({message:`${pending.sourceCard?.name || 'Espírito'}: ${player.username} recusou a mudança de posição.`});
    }
    if (!game.pendingChoice && openNextLonSpiritPhaseChoice(game,phase))
      return succeeds({choiceResolved:true,choicePending:true,declined:declining});
    if (phase === 'END') {
      if (!game.pendingChoice) return openFinalPhaseResponseWindow(game,game.players[Number(game.activePlayerId)]);
      game.lonGarudaNeedsFinalWindow = true;
    } else if (!game.pendingChoice) game.phase=game.standbyWindowOpen ? 'STANDBY' : 'MAIN1';
    return succeeds({choiceResolved:true,changed:!!target,declined:declining});
  }
  if (pending.type === 'ra_normal_summon_lp') {
    if (action.decline !== true && String(action.choiceId) !== 'pay') return fail('Escolha pagar PV ou recusar o efeito de Rá.');
    game.pendingChoice = null;
    const current=player.field.monsters[Number(pending.sourceSlot)];
    const stillRa=current && current.instanceId === pending.sourceInstanceId
      && !current.faceDown && getEffectDefinition(current)?.key === 'the_winged_dragon_of_ra';
    let paid=0;
    if (action.decline !== true && stillRa && !isSkillDrainActive(game) && Number(player.lifePoints)>100) {
      paid=Number(player.lifePoints)-100;
      player.lifePoints=100;
      current.raLpBonus=paid;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:10000010,cardName:current.name,
        message:`Rá: ${player.username} pagou ${paid} PV, ficando com 100 PV. Rá ganhou ${paid} ATK e DEF.`});
    } else if (action.decline === true) {
      game.log.push({message:`Rá: ${player.username} optou por não pagar PV na Invocação-Normal.`});
    }
    if (!game.chain) resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,paid,declined:action.decline===true});
  }
  if (pending.type === 'cyber_jar_position') {
    const selected = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!selected || !['attack','defense'].includes(selected.option))
      return fail('Cyber Jar: escolha Ataque ou Defesa.');
    const current = game.pendingCyberJar?.queue?.[0];
    if (!current || Number(current.playerId) !== Number(player.id)) return fail('Cyber Jar: a escolha não está mais disponível.');
    const zone = firstPsvFreeZone(game, player);
    if (zone < 0) return fail('Cyber Jar: não existe Zona de Monstros livre.');
    const position = selected.option;
    const faceDown = position === 'defense' && !isPsvLightInterventionActive(game);
    const monster = {...makeSummonedMonster(current.card, player, position, 'special'),
      position, faceDown, ownerId:Number(current.card.ownerId ?? player.id), summonMethod:'special'};
    player.field.monsters[zone] = monster;
    game.pendingCyberJar.queue.shift();
    game.pendingChoice = null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:'Cyber Jar',
      message:`Cyber Jar: ${player.username} Invocou ${monster.name} em ${position === 'attack' ? 'Ataque com a face para cima' : (faceDown ? 'Defesa com a face para baixo' : 'Defesa com a face para cima (Light of Intervention)')}.`});
    if (openNextCyberJarPositionChoice(game)) return succeeds({choiceResolved:true,morePositions:true,specialSummon:true});
    finishSpecialSummonPositionChoice(game);
    return succeeds({choiceResolved:true,specialSummon:true,slot:zone,position,faceDown});
  }
  if (pending.type === 'special_summon_position') {
    if (lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id)) return fail(lonSummonBlockReason(game) || 'Jam Breeding Machine impede Invocacoes de monstros.');
    const selected = pending.candidates.find(candidate => String(candidate.choiceId) === String(action.choiceId));
    if (!selected || !['attack', 'defense'].includes(selected.option))
      return fail('Escolha Ataque ou Defesa para a Invocação-Especial.');
    const position = selected.option;
    const ref = pending.summonQueue?.[0];
    const found = ref ? resolveCardRef(game, ref) : null;
    const slot = firstPsvFreeZone(game, player);
    const key = pending.effectKey;
    const options = pending.summonOptions || {};
    // A janela não move a carta antes da confirmação; referências são
    // revalidadas para impedir Invocações a partir de zonas inválidas.
    let valid = Boolean(found && isMonster(found.card) && slot >= 0);
    if (key === 'monster_reborn') valid &&= found.zone === 'graveyard' && canReviveFromGraveyard(found.card);
    else if (key === 'elegant_egotist') valid &&= ['hand','deck'].includes(found.zone)
      && Number(found.player.id) === Number(player.id) && isHarpieLadySistersCard(found.card) && hasFaceUpHarpieLady(player);
    else if (key === 'the_flute_of_summoning_dragon') valid &&= found.zone === 'hand'
      && Number(found.player.id) === Number(player.id) && isLordOfDFaceUp(game)
      && normalizeRace(found.card.race || '') === 'dragon' && (!isToonMonster(found.card) || found.card.properlySummoned === true);
    else if (key === 'insect_imitation') valid &&= found.zone === 'deck'
      && Number(found.player.id) === Number(player.id) && !isExtraDeckMonster(found.card)
      && normalizeRace(found.card.race || '') === 'insect'
      && Number(found.card.level ?? found.card.level_value) === Number(options.level) + 1;
    else if (key === 'last_will') valid &&= found.zone === 'deck'
      && Number(found.player.id) === Number(player.id) && Number(found.card.atk || 0) <= 1500;
    else return fail('Este efeito não permite selecionar a posição dessa maneira.');
    game.pendingChoice = null;
    let summoned = null;
    let chainOpened = false;
    if (valid && key !== 'monster_reborn') {
      if (found.zone === 'hand') {
        const energyPayment = payChainEnergy(game, player, 1, `Invocar ${found.card.name} por ${pending.sourceCard.name}`);
        valid = Boolean(energyPayment.ok);
      }
      if (valid) {
        const fromZone = found.zone;
        const [taken] = found.list.splice(found.index, 1);
        const faceDown = key === 'insect_imitation' && position === 'defense' && !isPsvLightInterventionActive(game);
        summoned = { ...makeSummonedMonster(taken, player, position, 'special'), faceDown,
          ownerId: Number(taken.ownerId ?? player.id), summonMethod: key === 'insect_imitation' ? 'effect' : 'special' };
        player.field.monsters[slot] = summoned;
        if (fromZone === 'deck') shuffle(player.deck);
        if (key === 'last_will') {
          // Last Will invoca fora da resolução imediata da Magia: preserva
          // a janela de resposta à Invocação que já existia no motor.
          const context = {kind: 'summon', playerId: Number(player.id), slot, instanceId: summoned.instanceId,
            summonMethod: 'special', position, card: { id: summoned.id, name: summoned.name, atk: summoned.atk }};
          chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
        }
      }
    } else if (valid) {
      valid = reviveFromGraveyard(game, { playerId: Number(player.id), sourceCard: pending.sourceCard }, ref, false, position);
      summoned = valid ? player.field.monsters.find(card => card?.instanceId === found.card.instanceId) : null;
    }
    game.log.push({eventType: 'EFFECT_RESOLVED', playerId: Number(player.id),
      cardId: Number(pending.sourceCard?.id), cardName: pending.sourceCard?.name,
      message: valid && summoned
        ? `${pending.sourceCard.name}: ${player.username} Invocou ${summoned.name} em ${position === 'attack' ? 'Ataque' : 'Defesa'} com a face para ${summoned.faceDown ? 'baixo' : 'cima'}.`
        : `${pending.sourceCard.name}: a Invocação-Especial não pôde ser concluída.`});
    const remaining = (pending.summonQueue || []).slice(1);
    if (remaining.length && valid && firstPsvFreeZone(game, player) >= 0
      && openSpecialSummonPositionChoice(game, player, pending.sourceCard, key, remaining, options))
      return succeeds({choiceResolved:true,specialSummon: Boolean(summoned),morePositions:true});
    if (key === 'last_will' && chainOpened) return succeeds({choiceResolved:true,specialSummon:Boolean(summoned),chainOpened:true});
    finishSpecialSummonPositionChoice(game);
    return succeeds({choiceResolved:true,specialSummon:Boolean(summoned),slot: summoned ? slot : -1,position});
  }
  if (pending.type === 'psv_major_riot_summon') {
    if (lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id)) return fail(lonSummonBlockReason(game) || 'Jam Breeding Machine impede Invocacoes de monstros.');
    const selected=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    const found=selected && resolveCardRef(game,selected.ref);
    const state=game.psvMajorRiotPending;
    const slot=firstPsvFreeZone(game,player);
    if (!state || !found || found.zone!=='hand' || Number(found.player.id)!==Number(player.id)
      || !isMainDeckNormalSummon(found.card) || psvCardProhibited(game,found.card) || slot<0)
      return fail('Major Riot: escolha um monstro válido da sua mão para uma Zona livre.');
    const [card]=player.hand.splice(found.index,1);
    player.field.monsters[slot]={...makeSummonedMonster(card,player,'defense','special'),faceDown:true,
      ownerId:Number(card.ownerId ?? player.id)};
    state.remaining[player.id]--;
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Major Riot',message:`Major Riot: ${player.username} Invocou 1 monstro em Defesa face-down.`});
    if (!psvRiotNextChoice(game)) {
      if(game.pendingResolution)resumePendingChainResolution(game);else resolvePendingTriggers(game);
    }
    return succeeds({choiceResolved:true,specialSummon:true});
  }
  if (pending.type === 'psv_prohibition_name') {
    const selected = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!selected?.name || !PSV_PUBLIC_CARD_NAMES.includes(selected.name)) return fail('Selecione um nome válido para Prohibition.');
    game.pendingChoice=null;
    const result=applyAction(game,player.id,{...pending.resumeAction,psvDeclaredName:selected.name},options);
    return {...result,choiceResolved:true};
  }
  if (pending.type === 'psv_insect_imitation') {
    if (lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id)) return fail(lonSummonBlockReason(game) || 'Jam Breeding Machine impede Invocacoes de monstros.');
    const selected = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!selected) return fail('Escolha um monstro Inseto válido no seu Deck.');
    const found = resolveCardRef(game, selected.ref);
    const slot = firstPsvFreeZone(game, player);
    if (!found || found.zone !== 'deck' || Number(found.player.id) !== Number(player.id)
      || !isMonster(found.card) || isExtraDeckMonster(found.card)
      || normalizeRace(found.card.race) !== 'insect'
      || Number(found.card.level ?? found.card.level_value) !== Number(pending.level) + 1 || slot < 0) {
      return fail('O Inseto escolhido não está mais disponível ou a Zona de Monstros está ocupada.');
    }
    game.pendingChoice = null;
    openSpecialSummonPositionChoice(game, player, pending.sourceCard, 'insect_imitation', [selected.ref], {level:pending.level});
    return succeeds({choiceResolved:true,awaitingPosition:true});
  }
  if (pending.type === 'psv_shallow_grave') {
    const selected = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!selected) return fail('Escolha um monstro do seu Cemitério.');
    const found = resolveCardRef(game, selected.ref);
    if (!found || found.zone !== 'graveyard' || Number(found.player.id) !== Number(player.id)
      || !canReviveFromGraveyard(found.card) || (firstPsvFreeZone(game, player) < 0))
      return fail('O monstro deixou de ser válido ou não há Zona de Monstros livre.');
    const selections = {...pending.selections, [Number(player.id)]:selected.ref};
    const rivalId = opponentIdFor(game, player.id);
    const rival = game.players[Number(rivalId)];
    game.pendingChoice = null;
    if (!selections[Number(rivalId)] && rival && openPsvShallowGraveChoice(game, pending.sourceCard, rival.id, selections))
      return succeeds({choiceResolved:true,opponentChoicePending:true});
    // As escolhas são mantidas até os dois duelistas concluírem; não mover as
    // cartas antecipadamente para evitar informar o monstro escondido.
    const entries = game.playerOrder.map(id => ({owner:game.players[id],found:resolveCardRef(game,selections[Number(id)])}));
    if (entries.some(({owner,found}) => !owner || !found || found.zone !== 'graveyard'
      || Number(found.player.id) !== Number(owner.id) || !canReviveFromGraveyard(found.card)
      || (firstPsvFreeZone(game, owner) < 0))) {
      game.log.push({message:'The Shallow Grave: a seleção perdeu validade; ninguém foi Invocado.'});
    } else {
      const faceDown = !isPsvLightInterventionActive(game);
      for (const {owner,found} of entries) {
        const zone = firstPsvFreeZone(game, owner);
        const [revived] = owner.graveyard.splice(found.index,1);
        owner.field.monsters[zone] = {...makeSummonedMonster(revived,owner,'defense','special'),
          faceDown,position:'defense',ownerId:Number(revived.ownerId ?? owner.id),summonMethod:'effect'};
      }
      game.log.push({eventType:'EFFECT_RESOLVED',cardName:'The Shallow Grave',
        message:`The Shallow Grave: ambos os jogadores Invocaram um monstro em Defesa ${faceDown ? 'com a face para baixo' : 'com a face para cima por Light of Intervention'}.`});
    }
    if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,specialSummon:true});
  }
  if (pending.type === 'psv_bubonic_vermin') {
    const deck = player.deck;
    const chosen = pending.candidates.find(candidate => String(candidate.choiceId) === String(action.choiceId));
    if (action.decline !== true && !chosen) return fail('Escolha uma cópia do Deck ou recuse o efeito de Bubonic Vermin.');
    game.pendingChoice = null;
    if (action.decline === true) {
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, declined: true });
    }
    const index = deck.findIndex(item => (chosen.deckInstanceId && item.instanceId === chosen.deckInstanceId)
      || (!chosen.deckInstanceId && item === deck[chosen.ref.index] && normalizeEffectText(item?.name) === 'bubonic vermin'));
    const zone = firstPsvFreeZone(game, player);
    if (index < 0 || zone < 0 || normalizeEffectText(deck[index]?.name) !== 'bubonic vermin') {
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    const [taken] = deck.splice(index, 1);
    const faceDown = !isPsvLightInterventionActive(game);
    player.field.monsters[zone] = { ...makeSummonedMonster(taken, player, 'defense', 'special'),
      faceDown, position: 'defense' };
    shuffle(deck);
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard?.id),
      cardName: 'Bubonic Vermin', message: `Bubonic Vermin: ${player.username} Invocou outra cópia de seu Deck em Defesa ${faceDown ? 'com a face para baixo' : 'com a face para cima por Light of Intervention'} e embaralhou o Deck.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, specialSummon: true, slot: zone, faceDown });
  }
  if (pending.type === 'psv_invitation_target') {
    const chosen = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!chosen) return fail('Escolha um monstro adversário para Invitation to a Dark Sleep.');
    game.pendingChoice = null;
    const source = findMonsterByInstanceId(game, pending.sourceInstanceId);
    const target = resolveCardRef(game, chosen.ref);
    if (source && !source.card.faceDown && getEffectDefinition(source.card)?.key === 'invitation_to_a_dark_sleep'
      && target?.zone === 'monster' && target.player.id !== source.player.id
      && !isSkillDrainActive(game)) {
      source.card.psvInvitationTargetInstanceId = target.card.instanceId;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(source.card.id),
        cardName:source.card.name,message:'Invitation to a Dark Sleep: um monstro do adversário não poderá atacar enquanto o monstro que o selecionou continuar com a face para cima.'});
    }
    if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
    return succeeds({choiceResolved:true, targetSelected:Boolean(target)});
  }
  if (pending.type === 'psv_vampire_baby') {
    const selected = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (action.decline !== true && !selected) return fail('Escolha uma vítima válida ou recuse Vampire Baby.');
    game.pendingChoice = null;
    const source = findMonsterByInstanceId(game,pending.sourceInstanceId);
    if (source) delete source.card.psvVampireVictims;
    let revived = false;
    if (selected && action.decline !== true && source && source.player.id === player.id && !source.card.faceDown
      && getEffectDefinition(source.card)?.key === 'vampire_baby' && !isSkillDrainActive(game)) {
      const found = resolveCardRef(game, selected.ref);
      const freeSlot = firstPsvFreeZone(game, player);
      if (found && found.zone === 'graveyard' && freeSlot >= 0
        && selected.victimInstanceId === found.card.instanceId && canReviveFromGraveyard(found.card)) {
        const [victim] = found.player.graveyard.splice(found.index,1);
        const originalOwnerId = Number(victim.ownerId ?? found.player.id);
        const summoned = makeSummonedMonster(clearMonsterFieldState(victim),player,'attack','special');
        summoned.ownerId = originalOwnerId;
        summoned.faceDown = false;
        player.field.monsters[freeSlot] = summoned;
        revived = true;
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(source.card.id),cardName:source.card.name,
          message:`Vampire Baby: ${player.username} Invocou ${victim.name} do Cemitério adversário em Ataque.`});
      }
    }
    resolvePendingTriggers(game);
    return succeeds({choiceResolved:true,revived,declined:action.decline === true});
  }
  if (pending.type === 'psv_inspection') {
    const controller = game.players[Number(pending.controllerId)];
    const rival = game.players[Number(game.activePlayerId)];
    const active = controller?.field.spells.find(card => card && !card.faceDown && card.activated
      && card.instanceId === pending.sourceInstanceId && getEffectDefinition(card)?.key === 'inspection');
    const declining = action.decline === true;
    if (!declining && !pending.candidates.some(c => String(c.choiceId) === String(action.choiceId)))
      return fail('Escolha inspecionar ou recusar Inspection.');
    game.pendingChoice = null;
    let inspected = false;
    if (!declining && active && rival && rival.id !== controller.id && Number(controller.lifePoints) > 500 && rival.hand.length) {
      controller.lifePoints -= 500;
      const randomIndex = Math.floor(Math.random() * rival.hand.length);
      showPrivateCardReveal(game, controller, active,
        'Inspection: 1 carta aleatória da mão do adversário (visível apenas a você).',
        [{ ...rival.hand[randomIndex], ownerId: Number(rival.id), ownerName: rival.username, zoneLabel: 'MÃO ADVERSÁRIA' }]);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(controller.id), cardName: active.name,
        message: `Inspection: ${controller.username} pagou 500 LP e observou privadamente uma carta aleatória.` });
      inspected = true;
    }
    if (!openNextPsvInspectionChoice(game)) game.phase = game.standbyWindowOpen ? 'STANDBY' : 'MAIN1';
    return succeeds({ choiceResolved: true, inspected, declined: declining });
  }
  if (pending.canDecline && action.decline === true) {
    game.pendingChoice = null;
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard?.id), cardName: pending.sourceCard?.name,
      message: `${pending.sourceCard?.name || 'Efeito opcional'}: ${player.username} recusou o efeito opcional; nenhuma carta ou LP foi oferecida.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, declined: true });
  }

  const isMulti = ['effect_multi_target', 'effect_multi_choice', 'hand_limit_discard', 'psv_forced_requisition'].includes(pending.type);
  let selectedCandidates = [];
  if (isMulti) {
    const ids = Array.isArray(action.choiceIds) ? action.choiceIds.map(String) : [];
    if (new Set(ids).size !== ids.length) return fail('Selecione cartas diferentes, sem repetir a mesma opção.');
    selectedCandidates = ids.map(id => pending.candidates.find(candidate => String(candidate.choiceId) === id)).filter(Boolean);
    if (selectedCandidates.length !== ids.length || selectedCandidates.length < Number(pending.minSelect ?? 1)
      || selectedCandidates.length > Number(pending.maxSelect ?? pending.candidates.length)) {
      return fail(`Selecione entre ${Number(pending.minSelect || 1)} e ${Number(pending.maxSelect || pending.candidates.length)} carta(s) válidas.`);
    }
  } else {
    const chosen = pending.candidates.find(candidate => String(candidate.choiceId) === String(action.choiceId));
    if (!chosen) return fail('Escolha uma das cartas válidas exibidas no painel.');
    selectedCandidates = [chosen];
  }

  if (pending.type === 'effect_multi_target' && ['two_pronged_attack', 'share_the_pain'].includes(pending.effectKey)) {
    const ownCount = selectedCandidates.filter(candidate => Number(candidate.ownerId) === Number(player.id)).length;
    const opponentCount = selectedCandidates.length - ownCount;
    const valid = pending.effectKey === 'two_pronged_attack'
      ? selectedCandidates.length === 3 && ownCount === 2 && opponentCount === 1
      : selectedCandidates.length === 2 && ownCount === 1 && opponentCount === 1;
    if (!valid) return fail(pending.effectKey === 'two_pronged_attack'
      ? 'Two-Pronged Attack exige exatamente 2 monstros seus e 1 monstro do oponente. Ajuste as cartas selecionadas.'
      : 'Share the Pain exige exatamente 1 monstro seu e 1 do oponente. Ajuste as cartas selecionadas.');
  }

  const chosen = selectedCandidates[0];

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_chosen_monster') {
    const found=resolveCardRef(game,chosen?.ref);
    const source=player.hand.find(card=>card && card.instanceId===pending.sourceCard?.instanceId);
    if(!found || found.zone!=='hand' || Number(found.player.id)!==Number(player.id)
      || !isMonster(found.card) || isRitualMonster(found.card) || isExtraDeckMonster(found.card) || !source)
      return fail('Chosen One: o Monstro escolhido nao esta mais disponivel na mao.');
    const candidates=player.hand.map((card,index)=>({card,index}))
      .filter(({card})=>card!==source && card!==found.card && isSpellOrTrap(card))
      .map(({card,index})=>({card,ownerId:Number(player.id),zone:'hand',index,
        ref:{ownerId:Number(player.id),zone:'hand',index,...(card.instanceId?{instanceId:card.instanceId}:{})}}));
    if(candidates.length<2)return fail('Chosen One exige exatamente duas outras cartas nao-Monstro.');
    game.pendingChoice=null;
    openEffectMultiChoice(game,player,source,'chosen_one',candidates,
      'Chosen One: escolha duas Magias ou Armadilhas da mao. Uma das 3 cartas sera sorteada pelo servidor.',
      2,2,'lon_chosen_spells',{...pending.resumeAction,lonChosenMonsterRef:{...chosen.ref}});
    return succeeds({choicePending:true,effectKey:'chosen_one'});
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_chosen_spells') {
    const source=player.hand.find(card=>card && card.instanceId===pending.sourceCard?.instanceId);
    const mon=resolveCardRef(game,pending.resumeAction?.lonChosenMonsterRef);
    const found=selectedCandidates.map(item=>resolveCardRef(game,item.ref));
    if(!source || !mon || mon.zone!=='hand' || Number(mon.player.id)!==Number(player.id)
      || !isMonster(mon.card) || isRitualMonster(mon.card) || isExtraDeckMonster(mon.card)
      || found.length!==2 || found.some(x=>!x || x.zone!=='hand' || Number(x.player.id)!==Number(player.id)
        || !isSpellOrTrap(x.card) || x.card===source || x.card===mon.card)
      || found[0].card===found[1].card) return fail('Chosen One: as tres cartas selecionadas precisam estar na mao.');
    game.pendingChoice={id:makeChoiceId(game,'lon-chosen-position',2),type:'lon_chosen_one_position',
      playerId:Number(player.id),sourceCard:{...source},prompt:'Chosen One: selecione a posicao de Invocacao caso o Monstro seja sorteado.',
      resumeAction:{...pending.resumeAction,lonChosenOneRefs:[{...pending.resumeAction.lonChosenMonsterRef},...selectedCandidates.map(x=>({...x.ref}))]},
      candidates:[{choiceId:makeChoiceId(game,'chosen-atk',0),option:'attack',ownerId:Number(player.id),card:{id:0,name:'Ataque',type:'Posicao de Invocacao'}},
        {choiceId:makeChoiceId(game,'chosen-def',1),option:'defense',ownerId:Number(player.id),card:{id:0,name:'Defesa',type:'Posicao de Invocacao'}}]};
    return succeeds({choicePending:true,effectKey:'chosen_one'});
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_skull_target') {
    const source=player.field.spells.find(card=>card && card.instanceId===pending.sourceCard?.instanceId
      && Number(card.id)===6733059 && getEffectDefinition(card)?.key==='skull_lair'
      && !card.faceDown && card.activated);
    const found=resolveCardRef(game,chosen?.ref);
    const legal=lonSkullTargets(game,player).some(candidate=>candidate.ref.ownerId===Number(found?.player.id)
      && candidate.slot===found?.index && candidate.card===found?.card);
    if (!source || !legal || isPsvJinzoActive(game)) return fail('Skull Lair exige Armadilha ativa e um monstro face-up de Nivel valido.');
    const level=Number(found.card.level ?? found.card.level_value);
    const fieldCost=lonSpiritEliminationActive(game,player);
    const choices=lonSpiritBanishCostCandidates(game,player);
    game.pendingChoice=null;
    if (!openEffectMultiChoice(game,player,source,'skull_lair',choices,
        `Skull Lair: escolha exatamente ${level} monstro(s) ${fieldCost?'do campo':'do seu Cemitério'} para banir como custo.`,
        level,level,'lon_skull_cost',{...pending.resumeAction,lonSkullTarget:{...chosen.ref}}))
      return fail('Skull Lair: custo indisponível.');
    return succeeds({choicePending:true,effectKey:'skull_lair',costChoicePending:true});
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_skull_cost') {
    const source=player.field.spells.find(card=>card && card.instanceId===pending.sourceCard?.instanceId
      && Number(card.id)===6733059 && getEffectDefinition(card)?.key==='skull_lair'
      && !card.faceDown && card.activated);
    const target=resolveCardRef(game,pending.resumeAction?.lonSkullTarget);
    const live=selectedCandidates.map(candidate=>resolveCardRef(game,candidate.ref));
    const legal=lonSkullTargets(game,player).some(candidate=>candidate.card===target?.card
      && candidate.slot===target?.index && Number(candidate.ownerId)===Number(target?.player.id));
    const fieldCost=lonSpiritEliminationActive(game,player);
    if (!source || !target || !legal || Number(target.card.level ?? target.card.level_value)!==live.length
      || isPsvJinzoActive(game) || (!fieldCost && lonKycooPreventsGraveBanish(game,player.id))
      || !lonSpiritBanishCostValid(game,player,live,fieldCost))
      return fail('Skull Lair: os monstros de custo ou o alvo de Nivel equivalente nao sao mais validos.');
    const before=player.graveyard.slice(),priorField=player.field.monsters.slice(),priorBanished=player.banished.slice();
    lonSpiritPayBanishCost(game,player,live,fieldCost);
    source.lonSkullPendingPaidCount=live.length;
    source.lonSkullPendingTarget={...pending.resumeAction.lonSkullTarget};
    game.pendingChoice=null;
    const result=applyAction(game,player.id,{...(pending.resumeAction||{})},options);
    if(!result.ok) {player.graveyard=before;player.field.monsters=priorField;player.banished=priorBanished;
      delete source.lonSkullPendingPaidCount;delete source.lonSkullPendingTarget;}
    return {...result,choiceResolved:result.ok,banishedCount:result.ok?live.length:0};
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_bazoo_banish_cost') {
    const source = player.field.monsters.find(monster => monster && !monster.faceDown
      && monster.instanceId === pending.sourceCard?.instanceId && Number(monster.id) === 40133511
      && getEffectDefinition(monster)?.key === 'bazoo_the_soul_eater');
    const live = selectedCandidates.map(candidate => resolveCardRef(game,candidate.ref));
    const fieldCost=lonSpiritEliminationActive(game,player);
    if (!source || Number(game.activePlayerId) !== Number(player.id) || !['MAIN1','MAIN2'].includes(game.phase)
      || isSkillDrainActive(game) || (!fieldCost && lonKycooPreventsGraveBanish(game,player.id))
      || Number(source.effectUsedTurn) === Number(game.turn)
      || live.some(hit=>hit?.card===source)
      || !lonSpiritBanishCostValid(game,player,live,fieldCost))
      return fail('Bazoo exige de 1 a 3 monstros proprios distintos e efeito disponivel.');
    const before=player.graveyard.slice(),priorField=player.field.monsters.slice(),priorBanished=player.banished.slice();
    lonSpiritPayBanishCost(game,player,live,fieldCost);
    source.lonBazooPendingPaidCount=live.length;
    game.pendingChoice=null;
    const result=applyAction(game,player.id,{...(pending.resumeAction||{})},options);
    if (!result.ok) { player.graveyard=before;player.field.monsters=priorField;player.banished=priorBanished;delete source.lonBazooPendingPaidCount; }
    return {...result,choiceResolved:result.ok,banishedCount:result.ok?live.length:0};
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_kycoo_battle_banish') {
    const source=player.field.monsters.find(monster=>monster && !monster.faceDown
      && monster.instanceId===pending.sourceCard?.instanceId && Number(monster.id)===88240808
      && getEffectDefinition(monster)?.key==='kycoo_the_ghost_destroyer');
    const enemy=game.players[Number(opponentIdFor(game,player.id))];
    const live=selectedCandidates.map(candidate=>resolveCardRef(game,candidate.ref));
    if (!source || isSkillDrainActive(game) || live.some(hit=>!hit || hit.zone!=='graveyard'
      || Number(hit.player.id)!==Number(enemy.id) || !isMonster(hit.card))
      || new Set(live.map(hit=>hit.card.instanceId||`slot:${hit.index}`)).size!==live.length)
      return fail('Kycoo exige monstros distintos que ainda estejam no Cemiterio rival.');
    for(const hit of [...live].sort((a,b)=>b.index-a.index)) {
      const [removed]=enemy.graveyard.splice(hit.index,1);
      (game.players[Number(removed.ownerId)]||enemy).banished.push({...removed,faceDown:false});
    }
    game.pendingChoice=null;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:88240808,
      cardName:source.name,message:`Kycoo the Ghost Destroyer: baniu ${live.length} monstro(s) do Cemiterio rival apos causar dano de batalha.`});
    return succeeds({choiceResolved:true,banishedCount:live.length});
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'lon_tribute_two_cost') {
    if (lonMaskOfRestrictActive(game)) return fail('Mask of Restrict impede pagar Tributos.');
    const slots=selectedCandidates.map(candidate=>Number(candidate.ref?.slot));
    if (slots.length!==2 || new Set(slots).size!==2 || slots.some(slot=>!Number.isInteger(slot)
      || slot<0 || slot>4 || !isMonster(player.field.monsters[slot])
      || (selectedCandidates.find(c=>Number(c.ref?.slot)===slot)?.ref?.instanceId
        && player.field.monsters[slot]?.instanceId!==selectedCandidates.find(c=>Number(c.ref?.slot)===slot)?.ref?.instanceId)))
      return fail('Os dois monstros escolhidos não são mais Tributos válidos.');
    game.pendingChoice=null;
    return applyAction(game,player.id,{...(pending.resumeAction||{}),lonTributeSlots:slots},options);
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'obelisk_tribute_cost') {
    if (lonMaskOfRestrictActive(game)) return fail('Mask of Restrict impede pagar Tributos.');
    const slots=selectedCandidates.map(candidate=>Number(candidate.ref?.slot));
    if (slots.length!==2 || new Set(slots).size!==2 || slots.some(slot=>!Number.isInteger(slot)
      || slot<0 || slot>4 || !isMonster(player.field.monsters[slot])
      || (selectedCandidates.find(candidate=>Number(candidate.ref?.slot)===slot)?.ref?.instanceId
        && player.field.monsters[slot]?.instanceId!==selectedCandidates.find(candidate=>Number(candidate.ref?.slot)===slot).ref.instanceId)))
      return fail('Os monstros escolhidos para o Obelisco deixaram de ser Tributos válidos.');
    game.pendingChoice=null;
    return applyAction(game,player.id,{...(pending.resumeAction||{}),obeliskTributeSlots:slots},options);
  }
  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'spell_ruler_equip_recycle_tribute') {
    if (lonMaskOfRestrictActive(game)) return fail('Mask of Restrict impede pagar Tributos.');
    const found = resolveCardRef(game, chosen?.ref);
    const cardIndex = player.graveyard.findIndex(card => pending.sourceCard?.instanceId
      ? card?.instanceId === pending.sourceCard.instanceId
      : Number(card?.id) === Number(pending.sourceCard?.id) && getEffectDefinition(card)?.key === 'axe_of_despair');
    if (!found || found.zone !== 'monster' || Number(found.player.id) !== Number(player.id) || cardIndex < 0) {
      return fail('Axe of Despair: o monstro ou a própria Magia deixou de ser válido. Escolha novamente ou recuse o efeito.');
    }
    const tributed = sendFieldMonsterToDestination(game, player.id, found.index, 'graveyard', { destroyed: false });
    if (!tributed || !returnSpellRulerEquipToDeck(player, pending.sourceCard)) {
      return fail('Axe of Despair não conseguiu concluir o Tributo e o retorno ao Deck.');
    }
    game.pendingChoice = null;
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `Axe of Despair: ${player.username} ofereceu ${tributed.name} como Tributo e devolveu Axe of Despair ao topo do Deck.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, tributed: true, returnedToDeck: true });
  }

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'spell_ruler_equip_recycle_pay_lp') {
    const cardIndex = player.graveyard.findIndex(card => pending.sourceCard?.instanceId
      ? card?.instanceId === pending.sourceCard.instanceId
      : Number(card?.id) === Number(pending.sourceCard?.id));
    if (!chosen || cardIndex < 0 || Number(player.lifePoints) <= 500) {
      return fail('O pagamento de 500 LP não é mais possível ou a carta já deixou o Cemitério. Recuse o efeito ou confira a situação do duelo.');
    }
    player.lifePoints -= 500;
    if (!returnSpellRulerEquipToDeck(player, pending.sourceCard)) {
      player.lifePoints += 500;
      return fail('A Magia de Equipamento não está mais no Cemitério; os 500 LP foram restituídos.');
    }
    game.pendingChoice = null;
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `${pending.sourceCard.name}: ${player.username} pagou 500 LP e devolveu a carta ao topo do Deck.` });
    finishIfLifePointsReachedZero(game);
    if (game.status === 'active') {
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
    }
    return succeeds({ choiceResolved: true, paidLifePoints: 500, returnedToDeck: true });
  }

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'painful_choice_select_five') {
    const resolved = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
    if (resolved.length !== 5 || resolved.some(({ found }) => !found || found.zone !== 'deck'
      || Number(found.player.id) !== Number(pending.playerId))) {
      return fail('Painful Choice exige exatamente 5 cartas que ainda estejam no seu Deck. Selecione novamente.');
    }
    const refs = resolved.map(({ found }) => ({ ownerId: Number(found.player.id), zone: 'deck',
      index: found.index, ...(found.card.instanceId ? { instanceId: found.card.instanceId } : {}) }));
    if (new Set(refs.map(ref => ref.instanceId || `deck:${ref.index}`)).size !== 5) {
      return fail('Painful Choice exige cinco cartas diferentes do Deck.');
    }
    const opponentId = opponentIdFor(game, player.id);
    const opponent = game.players[Number(opponentId)];
    if (!opponent) return fail('Não foi possível identificar o oponente para concluir Painful Choice.');
    game.pendingChoice = {
      id: makeChoiceId(game, 'painful-choice-opponent', refs.length), type: 'effect_multi_choice',
      playerId: Number(opponent.id), sourceCard: { ...pending.sourceCard }, effectKey: 'painful_choice',
      effectControllerId: Number(player.id), filterKey: 'painful_choice_choose_one',
      prompt: `Painful Choice: escolha 1 das 5 cartas reveladas para adicionar à mão de ${player.username}. As outras 4 irão ao Cemitério.`,
      minSelect: 1, maxSelect: 1,
      candidates: refs.map((ref, index) => {
        const found = resolveCardRef(game, ref);
        return { choiceId: makeChoiceId(game, 'painful-choice-revealed', index), ref,
          card: found ? { ...found.card } : {}, ownerId: Number(player.id), hidden: false };
      })
    };
    game.log.push({ eventType: 'EFFECT_CARD_CHOICE', playerId: Number(opponent.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `${pending.sourceCard.name}: ${player.username} revelou cinco cartas; ${opponent.username} deve escolher uma para a mão dele.` });
    return succeeds({ choiceResolved: true, opponentChoicePending: true });
  }

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'painful_choice_choose_one') {
    const controller = game.players[Number(pending.effectControllerId)];
    const chosenFound = resolveCardRef(game, chosen.ref);
    const refs = pending.candidates.map(candidate => candidate.ref);
    const selected = refs.map(ref => resolveCardRef(game, ref));
    if (!controller || Number(controller.id) === Number(player.id) || !chosenFound || chosenFound.zone !== 'deck'
      || Number(chosenFound.player.id) !== Number(controller.id) || selected.length !== 5
      || selected.some(found => !found || found.zone !== 'deck' || Number(found.player.id) !== Number(controller.id))) {
      game.pendingChoice = null;
      game.log.push({ message: `${pending.sourceCard?.name || 'Painful Choice'}: a seleção deixou de ser válida; nenhum card foi movido.` });
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    const selectedInstance = chosenFound.card.instanceId;
    const entries = selected.map(found => ({ index: found.index, card: found.card, chosen: Boolean(selectedInstance
      ? found.card.instanceId === selectedInstance : found.index === chosenFound.index) }));
    if (new Set(entries.map(entry => entry.card.instanceId || `deck:${entry.index}`)).size !== 5) return fail('Painful Choice não pode resolver com cartas repetidas.');
    game.pendingChoice = null;
    for (const entry of entries.sort((a, b) => b.index - a.index)) {
      const [moved] = controller.deck.splice(entry.index, 1);
      if (!moved) continue;
      if (entry.chosen) player.hand.push(moved);
      else moveCardToGraveyard(game, game.players[Number(moved.ownerId)] || controller, moved,
        { ownerId: Number(moved.ownerId ?? controller.id), fromZone: 'deck', byCardEffect: true, effectControllerId: Number(player.id) });
    }
    game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `${pending.sourceCard.name}: ${player.username} adicionou ${chosenFound.card.name} à mão; as outras quatro cartas reveladas foram enviadas ao Cemitério.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    checkExodiaWinCondition(game);
    return succeeds({ choiceResolved: true, addedToHand: true, sentToGraveyard: 4 });
  }

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'final_destiny_discard') {
    const resolved = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
    const sourceInstanceId = pending.sourceCard?.instanceId;
    if (resolved.length !== 5 || resolved.some(({ found }) => !found || found.zone !== 'hand'
      || Number(found.player.id) !== Number(player.id) || (sourceInstanceId && found.card.instanceId === sourceInstanceId))) {
      return fail('Final Destiny exige descartar exatamente 5 outras cartas que ainda estejam na sua mão.');
    }
    game.pendingChoice = null;
    for (const entry of resolved.sort((a, b) => b.found.index - a.found.index)) {
      const [discarded] = player.hand.splice(entry.found.index, 1);
      if (discarded) moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || player, discarded,
        { ownerId: Number(discarded.ownerId ?? player.id), fromZone: 'hand', byCardEffect: false });
    }
    const resumed = { ...(pending.resumeAction || {}), finalDestinyCostPaid: true };
    if (resumed.source === 'hand') {
      const handIndex = player.hand.findIndex(card => sourceInstanceId
        ? card?.instanceId === sourceInstanceId
        : card?.id === pending.sourceCard?.id && card?.name === pending.sourceCard?.name);
      if (handIndex < 0) return fail('Final Destiny não está mais na sua mão depois do pagamento do custo.');
      resumed.handIndex = handIndex;
    }
    const result = applyAction(game, player.id, resumed, options);
    return { ...result, choiceResolved: true, discardedCount: 5 };
  }

  if (pending.type === 'lon_unfriendly_amazon_upkeep') {
    const sourceSlot=player.field.monsters.findIndex(card=>card && !card.faceDown && card.instanceId===pending.sourceInstanceId
      && Number(card.id)===65475294 && getEffectDefinition(card)?.key==='the_unfriendly_amazon');
    if (sourceSlot<0 || isSkillDrainActive(game)) {
      game.pendingChoice=null;openNextLonAmazonUpkeep(game,player);
      return succeeds({choiceResolved:true,upkeepSkipped:true});
    }
    const picked=pending.candidates.find(item=>String(item.choiceId)===String(action.choiceId));
    if(!picked) return fail('Escolha um monstro válido para oferecer como Tributo.');
    const found=resolveCardRef(game,picked.ref);
    if(!found || found.zone!=='monster' || Number(found.player.id)!==Number(player.id)
      || found.card.instanceId===pending.sourceInstanceId)
      return fail('O monstro escolhido não está mais disponível para o Tributo da Amazona.');
    const name=found.card.name;
    const paid=sendFieldMonsterToDestination(game,player.id,found.index,'graveyard',{destroyed:false});
    if(!paid)return fail('Não foi possível realizar o Tributo.');
    game.log.push({eventType:'EFFECT_COST',cardId:65475294,playerId:Number(player.id),
      message:`The Unfriendly Amazon: ${player.username} ofereceu ${name} como Tributo durante a Preparação.`});
    game.pendingChoice=null;openNextLonAmazonUpkeep(game,player);
    return succeeds({choiceResolved:true,amazonUpkeepResolved:true});
  }
  if (pending.type === 'lon_brutality_upkeep') {
    const slot = player.field.spells.findIndex(card => card && !card.faceDown && card.activated
      && card.instanceId === pending.equipInstanceId && Number(card.id) === 82432018
      && getEffectDefinition(card)?.key === 'mask_of_brutality');
    if (slot < 0) {
      game.pendingChoice=null;
      openNextLonBrutalityUpkeep(game,player);
      return succeeds({choiceResolved:true,upkeepSkipped:true});
    }
    if (chosen.option === 'pay') {
      if (Number(player.lifePoints) <= 1000) return fail('Mask of Brutality exige mais de 1000 PV para pagar a manutenção.');
      player.lifePoints -= 1000;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:82432018,
        cardName:'Mask of Brutality',message:`Mask of Brutality: ${player.username} pagou 1000 PV.`});
    } else if (chosen.option === 'destroy') {
      sendFieldSpellToGraveyard(game,player.id,slot);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:82432018,
        cardName:'Mask of Brutality',message:`Mask of Brutality: ${player.username} optou por destruir o Equipamento.`});
    } else return fail('Escolha pagar 1000 PV ou destruir Mask of Brutality.');
    game.pendingChoice=null;
    openNextLonBrutalityUpkeep(game,player);
    return succeeds({choiceResolved:true,brutalityUpkeepResolved:true});
  }

  if (pending.type === 'psv_mirror_wall_upkeep') {
    const slot = player.field.spells.findIndex(card => card && !card.faceDown && card.activated
      && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'mirror_wall' && card.instanceId === pending.wallInstanceId);
    if (slot < 0) {
      game.pendingChoice = null;
      openNextMirrorWallUpkeepChoice(game, player);
      return succeeds({ choiceResolved: true, upkeepSkipped: true });
    }
    const wall = player.field.spells[slot];
    if (chosen.option === 'pay') {
      if (Number(player.lifePoints) <= 2000) return fail('É preciso ter mais de 2000 LP para manter Mirror Wall; escolha destruir a carta.');
      player.lifePoints -= 2000;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(wall.id), cardName: wall.name,
        message: `${wall.name}: ${player.username} pagou 2000 LP para manter a Armadilha.` });
    } else if (chosen.option === 'destroy') {
      sendFieldSpellToGraveyard(game, player.id, slot);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(wall.id), cardName: wall.name,
        message: `${wall.name}: destruída durante a manutenção por decisão do controlador.` });
    } else return fail('Escolha pagar 2000 LP ou destruir Mirror Wall.');
    game.pendingChoice = null;
    openNextMirrorWallUpkeepChoice(game, player);
    return succeeds({ choiceResolved: true, mirrorWallUpkeepResolved: true });
  }

  if (pending.type === 'messenger_of_peace_upkeep') {
    const slot = player.field.spells.findIndex(card => card && !card.faceDown && card.activated
      && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'messenger_of_peace'
      && (pending.messengerInstanceId ? card.instanceId === pending.messengerInstanceId : Number(card.id) === Number(pending.messengerCardId)));
    if (slot < 0) {
      game.pendingChoice = null;
      game.log.push({ message: 'Messenger of Peace deixou o campo antes de sua manutenção; nenhuma cobrança foi realizada.' });
      openNextMessengerOfPeaceUpkeepChoice(game, player);
      return succeeds({ choiceResolved: true, upkeepSkipped: true });
    }
    const messenger = player.field.spells[slot];
    if (chosen.option === 'pay') {
      if (Number(player.lifePoints) <= 100) return fail('Você precisa ter mais de 100 LP para pagar a manutenção de Messenger of Peace. Escolha destruir a carta.');
      player.lifePoints -= 100;
      game.pendingChoice = null;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(messenger.id), cardName: messenger.name,
        message: `${messenger.name}: ${player.username} pagou 100 LP para mantê-la no campo.` });
    } else if (chosen.option === 'destroy') {
      game.pendingChoice = null;
      sendFieldSpellToGraveyard(game, player.id, slot);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(messenger.id), cardName: messenger.name,
        message: `${messenger.name}: ${player.username} decidiu não pagar 100 LP e destruiu a carta.` });
    } else return fail('Escolha pagar 100 LP ou destruir Messenger of Peace.');
    openNextMessengerOfPeaceUpkeepChoice(game, player);
    return succeeds({ choiceResolved: true, messengerUpkeepResolved: true });
  }

  if (pending.type === 'tailor_equip_target') {
    const equipFound = resolveCardRef(game, pending.equipRef);
    const selectedTarget = resolveCardRef(game, chosen.ref);
    const legalTargets = tailorEquipTargetCandidates(game, equipFound);
    const chosenIsLegal = Boolean(selectedTarget && selectedTarget.zone === 'monster'
      && legalTargets.some(candidate => candidate.ref?.instanceId
        ? candidate.ref.instanceId === selectedTarget.card.instanceId
        : candidate.card?.instanceId === selectedTarget.card.instanceId));
    if (!chosenIsLegal) return fail('O novo alvo de Tailor of the Fickle deixou de ser válido. Selecione outro monstro compatível.');
    game.pendingChoice = null;
    const resumed = { ...(pending.resumeAction || {}), equipRef: { ...pending.equipRef }, target: chosen.ref };
    const result = applyAction(game, player.id, resumed, options);
    if (result.ok) continueFinalPhaseIfReady(game);
    return { ...result, choiceResolved: true, equipTargetSelected: true };
  }

  if (pending.type === 'invader_of_the_throne_target') {
    game.pendingChoice = null;
    const targetFound = resolveCardRef(game, chosen.ref);
    const source = findMonsterByInstanceId(game, pending.sourceCard?.instanceId);
    const opponentId = opponentIdFor(game, player.id);
    if (game.phase === 'BATTLE' || !source || Number(source.player.id) !== Number(player.id)
      || !targetFound || targetFound.zone !== 'monster' || Number(targetFound.player.id) !== Number(opponentId)) {
      game.log.push({ message: 'Invader of the Throne: a troca de controle foi cancelada porque a fase, a carta ou o alvo não é mais válido.' });
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    const sourceSlot = source.slot;
    const targetSlot = targetFound.index;
    const sourceCard = source.player.field.monsters[sourceSlot];
    const targetCard = targetFound.player.field.monsters[targetSlot];
    if (!sourceCard || !targetCard || sourceCard.instanceId !== pending.sourceCard.instanceId) {
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    const sourcePreviousController = source.player;
    const targetPreviousController = targetFound.player;
    source.player.field.monsters[sourceSlot] = targetCard;
    targetFound.player.field.monsters[targetSlot] = sourceCard;
    queueSpellRulerControlShiftTrigger(game, sourceCard, sourcePreviousController, targetPreviousController);
    queueSpellRulerControlShiftTrigger(game, targetCard, targetPreviousController, sourcePreviousController);
    game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id), cardId: Number(sourceCard.id), cardName: sourceCard.name,
      message: `${sourceCard.name}: ${player.username} trocou o controle desta carta com ${targetCard.name}.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, controlSwitched: true });
  }

  if (pending.type === 'spear_cretin_target') {
    game.pendingChoice = null;
    const found = resolveCardRef(game, chosen.ref);
    const owner = game.players[Number(player.id)];
    const slot = owner?.field.monsters.findIndex(item => item === null) ?? -1;
    if (!found || found.zone !== 'graveyard' || Number(found.player.id) !== Number(player.id)
      || !canReviveFromGraveyard(found.card) || slot < 0) {
      game.log.push({ message: `Spear Cretin: a escolha de ${player.username} deixou de ser válida; nenhuma carta foi Invocada.` });
      continueSpearCretinResolution(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    const [revived] = found.list.splice(found.index, 1);
    // Light of Intervention also turns face-down Special Summons into face-up
    // Defense Summons (Spear Cretin, The Shallow Grave, etc.).
    const faceDown = !isPsvLightInterventionActive(game);
    const summoned = { ...revived, position: 'defense', faceDown, hasAttacked: false,
      summonedThisTurn: true, specialSummonedThisTurn: true, positionChangedThisTurn: false,
      ownerId: Number(revived.ownerId ?? player.id), summonMethod: 'effect', properlySummoned: true };
    owner.field.monsters[slot] = summoned;
    game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `Spear Cretin: ${player.username} Invocou ${summoned.name} por Invocação-Especial em Defesa com a face para ${faceDown ? 'baixo' : 'cima (Light of Intervention)'}.` });
    continueSpearCretinResolution(game);
    return succeeds({ choiceResolved: true, specialSummon: true, slot, faceDown });
  }

  if (pending.type === 'psv_magic_drain') {
    const target = game.pendingResolution?.chain?.links.find(link => link.id === pending.targetLinkId);
    if (!target) return fail('A Magia original não está mais disponível para esta escolha.');
    if (chosen.option === 'discard') {
      const found = resolveCardRef(game, chosen.ref);
      if (!found || found.zone !== 'hand' || Number(found.player.id) !== Number(player.id) || !isSpellCardOnly(found.card))
        return fail('Escolha uma Magia válida da sua própria mão.');
      const [spell] = player.hand.splice(found.index, 1);
      moveCardToGraveyard(game, game.players[Number(spell.ownerId)] || player, spell,
        {ownerId:Number(spell.ownerId ?? player.id),fromZone:'hand',byCardEffect:false});
      game.log.push({message:`Magic Drain: ${player.username} descartou uma Magia para preservar a ativação de ${target.card.name}.`});
    } else if (chosen.option === 'accept') {
      target.negated = true;
      game.log.push({message:`Magic Drain: ${target.card.name} teve sua ativação negada e será destruída.`});
    } else return fail('Escolha descartar uma Magia ou aceitar a negação.');
    game.pendingChoice = null;
    if (game.pendingResolution) resumePendingChainResolution(game);
    return succeeds({choiceResolved:true,negated:Boolean(target.negated)});
  }
  if (pending.type === 'psv_gamble_coin_call') {
    if (!['heads', 'tails'].includes(chosen?.coinCall)) return fail('Escolha cara ou coroa para Gamble.');
    game.pendingChoice = null;
    const toss = Math.random() < 0.5 ? 'heads' : 'tails';
    const success = chosen.coinCall === toss;
    const drawn = success ? drawPsvAware(game, player, Math.max(0, 5 - player.hand.length)) : 0;
    if (!success) player.psvSkipNextTurn = true;
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: 'Gamble',
      message: `Gamble: ${player.username} escolheu ${chosen.coinCall === 'heads' ? 'cara' : 'coroa'}; saiu ${toss === 'heads' ? 'cara' : 'coroa'}. ${success ? `Comprou ${drawn} carta(s).` : 'Pulará seu próximo turno.'}` });
    markChanceAnimation(game, 'coin', toss, pending.sourceCard, player);
    if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
    checkExodiaWinCondition(game);
    return succeeds({ choiceResolved: true, success, drawn, skipNextTurn: !success });
  }
  if (pending.type === 'psv_drill_bug') {
    if (action.decline === true) {
      game.pendingChoice = null;
      resolvePendingTriggers(game);
      return succeeds({ choiceResolved:true, declined:true });
    }
    const candidate = pending.candidates.find(item => String(item.choiceId) === String(action.choiceId));
    if (!candidate) return fail('Selecione uma cópia válida de Parasite Paracide.');
    const found = resolveCardRef(game, candidate.ref);
    if (!found || found.zone !== 'deck' || Number(found.player.id) !== Number(player.id)
      || !isPsvParasiteParacide(found.card)) return fail('Parasite Paracide não está mais disponível no Deck.');
    const [parasite] = player.deck.splice(found.index, 1);
    shuffle(player.deck);
    player.deck.push(parasite); // deck.pop compra do topo nesta engine.
    game.pendingChoice = null;
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardName:'Drill Bug',
      message: `Drill Bug: ${player.username} colocou Parasite Paracide no topo do Deck depois de embaralhar.` });
    resolvePendingTriggers(game);
    return succeeds({ choiceResolved:true, topDeckCardId:Number(parasite.id) });
  }
  if (pending.type === 'jirai_gumo_coin_call') {
    if (!['heads', 'tails'].includes(chosen?.coinCall)) return fail('Escolha cara ou coroa para Jirai Gumo.');
    game.pendingChoice = null;
    const toss = Math.random() < 0.5 ? 'heads' : 'tails';
    const playerCall = chosen.coinCall;
    if (playerCall !== toss) {
      const loss = Math.floor(Number(player.lifePoints) / 2);
      player.lifePoints -= loss;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard?.id), cardName: 'Jirai Gumo',
        message: `Jirai Gumo: você chamou ${playerCall === 'heads' ? 'cara' : 'coroa'}, saiu ${toss === 'heads' ? 'cara' : 'coroa'} e perdeu ${loss} LP.` });
    } else {
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard?.id), cardName: 'Jirai Gumo',
        message: `Jirai Gumo: você chamou ${playerCall === 'heads' ? 'cara' : 'coroa'} e acertou o lançamento (${toss === 'heads' ? 'cara' : 'coroa'}).` });
    }
    markChanceAnimation(game, 'coin', toss, pending.sourceCard, player);
    finishIfLifePointsReachedZero(game);
    if (game.status !== 'active') return succeeds({ choiceResolved: true, gameFinished: true });
    const context = pending.attackContext;
    const attacker = player.field.monsters[Number(context?.attackerSlot)];
    if (!attacker || (context.attackerInstanceId && attacker.instanceId !== context.attackerInstanceId)) {
      game.log.push({ message: 'O ataque de Jirai Gumo não foi resolvido porque o atacante deixou o campo.' });
      return succeeds({ choiceResolved: true, attackResolved: false });
    }
    if (lonOpenDreamspriteChoice(game,context)) return succeeds({choiceResolved:true,choicePending:true,effectKey:'dreamsprite'});
    const opponent = game.players[opponentIdFor(game, player.id)];
    const chainOpened = openResponseWindow(game, context, opponent.id);
    if (chainOpened) {
      game.log.push({ message: `${player.username} concluiu a chamada de moeda de Jirai Gumo. O ataque aguarda respostas.` });
      return succeeds({ choiceResolved: true, chainOpened: true, attackResolved: false });
    }
    resolveCombat(game, player.id, context.attackerSlot, context.targetSlot, context.attackerInstanceId, context.targetInstanceId, context);
    resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, attackResolved: true });
  }

  if (pending.type === 'psv_forced_requisition') {
    const selected = selectedCandidates.map(item => resolveCardRef(game,item.ref));
    if (selected.length !== Number(pending.minSelect) || selected.some(item => !item || item.zone !== 'hand'
      || Number(item.player.id) !== Number(player.id))) return fail('Escolha inválida para Forced Requisition.');
    game.pendingChoice = null;
    for (const item of selected.sort((a,b)=>b.index-a.index)) {
      const [discarded] = player.hand.splice(item.index,1);
      moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || player, discarded,
        {fromZone:'hand',psvForcedDiscard:true});
    }
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:'Forced Requisition',
      message:`Forced Requisition: ${player.username} descartou ${selected.length} carta(s).`});
    return succeeds({choiceResolved:true,discardedCount:selected.length});
  }
  if (pending.type === 'hand_limit_discard') {
    const resolved = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
    if (resolved.some(({ found }) => !found || found.zone !== 'hand' || Number(found.player.id) !== Number(player.id))) {
      return fail('Uma das cartas selecionadas não está mais na sua mão. Selecione novamente as cartas a descartar.');
    }
    game.pendingChoice = null;
    const discardedNames = [];
    resolved.sort((a, b) => b.found.index - a.found.index);
    for (const entry of resolved) {
      const [discarded] = entry.found.list.splice(entry.found.index, 1);
      if (!discarded) continue;
      moveCardToGraveyard(game, player, discarded, { ownerId: Number(player.id), fromZone:'hand' });
      discardedNames.push(discarded.name || 'Carta');
    }
    game.log.push({ message: `${player.username} descartou ${discardedNames.length} carta(s) por exceder o limite de mão: ${discardedNames.join(', ')}.` });
    const result = finishTurn(game, player);
    return { ...result, choiceResolved: true, discardedCount: discardedNames.length };
  }

  if (pending.type === 'effect_multi_choice' && [
    'spell_ruler_battle_recruiter_single', 'spell_ruler_giant_germ_swarm', 'spell_ruler_nimble_momonga_swarm',
    'spell_ruler_senju_ritual_monster', 'spell_ruler_sonic_bird_ritual_spell'
  ].includes(pending.filterKey)) {
    return resolveSpellRulerDeckChoice(game, player, pending, selectedCandidates);
  }

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'darkness_approaches_discard') {
    const resolved = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
    const sourceInstanceId = pending.sourceCard?.instanceId;
    if (resolved.length !== 2 || resolved.some(({ found }) => !found || found.zone !== 'hand'
      || Number(found.player.id) !== Number(player.id)
      || (sourceInstanceId && found.card.instanceId === sourceInstanceId))) {
      return fail('Darkness Approaches exige selecionar exatamente 2 outras cartas que ainda estejam na sua mão.');
    }
    const unique = new Set(resolved.map(({ found }) => found.card.instanceId || `hand:${found.index}`));
    if (unique.size !== 2) return fail('Darkness Approaches exige duas cartas diferentes da sua mão.');
    game.pendingChoice = null;
    for (const entry of resolved.sort((a, b) => b.found.index - a.found.index)) {
      const [discarded] = player.hand.splice(entry.found.index, 1);
      if (discarded) moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || player, discarded,
        { ownerId: Number(discarded.ownerId ?? player.id) });
    }
    const resumed = { ...(pending.resumeAction || {}), darknessApproachesCostPaid: true };
    if (resumed.source === 'hand') {
      const handIndex = player.hand.findIndex(card => sourceInstanceId
        ? card?.instanceId === sourceInstanceId
        : card?.id === pending.sourceCard?.id && card?.name === pending.sourceCard?.name);
      if (handIndex < 0) return fail('A Magia Darkness Approaches não está mais na sua mão.');
      resumed.handIndex = handIndex;
    }
    const result = applyAction(game, player.id, resumed, options);
    if (result.ok) continueFinalPhaseIfReady(game);
    return { ...result, choiceResolved: true, discardedCount: 2 };
  }

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'delinquent_duo_discard') {
    const found = resolveCardRef(game, chosen.ref);
    if (!found || found.zone !== 'hand' || Number(found.player.id) !== Number(player.id)) {
      return fail('Delinquent Duo exige escolher uma carta que ainda esteja na sua mão.');
    }
    game.pendingChoice = null;
    const [discarded] = found.list.splice(found.index, 1);
    if (discarded) {
      moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || player, discarded,
        { ownerId: Number(discarded.ownerId ?? player.id), effectControllerId: Number(opponentIdFor(game, player.id)), fromZone: 'hand', byCardEffect: true });
      game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id),
        cardId: Number(pending.sourceCard?.id), cardName: pending.sourceCard?.name || 'Delinquent Duo',
        message: `Delinquent Duo: ${player.username} escolheu e descartou ${discarded.name} como segundo descarte.` });
    }
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    finishIfLifePointsReachedZero(game);
    return succeeds({ choiceResolved: true, discarded: Boolean(discarded) });
  }

  game.pendingChoice = null;

  if (pending.type === 'effect_multi_choice' && pending.filterKey === 'dust_tornado_set') {
    if (!selectedCandidates.length) {
      game.log.push({ message: `${pending.sourceCard.name}: o duelista decidiu não Baixar uma carta da mão.` });
    } else {
      const found = resolveCardRef(game, chosen.ref);
      const slot = player.field.spells.findIndex(card => card === null);
      if (!found || found.zone !== 'hand' || Number(found.player.id) !== Number(player.id)
        || !isSpellOrTrap(found.card) || isFieldSpellCard(found.card) || slot < 0) {
        return fail('Escolha uma Magia/Armadilha válida da sua mão e tenha uma Zona de Magias/Armadilhas livre.');
      }
      const energyPayment = payChainEnergy(game, player, 1, `Baixar ${found.card.name} da mão pelo efeito de ${pending.sourceCard.name}`);
      if (energyPayment.ok) {
        const [setCard] = found.list.splice(found.index, 1);
        const placed = { ...setCard, ownerId: Number(setCard.ownerId || player.id), faceDown: true, setTurn: Number(game.turn), activated: false };
        for (const key of ['equippedToInstanceId', 'equippedByInstanceId', 'linkedMonsterInstanceId', 'revivedByTrapInstanceId', 'continuous']) delete placed[key];
        player.field.spells[slot] = placed;
        game.log.push({ message: `${pending.sourceCard.name}: ${player.username} pagou Chain Energy e Baixou 1 Magia/Armadilha da mão.` });
      } else {
        game.log.push({ message: `${pending.sourceCard.name}: a carta não foi Baixada porque ${player.username} não conseguiu pagar Chain Energy.` });
      }
    }
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, optionalSet: true, set: selectedCandidates.length > 0 });
  }

  if (pending.type === 'psv_regulation_upkeep') {
    if (!['tribute','destroy'].includes(chosen.option)) return fail('Escolha Tributar ou Destruir.');
    const slot=player.field.spells.findIndex(c=>c && c.instanceId===pending.sourceInstanceId
      && getEffectDefinition(c)?.key==='the_regulation_of_tribe');
    if(slot<0)return fail('The Regulation of Tribe não está mais no campo.');
    if(chosen.option==='tribute'){
      const found=resolveCardRef(game,chosen.ref);
      if(!found || found.zone!=='monster' || Number(found.player.id)!==Number(player.id))return fail('O monstro selecionado não está mais no seu campo.');
      sendFieldMonsterToDestination(game,player.id,found.index,'graveyard',{destroyed:false});
      game.log.push({message:`The Regulation of Tribe: ${player.username} tributou um monstro para manter a Armadilha.`});
    } else {sendFieldSpellToGraveyard(game,player.id,slot);
      game.log.push({message:'The Regulation of Tribe foi destruída por escolha de seu controlador.'});}
    game.pendingChoice=null;openNextPsvRegulationUpkeep(game,player);
    return succeeds({choiceResolved:true,upkeep:true});
  }
  if (pending.type === 'psv_dna_type') {
    if (!PSV_MONSTER_TYPES.includes(chosen.monsterType)) return fail('Selecione um Tipo de monstro válido.');
    game.pendingChoice = null;
    const result = applyAction(game, player.id, {...pending.resumeAction, psvDeclaredType:chosen.monsterType}, options);
    return {...result, choiceResolved:true};
  }
  if (pending.type === 'psv_ground_zone') {
    const picked = chosen.zone;
    if (!picked || !Number.isInteger(picked.slot) || !game.players[Number(picked.playerId)]
      || game.players[Number(picked.playerId)].field.monsters[picked.slot]
      || isPsvMonsterZoneBlocked(game,picked.playerId,picked.slot)) return fail('Selecione uma Zona de Monstros vazia e disponível.');
    const zones = [...(pending.zones || []), {playerId:Number(picked.playerId),slot:Number(picked.slot)}];
    game.pendingChoice = null;
    const result = applyAction(game,player.id,{...pending.resumeAction,psvBlockedZones:zones},options);
    return {...result,choiceResolved:true};
  }
  if (pending.type === 'psv_earthshaker_attribute') {
    if (!['dark','light','earth','water','fire','wind','divine'].includes(chosen.attribute))
      return fail('Escolha um Atributo válido.');
    game.pendingChoice = null;
    const previous = pending.firstAttribute || null;
    const chosenAttributes = previous ? [previous, chosen.attribute] : [chosen.attribute];
    const result = applyAction(game, player.id, { ...(pending.resumeAction || {}), psvAttributes: chosenAttributes }, options);
    return { ...result, choiceResolved: true };
  }
  if (pending.type === 'psv_earthshaker_destroy') {
    if (!pending.attributes.includes(chosen.attribute)) return fail('Escolha um dos dois Atributos propostos.');
    game.pendingChoice = null;
    let destroyed = 0;
    for (const ownerId of game.playerOrder) {
      const owner = game.players[ownerId];
      for (let slot = 0; slot < owner.field.monsters.length; slot++) {
        const monster = owner.field.monsters[slot];
        if (!monster || monster.faceDown || lonEffectiveMonsterAttribute(game, monster) !== chosen.attribute) continue;
        if (sendFieldMonsterToDestination(game, ownerId, slot, 'graveyard', { destroyed: true })) destroyed++;
      }
    }
    game.log.push({ eventType:'EFFECT_RESOLVED', playerId:Number(player.id), cardId:Number(pending.sourceCard?.id), cardName:'Earthshaker',
      message:`Earthshaker: ${player.username} escolheu ${chosen.attribute.toUpperCase()}, destruindo ${destroyed} monstro(s) com a face para cima.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true, destroyed, attribute: chosen.attribute });
  }
  if (pending.type === 'psv_seven_completed_mode') {
    if (!['atk', 'def'].includes(chosen.option)) return fail('Escolha ATK ou DEF para 7 Completed.');
    game.pendingChoice = null;
    const result = applyAction(game, player.id, { ...(pending.resumeAction || {}), psvMode: chosen.option }, options);
    return { ...result, choiceResolved: true, statModeSelected: chosen.option };
  }

  if (pending.type === 'effect_cost_choice') {
    const result = applyAction(game, player.id, { ...(pending.resumeAction || {}), costCardRef: chosen.ref }, options);
    if (result.ok) continueFinalPhaseIfReady(game);
    return result;
  }

  if (pending.type === 'effect_target' || pending.type === 'effect_multi_target') {
    const target = pending.type === 'effect_multi_target'
      ? { targets: selectedCandidates.map(candidate => candidate.ref) }
      : chosen.ref;
    const resumedAction = { ...(pending.resumeAction || {}), target };
    const result = applyAction(game, player.id, resumedAction, options);
    if (result.ok) continueFinalPhaseIfReady(game);
    return result;
  }

  if (pending.type === 'effect_multi_choice') {
    if (pending.filterKey === 'lon_tornado_bird_bounce') {
      const targets = selectedCandidates.map(item => resolveCardRef(game,item.ref));
      if (targets.length !== 2 || targets.some(found => !found || !['spell','fieldSpell'].includes(found.zone) || !isSpellOrTrap(found.card))
        || new Set(targets.map(found => found.card.instanceId || `${found.player.id}:${found.zone}:${found.index}`)).size !== 2) {
        game.pendingChoice = pending;
        return fail('Tornado Bird exige 2 Magias/Armadilhas distintas que ainda estejam no campo.');
      }
      game.pendingChoice = null;
      for (const hit of targets) {
        if (hit.zone === 'spell') returnFieldSpellToHand(game,hit.player,hit.index);
        else {
          const card = hit.player.field.fieldSpell;
          psvProhibitionResetExemption(game,card);
          hit.player.field.fieldSpell = null;
          (game.players[Number(card.ownerId)] || hit.player).hand.push({...card,faceDown:false,activated:false,activationPending:false});
        }
      }
      game.log.push({eventType:'FLIP_EFFECT',playerId:Number(player.id),cardId:71283180,
        cardName:pending.sourceCard.name,message:'Tornado Bird: devolveu duas Magias/Armadilhas as maos dos respectivos donos.'});
      if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,returned:2});
    }
    if (pending.filterKey === 'penguin_soldier_bounce') {
      const targets = selectedCandidates.map(item => resolveCardRef(game, item.ref));
      if (targets.some(found => !found || found.zone !== 'monster'
        || isDragonProtectedByLordOfD(game, found.card, player.id))
        || new Set(targets.map(found => found.card.instanceId || `${found.player.id}:${found.index}`)).size !== targets.length) {
        game.pendingChoice = pending;
        return fail('Penguin Soldier: escolha até 2 monstros diferentes que permaneçam no campo.');
      }
      // Revalidar TODOS antes de mover o primeiro impede resoluções parciais indevidas.
      game.pendingChoice = null;
      for (const found of targets) {
        const slot = found.player.field.monsters.findIndex(item => item &&
          (found.card.instanceId ? item.instanceId === found.card.instanceId : item === found.card));
        if (slot >= 0) sendMonsterToOwnerHand(game, found.player, slot, player.id);
      }
      game.log.push({ eventType:'FLIP_EFFECT', playerId:Number(player.id), cardId:Number(pending.sourceCard.id),
        cardName:pending.sourceCard.name, message:`Penguin Soldier: devolveu ${targets.length} monstro(s) à mão/Extra Deck de seus donos.` });
      if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
      return succeeds({choiceResolved:true, returned:targets.length});
    }
    if (pending.filterKey === 'psv_magical_hats_pick') {
      const original=resolveCardRef(game,pending.psvHatsOriginalRef);
      const found=selectedCandidates.map(c=>resolveCardRef(game,c.ref));
      const free=player.field.monsters.map((card,slot)=>!card && !isPsvMonsterZoneBlocked(game,player.id,slot)?slot:-1).filter(slot=>slot>=0);
      if (found.length!==2 || new Set(found.map(item=>item?.card?.instanceId || item?.index)).size!==2
        || found.some(item=>!item || item.zone!=='deck' || Number(item.player.id)!==Number(player.id) || !isSpellOrTrap(item.card))
        || !original || original.zone!=='monster' || Number(original.player.id)!==Number(player.id)
        || /token/i.test(String(original.card.type||'')) || free.length<2 || isPsvLightInterventionActive(game)) {
        game.pendingChoice=pending;
        return fail('Magical Hats: selecione duas Magias/Armadilhas diferentes e mantenha um monstro e duas zonas livres.');
      }
      const originalSlot=original.index;
      const selected=[];
      for (const item of [...found].sort((a,b)=>b.index-a.index)) selected.push(player.deck.splice(item.index,1)[0]);
      const groupId=makeChoiceId(game,'psv-magical-hats-group',game.turn);
      removeEquipsForMonster(game,player.field.monsters[originalSlot]?.instanceId);
      const real={...player.field.monsters[originalSlot],faceDown:true,position:'defense',psvMagicalHatOriginal:groupId};
      clearMetalRaidersFieldBonuses(real);
      const hats=selected.map(card=>({...card,psvMagicalHat:true,psvMagicalHatGroupId:groupId,
        atk:0,def:0,faceDown:true,position:'defense',ownerId:Number(card.ownerId??player.id),summonedThisTurn:true,
        specialSummonedThisTurn:true,summonMethod:'effect',hasAttacked:false}));
      const trio=shuffle([real,...hats]);
      [originalSlot,free[0],free[1]].forEach((slot,index)=>{player.field.monsters[slot]=trio[index];});
      // O conjunto de monstros mudou durante a declaração de ataque. Cancelar a
      // resolução automática contra o alvo antigo e permitir repetição da escolha.
      const attackContext=game.pendingResolution?.chain?.context;
      if (attackContext?.kind==='attack' && !attackContext.attackCancelled) {
        const aggressor=game.players[Number(attackContext.playerId)];
        const attacker=aggressor?.field.monsters[Number(attackContext.attackerSlot)];
        if(attacker && (!attackContext.attackerInstanceId || attacker.instanceId===attackContext.attackerInstanceId)) {
          attacker.psvAttackCount=Math.max(0,Number(attacker.psvAttackCount||0)-1);
          attacker.hasAttacked=false;
          attacker.psvBattleReplayCostPaidTurn=game.turn;
        }
        attackContext.attackCancelled=true;
        game.log.push({message:'Magical Hats mudou os alvos de ataque: o atacante pode escolher novamente seu alvo.'});
      }
      shuffle(player.deck);
      game.pendingChoice=null;
      game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Magical Hats',message:'Magical Hats: três cartas foram embaralhadas face-down em Defesa; duas são Magias/Armadilhas do Deck.'});
      if(game.pendingResolution)resumePendingChainResolution(game);else resolvePendingTriggers(game);
      return succeeds({choiceResolved:true,hatsSummoned:2});
    }
    if (pending.filterKey === 'backup_soldier') {
      // Revalida todos os alvos antes de mover qualquer carta: nenhuma recuperação parcial.
      const refs = selectedCandidates.map(c => resolveCardRef(game, c.ref));
      const identities = refs.map(found => found?.card?.instanceId || `idx:${found?.index}`);
      const valid = player.graveyard.filter(isMonster).length >= 5
        && refs.length >= 1 && refs.length <= 3 && new Set(identities).size === refs.length
        && refs.every(found => found && found.zone === 'graveyard' && Number(found.player.id) === Number(player.id)
          && isMonster(found.card) && !/effect monster|flip effect monster/i.test(String(found.card.type || '')) && Number(found.card.atk || 0) <= 1500);
      if (!valid) {
        if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
        return succeeds({choiceResolved:true,choiceInvalidated:true});
      }
      const recovered = [];
      for (const found of [...refs].sort((a,b)=>b.index-a.index)) {
        const [card] = player.graveyard.splice(found.index,1);
        recovered.push(card);
        player.hand.push({...card,faceDown:false,ownerId:Number(card.ownerId ?? player.id)});
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(pending.sourceCard.id),cardName:pending.sourceCard.name,
        message:`Backup Soldier: ${player.username} recuperou ${recovered.length} monstro(s) sem efeito do Cemitério.`});
      if (game.pendingResolution) resumePendingChainResolution(game); else resolvePendingTriggers(game);
      checkExodiaWinCondition(game);
      return succeeds({choiceResolved:true,recovered:recovered.length});
    }
    if (pending.filterKey === 'elegant_egotist') {
      const found = resolveCardRef(game, chosen.ref);
      const slot = firstPsvFreeZone(game, player);
      if (!found || !['hand', 'deck'].includes(found.zone) || Number(found.player.id) !== Number(player.id)
        || !isMonster(found.card) || !isHarpieLadySistersCard(found.card) || !hasFaceUpHarpieLady(player) || slot < 0) {
        game.log.push({ message: `${pending.sourceCard.name}: a seleção não era mais válida; nenhum monstro foi Invocado.` });
        if (game.pendingResolution) resumePendingChainResolution(game);
        else resolvePendingTriggers(game);
        return succeeds({ choiceResolved: true, choiceInvalidated: true });
      }
      // A Magia já resolveu; o jogador ainda escolhe em qual posição
      // Harpie Lady Sisters aparecerá (ambas com a face para cima).
      openSpecialSummonPositionChoice(game, player, pending.sourceCard, 'elegant_egotist', [chosen.ref]);
      return succeeds({ choiceResolved: true, awaitingPosition: true });
    }
    if (pending.filterKey === 'yado_karu_return') {
      const resolved = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
      const selectedIndices = resolved.map(entry => entry.found?.index);
      const uniqueIndices = new Set(selectedIndices);
      if (resolved.length !== player.hand.length || resolved.some(({ found }) => !found || found.zone !== 'hand' || Number(found.player.id) !== Number(player.id))
        || uniqueIndices.size !== resolved.length || selectedIndices.some(index => !Number.isInteger(index))) {
        game.pendingChoice = pending;
        return fail('Yado Karu exige selecionar todas as cartas que ainda estão na sua mão. Revise a seleção e tente novamente.');
      }
      const returned = [];
      for (const entry of [...resolved].sort((a, b) => b.found.index - a.found.index)) {
        const [handCard] = player.hand.splice(entry.found.index, 1);
        if (handCard) returned.push({ ...handCard, ownerId: Number(handCard.ownerId ?? player.id) });
      }
      const returnedCount = returned.length;
      player.deck.push(...returned);
      shuffle(player.deck);
      const drawnCount = drawPsvAware(game, player, returnedCount);
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
        message: `${pending.sourceCard.name}: devolveu ${returnedCount} carta(s) da mão ao Deck, embaralhou e comprou ${drawnCount} carta(s).` });
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      checkExodiaWinCondition(game);
      finishIfLifePointsReachedZero(game);
      return succeeds({ choiceResolved: true, returnedCount, drawnCount });
    }
    if (pending.filterKey === 'big_eye_order') {
      const resolved = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
      if (resolved.some(({ found }) => !found || found.zone !== 'deck' || Number(found.player.id) !== Number(player.id))) {
        game.log.push({ message: 'Big Eye: as cartas selecionadas não estão mais no topo do Deck; a reorganização foi cancelada.' });
        resolvePendingTriggers(game);
        return succeeds({ choiceResolved: true, choiceInvalidated: true });
      }
      const indices = resolved.map(({ found }) => found.index);
      if (new Set(indices).size !== indices.length || indices.some(index => index < player.deck.length - 5)) {
        game.log.push({ message: 'Big Eye: a seleção não corresponde às cartas do topo; a reorganização foi cancelada.' });
        resolvePendingTriggers(game);
        return succeeds({ choiceResolved: true, choiceInvalidated: true });
      }
      const selectedInTopFirstOrder = resolved.map(({ found }) => ({ ...found.card }));
      for (const index of [...indices].sort((a, b) => b - a)) player.deck.splice(index, 1);
      player.deck.push(...selectedInTopFirstOrder.reverse());
      game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
        message: `Big Eye: ${player.username} reorganizou as ${selectedInTopFirstOrder.length} cartas do topo do Deck.` });
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, reordered: selectedInTopFirstOrder.length });
    }
    if (pending.filterKey === 'the_flute_of_summoning_dragon') {
      const lordPresent = isLordOfDFaceUp(game);
      const freeZones = player.field.monsters.filter((monster, slot) => monster === null && !isPsvMonsterZoneBlocked(game, player.id, slot)).length;
      const valid = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }))
        .filter(entry => entry.found && entry.found.zone === 'hand' && Number(entry.found.player.id) === Number(player.id)
          && isMonster(entry.found.card) && normalizeRace(entry.found.card.race || '') === 'dragon'
          && (!isToonMonster(entry.found.card) || entry.found.card.properlySummoned === true));
      if (!lordPresent || !valid.length || !freeZones) {
        game.log.push({ message: `${pending.sourceCard.name}: a escolha perdeu a validade; nenhum Dragão foi Invocado.` });
        if (game.pendingResolution) resumePendingChainResolution(game);
        else resolvePendingTriggers(game);
        return succeeds({ choiceResolved: true, choiceInvalidated: true });
      }
      const refs = valid.slice(0, Math.min(2, freeZones)).map(entry => entry.candidate.ref);
      openSpecialSummonPositionChoice(game, player, pending.sourceCard, 'the_flute_of_summoning_dragon', refs);
      return succeeds({choiceResolved:true,awaitingPosition:true,count:refs.length});
    }
    const sorted = [...selectedCandidates].sort((a, b) => {
      if (Number(a.ref?.ownerId) !== Number(b.ref?.ownerId)) return Number(a.ref?.ownerId) - Number(b.ref?.ownerId);
      if (String(a.ref?.zone) !== String(b.ref?.zone)) return String(a.ref?.zone).localeCompare(String(b.ref?.zone));
      const aIndex = Number(a.ref?.index ?? a.ref?.slot ?? 0);
      const bIndex = Number(b.ref?.index ?? b.ref?.slot ?? 0);
      return bIndex - aIndex;
    });
    const moved = [];
    for (const candidate of sorted) {
      const found = resolveCardRef(game, candidate.ref);
      if (!found) {
        game.log.push({ message: `${pending.sourceCard.name}: uma das cartas escolhidas deixou de estar disponível; nenhuma cópia inválida foi movida.` });
        resolvePendingTriggers(game);
        return succeeds({ choiceResolved: true, choiceInvalidated: true });
      }
      if (pending.filterKey === 'fissure_target' || pending.filterKey === 'smashing_ground_target') {
        const rival = game.players[Number(opponentIdFor(game, player.id))];
        if (found.zone !== 'monster' || Number(found.player.id) !== Number(rival.id) || found.card.faceDown || !isMonster(found.card)) {
          return fail(`${pending.sourceCard.name}: escolha um monstro válido do oponente.`);
        }
        const eligible = rival.field.monsters.map((monster, slot) => ({ monster, slot }))
          .filter(entry => entry.monster && !entry.monster.faceDown);
        const values = eligible.map(entry => pending.filterKey === 'fissure_target'
          ? effectiveMonsterStats(game, entry.monster).atk : effectiveMonsterStats(game, entry.monster).def);
        const extremum = values.length ? (pending.filterKey === 'fissure_target' ? Math.min(...values) : Math.max(...values)) : null;
        const chosenValue = pending.filterKey === 'fissure_target'
          ? effectiveMonsterStats(game, found.card).atk : effectiveMonsterStats(game, found.card).def;
        if (extremum === null || chosenValue !== extremum) return fail(`${pending.sourceCard.name}: o alvo escolhido já não corresponde ao atributo exigido.`);
        sendFieldMonsterToDestination(game, rival.id, found.index, 'graveyard');
        moved.push(found.card);
      } else if (pending.filterKey === 'graceful_charity_discard') {
        if (found.zone !== 'hand' || Number(found.player.id) !== Number(player.id)) return fail('Caridade Graciosa só pode descartar cartas da sua mão.');
        const [card] = found.list.splice(found.index, 1);
        moveCardToGraveyard(game, player, card, {fromZone:'hand'});
        moved.push(card);
      } else if (pending.filterKey === 'dark_factory_mass_production') {
        if (found.zone !== 'graveyard' || Number(found.player.id) !== Number(player.id) || !normalMonster(found.card)) return fail('Fábrica Sombria só pode recuperar Monstros Normais do seu Cemitério.');
        const [card] = found.list.splice(found.index, 1);
        player.hand.push({ ...card, faceDown: false });
        moved.push(card);
      } else if (pending.filterKey === 'gravedigger_ghoul') {
        const rivalId = opponentIdFor(game, player.id);
        if (lonKycooPreventsGraveBanish(game,player.id)) return fail('Kycoo impede banir cartas do Cemiterio.');
        if (found.zone !== 'graveyard' || Number(found.player.id) !== Number(rivalId) || !isMonster(found.card)) return fail('Gravedigger Ghoul só pode banir monstros do Cemitério do oponente.');
        const [card] = found.list.splice(found.index, 1);
        const owner = game.players[Number(card.ownerId)] || found.player;
        owner.banished.push({ ...card, faceDown: false });
        moved.push(card);
      }
    }
    const summary = {
      fissure_target: `destruiu ${moved.map(card => card.name).join(', ')}`,
      smashing_ground_target: `destruiu ${moved.map(card => card.name).join(', ')}`,
      graceful_charity_discard: `descartou ${moved.length} carta(s) escolhida(s)`,
      dark_factory_mass_production: `recuperou ${moved.length} Monstro(s) Normal(is) escolhido(s)`,
      gravedigger_ghoul: `baniu ${moved.length} monstro(s) escolhido(s)`
    }[pending.filterKey];
    game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `${pending.sourceCard.name}: ${player.username} ${summary || 'concluiu a seleção de cartas'}.` });
    if (game.pendingResolution) {
      resumePendingChainResolution(game);
    } else {
      checkExodiaWinCondition(game);
      resolvePendingTriggers(game);
      finishIfLifePointsReachedZero(game);
    }
    return succeeds({ choiceResolved: true });
  }

  if (pending.type === 'deck_search') {
    const owner = game.players[Number(pending.playerId)];
    if (!owner) return fail('O dono da escolha não foi encontrado.');
    let index = chosen.deckInstanceId ? owner.deck.findIndex(card => card.instanceId === chosen.deckInstanceId) : -1;
    if (index < 0 && owner.deck[chosen.deckIndex] === chosen.card) index = chosen.deckIndex;
    if (index < 0) index = owner.deck.findIndex(card => card === chosen.card || (Number(card.id) === Number(chosen.card.id) && card.name === chosen.card.name));
    const selected = index >= 0 ? owner.deck[index] : null;
    const isMonsterSearch = isMonster(selected);
    const valid = selected && (pending.filterKey === 'sangan'
      ? isMonsterSearch && Number(selected.atk) <= 1500
      : pending.filterKey === 'witch_of_the_black_forest'
        ? isMonsterSearch && Number(selected.def) <= 1500
        : pending.filterKey === 'reinforcement_of_the_army'
          ? /warrior/i.test(String(selected.race || selected.type || '')) && Number(selected.level || 0) <= 4
          : pending.filterKey === 'last_will'
            ? isMonsterSearch && Number(selected.atk) <= 1500 && owner.field.monsters.some(card => card === null)
            : false);
    if (!valid) {
      game.log.push({ message: `${pending.sourceCard.name}: a carta escolhida deixou de atender ao filtro do efeito; nenhuma carta foi adicionada.` });
      resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    if (pending.filterKey === 'last_will') {
      const ref = {ownerId: Number(owner.id), zone:'deck', index,
        ...(selected.instanceId ? {instanceId:selected.instanceId} : {})};
      openSpecialSummonPositionChoice(game, owner, pending.sourceCard, 'last_will', [ref]);
      return succeeds({choiceResolved:true,awaitingPosition:true});
    }
    owner.deck.splice(index, 1);
    owner.hand.push(selected);
    game.log.push({ eventType: 'EFFECT_SEARCH_RESOLVED', playerId: Number(owner.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `${pending.sourceCard.name}: ${owner.username} escolheu ${selected.name} no Deck e a adicionou à mão.` });
    checkExodiaWinCondition(game);
    resolvePendingTriggers(game);
    return succeeds({ choiceResolved: true });
  }
  if (pending.type === 'share_the_pain_own_tribute') {
    if (lonMaskOfRestrictActive(game)) return fail('Mask of Restrict impede Tributos por Share the Pain.');
    const own = resolveCardRef(game, chosen.ref);
    const rival = game.players[Number(opponentIdFor(game, player.id))];
    if (!own || own.zone !== 'monster' || Number(own.player.id) !== Number(player.id) || !isMonster(own.card)) {
      if (game.pendingResolution) resumePendingChainResolution(game);
      return fail('Share the Pain: o monstro escolhido não está mais disponível.');
    }
    const candidates = rival.field.monsters.map((item, slot) => ({ item, slot })).filter(entry => entry.item && isMonster(entry.item))
      .map((entry, index) => ({ choiceId: makeChoiceId(game, 'share-pain-rival', index), card: { ...entry.item }, ownerId: Number(rival.id),
        ref: { ownerId: Number(rival.id), zone: 'monster', slot: entry.slot, ...(entry.item.instanceId ? { instanceId: entry.item.instanceId } : {}) } }));
    if (!candidates.length) {
      game.log.push({ message: `${pending.sourceCard.name}: o oponente já não controla um monstro para oferecer como Tributo.` });
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    game.pendingChoice = { id: makeChoiceId(game, 'share-pain-rival', candidates.length), type: 'share_the_pain_rival_tribute',
      playerId: Number(rival.id), sourceCard: { ...pending.sourceCard }, effectKey: 'share_the_pain', firstTributeRef: chosen.ref,
      prompt: 'Share the Pain: escolha 1 monstro seu para oferecer como Tributo.', candidates };
    return succeeds({ choiceResolved: true, choicePending: true });
  }
  if (pending.type === 'share_the_pain_rival_tribute') {
    if (lonMaskOfRestrictActive(game)) return fail('Mask of Restrict impede Tributos por Share the Pain.');
    const own = resolveCardRef(game, pending.firstTributeRef);
    const rival = resolveCardRef(game, chosen.ref);
    if (!own || own.zone !== 'monster' || Number(own.player.id) === Number(player.id)
      || !rival || rival.zone !== 'monster' || Number(rival.player.id) !== Number(player.id)) {
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    const tributes = [own, rival];
    for (const entry of tributes) {
      const slot = entry.player.field.monsters.findIndex(item => item && item.instanceId === entry.card.instanceId);
      if (slot >= 0) sendFieldMonsterToDestination(game, entry.player.id, slot, 'graveyard', { destroyed: false });
    }
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(pending.sourceCard.ownerId ?? pending.firstTributeRef.ownerId),
      cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
      message: `${pending.sourceCard.name}: cada duelista escolheu e ofereceu 1 monstro como Tributo.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    finishIfLifePointsReachedZero(game);
    return succeeds({ choiceResolved: true, tributedCount: 2 });
  }

  if (pending.type === 'position_effect_target') {
    const sourceController = game.players[Number(pending.playerId)];
    const sourceOnField = sourceController?.field?.monsters?.find(item => item && item.instanceId === pending.sourceCard?.instanceId && !item.faceDown);
    const found = resolveCardRef(game, chosen.ref);
    const rivalId = sourceController ? Number(opponentIdFor(game, sourceController.id)) : null;
    if (!sourceOnField || isSkillDrainActive(game) || !found || found.zone !== 'monster' || Number(found.player.id) !== rivalId || !isMonster(found.card)) {
      game.log.push({ message: `${pending.sourceCard?.name || 'Efeito de mudança de posição'}: o alvo deixou de ser válido; o efeito não resolveu.` });
      if (game.pendingResolution) resumePendingChainResolution(game);
      else resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    if (pending.effectKey === 'crass_clown') sendMonsterToOwnerHand(game, found.player, found.index, sourceController.id);
    else if (pending.effectKey === 'dream_clown') sendFieldMonsterToDestination(game, found.player.id, found.index, 'graveyard');
    game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(sourceController.id), cardId: Number(pending.sourceCard.id),
      cardName: pending.sourceCard.name, message: `${pending.sourceCard.name}: ${pending.effectKey === 'crass_clown' ? 'devolveu' : 'destruiu'} ${found.card.name}.` });
    if (game.pendingResolution) resumePendingChainResolution(game);
    else resolvePendingTriggers(game);
    finishIfLifePointsReachedZero(game);
    return succeeds({ choiceResolved: true });
  }

  if (pending.type === 'tp2_dragon_seeker_target') {
    const found = resolveCardRef(game, chosen.ref);
    if (found && found.zone === 'monster' && !found.card.faceDown
      && psvEffectiveMonsterRace(game, found.card) === 'dragon' && !isDragonProtectedByLordOfD(game, found.card, player.id)) {
      const name = found.card.name;
      sendFieldMonsterToDestination(game, found.player.id, found.index, 'graveyard');
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
        message: `${pending.sourceCard.name}: destruiu ${name}.` });
    } else game.log.push({ message: `${pending.sourceCard.name}: o Dragão escolhido deixou de ser um alvo válido.` });
    resolvePendingTriggers(game);
    finishIfLifePointsReachedZero(game);
    return succeeds({ choiceResolved: true });
  }
  if (pending.type === 'psv_flip_target') {
    const found = resolveCardRef(game, chosen.ref);
    const rivalId = opponentIdFor(game, player.id);
    const legal = found && found.zone === 'monster' && isMonster(found.card) && (
      pending.effectKey === 'bite_shoes'
        ? !found.card.faceDown && !isDragonProtectedByLordOfD(game, found.card, player.id)
        : pending.effectKey === 'bombardment_beetle' && Number(found.player.id) === Number(rivalId)
            && found.card.faceDown && found.card.position === 'defense'
    );
    if (!legal) {
      game.log.push({ message: `${pending.sourceCard.name}: o alvo deixou de ser válido.` });
      resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    if (pending.effectKey === 'bite_shoes') {
      const previous = found.card.position || 'attack';
      found.card.position = previous === 'attack' ? 'defense' : 'attack';
      found.card.positionChangedThisTurn = true;
      queuePositionChangeEffect(game, found.card, found.player, previous, found.card.position);
      game.log.push({ eventType: 'FLIP_EFFECT', cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
        playerId: Number(player.id), message: `${pending.sourceCard.name}: alterou a posição de batalha de ${found.card.name}, mantendo-o com a face para cima.` });
    } else {
      const target = found.card;
      const effectMonster = /(?:effect|flip|toon) monster|monster.*(?:effect|flip)/i.test(String(target.type || target.card_type || ''));
      // A inspeção não vira o monstro e nunca desencadeia seu próprio Efeito de Virar.
      showPrivateCardReveal(game, player, pending.sourceCard,
        'Bombardment Beetle inspecionou este monstro sem virá-lo para cima.',
        [{ ...target, ownerId:Number(found.player.id), ownerName:found.player.username, zoneLabel:'MONSTRO INSPECIONADO' }]);
      if (effectMonster) {
        const destroyedName = target.name;
        sendFieldMonsterToDestination(game, found.player.id, found.index, 'graveyard');
        game.log.push({ eventType:'FLIP_EFFECT', cardId:Number(pending.sourceCard.id), cardName:pending.sourceCard.name,
          playerId:Number(player.id), message:`${pending.sourceCard.name}: destruiu ${destroyedName} sem ativar seu Efeito de Virar.` });
      } else {
        game.log.push({ eventType:'FLIP_EFFECT', cardId:Number(pending.sourceCard.id), cardName:pending.sourceCard.name,
          playerId:Number(player.id), message:`${pending.sourceCard.name}: inspecionou uma carta e a manteve colocada em Defesa.` });
      }
    }
    resolvePendingTriggers(game);
    finishIfLifePointsReachedZero(game);
    return succeeds({ choiceResolved: true });
  }
  if (pending.type === 'flip_target') {
    const defKey = pending.effectKey;
    const found = resolveCardRef(game, chosen.ref);
    const invalidChosenCard = !found
      || (defKey === 'reaper_of_the_cards' && !found.card.faceDown && !/trap/i.test(String(found.card.type || '')))
      || (['man_eater_bug', 'hane_hane'].includes(defKey) && found.zone !== 'monster')
      || (defKey === 'armed_ninja' && !['spell', 'fieldSpell'].includes(found.zone))
      || (defKey === 'mask_of_darkness' && (found.zone !== 'graveyard' || Number(found.player.id) !== Number(player.id) || !/trap|armadilha/i.test(String(found.card.type || ''))))
      || (defKey === 'magician_of_faith' && (found.zone !== 'graveyard' || Number(found.player.id) !== Number(player.id) || !/spell|magia/i.test(String(found.card.type || '')) || /trap|armadilha/i.test(String(found.card.type || ''))));
    if (invalidChosenCard) {
      game.log.push({ message: `${pending.sourceCard.name}: o alvo escolhido não era mais válido; o efeito não resolveu.` });
      resolvePendingTriggers(game);
      return succeeds({ choiceResolved: true, choiceInvalidated: true });
    }
    if (defKey === 'man_eater_bug') sendFieldMonsterToDestination(game, found.player.id, found.index, 'graveyard');
    else if (defKey === 'armed_ninja') {
      if (found.zone === 'fieldSpell') sendFieldZoneSpellToGraveyard(game, found.player.id, { destroyedByEffectControllerId: Number(pending.playerId) });
      else sendFieldSpellToGraveyard(game, found.player.id, found.index, { destroyedByEffectControllerId: Number(pending.playerId) });
    } else if (defKey === 'reaper_of_the_cards') {
      if (/trap/i.test(String(found.card.type || ''))) {
        if (found.zone === 'fieldSpell') sendFieldZoneSpellToGraveyard(game, found.player.id, { destroyedByEffectControllerId: Number(pending.playerId) });
        else sendFieldSpellToGraveyard(game, found.player.id, found.index, { destroyedByEffectControllerId: Number(pending.playerId) });
        game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(pending.playerId), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
          message: `${pending.sourceCard.name}: revelou e destruiu a Armadilha ${found.card.name}.` });
      } else {
        // A Set Spell is inspected privately by the effect controller, then returns face-down.
        found.card.faceDown = true;
        game.log.push({ privateToPlayerId: Number(pending.playerId), eventType: 'FLIP_EFFECT_PRIVATE', playerId: Number(pending.playerId),
          cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
          message: `${pending.sourceCard.name}: a carta inspecionada era ${found.card.name} (Magia); ela retornou à posição original.` });
        game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(pending.playerId), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
          message: `${pending.sourceCard.name}: revelou uma carta colocada; ela retornou à posição original.` });
      }
    } else if (defKey === 'hane_hane') sendMonsterToOwnerHand(game, found.player, found.index, player.id);
    else if (defKey === 'mask_of_darkness' || defKey === 'magician_of_faith') {
      const [recoveredCard] = found.list.splice(found.index, 1);
      player.hand.push({ ...recoveredCard, faceDown: false });
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(pending.playerId), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
        message: `${pending.sourceCard.name}: recuperou ${recoveredCard.name} do Cemitério para a mão.` });
    }
    if (!['reaper_of_the_cards', 'mask_of_darkness', 'magician_of_faith'].includes(defKey)) {
      const resultVerb = defKey === 'hane_hane' ? 'devolveu' : 'resolveu e afetou';
      game.log.push({ eventType: 'FLIP_EFFECT', playerId: Number(pending.playerId), cardId: Number(pending.sourceCard.id), cardName: pending.sourceCard.name,
        message: `${pending.sourceCard.name}: Efeito de Virar ${resultVerb} ${found.card.name}.` });
    }
    resolvePendingTriggers(game);
    finishIfLifePointsReachedZero(game);
    return succeeds({ choiceResolved: true });
  }
  resolvePendingTriggers(game);
  return fail('Tipo de escolha pendente não reconhecido.');
}
function checkExodiaWinCondition(game) {
  if (!game || game.status !== 'active') return false;
  const required = ['exodia the forbidden one', 'left arm of the forbidden one', 'left leg of the forbidden one', 'right arm of the forbidden one', 'right leg of the forbidden one'];
  for (const id of game.playerOrder) {
    const player = game.players[id];
    const names = new Set((player.hand || []).map(card => normalizeEffectText(card?.name)));
    if (required.every(name => names.has(name))) {
      game.winCondition = 'EXODIA';
      finishGame(game, player.id, `${player.username} venceu por Exodia: as cinco partes estavam reunidas na mão.`);
      game.log.push({ eventType: 'EXODIA_WIN', playerId: Number(player.id), message: 'Exodia foi revelado: o jogador reuniu as cinco partes na mão e venceu o duelo.' });
      return true;
    }
  }
  return false;
}
function isExtraDeckMonster(card) {
  // Fusion/Synchro/Xyz/Link monsters cannot be placed in the Main Deck or hand.
  // Pendulum monsters with one of these types also return to the Extra Deck.
  return /\b(fusion|synchro|xyz|link)\b/i.test(String(card?.type || ''))
    || card?.deckSection === 'extra' || card?.isExtraDeckMonster === true;
}
function clearMonsterFieldState(card) {
  const returned = { ...card, faceDown: false };
  for (const key of ['position', 'hasAttacked', 'positionChangedThisTurn', 'summonedThisTurn',
    'specialSummonedThisTurn', 'summonMethod', 'properlySummoned', 'fusionMaterialInstances', 'revivedByTrapInstanceId', 'sliferAttackLoss', 'sliferSummonProcessed', 'obeliskAttackForbiddenTurn', 'raLpBonus',
    'effectUsedTurn', 'guardianDamageEffectUsed', 'immortalThunderFlipped', 'activated', 'activationPending',
    'equippedToInstanceId', 'equippedByInstanceId', 'isEquipSpell', 'relinquishedEquip', 'relinquishedCopiedAtk', 'relinquishedCopiedDef', 'controlOriginalControllerId', 'controlOriginalSlot',
    'controlExpiresAtTurn', 'controlExpiresPlayerId', 'snatchStealOriginalControllerId', 'snatchStealOriginalSlot',
    'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField', 'temporaryAtkBonus', 'temporaryDefBonus',
    'temporaryStatsUntilTurn', 'castleOfDarkIllusionsAtkBonus', 'castleOfDarkIllusionsDefBonus',
    'castleOfDarkIllusionsActive', 'castleOfDarkIllusionsStandbyCount', 'castleOfDarkIllusionsLastStandbyTurn',
    'pumpkingStandbyCount', 'pumpkingLastStandbyTurn', 'steelScorpionMarks', 'spellRulerControlShiftEffectUsed', 'karateManDestroyAtTurn', 'psvInvitationTargetInstanceId', 'psvVampireVictims', 'psvSwordHunterVictims', 'psvMagicalHat', 'psvMagicalHatGroupId', 'psvMagicalHatOriginal']) delete returned[key];
  return returned;
}
function sendMonsterToOwnerHand(game, controller, slot, byEffectControllerId = null) {
  const card = controller?.field?.monsters?.[slot];
  if (!card) return null;
  card.snatchStealLeavingField = true;
  for (const id of game.playerOrder) for (const source of game.players[id].field.monsters) {
    if (source?.psvInvitationTargetInstanceId === card.instanceId) delete source.psvInvitationTargetInstanceId;
  }
  removeEquipsForMonster(game, card.instanceId);
  controller.field.monsters[slot] = null;
  clearSpellbindingLinkForMonster(game, card.instanceId, false);
  if (getEffectDefinition(card)?.key === 'castle_of_dark_illusions') resetPumpkingProgressIfNoCastle(game);
  const owner = game.players[Number(card.ownerId)] || controller;
  if (/token/i.test(String(card.type || '')) || card.isToken === true) {
    game.log.push({message:'Um Token deixou o campo; ele não pode voltar para a mão.'});
    return card;
  }
  if (card.revivedByTrapInstanceId) {
    for (const controllerId of game.playerOrder) {
      const traps = game.players[controllerId].field.spells;
      const trapSlot = traps.findIndex(item => item?.instanceId === card.revivedByTrapInstanceId);
      if (trapSlot >= 0 && traps[trapSlot].linkedMonsterInstanceId === card.instanceId) delete traps[trapSlot].linkedMonsterInstanceId;
    }
  }
  if (isExtraDeckMonster(card)) {
    owner.extraDeck ||= [];
    // Use the owner's Extra Deck, not the controller's, and avoid duplicating an instance.
    if (!owner.extraDeck.some(item => item?.instanceId && item.instanceId === card.instanceId)) {
      owner.extraDeck.push(clearMonsterFieldState(card));
    }
    game.log.push({ message: `${card.name} voltou para o Extra Deck de ${owner.username}.` });
  } else {
    const returned = clearMonsterFieldState(card);
    owner.hand.push({ ...returned, faceDown: false, position: 'attack', hasAttacked: false, summonedThisTurn: false });
    if (byEffectControllerId != null && Number(byEffectControllerId) !== Number(controller.id)
      && Number(owner.id) === Number(controller.id)) {
      game.psvMonsterBounceResponseQueue ||= [];
      game.psvMonsterBounceResponseQueue.push({ playerId:Number(controller.id) });
    }
    game.log.push({ message: `${card.name} voltou para a mão de ${owner.username}.` });
  }
  return card;
}
function resolvePuppeteerSummonTrigger(game, trigger) {
  // Invitation to a Dark Sleep só ganha seu alvo após Invocação Normal ou por Virar.
  // Nenhuma informação de um monstro colocado é revelada ao abrir a escolha.
  if (['normal', 'flip'].includes(trigger?.summonMethod) && !isSkillDrainActive(game)) {
    const source = findMonsterByInstanceId(game, trigger?.instanceId);
    if (source && !source.card.faceDown && getEffectDefinition(source.card)?.key === 'invitation_to_a_dark_sleep') {
      const rival = game.players[opponentIdFor(game, source.player.id)];
      const candidates = rival.field.monsters.map((monster, slot) => monster ? {
        choiceId: makeChoiceId(game, 'psv-invitation-monster', slot),
        ref: { ownerId: Number(rival.id), zone:'monster', slot, ...(monster.instanceId ? {instanceId: monster.instanceId}: {}) },
        card: monster.faceDown ? { id:0, name:'Monstro colocado', type:'Monster Card' } : {...monster},
        hidden: Boolean(monster.faceDown), ownerId:Number(rival.id)
      } : null).filter(Boolean);
      if (candidates.length) {
        game.pendingChoice = {id:makeChoiceId(game,'psv-invitation',candidates.length),type:'psv_invitation_target',
          playerId:Number(source.player.id),sourceInstanceId:source.card.instanceId,sourceCard:{...source.card},
          prompt:'Invitation to a Dark Sleep: escolha 1 monstro adversário que não poderá atacar.',candidates};
      }
    }
  }
  const summonedInstanceId = trigger?.instanceId;
  for (const controllerId of game.playerOrder) {
    const controller = game.players[controllerId];
    if (isSkillDrainActive(game)) continue;
    for (const monster of controller.field.monsters) {
      if (!monster || monster.faceDown || monster.instanceId === summonedInstanceId
        || getEffectDefinition(monster)?.key !== 'mysterious_puppeteer') continue;
      gainLifePoints(game, controller, 500);
      game.log.push({ message: `${monster.name}: ${controller.username} ganhou 500 pontos de vida porque ${trigger.cardName || 'outro monstro'} foi Invocado por ${trigger.summonMethod === 'flip' ? 'Virar' : 'Invocação-Normal'}.` });
    }
  }
}
function deckChoiceCandidates(owner, cards) {
  return cards.map(card => {
    const index = owner.deck.indexOf(card);
    return { card, ownerId: Number(owner.id), ref: { ownerId: Number(owner.id), zone: 'deck', index,
      ...(card.instanceId ? { instanceId: card.instanceId } : {}) } };
  }).filter(entry => entry.ref.index >= 0);
}
function resolveSpellRulerBattleRecruiterTrigger(game, trigger) {
  const owner = game.players[Number(trigger?.ownerId)];
  const effectKey = trigger?.effectKey || getEffectDefinition(trigger?.card)?.key;
  const def = effectByKey(effectKey);
  if (!owner || !def) return;
  const freeZones = owner.field.monsters.filter((card, slot) => card === null && !isPsvMonsterZoneBlocked(game, owner.id, slot)).length;
  let filterKey = 'spell_ruler_battle_recruiter_single';
  let candidates = [];
  let prompt = `${trigger.card?.name || 'Recrutador de batalha'}: você pode escolher 1 monstro ${def.battleRecruiterAttribute || ''} com 1500 ATK ou menos no Deck para Invocar em Ataque com a face para cima.`;
  if (def.battleRecruiterAttribute) {
    candidates = owner.deck.filter(card => isMonster(card) && !isExtraDeckMonster(card) && !isRitualMonster(card)
      && normalizeAttribute(card.attribute || '') === normalizeAttribute(def.battleRecruiterAttribute)
      && Number(card.atk || 0) <= 1500);
  } else if (def.battleSwarm === 'giant_germ') {
    const rival = game.players[Number(opponentIdFor(game, owner.id))];
    if (rival) rival.lifePoints -= 500;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(trigger.card?.id), cardName: trigger.card?.name,
      message: `Giant Germ: ${rival?.username || 'o oponente'} recebeu 500 de dano.` });
    filterKey = 'spell_ruler_giant_germ_swarm';
    prompt = 'Giant Germ: você pode escolher até o número de Zonas de Monstros livres de cópias de Giant Germ no Deck para Invocar em Ataque com a face para cima. Também pode não Invocar nenhuma.';
    candidates = owner.deck.filter(card => getEffectDefinition(card)?.key === 'giant_germ');
  } else if (def.battleSwarm === 'nimble_momonga') {
    gainLifePoints(game, owner, 1000);
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(trigger.card?.id), cardName: trigger.card?.name,
      message: `Nimble Momonga: ${owner.username} ganhou 1000 LP.` });
    filterKey = 'spell_ruler_nimble_momonga_swarm';
    prompt = 'Nimble Momonga: você pode escolher até o número de Zonas de Monstros livres de cópias de Nimble Momonga no Deck para Invocar em Defesa com a face para baixo. Também pode não Invocar nenhuma.';
    candidates = owner.deck.filter(card => getEffectDefinition(card)?.key === 'nimble_momonga');
  } else return;

  if (game.status !== 'active') return;
  if (freeZones <= 0 || candidates.length <= 0) {
    game.log.push({ message: `${trigger.card?.name || 'Efeito de recrutamento'}: não havia alvo elegível no Deck ou Zona de Monstros livre.` });
    finishIfLifePointsReachedZero(game);
    return;
  }
  const maxSelect = Math.min(freeZones, candidates.length, def.battleRecruiterAttribute ? 1 : freeZones);
  const entries = deckChoiceCandidates(owner, candidates);
  const opened = openEffectMultiChoice(game, owner, trigger.card || { id: trigger.effectKey, name: trigger.effectKey },
    effectKey, entries, prompt, 0, maxSelect, filterKey);
  if (!opened) game.log.push({ message: `${trigger.card?.name || 'Efeito de recrutamento'}: não foi possível abrir a escolha de monstros do Deck.` });
  finishIfLifePointsReachedZero(game);
}
function resolveSpellRulerRitualSearchTrigger(game, trigger) {
  const controller = game.players[Number(trigger?.playerId)];
  const effectKey = trigger?.effectKey;
  if (!controller || isSkillDrainActive(game)) return;
  const sourceOnField = controller.field.monsters.find(card => card && !card.faceDown && card.instanceId === trigger.instanceId);
  if (!sourceOnField) return;
  const candidates = controller.deck.filter(card => effectKey === 'senju_of_the_thousand_hands'
    ? isRitualMonster(card) : effectKey === 'sonic_bird' ? isRitualSpell(card) : false);
  if (!candidates.length) {
    game.log.push({ message: `${sourceOnField.name}: não havia ${effectKey === 'sonic_bird' ? 'Magia' : 'Monstro'} de Ritual no Deck para adicionar à mão.` });
    return;
  }
  const entries = deckChoiceCandidates(controller, candidates);
  const isBird = effectKey === 'sonic_bird';
  openEffectMultiChoice(game, controller, sourceOnField, effectKey, entries,
    isBird ? 'Sonic Bird: você pode escolher 1 Magia de Ritual do Deck para adicionar à mão.'
      : 'Senju of the Thousand Hands: você pode escolher 1 Monstro de Ritual do Deck para adicionar à mão.',
    0, 1, isBird ? 'spell_ruler_sonic_bird_ritual_spell' : 'spell_ruler_senju_ritual_monster');
}
function resolveSpellRulerDeckChoice(game, player, pending, selectedCandidates) {
  const filterKey = pending.filterKey;
  const choices = selectedCandidates.map(candidate => ({ candidate, found: resolveCardRef(game, candidate.ref) }));
  if (choices.some(({ found }) => !found || found.zone !== 'deck' || Number(found.player.id) !== Number(player.id))) {
    game.pendingChoice = pending;
    return fail('Uma das cartas escolhidas não está mais no seu Deck. Revise a seleção.');
  }
  const freeZones = player.field.monsters.filter((card, slot) => card === null && !isPsvMonsterZoneBlocked(game, player.id, slot)).length;
  if (filterKey === 'spell_ruler_battle_recruiter_single'
    || filterKey === 'spell_ruler_giant_germ_swarm' || filterKey === 'spell_ruler_nimble_momonga_swarm') {
    const def = effectByKey(pending.effectKey);
    const valid = choices.every(({ found }) => isMonster(found.card) && !isExtraDeckMonster(found.card) && !isRitualMonster(found.card)
      && (filterKey !== 'spell_ruler_battle_recruiter_single'
        ? getEffectDefinition(found.card)?.key === (filterKey === 'spell_ruler_giant_germ_swarm' ? 'giant_germ' : 'nimble_momonga')
        : def?.battleRecruiterAttribute && normalizeAttribute(found.card.attribute || '') === normalizeAttribute(def.battleRecruiterAttribute)
          && Number(found.card.atk || 0) <= 1500));
    const unique = new Set(choices.map(({ found }) => found.card.instanceId || `${found.card.id}:${found.index}`));
    if (!valid || unique.size !== choices.length || choices.length > freeZones
      || (filterKey === 'spell_ruler_battle_recruiter_single' && choices.length > 1)) {
      game.pendingChoice = pending;
      return fail('A seleção não atende aos requisitos do recrutador ou excede as Zonas de Monstros livres.');
    }
    game.pendingChoice = null;
    if (!choices.length) {
      game.log.push({ message: `${pending.sourceCard?.name || 'Efeito de recrutamento'}: o controlador decidiu não Invocar um monstro do Deck.` });
    } else {
      const ordered = [...choices].sort((a, b) => b.found.index - a.found.index);
      const summonedNames = [];
      for (const entry of ordered) {
        const currentIndex = entry.found.player.deck.findIndex(card => entry.found.card.instanceId
          ? card.instanceId === entry.found.card.instanceId : card === entry.found.card);
        if (currentIndex < 0) continue;
        const [selected] = player.deck.splice(currentIndex, 1);
        const slot = firstPsvFreeZone(game, player);
        if (slot < 0) { player.deck.push(selected); continue; }
        const position = filterKey === 'spell_ruler_nimble_momonga_swarm' ? 'defense' : 'attack';
        const summoned = makeSummonedMonster(selected, player, position, 'special');
        player.field.monsters[slot] = summoned;
        summonedNames.push(summoned.name);
      }
      shuffle(player.deck);
      game.log.push({ eventType: 'EFFECT_CARD_CHOICE_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard?.id), cardName: pending.sourceCard?.name,
        message: `${pending.sourceCard?.name || 'Efeito de recrutamento'}: ${player.username} Invocou ${summonedNames.length} monstro(s) do Deck${filterKey === 'spell_ruler_nimble_momonga_swarm' ? ' em Defesa com a face para baixo' : ' em Ataque com a face para cima'}: ${summonedNames.join(', ')}.` });
    }
  } else if (filterKey === 'spell_ruler_senju_ritual_monster' || filterKey === 'spell_ruler_sonic_bird_ritual_spell') {
    if (choices.length > 1 || (choices.length === 1 && !(filterKey === 'spell_ruler_senju_ritual_monster'
      ? isRitualMonster(choices[0].found.card) : isRitualSpell(choices[0].found.card)))) {
      game.pendingChoice = pending;
      return fail('Escolha uma única carta de Ritual válida para adicionar à mão.');
    }
    if (!choices.length) {
      game.pendingChoice = null;
      game.log.push({ message: `${pending.sourceCard?.name || 'Buscador de Ritual'}: o controlador decidiu não adicionar uma carta à mão.` });
    } else {
      const found = choices[0].found;
      const currentIndex = player.deck.findIndex(card => found.card.instanceId
        ? card.instanceId === found.card.instanceId : card === found.card);
      if (currentIndex < 0) {
        game.pendingChoice = pending;
        return fail('A carta de Ritual escolhida não está mais no Deck.');
      }
      game.pendingChoice = null;
      const [selected] = player.deck.splice(currentIndex, 1);
      player.hand.push({ ...selected, faceDown: false });
      shuffle(player.deck);
      game.log.push({ eventType: 'EFFECT_SEARCH_RESOLVED', playerId: Number(player.id), cardId: Number(pending.sourceCard?.id), cardName: pending.sourceCard?.name,
        message: `${pending.sourceCard?.name}: ${player.username} adicionou ${selected.name} à mão.` });
    }
  } else return null;
  if (game.pendingResolution) resumePendingChainResolution(game);
  else resolvePendingTriggers(game);
  finishIfLifePointsReachedZero(game);
  return succeeds({ choiceResolved: true, selectedCount: choices.length });
}

// LON 01670: o adversario escolhe se reviver e em qual posicao, sem revelar mao/Deck.
function resolveLonGilasaurusTrigger(game, trigger) {
  const controller=game.players[Number(trigger.playerId)];
  const opponent=game.players[Number(trigger.opponentId)];
  // Depois de Invocacao-Especial bem-sucedida, o gatilho resolve mesmo que
  // Gilasaurus deixe o campo na janela de resposta. Invocacao negada cancela
  // este gatilho em finishResolvedChain.
  if (!controller || !opponent || lonJowgenStopsSpecialSummon(game) || firstPsvFreeZone(game,opponent)<0) return;
  const candidates=opponent.graveyard.flatMap((card,index)=>
    canReviveFromGraveyard(card) ? ['attack','defense'].map(position=>({
      choiceId:makeChoiceId(game,'lon-gila-revive',index*2+(position==='defense'?1:0)),
      card:{...card},label:`${card.name} · ${position==='attack'?'Ataque':'Defesa'}`,ownerId:Number(opponent.id),
      position,ref:{ownerId:Number(opponent.id),zone:'graveyard',index,...(card.instanceId?{instanceId:card.instanceId}:{})}
    })) : []);
  if (!candidates.length) return;
  game.pendingChoice={id:makeChoiceId(game,'lon-gila-revive',game.log.length),type:'lon_gilasaurus_revival',
    playerId:Number(opponent.id),sourceCard:{id:45894482,name:'Gilasaurus'},canDecline:true,
    declineLabel:'Nao reviver',effectKey:'gilasaurus',
    prompt:'Gilasaurus: voce pode Invocar por Invocacao-Especial um monstro do seu Cemiterio. Escolha o monstro e a posicao, ou recuse.',
    candidates};
}

function resolvePendingTriggers(game) {
  if (!game || game.chain || game.status !== 'active') return;
  applyKotodamaFieldRule(game);
  checkExodiaWinCondition(game);
  let safety = 100;
  while (game.pendingTriggers?.length && safety-- > 0 && game.status === 'active' && !game.chain && !game.pendingChoice) {
    const trigger = game.pendingTriggers.shift();
    if (trigger?.type === 'lon_card_safe_return') resolveLonSafeReturnTrigger(game,trigger);
    else if (trigger?.type === 'lon_revival_jam') {
      const owner=game.players[Number(trigger.ownerId)];
      const corpse=owner?.graveyard.find(card=>card.instanceId===trigger.sourceInstanceId && Number(card.id)===31709826);
      if (corpse && Number(owner.lifePoints)>1000) {
        game.pendingChoice={id:makeChoiceId(game,'lon-revival-jam-cost',1),type:'lon_revival_jam_cost',
          playerId:Number(owner.id),sourceCard:{...corpse},sourceInstanceId:corpse.instanceId,canDecline:true,
          declineLabel:'Nao pagar · permanecer no Cemiterio',prompt:'Revival Jam: pagar 1000 PV para Invocar na proxima Preparacao?',
          candidates:[{choiceId:makeChoiceId(game,'lon-revival-jam-pay',0),option:'pay',
            ownerId:Number(owner.id),card:{id:31709826,name:'Pagar 1000 PV',type:'Custo de efeito'}}]};
      }
    }
    else if (trigger?.type === 'lon_last_warrior') resolveLonLastWarriorTrigger(game,trigger);
    else if (trigger?.type === 'lon_gilasaurus') resolveLonGilasaurusTrigger(game, trigger);
    else if (trigger?.type === 'flip') resolveFlipEffectTrigger(game, trigger);
    else if (trigger?.type === 'spell_ruler_control_shift') resolveSpellRulerControlShiftTrigger(game, trigger);
    else if (trigger?.type === 'spell_ruler_reactive_graveyard') resolveSpellRulerReactiveGraveyardTrigger(game, trigger);
    else if (trigger?.type === 'spell_ruler_equip_recycle') resolveSpellRulerEquipRecycleTrigger(game, trigger);
    else if (trigger?.type === 'spear_cretin') resolveSpearCretinGraveyardTrigger(game, trigger);
    else if (trigger?.type === 'spell_ruler_battle_recruiter') resolveSpellRulerBattleRecruiterTrigger(game, trigger);
    else if (trigger?.type === 'spell_ruler_ritual_search') resolveSpellRulerRitualSearchTrigger(game, trigger);
    else if (trigger?.type === 'tp2_dragon_seeker') resolveDragonSeekerSummonTrigger(game, trigger);
    else if (trigger?.type === 'position_change') resolvePositionChangeEffect(game, trigger);
    else if (trigger?.type === 'classic_normal_or_flip_summon') resolvePuppeteerSummonTrigger(game, trigger);
    else if (trigger?.type === 'cockroach_knight') resolveCockroachKnightTrigger(game, trigger);
    else if (trigger?.type === 'last_will') {
      const player = game.players[Number(trigger.playerId)];
      const candidates = player ? player.deck.filter(card => isMonster(card) && Number(card.atk) <= 1500) : [];
      if (player && candidates.length && firstPsvFreeZone(game, player) >= 0) {
        openDeckSearchChoice(game, player, player.lastWillSourceCard || { id: 'last_will', name: 'Last Will' }, candidates, 'last_will', 'Escolha 1 monstro com 1500 ATK ou menos no Deck para Invocar por Invocação-Especial.', true);
      } else if (player) game.log.push({ message: `Last Will: não havia alvo elegível ou Zona de Monstros livre quando o efeito resolveu.` });
    } else resolveClassicGraveyardTrigger(game, trigger);
    checkExodiaWinCondition(game);
  }
}
// LON 01670: bloqueio continuo de Jowgen, compartilhado por todos os caminhos
// de Invocacao-Especial; Skill Drain suprime o efeito de monstro face-up.
// LON 01671: ambos os bloqueios sao mediados pelo servidor; Jinzo e
// Metal Detector suprimem Armadilhas Continuas, Skill Drain suprime monstros.
function lonMaskOfRestrictActive(game) { return isPsvContinuousActive(game,'mask_of_restrict'); }
function lonLastWarriorStopsSummon(game) {
  return Boolean(!isSkillDrainActive(game) && game?.playerOrder?.some(id =>
    game.players[id].field.monsters.some(card => card && !card.faceDown
      && Number(card.id) === 86099788
      && getEffectDefinition(card)?.key === 'the_last_warrior_from_another_planet')));
}
function lonJamBreedingActive(game, playerId) {
  const holder=game?.players?.[Number(playerId)];
  return Boolean(holder?.field?.spells?.some(card => card && !card.faceDown && card.activated
    && Number(card.id)===21770260 && getEffectDefinition(card)?.key==='jam_breeding_machine'
    && !isPsvContinuousEffectSuppressed(game,card)));
}
function lonSummonBlockReason(game, special = true) {
  if (lonLastWarriorStopsSummon(game)) return 'The Last Warrior from Another Planet impede Invocacoes de ambos os jogadores.';
  if (special && lonJowgenStopsSpecialSummon(game)) return 'Jowgen the Spiritualist impede Invocacoes-Especiais de ambos os jogadores.';
  return null;
}
function queueLonLastWarriorTrigger(game, summoned) {
  if (Number(summoned?.id) !== 86099788 || getEffectDefinition(summoned)?.key !== 'the_last_warrior_from_another_planet'
    || summoned.faceDown || summoned.lonLastWarriorTriggerQueued) return;
  summoned.lonLastWarriorTriggerQueued = true;
  (game.pendingTriggers ||= []).push({ type:'lon_last_warrior', playerId:Number(summoned.controllerId ?? game.playerOrder.find(id =>
    game.players[id].field.monsters.includes(summoned))), instanceId:summoned.instanceId });
}
function resolveLonLastWarriorTrigger(game, trigger) {
  const p = game.players[Number(trigger.playerId)];
  const source = p?.field.monsters.find(m => m && m.instanceId === trigger.instanceId && Number(m.id) === 86099788);
  if (!source || source.faceDown || isSkillDrainActive(game)) return;
  let destroyed = 0;
  for (let slot=0;slot<p.field.monsters.length;slot++) {
    const m=p.field.monsters[slot];
    if (m && m.instanceId !== trigger.instanceId && sendFieldMonsterToDestination(game,p.id,slot,'graveyard',{destroyed:true})) destroyed++;
  }
  game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(p.id),cardId:86099788,
    message:`The Last Warrior from Another Planet destruiu ${destroyed} outro(s) monstro(s) de ${p.username}.`});
}
function lonJowgenStopsSpecialSummon(game) {
  return Boolean(!isSkillDrainActive(game) && game?.playerOrder?.some(id =>
    game.players[id].field.monsters.some(card => card && !card.faceDown
      && Number(card.id) === 41855169 && getEffectDefinition(card)?.key === 'jowgen_the_spiritualist')));
}

function isPsvJinzoActive(game) {
  return Boolean(game?.playerOrder?.some(id => game.players[id].field.monsters.some(card =>
    card && !card.faceDown && getEffectDefinition(card)?.key === 'jinzo')));
}
function isPsvContinuousActive(game, key, ownerId = null) {
  return Boolean(game?.playerOrder?.some(id => (ownerId == null || Number(ownerId) === Number(id))
    && game.players[id].field.spells.some(card => card && !card.faceDown && card.activated
      && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === key && (getEffectDefinition(card)?.kind !== 'trap' || !isPsvJinzoActive(game)))));
}
// 0.16.47 — Slifer: resolved summons are processed only once per field appearance.
// Persisting the reduction on the summoned monster means removing Slifer will not
// retroactively restore ATK; turning it face-down or leaving the field clears it.
// Rá: efeito opcional disparado somente na Invocação-Normal.
// A janela é privada e bloqueia ações de ambos os jogadores até a escolha.
function openRaNormalSummonLpChoice(game, player, card, slot) {
  if (game.pendingChoice || !card || card.faceDown || !player || Number(player.lifePoints) <= 100
    || isSkillDrainActive(game) || getEffectDefinition(card)?.key !== 'the_winged_dragon_of_ra') return false;
  game.pendingChoice = {
    id:makeChoiceId(game,'ra-normal-summon-lp',game.log.length), type:'ra_normal_summon_lp',
    playerId:Number(player.id), sourceCard:{...card}, sourceInstanceId:card.instanceId, sourceSlot:slot,
    effectKey:'the_winged_dragon_of_ra', canDecline:true, declineLabel:'Não pagar PV',
    prompt:`Rá: deseja pagar ${Number(player.lifePoints)-100} PV para ficar com 100 PV e ganhar o mesmo valor em ATK/DEF?`,
    candidates:[{choiceId:'pay',label:'Pagar PV e fortalecer Rá',card:{...card},ownerId:Number(player.id)}]
  };
  return true;
}
function resolveSliferSummonPenalty(game, playerId, slot) {
  const holder = game.players[Number(playerId)];
  const monster = holder?.field?.monsters?.[slot];
  if (!monster || !isMonster(monster) || monster.sliferSummonProcessed) return false;
  monster.sliferSummonProcessed = true;
  if (monster.faceDown || monster.position !== 'attack' || isSkillDrainActive(game)) return false;
  const opponent = game.players[Number(opponentIdFor(game, playerId))];
  const slifers = (opponent?.field?.monsters || []).filter(card => card && !card.faceDown
    && getEffectDefinition(card)?.key === 'slifer_the_sky_dragon');
  for (const slifer of slifers) {
    const before = effectiveMonsterStats(game, monster).atk;
    if (before <= 0) continue;
    monster.sliferAttackLoss = Math.max(0, Number(monster.sliferAttackLoss || 0)) + 2000;
    const after = effectiveMonsterStats(game, monster).atk;
    game.log.push({ eventType:'EFFECT_RESOLVED', playerId:Number(opponent.id),
      cardId:Number(slifer.id), cardName:slifer.name,
      message:`Slifer, o Dragão Celeste: ${monster.name} perdeu 2000 ATK (${before} → ${after}).` });
    if (after === 0) {
      sendFieldMonsterToDestination(game, holder.id, slot, 'graveyard', {destroyed:true});
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(opponent.id),cardId:Number(slifer.id),cardName:slifer.name,
        message:`Slifer, o Dragão Celeste destruiu ${monster.name} porque seu ATK foi reduzido a 0.`});
      break;
    }
  }
  return Boolean(slifers.length);
}
function resolveSliferAtEndPhase(game) {
  for (const id of game.playerOrder || []) {
    const player = game.players[id];
    for (let slot = 0; slot < player.field.monsters.length; slot++) {
      const monster = player.field.monsters[slot];
      if (!monster || monster.faceDown || !['slifer_the_sky_dragon','obelisk_the_tormentor'].includes(getEffectDefinition(monster)?.key)
        || monster.summonMethod === 'normal' || isSkillDrainActive(game)) continue;
      const name = monster.name;
      sendFieldMonsterToDestination(game, player.id, slot, 'graveyard', {destroyed:false});
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(monster.id),cardName:name,
        message:`${name} foi enviado ao Cemitério durante a Fase Final porque foi Invocado por Invocação-Especial.`});
    }
  }
}
function isSkillDrainActive(game) {
  return Boolean(!isPsvJinzoActive(game) && game?.playerOrder?.some(id => game.players[id].field.spells.some(card => {
    const activeDef = getEffectDefinition(card);
    return card && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && activeDef?.key === 'skill_drain';
  })));
}

function isLordOfDFaceUp(game) {
  return Boolean(game?.playerOrder?.some(id => game.players[id].field.monsters.some(card =>
    card && !card.faceDown && getEffectDefinition(card)?.key === 'lord_of_d')));
}

function isObeliskProtectedFromTarget(game, monster) {
  return Boolean(monster && !monster.faceDown && getEffectDefinition(monster)?.key === 'obelisk_the_tormentor' && !isSkillDrainActive(game));
}
function isDragonProtectedByLordOfD(game, monster, _effectPlayerId = null) {
  // Lord of D. impede ambos os duelistas de escolherem qualquer Dragão no campo como alvo.
  // Não é proteção contra ataques nem contra efeitos que não escolhem alvo.
  if (!monster || monster.faceDown || psvEffectiveMonsterRace(game, monster) !== 'dragon' || isSkillDrainActive(game)) return false;
  return isLordOfDFaceUp(game);
}

// PSV: Umi precisa estar face-up em qualquer Zona de Campo; Skill Drain
// suspende os efeitos contínuos dos monstros protegidos sem afetar Umi.
function isPsvUmiFaceUp(game) {
  return Boolean(game?.playerOrder?.some(id => {
    const spell = game.players[id]?.field?.fieldSpell;
    return spell && !psvFieldSpellSuppressed(game, spell) && !spell.faceDown && (spell.activated || spell.isFieldSpell)
      && (getEffectDefinition(spell)?.key === 'umi' || normalizeEffectText(spell.name) === 'umi');
  }));
}
function isPsvUmiMonsterSpellImmune(game, monster) {
  if (!monster || monster.faceDown || isSkillDrainActive(game) || !isPsvUmiFaceUp(game)) return false;
  return ['the_legendary_fisherman', 'deepsea_warrior'].includes(getEffectDefinition(monster)?.key);
}
function isPsvFishermanUntargetableForBattle(game, monster) {
  return monster && !monster.faceDown && !isSkillDrainActive(game) && isPsvUmiFaceUp(game)
    && getEffectDefinition(monster)?.key === 'the_legendary_fisherman';
}
function psvOpponentHasAttackableMonster(game, opponent) {
  return Boolean(opponent?.field?.monsters?.some(monster => monster && !isPsvFishermanUntargetableForBattle(game, monster)));
}
function isPsvUmiImmuneToEffect(game, monster, def) {
  return def?.kind === 'spell' && isPsvUmiMonsterSpellImmune(game, monster);
}

function isAttackBlockedByEquip(game, monster) {
  if (isMonsterBlockedBySpellbindingCircle(game, monster)) return true;
  if (psvEquipEffectsSuppressed(game) || !monster) return false;
  return game.playerOrder.some(id => game.players[id].field.spells.some(item => item && !item.faceDown && item.activated
    && item.equippedToInstanceId === monster.instanceId && (
      (Number(item.id) === 69954399 && getEffectDefinition(item)?.key === 'ekibyo_drakmord')
      || (Number(item.id) === 56948373 && getEffectDefinition(item)?.key === 'mask_of_the_accursed')
      || (psvEffectiveMonsterRace(game, monster) !== 'machine' && getEffectDefinition(item)?.key === 'paralyzing_potion'))));
}

function requiredRingOfMagnetismTarget(game, attackingPlayerId) {
  if (psvEquipEffectsSuppressed(game)) return null;
  const defender = game.players[opponentIdFor(game, attackingPlayerId)];
  if (!defender) return null;
  for (const equip of defender.field.spells) {
    if (!equip || equip.faceDown || !equip.activated || getEffectDefinition(equip)?.key !== 'ring_of_magnetism' || !equip.equippedToInstanceId) continue;
    const slot = defender.field.monsters.findIndex(monster => monster && !monster.faceDown && monster.instanceId === equip.equippedToInstanceId);
    if (slot >= 0 && !isPsvUmiMonsterSpellImmune(game, defender.field.monsters[slot])) return { slot, monster: defender.field.monsters[slot], equip };
  }
  return null;
}

function isThousandEyesRestrictionActive(game, otherMonster) {
  if (!game || isSkillDrainActive(game)) return false;
  return game.playerOrder.some(id => game.players[id].field.monsters.some(monster => monster && !monster.faceDown
    && getEffectDefinition(monster)?.key === 'thousand_eyes_restrict'
    && monster.instanceId !== otherMonster?.instanceId));
}
function findRelinquishedEquip(game, monster) {
  if (!monster?.instanceId || !['relinquished','thousand_eyes_restrict'].includes(getEffectDefinition(monster)?.key)) return null;
  for (const id of game.playerOrder || []) {
    const player = game.players[id];
    const slot = player?.field?.spells?.findIndex(item => item?.relinquishedEquip === true
      && item.equippedToInstanceId === monster.instanceId) ?? -1;
    if (slot >= 0) return { player, slot, card: player.field.spells[slot] };
  }
  return null;
}
function destroyRelinquishedEquipInstead(game, monster) {
  if (isSkillDrainActive(game) || monster?.faceDown) return false;
  const equipped = findRelinquishedEquip(game, monster);
  if (!equipped) return false;
  const name = equipped.card.name;
  sendFieldSpellToGraveyard(game, equipped.player.id, equipped.slot);
  game.log.push({ eventType: 'EFFECT_RESOLVED', cardName: monster.name,
    message: `${monster.name}: o monstro equipado (${name}) foi destruído em vez desta carta.` });
  return true;
}
// Regra MetaDuel: com um monstro equipado, o dano de batalha que seria
// sofrido pelo controlador de Renunciado vai SOMENTE para o adversário.
// Retorna true apenas quando a transferência realmente foi aplicada.
// Consultar antes de destruir o Equipamento substituto durante a batalha.
function redirectRelinquishedBattleDamage(game, monster, damage, prevented = false) {
  if (isSkillDrainActive(game) || monster?.faceDown || prevented || !(Number(damage) > 0)) return false;
  if (getEffectDefinition(monster)?.key !== 'relinquished' || !findRelinquishedEquip(game, monster)) return false;
  const controllerId = (game.playerOrder || []).find(id => game.players[id]?.field?.monsters?.some(item => item?.instanceId === monster.instanceId));
  if (controllerId == null) return false;
  const opponent = game.players[Number(opponentIdFor(game, controllerId))];
  if (!opponent) return false;
  opponent.lifePoints -= Number(damage);
  game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(controllerId), cardId: Number(monster.id), cardName: monster.name,
    message: `${monster.name}: ${Number(damage)} de dano de batalha foram direcionados somente a ${opponent.username} porque havia um monstro equipado.` });
  return true;
}

function effectiveMonsterStats(game, monster) {
  if (!monster) return { atk: 0, def: 0 };
  const shieldSwap = !isPsvUmiMonsterSpellImmune(game, monster) && Number(game?.shieldAndSwordUntilTurn) === Number(game?.turn)
    ? game.shieldAndSwordSwaps?.[String(monster.instanceId)] : null;
  const cocoonEquipped = !psvEquipEffectsSuppressed(game) && Boolean(monster.instanceId && game?.playerOrder?.some(id =>
    game.players[id]?.field?.spells?.some(item => item && !item.faceDown && item.equippedToInstanceId === monster.instanceId
      && getEffectDefinition(item)?.key === 'cocoon_of_evolution')));
  const relinquishedEquip = !monster.faceDown && !isSkillDrainActive(game) && ['relinquished','thousand_eyes_restrict'].includes(getEffectDefinition(monster)?.key) ? findRelinquishedEquip(game, monster) : null;
  const originalAtk = relinquishedEquip ? Number(relinquishedEquip.card.relinquishedCopiedAtk || 0)
    : cocoonEquipped ? 0 : Number(monster.atk || 0);
  const originalDef = relinquishedEquip ? Number(relinquishedEquip.card.relinquishedCopiedDef || 0)
    : cocoonEquipped ? 2000 : Number(monster.def || 0);
  const baseAtk = Math.max(0, Number(shieldSwap ? originalDef : originalAtk));
  const baseDef = Math.max(0, Number(shieldSwap ? originalAtk : originalDef));
  const race = psvEffectiveMonsterRace(game, monster);
  const attribute = lonEffectiveMonsterAttribute(game, monster);
  let atkModifier = 0;
  let defModifier = 0;
  const spellImmune = isPsvUmiMonsterSpellImmune(game, monster);
  if (!spellImmune && !psvEquipEffectsSuppressed(game) && attribute === 'water') {
    for (const id of game.playerOrder) for (const equip of game.players[id].field.spells) {
      if (equip && !equip.faceDown && equip.activated && Number(equip.id) === 55226821
        && getEffectDefinition(equip)?.key === 'lightning_blade' && equip.equippedToInstanceId
        && findMonsterByInstanceId(game, equip.equippedToInstanceId)) atkModifier -= 500;
    }
  }
  for (const id of game.playerOrder) {
    const player = game.players[id];
    const fieldSpell = player.field.fieldSpell;
    if (!spellImmune && fieldSpell && !psvFieldSpellSuppressed(game, fieldSpell) && !fieldSpell.faceDown && (fieldSpell.activated || fieldSpell.isFieldSpell)) {
      const fieldDef = getEffectDefinition(fieldSpell);
      const data = fieldDef && FIELD_SPELL_EFFECTS[fieldDef.key];
      const matchesRace = Array.isArray(data?.races) && data.races.some(item => normalizeRace(item) === race);
      const matchesAttribute = Array.isArray(data?.attributes) && data.attributes.some(item => normalizeAttribute(item) === attribute);
      if (data && (matchesRace || matchesAttribute)) {
        atkModifier += Number(data.atkBonus ?? data.bonus ?? 0);
        defModifier += Number(data.defBonus ?? data.bonus ?? 0) - Number(data.defPenalty || 0);
      }
      if (data?.defensePositionBonus && (monster.position || 'attack') === 'defense') {
        defModifier += Number(data.defensePositionBonus);
      }
      if (data && Array.isArray(data.penaltyRaces) && data.penaltyRaces.some(item => normalizeRace(item) === race)) {
        const penalty = Number(data.penalty || 0);
        atkModifier -= penalty;
        defModifier -= penalty;
      }
    }
    for (const item of player.field.spells) {
      if (spellImmune || psvEquipEffectsSuppressed(game) || !item || item.faceDown || item.equippedToInstanceId !== monster.instanceId) continue;
      if(item.psvSwordHunterEquip){atkModifier+=200;continue;}
      const equipDef = getEffectDefinition(item);
      const data = equipDef && EQUIP_SPELL_EFFECTS[equipDef.key];
      if (!data) continue;
      if (equipDef?.key === 'seven_completed') {
        if (item.psvMode === 'atk') atkModifier += 700;
        else if (item.psvMode === 'def') defModifier += 700;
      }
      if (data.atkMultiplierWhenLpLower != null) {
        const rival = game.players[Number(opponentIdFor(game, player.id))];
        const multiplier = rival && Number(player.lifePoints) < Number(rival.lifePoints)
          ? Number(data.atkMultiplierWhenLpLower) : Number(data.atkMultiplierOtherwise ?? 1);
        atkModifier += Math.floor(baseAtk * (multiplier - 1));
      }
      // LON: efeitos de Equipamento devem reagir a cada mudança do campo, sem acumular bônus antigos.
      const dynamicBonus = Number(data.perSpellTrapBonus || 0) * (player.field.spells.filter(Boolean).length + (player.field.fieldSpell ? 1 : 0))
        + Number(data.perFaceUpMonsterBonus || 0) * player.field.monsters.filter(card => card && !card.faceDown).length;
      atkModifier += dynamicBonus; defModifier += dynamicBonus;
      atkModifier += Number(data.atkBonus ?? data.bonus ?? 0) - Number(item.standbyAtkLoss || 0);
      defModifier += Number(data.defBonus ?? data.bonus ?? 0);
    }
  }
  // Auras de atributo e efeitos contínuos de Metal Raiders são calculados dinamicamente,
  // evitando bônus permanentes duplicados quando monstros entram/saem do campo.
  let controller = null;
  for (const id of game.playerOrder) {
    const current = game.players[id];
    if (current.field.monsters.some(item => item && item.instanceId === monster.instanceId)) { controller = current; break; }
  }
  controller ||= game.players[Number(monster.ownerId)] || game.players[Number(game.activePlayerId)];
  for (const id of game.playerOrder) {
    const auraPlayer = game.players[id];
    for (const aura of auraPlayer.field.monsters) {
      if (!aura || aura.faceDown) continue;
      const auraDef = getEffectDefinition(aura);
      if (!auraDef) continue;
      if (auraDef.boostAttribute && attribute === normalizeAttribute(auraDef.boostAttribute)) {
        atkModifier += Number(auraDef.boost || 0); defModifier += Number(auraDef.boost || 0);
      }
      if (auraDef.penaltyAttribute && attribute === normalizeAttribute(auraDef.penaltyAttribute)) {
        atkModifier -= Number(auraDef.penalty || 0); defModifier -= Number(auraDef.penalty || 0);
      }
    }
  }
  // Castle of Dark Illusions applies individual cumulative stat changes to the Zombie
  // monsters present at each resolution (not an aura retroactively applied to later summons).
  atkModifier -= Number(monster.sliferAttackLoss || 0);
  if (getEffectDefinition(monster)?.key === 'the_winged_dragon_of_ra' && !monster.faceDown && !isSkillDrainActive(game)) {
    atkModifier += Number(monster.raLpBonus || 0);
    defModifier += Number(monster.raLpBonus || 0);
  }
  atkModifier += Number(monster.castleOfDarkIllusionsAtkBonus || 0);
  defModifier += Number(monster.castleOfDarkIllusionsDefBonus || 0);
  const ownDef = getEffectDefinition(monster);
  if (ownDef?.key === 'pumpking' && !monster.faceDown && hasFaceUpCastleOfDarkIllusions(game)) {
    const accumulated = Math.min(4, Number(monster.pumpkingStandbyCount || 0)) * 100;
    atkModifier += 100 + accumulated;
    defModifier += 100 + accumulated;
  }
  if (ownDef?.perHandCardBonus && controller && (ownDef.key !== 'slifer_the_sky_dragon' || (!monster.faceDown && !isSkillDrainActive(game)))) {
    const bonus = Number(ownDef.perHandCardBonus) * controller.hand.length;
    atkModifier += bonus; defModifier += bonus;
  }
  if (!monster.faceDown && !isSkillDrainActive(game) && controller) {
    if (ownDef?.perHandCardPenalty) {
      const penalty = Number(ownDef.perHandCardPenalty) * controller.hand.length;
      atkModifier -= penalty; defModifier -= penalty;
    }
    // LON 01663: bônus/redução contínuos somente durante a Battle Phase correta.
    if (game.phase === 'BATTLE') {
      const activeId = Number(game.activePlayerId);
      if (ownDef?.key === 'spirit_of_flames' && Number(monster.id) === 13522325 && activeId === Number(controller.id)) atkModifier += 300;
      if (ownDef?.key === 'the_rock_spirit' && Number(monster.id) === 76305638 && activeId !== Number(controller.id)) atkModifier += 300;
      if (activeId === Number(controller.id)) {
        const rival = game.players[Number(opponentIdFor(game, controller.id))];
        if (rival?.field?.monsters) atkModifier -= 300 * rival.field.monsters.filter(card => card && !card.faceDown
          && Number(card.id) === 77527210 && getEffectDefinition(card)?.key === 'soul_of_purity_and_light').length;
      }
    }
    if (ownDef?.key === 'nuvia_the_wicked' && Number(monster.id) === 12953226) {
      const rival = game.players[Number(opponentIdFor(game, controller.id))];
      if (rival) atkModifier -= 200 * rival.field.monsters.filter(Boolean).length;
    }
    if (ownDef?.key === 'bazoo_the_soul_eater' && Number(monster.id) === 40133511) atkModifier += Number(monster.lonBazooBonus || 0);
    if (ownDef?.key === 'zombyra_the_dark' && Number(monster.id) === 88472456) {
      atkModifier -= Number(monster.lonZombyraBattleLoss || 0);
    }
    if (ownDef?.opponentMonsterAtkPenalty) {
      const opponent = game.players[Number(opponentIdFor(game, controller.id))];
      if (opponent?.field?.monsters?.some(Boolean)) atkModifier -= Number(ownDef.opponentMonsterAtkPenalty);
    }
  }
  if (ownDef?.perGraveyardMonsterBonus && controller) {
    atkModifier += Number(ownDef.perGraveyardMonsterBonus) * controller.graveyard.filter(isMonster).length;
  }
  if (ownDef?.perEquippedSpellBonus && monster.instanceId) {
    const equipCount = game.playerOrder.reduce((total, id) => total + game.players[id].field.spells.filter(item => item
      && !item.faceDown && item.activated && item.equippedToInstanceId === monster.instanceId && getEffectDefinition(item)?.equip).length, 0);
    atkModifier += Number(ownDef.perEquippedSpellBonus) * equipCount;
  }
  if (ownDef?.key === 'buster_blader' && !monster.faceDown && !isSkillDrainActive(game)) {
    const opponent = game.players[Number(opponentIdFor(game, controller.id))];
    if (opponent) atkModifier += 500 * (opponent.field.monsters.filter(card => card && !card.faceDown
      && psvEffectiveMonsterRace(game, card) === 'dragon').length + opponent.graveyard.filter(card => isMonster(card) && normalizeRace(card.race) === 'dragon').length);
  }
  if (ownDef?.perFaceUpPlantBonus && !monster.faceDown && !isSkillDrainActive(game)) {
    const faceUpPlantCount = game.playerOrder.reduce((total, id) => total + game.players[id].field.monsters
      .filter(item => item && !item.faceDown && isMonster(item) && psvEffectiveMonsterRace(game, item) === 'plant').length, 0);
    atkModifier += Number(ownDef.perFaceUpPlantBonus) * faceUpPlantCount;
  }
  if (ownDef?.partnerCardName && controller && controller.field.monsters.some(item => item && !item.faceDown
    && normalizeEffectText(item.name) === normalizeEffectText(ownDef.partnerCardName))) {
    atkModifier += Number(ownDef.partnerAtkBonus || 0);
  }
  if (Number(monster.temporaryStatsUntilTurn) >= Number(game.turn)) {
    atkModifier += Number(monster.temporaryAtkBonus || 0);
    defModifier += Number(monster.temporaryDefBonus || 0);
    if (!spellImmune) {
      atkModifier += Number(monster.psvSpellTemporaryAtkBonus || 0);
      defModifier += Number(monster.psvSpellTemporaryDefBonus || 0);
    }
  }
  if (Number(game.reverseStatChangesTurn) === Number(game.turn)) {
    atkModifier *= -1;
    defModifier *= -1;
  }
  const limiterMultiplier = Number(monster.psvLimiterUntilTurn) === Number(game.turn)
    ? Math.max(1, Number(monster.psvLimiterMultiplier || 1)) : 1;
  // Cada Mirror Wall ainda no campo mantém sua própria redução no ATK dos
  // monstros que já atacaram contra ela. A remoção da Armadilha restaura o ATK.
  const activeMirrorWallMarks = Array.isArray(monster.psvMirrorWallMarks) ? monster.psvMirrorWallMarks : [];
  const activeMirrorWallCount = isPsvJinzoActive(game) ? 0 : activeMirrorWallMarks.filter(mark =>
    game.playerOrder.some(id => game.players[id].field.spells.some(card => card && !card.faceDown
      && card.activated && !isPsvContinuousEffectSuppressed(game, card) && getEffectDefinition(card)?.key === 'mirror_wall'
      && card.instanceId === mark && Number(id) !== Number(controller?.id)))).length;
  const mirrorFactor = Math.pow(0.5, activeMirrorWallCount);
  const lonFairyZero = game.phase === 'BATTLE' && Number(monster.lonFairyBoxZeroTurn) === Number(game.turn);
  return { atk: lonFairyZero ? 0 : Math.floor(Math.max(0, baseAtk + atkModifier) * limiterMultiplier * mirrorFactor), def: Math.max(0, baseDef + defModifier) };
}
function triggerGearfriedEquipDestruction(game, monsterInstanceId) {
  const attached = findMonsterByInstanceId(game, monsterInstanceId);
  if (!attached || attached.card.faceDown || isSkillDrainActive(game)
    || getEffectDefinition(attached.card)?.key !== 'gearfried_the_iron_knight') return 0;
  let destroyed = 0;
  for (const id of game.playerOrder) {
    const holder = game.players[id];
    for (let slot = 0; slot < holder.field.spells.length; slot++) {
      const equip = holder.field.spells[slot];
      if (!equip || equip.faceDown || !equip.activated || equip.equippedToInstanceId !== monsterInstanceId
        || !(getEffectDefinition(equip)?.equip || equip.psvKiseitaiEquip)) continue;
      const name = equip.name;
      sendFieldSpellToGraveyard(game, holder.id, slot, { destroyedByEffectControllerId: attached.player.id });
      destroyed++;
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(attached.player.id), cardId: Number(attached.card.id), cardName: attached.card.name,
        message: `${attached.card.name}: destruiu ${name} quando o equipamento foi ligado ao monstro.` });
    }
  }
  return destroyed;
}
function removeEquipsForMonster(game, monsterInstanceId) {
  if (!monsterInstanceId) return;
  for (const id of game.playerOrder) {
    const owner = game.players[id];
    for (let slot = 0; slot < owner.field.spells.length; slot++) {
      if (owner.field.spells[slot]?.equippedToInstanceId === monsterInstanceId
        && !owner.field.spells[slot].lonEkibyoReturning) sendFieldSpellToGraveyard(game, owner.id, slot);
    }
  }
}
function sendFieldMonstersToDestinationAsBatch(game, targets, destination = 'graveyard', options = {}) {
  const liveTargets = (targets || []).map(target => ({ playerId: Number(target.playerId), slot: Number(target.slot) }))
    .filter(target => Number.isInteger(target.slot) && target.slot >= 0 && target.slot < 5)
    .filter(target => Boolean(game.players[target.playerId]?.field?.monsters?.[target.slot]));
  const activeBanishers = activeBanisherCards(game);
  const targetInstances = new Set(liveTargets.map(target => game.players[target.playerId].field.monsters[target.slot]?.instanceId).filter(Boolean));
  const destroysLastBanisher = activeBanishers.length > 0
    && activeBanishers.every(entry => entry.instanceId && targetInstances.has(entry.instanceId));
  const previousSuppression = Boolean(game.banisherReplacementSuppressed);
  if (destination === 'graveyard' && destroysLastBanisher) game.banisherReplacementSuppressed = true;
  let moved = 0;
  try {
    for (const target of liveTargets) {
      if (game.players[target.playerId]?.field?.monsters?.[target.slot]) {
        sendFieldMonsterToDestination(game, target.playerId, target.slot, destination, options);
        moved++;
      }
    }
  } finally {
    game.banisherReplacementSuppressed = previousSuppression;
  }
  return moved;
}

function sendFieldMonsterToDestination(game, playerId, slot, destination = 'graveyard', options = {}) {
  const player = game.players[Number(playerId)];
  if (!player || !Number.isInteger(Number(slot)) || Number(slot) < 0 || Number(slot) > 4) return null;
  const card = player.field.monsters[Number(slot)];
  if (!card) return null;
  psvProhibitionResetExemption(game,card);
  const destroyed = options.destroyed ?? destination === 'graveyard';
  if (destination === 'graveyard' && card.immortalThunderFlipped && getEffectDefinition(card)?.key === 'immortal_of_thunder') {
    player.lifePoints -= 5000;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: depois de ter sido revelada, foi enviada ao Cemitério; ${player.username} perdeu 5000 LP.` });
  }
  if (card.instanceId) {
    for (const controllerId of game.playerOrder) {
      for (const source of game.players[controllerId].field.monsters) {
        if (source && source.psvInvitationTargetInstanceId === card.instanceId) delete source.psvInvitationTargetInstanceId;
      }
    }
  }
  if (card.instanceId && game.shieldAndSwordSwaps) delete game.shieldAndSwordSwaps[String(card.instanceId)];
  const linkedTrapId = card.revivedByTrapInstanceId || null;
  card.prematureBurialLeavingField = true;
  card.snatchStealLeavingField = true;
  card.lonNecrofearLeavingField = true;
  removeEquipsForMonster(game, card.instanceId);
  player.field.monsters[Number(slot)] = null;
  clearSpellbindingLinkForMonster(game, card.instanceId, Boolean(destroyed));
  if (getEffectDefinition(card)?.key === 'castle_of_dark_illusions') resetPumpkingProgressIfNoCastle(game);
  const owner = game.players[Number(card.ownerId)] || player;
  // Tokens cease to exist as soon as they leave the field: never add them to GY/banished/deck.
  if (card.isToken || /token/i.test(String(card.type || ''))) return card;
  const shouldQueueSpearCretin = destination === 'graveyard' && getEffectDefinition(card)?.key === 'spear_cretin' && card.spearCretinWasFlipped === true;
  const movedCard = { ...card, faceDown: false };
  // Identificação real da destruição em batalha: nunca inferir pelo nome ou pela presença no Cemitério.
  delete movedCard.lonBattleDestroyedTurn;
  if (destination === 'graveyard' && options.destroyedByBattle === true && !isBanisherOfTheLightActive(game))
    movedCard.lonBattleDestroyedTurn = Number(game.turn);
  for(const key of ['psvMagicalHat','psvMagicalHatGroupId','psvMagicalHatOriginal'])delete movedCard[key];
  delete movedCard.psvParasiteHostId;
  delete movedCard.lonFusionSentAsMaterial;
  delete movedCard.lonNecrofearDestroyedTurn;
  delete movedCard.lonNecrofearHandledTurn;
  delete movedCard.lonNecrofearLeavingField;
  delete movedCard.lonNecrofearEquipId;
  delete movedCard.lonNecrofearOriginalControllerId;
  delete movedCard.lonNecrofearOriginalSlot;
  if(destination==='graveyard' && !isBanisherOfTheLightActive(game)
    && Number(card.id)===31829185 && getEffectDefinition(card)?.key==='dark_necrofear'
    && Number(card.ownerId??player.id)===Number(player.id)
    && (options.destroyedByBattle===true || (options.destroyedByEffectControllerId!=null
      && Number(options.destroyedByEffectControllerId)!==Number(player.id))))
    movedCard.lonNecrofearDestroyedTurn=Number(game.turn);
  for (const key of ['revivedByTrapInstanceId', 'controlOriginalControllerId', 'controlOriginalSlot', 'controlExpiresAtTurn', 'controlExpiresPlayerId', 'snatchStealOriginalControllerId', 'snatchStealOriginalSlot', 'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField', 'temporaryAtkBonus', 'temporaryDefBonus', 'temporaryStatsUntilTurn', 'guardianDamageEffectUsed', 'effectUsedTurn', 'obeliskAttackForbiddenTurn', 'raLpBonus', 'castleOfDarkIllusionsAtkBonus', 'castleOfDarkIllusionsDefBonus', 'castleOfDarkIllusionsActive', 'castleOfDarkIllusionsStandbyCount', 'castleOfDarkIllusionsLastStandbyTurn', 'pumpkingStandbyCount', 'pumpkingLastStandbyTurn', 'steelScorpionMarks', 'lonAquaLockedTurn', 'lonSpiritPositionUsedTurn', 'spearCretinWasFlipped', 'spellRulerControlShiftEffectUsed', 'karateManDestroyAtTurn', 'psvNormalOrFlipSummonedTurn', 'psvInvitationTargetInstanceId', 'psvVampireVictims', 'psvSwordHunterVictims', 'lonBazooBonus', 'lonBazooExpiryTurn', 'lonBazooExpiryPlayerId', 'lonBazooPendingPaidCount','lonRevivalJamDueTurn','lonIllusionDestroyTurn','lonIllusionControllerId']) delete movedCard[key];
  const banishedInstead = destination === 'graveyard' && isBanisherOfTheLightActive(game);
  if (destination === 'banished') owner.banished.push(movedCard);
  else if (destination === 'deck') owner.deck.push(movedCard);
  else moveCardToGraveyard(game, owner, movedCard);

  // Call of the Haunted destroys its linked monster only when the Trap leaves the field,
  // or destroys itself when the linked monster is destroyed. Tributing/using as material
  // is not destruction, so unlink the card but leave the Continuous Trap on the field.
  if (linkedTrapId) {
    for (const controllerId of game.playerOrder) {
      const traps = game.players[controllerId].field.spells;
      const trapSlot = traps.findIndex(item => item?.instanceId === linkedTrapId);
      if (trapSlot < 0) continue;
      const linkedTrap = traps[trapSlot];
      if (destination === 'graveyard' && destroyed) {
        sendFieldSpellToGraveyard(game, controllerId, trapSlot);
      } else if (linkedTrap.linkedMonsterInstanceId === card.instanceId) {
        delete linkedTrap.linkedMonsterInstanceId;
      }
      break;
    }
  }
  if (destination === 'graveyard' && !banishedInstead) {
    // Last Will also checks monsters that reached the owner's GY before its activation this turn.
    // A stolen monster sent to its owner's GY does not count for the player who only controlled it.
    if (Number(card.ownerId ?? player.id) === Number(player.id)) {
      player.lastMonsterSentToGraveyardTurn = Number(game.turn);
      player.lastMonsterSentToGraveyardCard = { id: movedCard.id, name: movedCard.name, ownerId: Number(player.id), instanceId: movedCard.instanceId };
      queueLastWillTrigger(game, player, movedCard);
    }
    // Michizure não exige destruição: Tributos e envios do campo também contam,
    // mas banimentos por Banisher of the Light não satisfazem o gatilho.
    if (owner.field.spells.some(item => item && item.faceDown && getEffectDefinition(item)?.key === 'michizure')) {
      game.psvMonsterGraveResponseQueue ||= [];
      game.psvMonsterGraveResponseQueue.push({playerId:Number(owner.id)});
    }
    queueClassicGraveyardTrigger(game, movedCard, owner);
    if (options.destroyedByBattle === true) {
      queueSpellRulerBattleRecruiterTrigger(game,movedCard,owner);
      if (Number(movedCard.id)===31709826 && getEffectDefinition(movedCard)?.key==='revival_jam')
        game.pendingTriggers.push({type:'lon_revival_jam',ownerId:Number(owner.id),sourceInstanceId:movedCard.instanceId,card:{...movedCard}});
    }
    if (shouldQueueSpearCretin) queueSpearCretinGraveyardTrigger(game, { ...movedCard, spearCretinWasFlipped: true }, owner);
  }
  return card;
}
// PSV: Gust e Driving Snow só respondem a destruição por efeito rival
// QUE REALMENTE enviou a Magia/Armadilha do campo para o Cemitério.
// Não registra cartas banidas, devolvidas, custos nem saídas de Equipamentos
// por regra do jogo após um monstro deixar o campo.
function queuePsvBackrowDestruction(game, controllerId, card, options, wasBanished) {
  if (!card || wasBanished || !options || options.destroyedByEffectControllerId == null) return;
  if (Number(controllerId) === Number(options.destroyedByEffectControllerId)) return;
  const kind = isSpellCardOnly(card) ? 'spell' : isTrapCardOnly(card) ? 'trap' : null;
  if (!kind) return;
  game.psvBackrowResponseQueue ||= [];
  const eventKey = `${Number(controllerId)}:${kind}`;
  if (!game.psvBackrowResponseQueue.some(item => item.eventKey === eventKey)) {
    game.psvBackrowResponseQueue.push({ playerId: Number(controllerId), destroyedKind: kind, eventKey });
  }
}
function sendFieldSpellToGraveyard(game, playerId, slot, options = {}) {
  const player = game.players[Number(playerId)];
  if (!player || !Number.isInteger(Number(slot)) || Number(slot) < 0 || Number(slot) > 4) return null;
  const card = player.field.spells[Number(slot)];
  if (!card) return null;
  psvProhibitionResetExemption(game,card);
  player.field.spells[Number(slot)] = null;
  const owner = game.players[Number(card.ownerId)] || player;
  const effectKey = getEffectDefinition(card)?.key;
  // PSV: ao destruir Premature Burial, destrua o monstro vinculado; enviar a
  // Magia ao Cemitério por ela mesma sair com o monstro não cria nova destruição.
  if (effectKey === 'premature_burial' && card.equippedToInstanceId) {
    const linked = findMonsterByInstanceId(game, card.equippedToInstanceId);
    if (linked && !linked.card.prematureBurialLeavingField) {
      sendFieldMonsterToDestination(game, linked.player.id, linked.slot, 'graveyard', { destroyed: true });
    }
  }
  const banishedInstead = options.banishInstead === true || isBanisherOfTheLightActive(game);
  if (effectKey === 'snatch_steal') returnSnatchStealMonster(game, card);
  if(card.lonNecrofearEquip)lonNecrofearReturnControl(game,card);
  if (!banishedInstead && ['sword_of_deep_seated', 'horn_of_the_unicorn'].includes(effectKey)) {
    const returned = { ...card, faceDown: false, activated: false };
    for (const key of ['equippedToInstanceId', 'equippedByInstanceId', 'continuous', 'setTurn']) delete returned[key];
    owner.deck.push(returned); // deck.pop() draws from the end of this engine's Deck.
    game.log.push({ message: `${card.name}: saiu do campo e voltou ao topo do Deck do dono.` });
    return card;
  }
  // Sword Hunter transforma o monstro em Equipamento apenas ENQUANTO ele está no campo.
  // No Cemitério/banimento, ele recupera seu tipo original e não permanece uma Magia.
  const graveyardCard = (effectKey === 'snatch_steal' || card.relinquishedEquip || card.psvSwordHunterEquip || card.psvKiseitaiEquip || card.lonNecrofearEquip) ? { ...card } : card;
  if(card.lonNecrofearEquip){
    graveyardCard.type='Effect Monster';graveyardCard.card_type='Effect Monster';graveyardCard.race='Fiend';
    for(const key of ['lonNecrofearEquip','isEquipSpell','equippedToInstanceId','activated','continuous','lonNecrofearOriginalType','lonNecrofearOriginalRace'])delete graveyardCard[key];
  }
  if (card.psvKiseitaiEquip) {
    graveyardCard.type = card.psvOriginalMonsterType || 'Effect Monster';
    graveyardCard.race = card.psvOriginalMonsterRace || 'Fiend';
    for (const key of ['psvKiseitaiEquip','psvOriginalMonsterType','psvOriginalMonsterRace','isEquipSpell',
      'equippedToInstanceId','activated','continuous']) delete graveyardCard[key];
  }
  if (card.psvSwordHunterEquip) {
    graveyardCard.type = card.psvOriginalMonsterType || 'Effect Monster';
    graveyardCard.race = card.psvOriginalMonsterRace || 'Warrior';
    delete graveyardCard.psvOriginalMonsterRace;
    delete graveyardCard.psvSwordHunterEquip;
    delete graveyardCard.psvOriginalMonsterType;
    delete graveyardCard.isEquipSpell;
    delete graveyardCard.equippedToInstanceId;
    delete graveyardCard.activated;
    delete graveyardCard.continuous;
  }
  if (graveyardCard !== card) {
    for (const key of ['isEquipSpell', 'relinquishedEquip', 'equippedToInstanceId', 'relinquishedCopiedAtk', 'relinquishedCopiedDef',
      'snatchStealOriginalControllerId', 'snatchStealOriginalSlot', 'snatchStealControllerId', 'snatchStealEquipInstanceId',
      'snatchStealLeavingField', 'lastSnatchStealGainTurn', 'activated', 'continuous']) delete graveyardCard[key];
  }
  if (options.banishInstead === true) owner.banished.push({ ...graveyardCard, faceDown: false });
  else moveCardToGraveyard(game, owner, graveyardCard, options.destroyedByEffectControllerId == null ? {} : {
    byCardEffect:true,effectControllerId:Number(options.destroyedByEffectControllerId),fromZone:'spell'
  });
  queuePsvBackrowDestruction(game, player.id, card, options, banishedInstead);
  if (!banishedInstead) queueSpellRulerEquipRecycleTrigger(game, graveyardCard, owner);
  if (!banishedInstead && effectKey === 'toon_world' && card.toonWorldResolved === true) {
    let destroyedToons = 0;
    for (const controllerId of game.playerOrder) {
      const controller = game.players[controllerId];
      for (let monsterSlot = controller.field.monsters.length - 1; monsterSlot >= 0; monsterSlot--) {
        const monster = controller.field.monsters[monsterSlot];
        if (!monster || !isToonMonster(monster)) continue;
        sendFieldMonsterToDestination(game, controller.id, monsterSlot, 'graveyard');
        destroyedToons++;
      }
    }
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: foi destruída; ${destroyedToons} monstro(s) Toon em ambos os campos também foram destruídos.` });
  }
  if (!banishedInstead && effectKey === 'black_pendant') {
    const opponent = game.players[opponentIdFor(game, owner.id)];
    if (opponent) {
      opponent.lifePoints = Math.max(0, Number(opponent.lifePoints || 0) - 500);
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(owner.id), cardId: Number(card.id), cardName: card.name,
        message: `${card.name}: ao ser enviada do campo ao Cemitério, causou 500 de dano a ${opponent.username}.` });
    }
  }

  // Removing Call of the Haunted destroys the monster linked to it.
  if (getEffectDefinition(card)?.key === 'call_of_the_haunted' && card.linkedMonsterInstanceId) {
    for (const controllerId of game.playerOrder) {
      const monsterSlot = game.players[controllerId].field.monsters.findIndex(item => item?.instanceId === card.linkedMonsterInstanceId);
      if (monsterSlot >= 0) { sendFieldMonsterToDestination(game, controllerId, monsterSlot, 'graveyard'); break; }
    }
  }
  return card;
}
function returnFieldSpellToHand(game, controller, slot) {
  const card = controller?.field?.spells?.[slot];
  if (!controller || !card) return null;
  psvProhibitionResetExemption(game,card);
  controller.field.spells[slot] = null;
  if (getEffectDefinition(card)?.key === 'snatch_steal') returnSnatchStealMonster(game, card);
  // Equipment bonuses disappear when the Equipment leaves the field.
  for (const id of game.playerOrder) {
    for (const monster of game.players[id].field.monsters) {
      if (monster?.equippedByInstanceId === card.instanceId) delete monster.equippedByInstanceId;
    }
  }
  const owner = game.players[Number(card.ownerId)] || controller;
  const returned = { ...card, faceDown: false, activated: false };
  for (const key of ['setTurn', 'equippedToInstanceId', 'equippedByInstanceId', 'linkedMonsterInstanceId', 'revivedByTrapInstanceId', 'temporaryAtkBonus', 'temporaryDefBonus', 'temporaryStatsUntilTurn', 'continuous', 'toonWorldResolved', 'isEquipSpell', 'relinquishedEquip', 'relinquishedCopiedAtk', 'relinquishedCopiedDef']) delete returned[key];
  owner.hand.push(returned);
  // Call of the Haunted destroys the monster it revived when it leaves the field,
  // even when Giant Trunade returns the Trap to the hand instead of sending it to the GY.
  if (getEffectDefinition(card)?.key === 'call_of_the_haunted' && card.linkedMonsterInstanceId) {
    for (const controllerId of game.playerOrder) {
      const monsterSlot = game.players[controllerId].field.monsters.findIndex(item => item?.instanceId === card.linkedMonsterInstanceId);
      if (monsterSlot >= 0) { sendFieldMonsterToDestination(game, controllerId, monsterSlot, 'graveyard'); break; }
    }
  }
  return card;
}

function sendFieldZoneSpellToGraveyard(game, playerId, options = {}) {
  const player = game.players[Number(playerId)];
  const card = player?.field?.fieldSpell;
  if (!player || !card) return null;
  player.field.fieldSpell = null;
  const owner = game.players[Number(card.ownerId)] || player;
  const banishedInstead = isBanisherOfTheLightActive(game);
  moveCardToGraveyard(game, owner, card, options.destroyedByEffectControllerId == null ? {} : {
    byCardEffect:true,effectControllerId:Number(options.destroyedByEffectControllerId),fromZone:'fieldSpell'
  });
  queuePsvBackrowDestruction(game, player.id, card, options, banishedInstead);
  game.log.push({ message: `${card.name} foi ${banishedInstead ? 'banido(a)' : 'enviado(a) ao Cemitério'} da Zona de Campo.` });
  return card;
}

function canReviveFromGraveyard(card) {
  if (!isMonster(card)) return false;
  if (getEffectDefinition(card)?.key === 'the_winged_dragon_of_ra') return false;
  if (getEffectDefinition(card)?.flipSummonOnly) return false;
  if (isToonMonster(card) && card.properlySummoned !== true) return false;
  // Dark Necrofear precisa primeiro cumprir o proprio procedimento de Invocacao.
  if (Number(card.id)===31829185 && card.properlySummoned !== true) return false;
  const type = String(card.type || '').toLowerCase();
  // Extra Deck/Ritual monsters must have been properly summoned before they can be revived.
  if (/fusion/.test(type)) return card.properlySummoned === true || card.summonMethod === 'fusion';
  if (/ritual/.test(type)) return card.properlySummoned === true || card.summonMethod === 'ritual';
  if (/synchro|xyz|link/.test(type)) return false; // These summon mechanics are not implemented yet.
  return true;
}
function reviveFromGraveyard(game, link, target, ownGraveyardOnly = false, position = 'attack') {
  if (lonSummonBlockReason(game) || lonJamBreedingActive(game,link.playerId)) return false;
  if (!target || target.zone !== 'graveyard') return false;
  const found = resolveCardRef(game, target);
  if (!found || !canReviveFromGraveyard(found.card)) return false;
  if (ownGraveyardOnly && Number(found.player.id) !== Number(link.playerId)) return false;
  const controller = game.players[Number(link.playerId)];
  const zone = firstPsvFreeZone(game, controller);
  if (zone < 0) return false;
  const [card] = found.list.splice(found.index, 1);
  const summoned = { ...card, sliferAttackLoss:0, sliferSummonProcessed:false, position, hasAttacked: false, summonedThisTurn: true,
    specialSummonedThisTurn: true, positionChangedThisTurn: false, faceDown: false,
    ownerId: Number(card.ownerId || found.player.id), summonMethod: 'effect', properlySummoned: true };
  if (ownGraveyardOnly && link.sourceCard?.instanceId) {
    summoned.revivedByTrapInstanceId = link.sourceCard.instanceId;
    const trapSlot = controller.field.spells.findIndex(item => item?.instanceId === link.sourceCard.instanceId);
    if (trapSlot >= 0) controller.field.spells[trapSlot].linkedMonsterInstanceId = card.instanceId;
  }
  controller.field.monsters[zone] = summoned;
  summoned.lonLastWarriorTriggerQueued=false;
  queueLonLastWarriorTrigger(game,summoned);
  game.log.push({ message: `${controller.username} Invocou ${card.name} por efeito de carta.` });
  return true;
}
function finishIfLifePointsReachedZero(game) {
  if (game.status !== 'active') return;
  for (const id of game.playerOrder) {
    const player = game.players[id];
    if (player.lifePoints <= 0) {
      const winner = game.playerOrder.find(other => other !== id);
      finishGame(game, winner, `${game.players[winner].username} venceu: os pontos de vida do oponente chegaram a zero.`);
      return;
    }
  }
}
// LON 0.16.90 — Boneca-Isca: o efeito da armadilha revelada deve ser resolvido pelo motor,
// não por ações forjadas do cliente. A seleção de alvo pertence ao controlador da armadilha.
function lonBaitDollEligible(game,owner,card,def,chain) {
  if(!def || def.kind!=='trap' || !/trap/i.test(String(card.type||''))
    || def.triggerOnly || def.speed===3 || def.timing!=='any'
    || isPsvJinzoActive(game) || isPsvColdWaveLock(game) || psvCardProhibited(game,card))return false;
  // Algumas Armadilhas exigem um evento/custo específico; na resolução da Magia não há esse evento.
  if(['solemn_judgment','seven_tools_of_the_bandit','magic_jammer','magic_drain',
    'horn_of_heaven','fake_trap','gryphon_wing','anti_raigeki','white_hole','call_of_the_grave',
    'michizure','appropriate','forced_requisition','major_riot','world_suppression',
    'magical_hats'].includes(def.key))return false;
  if(def.key==='ring_of_destruction' && (Number(game.activePlayerId)===Number(owner.id)
    || !game.players[Number(opponentIdFor(game,owner.id))]?.field.monsters.some(item=>item && !item.faceDown
      && Number(item.atk||0)<=Number(game.players[Number(opponentIdFor(game,owner.id))].lifePoints||0))))return false;
  if(def.key==='minor_goblin_official' && Number(game.players[Number(opponentIdFor(game,owner.id))]?.lifePoints)>3000)return false;
  if(def.target==='context' || (def.target!=='none' && !effectTargetCandidates(game,owner,def).length))return false;
  return true;
}
function lonBaitDollResolveForcedTrap(game,pending,selectedTarget=null) {
  const holder=game.players[Number(pending.controllerId)];
  const slot=holder?.field.spells.findIndex(card=>card?.instanceId===pending.trapInstanceId);
  if(slot==null || slot<0)return false;
  const card=holder.field.spells[slot],def=getEffectDefinition(card);
  if(!card || !card.faceDown || !lonBaitDollEligible(game,holder,card,def,pending.chain))return false;
  card.faceDown=false;card.activated=true;
  const link=makeChainLink(game,holder,card,def,'spell',slot,selectedTarget);
  game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(holder.id),cardId:Number(card.id),
    message:`Bait Doll forçou a ativação legal de ${card.name}.`});
  resolveEffectLink(game,pending.chain,link);
  return true;
}
function resolveEffectLink(game, chain, link) {
  const def = effectByKey(link.effectKey);
  const player = game.players[Number(link.playerId)];
  if (!def || !player) { discardSpellSource(game, link); return; }
  if (def.kind === 'trap' && isPsvJinzoActive(game)) {
    game.log.push({ message: `Jinzo negou o efeito de ${link.card.name}.` });
    discardSpellSource(game, link); return;
  }
  const target = link.target;
  const context = chain.context;
  if (link.negated) {
    game.log.push({ message: `${link.card.name}: efeito negado; a ativação não resolveu.` });
    discardSpellSource(game, link);
    finishIfLifePointsReachedZero(game);
    return;
  }
  // Mesmo que Jowgen tenha sido virado ou Invocado no meio da corrente,
  // nenhum efeito ainda pendente pode produzir uma Invocacao-Especial.
  if (lonSummonBlockReason(game) && [
    'monster_reborn', 'call_of_the_haunted', 'premature_burial', 'scapegoat',
    'last_will', 'elegant_egotist', 'insect_imitation', 'magical_hats',
    'the_shallow_grave', 'the_graveyard_in_the_fourth_dimension', 'revival_jam'
  ].includes(def.key)) {
    game.log.push({message:`${lonLastWarriorStopsSummon(game) ? 'The Last Warrior' : 'Jowgen'} impediu a Invocacao-Especial de ${link.card.name} na resolucao da corrente.`});
    discardSpellSource(game, link);
    return;
  }
  if (lonJamBreedingActive(game,player.id) && [
    'monster_reborn','call_of_the_haunted','premature_burial','scapegoat',
    'last_will','elegant_egotist','insect_imitation','magical_hats','the_shallow_grave',
    'the_graveyard_in_the_fourth_dimension'
  ].includes(def.key)) {
    game.log.push({message:`Jam Breeding Machine impediu ${link.card.name} de Invocar monstros.`});
    discardSpellSource(game,link);return;
  }
  // Skill Drain só nega o efeito de monstro se ele ainda estiver com a face para cima no campo ao resolver.
  if (link.sourceZone === 'monster' && !link.sourceAlreadyMoved && game.playerOrder.some(id => game.players[id].field.spells.some(card => {
    const activeDef = getEffectDefinition(card);
    return card && !card.faceDown && card.activated && !isPsvContinuousEffectSuppressed(game, card) && activeDef?.key === 'skill_drain';
  }))) {
    const sourceStillOnField = player.field.monsters.some(card => card && card.instanceId === link.sourceCard.instanceId && !card.faceDown);
    if (sourceStillOnField) {
      game.log.push({ message: `Skill Drain negou o efeito de ${link.card.name}.` });
      discardSpellSource(game, link);
      return;
    }
  }
  // A ativação de uma carta Contínua ainda ocorre normalmente, mas seu efeito
  // não resolve enquanto Mystic Probe/Metal Detector estiverem ativos.
  // A carta permanece no campo e recupera seu efeito no próximo turno.
  if (def.continuous && isPsvContinuousEffectSuppressed(game, link.card)) {
    const sourceOnField = player.field.spells.find(card => card &&
      card.instanceId === link.sourceCard?.instanceId);
    if (sourceOnField) {
      sourceOnField.faceDown = false;
      sourceOnField.activated = true;
      sourceOnField.continuous = true;
      game.log.push({ message: `${link.card.name} foi ativada, mas seu efeito Contínuo está temporariamente negado.` });
      return;
    }
  }
  const psvResolvedTarget = target && !Array.isArray(target) ? resolveCardRef(game, target) : null;
  if (psvResolvedTarget?.zone === 'monster' && isPsvUmiImmuneToEffect(game, psvResolvedTarget.card, def)) {
    game.log.push({ message: `${psvResolvedTarget.card.name} está imune ao efeito de ${link.card.name} enquanto Umi permanece face-up.` });
    discardSpellSource(game, link);
    return;
  }
  switch (def.key) {
    case 'de_fusion': {
      const hit=resolveCardRef(game,target);
      if (!hit || hit.zone!=='monster' || hit.card.faceDown || !isFusionMonster(hit.card)) {
        game.log.push({message:'De-Fusion: o alvo saiu do campo ou deixou de ser um Monstro de Fusao valido.'});
        break;
      }
      const fusion={...hit.card};
      sendMonsterToOwnerHand(game,hit.player,hit.index,player.id);
      const materials=Array.isArray(fusion.fusionMaterialInstances)?fusion.fusionMaterialInstances:[];
      const refs=materials.map(m=>player.graveyard.findIndex(card=>card.instanceId && card.instanceId===m.instanceId
        && Number(card.id)===Number(m.id)));
      const free=player.field.monsters.filter((card,slot)=>!card&&!isPsvMonsterZoneBlocked(game,player.id,slot)).length;
      if (materials.length && refs.every(index=>index>=0) && new Set(refs).size===refs.length && free>=materials.length
        && !lonSummonBlockReason(game) && !lonJamBreedingActive(game,player.id)) {
        game.pendingChoice={id:makeChoiceId(game,'lon-defusion-materials',materials.length),
          type:'lon_de_fusion_materials',playerId:Number(player.id),sourceCard:{...link.card},
          prompt:`De-Fusion devolveu ${fusion.name} ao Extra Deck. Deseja Invocar seus ${materials.length} materiais do Cemiterio?`,
          materials:materials.map(m=>({...m})),
          candidates:[{choiceId:makeChoiceId(game,'defusion-yes',0),option:'summon',
            card:{id:0,name:'Invocar todos os materiais',type:'Opcao'}},
            {choiceId:makeChoiceId(game,'defusion-no',1),option:'decline',
            card:{id:0,name:'Nao Invocar',type:'Opcao'}}]};
      } else game.log.push({message:'De-Fusion: monstro retornou ao Extra Deck; os materiais nao estao todos no Cemiterio do ativador ou nao existe espaco.'});
      break;
    }
    case 'the_last_warrior_from_another_planet': {
      // Seguranca: a invocacao normalmente passa pelo gatilho em resolvePendingTriggers.
      const source=player.field.monsters.find(item=>item?.instanceId===link.sourceCard?.instanceId);
      if (source) resolveLonLastWarriorTrigger(game,{playerId:player.id,instanceId:source.instanceId});
      break;
    }
    case 'jowgen_the_spiritualist': {
      let destroyed=0;
      for (const ownerId of game.playerOrder) {
        const controller=game.players[ownerId];
        for (let slot=0;slot<controller.field.monsters.length;slot++) {
          const targetMonster=controller.field.monsters[slot];
          if (!targetMonster || !isMonster(targetMonster) || !['special','effect','fusion','ritual'].includes(targetMonster.summonMethod)
            && targetMonster.specialSummonedThisTurn !== true) continue;
          sendFieldMonsterToDestination(game,ownerId,slot,'graveyard',{destroyed:true});
          destroyed++;
        }
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:41855169,cardName:link.card.name,
        message:`Jowgen the Spiritualist: ${destroyed} monstro(s) Invocado(s) por Invocacao-Especial destruido(s).`});
      break;
    }
    case 'bazoo_the_soul_eater': {
      const live=player.field.monsters.find(monster=>monster && !monster.faceDown
        && monster.instanceId===link.sourceCard?.instanceId && Number(monster.id)===40133511);
      if(live && !isSkillDrainActive(game) && Number(link.lonBazooPaidCount)>0) {
        live.lonBazooBonus=Number(link.lonBazooPaidCount)*300;
        live.lonBazooExpiryTurn=Number(game.turn)+1;
        live.lonBazooExpiryPlayerId=Number(opponentIdFor(game,player.id));
        game.log.push({eventType:'EFFECT_RESOLVED',cardId:40133511,playerId:Number(player.id),cardName:live.name,
          message:`Bazoo the Soul-Eater: +${live.lonBazooBonus} ATK ate o fim do turno do adversario.`});
      }
      break;
    }
    case 'major_riot': {
      const counts={};
      for(const id of game.playerOrder)counts[id]=0;
      // Captura a disposição antes de qualquer mudança de zona.
      const all=game.playerOrder.flatMap(id=>game.players[id].field.monsters.map((card,slot)=>card?{id,slot}:null).filter(Boolean));
      for(const entry of all){
        const controller=game.players[entry.id],card=controller.field.monsters[entry.slot];
        if(!card)continue;
        const owner=game.players[Number(card.ownerId)] || controller;
        if(!isExtraDeckMonster(card) && !card.psvMagicalHat && !/token/i.test(String(card.type||'')))counts[owner.id]++;
        sendMonsterToOwnerHand(game,controller,entry.slot);
      }
      game.psvMajorRiotPending={remaining:counts,order:[...game.playerOrder],index:0};
      psvRiotNextChoice(game);
      game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Major Riot',message:'Major Riot devolveu monstros às mãos dos donos; cada duelista escolhe suas Invocações em Defesa.'});
      break;
    }
    case 'magical_hats': {
      const chosen=resolveCardRef(game,target);
      const free=player.field.monsters.filter((card,slot)=>!card&&!isPsvMonsterZoneBlocked(game,player.id,slot)).length;
      if (!chosen || chosen.zone!=='monster' || Number(chosen.player.id)!==Number(player.id)
        || /token/i.test(String(chosen.card.type||'')) || free<2 || player.deck.filter(isSpellOrTrap).length<2 || game.phase!=='BATTLE'
        || Number(game.activePlayerId)===Number(player.id) || isPsvLightInterventionActive(game)) break;
      const candidates=player.deck.map((card,index)=>({card,index})).filter(({card})=>isSpellOrTrap(card)).map(({card,index})=>({card,
        ref:{ownerId:Number(player.id),zone:'deck',index,...(card.instanceId?{instanceId:card.instanceId}:{})}}));
      if(openEffectMultiChoice(game,player,link.card,'magical_hats',candidates,
        'Magical Hats: escolha exatamente 2 Magias/Armadilhas do seu Deck para camuflar com seu monstro.',2,2,'psv_magical_hats_pick'))
        game.pendingChoice.psvHatsOriginalRef={...target};
      break;
    }
    case 'prohibition': {
      const live = player.field.spells.find(card=>card && card.instanceId===link.sourceCard.instanceId);
      if (!live || !PSV_PUBLIC_CARD_NAMES.some(name=>normalizeEffectText(name)===normalizeEffectText(link.psvDeclaredName))) {
        link.continuousFailed=true;break;
      }
      live.psvDeclaredName=link.psvDeclaredName;
      // A exceção oficial inclui monstros e Magias/Armadilhas já no campo,
      // mesmo com a face para baixo, inclusive do adversário.
      live.psvProtectedInstanceIds=game.playerOrder.flatMap(id=>[
        ...game.players[id].field.monsters,...game.players[id].field.spells,game.players[id].field.fieldSpell]
        .filter(Boolean).map(card=>card.instanceId).filter(Boolean));
      live.continuous=true;live.activated=true;
      game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Prohibition',
        message:`Prohibition: ${link.psvDeclaredName} não pode ser utilizada enquanto esta Magia estiver ativa, exceto cartas já no campo.`});
      break;
    }
    case 'shift': {
      const newTarget = resolveCardRef(game,target);
      if (!newTarget || newTarget.zone !== 'monster' || Number(newTarget.player.id) !== Number(player.id)) break;
      if (link.psvShiftAttack) {
        const oldTarget = resolveCardRef(game,{ownerId:opponentIdFor(game,chain.context.playerId),zone:'monster',slot:chain.context.targetSlot,instanceId:chain.context.targetInstanceId});
        const attacker = resolveCardRef(game,{ownerId:chain.context.playerId,zone:'monster',slot:chain.context.attackerSlot,instanceId:chain.context.attackerInstanceId});
        if (!oldTarget || !attacker || oldTarget.card.instanceId === newTarget.card.instanceId
          || isPsvFishermanUntargetableForBattle(game,newTarget.card)) break;
        chain.context.targetSlot = newTarget.index;
        chain.context.targetInstanceId = newTarget.card.instanceId;
        game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Shift',message:`Shift redirecionou o ataque para ${newTarget.card.name}.`});
      } else {
        const original = chain.links.find(item=>item.id===link.psvShiftTargetLinkId);
        const def0 = effectByKey(original?.effectKey);
        const caster = game.players[Number(original?.playerId)];
        const oldTarget = resolveCardRef(game,original?.target);
        const candidates = caster && def0 ? effectTargetCandidates(game,caster,{...def0,sourceInstanceId:original.sourceCard?.instanceId || null}):[];
        if (!original || !['spell','trap'].includes(def0?.kind) || !oldTarget || Number(oldTarget.player.id)!==Number(player.id)
          || !candidates.some(candidate=>candidate.ref?.instanceId===newTarget.card.instanceId) || oldTarget.card.instanceId===newTarget.card.instanceId) break;
        original.target = {...target};
        game.log.push({eventType:'EFFECT_RESOLVED',cardName:'Shift',message:`Shift redirecionou ${original.card.name} para ${newTarget.card.name}.`});
      }
      break;
    }
    case 'graverobber': {
      const found = resolveCardRef(game, target);
      if (!found || found.zone !== 'graveyard' || Number(found.player.id) === Number(player.id) || !isSpellCardOnly(found.card)) {
        game.log.push({message:'Graverobber: o alvo deixou o Cemitério adversário antes da resolução.'});
        break;
      }
      const [borrowed] = found.list.splice(found.index, 1);
      const owned = Number(borrowed.ownerId ?? found.player.id);
      player.hand.push({ ...borrowed, ownerId:owned, faceDown:false, activated:false,
        psvBorrowedByGraverobber:true, psvGraverobberTurn:Number(game.turn) });
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:'Graverobber',
        message:`Graverobber: ${player.username} pode utilizar ${borrowed.name} como se estivesse em sua mão até o fim do turno (2000 de dano ao ativar).`});
      break;
    }
    case 'mystic_probe': {
      game.psvMysticProbeTurn = Number(game.turn);
      game.log.push({ message: 'Mystic Probe: os efeitos de todas as Magias Contínuas estão negados até o final deste turno.' });
      break;
    }
    case 'metal_detector': {
      game.psvMetalDetectorTurn = Number(game.turn);
      game.log.push({ message: 'Metal Detector: os efeitos de todas as Armadilhas Contínuas estão negados até o final deste turno.' });
      break;
    }
    case 'armored_glass': {
      game.psvArmoredGlassTurn = Number(game.turn);
      game.log.push({ message: 'Armored Glass: todos os efeitos de Equipamentos no campo ficam negados até o final deste turno.' });
      break;
    }
    case 'world_suppression': {
      const top = chain.links[chain.links.indexOf(link) - 1];
      const activation = top?.card && isFieldSpellCard(top.card) ? top : null;
      const targetController = activation ? game.players[Number(activation.playerId)] : game.players[Number(context.playerId)];
      const field = targetController?.field?.fieldSpell;
      const ref = activation?.sourceCard?.instanceId || context.instanceId;
      if (field && !field.faceDown && isFieldSpellCard(field) && (!ref || field.instanceId === ref)) {
        game.psvWorldSuppression = { turn:Number(game.turn), instanceId:field.instanceId || null,
          cardId:Number(field.id), ownerId:Number(targetController.id) };
        game.log.push({ message:`World Suppression: ${field.name} tem seus efeitos negados até o fim deste turno.` });
      } else game.log.push({ message:'World Suppression: a Magia de Campo ativada já não está no campo.' });
      break;
    }
    case 'type_zero_magic_crusher': {
      const slot = player.field.spells.findIndex(card => card && card.instanceId === link.sourceCard.instanceId);
      if (slot < 0) { link.continuousFailed = true; break; }
      player.field.spells[slot].activated = true;
      player.field.spells[slot].faceDown = false;
      player.field.spells[slot].continuous = true;
      if (link.psvCrusherEffect) {
        const rival = game.players[opponentIdFor(game, player.id)];
        if (rival) {
          rival.lifePoints -= 500;
          game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardName: link.card.name,
            message: `Type Zero Magic Crusher: ${rival.username} sofreu 500 de dano após o descarte de 1 Magia.` });
        }
      } else game.log.push({ message:'Type Zero Magic Crusher: Armadilha Contínua ativada; descarte Magias em ativações posteriores para causar dano.' });
      break;
    }
    case 'magic_drain': {
      const previous = chain.links.find(item => item.id === link.psvNegateLinkId);
      if (!previous || previous.negated || previous.effectKey === 'spiritualism' || Number(previous.playerId) === Number(player.id) || !isSpellCardOnly(previous.card)) break;
      const caster = game.players[Number(previous.playerId)];
      const available = caster.hand.map((spell, index) => ({spell, index})).filter(item => isSpellCardOnly(item.spell));
      if (!available.length) {
        previous.negated = true;
        game.log.push({ message:`Magic Drain: ${previous.card.name} foi negada porque o controlador não tinha Magia para descartar.` });
        break;
      }
      game.pendingChoice = { id:makeChoiceId(game, 'psv-magic-drain', available.length + 1), type:'psv_magic_drain',
        playerId:Number(caster.id), sourceCard:{ ...link.card }, targetLinkId:previous.id,
        prompt:'Magic Drain: descarte 1 Magia para manter sua ativação ou escolha aceitar a negação.',
        candidates:[{choiceId:makeChoiceId(game,'drain-decline',0),option:'accept',ownerId:Number(caster.id),card:{id:0,name:'Aceitar negação',type:'Escolha'}},
          ...available.map(({spell,index},i)=>({choiceId:makeChoiceId(game,'drain-discard',i),option:'discard',ownerId:Number(caster.id),
            ref:{ownerId:Number(caster.id),zone:'hand',index,...(spell.instanceId?{instanceId:spell.instanceId}:{})},card:{...spell}}))] };
      break;
    }
    case 'gamble': {
      // Resolvido de forma privada pelo controlador; lançar moeda somente
      // depois de ele escolher, sem confiar num resultado vindo do cliente.
      game.pendingChoice = { id: makeChoiceId(game, 'psv-gamble', 2), type: 'psv_gamble_coin_call',
        playerId: Number(player.id), sourceCard: { ...link.card },
        prompt: 'Gamble: escolha cara ou coroa antes do lançamento.',
        candidates: ['heads', 'tails'].map((coinCall, i) => ({
          choiceId: makeChoiceId(game, 'gamble-call', i), coinCall, ownerId: Number(player.id),
          card: { id: 0, name: coinCall === 'heads' ? 'Cara' : 'Coroa', type: 'Escolha de moeda' }
        })) };
      break;
    }
    case 'numinous_healer': {
      const copies = player.graveyard.filter(card => getEffectDefinition(card)?.key === 'numinous_healer').length;
      const gain = 1000 + copies * 500;
      gainLifePoints(game, player, gain);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: ${player.username} recuperou ${gain} LP (${copies} cópia(s) no Cemitério).` });
      break;
    }
    case 'attack_and_receive': {
      const copies = player.graveyard.filter(card => getEffectDefinition(card)?.key === 'attack_and_receive').length;
      const damage = 700 + copies * 300;
      const rival = game.players[opponentIdFor(game, player.id)];
      rival.lifePoints -= damage;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: ${rival.username} sofreu ${damage} de dano (${copies} cópia(s) no Cemitério).` });
      finishIfLifePointsReachedZero(game);
      break;
    }
    case 'lightforce_sword': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      if (!opponent?.hand?.length) break;
      const index = Math.floor(Math.random() * opponent.hand.length);
      const [card] = opponent.hand.splice(index, 1);
      if (!card) break;
      card.psvLightforceHidden = true;
      card.faceDown = true;
      opponent.banished.push(card);
      game.psvLightforceCards ||= [];
      game.psvLightforceCards.push({ownerId:Number(opponent.id), instanceId:card.instanceId, standbysRemaining:4});
      game.log.push({message:'Lightforce Sword: 1 carta aleatória da mão do adversário foi banida com a face para baixo.'});
      break;
    }
    case 'chain_destruction': {
      const summon = context;
      const found = summon?.kind === 'summon' && summon.faceDown !== true
        ? resolveCardRef(game, {ownerId:summon.playerId,zone:'monster',slot:summon.slot,instanceId:summon.instanceId}) : null;
      if (!found?.card || !isMonster(found.card)) break;
      const owner = found.player;
      const sameName = normalizeEffectText(found.card.name);
      let count = 0;
      for (const zone of ['hand','deck']) {
        for (let i=owner[zone].length-1; i>=0; i--) {
          const item = owner[zone][i];
          if (normalizeEffectText(item.name) !== sameName) continue;
          const [destroyed] = owner[zone].splice(i,1);
          moveCardToGraveyard(game, game.players[Number(destroyed.ownerId)] || owner, destroyed,
            {ownerId:Number(destroyed.ownerId ?? owner.id), fromZone:zone, destroyed:true});
          count++;
        }
      }
      game.log.push({message:`Chain Destruction: destruiu ${count} cópia(s) de ${found.card.name} na mão e no Deck de ${owner.username}; o monstro Invocado permanece no campo.`});
      break;
    }
    case 'cold_wave': {
      game.psvColdWave = { turn:Number(game.turn), playerId:Number(player.id) };
      game.log.push({message:'Cold Wave: ambos os jogadores estão impedidos de ativar ou baixar Magias/Armadilhas até o início do próximo turno do controlador.'});
      break;
    }
    case 'insect_imitation': {
      const level = Number(link.psvInsectLevel);
      const candidates = player.deck.map((card,index)=>({card,index}))
        .filter(({card}) => isMonster(card) && !isExtraDeckMonster(card) && normalizeRace(card.race) === 'insect'
          && Number(card.level ?? card.level_value) === level + 1)
        .map(({card,index}) => ({card,ownerId:Number(player.id),ref:{ownerId:Number(player.id),zone:'deck',index,
          ...(card.instanceId ? {instanceId:card.instanceId}: {})}}));
      if (!candidates.length || (firstPsvFreeZone(game, player) < 0)) {
        game.log.push({message:'Insect Imitation: nenhum Inseto de Nível válido no Deck ou zona livre; o Tributo já foi pago.'});
        break;
      }
      game.pendingChoice = {id:makeChoiceId(game,'psv-insect-imitation',candidates.length),
        type:'psv_insect_imitation',playerId:Number(player.id),sourceCard:{...link.card},level,
        prompt:`Insect Imitation: escolha 1 Inseto de Nível ${level + 1} do seu Deck.`,
        candidates:candidates.map((item,i)=>({choiceId:makeChoiceId(game,'psv-insect-option',i),...item,hidden:false}))};
      break;
    }
    case 'the_shallow_grave': {
      const other = game.players[Number(opponentIdFor(game,player.id))];
      if (!other || (firstPsvFreeZone(game, player) < 0) || (firstPsvFreeZone(game, other) < 0)
        || !player.graveyard.some(canReviveFromGraveyard) || !other.graveyard.some(canReviveFromGraveyard)) {
        game.log.push({message:'The Shallow Grave: um dos jogadores não possui monstro válido ou Zona de Monstros livre.'});
        break;
      }
      openPsvShallowGraveChoice(game, link.card, player.id);
      break;
    }
    case 'shadow_of_eyes': {
      const summon = context;
      const setMonster = summon?.kind === 'summon' && summon.faceDown === true
        && summon.summonMethod === 'normal' && Number(summon.playerId) !== Number(player.id)
        ? resolveCardRef(game, { ownerId:summon.playerId, zone:'monster', slot:summon.slot, instanceId:summon.instanceId }) : null;
      if (setMonster?.card?.faceDown && setMonster.card.position === 'defense') {
        setMonster.card.faceDown = false;
        setMonster.card.position = 'attack';
        setMonster.card.positionChangedThisTurn = true;
        // A revelação por esta Armadilha nunca é Invocação por Virar.
        game.log.push({ eventType:'EFFECT_RESOLVED', playerId:Number(player.id), cardId:Number(link.card.id), cardName:link.card.name,
          message:`Shadow of Eyes revelou ${setMonster.card.name} em posição de Ataque sem ativar seu Efeito de Virar.` });
      }
      break;
    }
    case 'earthshaker': {
      const attrs = link.psvAttributes;
      if (!Array.isArray(attrs) || attrs.length !== 2 || attrs[0] === attrs[1]) break;
      const chooserId = Number(opponentIdFor(game, player.id));
      game.pendingChoice = { id: makeChoiceId(game, 'psv-earthshaker-destroy', 2), type:'psv_earthshaker_destroy',
        playerId:chooserId, sourceCard:{ ...link.card }, attributes:[...attrs],
        prompt:'Earthshaker: selecione o Atributo dos monstros com a face para cima que serão destruídos.',
        candidates:attrs.map((attribute, i) => ({ choiceId:makeChoiceId(game,'psv-earthshaker-target',i), attribute, ownerId:chooserId,
          card:{ id:0, name:attribute.toUpperCase(), type:'Atributo' } })) };
      break;
    }
    // Sword Hunter é disparado no fim da Fase de Batalha (resolvePsvSwordHunterBattleEnd).
    case 'sword_hunter': { break; }
    case 'the_regulation_of_tribe': {
      const live=player.field.spells.find(card => card && card.instanceId===link.sourceCard.instanceId && !card.faceDown);
      if(!live || !PSV_MONSTER_TYPES.includes(link.psvDeclaredType)){link.continuousFailed=true;break;}
      live.psvDeclaredType=link.psvDeclaredType;
      live.activated=true;live.continuous=true;
      game.log.push({message:`The Regulation of Tribe: monstros do Tipo ${link.psvDeclaredType.toUpperCase()} não podem atacar enquanto a Armadilha funcionar.`});
      break;
    }
    case 'dna_surgery': {
      const live = player.field.spells.find(card=>card && card.instanceId===link.sourceCard.instanceId && !card.faceDown);
      if (!live || !PSV_MONSTER_TYPES.includes(link.psvDeclaredType)) { link.continuousFailed=true; break; }
      live.psvDeclaredType=link.psvDeclaredType;
      live.psvDeclaredSequence=(game.psvDNASequence=Number(game.psvDNASequence||0)+1);
      live.activated=true;
      game.log.push({message:`DNA Surgery: todos os monstros com a face para cima agora são do Tipo ${link.psvDeclaredType.toUpperCase()}.`});
      break;
    }
    case 'ground_collapse': {
      const live=player.field.spells.find(card=>card && card.instanceId===link.sourceCard.instanceId && !card.faceDown);
      const zones=link.psvBlockedZones||[];
      if(!live || zones.length!==2 || zones.some(z=>game.players[Number(z.playerId)].field.monsters[z.slot]
        || isPsvMonsterZoneBlocked(game,z.playerId,z.slot))){link.continuousFailed=true;break;}
      live.psvBlockedZones=zones.map(z=>({...z}));
      live.activated=true;
      game.log.push({message:'Ground Collapse: duas Zonas de Monstros vazias foram bloqueadas enquanto a Magia permanecer ativa.'});
      break;
    }
    case 'dimensionhole': {
      const found=resolveCardRef(game,target);
      if(!found || found.zone!=='monster' || Number(found.player.id)!==Number(player.id)) break;
      const slot=found.index;
      const card=found.card;
      const owner=game.players[Number(card.ownerId)]||player;
      const stored={instanceId:card.instanceId,ownerId:Number(owner.id),slot,returnTurn:Number(game.turn)+2,
        faceDown:Boolean(card.faceDown),position:card.position||'attack'};
      // Temporary banishment is not a destruction and does not enter the GY.
      card.snatchStealLeavingField=true;
      removeEquipsForMonster(game,card.instanceId);
      clearSpellbindingLinkForMonster(game,card.instanceId,false);
      player.field.monsters[slot]=null;
      owner.banished.push({...card,faceDown:false});
      player.psvDimensionholeSlots||=[];
      player.psvDimensionholeSlots.push(stored);
      game.log.push({message:`Dimensionhole: ${card.name} foi banido até a próxima Fase de Preparação do controlador; sua zona permanece bloqueada.`});
      break;
    }
    case 'solomons_lawbook': {
      player.psvSkipNextStandby = true;
      game.log.push({ message: `${link.card.name}: ${player.username} pulará a próxima Fase de Preparação.` });
      break;
    }
    case 'jar_of_greed': {
      drawPsvAware(game, player);
      game.log.push({ message: `${link.card.name}: ${player.username} comprou 1 carta.` });
      break;
    }
    case 'time_seal': {
      const rival = game.players[Number(opponentIdFor(game, player.id))];
      rival.psvSkipNextDraw = true;
      game.log.push({ message: `${link.card.name}: ${rival.username} pulará a próxima Fase de Compra.` });
      break;
    }
    case 'burning_land': {
      const slot = player.field.spells.findIndex(card => card?.instanceId === link.card.instanceId);
      if (slot < 0) { link.continuousFailed = true; break; }
      player.field.spells[slot].activated = true;
      player.field.spells[slot].faceDown = false;
      player.field.spells[slot].continuous = true;
      let destroyed = 0;
      for (const id of game.playerOrder) {
        if (game.players[id].field.fieldSpell) {
          sendFieldZoneSpellToGraveyard(game, id, { destroyedByEffectControllerId: player.id });
          destroyed++;
        }
      }
      game.log.push({ message: `Burning Land: destruiu ${destroyed} Magia(s) de Campo ao resolver sua ativação.` });
      break;
    }
    case 'destiny_board': case 'card_of_safe_return': case 'fairy_box': case 'blind_destruction': case 'jam_breeding_machine': case 'mask_of_restrict': case 'infinite_cards': case 'the_dark_door': case 'vengeful_bog_spirit': case 'graverobbers_retribution': case 'the_emperors_holiday':
    case 'forced_requisition':
    case 'infinite_dismissal':
    case 'the_eye_of_truth': case 'respect_play': case 'light_of_intervention':
    case 'solemn_wishes': case 'minor_goblin_official': case 'mirror_wall': case 'inspection': case 'appropriate': {
      const slot = player.field.spells.findIndex(card => card?.instanceId === link.card.instanceId);
      if (slot < 0) { link.continuousFailed = true; break; }
      player.field.spells[slot].activated = true;
      player.field.spells[slot].faceDown = false;
      player.field.spells[slot].continuous = true;
      game.log.push({ message: `${link.card.name}: efeito contínuo ativado.` });
      break;
    }
    case 'skull_invitation': {
      const slot = player.field.spells.findIndex(item => item?.instanceId === link.card.instanceId);
      if (slot >= 0) { player.field.spells[slot].activated = true; player.field.spells[slot].faceDown = false; player.field.spells[slot].continuous = true; }
      else link.continuousFailed = true;
      break;
    }
    case 'limiter_removal': {
      let count = 0;
      for (const monster of player.field.monsters) {
        if (!monster || monster.faceDown || psvEffectiveMonsterRace(game, monster) !== 'machine') continue;
        monster.psvLimiterMultiplier = Number(monster.psvLimiterMultiplier || 1) * 2;
        monster.psvLimiterUntilTurn = Number(game.turn);
        count++;
      }
      game.log.push({ message: `${link.card.name}: dobrou o ATK de ${count} Máquina(s) até a Fase Final, quando serão destruídas.` });
      break;
    }
    case 'gift_of_the_mystical_elf': {
      const count = game.playerOrder.reduce((sum, id) => sum + game.players[id].field.monsters.filter(Boolean).length, 0);
      gainLifePoints(game, player, count * 300);
      game.log.push({ message: `${link.card.name}: ${player.username} ganhou ${count * 300} LP (${count} monstros).` });
      break;
    }
    case 'rain_of_mercy': {
      for (const id of game.playerOrder) gainLifePoints(game, game.players[id], 1000);
      game.log.push({ message: `${link.card.name}: cada duelista ganhou 1000 LP.` });
      break;
    }
    case 'enchanted_javelin': {
      if (context?.kind === 'attack' && Number(context.playerId) !== Number(player.id)) {
        const attacker = game.players[Number(context.playerId)]?.field.monsters?.[Number(context.attackerSlot)];
        if (attacker && (!context.attackerInstanceId || context.attackerInstanceId === attacker.instanceId)) {
          const lp = effectiveMonsterStats(game, attacker).atk;
          gainLifePoints(game, player, lp);
          game.log.push({ message: `${link.card.name}: ${player.username} ganhou ${lp} LP do ATK de ${attacker.name}.` });
        }
      }
      break;
    }
    case 'ceasefire': {
      let flipped = 0; let effectMonsters = 0;
      for (const id of game.playerOrder) {
        for (const monster of game.players[id].field.monsters) {
          if (!monster) continue;
          if (monster.faceDown && monster.position === 'defense') { monster.faceDown = false; flipped++; }
          if (/effect monster|flip monster|toon monster/i.test(String(monster.type || ''))) effectMonsters++;
        }
      }
      const damage = 500 * effectMonsters;
      game.players[Number(opponentIdFor(game, player.id))].lifePoints -= damage;
      game.log.push({ message: `${link.card.name}: revelou ${flipped} monstro(s) sem ativar efeito de Virar e causou ${damage} de dano por ${effectMonsters} Monstro(s) de Efeito.` });
      break;
    }
    case 'gravity_bind': case 'insect_barrier': {
      const slot = player.field.spells.findIndex(card => card?.instanceId === link.card.instanceId);
      if (slot >= 0) {
        player.field.spells[slot].activated = true;
        player.field.spells[slot].faceDown = false;
        player.field.spells[slot].continuous = true;
      } else link.continuousFailed = true;
      game.log.push({ message: `${link.card.name}: efeito contínuo ${slot >= 0 ? 'ativado' : 'não pôde permanecer no campo'}.` });
      break;
    }
    case 'jigen_bakudan': {
      const source = findMonsterByInstanceId(game, link.sourceCard?.instanceId);
      if (game.phase !== 'STANDBY' || Number(game.activePlayerId) !== Number(player.id)
        || !source || Number(source.player.id) !== Number(player.id) || source.card.faceDown
        || source.card.jigenBakudanArmed !== true) {
        game.log.push({ message: `${link.card.name}: o efeito não resolveu porque a carta não estava armada e face-up na Fase de Preparação do seu controlador.` });
        break;
      }
      const sourceSlot = source.slot;
      const monsters = player.field.monsters.map((monster, slot) => monster && slot !== sourceSlot
        ? { monster, slot } : null).filter(Boolean);
      const totalOriginalAtk = monsters.reduce((sum, entry) => sum + Math.max(0, Number(entry.monster.atk || 0)), 0);
      delete source.card.jigenBakudanArmed;
      sendFieldMonsterToDestination(game, player.id, sourceSlot, 'graveyard', { destroyed: false });
      let destroyed = 0;
      for (const entry of monsters.sort((a, b) => b.slot - a.slot)) {
        const current = player.field.monsters[entry.slot];
        if (current && (!entry.monster.instanceId || current.instanceId === entry.monster.instanceId)) {
          sendFieldMonsterToDestination(game, player.id, entry.slot, 'graveyard');
          destroyed++;
        }
      }
      const damage = Math.floor(totalOriginalAtk / 2);
      const opponent = game.players[opponentIdFor(game, player.id)];
      if (opponent) opponent.lifePoints = Math.max(0, Number(opponent.lifePoints || 0) - damage);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: foi oferecido como Tributo; destruiu ${destroyed} outro(s) monstro(s) e causou ${damage} de dano a ${opponent?.username || 'o oponente'}.` });
      break;
    }
    case 'curse_of_fiend': {
      let changed = 0;
      for (const ownerId of game.playerOrder) {
        const owner = game.players[ownerId];
        owner.field.monsters.forEach(monster => {
          if (!monster || monster.faceDown || isPsvUmiMonsterSpellImmune(game, monster)
            || Number(monster.lonAquaLockedTurn) === Number(game.turn)) return;
          const previous = monster.position || 'attack';
          const nextPosition = previous === 'attack' ? 'defense' : 'attack';
          monster.position = nextPosition;
          monster.positionChangedThisTurn = true;
          if (previous !== nextPosition) {
            changed++;
            queuePositionChangeEffect(game, monster, owner, previous, nextPosition);
          }
        });
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: mudou a posição de batalha de ${changed} monstro(s) face-up nos dois campos. Essas posições não podem ser mudadas manualmente novamente neste turno.` });
      break;
    }
    case 'painful_choice': {
      const candidates = player.deck.map((deckCard, index) => ({
        card: deckCard, ownerId: Number(player.id), zone: 'deck', index,
        ref: { ownerId: Number(player.id), zone: 'deck', index,
          ...(deckCard.instanceId ? { instanceId: deckCard.instanceId } : {}) }
      }));
      if (candidates.length < 5) {
        game.log.push({ message: `${link.card.name}: não havia cinco cartas no Deck; nenhum efeito foi resolvido.` });
        break;
      }
      openEffectMultiChoice(game, player, link.card, def.key, candidates,
        `${link.card.name}: escolha exatamente 5 cartas do seu Deck para revelar ao oponente.`, 5, 5,
        'painful_choice_select_five');
      break;
    }
    case 'final_destiny': {
      // Snapshot: a destruição é simultânea, inclusive de Umi. A proteção deve
      // ser determinada antes de qualquer card sair do campo.
      const protectedMonsters = new Set(game.playerOrder.flatMap(id => game.players[id].field.monsters
        .filter(monster => monster?.instanceId && isPsvUmiMonsterSpellImmune(game, monster)).map(monster => monster.instanceId)));
      let destroyedMonsters = 0;
      let destroyedBackrow = 0;
      for (const ownerId of game.playerOrder) {
        const owner = game.players[ownerId];
        for (let slot = owner.field.monsters.length - 1; slot >= 0; slot--) {
          if (owner.field.monsters[slot] && !protectedMonsters.has(owner.field.monsters[slot].instanceId)) {
            sendFieldMonsterToDestination(game, owner.id, slot, 'graveyard');
            destroyedMonsters++;
          }
        }
        for (let slot = owner.field.spells.length - 1; slot >= 0; slot--) {
          if (owner.field.spells[slot] && sendFieldSpellToGraveyard(game, owner.id, slot)) destroyedBackrow++;
        }
        if (owner.field.fieldSpell && sendFieldZoneSpellToGraveyard(game, owner.id)) destroyedBackrow++;
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: destruiu ${destroyedMonsters} monstro(s) e ${destroyedBackrow} Magia(s)/Armadilha(s) em ambos os campos.` });
      break;
    }
    case 'patrol_robo': {
      const sourceStillFaceUp = player.field.monsters.some(monster => monster && monster.instanceId === link.sourceCard?.instanceId && !monster.faceDown);
      const hit = resolveCardRef(game, target);
      const stillEligible = sourceStillFaceUp && hit
        && ['monster', 'spell', 'fieldSpell'].includes(hit.zone)
        && Number(hit.player.id) !== Number(player.id)
        && hit.card.faceDown
        && Number(hit.card.ownerId ?? hit.player.id) === Number(hit.player.id);
      if (!stillEligible) {
        game.log.push({ message: `${link.card.name}: a carta escolhida deixou de ser uma carta colocada elegível; nada foi revelado.` });
        break;
      }
      showPrivateCardReveal(game, player, link.card,
        `Você olhou uma carta colocada por ${hit.player.username}. A identidade fica visível apenas para você por 3 segundos; a carta permanece colocada.`,
        [{ id: hit.card.id, name: hit.card.name, type: hit.card.type || '', imageUrl: hit.card.imageUrl || null,
          ownerId: Number(hit.player.id), ownerName: hit.player.username,
          zoneLabel: hit.zone === 'monster' ? `Monstro colocado · zona ${hit.index + 1}` : hit.zone === 'fieldSpell' ? 'Magia de Campo colocada' : `Magia/Armadilha colocada · zona ${hit.index + 1}` }]);
      game.log.push({ privateToPlayerId: Number(player.id), eventType: 'PRIVATE_CARD_REVEAL', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: você olhou em particular uma carta colocada de ${hit.player.username}.` });
      break;
    }
    case 'karate_man': {
      let source = null;
      for (const controllerId of game.playerOrder) {
        const controller = game.players[controllerId];
        const slot = controller.field.monsters.findIndex(monster => monster && monster.instanceId === link.sourceCard?.instanceId);
        if (slot >= 0) { source = { controller, slot, card: controller.field.monsters[slot] }; break; }
      }
      if (!source || source.card.faceDown) {
        game.log.push({ message: `${link.card.name}: não estava mais face-up no campo quando o efeito resolveu; o ATK não foi alterado.` });
        break;
      }
      const originalAtk = Math.max(0, Number(source.card.atk || 0));
      source.card.temporaryAtkBonus = Number(source.card.temporaryAtkBonus || 0) + originalAtk;
      source.card.temporaryStatsUntilTurn = Number(game.turn);
      source.card.karateManDestroyAtTurn = Number(game.turn);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(source.card.id), cardName: source.card.name,
        message: `${source.card.name}: seu ATK original foi dobrado até a Fase Final (${effectiveMonsterStats(game, source.card).atk} ATK). Esta carta será destruída na Fase Final.` });
      break;
    }
    case 'mushroom_man_2': {
      const currentSlot = player.field.monsters.findIndex(monster => monster && monster.instanceId === link.sourceCard?.instanceId);
      const opponent = game.players[opponentIdFor(game, player.id)];
      const destinationSlot = opponent?.field?.monsters?.findIndex(monster => monster === null) ?? -1;
      const sourceMonster = currentSlot >= 0 ? player.field.monsters[currentSlot] : null;
      if (!sourceMonster || sourceMonster.faceDown || !opponent || destinationSlot < 0) {
        game.log.push({ message: `${link.card.name}: o controle não mudou porque a carta não estava mais face-up sob seu controlador ou não havia Zona de Monstros livre do oponente.` });
        break;
      }
      player.field.monsters[currentSlot] = null;
      const transferredMonster = { ...sourceMonster, faceDown: false };
      opponent.field.monsters[destinationSlot] = transferredMonster;
      queueSpellRulerControlShiftTrigger(game, transferredMonster, player, opponent);
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(sourceMonster.id), cardName: sourceMonster.name,
        message: `${sourceMonster.name}: ${player.username} transferiu o controle para ${opponent.username} após pagar 500 LP.` });
      break;
    }
    case 'sanga_of_the_thunder': case 'kazejin': case 'suijin': {
      const attackerId = Number(context?.playerId);
      const defenderId = context?.kind === 'attack' ? opponentIdFor(game, attackerId) : null;
      const defender = defenderId == null ? null : game.players[Number(defenderId)];
      const targetSlot = Number(context?.targetSlot);
      const target = Number.isInteger(targetSlot) ? defender?.field?.monsters?.[targetSlot] : null;
      const validTarget = context?.kind === 'attack'
        && Number(context.playerId) !== Number(player.id)
        && target && !target.faceDown
        && getEffectDefinition(target)?.key === def.key
        && (!context.targetInstanceId || !target.instanceId || context.targetInstanceId === target.instanceId)
        && (!link.sourceCard?.instanceId || !target.instanceId || link.sourceCard.instanceId === target.instanceId)
        && Number(link.sourceSlot) === targetSlot;
      if (!validTarget) {
        game.log.push({ message: `${link.card.name}: o efeito não resolveu porque esta carta não era mais o monstro face-up atacado.` });
        break;
      }
      context.guardianDamageAtkZero = true;
      context.guardianDamageGuardianInstanceId = target.instanceId || null;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: o ATK de ${game.players[attackerId]?.field?.monsters?.[Number(context.attackerSlot)]?.name || 'o monstro atacante'} virou 0 somente durante este cálculo de dano.` });
      break;
    }
    case 'kuriboh': {
      if (context?.kind !== 'attack' || Number(context.playerId) === Number(player.id)) {
        game.log.push({ message: `${link.card.name}: o efeito não resolveu porque não havia um ataque válido do oponente.` });
        break;
      }
      context.preventBattleDamagePlayerId = Number(player.id);
      context.preventBattleDamageSource = 'kuriboh';
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: ${player.username} não sofrerá dano de batalha desta batalha.` });
      break;
    }
    case 'blast_juggler': {
      const refs = Array.isArray(target?.targets) ? target.targets : [];
      let destroyed = 0;
      for (const ref of refs) {
        const found = resolveCardRef(game, ref);
        if (!found || found.zone !== 'monster' || !isMonster(found.card) || found.card.faceDown
          || effectiveMonsterStats(game, found.card).atk > 1000) continue;
        sendFieldMonsterToDestination(game, found.player.id, found.index, 'graveyard');
        destroyed++;
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: destruiu ${destroyed} dos 2 monstros selecionados que continuavam face-up com ATK de 1000 ou menos.` });
      break;
    }
    case 'thunder_dragon': {
      let added = 0;
      for (let index = player.deck.length - 1; index >= 0 && added < 2; index--) {
        if (normalizeEffectText(player.deck[index]?.name) !== 'thunder dragon') continue;
        const [copy] = player.deck.splice(index, 1);
        player.hand.push(copy);
        added++;
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: ${player.username} adicionou ${added} cópia(s) de Thunder Dragon do Deck à mão.` });
      break;
    }
    case 'pot_of_greed': {
      const drawn = drawPsvAware(game, player, 2);
      game.log.push({ message: `${link.card.name}: ${player.username} comprou ${drawn} carta(s).` });
      break;
    }
    case 'soul_of_the_pure': {
      gainLifePoints(game, player, 800);
      game.log.push({ message: `${link.card.name}: ${player.username} recuperou 800 LP.` });
      break;
    }
    case 'exile_of_the_wicked': {
      const targets = [];
      for (const id of game.playerOrder) {
        game.players[id].field.monsters.forEach((monster, slot) => {
          if (monster && psvEffectiveMonsterRace(game, monster) === 'fiend') targets.push({ playerId: Number(id), slot });
        });
      }
      sendFieldMonstersToDestinationAsBatch(game, targets, 'graveyard');
      game.log.push({ message: `${link.card.name}: destruiu ${targets.length} monstro(s) Demônio no campo.` });
      break;
    }
    case 'raigeki': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      const targets = opponent.field.monsters.map((monster, slot) => monster && !isPsvUmiMonsterSpellImmune(game, monster) ? { playerId: Number(opponent.id), slot } : null).filter(Boolean);
      sendFieldMonstersToDestinationAsBatch(game, targets, 'graveyard');
      game.log.push({ message: `${link.card.name}: todos os monstros do oponente foram destruídos.` });
      break;
    }
    case 'call_of_the_grave': {
      const opposedLink = chain.links.find(entry => entry.id === link.callOfGraveRespondsToLinkId);
      if (opposedLink?.effectKey === 'monster_reborn' && Number(opposedLink.playerId) !== Number(player.id)) {
        opposedLink.negated = true;
        game.log.push({ message: `${link.card.name}: negou Monster Reborn do oponente; o monstro não será Invocado.` });
      } else game.log.push({ message: `${link.card.name}: a ativação de Monster Reborn não estava mais disponível para negar.` });
      break;
    }
    case 'anti_raigeki': {
      const opposedLink = chain.links.find(entry => entry.id === link.antiRaigekiRespondsToLinkId);
      if (opposedLink?.effectKey === 'raigeki' && Number(opposedLink.playerId) !== Number(player.id)) {
        opposedLink.negated = true;
        const opponent = game.players[opponentIdFor(game, player.id)];
        const targets = opponent.field.monsters.map((monster, slot) => monster ? {playerId: Number(opponent.id), slot} : null).filter(Boolean);
        sendFieldMonstersToDestinationAsBatch(game, targets, 'graveyard');
        game.log.push({ message: `${link.card.name}: negou Raigeki e destruiu ${targets.length} monstro(s) do oponente.` });
      } else game.log.push({ message: `${link.card.name}: não havia Raigeki adversário válido para negar.` });
      break;
    }
    case 'white_hole': {
      const targetLink = chain.links.find(candidate => candidate.id === link.whiteHoleRespondsToLinkId);
      if (targetLink?.effectKey === 'dark_hole' && Number(targetLink.playerId) !== Number(player.id)) {
        targetLink.whiteHoleProtectedPlayerId = Number(player.id);
        game.log.push({ message: `${link.card.name}: os monstros controlados por ${player.username} serão protegidos desta resolução de Dark Hole.` });
      } else {
        game.log.push({ message: `${link.card.name}: não havia uma ativação elegível de Dark Hole para proteger.` });
      }
      break;
    }
    case 'dark_hole': {
      const protectedPlayerId = Number(link.whiteHoleProtectedPlayerId);
      const targets = [];
      for (const id of game.playerOrder) {
        if (Number(id) === protectedPlayerId) continue;
        for (let slot = 0; slot < 5; slot++) if (game.players[id].field.monsters[slot] && !isPsvUmiMonsterSpellImmune(game, game.players[id].field.monsters[slot])) targets.push({ playerId: Number(id), slot });
      }
      sendFieldMonstersToDestinationAsBatch(game, targets, 'graveyard');
      game.log.push({ message: link.whiteHoleProtectedPlayerId
        ? `${link.card.name}: todos os monstros não protegidos no campo foram destruídos; White Hole protegeu os monstros de ${game.players[protectedPlayerId]?.username || 'seu controlador'}.`
        : `${link.card.name}: todos os monstros no campo foram destruídos.` });
      break;
    }
    case 'nobleman_of_extermination': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'spell' || !hit.card.faceDown || !isSpellOrTrap(hit.card)) {
        game.log.push({ message: `${link.card.name}: alvo colocado não é mais válido.` });
        break;
      }
      const selected = { ...hit.card };
      const wasTrap = isTrapCardOnly(selected);
      // Destroy and banish from the field. Never send this card to the GY first:
      // Skull Invitation and cards requiring a GY movement must not trigger.
      sendFieldSpellToGraveyard(game, hit.player.id, hit.index, { banishInstead: true });
      let copies = 0;
      if (wasTrap) {
        for (const id of game.playerOrder) {
          const deckOwner = game.players[id];
          for (let index = deckOwner.deck.length - 1; index >= 0; index--) {
            if (normalizeEffectText(deckOwner.deck[index].name) !== normalizeEffectText(selected.name)) continue;
            const [removed] = deckOwner.deck.splice(index, 1);
            (game.players[Number(removed.ownerId)] || deckOwner).banished.push({ ...removed, faceDown: false });
            copies++;
          }
        }
        // Both decks were inspected and then shuffled. The decks never become
        // visible to the opponent through public state or duel logs.
        for (const id of game.playerOrder) shuffle(game.players[id].deck);
      }
      game.log.push({ message: `${link.card.name}: destruiu e baniu ${selected.name}; ${copies} cópia(s) de Armadilha também banida(s) dos Decks.` });
      break;
    }
    case 'nobleman_of_crossout': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || !hit.card.faceDown || !isMonster(hit.card)) {
        game.log.push({ message: `${link.card.name}: não havia monstro colocado válido para banir.` });
        break;
      }
      const selected = { ...hit.card };
      const wasFlip = /flip/i.test(String(selected.type || ''));
      sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'banished', { destroyed: false });
      let extra = 0;
      if (wasFlip) {
        for (const id of game.playerOrder) {
          const owner = game.players[id];
          for (let index = owner.deck.length - 1; index >= 0; index--) {
            if (normalizeEffectText(owner.deck[index].name) !== normalizeEffectText(selected.name)) continue;
            const [banished] = owner.deck.splice(index, 1);
            (game.players[Number(banished.ownerId)] || owner).banished.push({ ...banished, faceDown: false });
            extra++;
          }
        }
      }
      game.log.push({ message: `${link.card.name}: baniu ${selected.name} colocado e ${extra} cópia(s) de monstros de Virar dos Decks.` });
      break;
    }
    case 'premature_burial': {
      const found = resolveCardRef(game, target);
      if (!found || found.zone !== 'graveyard' || Number(found.player.id) !== Number(player.id)
        || (firstPsvFreeZone(game, player) < 0)) {
        link.continuousFailed = true;
        game.log.push({ message: 'Premature Burial: não havia monstro próprio no Cemitério ou Zona de Monstros livre.' });
        break;
      }
      let equip = player.field.spells.find(card => card?.instanceId === link.sourceCard?.instanceId) || null;
      if (!equip) {
        const slot = player.field.spells.findIndex(card => card === null);
        if (slot >= 0) {
          equip = { ...link.card, ownerId: player.id, faceDown: false, activated: true, continuous: true };
          player.field.spells[slot] = equip;
        }
      }
      if (!equip || !reviveFromGraveyard(game, link, target, false)) {
        link.continuousFailed = true;
        game.log.push({ message: 'Premature Burial: a Magia não pôde permanecer no campo ou reviver o alvo.' });
        break;
      }
      const revived = player.field.monsters.find(card => card && card.instanceId === found.card.instanceId);
      if (!revived) {
        // O alvo foi removido do Cemitério após a Invocação, então encontre o registro pela referência original.
        const candidate = player.field.monsters.find(card => card && Number(card.id) === Number(found.card.id) && card.summonedThisTurn);
        if (candidate) { candidate.revivedByPrematureBurialInstanceId = equip.instanceId; equip.equippedToInstanceId = candidate.instanceId; }
      } else { revived.revivedByPrematureBurialInstanceId = equip.instanceId; equip.equippedToInstanceId = revived.instanceId; }
      triggerGearfriedEquipDestruction(game, equip.equippedToInstanceId);
      equip.activated = true; equip.faceDown = false; equip.continuous = true;
      link.sourceAlreadyMoved = true;
      game.log.push({ message: 'Premature Burial: Invocou um monstro próprio do Cemitério, vinculado à Magia de Equipamento.' });
      break;
    }
    case 'monster_reborn': {
      const chosen = resolveCardRef(game, target);
      if (!chosen || chosen.zone !== 'graveyard' || !canReviveFromGraveyard(chosen.card)
        || firstPsvFreeZone(game, player) < 0
        || !openSpecialSummonPositionChoice(game, player, link.card, def.key, [target])) {
        game.log.push({ message: `${link.card.name}: o alvo não pôde ser Invocado.` });
      }
      break;
    }
    case 'elegant_egotist': {
      const hasLady = hasFaceUpHarpieLady(player);
      const freeZones = player.field.monsters.filter((monster, slot) => monster === null && !isPsvMonsterZoneBlocked(game, player.id, slot)).length;
      const candidates = [];
      for (const zone of ['hand', 'deck']) {
        player[zone].forEach((card, index) => {
          if (!isHarpieLadySistersCard(card) || !isMonster(card)) return;
          candidates.push({ card, ownerId: Number(player.id), ref: { ownerId: Number(player.id), zone, index,
            ...(card.instanceId ? { instanceId: card.instanceId } : {}) } });
        });
      }
      if (!hasLady || !freeZones || !candidates.length) {
        game.log.push({ message: `${link.card.name}: é necessário controlar Harpie Lady com a face para cima, ter uma Zona de Monstros livre e possuir Harpie Lady Sisters na mão ou no Deck.` });
        break;
      }
      openEffectMultiChoice(game, player, link.card, def.key, candidates,
        'Elegant Egotist: escolha Harpie Lady Sisters na sua mão ou no Deck para Invocar por Invocação-Especial.', 1, 1, 'elegant_egotist');
      break;
    }
    case 'the_flute_of_summoning_dragon': {
      const lordPresent = isLordOfDFaceUp(game);
      const freeZones = player.field.monsters.filter((monster, slot) => monster === null && !isPsvMonsterZoneBlocked(game, player.id, slot)).length;
      const dragons = player.hand.map((card, index) => ({ card, index, ownerId: Number(player.id),
        ref: { ownerId: Number(player.id), zone: 'hand', index, ...(card.instanceId ? { instanceId: card.instanceId } : {}) } }))
        .filter(entry => isMonster(entry.card) && normalizeRace(entry.card.race || '') === 'dragon'
          && (!isToonMonster(entry.card) || entry.card.properlySummoned === true));
      const max = Math.min(2, freeZones, dragons.length);
      if (!lordPresent || max < 1) {
        game.log.push({ message: `${link.card.name}: não havia Lord of D. com a face para cima, Dragões na mão ou Zonas de Monstros livres quando resolveu.` });
        break;
      }
      openEffectMultiChoice(game, player, link.card, def.key, dragons, 'Escolha 1 ou 2 monstros Dragão da sua mão para Invocar por Invocação-Especial.', 1, max, 'the_flute_of_summoning_dragon');
      break;
    }
    case 'call_of_the_haunted': {
      if (!reviveFromGraveyard(game, link, target, true)) game.log.push({ message: `${link.card.name}: o alvo não pôde ser Invocado.` });
      break;
    }
    case 'reinforcement_of_the_army': {
      const candidates = player.deck.filter(card => /warrior/i.test(String(card.race || card.type || '')) && Number(card.level || 0) <= 4);
      if (candidates.length) openDeckSearchChoice(game, player, link.card, candidates, 'reinforcement_of_the_army', 'Escolha 1 monstro Guerreiro de Nível 4 ou menos para adicionar à mão.');
      else game.log.push({ message: `${link.card.name}: nenhum Guerreiro de Nível 4 ou menos foi encontrado.` });
      break;
    }
    case 'mystical_space_typhoon': {
      const found = resolveCardRef(game, target);
      if (found?.zone === 'spell' || found?.zone === 'fieldSpell') {
        if (found.zone === 'spell' && fakeTrapProtectsCard(context, found.player.id, found.card)) {
          game.log.push({ message: `${link.card.name}: a Armadilha alvo foi protegida por Fake Trap e permaneceu no campo.` });
        } else {
          if (found.zone === 'fieldSpell') sendFieldZoneSpellToGraveyard(game, found.player.id, { destroyedByEffectControllerId: player.id });
          else sendFieldSpellToGraveyard(game, found.player.id, found.index, { destroyedByEffectControllerId: player.id });
          game.log.push({ message: `${link.card.name} destruiu uma Magia/Armadilha no campo.` });
        }
      } else game.log.push({ message: `${link.card.name}: o alvo já não está no campo.` });
      break;
    }
    case 'mirror_force': {
      if (context?.kind === 'attack') {
        const attackerPlayer = game.players[Number(context.playerId)];
        for (let slot = 0; slot < 5; slot++) {
          const monster = attackerPlayer.field.monsters[slot];
          if (monster && (monster.position || 'attack') === 'attack') sendFieldMonsterToDestination(game, attackerPlayer.id, slot, 'graveyard');
        }
        context.attackCancelled = true;
        game.log.push({ message: `${link.card.name}: os monstros atacantes em Posição de Ataque foram destruídos.` });
      }
      break;
    }
    case 'sakuretsu_armor': {
      if (context?.kind === 'attack') {
        const hit = resolveCardRef(game, target);
        if (hit?.zone === 'monster') sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
        context.attackCancelled = true;
        game.log.push({ message: `${link.card.name}: o monstro atacante foi destruído.` });
      }
      break;
    }
    case 'chosen_one': {
      const refs=link.lonChosenOneRefs||[];
      const found=refs.map(ref=>resolveCardRef(game,ref));
      if(found.length!==3 || found.some(item=>!item || item.zone!=='hand' || Number(item.player.id)!==Number(player.id))
        || new Set(found.map(item=>item.card)).size!==3 || !isMonster(found[0].card)
        || !found.slice(1).every(item=>isSpellOrTrap(item.card))){
        game.log.push({message:'Chosen One: uma das tres cartas deixou a mao antes da resolucao.'});break;
      }
      // O sorteio pertence ao servidor; cada uma das tres cartas possui 1/3 de chance.
      const outcome=Math.min(2,Math.floor(Math.random()*3));
      const lucky=outcome===0;
      let summoned=null,slot=-1;
      if(lucky && !lonSummonBlockReason(game) && !lonJamBreedingActive(game,player.id)) {
        slot=firstPsvFreeZone(game,player);
        if(slot>=0){
          const selected=found[0].card;
          const index=player.hand.indexOf(selected);
          if(index>=0){
            player.hand.splice(index,1);
            summoned={...makeSummonedMonster(selected,player,link.lonChosenOnePosition||'attack','special'),faceDown:false,
              ownerId:Number(selected.ownerId??player.id),summonMethod:'effect',specialSummonedThisTurn:true};
            player.field.monsters[slot]=summoned;
          }
        }
      }
      // Falha no sorteio: os tres vao ao Cemiterio; acerto: apenas as outras duas.
      for(const selected of (lucky?found.slice(1):found)){
        const index=player.hand.indexOf(selected.card);
        if(index<0)continue;
        const [moved]=player.hand.splice(index,1);
        moveCardToGraveyard(game,game.players[Number(moved.ownerId)]||player,moved,
          {ownerId:Number(moved.ownerId??player.id),fromZone:'hand',effectControllerId:Number(player.id),byCardEffect:true});
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:21888494,cardName:link.card.name,
        message:`Chosen One: uma das tres cartas foi sorteada (${lucky?'Monstro':'Magia/Armadilha'}). ${summoned?`${summoned.name} Invocado por Invocacao-Especial`:'Nenhum monstro Invocado'}.`});
      if(summoned){
        const stats=effectiveMonsterStats(game,summoned);
        openResponseWindow(game,{kind:'summon',playerId:Number(player.id),slot,instanceId:summoned.instanceId,
          summonMethod:'special',position:summoned.position,faceDown:false,card:{id:summoned.id,name:summoned.name,atk:stats.atk,faceDown:false}},
          opponentIdFor(game,player.id));
      }
      break;
    }
    case 'deal_of_phantom': {
      const hit = resolveCardRef(game,target);
      if (!hit || hit.zone !== 'monster' || hit.card.faceDown) {
        game.log.push({message:'Deal of Phantom: o monstro escolhido não estava mais face-up no campo.'}); break;
      }
      const count = Number(link.lonPhantomCountOnActivation ?? 0);
      const bonus = 100*count;
      // Fixa o total no momento da resolução. Um novo monstro no Cemitério não recalcula o bônus.
      hit.card.temporaryStatsUntilTurn = Number(game.turn);
      hit.card.psvSpellTemporaryAtkBonus = Number(hit.card.psvSpellTemporaryAtkBonus || 0) + bonus;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:69122763,
        message:`Deal of Phantom: ${hit.card.name} recebeu ${bonus} ATK por ${count} monstro(s) no Cemitério até o fim do turno.`});
      break;
    }
    case 'destruction_punch': {
      if (context?.kind !== 'attack') break;
      // A destruição é adiada até o final da etapa de dano, não cancela o cálculo normal.
      if (responseTargetExists(game,def,context,player.id)) {
        context.lonDestructionPunch = true;
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:5616412,
          message:'Destruction Punch: a destruição do atacante será verificada no final da Etapa de Dano.'});
      }
      break;
    }
    case 'mask_of_weakness': {
      if (context?.kind === 'attack') {
        const hit = resolveCardRef(game, target);
        if (hit?.zone === 'monster' && !hit.card.faceDown) {
          hit.card.temporaryStatsUntilTurn = Number(game.turn);
          hit.card.psvSpellTemporaryAtkBonus = Number(hit.card.psvSpellTemporaryAtkBonus || 0) - 700;
          game.log.push({ message: `${link.card.name}: ${hit.card.name} perdeu 700 ATK até o fim do turno.` });
        }
      }
      break;
    }
    case 'magic_cylinder': {
      if (context?.kind === 'attack') {
        const hit = resolveCardRef(game, target);
        const damage = hit?.card ? effectiveMonsterStats(game, hit.card).atk : 0;
        const attackerPlayer = game.players[Number(context.playerId)];
        attackerPlayer.lifePoints -= damage;
        context.attackCancelled = true;
        game.log.push({ message: `${link.card.name}: ataque negado; ${attackerPlayer.username} recebeu ${damage} de dano.` });
      }
      break;
    }
    case 'negate_attack': {
      if (context?.kind === 'attack') {
        context.attackCancelled = true;
        resolvePsvGoblinBattleEnd(game, context.playerId);
        game.phase = 'MAIN2';
        game.log.push({ message: `${link.card.name}: ataque negado e Fase de Batalha encerrada.` });
      }
      break;
    }
    case 'dimensional_prison': {
      if (context?.kind === 'attack') {
        const hit = resolveCardRef(game, target);
        if (hit?.zone === 'monster') sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'banished');
        context.attackCancelled = true;
        game.log.push({ message: `${link.card.name}: o monstro atacante foi banido.` });
      }
      break;
    }
    case 'michizure': {
      const hit=resolveCardRef(game,target);
      if (hit?.zone === 'monster') {
        const name=hit.card.name;
        sendFieldMonsterToDestination(game,hit.player.id,hit.index,'graveyard',{destroyed:true});
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:'Michizure',
          message:`Michizure: ${name} foi destruído após um monstro ser enviado ao Cemitério.`});
      }
      break;
    }
    case 'acid_trap_hole': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || !isMonster(hit.card) || !hit.card.faceDown || hit.card.position !== 'defense') {
        game.log.push({ message: `${link.card.name}: o alvo deixou de estar em Defesa virado para baixo.` });
        break;
      }
      const revealed = hit.card;
      const controller = hit.player;
      revealed.faceDown = false;
      const defense = effectiveMonsterStats(game, revealed).def;
      // O efeito de Virar acontece mesmo quando a armadilha destrói o monstro.
      // O gatilho guarda uma cópia do estado revelado para resolver depois da corrente.
      queueFlipEffectTrigger(game, revealed, controller);
      if (defense <= 2000) {
        sendFieldMonsterToDestination(game, controller.id, hit.index, 'graveyard', { destroyed: true });
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: revelou ${revealed.name} com ${defense} DEF e o destruiu.` });
      } else {
        revealed.faceDown = true;
        revealed.position = 'defense';
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: revelou ${revealed.name} com ${defense} DEF e o devolveu à Defesa com a face para baixo.` });
      }
      break;
    }
    case 'trap_hole': {
      if (isEligibleTrapHoleSummon(context, player.id)) {
        const hit = resolveCardRef(game, target);
        if (hit?.zone === 'monster' && !hit.card.faceDown
          && (hit.card.position || 'attack') === 'attack'
          && Number(hit.card.atk || 0) >= 1000) {
          sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
          game.log.push({ message: `${link.card.name}: ${hit.card.name} foi destruído após a Invocação Normal.` });
        }
      }
      break;
    }
    case 'eatgaboon':
    case 'house_of_adhesive_tape': {
      const legalTarget = getContextTarget(game, context, def);
      const hit = legalTarget ? resolveCardRef(game, legalTarget) : null;
      const stat = hit ? effectiveMonsterStats(game, hit.card) : null;
      const meetsCondition = hit?.zone === 'monster' && !hit.card.faceDown
        && context?.kind === 'summon' && context.summonMethod === 'normal'
        && Number(context.playerId) !== Number(player.id)
        && (def.key === 'eatgaboon' ? Number(stat?.atk ?? Infinity) <= 500 : Number(stat?.def ?? Infinity) <= 500);
      if (meetsCondition) {
        const destroyedName = hit.card.name;
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ${destroyedName} foi destruído após a Invocação Normal.` });
      } else {
        game.log.push({ message: `${link.card.name}: o monstro Invocado não atendia mais à condição do efeito.` });
      }
      break;
    }
    case 'lord_of_d': {
      // A proteção é aplicada ao validar candidatos/alvos, de modo que não há ativação manual.
      game.log.push({ message: `${link.card.name}: a proteção de Dragões é um efeito contínuo e não pode ser ativada manualmente.` });
      break;
    }
    case 'mysterious_puppeteer': case 'the_wicked_worm_beast': {
      // Esses efeitos são processados pelos eventos de Invocação e Fase Final, nunca por ativação manual.
      break;
    }
    case 'the_winged_dragon_of_ra': {
      const hit=resolveCardRef(game,target);
      if (hit?.zone === 'monster' && isMonster(hit.card)) {
        const name=hit.card.name;
        sendFieldMonsterToDestination(game,hit.player.id,hit.index,'graveyard',{destroyed:true});
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:10000010,cardName:link.card.name,
          message:`Rá: ${name} foi destruído pelo efeito de 1000 PV.`});
      } else game.log.push({message:'Rá: o alvo deixou de estar no campo; o pagamento de PV não foi devolvido.'});
      break;
    }
    case 'lady_panther':
    case 'crimson_sentry':
    case 'the_forgiving_maiden': {
      const hit = resolveCardRef(game,target);
      if (!hit || hit.zone !== 'graveyard' || Number(hit.player.id) !== Number(player.id)
        || !lonBattleDestroyedInOwnGraveyard(game,player,hit.card)) {
        game.log.push({message:`${link.card.name}: monstro escolhido deixou de estar elegível no Cemitério.`}); break;
      }
      const [returned] = player.graveyard.splice(hit.index,1);
      delete returned.lonBattleDestroyedTurn;
      if (def.key === 'lady_panther') player.deck.push({...returned,faceDown:false});
      else if (def.key === 'crimson_sentry') player.deck.unshift({...returned,faceDown:false});
      else player.hand.push({...returned,faceDown:false});
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(link.card.id),
        cardName:link.card.name,message:`${link.card.name}: ${returned.name} retornou ${def.key==='lady_panther'?'ao topo do Deck':def.key==='crimson_sentry'?'ao fundo do Deck':'à mão'}.`});
      break;
    }
    case 'return_of_the_doomed': {
      const hit = resolveCardRef(game,target);
      if (hit && hit.zone==='graveyard' && Number(hit.player.id)===Number(player.id)
        && lonBattleDestroyedInOwnGraveyard(game,player,hit.card) && hit.card.instanceId) {
        game.lonDoomedReturnQueue ||= [];
        game.lonDoomedReturnQueue.push({playerId:Number(player.id),turn:Number(game.turn),instanceId:hit.card.instanceId});
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:19827717,
          cardName:link.card.name,message:`Return of the Doomed: ${hit.card.name} retornará à mão no final deste turno se permanecer no Cemitério.`});
      }
      break;
    }
    case 'hysteric_fairy': {
      gainLifePoints(game,player,1000);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:link.card.name,
        message:`Hysteric Fairy: ${player.username} recuperou 1000 PV após oferecer 2 monstros.`});
      break;
    }
    case 'amazoness_archer': {
      const rival=game.players[opponentIdFor(game,player.id)];
      rival.lifePoints -= 1200;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:link.card.name,
        message:`Amazoness Archer: ${rival.username} sofreu 1200 de dano após 2 Tributos.`});
      break;
    }
    case 'mask_of_dispel': {
      const hit=resolveCardRef(game,target);
      if (!hit || !['spell','fieldSpell'].includes(hit.zone) || hit.card.faceDown || !isSpellCardOnly(hit.card)) {
        link.continuousFailed=true;
        game.log.push({message:'Mask of Dispel: a Magia escolhida não estava mais com a face para cima.'});
        break;
      }
      const live=player.field.spells.find(item=>item?.instanceId===link.sourceCard?.instanceId);
      if (!live || !live.instanceId || !hit.card.instanceId || live.instanceId===hit.card.instanceId) {
        link.continuousFailed=true; break;
      }
      live.faceDown=false; live.activated=true; live.continuous=true;
      live.lonDispelTargetInstanceId=hit.card.instanceId;
      delete live.activationPending;
      link.sourceAlreadyMoved=true;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:20765952,cardName:link.card.name,
        message:`Mask of Dispel escolheu ${hit.card.name} e causará dano durante cada Preparação de ${player.username}.`});
      break;
    }
    case 'royal_command': case 'tornado_wall': {
      const live=player.field.spells.find(item=>item && item.instanceId===link.sourceCard?.instanceId);
      if (!live || (def.key==='tornado_wall' && !isPsvUmiFaceUp(game))) {
        link.continuousFailed=true;
        game.log.push({message:`${link.card.name}: condição de ativação ou permanência não foi atendida.`});
        break;
      }
      live.faceDown=false; live.activated=true; live.continuous=true;
      delete live.activationPending;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:link.card.name,
        message:`${link.card.name}: Armadilha Contínua ativa.`});
      break;
    }
    case 'obelisk_the_tormentor': {
      const opponent=game.players[opponentIdFor(game,player.id)];
      let destroyed=0;
      for (let slot=0;slot<5;slot++) {
        if (!opponent.field.monsters[slot]) continue;
        if (sendFieldMonsterToDestination(game,opponent.id,slot,'graveyard',{destroyed:true})) destroyed++;
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:10000000,cardName:link.card.name,
        message:`Obelisco destruiu ${destroyed} monstro(s) do oponente. Não poderá atacar neste turno.`});
      break;
    }
    case 'exiled_force': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster') {
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
        game.log.push({ message: `${link.card.name}: ${hit.card.name} foi destruído.` });
      }
      break;
    }
    case 'harpies_feather_duster': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      let destroyed = 0, protectedCount = 0;
      for (let slot = 0; slot < 5; slot++) {
        const card = opponent.field.spells[slot];
        if (!card) continue;
        if (fakeTrapProtectsCard(context, opponent.id, card)) { protectedCount++; continue; }
        if (sendFieldSpellToGraveyard(game, opponent.id, slot, { destroyedByEffectControllerId: player.id })) destroyed++;
      }
      if (opponent.field.fieldSpell && sendFieldZoneSpellToGraveyard(game, opponent.id, { destroyedByEffectControllerId: player.id })) destroyed++;
      game.log.push({ message: `${link.card.name}: destruiu ${destroyed} Magia(s)/Armadilha(s) do oponente.${protectedCount ? ` Fake Trap protegeu ${protectedCount} Armadilha(s).` : ''}` });
      break;
    }
    case 'cannon_soldier': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster' && Number(hit.player.id) === Number(player.id) && hit.card.instanceId !== link.card.instanceId) {
        const tributeAtk = Number(hit.card.atk || 0);
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard', { destroyed: false });
        const rival = game.players[opponentIdFor(game, player.id)];
        rival.lifePoints -= 500;
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: tributou ${hit.card.name} e causou 500 de dano ao oponente.` });
      } else game.log.push({ message: `${link.card.name}: o monstro escolhido não pôde ser tributado.` });
      break;
    }
    case 'the_little_swordsman_of_aile': {
      const hit = resolveCardRef(game, target);
      const source = player.field.monsters.find(item => item && item.instanceId === link.card.instanceId && !item.faceDown);
      if (hit?.zone === 'monster' && Number(hit.player.id) === Number(player.id)
        && hit.card.instanceId !== link.card.instanceId && isMonster(hit.card)) {
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard', { destroyed: false });
        if (source) {
          source.temporaryAtkBonus = Number(source.temporaryAtkBonus || 0) + 700;
          source.temporaryStatsUntilTurn = Number(game.turn);
        }
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ofereceu um monstro como Tributo e ganhou 700 ATK até o fim do turno.` });
      } else game.log.push({ message: `${link.card.name}: não foi possível oferecer o monstro escolhido como Tributo.` });
      break;
    }
    case 'block_attack': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster' && Number(hit.card.lonAquaLockedTurn) === Number(game.turn)) {
        game.log.push({message:'Aqua Spirit impede alterar a posição deste monstro neste turno.'});
      } else if (hit?.zone === 'monster' && isMonsterBlockedBySpellbindingCircle(game, hit.card)) {
        game.log.push({ message: `Spellbinding Circle impede ${hit.card.name} de mudar sua posição de batalha.` });
      } else if (hit?.zone === 'monster' && Number(hit.player.id) !== Number(player.id) && (hit.card.position || 'attack') === 'attack') {
        const previousPosition = hit.card.position || 'attack';
        hit.card.position = 'defense'; hit.card.faceDown = false; hit.card.positionChangedThisTurn = true;
        queuePositionChangeEffect(game, hit.card, hit.player, previousPosition, 'defense');
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ${hit.card.name} foi mudado para Posição de Defesa.` });
      } else game.log.push({ message: `${link.card.name}: o monstro rival já não estava em Posição de Ataque.` });
      break;
    }
    case 'share_the_pain': {
      const rival = game.players[opponentIdFor(game, player.id)];
      const ownCandidates = player.field.monsters.map((item, slot) => ({ card: item, slot })).filter(entry => entry.card && isMonster(entry.card));
      const rivalCandidates = rival.field.monsters.map((item, slot) => ({ card: item, slot })).filter(entry => entry.card && isMonster(entry.card));
      if (!ownCandidates.length || !rivalCandidates.length) {
        game.log.push({ message: `${link.card.name}: ambos os duelistas precisam controlar um monstro válido para oferecer como Tributo.` });
        break;
      }
      const candidates = ownCandidates.map((entry, index) => ({
        choiceId: makeChoiceId(game, 'share-pain-own', index), card: { ...entry.card }, ownerId: Number(player.id),
        ref: { ownerId: Number(player.id), zone: 'monster', slot: entry.slot, ...(entry.card.instanceId ? { instanceId: entry.card.instanceId } : {}) }
      }));
      game.pendingChoice = { id: makeChoiceId(game, 'share-pain-own', candidates.length), type: 'share_the_pain_own_tribute',
        playerId: Number(player.id), sourceCard: { ...link.card }, effectKey: 'share_the_pain',
        prompt: 'Escolha 1 monstro seu para oferecer como Tributo.', candidates };
      break;
    }
    case 'skull_lair': {
      const live=player.field.spells.find(card=>card?.instanceId===link.sourceCard?.instanceId
        && !card.faceDown && card.activated && getEffectDefinition(card)?.key==='skull_lair');
      if (!live) {link.continuousFailed=true;break;}
      if (!link.lonSkullPaidCount) {
        live.continuous=true;live.faceDown=false;live.activated=true;
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:link.card.name,
          message:'Skull Lair: Armadilha Continua ativada.'}); break;
      }
      const hit=resolveCardRef(game,link.lonSkullTarget);
      if (isPsvJinzoActive(game) || !hit || hit.zone!=='monster' || hit.card.faceDown
        || Number(hit.card.level ?? hit.card.level_value)!==Number(link.lonSkullPaidCount)
        || isObeliskProtectedFromTarget(game,hit.card)
        || isDragonProtectedByLordOfD(game,hit.card,player.id)
        || isPsvUmiImmuneToEffect(game,hit.card,def)) {
        game.log.push({message:'Skull Lair: o alvo deixou de ser valido; custo banido nao e devolvido.'});break;
      }
      const name=hit.card.name;
      sendFieldMonsterToDestination(game,hit.player.id,hit.index,'graveyard',{destroyed:true});
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:link.card.name,
        message:`Skull Lair: ${link.lonSkullPaidCount} monstros banidos como custo; ${name} foi destruido.`});
      break;
    }
    case 'fairy_guardian': {
      const found=resolveCardRef(game,target);
      if (!found || found.zone!=='graveyard' || Number(found.player.id)!==Number(player.id)
        || !isSpellCardOnly(found.card) || found.card.lonOpponentSpellSentTurn == null
        || Number(found.card.lonOpponentSpellSentTurn)!==Number(game.turn)) {
        game.log.push({message:'Fairy Guardian: a Magia selecionada deixou de ser um alvo válido.'}); break;
      }
      const [returned]=player.graveyard.splice(found.index,1);
      const cleaned={...returned,faceDown:false,activated:false};
      delete cleaned.lonOpponentSpellSentTurn;
      player.deck.unshift(cleaned); // Deck.pop() e o topo; unshift() e o fundo.
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:22419772,
        cardName:link.card.name,message:`Fairy Guardian: ${returned.name} retornou ao fundo do Deck.`});
      break;
    }
    case 'miracle_dig': {
      const refs = Array.isArray(target?.targets) ? target.targets : [];
      const live = refs.map(ref => resolveCardRef(game,ref));
      if (refs.length !== 3 || live.some(found => !found || found.zone !== 'banished' || Number(found.player.id) !== Number(player.id)
        || !isMonster(found.card) || Number(found.card.ownerId ?? player.id) !== Number(player.id))
        || new Set(live.map(found=>found.card.instanceId || `${found.player.id}:${found.index}`)).size !== 3) {
        game.log.push({message:'Miracle Dig: os tres monstros escolhidos nao estavam mais banidos; nenhum retornou.'});
        break;
      }
      for(const found of [...live].sort((a,b)=>b.index-a.index)){
        const [returned]=player.banished.splice(found.index,1);
        (game.players[Number(returned.ownerId)] || player).graveyard.push({...returned,faceDown:false});
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:6343408,cardName:link.card.name,
        message:'Miracle Dig: devolveu exatamente 3 monstros banidos ao Cemiterio.'});
      break;
    }
    case 'soul_release': {
      if(lonKycooPreventsGraveBanish(game,player.id)){game.log.push({message:'Kycoo impediu Soul Release de banir cartas de Cemiterios.'});break;}
      const refs = Array.isArray(target?.targets) ? target.targets : [];
      const chosen = refs.map(ref => resolveCardRef(game, ref));
      if (!chosen.length || chosen.some(found => !found || found.zone !== 'graveyard')) {
        game.log.push({ message: `${link.card.name}: uma das cartas escolhidas não estava mais em um Cemitério.` }); break;
      }
      chosen.sort((a, b) => Number(a.player.id) - Number(b.player.id) || b.index - a.index);
      let banished = 0;
      for (const found of chosen) {
        const [card] = found.player.graveyard.splice(found.index, 1);
        if (!card) continue;
        const owner = game.players[Number(card.ownerId)] || found.player;
        owner.banished.push({ ...card, faceDown: false }); banished++;
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: baniu ${banished} carta(s) dos Cemitérios.` });
      break;
    }
    case 'the_cheerful_coffin': {
      const refs = Array.isArray(target?.targets) ? target.targets : [];
      const chosen = refs.map(ref => resolveCardRef(game, ref));
      if (!chosen.length || chosen.some(found => !found || found.zone !== 'hand' || Number(found.player.id) !== Number(player.id) || !isMonster(found.card))) {
        game.log.push({ message: `${link.card.name}: uma das cartas escolhidas não era mais um monstro na mão.` }); break;
      }
      chosen.sort((a, b) => b.index - a.index);
      let discarded = 0;
      for (const found of chosen) {
        const [card] = player.hand.splice(found.index, 1);
        if (card) { moveCardToGraveyard(game, game.players[Number(card.ownerId)] || player, card, { ownerId: Number(card.ownerId ?? player.id) }); discarded++; }
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: descartou ${discarded} monstro(s) da mão para o Cemitério.` });
      break;
    }
    case 'robbin_goblin': {
      const slot = player.field.spells.findIndex(item => item?.instanceId === link.sourceCard.instanceId);
      if (slot >= 0) { player.field.spells[slot].faceDown = false; player.field.spells[slot].activated = true; player.field.spells[slot].continuous = true; }
      game.log.push({ message: `${link.card.name} foi ativada. Quando um monstro seu causar dano de batalha ao oponente, ele descartará 1 carta aleatória.` });
      break;
    }
    case 'spirit_elimination': {
      player.lonSpiritEliminationTurn=Number(game.turn);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:69832741,
        message:'Spirit Elimination: neste turno, banimentos de monstros do Cemitério usam monstros controlados no campo em seu lugar.'});
      break;
    }
    case 'bait_doll': {
      const hit=resolveCardRef(game,target);
      if(!hit || hit.zone!=='spell' || !hit.card.faceDown) {
        game.log.push({message:'Bait Doll: a carta baixada escolhida não está mais no campo.'});
        break;
      }
      const trap=hit.card,holder=hit.player,trapDef=getEffectDefinition(trap);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:7165085,
        message:`Bait Doll revelou ${trap.name}.`});
      if(!/trap/i.test(String(trap.type||'')))break; // Magia permanece face-down.
      if(!lonBaitDollEligible(game,holder,trap,trapDef,chain)) {
        sendFieldSpellToGraveyard(game,holder.id,hit.index,{destroyedByEffectControllerId:Number(player.id)});
        game.log.push({message:`Bait Doll: ${trap.name} foi destruída porque sua ativação não era legal.`});
        break;
      }
      const forced={controllerId:Number(holder.id),trapInstanceId:trap.instanceId,chain};
      if(trapDef.target!=='none') {
        const candidates=effectTargetCandidates(game,holder,trapDef).filter(row=>{
          const validate=validateTarget(game,row.ref,trapDef.target,holder.id);
          if(!validate.ok)return false;
          if(trapDef.key==='ring_of_destruction') {
            const rival=game.players[Number(opponentIdFor(game,holder.id))];
            const found=resolveCardRef(game,row.ref);
            return Boolean(found && Number(found.player.id)===Number(rival?.id) && !found.card.faceDown
              && Number(found.card.atk||0)<=Number(rival.lifePoints||0));
          }
          return true;
        });
        if(!candidates.length) {
          sendFieldSpellToGraveyard(game,holder.id,hit.index,{destroyedByEffectControllerId:Number(player.id)});
          game.log.push({message:`Bait Doll: ${trap.name} não encontrou um alvo legal e foi destruída.`});
          break;
        }
        game.pendingChoice={id:makeChoiceId(game,'lon-bait-target',candidates.length),type:'lon_bait_forced_target',
          playerId:Number(holder.id),sourceCard:{...trap},prompt:`Bait Doll forçou ${trap.name}: escolha um alvo para resolver a Armadilha.`,
          candidates,canDecline:false,...forced};
        break;
      }
      lonBaitDollResolveForcedTrap(game,forced);
      break;
    }
    case 'spiritualism': {
      const hit=resolveCardRef(game,target);
      if (!hit || !['spell','fieldSpell'].includes(hit.zone) || Number(hit.player.id)===Number(player.id)
        || !isSpellOrTrap(hit.card)) { game.log.push({message:'Spiritualism: o alvo já não está no campo.'}); break; }
      const originalName=hit.card.name;
      if (hit.zone==='spell') returnFieldSpellToHand(game,hit.player,hit.index);
      else {
        const removed=hit.player.field.fieldSpell;
        hit.player.field.fieldSpell=null;
        const originalOwner=game.players[Number(removed.ownerId)] || hit.player;
        const returned={...removed,faceDown:false,activated:false};
        delete returned.setTurn; delete returned.activationPending;
        originalOwner.hand.push(returned);
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:link.card.name,
        message:`Spiritualism devolveu ${originalName} à mão de seu dono (não pode ser negada).`});
      break;
    }
    case 'heavy_storm': {
      let destroyed = 0, protectedCount = 0;
      for (const id of game.playerOrder) {
        const owner = game.players[id];
        for (let slot = 0; slot < 5; slot++) {
          const card = owner.field.spells[slot];
          if (!card) continue;
          if (fakeTrapProtectsCard(context, owner.id, card)) { protectedCount++; continue; }
          if (sendFieldSpellToGraveyard(game, owner.id, slot, { destroyedByEffectControllerId: player.id })) destroyed++;
        }
        if (owner.field.fieldSpell && sendFieldZoneSpellToGraveyard(game, owner.id, { destroyedByEffectControllerId: player.id })) destroyed++;
      }
      game.log.push({ message: `${link.card.name}: destruiu ${destroyed} Magia(s)/Armadilha(s) no campo.${protectedCount ? ` Fake Trap protegeu ${protectedCount} Armadilha(s).` : ''}` });
      break;
    }
    case 'fissure':
    case 'smashing_ground': {
      const isFissure = def.key === 'fissure';
      const opponent = game.players[opponentIdFor(game, player.id)];
      const candidates = opponent.field.monsters.map((monster, slot) => ({ monster, slot }))
        .filter(item => item.monster && !item.monster.faceDown && !isPsvUmiMonsterSpellImmune(game, item.monster));
      if (!candidates.length) {
        game.log.push({ message: `${link.card.name}: o oponente não controla monstros válidos.` });
        break;
      }
      const stat = item => isFissure ? effectiveMonsterStats(game, item.monster).atk : effectiveMonsterStats(game, item.monster).def;
      const extremum = isFissure ? Math.min(...candidates.map(stat)) : Math.max(...candidates.map(stat));
      const tied = candidates.filter(item => stat(item) === extremum);
      if (tied.length > 1) {
        const choices = tied.map(item => ({ card: item.monster, ownerId: Number(opponent.id),
          ref: { ownerId: Number(opponent.id), zone: 'monster', slot: item.slot, instanceId: item.monster.instanceId } }));
        openEffectMultiChoice(game, player, link.card, def.key, choices,
          isFissure ? 'Há empate no menor ATK. Escolha qual monstro rival Fissura destruirá.' : 'Há empate na maior DEF. Escolha qual monstro rival Terremoto Devastador destruirá.',
          1, 1, isFissure ? 'fissure_target' : 'smashing_ground_target');
      } else {
        sendFieldMonsterToDestination(game, opponent.id, tied[0].slot, 'graveyard');
        game.log.push({ message: `${link.card.name}: destruiu ${tied[0].monster.name} (${isFissure ? 'menor ATK' : 'maior DEF'} do oponente).` });
      }
      break;
    }
    case 'rush_recklessly': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster' && !hit.card.faceDown) {
        hit.card.temporaryStatsUntilTurn = Number(game.turn);
        hit.card.psvSpellTemporaryAtkBonus = Number(hit.card.psvSpellTemporaryAtkBonus || 0) + 700;
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ${hit.card.name} ganhou 700 ATK até o fim do turno.` });
      } else game.log.push({ message: `${link.card.name}: o monstro escolhido não estava mais com a face para cima.` });
      break;
    }
    case 'chorus_of_sanctuary': {
      let affected = 0;
      for (const monster of player.field.monsters) {
        if (!monster || monster.faceDown || isPsvUmiMonsterSpellImmune(game, monster)) continue;
        monster.temporaryStatsUntilTurn = Number(game.turn);
        monster.psvSpellTemporaryDefBonus = Number(monster.psvSpellTemporaryDefBonus || 0) + 500;
        affected++;
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: aumentou a DEF de ${affected} monstro(s) seu(s) em 500 até o fim do turno.` });
      break;
    }
    case 'upstart_goblin': {
      drawPsvAware(game, player);
      const opponent = game.players[opponentIdFor(game, player.id)];
      gainLifePoints(game, opponent, 1000);
      game.log.push({ message: `${link.card.name}: ${player.username} comprou 1 carta e ${opponent.username} ganhou 1000 LP.` });
      break;
    }
    case 'confiscation': {
      const found = resolveCardRef(game, target);
      const opponent = game.players[Number(opponentIdFor(game, player.id))];
      if (!found || found.zone !== 'hand' || Number(found.player.id) !== Number(opponent?.id)) {
        game.log.push({ message: `${link.card.name}: a carta escolhida não está mais na mão do oponente; nenhum descarte foi realizado.` });
        break;
      }
      const [discarded] = found.list.splice(found.index, 1);
      if (discarded) {
        moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || opponent, discarded,
          { ownerId: Number(discarded.ownerId ?? opponent.id), effectControllerId: Number(player.id), fromZone: 'hand', byCardEffect: true });
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: uma carta da mão de ${opponent.username} foi descartada no Cemitério.` });
      }
      break;
    }
    case 'the_forceful_sentry': {
      const found = resolveCardRef(game, target);
      const opponent = game.players[Number(opponentIdFor(game, player.id))];
      if (!found || found.zone !== 'hand' || Number(found.player.id) !== Number(opponent?.id)) {
        game.log.push({ message: `${link.card.name}: a carta escolhida não está mais na mão do oponente; o Deck não foi alterado.` });
        break;
      }
      const [returned] = found.list.splice(found.index, 1);
      if (returned) {
        opponent.deck.push(returned);
        shuffle(opponent.deck);
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: uma carta da mão de ${opponent.username} foi devolvida ao Deck; o Deck foi embaralhado.` });
      }
      break;
    }
    case 'delinquent_duo': {
      const opponent = game.players[Number(opponentIdFor(game, player.id))];
      if (!opponent?.hand?.length) {
        game.log.push({ message: `${link.card.name}: ${opponent?.username || 'O oponente'} não tinha cartas na mão para descartar.` });
        break;
      }
      const randomIndex = Math.floor(Math.random() * opponent.hand.length);
      const [randomDiscard] = opponent.hand.splice(randomIndex, 1);
      if (randomDiscard) {
        moveCardToGraveyard(game, game.players[Number(randomDiscard.ownerId)] || opponent, randomDiscard,
          { ownerId: Number(randomDiscard.ownerId ?? opponent.id), effectControllerId: Number(player.id), fromZone: 'hand', byCardEffect: true });
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ${opponent.username} descartou 1 carta aleatória da mão.` });
      }
      if (opponent.hand.length) {
        const candidates = opponent.hand.map((item, index) => ({ card: item, ownerId: Number(opponent.id),
          ref: { ownerId: Number(opponent.id), zone: 'hand', index, ...(item.instanceId ? { instanceId: item.instanceId } : {}) } }));
        openEffectMultiChoice(game, opponent, link.card, def.key, candidates,
          'Delinquent Duo: escolha 1 carta da sua mão para descartar como segundo descarte.', 1, 1,
          'delinquent_duo_discard');
      } else {
        game.log.push({ message: `${link.card.name}: ${opponent.username} não tinha outra carta na mão para o segundo descarte.` });
      }
      break;
    }
    case 'chain_energy': {
      let slot = player.field.spells.findIndex(item => item?.instanceId === link.sourceCard?.instanceId);
      // No servidor ao vivo, a Magia é exibida na Zona S/T durante a corrente.
      // Nos testes diretos do motor não há prévia: coloque a Magia Contínua na
      // primeira zona livre durante a resolução para que ela não desapareça.
      if (slot < 0 && link.sourceZone === 'hand') {
        slot = player.field.spells.findIndex(item => item === null);
        if (slot >= 0) {
          player.field.spells[slot] = { ...link.card, ownerId: Number(link.card.ownerId ?? player.id),
            faceDown: false, activated: true, continuous: true };
          link.sourceAlreadyMoved = true;
        }
      }
      if (slot >= 0) {
        const continuous = player.field.spells[slot];
        continuous.faceDown = false;
        continuous.activated = true;
        continuous.continuous = true;
        delete continuous.activationPending;
        link.sourceAlreadyMoved = true;
      } else {
        link.continuousFailed = true;
        game.log.push({ message: `${link.card.name}: não havia Zona de Magias/Armadilhas livre para permanecer ativa.` });
        break;
      }
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: cada duelista deverá pagar 500 LP por cada carta Invocada Normalmente, Invocada por Invocação-Especial, Baixada ou ativada a partir da própria mão enquanto esta Magia permanecer ativa.` });
      break;
    }
    case 'darkness_approaches': {
      if (isPsvLightInterventionActive(game)) { game.log.push({ message: 'Light of Intervention impediu virar o monstro para baixo.' }); break; }
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster' && isMonster(hit.card) && !hit.card.faceDown
        && Number(hit.card.lonAquaLockedTurn) !== Number(game.turn)
        && !isMonsterBlockedBySpellbindingCircle(game, hit.card)) {
        hit.card.position = 'defense';
        hit.card.faceDown = true;
        delete hit.card.psvInvitationTargetInstanceId;
        delete hit.card.guardianDamageEffectUsed;
        delete hit.card.effectUsedTurn;
        clearMetalRaidersFieldBonuses(hit.card);
        resetPumpkingProgressIfNoCastle(game);
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ${hit.card.name} foi mudado para Posição de Defesa com a face para baixo.` });
      } else game.log.push({ message: `${link.card.name}: o monstro não pôde mudar para Defesa com a face para baixo.` });
      break;
    }
    case 'eternal_rest': {
      const equippedMonsterIds = new Set();
      for (const controllerId of game.playerOrder) {
        const controller = game.players[controllerId];
        for (const equip of controller.field.spells) {
          if (!equip || equip.faceDown || !equip.activated || !equip.equippedToInstanceId) continue;
          const attached = findMonsterByInstanceId(game, equip.equippedToInstanceId);
          if (attached) equippedMonsterIds.add(attached.card.instanceId);
        }
      }
      const destructionTargets = [];
      for (const controllerId of game.playerOrder) {
        const controller = game.players[controllerId];
        for (let slot = 0; slot < controller.field.monsters.length; slot++) {
          const monster = controller.field.monsters[slot];
          if (monster && equippedMonsterIds.has(monster.instanceId)) destructionTargets.push({ playerId: Number(controller.id), slot });
        }
      }
      const destroyed = sendFieldMonstersToDestinationAsBatch(game, destructionTargets, 'graveyard');
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: destruiu ${destroyed} monstro(s) que estavam equipados com Cards de Equipamento.` });
      break;
    }
    case 'collected_power': {
      const chosen = resolveCardRef(game, target);
      const targetMonster = chosen && chosen.zone === 'monster' && !chosen.card.faceDown ? chosen.card : null;
      const sourceEquips = getLonEquipCards(game);
      let moved = 0, destroyed = 0;
      for (const { instanceId } of sourceEquips) {
        const found = findLonEquipById(game, instanceId);
        if (!found) continue;
        const equip = found.card;
        const equipDef = getEffectDefinition(equip);
        if (targetMonster && equip.equippedToInstanceId === targetMonster.instanceId) { moved++; continue; }
        const liveChosen = targetMonster && findMonsterByInstanceId(game, targetMonster.instanceId);
        if (!liveChosen || liveChosen.card.faceDown || !canLonEquipTransfer(game, found, liveChosen)) {
          if (sendFieldSpellToGraveyard(game, found.player.id, found.slot, {destroyedByEffectControllerId:Number(player.id)})) destroyed++;
          continue;
        }
        if (equipDef?.key === 'snatch_steal') {
          const released = returnSnatchStealMonster(game, equip);
          const newOwner = game.players[Number(found.player.id)];
          const newTarget = findMonsterByInstanceId(game, liveChosen.card.instanceId);
          const open = newOwner && firstPsvFreeZone(game, newOwner);
          if (!released || !newTarget || !newOwner || Number(newTarget.player.id) === Number(newOwner.id) || open < 0) {
            const current = findLonEquipById(game, instanceId);
            if (current && sendFieldSpellToGraveyard(game, current.player.id, current.slot)) destroyed++;
            continue;
          }
          const originalPlayer = newTarget.player;
          const originalSlot = newTarget.slot;
          const stolen = {...newTarget.card, faceDown:false,
            snatchStealOriginalControllerId:Number(originalPlayer.id), snatchStealOriginalSlot:Number(originalSlot),
            snatchStealControllerId:Number(newOwner.id), snatchStealEquipInstanceId:equip.instanceId};
          originalPlayer.field.monsters[originalSlot] = null;
          newOwner.field.monsters[open] = stolen;
          equip.equippedToInstanceId = stolen.instanceId;
          equip.snatchStealOriginalControllerId = Number(originalPlayer.id);
          queueSpellRulerControlShiftTrigger(game, stolen, originalPlayer, newOwner);
        } else {
          equip.equippedToInstanceId = liveChosen.card.instanceId;
          if (equipDef?.key === 'ekibyo_drakmord') resetLonEkibyoTimer(game, equip, liveChosen.card);
          if (equipDef?.key === 'germ_infection' || equipDef?.key === 'stim_pack') {
            delete equip.standbyAtkLoss; delete equip.lastStandbyLossTurn;
          }
          triggerGearfriedEquipDestruction(game, liveChosen.card.instanceId);
        }
        moved++;
      }
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(link.card.id),cardName:link.card.name,
        message:`Collected Power: ${moved} Equipamento(s) redirecionado(s); ${destroyed} Equipamento(s) incompatível(is) destruído(s).`});
      break;
    }
    case 'tailor_of_the_fickle': {
      const equipFound = resolveCardRef(game, link.equipCardRef);
      const newTarget = resolveCardRef(game, target);
      const legalTargets = tailorEquipTargetCandidates(game, equipFound);
      const chosenIsLegal = Boolean(newTarget && newTarget.zone === 'monster'
        && legalTargets.some(candidate => candidate.ref?.instanceId
          ? candidate.ref.instanceId === newTarget.card.instanceId
          : candidate.card?.instanceId === newTarget.card.instanceId));
      if (!equipFound || equipFound.zone !== 'spell' || !equipFound.card || equipFound.card.faceDown
        || !equipFound.card.activated || !equipFound.card.equippedToInstanceId || !getEffectDefinition(equipFound.card)?.equip
        || !chosenIsLegal) {
        game.log.push({ message: `${link.card.name}: o Equipamento ou o novo alvo deixou de ser válido; o Equipamento permaneceu como estava.` });
        break;
      }
      const equipCard = equipFound.card;
      const equipDef = getEffectDefinition(equipCard);
      const oldTargetInstanceId = equipCard.equippedToInstanceId;
      if (equipDef?.key === 'snatch_steal') {
        // Ao mover Snatch Steal, primeiro devolve o monstro anterior e depois
        // transfere o novo alvo para o controlador atual do Equipamento.
        const returned = returnSnatchStealMonster(game, equipCard);
        if (!returned) {
          game.log.push({ message: `${link.card.name}: o Snatch Steal não pôde mudar de alvo porque o vínculo anterior não era mais válido.` });
          break;
        }
        const freshTarget = findMonsterByInstanceId(game, newTarget.card.instanceId);
        const freeSlot = firstPsvFreeZone(game, equipFound.player);
        if (!freshTarget || Number(freshTarget.player.id) === Number(equipFound.player.id) || freeSlot < 0) {
          game.log.push({ message: `${link.card.name}: não havia uma zona válida para transferir o novo monstro; Snatch Steal perdeu o vínculo anterior.` });
          delete equipCard.equippedToInstanceId;
          break;
        }
        const originalController = freshTarget.player;
        const originalSlot = freshTarget.slot;
        const stolen = { ...freshTarget.card, faceDown: false,
          snatchStealOriginalControllerId: Number(originalController.id),
          snatchStealOriginalSlot: Number(originalSlot),
          snatchStealControllerId: Number(equipFound.player.id),
          snatchStealEquipInstanceId: equipCard.instanceId };
        originalController.field.monsters[originalSlot] = null;
        equipFound.player.field.monsters[freeSlot] = stolen;
        queueSpellRulerControlShiftTrigger(game, stolen, originalController, equipFound.player);
        equipCard.equippedToInstanceId = stolen.instanceId;
        equipCard.snatchStealOriginalControllerId = Number(originalController.id);
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: transferiu ${equipCard.name} de ${oldTargetInstanceId} para ${stolen.name}; o controle foi atualizado pelo efeito do Equipamento.` });
      } else {
        equipCard.equippedToInstanceId = newTarget.card.instanceId;
        if (equipDef?.key === 'ekibyo_drakmord') resetLonEkibyoTimer(game, equipCard, newTarget.card);
        triggerGearfriedEquipDestruction(game, newTarget.card.instanceId);
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: transferiu ${equipCard.name} para ${newTarget.card.name}.` });
      }
      break;
    }
    case 'fairys_hand_mirror': {
      const originalLink = chain.links.find(candidate => candidate.id === link.fairyRespondsToLinkId);
      const originalDef = effectByKey(originalLink?.effectKey);
      const legalTargets = originalLink ? fairyHandMirrorTargetCandidates(game, player.id, originalLink) : [];
      const newTarget = resolveCardRef(game, target);
      const chosenIsLegal = Boolean(newTarget && newTarget.zone === 'monster'
        && legalTargets.some(candidate => candidate.ref?.instanceId
          ? candidate.ref.instanceId === newTarget.card.instanceId
          : candidate.card?.instanceId === newTarget.card.instanceId));
      if (!originalLink || Number(originalLink.playerId) === Number(player.id) || originalDef?.kind !== 'spell'
        || !chosenIsLegal || !originalLink.target || Array.isArray(originalLink.target?.targets)) {
        game.log.push({ message: `${link.card.name}: não havia uma Magia adversária com exatamente um alvo-monstro válido para redirecionar.` });
        break;
      }
      originalLink.target = { ...target };
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: redirecionou ${originalLink.card.name} para ${newTarget.card.name}.` });
      break;
    }
    case 'spellbinding_circle': {
      const hit = resolveCardRef(game, target);
      const trap = player.field.spells.find(item => item?.instanceId === link.sourceCard?.instanceId);
      if (!trap || !hit || hit.zone !== 'monster' || Number(hit.player.id) === Number(player.id)
        || !isMonster(hit.card) || hit.card.faceDown) {
        link.continuousFailed = true;
        game.log.push({ message: `${link.card.name}: o monstro-alvo deixou de ser válido; a Armadilha foi enviada ao Cemitério.` });
        break;
      }
      trap.faceDown = false;
      trap.activated = true;
      trap.continuous = true;
      trap.linkedMonsterInstanceId = hit.card.instanceId;
      link.sourceAlreadyMoved = true;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
        message: `${link.card.name}: prendeu ${hit.card.name}; ele não poderá atacar nem mudar sua posição de batalha.` });
      break;
    }
    case 'book_of_moon': {
      if (isPsvLightInterventionActive(game)) { game.log.push({ message: 'Light of Intervention impediu virar o monstro para baixo.' }); break; }
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster' && Number(hit.card.lonAquaLockedTurn) === Number(game.turn)) {
        game.log.push({message:'Aqua Spirit impede alterar a posição deste monstro neste turno.'});
        break;
      }
      if (hit?.zone === 'monster' && isMonsterBlockedBySpellbindingCircle(game, hit.card)) {
        game.log.push({ message: `Spellbinding Circle impede ${hit.card.name} de mudar sua posição de batalha.` });
      } else if (hit?.zone === 'monster' && !hit.card.faceDown) {
        hit.card.position = 'defense'; hit.card.faceDown = true; delete hit.card.psvInvitationTargetInstanceId; delete hit.card.guardianDamageEffectUsed; delete hit.card.effectUsedTurn;
        clearMetalRaidersFieldBonuses(hit.card);
        resetPumpkingProgressIfNoCastle(game);
        game.log.push({ message: `${link.card.name}: um monstro foi virado para baixo em Defesa.` });
      } else game.log.push({ message: `${link.card.name}: o alvo não pôde ser virado para baixo.` });
      break;
    }
    case 'giant_trunade': {
      let returned = 0;
      for (const id of game.playerOrder) {
        const field = game.players[id].field.spells;
        for (let slot = 0; slot < field.length; slot++) {
          const item = field[slot];
          if (!item || item.instanceId === link.sourceCard?.instanceId) continue;
          returnFieldSpellToHand(game, game.players[id], slot);
          returned++;
        }
        const fieldSpell = game.players[id].field.fieldSpell;
        if (fieldSpell && fieldSpell.instanceId !== link.sourceCard?.instanceId) {
          const controller = game.players[id];
          controller.field.fieldSpell = null;
          const owner = game.players[Number(fieldSpell.ownerId)] || controller;
          const returnedCard = { ...fieldSpell, faceDown: false, activated: false };
          for (const key of ['setTurn', 'equippedToInstanceId', 'equippedByInstanceId', 'linkedMonsterInstanceId', 'revivedByTrapInstanceId']) delete returnedCard[key];
          owner.hand.push(returnedCard);
          returned++;
        }
      }
      game.log.push({ message: `${link.card.name}: ${returned} Magia(s)/Armadilha(s) voltaram para as mãos.` });
      break;
    }
    case 'backup_soldier': {
      if (player.graveyard.filter(isMonster).length < 5) break;
      const candidates = player.graveyard.map((card, index) => ({card, index}))
        .filter(entry => isMonster(entry.card) && !/effect monster|flip effect monster/i.test(String(entry.card.type || '')) && Number(entry.card.atk || 0) <= 1500)
        .map(({card,index}) => ({card,ownerId:Number(player.id),ref:{ownerId:Number(player.id),zone:'graveyard',index,...(card.instanceId ? {instanceId:card.instanceId}: {})}}));
      if (candidates.length) openEffectMultiChoice(game, player, link.card, 'backup_soldier', candidates,
        'Backup Soldier: escolha de 1 a 3 monstros sem efeito com ATK de até 1500 para recuperar.', 1, Math.min(3,candidates.length), 'backup_soldier');
      break;
    }
    case 'monster_recovery': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || Number(hit.player.id) !== Number(player.id)
          || Number(hit.card.ownerId ?? player.id) !== Number(player.id)
          || player.hand.some(item => Number(item.ownerId ?? player.id) !== Number(player.id))) {
        game.log.push({message:'Monster Recovery: o alvo saiu do campo ou a mão tem cartas de outro duelista; nenhum card foi devolvido.'});
        break;
      }
      const slot = hit.index;
      // Saída para o Deck não é destruição, descarte nem envio ao Cemitério.
      const returnedMonster = { ...hit.card, ownerId:Number(player.id) };
      sendFieldMonsterToDestination(game, player.id, slot, 'deck', {destroyed:false});
      const returnedCount = player.hand.length;
      player.deck.push(...player.hand.splice(0));
      shuffle(player.deck);
      const drawnCount = drawPsvAware(game, player, returnedCount);
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:Number(link.card.id),cardName:link.card.name,
        message:`Monster Recovery: ${returnedMonster.name} e ${returnedCount} carta(s) da mão foram embaralhadas no Deck; ${drawnCount} carta(s) comprada(s).`});
      break;
    }
    case 'dark_factory_mass_production': {
      const candidates = player.graveyard.map((card, index) => ({ card, index })).filter(entry => normalMonster(entry.card)).map(({ card, index }) => ({
        card, ownerId: Number(player.id), ref: { ownerId: Number(player.id), zone: 'graveyard', index, instanceId: card.instanceId }
      }));
      if (!openEffectMultiChoice(game, player, link.card, 'dark_factory_mass_production', candidates,
        'Escolha 2 Monstros Normais do seu Cemitério para adicionar à mão.', 2, 2, 'dark_factory_mass_production')) {
        game.log.push({ message: `${link.card.name}: não havia 2 Monstros Normais válidos no Cemitério.` });
      }
      break;
    }
    case 'gust':
    case 'driving_snow': {
      const hit = resolveCardRef(game, target);
      if (hit && (hit.zone === 'spell' || hit.zone === 'fieldSpell') && isSpellOrTrap(hit.card)) {
        const opts = { destroyedByEffectControllerId: Number(player.id) };
        if (hit.zone === 'spell') sendFieldSpellToGraveyard(game, hit.player.id, hit.index, opts);
        else sendFieldZoneSpellToGraveyard(game, hit.player.id, opts);
        game.log.push({ message: `${link.card.name}: destruiu 1 Magia/Armadilha no campo.` });
      } else game.log.push({ message: `${link.card.name}: o alvo não está mais no campo.` });
      break;
    }
    case 'dust_tornado': {
      const hit = resolveCardRef(game, target);
      let destroyed = false;
      const rivalId = opponentIdFor(game, player.id);
      if ((hit?.zone === 'spell' || hit?.zone === 'fieldSpell') && Number(hit.player.id) === Number(rivalId) && isSpellOrTrap(hit.card)) {
        if (hit.zone === 'spell' && fakeTrapProtectsCard(context, hit.player.id, hit.card)) {
          game.log.push({ message: `${link.card.name}: a Armadilha alvo foi protegida por Fake Trap e permaneceu no campo.` });
        } else {
          if (hit.zone === 'fieldSpell') sendFieldZoneSpellToGraveyard(game, hit.player.id, { destroyedByEffectControllerId: player.id });
          else sendFieldSpellToGraveyard(game, hit.player.id, hit.index, { destroyedByEffectControllerId: player.id });
          destroyed = true;
          game.log.push({ message: `${link.card.name} destruiu uma Magia/Armadilha controlada pelo oponente.` });
        }
      } else game.log.push({ message: `${link.card.name}: o alvo já não era uma Magia/Armadilha válida do oponente.` });
      if (destroyed) {
        const candidates = player.hand.map((card, index) => ({ card, index }))
          .filter(entry => isSpellOrTrap(entry.card) && !isFieldSpellCard(entry.card))
          .map(({ card, index }) => ({ card, ownerId: Number(player.id), ref: { ownerId: Number(player.id), zone: 'hand', index, ...(card.instanceId ? { instanceId: card.instanceId } : {}) } }));
        const sourceWillFreeZone = link.sourceZone === 'spell' && player.field.spells.some(item => item?.instanceId === link.sourceCard?.instanceId);
        const hasSpellZoneAfterResolution = player.field.spells.some(item => item === null) || sourceWillFreeZone;
        if (candidates.length && hasSpellZoneAfterResolution) {
          openEffectMultiChoice(game, player, link.card, 'dust_tornado', candidates,
            'Opcional: escolha 1 Magia/Armadilha da sua mão para Baixar, ou confirme sem escolher.', 0, 1, 'dust_tornado_set');
        }
      }
      break;
    }
    case 'torrential_tribute': {
      const targets = [];
      for (const id of game.playerOrder) for (let slot = 0; slot < 5; slot++) {
        if (game.players[id].field.monsters[slot]) targets.push({ playerId: Number(id), slot });
      }
      const destroyed = sendFieldMonstersToDestinationAsBatch(game, targets, 'graveyard');
      game.log.push({ message: `${link.card.name}: ${destroyed} monstro(s) foram destruídos.` });
      break;
    }
    case 'ring_of_destruction': {
      const hit = resolveCardRef(game, target);
      const rival = game.players[opponentIdFor(game, player.id)];
      const eligible = Number(game.activePlayerId) !== Number(player.id) && hit?.zone === 'monster'
        && Number(hit.player.id) === Number(rival?.id) && !hit.card.faceDown
        && Number(hit.card.atk || 0) <= Number(rival?.lifePoints || 0);
      if (eligible) {
        const damage = Math.max(0, Number(hit.card.atk || 0));
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
        player.lifePoints -= damage;
        rival.lifePoints -= damage;
        game.log.push({ message: `${link.card.name}: destruiu o monstro rival e causou ${damage} de dano aos dois duelistas.` });
        finishIfLifePointsReachedZero(game);
      } else game.log.push({ message: `${link.card.name}: o alvo não atendia às condições de ativação (turno rival, monstro com a face para cima e ATK não superior aos LP do oponente).` });
      break;
    }
    case 'card_destruction': {
      const drawShortages = [];
      const discardCounts = new Map();
      // Descarte simultâneo: primeiro esvazia as mãos dos dois jogadores; só depois
      // cada jogador compra a quantidade que efetivamente descartou.
      for (const id of game.playerOrder) {
        const affected = game.players[id];
        const discarded = affected.hand.splice(0);
        discardCounts.set(Number(id), discarded.length);
        for (const discardedCard of discarded) moveCardToGraveyard(game, affected, discardedCard, {
          effectControllerId: Number(affected.id) === Number(player.id) ? null : Number(player.id),
          fromZone: 'hand', byCardEffect: Number(affected.id) !== Number(player.id)
        });
      }
      for (const id of game.playerOrder) {
        const affected = game.players[id];
        const count = discardCounts.get(Number(id)) || 0;
        const drawn = drawPsvAware(game, affected, count);
        if (drawn < count) drawShortages.push({ player: affected, required: count, drawn });
        game.log.push({ message: `${affected.username}: descartou ${count} carta(s) e comprou ${drawn}.` });
      }
      // Não permita que um efeito deixe o duelo ativo quando um jogador não conseguiu
      // cumprir uma compra obrigatória. Ambos incapazes simultaneamente resultam em empate.
      if (drawShortages.length > 1) {
        finishGame(game, null, 'Empate: ambos os jogadores não tinham cartas suficientes para resolver Destruição de Cartas.');
      } else if (drawShortages.length === 1) {
        const loser = drawShortages[0].player;
        const winnerId = opponentIdFor(game, loser.id);
        finishGame(game, winnerId, `${loser.username} perdeu: não havia cartas suficientes no Deck para comprar ${drawShortages[0].required} carta(s) por Destruição de Cartas.`);
      }
      break;
    }
    case 'scapegoat': {
      const free = player.field.monsters.map((card,slot) => card === null && !isPsvMonsterZoneBlocked(game,player.id,slot) ? slot : -1).filter(slot=>slot>=0);
      if (free.length < 4 || player.joeySummonedThisTurn) {
        game.log.push({message:`Scapegoat: não foi possível Invocar quatro Fichas de Ovelha (zonas insuficientes ou Invocação anterior neste turno).`});
        break;
      }
      for (let i=0;i<4;i++) {
        player.field.monsters[free[i]] = {id:0,name:'Sheep Token',type:'Token Monster',race:'Beast',attribute:'EARTH',level:1,
          atk:0,def:0,isToken:true,ownerId:Number(player.id),instanceId:makeChoiceId(game,'sheep-token',i),
          faceDown:false,position:'defense',summonedThisTurn:true,specialSummonedThisTurn:true,
          positionChangedThisTurn:false,hasAttacked:false,summonMethod:'special',
          imageUrl:'https://images.ygoprodeck.com/images/cards/73915051.jpg'};
      }
      player.joeyScapegoatLockTurn=Number(game.turn);
      player.joeySummonedThisTurn=true;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:'Scapegoat',
        message:`Scapegoat: ${player.username} Invocou 4 Fichas de Ovelha em Defesa; não poderá Invocar outros monstros neste turno.`});
      break;
    }
    case 'graceful_charity': {
      const drawn = drawPsvAware(game, player, 3);
      const candidates = player.hand.map((card, index) => ({ card, ownerId: Number(player.id), ref: { ownerId: Number(player.id), zone: 'hand', index, instanceId: card.instanceId } }));
      if (candidates.length >= 2) {
        openEffectMultiChoice(game, player, link.card, 'graceful_charity', candidates,
          'Escolha 2 cartas da sua mão para descartar.', 2, 2, 'graceful_charity_discard');
        game.log.push({ message: `${link.card.name}: comprou ${drawn} carta(s); escolha 2 cartas da mão para descartar.` });
      } else game.log.push({ message: `${link.card.name}: comprou ${drawn} carta(s), mas não havia 2 cartas para descartar.` });
      break;
    }
    case 'offerings_to_the_doomed': {
      const hit = resolveCardRef(game, target);
      // O texto oficial usa "also": pular a próxima Compra independe
      // de o alvo ainda estar presente quando a Corrente resolver.
      player.psvSkipNextDraw = true;
      if (hit?.zone === 'monster' && !hit.card.faceDown) {
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard', {destroyed:true});
        game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:19230407,cardName:link.card.name,
          message:`${link.card.name}: destruiu ${hit.card.name}; ${player.username} pulará a próxima Fase de Compra.`});
      } else game.log.push({message:`${link.card.name}: alvo ausente na resolução; ${player.username} ainda pulará a próxima Fase de Compra.`});
      break;
    }
    case 'tribute_to_the_doomed': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster') sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
      game.log.push({ message: `${link.card.name}: resolveu o descarte escolhido como custo e tentou destruir o monstro-alvo.` });
      break;
    }
    case 'thousand_eyes_restrict':
    case 'relinquished': {
      const sourceMonster = player.field.monsters.find(monster => monster && monster.instanceId === link.sourceCard?.instanceId && !monster.faceDown);
      const hit = resolveCardRef(game, target);
      const freeSlot = player.field.spells.findIndex(item => item === null);
      const alreadyEquipped = sourceMonster && findRelinquishedEquip(game, sourceMonster);
      if (!sourceMonster || !hit || hit.zone !== 'monster' || Number(hit.player.id) === Number(player.id)
        || freeSlot < 0 || alreadyEquipped || !isMonster(hit.card) || isDragonProtectedByLordOfD(game, hit.card, player.id)) {
        game.log.push({ message: `${link.card.name}: o alvo deixou de ser válido, não há Zona de Magias/Armadilhas livre ou esta carta já possui um monstro equipado; nada foi equipado.` });
        break;
      }
      // Usar os atributos originais impressos na carta, nunca o ATK/DEF
      // efetivo (que inclui Magias de Campo, Equipamentos e bônus temporários).
      const absorbed = hit.card;
      const copiedAtk = Math.max(0, Number(absorbed.atk ?? 0));
      const copiedDef = Math.max(0, Number(absorbed.def ?? 0));
      // Um monstro que já possua Equipamentos perde esses vínculos ao sair do campo.
      removeEquipsForMonster(game, absorbed.instanceId);
      hit.player.field.monsters[hit.index] = null;
      const equip = { ...absorbed, ownerId: Number(absorbed.ownerId ?? hit.player.id), faceDown: false,
        activated: true, continuous: true, isEquipSpell: true, relinquishedEquip: true,
        equippedToInstanceId: sourceMonster.instanceId,
        relinquishedCopiedAtk: copiedAtk, relinquishedCopiedDef: copiedDef };
      for (const key of ['position', 'hasAttacked', 'positionChangedThisTurn', 'summonedThisTurn', 'specialSummonedThisTurn',
        'summonMethod', 'properlySummoned', 'effectUsedTurn', 'guardianDamageEffectUsed', 'temporaryAtkBonus',
        'temporaryDefBonus', 'temporaryStatsUntilTurn', 'controlOriginalControllerId', 'controlOriginalSlot',
        'controlExpiresAtTurn', 'controlExpiresPlayerId']) delete equip[key];
      player.field.spells[freeSlot] = equip;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(sourceMonster.id), cardName: sourceMonster.name,
        message: `${sourceMonster.name}: equipou ${absorbed.name} como Magia de Equipamento, copiando ATK/DEF originais ${equip.relinquishedCopiedAtk}/${equip.relinquishedCopiedDef}.` });
      break;
    }
    case 'change_of_heart': {
      const hit = resolveCardRef(game, target);
      const zone = firstPsvFreeZone(game, player);
      if (!hit || hit.zone !== 'monster' || Number(hit.player.id) === Number(player.id) || zone < 0) {
        game.log.push({ message: `${link.card.name}: o controle não pôde ser alterado porque o alvo ou a Zona de Monstros não estava disponível.` });
        break;
      }
      const stolen = hit.player.field.monsters[hit.index];
      hit.player.field.monsters[hit.index] = null;
      const movedMonster = { ...stolen,
        // Controle muda no turno atual: marcadores deixados pelo controlador anterior
        // não podem bloquear o ataque nem a mudança de posição do monstro roubado.
        hasAttacked: false, positionChangedThisTurn: false, summonedThisTurn: false,
        controlOriginalControllerId: Number(hit.player.id), controlOriginalSlot: hit.index,
        controlExpiresAtTurn: Number(game.turn), controlExpiresPlayerId: Number(player.id) };
      player.field.monsters[zone] = movedMonster;
      queueSpellRulerControlShiftTrigger(game, movedMonster, hit.player, player);
      const stolenLabel = stolen.faceDown ? 'um monstro colocado do oponente' : stolen.name;
      game.log.push({ message: `${link.card.name}: ${player.username} assumiu o controle de ${stolenLabel} até o fim do turno.` });
      break;
    }
    case 'soul_exchange': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || Number(hit.player.id) === Number(player.id)) {
        game.log.push({ message: `${link.card.name}: o monstro do oponente não estava mais disponível.` });
        break;
      }
      player.soulExchangeTarget = { ownerId: Number(hit.player.id), slot: hit.index, instanceId: hit.card.instanceId };
      player.soulExchangeTurn = Number(game.turn);
      player.cannotBattleTurn = Number(game.turn);
      // Soul Exchange may target a face-down monster; do not expose its identity in the public duel log.
      const targetLabel = hit.card.faceDown ? 'um monstro colocado do oponente' : hit.card.name;
      game.log.push({ message: `${link.card.name}: ${targetLabel} pode ser usado como um tributo neste turno; ${player.username} não poderá entrar na Fase de Batalha.` });
      break;
    }
    case 'de_spell': {
      const hit = resolveCardRef(game, target);
      if (!hit || !['spell', 'fieldSpell'].includes(hit.zone) || !(hit.card.faceDown || isSpellCardOnly(hit.card))) {
        game.log.push({ message: `${link.card.name}: o alvo não era uma Magia com a face para cima nem uma Magia/Armadilha colocada.` });
        break;
      }
      const wasSet = Boolean(hit.card.faceDown);
      const targetName = hit.card.name;
      if (wasSet) {
        hit.card.faceDown = false;
        game.log.push({ message: `${link.card.name}: revelou a carta colocada ${targetName}.` });
      }
      if (isSpellCardOnly(hit.card)) {
        if (hit.zone === 'fieldSpell') sendFieldZoneSpellToGraveyard(game, hit.player.id, { destroyedByEffectControllerId: player.id });
        else sendFieldSpellToGraveyard(game, hit.player.id, hit.index, { destroyedByEffectControllerId: player.id });
        game.log.push({ message: `${link.card.name}: destruiu a Magia ${targetName}.` });
      } else {
        // A armadilha alvo é revelada pela resolução e retorna à posição colocada.
        hit.card.faceDown = true;
        game.log.push({ message: `${link.card.name}: o alvo era uma Armadilha; ela permanece colocada com a face para baixo.` });
      }
      break;
    }
    case 'dian_keto_cure_master': {
      gainLifePoints(game, player, 1000);
      game.log.push({ message: `${link.card.name}: ${player.username} recuperou 1000 pontos de vida.` });
      break;
    }
    case 'last_will': {
      player.lastWillActiveTurn = Number(game.turn);
      player.lastWillSourceCard = { id: Number(link.card.id), name: link.card.name, imageUrl: link.card.imageUrl || null };
      game.log.push({ message: `${link.card.name}: se um monstro que você controlava já foi enviado ao seu Cemitério neste turno, ou for enviado daqui até o fim do turno, você poderá Invocar por Invocação-Especial do Deck um monstro com até 1500 ATK uma vez.` });
      if (Number(player.lastMonsterSentToGraveyardTurn) === Number(game.turn) && player.lastMonsterSentToGraveyardCard) {
        queueLastWillTrigger(game, player, player.lastMonsterSentToGraveyardCard);
      }
      break;
    }
    case 'castle_walls': case 'reinforcements_trap': case 'snake_fang': case 'the_reliable_guardian': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || hit.card.faceDown) {
        game.log.push({ message: `${link.card.name}: o monstro não estava mais disponível com a face para cima.` });
        break;
      }
      if (def.key === 'castle_walls') hit.card.temporaryDefBonus = Number(hit.card.temporaryDefBonus || 0) + 500;
      else if (def.key === 'reinforcements_trap') hit.card.temporaryAtkBonus = Number(hit.card.temporaryAtkBonus || 0) + 500;
      else if (def.key === 'snake_fang') hit.card.psvSpellTemporaryDefBonus = Number(hit.card.psvSpellTemporaryDefBonus || 0) - 500;
      else hit.card.psvSpellTemporaryDefBonus = Number(hit.card.psvSpellTemporaryDefBonus || 0) + 700;
      hit.card.temporaryStatsUntilTurn = Number(game.turn);
      const change = def.key === 'reinforcements_trap' ? '+500 ATK'
        : def.key === 'snake_fang' ? '-500 DEF'
          : def.key === 'the_reliable_guardian' ? '+700 DEF' : '+500 DEF';
      game.log.push({ message: `${link.card.name}: ${hit.card.name} recebeu ${change} até o fim do turno.` });
      break;
    }
    case 'reverse_trap': {
      game.reverseStatChangesTurn = Number(game.turn);
      game.log.push({ message: `${link.card.name}: todos os modificadores de ATK/DEF por efeitos de cartas foram invertidos até o fim do turno.` });
      break;
    }
    case 'waboku': {
      player.wabokuUntilTurn = Number(game.turn);
      game.log.push({ message: `${link.card.name}: ${player.username} não receberá dano de batalha e seus monstros não serão destruídos por batalha neste turno.` });
      break;
    }
    case 'ultimate_offering': {
      const slot = player.field.spells.findIndex(item => item?.instanceId === link.card.instanceId);
      if (slot >= 0) {
        player.field.spells[slot].faceDown = false;
        player.field.spells[slot].activated = true;
        player.field.spells[slot].continuous = true;
        game.log.push({ message: `${link.card.name} foi ativada. Invocações Normais/Colocações adicionais custam 500 LP cada.` });
        if (link.ultimateOfferingPaidAtActivation && game.phase === 'BATTLE' && Number(game.activePlayerId) !== Number(player.id)
          && hasLegalOfferingSummon(game, player)) {
          game.pendingOfferingSummon = { playerId: Number(player.id), sourceInstanceId: link.card.instanceId,
            sourceCard: { id: link.card.id, name: link.card.name, imageUrl: link.card.imageUrl || null }, turn: Number(game.turn) };
          game.log.push({ message: `${player.username} deve escolher agora o monstro para Oferta Suprema; o duelo aguarda sua seleção.` });
        }
      } else {
        link.continuousFailed = true;
        game.log.push({ message: `${link.card.name}: a Armadilha não permaneceu no campo e não pode conceder Invocações adicionais.` });
      }
      break;
    }
    case 'wall_of_illusion': case 'the_stern_mystic': {
      game.log.push({ message: `${link.card.name}: este efeito é resolvido pelo gatilho correspondente do monstro.` });
      break;
    }
    case 'final_flame': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      opponent.lifePoints -= 600;
      game.log.push({ message: `${link.card.name}: ${opponent.username} recebeu 600 pontos de dano.` });
      break;
    }
    case 'barrel_dragon': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || Number(hit.player.id) === Number(player.id)) {
        game.log.push({ message: `${link.card.name}: o monstro-alvo não estava mais disponível.` });
        break;
      }
      const tosses = Array.from({ length: 3 }, () => Math.random() < 0.5);
      const heads = tosses.filter(Boolean).length;
      if (heads >= 2) {
        sendFieldMonsterToDestination(game, hit.player.id, hit.index, 'graveyard');
        game.log.push({ message: `${link.card.name}: ${heads} cara(s) em 3 lançamentos; destruiu ${hit.card.faceDown ? 'o monstro colocado' : hit.card.name} do oponente.` });
      } else {
        game.log.push({ message: `${link.card.name}: ${heads} cara(s) em 3 lançamentos; o monstro do oponente não foi destruído.` });
      }
      markChanceAnimation(game, 'coin', tosses.map(value => value ? 'heads' : 'tails'), link.card, player);
      break;
    }
    case 'catapult_turtle': {
      const hit = resolveCardRef(game, target);
      if (!hit || hit.zone !== 'monster' || Number(hit.player.id) !== Number(player.id)) {
        game.log.push({ message: `${link.card.name}: o monstro para Tributo não estava mais disponível.` });
        break;
      }
      const damage = Math.floor(effectiveMonsterStats(game, hit.card).atk / 2);
      const tributedName = hit.card.faceDown ? 'o monstro colocado' : hit.card.name;
      sendFieldMonsterToDestination(game, player.id, hit.index, 'graveyard', { destroyed: false });
      const opponent = game.players[opponentIdFor(game, player.id)];
      opponent.lifePoints -= damage;
      game.log.push({ message: `${link.card.name}: ofereceu ${tributedName} como Tributo e causou ${damage} de dano ao oponente.` });
      finishIfLifePointsReachedZero(game);
      break;
    }
    case 'shield_and_sword': {
      const swaps = {};
      for (const ownerId of game.playerOrder) {
        const owner = game.players[ownerId];
        for (const monster of owner.field.monsters) {
          if (!monster || monster.faceDown || !monster.instanceId || isPsvUmiMonsterSpellImmune(game, monster)) continue;
          swaps[String(monster.instanceId)] = { atk: Number(monster.atk || 0), def: Number(monster.def || 0) };
        }
      }
      game.shieldAndSwordSwaps = swaps;
      game.shieldAndSwordUntilTurn = Number(game.turn);
      game.log.push({ message: `${link.card.name}: trocou o ATK original e a DEF original de ${Object.keys(swaps).length} monstro(s) com a face para cima até o fim do turno.` });
      break;
    }
    case 'tremendous_fire': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      player.lifePoints -= 1000;
      opponent.lifePoints -= 1000;
      game.log.push({ message: `${link.card.name}: ${player.username} e ${opponent.username} receberam 1000 pontos de dano.` });
      finishIfLifePointsReachedZero(game);
      break;
    }
    case 'time_wizard': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      const heads = Math.random() < 0.5;
      const affected = heads ? opponent : player;
      // Cara: somente destrói os monstros rivais (não causa dano por efeito).
      // Coroa: destrói os próprios monstros e causa dano somente ao controlador.
      const totalAtk = heads ? 0 : player.field.monsters.reduce((sum, monster) =>
        sum + (monster && !monster.faceDown ? Math.max(0, Number(monster.atk || 0)) : 0), 0);
      const destructionTargets = affected.field.monsters.map((monster, slot) =>
        monster ? { playerId: Number(affected.id), slot } : null).filter(Boolean);
      const destroyed = sendFieldMonstersToDestinationAsBatch(game, destructionTargets, 'graveyard');
      if (heads) {
        game.log.push({ message: `${link.card.name}: cara — destruiu ${destroyed} monstro(s) de ${opponent.username}, sem causar dano.` });
      } else {
        const damage = Math.floor(totalAtk / 2);
        player.lifePoints -= damage;
        game.log.push({ message: `${link.card.name}: coroa — destruiu ${destroyed} monstro(s) de ${player.username} e causou ${damage} de dano ao controlador.` });
        finishIfLifePointsReachedZero(game);
      }
      markChanceAnimation(game, 'coin', heads ? 'heads' : 'tails', link.card, player);
      break;
    }
    case 'goblins_secret_remedy': {
      gainLifePoints(game, player, 1000);
      game.log.push({ message: `${link.card.name}: ${player.username} ganhou 1000 pontos de vida.` });
      break;
    }
    case 'gravedigger_ghoul': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      const candidates = opponent.graveyard.map((card, index) => ({ card, index })).filter(entry => isMonster(entry.card)).map(({ card, index }) => ({
        card, ownerId: Number(opponent.id), ref: { ownerId: Number(opponent.id), zone: 'graveyard', index, instanceId: card.instanceId }
      }));
      if (candidates.length) openEffectMultiChoice(game, player, link.card, 'gravedigger_ghoul', candidates,
        'Escolha até 2 monstros do Cemitério do oponente para banir.', 1, Math.min(2, candidates.length), 'gravedigger_ghoul');
      else game.log.push({ message: `${link.card.name}: não havia monstros no Cemitério do oponente para banir.` });
      break;
    }
    case 'stop_defense': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'monster' && Number(hit.card.lonAquaLockedTurn) === Number(game.turn)) {
        game.log.push({message:'Aqua Spirit impede alterar a posição deste monstro neste turno.'});
      } else if (hit?.zone === 'monster' && isMonsterBlockedBySpellbindingCircle(game, hit.card)) {
        game.log.push({ message: `Spellbinding Circle impede ${hit.card.name} de mudar sua posição de batalha.` });
      } else if (hit?.zone === 'monster' && Number(hit.player.id) !== Number(player.id) && (hit.card.position || 'attack') === 'defense') {
        const wasFaceDown = Boolean(hit.card.faceDown);
        hit.card.position = 'attack';
        hit.card.faceDown = false;
        game.log.push({ message: `${link.card.name}: ${hit.card.name} foi mudado para Ataque com a face para cima.` });
        if (wasFaceDown) queueFlipEffectTrigger(game, hit.card, hit.player);
        else queuePositionChangeEffect(game, hit.card, hit.player, 'defense', 'attack');
      } else game.log.push({ message: `${link.card.name}: o monstro-alvo não estava mais em Defesa.` });
      break;
    }
    case 'two_pronged_attack': {
      const selected = (target?.targets || []).map(ref => resolveCardRef(game, ref)).filter(found => found?.zone === 'monster');
      // Remover índices decrescentes por jogador evita que a remoção de uma carta desloque outro alvo.
      selected.sort((a, b) => Number(a.player.id) === Number(b.player.id)
        ? b.index - a.index
        : Number(a.player.id) - Number(b.player.id));
      const destroyedNames = selected.map(found => found.card.name);
      for (const found of selected) {
        const current = found.player.field.monsters[found.index];
        if (current && (!found.card.instanceId || current.instanceId === found.card.instanceId)) {
          sendFieldMonsterToDestination(game, found.player.id, found.index, 'graveyard');
        }
      }
      game.log.push({ message: `${link.card.name}: destruiu ${destroyedNames.length ? destroyedNames.join(', ') : 'nenhum alvo disponível'}; a carta exige 2 monstros seus e 1 do oponente.` });
      break;
    }
    case 'swords_of_revealing_light': {
      let swords = null;
      if (link.sourceZone === 'hand') {
        if (link.activationPreviewZone === 'spell') {
          swords = player.field.spells.find(item => item?.instanceId === link.sourceCard.instanceId) || null;
          if (swords) { swords.faceDown = false; swords.activated = true; swords.continuous = true; swords.expiresAtTurn = game.turn + 6; swords.swordsTurnsRemaining = 3; delete swords.activationPending; link.sourceAlreadyMoved = true; }
          else link.continuousFailed = true;
        } else {
          const slot = player.field.spells.findIndex(item => item === null);
          if (slot >= 0) {
            swords = { ...link.card, ownerId: player.id, faceDown: false, activated: true, continuous: true, expiresAtTurn: game.turn + 6, swordsTurnsRemaining: 3 };
            player.field.spells[slot] = swords;
            link.sourceAlreadyMoved = true;
          } else link.continuousFailed = true;
        }
      } else {
        swords = player.field.spells.find(item => item?.instanceId === link.card.instanceId) || null;
        if (swords) { swords.faceDown = false; swords.activated = true; swords.expiresAtTurn = game.turn + 6; swords.swordsTurnsRemaining = 3; }
      }
      if (swords) {
        const opponent = game.players[opponentIdFor(game, player.id)];
        let flipped = 0;
        for (const monster of opponent.field.monsters) {
          if (!monster || !monster.faceDown) continue;
          monster.faceDown = false;
          flipped++;
          queueFlipEffectTrigger(game, monster, opponent);
        }
        game.log.push({ message: `${link.card.name}: revelou ${flipped} monstro(s) do oponente; ele não pode declarar ataques durante três turnos.` });
      }
      break;
    }
    case 'dragon_capture_jar': {
      if (link.sourceZone === 'spell') {
        const current = player.field.spells.find(item => item?.instanceId === link.card.instanceId);
        if (current) { current.faceDown = false; current.activated = true; current.continuous = true; }
      }
      let changed = 0;
      for (const id of game.playerOrder) for (const monster of game.players[id].field.monsters) {
        if (monster && !monster.faceDown && psvEffectiveMonsterRace(game, monster) === 'dragon'
          && !isMonsterBlockedBySpellbindingCircle(game, monster)
          && Number(monster.lonAquaLockedTurn) !== Number(game.turn)) {
          if ((monster.position || 'attack') !== 'defense') changed++;
          monster.position = 'defense';
        }
      }
      game.log.push({ message: `${link.card.name}: Dragões foram colocados em Defesa; enquanto a Armadilha permanecer ativa, eles não podem mudar de posição.` });
      break;
    }
    case 'toon_world': {
      let fieldSlot = player.field.spells.findIndex(item => item?.instanceId === link.sourceCard?.instanceId);
      // O servidor ao vivo mantém uma prévia na Zona S/T durante a corrente; os testes
      // diretos do motor resolvem sem essa prévia, então a própria resolução precisa
      // colocar a Magia Contínua em uma zona livre nesse caminho.
      if (fieldSlot < 0 && link.sourceZone === 'hand') {
        fieldSlot = player.field.spells.findIndex(item => item === null);
        if (fieldSlot >= 0) player.field.spells[fieldSlot] = {
          ...link.card, ownerId: Number(link.card.ownerId ?? player.id), faceDown: false,
          activated: true, continuous: true
        };
      }
      if (fieldSlot < 0) {
        link.sourceAlreadyMoved = true;
        link.continuousFailed = true;
        game.log.push({ message: `${link.card.name}: não permaneceu no campo até a resolução; nenhum monstro Toon foi afetado.` });
        break;
      }
      const world = player.field.spells[fieldSlot];
      world.faceDown = false;
      world.activated = true;
      world.continuous = true;
      world.toonWorldResolved = true;
      delete world.activationPending;
      link.sourceAlreadyMoved = true;
      game.log.push({ message: `${link.card.name}: foi ativada como Magia Contínua. Seus monstros Toon só serão destruídos se esta carta com a face para cima for destruída.` });
      break;
    }
    case 'forest': case 'mountain': case 'sogen': case 'umi': case 'wasteland': case 'yami':
    case 'gaia_power': case 'luminous_spark': case 'molten_destruction': case 'rising_air_current':
    case 'umiiruka': case 'mystic_plasma_zone': {
      const setData = FIELD_SPELL_EFFECTS[def.key];
      if (link.sourceZone === 'hand') {
        if (link.activationPreviewZone === 'fieldSpell'
          && player.field.fieldSpell?.instanceId === link.sourceCard.instanceId) {
          player.field.fieldSpell.faceDown = false;
          player.field.fieldSpell.activated = true;
          player.field.fieldSpell.isFieldSpell = true;
          delete player.field.fieldSpell.activationPending;
          link.sourceAlreadyMoved = true;
        } else {
          if (player.field.fieldSpell) sendFieldZoneSpellToGraveyard(game, player.id);
          player.field.fieldSpell = { ...link.card, ownerId: player.id, faceDown: false, activated: true, isFieldSpell: true };
          link.sourceAlreadyMoved = true;
        }
      }
      if (setData) {
        const beneficiaries = setData.races?.join(', ') || setData.attributes?.join(', ') || 'monstros elegíveis';
        const gain = setData.atkBonus != null ? `${setData.atkBonus} ATK` : `${setData.bonus} ATK/DEF`;
        const penalty = setData.defPenalty ? ` e perdem ${setData.defPenalty} DEF` : setData.penaltyRaces?.length ? `; ${setData.penaltyRaces.join(', ')} perdem ${setData.penalty} ATK/DEF` : '';
        game.log.push({ message: `${setData.name}: Magia de Campo ativada; ${beneficiaries} ganham ${gain}${penalty}.` });
      }
      break;
    }
    case 'cocoon_of_evolution': {
      const hit = resolveCardRef(game, target);
      const freeSlot = player.field.spells.findIndex(item => item === null);
      const validTarget = hit?.zone === 'monster' && Number(hit.player.id) === Number(player.id)
        && !hit.card.faceDown && normalizeEffectText(hit.card.name) === 'petit moth';
      if (!validTarget || freeSlot < 0) {
        link.continuousFailed = true;
        game.log.push({ message: `${link.card.name}: o Petit Moth deixou de ser um alvo válido ou não há Zona de Magias/Armadilhas livre; o Cocoon foi enviado ao Cemitério.` });
        break;
      }
      const equip = { ...link.card, ownerId: Number(player.id), faceDown: false, activated: true, continuous: true,
        equippedToInstanceId: hit.card.instanceId, cocoonEquippedTurn: Number(game.turn), cocoonEquippedPlayerId: Number(player.id) };
      player.field.spells[freeSlot] = equip;
      link.sourceAlreadyMoved = true;
      game.log.push({ message: `${link.card.name}: equipado a Petit Moth. Os ATK/DEF originais dele agora são 0/2000; conte seus próprios turnos para a evolução.` });
      break;
    }
    case 'magical_labyrinth': {
      if (link.magicalLabyrinthProcedurePaid !== true) {
        // First activation: the Equip Spell is attached to Labyrinth Wall.
        const hit = resolveCardRef(game, target);
        const previewSlot = link.activationPreviewZone === 'spell'
          ? player.field.spells.findIndex(item => item?.instanceId === link.sourceCard.instanceId) : -1;
        const freeSlot = previewSlot >= 0 ? previewSlot : player.field.spells.findIndex(item => item === null);
        if (!hit || hit.zone !== 'monster' || Number(hit.player.id) !== Number(player.id)
          || hit.card.faceDown || normalizeEffectText(hit.card.name) !== 'labyrinth wall' || freeSlot < 0) {
          link.continuousFailed = true;
          game.log.push({ message: `${link.card.name}: só pode equipar a Labyrinth Wall com a face para cima e exige uma Zona de Magias/Armadilhas livre.` });
          break;
        }
        const equip = { ...link.card, ownerId: Number(player.id), faceDown: false, activated: true, continuous: true,
          equippedToInstanceId: hit.card.instanceId };
        player.field.spells[freeSlot] = equip;
        link.sourceAlreadyMoved = true;
        game.log.push({ message: `${link.card.name}: equipada a Labyrinth Wall. Seu efeito de Invocação-Especial pode ser ativado durante uma Fase Principal.` });
        break;
      }
      const shadowIndex = player.deck.findIndex(item => Number(item.id) === 63162310 || normalizeEffectText(item.name) === 'wall shadow');
      if (shadowIndex < 0) {
        game.log.push({ message: `${link.card.name}: Wall Shadow não estava mais no Deck; o efeito não Invocou um monstro.` });
        break;
      }
      const summonedSlot = Number.isInteger(link.magicalLabyrinthSummonSlot)
        && player.field.monsters[link.magicalLabyrinthSummonSlot] === null
        ? link.magicalLabyrinthSummonSlot : firstPsvFreeZone(game, player);
      if (summonedSlot < 0) {
        game.log.push({ message: `${link.card.name}: não havia Zona de Monstros livre após o Tributo; Wall Shadow não foi Invocado.` });
        break;
      }
      const [wallShadow] = player.deck.splice(shadowIndex, 1);
      const summoned = makeSummonedMonster(wallShadow, player, 'attack', 'special');
      summoned.faceDown = false;
      summoned.position = 'attack';
      summoned.specialSummonedThisTurn = true;
      summoned.magicalLabyrinthSummoned = true;
      player.field.monsters[summonedSlot] = summoned;
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(wallShadow.id), cardName: wallShadow.name,
        message: `${link.card.name}: Invocou ${wallShadow.name} por Invocação-Especial do Deck.` });
      break;
    }
    case 'ekibyo_drakmord':
    case 'scroll_of_bewitchment': case 'mask_of_brutality': case 'mask_of_the_accursed': case 'dragonic_attack': case 'cyclon_laser':
    case 'lightning_blade':
    case 'mage_power': case 'united_we_stand':
    case 'seven_completed': case 'snatch_steal': case 'beast_fangs': case 'book_of_secret_arts': case 'dark_energy': case 'dragon_treasure': case 'electro_whip':
    case 'follow_wind': case 'laser_cannon_armor': case 'legendary_sword': case 'machine_conversion_factory':
    case 'mystical_moon': case 'power_of_kaishin': case 'raise_body_heat': case 'silver_bow_and_arrow': case 'vile_germs': case 'violet_crystal': case 'sword_of_dark_destruction': case 'invigoration': case 'elfs_light': case 'steel_shell': case 'burning_spear': case 'salamandra': case 'gust_fan': case 'sword_of_deep_seated': case 'axe_of_despair': case 'megamorph':
    case 'black_pendant': case 'horn_of_light': case 'horn_of_the_unicorn': case 'malevolent_nuzzler':
    case 'germ_infection': case 'paralyzing_potion': case 'ring_of_magnetism': case 'stim_pack': case 'fairy_meteor_crush': {
      const equipData = EQUIP_SPELL_EFFECTS[def.key];
      const hit = resolveCardRef(game, target);
      const compatible = Boolean(equipData?.any) || (equipData?.attribute
        ? normalizeAttribute(hit?.card?.attribute) === normalizeAttribute(equipData.attribute)
        : psvEffectiveMonsterRace(game, hit?.card) === normalizeRace(equipData?.race));
      const snatchFreeSlot = def.key === 'snatch_steal' ? firstPsvFreeZone(game, player) : -1;
      if (!hit || hit.zone !== 'monster' || hit.card.faceDown || !compatible
        || (def.key === 'snatch_steal' && (Number(hit.player.id) === Number(player.id) || snatchFreeSlot < 0))
        || (equipData?.ownSideOnly && Number(hit.player.id) !== Number(link.playerId))
        || (equipData?.equipOnlyToName && normalizeEffectText(hit.card.name) !== normalizeEffectText(equipData.equipOnlyToName))
        || isDragonProtectedByLordOfD(game, hit.card, Number(link.playerId))) {
        link.continuousFailed = true;
        game.log.push({ message: `${link.card.name}: o monstro-alvo não era mais compatível; a Magia de Equipamento foi enviada ao Cemitério.` });
        break;
      }
      let equip = null;
      if (link.sourceZone === 'hand') {
        if (link.activationPreviewZone === 'spell') {
          equip = player.field.spells.find(item => item?.instanceId === link.sourceCard.instanceId) || null;
          if (equip) {
            equip.faceDown = false; equip.activated = true; equip.continuous = true;
            equip.equippedToInstanceId = hit.card.instanceId; delete equip.activationPending;
            link.sourceAlreadyMoved = true;
          } else link.continuousFailed = true;
        } else {
          const slot = player.field.spells.findIndex(item => item === null);
          if (slot >= 0) {
            equip = { ...link.card, ownerId: player.id, faceDown: false, activated: true, continuous: true, equippedToInstanceId: hit.card.instanceId };
            player.field.spells[slot] = equip;
            link.sourceAlreadyMoved = true;
          } else link.continuousFailed = true;
        }
      } else {
        equip = player.field.spells.find(item => item?.instanceId === link.card.instanceId) || null;
        if (equip) { equip.faceDown = false; equip.activated = true; equip.continuous = true; equip.equippedToInstanceId = hit.card.instanceId; }
      }
      if (equip && def.key === 'snatch_steal' && psvEquipEffectsSuppressed(game)) {
        // Holiday nega a troca de controle enquanto ativa, mas o vinculo de Equipamento existe.
        const live = findMonsterByInstanceId(game,hit.card.instanceId);
        if (live) {
          live.card.snatchStealOriginalControllerId = Number(live.player.id);
          live.card.snatchStealOriginalSlot = Number(live.slot);
          live.card.snatchStealControllerId = Number(player.id);
          live.card.snatchStealEquipInstanceId = equip.instanceId;
          equip.snatchStealOriginalControllerId = Number(live.player.id);
        }
      } else if (equip && def.key === 'snatch_steal') {
        const liveTarget = findMonsterByInstanceId(game, hit.card.instanceId);
        const freeSlot = firstPsvFreeZone(game, player);
        if (!liveTarget || Number(liveTarget.player.id) === Number(player.id) || liveTarget.card.faceDown || freeSlot < 0) {
          const equipSlot = player.field.spells.findIndex(item => item?.instanceId === equip.instanceId);
          if (equipSlot >= 0) sendFieldSpellToGraveyard(game, player.id, equipSlot);
          link.continuousFailed = true;
          link.sourceAlreadyMoved = true;
          game.log.push({ message: `${link.card.name}: não foi possível assumir o controle do monstro-alvo; a Magia foi enviada ao Cemitério.` });
          break;
        }
        const originalController = liveTarget.player;
        const originalSlot = liveTarget.slot;
        const stolen = { ...liveTarget.card, faceDown: false,
          snatchStealOriginalControllerId: Number(originalController.id),
          snatchStealOriginalSlot: Number(originalSlot),
          snatchStealControllerId: Number(player.id),
          snatchStealEquipInstanceId: equip.instanceId };
        originalController.field.monsters[originalSlot] = null;
        player.field.monsters[freeSlot] = stolen;
        queueSpellRulerControlShiftTrigger(game, stolen, originalController, player);
        equip.equippedToInstanceId = stolen.instanceId;
        equip.snatchStealOriginalControllerId = Number(originalController.id);
        game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(link.card.id), cardName: link.card.name,
          message: `${link.card.name}: ${player.username} assumiu o controle de ${stolen.name}; ele retornará ao controlador anterior quando a Magia deixar o campo.` });
      }
      if (equip && def.key === 'ekibyo_drakmord') resetLonEkibyoTimer(game, equip, hit.card);
      if (equip && def.key === 'scroll_of_bewitchment') {
        equip.lonDeclaredAttribute=link.lonDeclaredAttribute;
        game.lonScrollAttributeOrder=Number(game.lonScrollAttributeOrder || 0)+1;
        equip.lonAttributeOrder=game.lonScrollAttributeOrder;
        game.log.push({eventType:'EFFECT_RESOLVED',cardName:equip.name,
          message:`Scroll of Bewitchment: ${hit.card.name} passa a ter Atributo ${link.lonDeclaredAttribute.toUpperCase()} enquanto estiver equipado.`});
      }
      if (equip && def.key === 'seven_completed') equip.psvMode = link.psvMode;
      if (equip && def.key !== 'snatch_steal') {
        // Gearfried destrói inclusive Equipamentos do adversário; sem alterar os
        // modificadores antes do gatilho ser resolvido.
        triggerGearfriedEquipDestruction(game, hit.card.instanceId);
        const detail = def.key === 'germ_infection'
          ? `o ATK do monstro não-Máquina diminui ${equipData.atkLossPerStandby} durante cada Fase de Apoio do controlador dele`
          : def.key === 'paralyzing_potion'
            ? 'monstros que não sejam Máquina não poderão atacar'
            : def.key === 'stim_pack'
              ? `recebe +${equipData.atkBonus} ATK e perde ${equipData.atkLossPerStandby} ATK durante as Fases de Apoio de quem controla a Magia`
              : def.key === 'megamorph'
                ? 'dobra o ATK original quando seus LP são menores que os do oponente; caso contrário, reduz o ATK original pela metade'
                : null;
        game.log.push({ message: detail
          ? `${link.card.name}: equipada a ${hit.card.name}; ${detail}.`
          : equipData.atkBonus != null || equipData.defBonus != null
            ? `${link.card.name}: equipada a ${hit.card.name}, modificando ATK em ${Number(equipData.atkBonus || 0) >= 0 ? '+' : ''}${Number(equipData.atkBonus || 0)} e DEF em ${Number(equipData.defBonus || 0) >= 0 ? '+' : ''}${Number(equipData.defBonus || 0)}.`
            : `${link.card.name}: equipada a ${hit.card.name}, concedendo ${equipData.bonus} ATK/DEF.` });
      }
      break;
    }
    case 'hinotama': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      opponent.lifePoints -= 500;
      game.log.push({ message: `${link.card.name}: ${opponent.username} recebeu 500 pontos de dano.` });
      break;
    }
    case 'blue_medicine': {
      gainLifePoints(game, player, 400);
      game.log.push({ message: `${link.card.name}: ${player.username} ganhou 400 pontos de vida.` });
      break;
    }
    case 'raimei': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      opponent.lifePoints -= 300;
      game.log.push({ message: `${link.card.name}: ${opponent.username} recebeu 300 pontos de dano.` });
      break;
    }
    case 'ookazi': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      opponent.lifePoints -= 800;
      game.log.push({ message: `${link.card.name}: ${opponent.username} recebeu 800 pontos de dano.` });
      break;
    }
    case 'just_desserts': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      const monsterCount = opponent.field.monsters.filter(Boolean).length;
      const damage = 500 * monsterCount;
      opponent.lifePoints -= damage;
      game.log.push({ message: `${link.card.name}: ${opponent.username} recebeu ${damage} pontos de dano por controlar ${monsterCount} monstro(s).` });
      break;
    }
    case 'ancient_telescope': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      const topCards = opponent.deck.slice(-5).reverse();
      showPrivateCardReveal(game, player, link.card,
        `As cartas do topo do Deck de ${opponent.username}, da próxima a ser comprada para baixo. Visível apenas para você por 3 segundos.`,
        topCards.map(card => ({ ...card, ownerId: Number(opponent.id), ownerName: opponent.username, zoneLabel: 'Topo do Deck rival' })));
      game.log.push({ privateToPlayerId: Number(player.id), eventType: 'PRIVATE_CARD_REVEAL', playerId: Number(player.id),
        message: `${link.card.name}: as cartas do topo do Deck de ${opponent.username}, da próxima a ser comprada para baixo, são: ${topCards.length ? topCards.map(card => card.name).join(', ') : 'nenhuma carta (Deck vazio)'}.` });
      break;
    }
    case 'the_inexperienced_spy': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      if (opponent.hand.length) {
        const revealed = opponent.hand[Math.floor(Math.random() * opponent.hand.length)];
        showPrivateCardReveal(game, player, link.card,
          `Você viu uma carta aleatória da mão de ${opponent.username}. Visível apenas para você por 3 segundos.`,
          [{ ...revealed, ownerId: Number(opponent.id), ownerName: opponent.username, zoneLabel: 'Mão rival' }]);
        game.log.push({ privateToPlayerId: Number(player.id), eventType: 'PRIVATE_CARD_REVEAL', playerId: Number(player.id),
          message: `${link.card.name}: você viu em particular a carta aleatória ${revealed.name} da mão de ${opponent.username}.` });
      } else {
        showPrivateCardReveal(game, player, link.card,
          `A mão de ${opponent.username} estava vazia quando o efeito resolveu. Visível apenas para você por 3 segundos.`, []);
        game.log.push({ privateToPlayerId: Number(player.id), message: `${link.card.name}: a mão do oponente estava vazia quando o efeito resolveu.` });
      }
      break;
    }
    case 'red_medicine': {
      gainLifePoints(game, player, 500);
      game.log.push({ message: `${link.card.name}: ${player.username} ganhou 500 pontos de vida.` });
      break;
    }
    case 'remove_trap': {
      const hit = resolveCardRef(game, target);
      if (hit?.zone === 'spell' && /trap/i.test(hit.card.type || '') && !hit.card.faceDown) {
        if (fakeTrapProtectsCard(context, hit.player.id, hit.card)) {
          game.log.push({ message: `${link.card.name}: a Armadilha alvo foi protegida por Fake Trap e permaneceu no campo.` });
        } else {
          sendFieldSpellToGraveyard(game, hit.player.id, hit.index, { destroyedByEffectControllerId: player.id });
          game.log.push({ message: `${link.card.name}: destruiu a Armadilha ${hit.card.name}.` });
        }
      } else game.log.push({ message: `${link.card.name}: não havia uma Armadilha válida no alvo.` });
      break;
    }
    case 'sparks': {
      const opponent = game.players[opponentIdFor(game, player.id)];
      opponent.lifePoints -= 200;
      game.log.push({ message: `${link.card.name}: ${opponent.username} recebeu 200 pontos de dano.` });
      break;
    }
    case 'man_eater_bug': case 'armed_ninja': case 'hane_hane': case 'reaper_of_the_cards': case 'mask_of_darkness': case 'exodia_piece': {
      // Estes efeitos não são ativados manualmente. Flip triggers e Exodia são resolvidos pelos eventos do duelo.
      game.log.push({ message: `${link.card.name}: este efeito só pode ser resolvido pelo seu evento de gatilho.` });
      break;
    }
    case 'fake_trap': {
      const linkIndex = chain.links.indexOf(link);
      const previous = linkIndex > 0 ? chain.links[linkIndex - 1] : null;
      const protectedCards = fakeTrapPotentialTargets(game, player.id, previous, link.card);
      if (!protectedCards.length) {
        game.log.push({ message: `${link.card.name}: não havia outra Armadilha válida para proteger quando o efeito resolveu.` });
        break;
      }
      context.fakeTrapProtectedInstanceIdsByPlayer ||= {};
      const key = String(Number(player.id));
      const protectedIds = new Set(context.fakeTrapProtectedInstanceIdsByPlayer[key] || []);
      for (const card of protectedCards) if (card.instanceId) protectedIds.add(card.instanceId);
      context.fakeTrapProtectedInstanceIdsByPlayer[key] = [...protectedIds];
      const setCards = protectedCards.filter(card => card.faceDown).map(card => card.name);
      game.log.push({ message: `${link.card.name}: substituiu a própria destruição pela destruição de ${protectedCards.length} Armadilha(s).${setCards.length ? ` Cartas colocadas reveladas para inspeção: ${setCards.join(', ')} (permanecem Baixadas).` : ''}` });
      break;
    }
    case 'solemn_judgment': {
      const previous = chain.links[chain.links.indexOf(link) - 1];
      if (previous && previous.effectKey !== 'spiritualism') {
        previous.negated = true;
        game.log.push({ message: `${link.card.name}: negou a ativação de ${previous.card.name}.` });
      } else if (context?.kind === 'summon') {
        const summoned = resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId });
        if (summoned) {
          // Uma Fusão/Ritual cuja Invocação foi negada nunca foi Invocada corretamente e
          // não pode ser revivida depois apenas porque apareceu no Cemitério.
          if (/fusion|ritual/i.test(String(summoned.card.type || ''))) {
            delete summoned.card.properlySummoned;
            delete summoned.card.summonMethod;
          }
          sendFieldMonsterToDestination(game, summoned.player.id, summoned.index, 'graveyard');
        }
        context.summonNegated = true;
        if (context.summonMethod === 'normal' && game.players[Number(context.playerId)]) game.players[Number(context.playerId)].normalSummoned = false;
        game.log.push({ message: `${link.card.name}: a Invocação foi negada e o monstro foi destruído.` });
      }
      break;
    }
    case 'dark_bribe': {
      const previous = chain.links[chain.links.indexOf(link) - 1];
      if (previous && previous.effectKey !== 'spiritualism') {
        previous.negated = true;
        const affected = game.players[Number(previous.playerId)];
        if (affected) drawPsvAware(game, affected);
        game.log.push({ message: `${link.card.name}: negou ${previous.card.name}; ${affected?.username || 'o oponente'} comprou 1 carta.` });
      }
      break;
    }
    case 'gryphon_wing': {
      const previous = chain.links[chain.links.indexOf(link) - 1];
      if (!previous || previous.negated || previous.effectKey !== 'harpies_feather_duster'
        || Number(previous.playerId) === Number(player.id)) break;
      previous.negated = true;
      const opponent = game.players[opponentIdFor(game, player.id)];
      let destroyed = 0;
      for (let slot = 0; slot < opponent.field.spells.length; slot++) {
        if (sendFieldSpellToGraveyard(game, opponent.id, slot, { destroyedByEffectControllerId: player.id })) destroyed++;
      }
      if (opponent.field.fieldSpell && isSpellOrTrap(opponent.field.fieldSpell)) {
        if (sendFieldZoneSpellToGraveyard(game, opponent.id, { destroyedByEffectControllerId: player.id })) destroyed++;
      }
      game.log.push({ message: `${link.card.name}: negou o efeito de ${previous.card.name} e destruiu ${destroyed} Magia(s)/Armadilha(s) do oponente.` });
      break;
    }
    case 'riryoku_field': {
      const previous=chain.links[chain.links.indexOf(link)-1];
      // O alvo pode deixar o campo durante a corrente; a ativacao original
      // continua sendo um alvo legal da negacao mesmo assim.
      if (previous && previous.id === link.lonRiryokuRespondsToLinkId && !previous.negated
        && previous.effectKey !== 'spiritualism' && isSpellCardOnly(previous.card)) {
        previous.negated=true;
        game.log.push({message:`Riryoku Field negou a ativacao de ${previous.card.name}, que sera destruida.`});
      }
      break;
    }
    case 'jam_defender': {
      if (context?.kind!=='attack' || Number(context.playerId)===Number(player.id)
        || context.targetSlot==null || context.attackCancelled) break;
      const selected=resolveCardRef(game,target);
      const attacked=resolveCardRef(game,{ownerId:Number(player.id),zone:'monster',slot:context.targetSlot,instanceId:context.targetInstanceId});
      if (!selected || !attacked || selected.zone!=='monster' || Number(selected.player.id)!==Number(player.id)
        || Number(selected.card.id)!==31709826 || selected.card.faceDown || selected.card.instanceId===attacked.card.instanceId) break;
      context.targetSlot=selected.index;
      context.targetInstanceId=selected.card.instanceId || null;
      const liveTrap=player.field.spells.find(item=>item && item.instanceId===link.sourceCard.instanceId);
      if (liveTrap) liveTrap.lonJamDefenderAttackKey=`${game.turn}:${context.attackerInstanceId}:${context.attackCount}`;
      game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardId:21558682,
        message:`Jam Defender: ${player.username} redirecionou o ataque para ${selected.card.name}.`});
      break;
    }
    case 'dark_spirit_of_the_silent': {
      if (context?.kind!=='attack' || Number(context.playerId)===Number(player.id) || context.attackCancelled) break;
      // O ataque original e negado, mesmo se a criatura substituta deixar o campo na corrente.
      context.attackCancelled=true;
      const original=resolveCardRef(game,{ownerId:context.playerId,zone:'monster',slot:context.attackerSlot,instanceId:context.attackerInstanceId});
      const replacement=resolveCardRef(game,target);
      if (!original || !replacement || replacement.zone!=='monster' || replacement.card.faceDown
        || Number(replacement.player.id)!==Number(context.playerId) || original.card.instanceId===replacement.card.instanceId) break;
      // O primeiro ataque foi negado; a nova criatura ataca em vez dela com o alvo ja declarado.
      const wasDefending=replacement.card.position==='defense';
      replacement.card.position='attack';
      replacement.card.psvAttackCount=Number(replacement.card.psvAttackCount||0)+1;
      replacement.card.hasAttacked=true;
      context.attackCancelled=false;
      context.attackerSlot=replacement.index;
      context.attackerInstanceId=replacement.card.instanceId || null;
      game.log.push({message:`Dark Spirit of the Silent negou o ataque de ${original.card.name} e forçou ${replacement.card.name} a atacar${wasDefending?' (virou de Defesa para Ataque)':''}.`});
      break;
    }
    case 'maryokutai': {
      const previous = chain.links[chain.links.indexOf(link) - 1];
      if (previous && Number(previous.playerId) !== Number(player.id)
        && isSpellCardOnly(previous.card) && previous.effectKey !== 'spiritualism') {
        previous.negated = true;
        game.log.push({message:`${link.card.name}: negou a ativação de ${previous.card.name}; a Magia será destruída.`});
      } else game.log.push({message:`${link.card.name}: ativação da Magia já não era válida.`});
      break;
    }
    case 'magic_jammer': case 'seven_tools_of_the_bandit': {
      const previous = chain.links[chain.links.indexOf(link) - 1];
      const validPrevious = previous && (def.key === 'magic_jammer'
        ? isSpellCardOnly(previous.card)
        : isTrapCardOnly(previous.card));
      if (validPrevious && previous.effectKey !== 'spiritualism') {
        previous.negated = true;
        game.log.push({ message: `${link.card.name}: negou a ativação de ${previous.card.name}; a carta será destruída.` });
      } else {
        game.log.push({ message: `${link.card.name}: não havia uma ativação compatível para negar.` });
      }
      break;
    }
    case 'horn_of_heaven': {
      if (context?.kind === 'summon' && Number(context.playerId) !== Number(player.id)) {
        const summoned = resolveCardRef(game, { ownerId: context.playerId, zone: 'monster', slot: context.slot, instanceId: context.instanceId });
        if (summoned) {
          if (/fusion|ritual/i.test(String(summoned.card.type || ''))) {
            delete summoned.card.properlySummoned;
            delete summoned.card.summonMethod;
          }
          sendFieldMonsterToDestination(game, summoned.player.id, summoned.index, 'graveyard');
          context.summonNegated = true;
          if (context.summonMethod === 'normal') summoned.player.normalSummoned = false;
          game.log.push({ message: `${link.card.name}: negou a Invocação de ${summoned.card.name} e destruiu o monstro.` });
        } else {
          game.log.push({ message: `${link.card.name}: a Invocação já não podia ser negada.` });
        }
      }
      break;
    }
    case 'skill_drain': {
      const fieldSlot = player.field.spells.findIndex(card => card && card.instanceId === link.sourceCard.instanceId);
      if (fieldSlot >= 0) {
        player.field.spells[fieldSlot].faceDown = false;
        player.field.spells[fieldSlot].activated = true;
        player.field.spells[fieldSlot].continuous = true;
        game.log.push({ message: `${link.card.name} foi ativada e agora nega efeitos de monstros com a face para cima no campo.` });
      }
      break;
    }
    default:
      game.log.push({ message: `O efeito de ${link.card.name} ainda não tem resolução registrada.` });
  }
  if (!def.continuous || link.continuousFailed || link.negated || (def.key === 'skill_drain' && !player.field.spells.some(card => card && card.instanceId === link.sourceCard.instanceId && card.activated))) discardSpellSource(game, link);
  finishIfLifePointsReachedZero(game);
}
function isPsvParasiteParacide(card) {
  return Number(card?.id) === 27911549 || ['parasite paracide', 'parasita paracide'].includes(normalizeEffectText(card?.name || ''));
}
function resolveBattleDamageTriggers(game, player, opponent, attackerSnapshot) {
  const def = getEffectDefinition(attackerSnapshot);
  const damageTriggers = new Set(['white_magical_hat', 'masked_sorcerer', 'the_bistro_butcher']);
  const activeRobbinGoblin = player.field.spells.some(item => item && !item.faceDown && item.activated
    && getEffectDefinition(item)?.key === 'robbin_goblin');
  const keys = new Set();
  if (def && damageTriggers.has(def.key)) keys.add(def.key);
  if (activeRobbinGoblin) keys.add('robbin_goblin');
  if (def?.key === 'drill_bug' && !isSkillDrainActive(game)) keys.add('drill_bug');
  for (const key of keys) {
    if (key === 'white_magical_hat' || key === 'robbin_goblin') {
      if (opponent.hand.length) {
        const index = Math.min(opponent.hand.length - 1, Math.floor(Math.random() * opponent.hand.length));
        const [discarded] = opponent.hand.splice(index, 1);
        moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || opponent, discarded,
          { ownerId: Number(discarded.ownerId ?? opponent.id), effectControllerId: Number(player.id), fromZone: 'hand', byCardEffect: true });
        game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardName: key === 'white_magical_hat' ? attackerSnapshot.name : "Robbin' Goblin",
          message: `${key === 'white_magical_hat' ? attackerSnapshot.name : "Robbin' Goblin"}: ${opponent.username} descartou 1 carta aleatória após receber dano de batalha.` });
      }
    } else if (key === 'drill_bug') {
      const copies = player.deck.map((card, index) => ({ card, index }))
        .filter(({ card }) => isPsvParasiteParacide(card));
      if (copies.length) {
        game.pendingChoice = { id: makeChoiceId(game, 'psv-drill-bug', copies.length), type:'psv_drill_bug',
          playerId:Number(player.id), sourceCard: { ...attackerSnapshot }, canDecline:true,
          declineLabel:'Não utilizar Drill Bug', prompt:'Drill Bug: escolha 1 Parasite Paracide para colocar no topo do Deck ou recuse o efeito.',
          candidates: copies.map(({card,index},i) => ({ choiceId:makeChoiceId(game,'drill-bug-parasite',i),
            ref:{ownerId:Number(player.id),zone:'deck',index,...(card.instanceId?{instanceId:card.instanceId}:{})},
            card:{...card},ownerId:Number(player.id),hidden:false })) };
      }
    } else if (key === 'masked_sorcerer') {
      drawPsvAware(game, player);
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardName: attackerSnapshot.name,
        message: `${attackerSnapshot.name}: ${player.username} comprou 1 carta após causar dano de batalha.` });
    } else if (key === 'the_bistro_butcher') {
      const drawn = drawPsvAware(game, opponent, 2);
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardName: attackerSnapshot.name,
        message: `${attackerSnapshot.name}: ${opponent.username} comprou ${drawn} carta(s) após receber dano de batalha.` });
    }
  }
  // Kycoo: so abre selecao apos causar dano REAL, na Damage Step do atacante.
  const source=player.field.monsters.find(monster=>monster && !monster.faceDown
    && Number(monster.id)===88240808 && monster.instanceId===attackerSnapshot.instanceId
    && getEffectDefinition(monster)?.key==='kycoo_the_ghost_destroyer');
  if(source && !isSkillDrainActive(game) && !game.pendingChoice) {
    const picks=opponent.graveyard.map((card,index)=>({card,index})).filter(({card})=>isMonster(card))
      .map(({card,index})=>({card,ownerId:Number(opponent.id),zone:'graveyard',index,
        ref:{ownerId:Number(opponent.id),zone:'graveyard',index,...(card.instanceId?{instanceId:card.instanceId}:{})}}));
    if (picks.length && openEffectMultiChoice(game,player,source,'kycoo_the_ghost_destroyer',picks,
      'Kycoo: escolha ate 2 monstros do Cemiterio rival para banir, ou recuse o efeito.',
      1,Math.min(2,picks.length),'lon_kycoo_battle_banish')) {
      game.pendingChoice.canDecline=true;
      game.pendingChoice.declineLabel='Nao banir com Kycoo';
    }
  }
}
function resolveCombat(game, attackingPlayerId, attackerSlot, targetSlot, attackerInstanceId = null, targetInstanceId = null, combatContext = null) {
  if (game.status !== 'active') return;
  const player = game.players[Number(attackingPlayerId)];
  if (!player) return;
  const opponent = game.players[opponentIdFor(game, player.id)];
  const attacker = player.field.monsters[Number(attackerSlot)];
  if (!attacker || (attackerInstanceId && attacker.instanceId !== attackerInstanceId)) { game.log.push({ message: 'O ataque não foi resolvido porque o atacante deixou o campo.' }); return; }
  // Fairy Box: escolha por cada copia face-up, antes do calculo de dano.
  // Os dados do combate permanecem no servidor e a acao original segue apos a moeda.
  combatContext ||= {};
  if(lonOpenFairyBoxCoin(game,attackingPlayerId,attackerSlot,targetSlot,attackerInstanceId,targetInstanceId,combatContext)) return;
  // Mirror Wall afeta apenas quem atacou enquanto ela estava face-up. Sua
  // ativação durante a janela de ataque também é considerada antes do dano.
  if (!isPsvJinzoActive(game)) {
    for (const wall of opponent.field.spells) {
      if (!wall || wall.faceDown || !wall.activated || getEffectDefinition(wall)?.key !== 'mirror_wall') continue;
      attacker.psvMirrorWallMarks ||= [];
      if (wall.instanceId && !attacker.psvMirrorWallMarks.includes(wall.instanceId)) {
        attacker.psvMirrorWallMarks.push(wall.instanceId);
        game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(opponent.id), cardId: Number(wall.id), cardName: wall.name,
          message: `${wall.name}: o ATK de ${attacker.name} foi reduzido à metade enquanto a Armadilha permanecer ativa.` });
      }
    }
  }
  const attackerProtected = Number(player.wabokuUntilTurn) === Number(game.turn);
  const defenderProtected = Number(opponent.wabokuUntilTurn) === Number(game.turn);
  // Tornado Wall evita dano de batalha, mas NÃO impede destruição dos monstros.
  const attackerTornadoWall = isPsvUmiFaceUp(game) && isPsvActiveContinuousTrap(game,'tornado_wall',player.id);
  const defenderTornadoWall = isPsvUmiFaceUp(game) && isPsvActiveContinuousTrap(game,'tornado_wall',opponent.id);
  let battleDamageToOpponent = 0;
  let lonDestructionPunchValid = false;
  const attackerSnapshot = { ...attacker };
  let unhappyMaidenDestroyedInBattle = false;
  if (targetSlot === null || targetSlot === undefined) {
    if (Number(attacker.id) === 88472456 && getEffectDefinition(attacker)?.key === 'zombyra_the_dark' && !isSkillDrainActive(game)) { game.log.push({message:'Zombyra the Dark não pode atacar diretamente.'}); return; }
    if (psvOpponentHasAttackableMonster(game, opponent) && !getEffectDefinition(attacker)?.directAttack) { game.log.push({ message: 'O ataque direto foi cancelado: o oponente controla um monstro atacável.' }); return; }
    const damage = effectiveMonsterStats(game, attacker).atk;
    const kuribohProtectsDefender = Number(combatContext?.preventBattleDamagePlayerId) === Number(opponent.id);
    const prevented = defenderProtected || kuribohProtectsDefender || defenderTornadoWall;
    if (!prevented) { opponent.lifePoints -= damage; battleDamageToOpponent += damage; }
    const preventedBy = defenderProtected ? 'Waboku' : kuribohProtectsDefender ? 'Kuriboh' : defenderTornadoWall ? 'Tornado Wall' : '';
    game.log.push({ message: `${attacker.name} atacou diretamente: ${prevented ? 0 : damage} de dano${prevented ? ` (${preventedBy} impediu o dano)` : ''}.` });
  } else {
    const defender = opponent.field.monsters[Number(targetSlot)];
    if (!defender || (targetInstanceId && defender.instanceId !== targetInstanceId)) { game.log.push({ message: `${attacker.name} não encontrou mais o alvo original no campo.` }); return; }
    if (isPsvFishermanUntargetableForBattle(game, defender)) { game.log.push({ message: `${attacker.name}: The Legendary Fisherman está protegido por Umi; ataque cancelado.` }); return; }
    const defenderInDefense = (defender.position || 'attack') === 'defense';
    // Kiseitai não é Virado para ativar um FLIP e não realiza cálculo de dano.
    // O dono conserva a carta em sua Zona de Magias/Armadilhas como Equipamento.
    if (defender.faceDown && defenderInDefense && getEffectDefinition(defender)?.key === 'kiseitai'
      && !isSkillDrainActive(game)) {
      const equipSlot = opponent.field.spells.findIndex(item => item === null);
      if (equipSlot >= 0) {
        opponent.field.monsters[Number(targetSlot)] = null;
        const equip = {...defender, type:'Spell Card', race:'Equip', faceDown:false,
          isEquipSpell:true, psvKiseitaiEquip:true, psvOriginalMonsterType:defender.type,
          psvOriginalMonsterRace:defender.race, equippedToInstanceId:attacker.instanceId,
          activated:true, continuous:true};
        opponent.field.spells[equipSlot] = equip;
        game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(opponent.id),cardId:Number(defender.id),
          cardName:defender.name,message:`Kiseitai se equipou a ${attacker.name}; não houve cálculo de dano.`});
        triggerGearfriedEquipDestruction(game, attacker.instanceId);
        return;
      }
    }
    const wallOfIllusion = getEffectDefinition(defender)?.key === 'wall_of_illusion';
    if (defender.faceDown) {
      defender.faceDown = false;
      game.log.push({ message: `${defender.name} foi revelado ao ser atacado.` });
      queueFlipEffectTrigger(game, defender, opponent);
    }
    // Steel Scorpion também deve registrar o atacante quando estava colocado
    // em Defesa e é revelado pelo próprio ataque; neste ponto já está face-up.
    if (getEffectDefinition(defender)?.key === 'steel_scorpion' && !defender.faceDown
      && psvEffectiveMonsterRace(game, attacker) !== 'machine') {
      attacker.steelScorpionMarks ||= [];
      const alreadyMarked = attacker.steelScorpionMarks.some(mark => (mark.sourceScorpionInstanceId || null) === (defender.instanceId || null)
        && Number(mark.duePlayerId) === Number(player.id) && Number(mark.dueTurn) === Number(game.turn) + 4);
      if (!alreadyMarked) attacker.steelScorpionMarks.push({ duePlayerId: Number(player.id), dueTurn: Number(game.turn) + 4,
        sourceScorpionInstanceId: defender.instanceId || null });
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(opponent.id), cardId: Number(defender.id), cardName: defender.name,
        message: `${defender.name}: ${attacker.name} não é Máquina; ele foi marcado para destruição na Fase Final do segundo turno posterior do seu controlador.` });
    }
    if (getEffectDefinition(defender)?.key === 'electric_lizard' && psvEffectiveMonsterRace(game, attacker) !== 'zombie') {
      attacker.cannotAttackTurn = Number(game.turn) + 2;
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(opponent.id), cardId: Number(defender.id), cardName: defender.name,
        message: `${defender.name}: ${attacker.name} não poderá atacar no próximo turno de seu controlador porque não é do Tipo Zumbi.` });
    }
    const guardianOverrideApplies = combatContext?.guardianDamageAtkZero === true
      && (!combatContext.attackerInstanceId || !attacker.instanceId || combatContext.attackerInstanceId === attacker.instanceId);
    const insectDamageStepBonus = getEffectDefinition(attacker)?.key === 'insect_soldiers_of_the_sky'
      && lonEffectiveMonsterAttribute(game, defender) === 'wind' ? 1000 : 0;
    const attackPower = guardianOverrideApplies ? 0 : effectiveMonsterStats(game, attacker).atk + insectDamageStepBonus;
    if (insectDamageStepBonus && !guardianOverrideApplies) {
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(attacker.id), cardName: attacker.name,
        message: `${attacker.name}: ganhou 1000 ATK apenas durante este cálculo de dano por atacar um monstro VENTO.` });
    }
    const kuribohPreventsAttacker = Number(combatContext?.preventBattleDamagePlayerId) === Number(player.id);
    const kuribohPreventsDefender = Number(combatContext?.preventBattleDamagePlayerId) === Number(opponent.id);
    const statsDefender = effectiveMonsterStats(game, defender);
    const opposingPower = Number(defenderInDefense ? statsDefender.def : statsDefender.atk);
    lonDestructionPunchValid = Boolean(combatContext?.lonDestructionPunch && defenderInDefense
      && attackPower < Number(statsDefender.def));
    if (attackPower > opposingPower) {
      const damage = attackPower - opposingPower;
      const defenderTookDamage = !defenderInDefense && !defenderProtected && !kuribohPreventsDefender && !defenderTornadoWall;
      if (defenderInDefense && !defenderProtected && !kuribohPreventsDefender && !defenderTornadoWall
        && ((getEffectDefinition(attacker)?.key === 'mad_sword_beast' && !isSkillDrainActive(game))
          || game.playerOrder.some(id => game.players[id].field.spells.some(item => item && !item.faceDown
            && item.activated && item.equippedToInstanceId === attacker.instanceId
            && !psvEquipEffectsSuppressed(game) && ['fairy_meteor_crush','cyclon_laser'].includes(getEffectDefinition(item)?.key))))) {
        // Perfuração contra Renunciado em Defesa também transfere o dano
        // caso exista monstro equipado, antes da substituição de destruição.
        if (!redirectRelinquishedBattleDamage(game, defender, damage)) {
          opponent.lifePoints -= damage; battleDamageToOpponent += damage;
        }
      }
      const defenderRedirectedDamage = defenderTookDamage && redirectRelinquishedBattleDamage(game, defender, damage);
      if (defenderTookDamage && !defenderRedirectedDamage) {
        opponent.lifePoints -= damage;
        battleDamageToOpponent += damage;
      }
      if (!defenderProtected) {
        if (getEffectDefinition(defender)?.key === 'the_unhappy_maiden') unhappyMaidenDestroyedInBattle = true;
        if (!destroyRelinquishedEquipInstead(game, defender)) {
          const sent = sendFieldMonsterToDestination(game, opponent.id, Number(targetSlot), 'graveyard', { destroyedByBattle: true });
          if (sent && Number(attacker.id) === 88472456 && getEffectDefinition(attacker)?.key === 'zombyra_the_dark'
            && !isSkillDrainActive(game) && player.field.monsters[Number(attackerSlot)]?.instanceId === attacker.instanceId) {
            attacker.lonZombyraBattleLoss = Number(attacker.lonZombyraBattleLoss || 0) + 200;
            game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(player.id),cardId:88472456,cardName:attacker.name,
              message:`Zombyra the Dark destruiu um monstro em batalha e perdeu 200 ATK.`});
          }
          if (sent && getEffectDefinition(attacker)?.key === 'sword_hunter') {
            const originalOwner=game.players[Number(defender.ownerId ?? opponent.id)]||opponent;
            if(originalOwner.graveyard.some(c=>c.instanceId===defender.instanceId)){
              attacker.psvSwordHunterVictims ||= [];
              attacker.psvSwordHunterVictims.push({instanceId:defender.instanceId,ownerId:Number(originalOwner.id),turn:Number(game.turn)});
            }
          }
          if (sent && !isSkillDrainActive(game) && getEffectDefinition(attacker)?.key === 'vampire_baby') {
            const originalOwner = game.players[Number(defender.ownerId ?? opponent.id)] || opponent;
            if (originalOwner.graveyard.some(c => c.instanceId === defender.instanceId)) {
              attacker.psvVampireVictims ||= [];
              attacker.psvVampireVictims.push({ instanceId: defender.instanceId, ownerId:Number(originalOwner.id), turn:Number(game.turn) });
            }
          }
        }
      }
      const defenderDamageNote = defenderTornadoWall ? 'Tornado Wall impediu o dano, mas não a destruição do defensor.'
        : defenderProtected ? 'Waboku impediu dano e destruição do defensor.'
        : kuribohPreventsDefender ? 'Kuriboh impediu o dano de batalha, mas não a destruição do monstro.'
          : defenderRedirectedDamage ? `${damage} de dano foram direcionados ao atacante por Renunciado equipado.`
            : `o oponente recebeu ${damage} de dano.`;
      game.log.push({ message: defenderInDefense
        ? (defenderProtected ? `${attacker.name} venceu contra ${defender.name}, mas Waboku impediu a destruição em batalha.` : `${attacker.name} destruiu ${defender.name} em Defesa. Não houve dano de batalha.`)
        : (defenderProtected || kuribohPreventsDefender ? `${attacker.name} destruiu ${defender.name}; ${defenderDamageNote}` : `${attacker.name} destruiu ${defender.name}; ${defenderDamageNote}`) });
    } else if (attackPower < opposingPower) {
      const damage = opposingPower - attackPower;
      if (defenderInDefense) {
        const attackerTookDamage = !attackerProtected && !kuribohPreventsAttacker && !attackerTornadoWall;
        const attackerRedirectedDamage = attackerTookDamage && redirectRelinquishedBattleDamage(game, attacker, damage);
        if (attackerTookDamage) {
          if (attackerRedirectedDamage) battleDamageToOpponent += damage;
          else player.lifePoints -= damage;
        }
        game.log.push({ message: `${attacker.name} não superou a DEF de ${defender.name}. ${attackerProtected ? 'Waboku impediu o dano de batalha.' : attackerTornadoWall ? 'Tornado Wall impediu o dano de batalha.' : kuribohPreventsAttacker ? 'Kuriboh impediu o dano de batalha.' : attackerRedirectedDamage ? `${damage} de dano foram direcionados somente ao oponente` : `Você recebeu ${damage} de dano de batalha`}; nenhum monstro foi destruído.` });
      } else {
        const attackerTookDamage = !attackerProtected && !kuribohPreventsAttacker && !attackerTornadoWall;
        const attackerRedirectedDamage = attackerTookDamage && redirectRelinquishedBattleDamage(game, attacker, damage);
        if (attackerTookDamage) {
          if (attackerRedirectedDamage) battleDamageToOpponent += damage;
          else player.lifePoints -= damage;
        }
        if (!attackerProtected) {
          if (getEffectDefinition(attacker)?.key === 'the_unhappy_maiden') unhappyMaidenDestroyedInBattle = true;
          if (!destroyRelinquishedEquipInstead(game, attacker)) sendFieldMonsterToDestination(game, player.id, Number(attackerSlot), 'graveyard', { destroyedByBattle: true });
        }
        game.log.push({ message: attackerProtected
          ? `${attacker.name} perdeu a batalha contra ${defender.name}, mas Waboku impediu o dano e a destruição do atacante.`
          : attackerTornadoWall ? `${attacker.name} foi destruído por ${defender.name}; Tornado Wall impediu o dano de batalha.`
          : kuribohPreventsAttacker ? `${attacker.name} foi destruído por ${defender.name}; Kuriboh impediu o dano de batalha.`
            : attackerRedirectedDamage ? `${attacker.name} perdeu a batalha contra ${defender.name}; ${damage} de dano foram direcionados ao oponente.`
              : `${attacker.name} perdeu a batalha contra ${defender.name}; você recebeu ${damage} de dano.` });
      }
    } else if (!defenderInDefense) {
      if (!attackerProtected) {
        if (getEffectDefinition(attacker)?.key === 'the_unhappy_maiden') unhappyMaidenDestroyedInBattle = true;
        if (!destroyRelinquishedEquipInstead(game, attacker)) sendFieldMonsterToDestination(game, player.id, Number(attackerSlot), 'graveyard', { destroyedByBattle: true });
      }
      if (!defenderProtected) {
        if (getEffectDefinition(defender)?.key === 'the_unhappy_maiden') unhappyMaidenDestroyedInBattle = true;
        if (!destroyRelinquishedEquipInstead(game, defender)) sendFieldMonsterToDestination(game, opponent.id, Number(targetSlot), 'graveyard', { destroyedByBattle: true });
      }
      game.log.push({ message: `${attacker.name} e ${defender.name} empataram em ATK${attackerProtected || defenderProtected ? '; Waboku impediu a destruição do(s) monstro(s) protegido(s).' : ' e cada monstro protegido por Relinquished consumiu seu Equipamento em vez de ser destruído.'}` });
    } else game.log.push({ message: `${attacker.name} empatou com a Defesa de ${defender.name}. Nenhum monstro foi destruído.` });

    if (wallOfIllusion) {
      const stillThere = player.field.monsters[Number(attackerSlot)];
      if (stillThere && (!attackerInstanceId || stillThere.instanceId === attackerInstanceId)) {
        sendMonsterToOwnerHand(game, player, Number(attackerSlot), opponent.id);
        game.log.push({ message: `Wall of Illusion: o monstro atacante voltou para a mão de seu dono após a batalha.` });
      }
    }
  }
  if (lonDestructionPunchValid && player.field.monsters[Number(attackerSlot)]?.instanceId === attacker.instanceId) {
    sendFieldMonsterToDestination(game,player.id,Number(attackerSlot),'graveyard',{destroyed:true});
    game.log.push({eventType:'EFFECT_RESOLVED',cardId:5616412,cardName:'Destruction Punch',
      message:'Destruction Punch destruiu o monstro atacante ao fim da Etapa de Dano, após o cálculo normal.'});
  }
  if (battleDamageToOpponent > 0) resolveBattleDamageTriggers(game, player, opponent, attackerSnapshot);
  if (unhappyMaidenDestroyedInBattle && game.phase === 'BATTLE') {
    psvMagicalHatsBattleEnd(game);
    resolvePsvGoblinBattleEnd(game, player.id);
    game.phase = 'MAIN2';
    game.log.push({ eventType: 'EFFECT_TRIGGERED', cardName: 'The Unhappy Maiden',
      message: 'The Unhappy Maiden: foi enviada ao Cemitério por batalha; a Fase de Batalha terminou imediatamente.' });
  }
  finishIfLifePointsReachedZero(game);
}
// PSV v0.15.62: Goblin Attack Force muda para Defesa ao FINAL da Battle Phase,
// inclusive quando o ataque foi negado. O marcador vem da declaração de ataque,
// jamais da resolução do dano; Skill Drain suspende o efeito contínuo.
function openPsvVampireBattleEndChoice(game, player) {
  if (!player || game.pendingChoice || isSkillDrainActive(game) || (firstPsvFreeZone(game, player) < 0)) return false;
  for (const source of player.field.monsters) {
    if (!source || source.faceDown || getEffectDefinition(source)?.key !== 'vampire_baby'
      || !Array.isArray(source.psvVampireVictims)) continue;
    const candidates = source.psvVampireVictims.filter(victim => Number(victim.turn) === Number(game.turn))
      .map((victim, i) => {
        const owner = game.players[Number(victim.ownerId)];
        const index = owner?.graveyard.findIndex(card => card.instanceId === victim.instanceId) ?? -1;
        const card = index >= 0 ? owner.graveyard[index] : null;
        if (!card || !canReviveFromGraveyard(card)) return null;
        return {choiceId:makeChoiceId(game,'psv-vampire-victim',i),ownerId:Number(owner.id),card:{...card},
          victimInstanceId:victim.instanceId,ref:{ownerId:Number(owner.id),zone:'graveyard',index,instanceId:victim.instanceId}};
      }).filter(Boolean);
    delete source.psvVampireVictims;
    if (!candidates.length) continue;
    game.pendingChoice = {id:makeChoiceId(game,'psv-vampire',candidates.length),type:'psv_vampire_baby',
      playerId:Number(player.id),sourceInstanceId:source.instanceId,sourceCard:{...source},canDecline:true,
      declineLabel:'Não Invocar',prompt:'Vampire Baby: escolha uma vítima destruída por ela nesta Batalha para Invocar ou recuse.',candidates};
    return true;
  }
  return false;
}
function resolvePsvSwordHunterBattleEnd(game,player){
  if(!player) return;
  for(const monster of player.field.monsters){
    if(!monster || !Array.isArray(monster.psvSwordHunterVictims))continue;
    const victims=monster.psvSwordHunterVictims;
    delete monster.psvSwordHunterVictims;
    if(monster.faceDown || isSkillDrainActive(game) || getEffectDefinition(monster)?.key!=='sword_hunter')continue;
    for(const victim of victims){
      if(Number(victim.turn)!==Number(game.turn))continue;
      const owner=game.players[Number(victim.ownerId)];
      const index=owner?.graveyard.findIndex(card=>card.instanceId===victim.instanceId)??-1;
      const slot=player.field.spells.findIndex(card=>card===null);
      if(index<0 || slot<0) continue;
      const [equipped]=owner.graveyard.splice(index,1);
      player.field.spells[slot]={...equipped,type:'Spell Card',race:'Equip',isEquipSpell:true,
        psvSwordHunterEquip:true,psvOriginalMonsterType:equipped.type,psvOriginalMonsterRace:equipped.race,
        faceDown:false,activated:true,continuous:true,equippedToInstanceId:monster.instanceId};
      game.log.push({eventType:'EFFECT_TRIGGERED',playerId:Number(player.id),cardName:'Sword Hunter',
        message:`Sword Hunter equipou ${equipped.name} do Cemitério (+200 ATK).`});
    }
  }
}
function resolvePsvGoblinBattleEnd(game, attackingPlayerId) {
  const controller = game.players[Number(attackingPlayerId)];
  if (!controller) return;
  for (const monster of controller.field.monsters) {
    if (!monster || Number(monster.psvGoblinAttackedBattleTurn) !== Number(game.turn)) continue;
    delete monster.psvGoblinAttackedBattleTurn;
    if (monster.faceDown || getEffectDefinition(monster)?.key !== 'goblin_attack_force' || isSkillDrainActive(game)
      || Number(monster.lonAquaLockedTurn) === Number(game.turn)) continue;
    monster.position = 'defense';
    monster.faceDown = false;
    // game.turn incrementa por duelista: +2 = próximo turno do atacante.
    // Bloquear também DURANTE todo esse turno (comparação >= em SET_POSITION).
    monster.cannotChangePositionUntilTurn = Number(game.turn) + 2;
    monster.positionChangedThisTurn = true;
    game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(attackingPlayerId), cardId: Number(monster.id),
      cardName: monster.name, message: `${monster.name}: foi colocado em Defesa ao fim da Fase de Batalha.` });
  }
  resolvePsvSwordHunterBattleEnd(game,controller);
  openPsvVampireBattleEndChoice(game, controller);
}

// 0.16.93 — replay de batalha: a declaracao de ataque ja consumiu o ataque
// e os custos; apenas o alvo pode mudar quando o conjunto de monstros do
// defensor se altera durante a janela/corrente de resposta.
function opponentMonsterSnapshot(game, attackingPlayerId) {
  const opponent = game.players[opponentIdFor(game, attackingPlayerId)];
  return (opponent?.field?.monsters || []).filter(Boolean)
    .map((monster, index) => String(monster.instanceId || `card-${monster.id}-${index}`)).sort();
}
function attackReplayTargets(game, context) {
  const player = game.players[Number(context.playerId)];
  const opponent = game.players[opponentIdFor(game, context.playerId)];
  const attacker = player?.field?.monsters?.[Number(context.attackerSlot)];
  if (!attacker || !opponent || (context.attackerInstanceId && attacker.instanceId !== context.attackerInstanceId)
    || attacker.faceDown || attacker.position === 'defense') return [];
  const def = getEffectDefinition(attacker);
  const toon = Boolean(def?.toonMonster || isToonMonster(attacker));
  const toonSlots = opponent.field.monsters.map((m,i) => m && !m.faceDown && isToonMonster(m) ? i : -1).filter(i => i >= 0);
  const magnetism = requiredRingOfMagnetismTarget(game, player.id);
  const targets = [];
  for (let slot=0;slot<opponent.field.monsters.length;slot++) {
    const monster=opponent.field.monsters[slot];
    if (!monster || isPsvFishermanUntargetableForBattle(game,monster)
      || (toon && toonSlots.length && !toonSlots.includes(slot))
      || (magnetism && !isPsvUmiMonsterSpellImmune(game, attacker) && magnetism.slot!==slot)) continue;
    targets.push({targetSlot:slot,targetInstanceId:monster.instanceId||null,monster});
  }
  const directAllowed = (!psvOpponentHasAttackableMonster(game,opponent) || Boolean(def?.directAttack))
    && !(toon && toonSlots.length) && !(magnetism && !isPsvUmiMonsterSpellImmune(game,attacker))
    && !(Number(attacker.id)===88472456 && def?.key==='zombyra_the_dark' && !isSkillDrainActive(game));
  if (directAllowed) targets.push({targetSlot:null,targetInstanceId:null,monster:null});
  return targets;
}
function offerAttackReplay(game, context) {
  if (game.status!=='active' || context?.kind!=='attack' || context.attackCancelled
    || !Array.isArray(context.opponentMonsterSnapshot)) return false;
  const before=context.opponentMonsterSnapshot;
  const after=opponentMonsterSnapshot(game,context.playerId);
  if (before.length===after.length && before.every((id,i)=>id===after[i])) return false;
  const attacker=game.players[Number(context.playerId)]?.field?.monsters?.[Number(context.attackerSlot)];
  if (!attacker || (context.attackerInstanceId && attacker.instanceId!==context.attackerInstanceId)) return false;
  const choices=attackReplayTargets(game,context);
  if (!choices.length) {
    game.log.push({message:`Replay de ataque: ${attacker.name} nao possui alvos legais; ataque encerrado.`});
    return true;
  }
  game.pendingChoice={id:makeChoiceId(game,'attack-replay',choices.length),type:'attack_replay',
    playerId:Number(context.playerId),sourceCard:{...attacker},
    prompt:'O campo adversario mudou durante a resposta. Continue o ataque escolhendo um novo alvo, ou cancele o ataque. O ataque e os custos ja foram consumidos.',
    minSelect:1,maxSelect:1,canDecline:true,declineLabel:'Cancelar ataque',attackContext:{...context},
    candidates:choices.map((option,index)=>({choiceId:makeChoiceId(game,'attack-replay-target',index),
      ref:option.monster ? {ownerId:Number(opponentIdFor(game,context.playerId)),zone:'monster',slot:option.targetSlot,instanceId:option.targetInstanceId}:null,
      replaySlot:option.targetSlot,replayInstanceId:option.targetInstanceId,
      card:option.monster ? {...option.monster} : {id:0,name:'Ataque direto',type:'Jogador adversario'},
      label:option.monster ? (option.monster.faceDown ? 'Monstro colocado' : option.monster.name) : 'Atacar diretamente',
      ownerLabel:option.monster ? 'CAMPO ADVERSARIO' : 'JOGADOR ADVERSARIO',
      ownerId:Number(opponentIdFor(game,context.playerId)),hidden:Boolean(option.monster?.faceDown)}))};
  game.log.push({message:`Replay de ataque: o campo adversario mudou. ${game.players[Number(context.playerId)]?.username||'Atacante'} deve escolher continuar ou cancelar.`});
  return true;
}
function resumeAttackAfterChain(game, context) {
  if (game.status!=='active' || !context || context.attackCancelled) return;
  if (offerAttackReplay(game,context)) return;
  resolveCombat(game,context.playerId,context.attackerSlot,context.targetSlot,
    context.attackerInstanceId,context.targetInstanceId,context);
}
function finishResolvedChain(game, chain) {
  game.pendingResolution = null;
  if (chain.context?.kind === 'summon' && chain.context.summonNegated) {
    const negatedInstanceId = chain.context.instanceId;
    game.pendingTriggers = (game.pendingTriggers || []).filter(trigger => {
      const triggerInstanceId = trigger?.sourceInstanceId || trigger?.instanceId || trigger?.card?.instanceId;
      return !(['lon_gilasaurus', 'lon_last_warrior', 'flip', 'classic_normal_or_flip_summon', 'spell_ruler_ritual_search'].includes(trigger?.type)
        && triggerInstanceId && triggerInstanceId === negatedInstanceId);
    });
  }

  // Uma Invocação concedida no meio da resolução de Oferta Suprema é concluída
  // antes de retomar o ataque que estava aguardando a corrente original.
  if (game.pendingOfferingSummonContext) {
    const summonedContext = game.pendingOfferingSummonContext;
    game.pendingOfferingSummonContext = null;
    if (chain.context?.kind === 'attack' && !chain.context.attackCancelled) game.pendingOfferingCombatContext = chain.context;
    const opened = openResponseWindow(game, summonedContext, opponentIdFor(game, summonedContext.playerId));
    if (opened) {
      game.log.push({ message: 'A Invocação por Oferta Suprema aguarda possíveis respostas antes da continuação do duelo.' });
      return;
    }
    if (game.pendingOfferingCombatContext) {
      const combat = game.pendingOfferingCombatContext;
      game.pendingOfferingCombatContext = null;
      resumeAttackAfterChain(game, combat);
    }
    checkExodiaWinCondition(game);
    resolvePendingTriggers(game);
    return;
  }

  if (chain.context?.kind === 'summon' && game.pendingOfferingCombatContext) {
    const combat = game.pendingOfferingCombatContext;
    game.pendingOfferingCombatContext = null;
    resumeAttackAfterChain(game, combat);
  } else if (game.status === 'active' && chain.context?.kind === 'attack' && !chain.context.attackCancelled) {
    resumeAttackAfterChain(game, chain.context);
  }
  checkExodiaWinCondition(game);
  resolvePendingTriggers(game);
}
function resolveChainLinksFrom(game, chain, startIndex) {
  for (let i = startIndex; i >= 0 && game.status === 'active'; i--) {
    resolveEffectLink(game, chain, chain.links[i]);
    if (game.pendingChoice || game.pendingOfferingSummon) {
      game.pendingResolution = { chain, nextIndex: i - 1, awaitingOffering: Boolean(game.pendingOfferingSummon) };
      return;
    }
  }
  finishResolvedChain(game, chain);
}
function resumePendingChainResolution(game) {
  const pending = game.pendingResolution;
  if (!pending || game.pendingChoice) return false;
  game.pendingResolution = null;
  resolveChainLinksFrom(game, pending.chain, pending.nextIndex);
  return true;
}
function resolveChain(game) {
  const chain = game.chain;
  if (!chain) return;
  game.chain = null;
  game.log.push({ message: `Corrente encerrada: resolvendo ${chain.links.length} elo(s) em ordem inversa.` });
  resolveChainLinksFrom(game, chain, chain.links.length - 1);
}
function completePendingActivationReveal(game, revealId) {
  const pending = game?.pendingActivationReveal;
  if (!pending || String(pending.id) !== String(revealId)) return fail('A exibição de ativação não existe mais ou já foi concluída.');
  game.pendingActivationReveal = null;
  for (const id of game.playerOrder) {
    const owner = game.players[id];
    const pendingSpell = owner.field.spells.find(card => card?.instanceId && card.instanceId === pending.cardInstanceId);
    if (pendingSpell) delete pendingSpell.activationPending;
    const fieldSpell = owner.field.fieldSpell;
    if (fieldSpell?.instanceId && fieldSpell.instanceId === pending.cardInstanceId) delete fieldSpell.activationPending;
  }
  if (pending.chainId && game.chain && String(game.chain.id) === String(pending.chainId)) {
    const chain = game.chain;
    const nextPlayer = game.players[Number(chain.priorityPlayerId)];
    const canRespond = hasAvailableResponse(game, nextPlayer,
      { ...chain.context, chainLinks: chain.links.length }, Number(chain.links.at(-1)?.speed || 0));
    if (!canRespond) {
      const chainToResolve = game.chain;
      resolveChain(game);
      game.log.push({ message: `${nextPlayer?.username || 'O oponente'} não tinha resposta válida; a corrente foi resolvida automaticamente.` });
    }
  }
  // A ativação de Magia de Campo direta usa uma revelação sem corrente.
  // Após a revelação, o rival ainda pode responder com World Suppression.
  if (!pending.chainId && pending.zone === 'fieldSpell' && !game.chain) {
    const owner = game.players[Number(pending.playerId)];
    const active = owner?.field?.fieldSpell;
    if (active && !active.faceDown && (!pending.cardInstanceId || active.instanceId === pending.cardInstanceId)) {
      const opened = openResponseWindow(game, { kind:'fieldSpell', playerId:Number(owner.id),
        instanceId:active.instanceId || null }, opponentIdFor(game, owner.id));
      if (opened) return succeeds({ revealCompleted:true, chainResolved:false, chainOpened:true });
    }
  }
  continueFinalPhaseIfReady(game);
  return succeeds({ revealCompleted: true, chainResolved: !game.chain });
}
function makeChainLink(game, player, sourceCard, def, sourceZone, sourceIndex, target, sourceAlreadyMoved = false) {
  return { id: `${game.turn}-${game.log.length}-${sourceCard.instanceId || sourceCard.id}`, playerId: player.id,
    card: { ...sourceCard }, effectKey: def.key, speed: def.speed, target, sourceZone,
    sourceSlot: sourceZone === 'spell' || sourceZone === 'monster' ? sourceIndex : undefined,
    sourceCard: { ...sourceCard }, sourceAlreadyMoved, createdTurn: game.turn };
}
function activateEffect(game, player, action, asChainResponse = false, options = {}) {
  const source = action.source;
  const finalPhaseAllowed = Boolean(!asChainResponse && game.finalPhaseWindow && game.phase === 'END' && Number(game.finalPhaseWindow.playerId) === Number(player.id));
  const finalPhaseTurnPlayer = game.players[Number(game.finalPhaseWindow?.turnPlayerId ?? game.activePlayerId)];
  let card = null, def = null, sourceZone = null, sourceIndex = null;
  let activationPreviewZone = null, activationPreviewSlot = null;
  let activeMagicalLabyrinth = false;
  if (source === 'hand') {
    sourceIndex = Number(action.handIndex);
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= player.hand.length) return fail('Selecione uma carta válida na mão.');
    card = player.hand[sourceIndex]; def = getEffectDefinition(card); sourceZone = 'hand';
    const cocoonActivation = def?.key === 'cocoon_of_evolution' && def.kind === 'monster' && isMonster(card);
    const handMonsterEffect = ['kuriboh', 'thunder_dragon'].includes(def?.key) && def?.kind === 'monster' && isMonster(card);
    if (!cocoonActivation && !handMonsterEffect && (!def || def.kind !== 'spell' || !/spell/i.test(card.type || ''))) return fail('Esta versão só ativa da mão as Magias com efeitos registrados no motor e os efeitos de monstro da mão explicitamente suportados.');
    if (def?.kind === 'spell' && !isFieldSpellCard(card) && player.field.spells.every(Boolean)) return fail('Todas as 5 Zonas de Magias/Armadilhas estão ocupadas; não é possível ativar uma Magia da mão.');
    if (def?.key === 'kuriboh' && !asChainResponse) return fail('Kuriboh só pode ser descartado da mão em resposta ao ataque de um monstro do oponente.');
    if (def?.key === 'thunder_dragon' && asChainResponse) return fail('Thunder Dragon só ativa seu efeito da mão durante uma Fase Principal própria.');
    if (asChainResponse && !def.quick) return fail('Somente efeitos de velocidade compatível podem responder em uma corrente.');
  } else if (source === 'spell') {
    sourceIndex = Number(action.slot);
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex > 4) return fail('Zona de Magias/Armadilhas inválida.');
    card = player.field.spells[sourceIndex]; def = getEffectDefinition(card); sourceZone = 'spell';
    const activeOfferingResponse = Boolean(asChainResponse && def?.key === 'ultimate_offering' && !card?.faceDown && card?.activated);
    const activeSkullLair = Boolean(def?.key==='skull_lair' && !card?.faceDown && card?.activated);
    activeMagicalLabyrinth = Boolean(def?.key === 'magical_labyrinth' && !asChainResponse
      && !card?.faceDown && card?.activated && card?.equippedToInstanceId);
    if (!card || !def || card.faceDown !== true && !def.quick && !activeOfferingResponse && !activeMagicalLabyrinth && !activeSkullLair) return fail('A carta selecionada não é uma carta colocada que possa ser ativada.');
    const setTurn = Number(card.setTurn ?? game.turn);
    const currentTurn = Number(game.turn);
    const setThisTurnOrLater = setTurn >= currentTurn;
    const normalSpellSetThisTurn = setTurn === currentTurn && def.kind === 'spell' && isNormalSpellCard(card);
    if (setThisTurnOrLater && !normalSpellSetThisTurn && !activeMagicalLabyrinth && !activeSkullLair) {
      return fail('Somente uma Magia Normal pode ser ativada no mesmo turno em que foi baixada.');
    }
    if (def.kind === 'trap' && !/trap/i.test(card.type || '')) return fail('A carta não corresponde ao tipo de efeito registrado.');
    if (def.kind === 'spell' && !/spell/i.test(card.type || '')) return fail('A carta não corresponde ao tipo de efeito registrado.');
    if (asChainResponse && def.kind !== 'trap' && !def.quick) return fail('Esta carta não pode responder a uma corrente.');
  } else if (source === 'monster') {
    sourceIndex = Number(action.slot);
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex > 4) return fail('Zona de monstros inválida.');
    card = player.field.monsters[sourceIndex]; def = getEffectDefinition(card); sourceZone = 'monster';
    if (!card || card.faceDown || !def || def.kind !== 'monster' || def.triggerOnly || !isMonster(card)) return fail('Selecione um monstro com efeito ativável registrado; efeitos de gatilho resolvem pelo evento correspondente.');
    if (asChainResponse && !def.quick) return fail('Este efeito de monstro não é rápido o suficiente para responder à corrente.');
    if (card.effectUsedTurn === game.turn && !['cannon_soldier', 'catapult_turtle', 'the_little_swordsman_of_aile', 'obelisk_the_tormentor', 'the_winged_dragon_of_ra','jowgen_the_spiritualist'].includes(def?.key) && !GUARDIAN_DAMAGE_EFFECT_KEYS.has(def?.key)) return fail('Este efeito já foi usado neste turno.')
  } else return fail('Origem da carta inválida.');

  if (lonFinalValidMessage(card)) return fail('Spirit Message só pode entrar no campo pelo efeito de Destiny Board.');
  if (psvCardProhibited(game,card)) return fail(`Prohibition impede usar ${card.name}.`);
  if (lonSummonBlockReason(game) && [
    'monster_reborn','call_of_the_haunted','premature_burial','scapegoat',
    'last_will','elegant_egotist','insect_imitation','magical_hats',
    'the_shallow_grave','the_graveyard_in_the_fourth_dimension', 'revival_jam'
  ].includes(def.key)) return fail(lonSummonBlockReason(game));
  if (lonMaskOfRestrictActive(game) && (activeMagicalLabyrinth || def.cost === 'tributeSelf' || [
    'hysteric_fairy','amazoness_archer','obelisk_the_tormentor','cannon_soldier','catapult_turtle',
    'the_little_swordsman_of_aile','insect_imitation','share_the_pain',
    'the_unfriendly_amazon'
  ].includes(def.key))) return fail('Mask of Restrict impede o Tributo exigido para este efeito.');
  if (def.key === 'riryoku_field' && (!asChainResponse || !lonRiryokuFieldTargetedSpell(game)))
    return fail('Riryoku Field exige a ativacao de uma Magia que escolhe exatamente 1 monstro no campo.');
  if (def.key === 'jam_defender' && (!asChainResponse || !lonRevivalJamCandidates(game,player.id).length))
    return fail('Jam Defender exige um ataque rival contra um monstro seu e Revival Jam em campo.');
  if (def.key === 'dark_spirit_of_the_silent' && (!asChainResponse
    || !lonOtherAttackerCandidates(game,player.id).length))
    return fail('Dark Spirit of the Silent exige uma declaracao de ataque rival e outro atacante face-up.');
  if (def.key === 'maryokutai') {
    const top = game.chain?.links?.at(-1);
    if (!asChainResponse || Number(game.activePlayerId) === Number(player.id) || !top
      || Number(top.playerId) === Number(player.id) || !isSpellCardOnly(top.card)
      || game.chain?.context?.kind !== 'effect') return fail('Maryokutai só pode negar a ativação de uma Magia do adversário durante o turno dele.');
  }
  if (def.key === 'jowgen_the_spiritualist' && (!player.hand.length || isBanisherOfTheLightActive(game)))
    return fail('Jowgen exige descartar uma carta aleatoria da mao para o Cemiterio como custo.');
  if (def.key === 'major_riot' && (!asChainResponse || game.chain?.context?.kind !== 'psvMonsterReturned'
    || Number(game.chain.context.playerId) !== Number(player.id))) return fail('Major Riot exige que um efeito adversário devolva um de seus monstros à sua mão.');
  if (def.key === 'magical_hats' && (game.phase !== 'BATTLE' || Number(game.activePlayerId) === Number(player.id)
    || game.players[player.id].field.monsters.filter((card,slot)=>!card && !isPsvMonsterZoneBlocked(game,player.id,slot)).length < 2
    || !player.field.monsters.some(item=>item && !/token/i.test(String(item.type||''))) || player.deck.filter(isSpellOrTrap).length < 2 || isPsvLightInterventionActive(game)))
    return fail('Magical Hats exige a Battle Phase adversária, um monstro seu, duas zonas livres e duas Magias/Armadilhas no Deck.');
  if (def.key === 'shift' && (!asChainResponse || !psvShiftCandidates(game,player.id).length)) return fail('Shift exige um ataque ou efeito de Magia/Armadilha do rival com um único alvo monstro seu e outro alvo legal.');
  if (def.key === 'forced_requisition' && !asChainResponse) return fail('Forced Requisition só pode ser ativada em resposta a um descarte da própria mão.');
  if (['relinquished','thousand_eyes_restrict'].includes(def.key)) {
    if (sourceZone !== 'monster' || source !== 'monster') return fail('Este efeito só pode ser ativado com o monstro face-up no campo.');
    if (findRelinquishedEquip(game, card)) return fail('Este monstro já tem um monstro equipado; limite de 1.');
    if (player.field.spells.every(Boolean)) return fail('É necessária uma Zona de Magias/Armadilhas livre para absorver o monstro.');
  }
  if (def.key === 'snatch_steal' && (firstPsvFreeZone(game, player) < 0)) {
    return fail('Snatch Steal exige uma Zona de Monstros livre para assumir o controle do alvo.');
  }
  if (def.key === 'type_zero_magic_crusher' && !card.faceDown && card.activated && !player.hand.some(isSpellCardOnly)) return fail('Type Zero Magic Crusher exige descartar 1 Magia da mão.');
  if (def.key === 'ring_of_destruction' && Number(game.activePlayerId) === Number(player.id)) return fail('Anel da Destruição só pode ser ativado durante o turno do oponente.');
  if (isPsvColdWaveLock(game) && ['spell', 'trap'].includes(def.kind)) return fail('Cold Wave impede ativar Magias e Armadilhas até o próximo turno de seu controlador.');
  if (['gust', 'driving_snow'].includes(def.key) && !asChainResponse) return fail('Esta Armadilha só pode responder à destruição por efeito rival.');
  if (def.key === 'lightforce_sword' && !game.players[opponentIdFor(game, player.id)]?.hand?.length)
    return fail('Lightforce Sword exige pelo menos uma carta na mão do adversário.');
  if (def.key === 'cold_wave' && (asChainResponse || game.phase !== 'MAIN1'
    || Number(game.activePlayerId) !== Number(player.id) || Number(game.psvMain1ActionTakenTurn) === Number(game.turn)))
    return fail('Cold Wave só pode ser ativada no início da Fase Principal 1, antes de qualquer outra jogada.');
  if (def.key === 'backup_soldier' && (player.graveyard.filter(isMonster).length < 5
    || !player.graveyard.some(item => isMonster(item) && !/effect monster|flip effect monster/i.test(String(item.type || '')) && Number(item.atk || 0) <= 1500)))
    return fail('Backup Soldier exige ao menos 5 monstros no seu Cemitério, incluindo 1 monstro sem efeito com até 1500 ATK.');
  if (def.key === 'monster_recovery' && player.hand.some(item => Number(item.ownerId ?? player.id) !== Number(player.id)))
    return fail('Monster Recovery não pode ser ativada enquanto sua mão tiver uma carta de propriedade do oponente.');
  if (['appropriate','michizure'].includes(def.key) && !asChainResponse) return fail('Esta Armadilha exige o gatilho específico de seu efeito.');
  if (['armored_glass', 'world_suppression', 'mystic_probe', 'metal_detector'].includes(def.key) && !asChainResponse) return fail('Esta Armadilha só pode responder ao gatilho especificado em seu texto.');
  if (def.key === 'minor_goblin_official' && Number(game.players[opponentIdFor(game, player.id)]?.lifePoints || 0) > 3000) return fail('Minor Goblin Official só pode ser ativada quando o oponente tem 3000 LP ou menos.');
  if (asChainResponse && def.key === 'ultimate_offering') {
    if (game.phase !== 'BATTLE' || Number(game.activePlayerId) === Number(player.id)) return fail('Oferta Suprema só pode responder durante a Fase de Batalha do oponente.');
    if (!hasLegalOfferingSummon(game, player)) return fail('Oferta Suprema exige mais de 500 LP e pelo menos um monstro que possa ser Invocado/Colocado agora.');
  }
  if (def.key === 'the_winged_dragon_of_ra' && (asChainResponse || !['MAIN1','MAIN2'].includes(game.phase) || Number(game.activePlayerId)!==Number(player.id) || isSkillDrainActive(game)))
    return fail('Rá só pode ativar esse efeito durante sua Fase Principal quando seu efeito não está negado.');
  if (def.key === 'the_winged_dragon_of_ra' && Number(player.lifePoints)<=1000) return fail('Rá exige mais de 1000 PV para ativar seu efeito.');
  if (lonKycooPreventsGraveBanish(game,player.id)
    && ['bazoo_the_soul_eater','soul_release','gravedigger_ghoul'].includes(def.key))
    return fail('Kycoo impede o adversario de banir cartas de qualquer Cemiterio.');
  if (def.key === 'skull_lair' && sourceZone==='spell' && !card.faceDown && card.activated) {
    if (isPsvJinzoActive(game)) return fail('Jinzo impede o efeito de Skull Lair.');
    if (!lonSpiritEliminationActive(game,player) && lonKycooPreventsGraveBanish(game,player.id)) return fail('Kycoo impede banir monstros do Cemiterio para Skull Lair.');
    if (!Number(card.lonSkullPendingPaidCount)) {
      const choices=lonSkullTargets(game,player);
      if(!choices.length) return fail('Skull Lair exige um monstro face-up de Nivel equivalente ao custo disponivel no seu Cemiterio.');
      if(!openEffectMultiChoice(game,player,card,def.key,choices,'Skull Lair: selecione 1 monstro face-up para destruir.',
        1,1,'lon_skull_target',{type:asChainResponse?'CHAIN_ACTIVATE':'ACTIVATE_EFFECT',source:'spell',slot:sourceIndex}))
        return fail('Nao foi possivel abrir a escolha de Skull Lair.');
      return succeeds({choicePending:true,effectKey:def.key});
    }
    const target=resolveCardRef(game,card.lonSkullPendingTarget);
    if (!target || target.zone!=='monster' || target.card.faceDown || !isMonster(target.card)
      || Number(target.card.level ?? target.card.level_value)!==Number(card.lonSkullPendingPaidCount))
      return fail('Skull Lair: alvo inexistente ou Nivel invalido.');
  }
  if (def.key === 'bazoo_the_soul_eater') {
    if (asChainResponse || sourceZone !== 'monster' || !['MAIN1','MAIN2'].includes(game.phase)
      || Number(game.activePlayerId) !== Number(player.id) || isSkillDrainActive(game))
      return fail('Bazoo so ativa seu efeito na sua Fase Principal e sem Skill Drain.');
    if (!Number(card.lonBazooPendingPaidCount)) {
      const fieldCost=lonSpiritEliminationActive(game,player);
      const choices=lonSpiritBanishCostCandidates(game,player,card);
      if(!choices.length) return fail('Bazoo exige pelo menos um monstro valido para o custo de banimento.');
      if(!openEffectMultiChoice(game,player,card,def.key,choices,
        `Bazoo: selecione de 1 a 3 monstros seus ${fieldCost?'do campo':'no Cemiterio'} para banir como custo.`,1,Math.min(3,choices.length),
        'lon_bazoo_banish_cost',{type:'ACTIVATE_EFFECT',source:'monster',slot:sourceIndex}))
        return fail('Nao foi possivel escolher os monstros para o custo de Bazoo.');
      return succeeds({choicePending:true,effectKey:def.key,costChoicePending:true});
    }
  }
  if (def.key === 'tornado_wall' && !isPsvUmiFaceUp(game))
    return fail('Tornado Wall exige que Umi esteja ativo em uma Zona de Campo.');
  if (['lady_panther','crimson_sentry','the_forgiving_maiden'].includes(def.key)) {
    if (asChainResponse || sourceZone !== 'monster' || isSkillDrainActive(game)
      || Number(game.activePlayerId) !== Number(player.id) || !['MAIN1','MAIN2'].includes(game.phase))
      return fail('Este efeito exige o monstro face-up na sua Fase Principal, sem Skill Drain.');
    if (!player.graveyard.some(monster => lonBattleDestroyedInOwnGraveyard(game,player,monster)))
      return fail('Nenhum monstro seu foi destruído em batalha neste turno e permanece no Cemitério.');
  }
  if (def.key === 'return_of_the_doomed') {
    if (!player.graveyard.some(monster => lonBattleDestroyedInOwnGraveyard(game,player,monster)))
      return fail('Return of the Doomed exige um monstro seu destruído em batalha neste turno no Cemitério.');
    if (!player.hand.some(item => item !== card && isMonster(item)))
      return fail('Return of the Doomed exige descartar um Monstro da mão como custo.');
  }
  if (['hysteric_fairy','amazoness_archer'].includes(def.key)) {
    if (asChainResponse || sourceZone!=='monster' || isSkillDrainActive(game))
      return fail('Ative este efeito de monstro durante sua Fase Principal com efeito não negado.');
    if (!Array.isArray(action.lonTributeSlots)) {
      const candidates=player.field.monsters.map((monster,slot)=> monster && isMonster(monster)
        ? {card:monster,ownerId:Number(player.id),slot,ref:{ownerId:Number(player.id),zone:'monster',slot,...(monster.instanceId?{instanceId:monster.instanceId}:{})}} : null).filter(Boolean);
      if (candidates.length<2) return fail('Este efeito exige 2 monstros seus como Tributo.');
      if (!openEffectMultiChoice(game,player,card,def.key,candidates,
        `${card.name}: escolha exatamente 2 monstros seus para tributar (custo de ativação).`,2,2,
        'lon_tribute_two_cost',{type:'ACTIVATE_EFFECT',source:'monster',slot:sourceIndex}))
        return fail('Não foi possível selecionar os 2 Tributos.');
      return succeeds({choicePending:true,effectKey:def.key,costChoicePending:true});
    }
    const slots=action.lonTributeSlots.map(Number);
    if (slots.length!==2 || new Set(slots).size!==2 || slots.some(slot=>!Number.isInteger(slot)
      || slot<0 || slot>=5 || !isMonster(player.field.monsters[slot])))
      return fail('Selecione exatamente 2 monstros válidos como Tributo.');
  }
  if (def.key === 'obelisk_the_tormentor') {
    if (asChainResponse || !['MAIN1','MAIN2'].includes(game.phase) || Number(game.activePlayerId) !== Number(player.id))
      return fail('Obelisco só ativa esse efeito na sua Fase Principal.');
    if (isSkillDrainActive(game)) return fail('Skill Drain está negando o efeito de Obelisco.');
    if (!Array.isArray(action.obeliskTributeSlots)) {
      const candidates = player.field.monsters.map((monster,slot)=> monster && isMonster(monster) ? {
        card:monster, ownerId:Number(player.id), slot,
        ref:{ownerId:Number(player.id),zone:'monster',slot,...(monster.instanceId?{instanceId:monster.instanceId}:{})}
      }:null).filter(Boolean);
      if (candidates.length < 2) return fail('Obelisco exige 2 monstros seus para oferecer como Tributo.');
      if (!openEffectMultiChoice(game,player,card,def.key,candidates,
        'Obelisco: escolha exatamente 2 monstros seus para oferecer como Tributo (custo de ativação).',2,2,
        'obelisk_tribute_cost',{type:'ACTIVATE_EFFECT',source:'monster',slot:sourceIndex}))
        return fail('Não foi possível abrir a seleção de Tributos do Obelisco.');
      return succeeds({choicePending:true,effectKey:def.key,costChoicePending:true});
    }
    const slots = action.obeliskTributeSlots;
    if (slots.length !== 2 || new Set(slots.map(Number)).size !== 2
      || slots.some(slot=>!Number.isInteger(Number(slot)) || Number(slot)<0 || Number(slot)>4 || !isMonster(player.field.monsters[Number(slot)])))
      return fail('Selecione exatamente 2 monstros seus válidos para o custo de Obelisco.');
  }
  if (def.key === 'the_flute_of_summoning_dragon') {
    // O texto exige Lord of D. no campo para ativar e resolver; Dragões/zonas
    // disponíveis são verificados na resolução, pois a carta diz 'até 2'.
    if (!isLordOfDFaceUp(game)) return fail('The Flute of Summoning Dragon exige que Lord of D. esteja com a face para cima no campo.');
  }
  if (def.key === 'elegant_egotist') {
    if (!hasFaceUpHarpieLady(player)) return fail('Elegant Egotist exige que você controle Harpie Lady com a face para cima.');
    if (player.field.monsters.every(monster => monster !== null)) return fail('Elegant Egotist exige uma Zona de Monstros livre.');
    if (![...player.hand, ...player.deck].some(item => isMonster(item) && isHarpieLadySistersCard(item))) {
      return fail('Não há Harpie Lady Sisters na sua mão ou no Deck para Invocar.');
    }
  }
  if (def.key === 'thunder_dragon' && !player.deck.some(item => normalizeEffectText(item?.name) === 'thunder dragon')) return fail('Thunder Dragon exige pelo menos uma cópia de Thunder Dragon no Deck para buscar.');
  if (def.key === 'mushroom_man_2') {
    const opponent = game.players[opponentIdFor(game, player.id)];
    if (sourceZone !== 'monster' || card.faceDown || !finalPhaseAllowed
      || Number(game.finalPhaseWindow?.turnPlayerId) !== Number(player.id)
      || Number(game.activePlayerId) !== Number(player.id)) {
      return fail('Mushroom Man #2 só pode transferir o controle durante a Fase Final do seu próprio controlador.');
    }
    if (Number(player.lifePoints) <= 500) return fail('Mushroom Man #2 exige mais de 500 LP para pagar o custo e transferir o controle.');
    if (!opponent?.field?.monsters?.some(monster => monster === null)) return fail('Mushroom Man #2 exige uma Zona de Monstros livre do oponente.');
  }
  if (def.key === 'type_zero_magic_crusher' && card.activated && !card.faceDown && !player.hand.some(isSpellCardOnly)) return false;
  if (def.key === 'gamble' && (player.hand.length > 2 || Number(game.players[opponentIdFor(game, player.id)]?.hand?.length ?? 0) < 6))
    return fail('Gamble exige ao menos 6 cartas na mão do oponente e no máximo 2 cartas na sua própria mão.');
  if (def.key === 'monster_recovery' && !player.field.monsters.some(item => item && Number(item.ownerId ?? player.id) === Number(player.id)))
    return fail('Monster Recovery exige um monstro próprio no campo.');
  if (def.key === 'scapegoat') {
    const free = player.field.monsters.filter((card,slot) => card === null && !isPsvMonsterZoneBlocked(game,player.id,slot)).length;
    if (free < 4 || player.joeySummonedThisTurn || Number(player.joeyScapegoatLockTurn) === Number(game.turn))
      return fail('Scapegoat exige 4 zonas de monstros livres e nenhuma Invocação anterior neste turno.');
  }
  if (Number(player.joeyScapegoatLockTurn) === Number(game.turn) &&
      ['monster_reborn','premature_burial','call_of_the_haunted','the_flute_of_summoning_dragon',
       'last_will','elegant_egotist','insect_imitation','the_shallow_grave'].includes(def.key))
    return fail('Scapegoat impede outras Invocações neste turno.');
  if (def.key === 'pot_of_greed' && player.deck.length < 2) return fail('Pote da Ganância exige pelo menos 2 cartas no Deck para ser ativado.');
  if (def.key === 'dark_factory_mass_production' && player.graveyard.filter(normalMonster).length < 2) return fail('Fábrica Sombria exige 2 Monstros Normais no seu Cemitério.');

  if (def.key === 'blast_juggler' && (asChainResponse || game.phase !== 'STANDBY' || Number(game.activePlayerId) !== Number(player.id) || sourceZone !== 'monster' || card.faceDown)) return fail('Blast Juggler só pode ser ativado pelo seu controlador, com a face para cima, durante a Fase de Preparação.');
  if (def?.kind === 'trap' && isPsvJinzoActive(game)) return fail('Jinzo impede ativar Armadilhas enquanto estiver com a face para cima.');
  if (def.key === 'patrol_robo' && (asChainResponse || game.phase !== 'STANDBY' || Number(game.activePlayerId) !== Number(player.id) || sourceZone !== 'monster' || card.faceDown || isSkillDrainActive(game))) return fail('Patrol Robo só pode ativar seu efeito opcional quando está com a face para cima, durante a Fase de Preparação do seu controlador e sem o efeito negado.');
  const standbyMonsterEffectAllowed = Boolean(!asChainResponse && game.phase === 'STANDBY' && Number(game.activePlayerId) === Number(player.id) && sourceZone === 'monster' && !card.faceDown && (def.key === 'blast_juggler' || def.timing === 'standby'));
  const standbySpellEffectAllowed = Boolean(!asChainResponse && game.phase === 'STANDBY'
    && Number(game.activePlayerId) === Number(player.id) && ['hand', 'spell'].includes(sourceZone)
    && def.key === 'curse_of_fiend' && (sourceZone !== 'spell' || Number(card.setTurn ?? game.turn) < Number(game.turn)));
  const battleFieldActivationAllowed = Boolean(!asChainResponse && game.phase === 'BATTLE' && Number(game.activePlayerId) === Number(player.id)
    && sourceZone === 'spell' && Number(card.setTurn ?? game.turn) < Number(game.turn)
    && ((def.kind === 'trap' && !['attack', 'summon', 'negate'].includes(def.timing)) || (def.kind === 'spell' && def.quick))
    && (!card.activated || !def.continuous || def.key === 'skull_lair') && (card.faceDown || def.key === 'skull_lair' || (def.kind === 'spell' && def.quick)));
  const battleHandQuickSpellAllowed = Boolean(!asChainResponse && sourceZone === 'hand'
    && canActivateQuickSpellFromHandInBattle(game, player, card));
  if (!asChainResponse && !isMainPhase(game) && !finalPhaseAllowed && !standbyMonsterEffectAllowed && !standbySpellEffectAllowed
    && !battleFieldActivationAllowed && !battleHandQuickSpellAllowed) return fail('Na Fase de Batalha, ative apenas Magias Rápidas da mão no seu próprio turno ou Magias Rápidas/Armadilhas colocadas em turno anterior.');
  if (finalPhaseAllowed && !cardCanRespondFromZone(game, player, card, sourceZone, sourceIndex, finalPhaseContext(finalPhaseTurnPlayer), 0)) return fail('Esta carta não possui uma ativação legal disponível na Fase Final.');
  if (source === 'spell' && !card.faceDown && def.kind !== 'spell' && !(def.key === 'type_zero_magic_crusher' && card.activated) && !(asChainResponse && def.key === 'ultimate_offering' && card.activated) && !(def.key === 'skull_lair' && card.activated) && !(asChainResponse && def.key === 'jam_defender' && card.activated)) return fail('A carta não pode ser ativada desta zona.');
  if (source === 'spell' && card.faceDown && def.kind === 'trap' && Number(card.setTurn ?? game.turn) >= Number(game.turn)) return fail('A Armadilha precisa estar colocada desde um turno anterior.');
  if (!asChainResponse && ['attack', 'summon', 'negate', 'setMonster', 'damage'].includes(def.timing)) return fail('Este efeito só pode ser ativado em resposta a um evento compatível.');

  if (asChainResponse && source === 'hand') {
    if (def.key === 'kuriboh') {
      if (!game.chain || game.chain.context?.kind !== 'attack' || Number(game.chain.context.playerId) === Number(player.id)
        || Number(game.activePlayerId) === Number(player.id)) return fail('Kuriboh só pode responder da mão a um ataque declarado pelo oponente.');
    } else if (!def.quick || def.kind !== 'spell' || Number(game.activePlayerId) !== Number(player.id)) {
      return fail('Da mão, somente uma Magia Rápida durante seu próprio turno ou um efeito de mão explicitamente compatível pode responder a uma corrente.');
    }
  }

  if (asChainResponse) {
    if (source === 'monster' && GUARDIAN_DAMAGE_EFFECT_KEYS.has(def.key)
      && !guardianDamageCanRespond(game, player, card, sourceIndex, game.chain?.context)) {
      return fail('Este Guardião só pode responder quando ele próprio, face-up, é o alvo do ataque durante o turno do oponente.');
    }
    const top = game.chain.links.at(-1);
    const topSpeed = Number(top?.speed || 0);
    if (!canCardRespond(game, def, game.chain.context, player.id, topSpeed, card)) return fail('Este efeito não pode responder a esta janela ou sua velocidade é insuficiente.');
    if (['solemn_judgment', 'dark_bribe', 'magic_jammer', 'magic_drain', 'seven_tools_of_the_bandit', 'horn_of_heaven', 'fake_trap', 'gryphon_wing'].includes(def.key)
      && !responseTargetExists(game, def, game.chain.context, player.id, card)) return fail('Esta carta só pode negar uma ativação ou Invocação compatível.');
  }

  // Os custos que exigem escolha sempre abrem um painel; nunca descartam nem tributam automaticamente.
  const needsHandDiscard = ['tribute_to_the_doomed', 'magic_jammer', 'return_of_the_doomed'].includes(def.key) || (def.key === 'type_zero_magic_crusher' && card.activated && !card.faceDown);
  if (needsHandDiscard && !action.costCardRef) {
    const candidates = player.hand.map((item, index) => ({ card: item, index }))
      .filter(entry => (def.key !== 'type_zero_magic_crusher' || isSpellCardOnly(entry.card))
        && (def.key !== 'return_of_the_doomed' || isMonster(entry.card)))
      .filter(entry => entry.card !== card && !(entry.card.instanceId && entry.card.instanceId === card.instanceId))
      .map(({ card: candidate, index }) => ({ card: candidate, ownerId: Number(player.id),
        ref: { ownerId: Number(player.id), zone: 'hand', index, ...(candidate.instanceId ? { instanceId: candidate.instanceId } : {}) } }));
    if (!candidates.length) return fail(`${card.name} exige descartar outra carta da mão como custo.`);
    const prompt = def.key === 'return_of_the_doomed' ? 'Return of the Doomed: escolha um Monstro para descartar como custo.'
      : def.key === 'type_zero_magic_crusher' ? 'Type Zero Magic Crusher: escolha 1 Magia da sua mão para descartar como custo de 500 de dano.' : def.key === 'magic_jammer'
      ? 'Magic Jammer: escolha 1 carta da sua mão para descartar como custo de negar a Magia.'
      : 'Escolha 1 carta da sua mão para descartar como custo de Tributo aos Condenados.';
    const filterKey = `${def.key}_discard`;
    if (!openEffectCostChoice(game, player, card, candidates, prompt,
      { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
        ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }),
        ...(action.target ? { target: action.target } : {}) }, filterKey)) {
      return fail('Não foi possível abrir a escolha da carta a descartar.');
    }
    return succeeds({ choicePending: true, effectKey: def.key, costChoicePending: true });
  }
  if(def.key==='chosen_one') {
    if(asChainResponse || sourceZone!=='hand' && sourceZone!=='spell' || !['MAIN1','MAIN2'].includes(game.phase)
      || Number(game.activePlayerId)!==Number(player.id))return fail('Chosen One so pode ser ativado na sua Fase Principal.');
    if(firstPsvFreeZone(game,player)<0 || lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id))
      return fail('Chosen One exige uma Zona de Monstros livre e Invocacao-Especial permitida.');
    const refs=action.lonChosenOneRefs;
    if(!Array.isArray(refs)) {
      const candidates=player.hand.map((item,index)=>({card:item,index}))
        .filter(({card:item})=>item!==card && isMonster(item) && !isRitualMonster(item) && !isExtraDeckMonster(item))
        .map(({card:item,index})=>({card:item,ownerId:Number(player.id),zone:'hand',index,
          ref:{ownerId:Number(player.id),zone:'hand',index,...(item.instanceId?{instanceId:item.instanceId}:{})}}));
      if(!candidates.length || player.hand.filter(item=>item!==card && isSpellOrTrap(item)).length<2)
        return fail('Chosen One exige 1 Monstro e 2 Magias ou Armadilhas restantes na mao.');
      const resumeAction={type:'ACTIVATE_EFFECT',source:action.source,
        ...(sourceZone==='hand'?{handIndex:Number(action.handIndex)}:{slot:Number(action.slot)})};
      if(!openEffectMultiChoice(game,player,card,def.key,candidates,'Chosen One: escolha o Monstro da sua mao.',
        1,1,'lon_chosen_monster',resumeAction))return fail('Nao foi possivel escolher um monstro.');
      return succeeds({choicePending:true,effectKey:def.key});
    }
    if(refs.length!==3 || !['attack','defense'].includes(action.lonChosenOnePosition))
      return fail('Chosen One exige tres cartas e posicao de Invocacao validas.');
    const found=refs.map(ref=>resolveCardRef(game,ref));
    if(found.some(item=>!item || item.zone!=='hand' || Number(item.player.id)!==Number(player.id))
      || new Set(found.map(item=>item.card)).size!==3 || found.some(item=>item.card===card)
      || !isMonster(found[0].card) || isRitualMonster(found[0].card) || isExtraDeckMonster(found[0].card)
      || !found.slice(1).every(item=>isSpellOrTrap(item.card)))return fail('Chosen One: a selecao das tres cartas nao corresponde a mao atual.');
  }
  if (def.key === 'final_destiny' && !action.finalDestinyCostPaid) {
    const candidates = player.hand.map((item, index) => ({ card: item, index }))
      .filter(entry => !(sourceZone === 'hand' && (entry.card === card
        || (card.instanceId && entry.card?.instanceId === card.instanceId))))
      .map(({ card: candidate, index }) => ({ card: candidate, ownerId: Number(player.id), zone: 'hand', index,
        ref: { ownerId: Number(player.id), zone: 'hand', index, ...(candidate.instanceId ? { instanceId: candidate.instanceId } : {}) } }));
    if (candidates.length < 5) return fail('Final Destiny exige cinco outras cartas na sua mão para pagar o custo de ativação.');
    const resumeAction = { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
      ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }),
      finalDestinyCostPaid: true };
    if (!openEffectMultiChoice(game, player, card, def.key, candidates,
      'Final Destiny: escolha exatamente 5 cartas da sua mão para descartar como custo de ativação.',
      5, 5, 'final_destiny_discard', resumeAction)) return fail('Não foi possível abrir a seleção de cinco cartas para Final Destiny.');
    return succeeds({ choicePending: true, effectKey: def.key, costChoicePending: true });
  }
  const needsOwnTribute = def.key === 'horn_of_heaven';
  if (needsOwnTribute && !action.costCardRef) {
    const candidates = player.field.monsters.map((item, slot) => ({ card: item, slot, ownerId: Number(player.id) }))
      .filter(entry => entry.card && isMonster(entry.card))
      .map(({ card: candidate, slot }) => ({ card: candidate, ownerId: Number(player.id), zone: 'monster', index: slot,
        ref: { ownerId: Number(player.id), zone: 'monster', slot, ...(candidate.instanceId ? { instanceId: candidate.instanceId } : {}) } }));
    if (!candidates.length) return fail('Horn of Heaven exige oferecer 1 monstro seu como Tributo.');
    if (!openEffectCostChoice(game, player, card, candidates, 'Horn of Heaven: escolha 1 monstro seu para oferecer como Tributo.',
      { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
        ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }) }, 'horn_of_heaven_tribute')) {
      return fail('Não foi possível abrir a escolha do monstro para tributar.');
    }
    return succeeds({ choicePending: true, effectKey: def.key, costChoicePending: true });
  }

  if (def.key === 'prohibition') {
    if (action.psvDeclaredName && !PSV_PUBLIC_CARD_NAMES.some(name=>normalizeEffectText(name)===normalizeEffectText(action.psvDeclaredName)))
      return fail('Prohibition exige declarar o nome de uma carta do catálogo público.');
    if (!action.psvDeclaredName) {
      game.pendingChoice={id:makeChoiceId(game,'psv-prohibition',PSV_PUBLIC_CARD_NAMES.length),type:'psv_prohibition_name',
        playerId:Number(player.id),sourceCard:{...card},effectKey:def.key,
        resumeAction:{type:asChainResponse?'CHAIN_ACTIVATE':'ACTIVATE_EFFECT',source:action.source,
          ...(action.source==='spell'?{slot:Number(action.slot)}:{handIndex:Number(action.handIndex)})},
        prompt:'Prohibition: declare o nome da carta que nenhum duelista poderá utilizar (as cartas já em campo são preservadas).',
        candidates:PSV_PUBLIC_CARD_NAMES.map((name,index)=>({choiceId:makeChoiceId(game,'psv-prohibition-name',index),name,
          ownerId:Number(player.id),card:{id:0,name,type:'Nome de carta'}}))};
      return succeeds({choicePending:true,effectKey:def.key});
    }
  }
  if (['dna_surgery','the_regulation_of_tribe'].includes(def.key) && !action.psvDeclaredType) {
    game.pendingChoice = {id:makeChoiceId(game,'psv-dna',PSV_MONSTER_TYPES.length),type:'psv_dna_type',
      playerId:Number(player.id),sourceCard:{...card},effectKey:def.key,
      resumeAction:{type:asChainResponse?'CHAIN_ACTIVATE':'ACTIVATE_EFFECT',source:action.source,
        ...(action.source==='spell'?{slot:Number(action.slot)}:{handIndex:Number(action.handIndex)})},
      prompt:def.key === 'dna_surgery' ? 'DNA Surgery: declare o Tipo que todos os monstros face-up terão enquanto a Armadilha estiver ativa.' : 'The Regulation of Tribe: declare o Tipo de monstro que não poderá declarar ataques.',
      candidates:PSV_MONSTER_TYPES.map((monsterType,i)=>({choiceId:makeChoiceId(game,'dna-type',i),monsterType,
        ownerId:Number(player.id),card:{id:0,name:monsterType.toUpperCase(),type:'Tipo de monstro'}}))};
    return succeeds({choicePending:true,effectKey:def.key});
  }
  if (def.key === 'ground_collapse') {
    const zones = Array.isArray(action.psvBlockedZones) ? action.psvBlockedZones : [];
    if (zones.length > 2 || zones.some(z=>!z || !Number.isInteger(z.slot) || z.slot<0 || z.slot>4
      || !game.players[Number(z.playerId)] || game.players[Number(z.playerId)].field.monsters[z.slot]
      || isPsvMonsterZoneBlocked(game,z.playerId,z.slot))
      || new Set(zones.map(z=>`${z.playerId}:${z.slot}`)).size!==zones.length)
      return fail('Ground Collapse exige zonas livres, distintas e não bloqueadas.');
    if (zones.length < 2) {
      const candidates=[];
      for(const id of game.playerOrder) for(let slot=0;slot<5;slot++){
        if(game.players[id].field.monsters[slot] || isPsvMonsterZoneBlocked(game,id,slot)
          || zones.some(z=>Number(z.playerId)===Number(id)&&Number(z.slot)===slot))continue;
        candidates.push({choiceId:makeChoiceId(game,'psv-ground',candidates.length),zone:{playerId:Number(id),slot},
          ownerId:Number(id),card:{id:0,name:`Zona de Monstros ${slot+1} de ${game.players[id].username}`,type:'Zona vazia'}});
      }
      if(candidates.length<2-zones.length)return fail('Ground Collapse exige 2 zonas vazias disponíveis no campo.');
      game.pendingChoice={id:makeChoiceId(game,'psv-ground-select',candidates.length),type:'psv_ground_zone',
        playerId:Number(player.id),sourceCard:{...card},effectKey:def.key,zones,
        resumeAction:{type:asChainResponse?'CHAIN_ACTIVATE':'ACTIVATE_EFFECT',source:action.source,
          ...(action.source==='hand'?{handIndex:Number(action.handIndex)}:{slot:Number(action.slot)})},
        prompt:zones.length?'Ground Collapse: escolha a segunda Zona de Monstros.':'Ground Collapse: escolha a primeira Zona de Monstros.',candidates};
      return succeeds({choicePending:true,effectKey:def.key});
    }
  }
  // Earthshaker: o controlador escolhe dois Atributos distintos antes da ativação.
  if (def.key === 'earthshaker') {
    const chosen = Array.isArray(action.psvAttributes) ? action.psvAttributes : [];
    const valid = ['dark','light','earth','water','fire','wind','divine'];
    if (chosen.length > 2 || chosen.some(x => !valid.includes(x)) || new Set(chosen).size !== chosen.length)
      return fail('Earthshaker exige dois Atributos válidos e diferentes.');
    if (chosen.length < 2) {
      const resumeAction = { type:asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source:action.source,
        ...(action.source === 'hand' ? { handIndex:Number(action.handIndex) } : { slot:Number(action.slot) }) };
      game.pendingChoice = { id:makeChoiceId(game,'psv-earthshaker-attribute',7), type:'psv_earthshaker_attribute',
        playerId:Number(player.id), sourceCard:{ ...card }, effectKey:def.key, firstAttribute:chosen[0] || null, resumeAction,
        prompt:chosen.length ? 'Earthshaker: escolha o segundo Atributo (diferente do primeiro).' : 'Earthshaker: escolha o primeiro Atributo.',
        candidates:valid.filter(x => !chosen.includes(x)).map((attribute,i) => ({ choiceId:makeChoiceId(game,'psv-earthshaker-attr',i),
          attribute, ownerId:Number(player.id), card:{ id:0, name:attribute.toUpperCase(), type:'Atributo' } })) };
      return succeeds({ choicePending:true, effectKey:def.key });
    }
  }
  // 7 Completed: o atributo +700 é escolhido pelo duelista antes de selecionar
  // o alvo e antes de abrir a corrente. A escolha não pode ser alterada depois.
  if (def.key === 'seven_completed' && !['atk', 'def'].includes(action.psvMode)) {
    game.pendingChoice = {
      id: makeChoiceId(game, 'seven-completed-mode', 2), type: 'psv_seven_completed_mode',
      playerId: Number(player.id), sourceCard: { ...card }, effectKey: def.key,
      prompt: '7 Completed: escolha se o monstro Máquina ganhará 700 ATK ou 700 DEF.',
      resumeAction: { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
        ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }) },
      candidates: [
        { choiceId: makeChoiceId(game, 'seven-completed-atk', 0), option: 'atk', ownerId: Number(player.id), card: { id: 0, name: '+700 ATK', type: 'Escolha de melhoria' } },
        { choiceId: makeChoiceId(game, 'seven-completed-def', 1), option: 'def', ownerId: Number(player.id), card: { id: 0, name: '+700 DEF', type: 'Escolha de melhoria' } }
      ]
    };
    return succeeds({ choicePending: true, effectKey: def.key, statChoicePending: true });
  }
  let targetResult;
  if (activeMagicalLabyrinth) {
    const attached = findMonsterByInstanceId(game, card.equippedToInstanceId);
    if (!attached || Number(attached.player.id) !== Number(player.id) || attached.card.faceDown
      || normalizeEffectText(attached.card.name) !== 'labyrinth wall') {
      return fail('Magical Labyrinth só pode usar seu procedimento enquanto estiver equipada a uma Labyrinth Wall sua com a face para cima.');
    }
    if (!player.deck.some(item => Number(item.id) === 63162310 || normalizeEffectText(item.name) === 'wall shadow')) {
      return fail('Não há Wall Shadow no seu Deck para Invocar por Magical Labyrinth.');
    }
    if (player.field.monsters.every(item => item !== null) && !Number.isInteger(attached.slot)) {
      return fail('Não há Zona de Monstros disponível para concluir o procedimento de Magical Labyrinth.');
    }
    targetResult = { ok: true, target: null };
  } else if (def.key === 'fairys_hand_mirror' && asChainResponse && action.target) {
    const originalLink = game.chain?.links?.at(-1);
    const legalTargets = fairyHandMirrorTargetCandidates(game, player.id, originalLink);
    const selectedTarget = resolveCardRef(game, action.target);
    const chosenIsLegal = Boolean(selectedTarget && selectedTarget.zone === 'monster'
      && legalTargets.some(candidate => candidate.ref?.instanceId
        ? candidate.ref.instanceId === selectedTarget.card.instanceId
        : candidate.card?.instanceId === selectedTarget.card.instanceId));
    if (!chosenIsLegal) return fail('Fairy’s Hand Mirror só pode redirecionar para outro monstro que seja alvo correto da Magia adversária.');
    targetResult = { ok: true, target: action.target };
  } else if (def.key === 'tailor_of_the_fickle' && action.equipRef) {
    const equipFound = resolveCardRef(game, action.equipRef);
    const legalTargets = tailorEquipTargetCandidates(game, equipFound);
    const selectedTarget = resolveCardRef(game, action.target);
    if (!equipFound || equipFound.zone !== 'spell' || !equipFound.card || equipFound.card.faceDown
      || !equipFound.card.activated || !getEffectDefinition(equipFound.card)?.equip
      || !selectedTarget || selectedTarget.zone !== 'monster'
      || !legalTargets.some(candidate => candidate.ref?.instanceId
        ? candidate.ref.instanceId === selectedTarget.card.instanceId
        : candidate.card?.instanceId === selectedTarget.card.instanceId)) {
      return fail('Tailor of the Fickle exige um Equipamento válido e outro monstro que seja um alvo correto para esse Equipamento.');
    }
    targetResult = { ok: true, target: action.target };
  } else if (def.key === 'tailor_of_the_fickle' && action.target) {
    const equipFound = resolveCardRef(game, action.target);
    const candidates = tailorEquipTargetCandidates(game, equipFound);
    if (!equipFound || equipFound.zone !== 'spell' || !equipFound.card || equipFound.card.faceDown
      || !equipFound.card.activated || !getEffectDefinition(equipFound.card)?.equip || !equipFound.card.equippedToInstanceId) {
      return fail('Tailor of the Fickle exige escolher um Card de Equipamento ativo e equipado a um monstro.');
    }
    if (!candidates.length) return fail('Não existe outro monstro que seja um alvo correto para esse Equipamento.');
    game.pendingChoice = { id: makeChoiceId(game, 'tailor-equip-target', candidates.length), type: 'tailor_equip_target',
      playerId: Number(player.id), sourceCard: { ...card }, effectKey: def.key,
      prompt: `Tailor of the Fickle: escolha outro alvo correto para ${equipFound.card.name}.`,
      minSelect: 1, maxSelect: 1, equipRef: { ...action.target },
      resumeAction: { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
        ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }) },
      candidates };
    game.log.push({ eventType: 'EFFECT_TARGET_CHOICE', playerId: Number(player.id), cardId: Number(card.id), cardName: card.name,
      message: `${card.name}: ${player.username} deve escolher o novo monstro para o Card de Equipamento selecionado.` });
    return succeeds({ choicePending: true, effectKey: def.key, secondTargetPending: true });
  } else if (action.target == null && !['none', 'context', 'harpieSummon'].includes(def.target)) {
    if (def.equip && sourceZone === 'hand' && player.field.spells.every(Boolean)) return fail('É necessária uma Zona de Magias/Armadilhas livre para equipar esta carta.');
    if (['monster_reborn', 'call_of_the_haunted'].includes(def.key) && (firstPsvFreeZone(game, player) < 0)) return fail('É necessária uma Zona de Monstros livre para ativar esta carta.');
    const targetDef = { ...def, sourceInstanceId: sourceZone === 'spell' || sourceZone === 'monster' ? card.instanceId : null };
    const candidates = effectTargetCandidates(game, player, targetDef);
    if (def.target === 'ownBanishedMonstersTriple' && candidates.length < 5) return fail('Miracle Dig exige pelo menos cinco monstros seus banidos.');
    if (def.target === 'blastJugglerTargets' && candidates.length < 2) return fail('Blast Juggler exige pelo menos 2 monstros face-up no campo com ATK atual de 1000 ou menos.');
    if (def.target === 'twoProngedAttack') {
      const ownCount = candidates.filter(candidate => Number(candidate.ownerId) === Number(player.id)).length;
      const rivalCount = candidates.length - ownCount;
      if (ownCount < 2 || rivalCount < 1) return fail('Two-Pronged Attack exige pelo menos 2 monstros seus e 1 monstro do oponente.');
    } else if (!candidates.length) {
      const noTargetMessages = {
        monster_reborn: 'Não há monstros que possam ser Invocados de um Cemitério.',
        call_of_the_haunted: 'Seu Cemitério não tem monstros válidos para Chamado dos Assombrados.',
        spellTrap: 'Não há Magias/Armadilhas no campo para escolher.',
        opponentSpellTrap: 'O oponente não controla Magias/Armadilhas para escolher.',
        graveyardMonster: 'Não há monstros elegíveis nos Cemitérios para escolher como alvo válido.',
        opponentDefenseMonster: 'O oponente não controla monstros em Posição de Defesa.',
        faceUpTrap: 'Não há Armadilhas com a face para cima para escolher.',
        monster: 'Não há monstros válidos para escolher como alvo.',
        anyMonster: 'Não há monstros válidos no campo para escolher como alvo.',
        fusionMonster: 'Não há Monstros de Fusão face-up no campo para escolher.',
        opponentMonster: 'O oponente não controla monstros para escolher como alvo.',
        opponentAttackMonster: 'O oponente não controla monstros em Posição de Ataque.',
        shareThePain: 'Share the Pain exige 1 monstro seu e 1 monstro do oponente.',
        ownBanishedMonstersTriple: 'Miracle Dig exige pelo menos cinco monstros seus banidos.',
        graveyardMonsterMulti: 'Não há monstros em Cemitério para banir.',
        graveyardCardMulti: 'Não há cartas nos Cemitérios para banir.',
        handMonsterMulti: 'Você não tem monstros na mão para descartar.',
        blastJugglerTargets: 'Blast Juggler exige pelo menos 2 monstros face-up no campo com ATK atual de 1000 ou menos.',
        setSpellTrap: 'Não há Magias/Armadilhas colocadas com a face para baixo para escolher.',
        deSpellTarget: 'De-Spell exige uma Magia com a face para cima ou uma Magia/Armadilha colocada.',
        patrolRoboTarget: 'Patrol Robo exige que o oponente tenha pelo menos uma carta colocada com a face para baixo.'
      };
      return fail(noTargetMessages[def.target] || 'Não há alvos válidos para este efeito.');
    }
    if (!openEffectTargetChoice(game, player, card, def, candidates, action, asChainResponse)) return fail('Não foi possível abrir uma escolha válida de alvo para este efeito.');
    return succeeds({ choicePending: true, effectKey: def.key });
  }
  if (targetResult) {
    // Tailor of the Fickle valida os dois alvos em etapas e guarda a referência do Equipamento.
  } else if (['ownBanishedMonstersTriple','twoProngedAttack', 'shareThePain', 'graveyardMonsterMulti', 'graveyardCardMulti', 'handMonsterMulti', 'blastJugglerTargets'].includes(def.target)) {
    targetResult = validateEffectMultiTargets(game, action.target, def.target, player.id);
  } else if (def.target === 'context') {
    const target = getContextTarget(game, game.chain?.context, def);
    if (def.key === 'trap_hole' && !target) return fail('A Invocação não corresponde à condição de Buraco Armadilha.');
    if (['eatgaboon', 'house_of_adhesive_tape'].includes(def.key) && !target) return fail(`${card.name}: a Invocação não corresponde à condição de ATK/DEF de 500 ou menos.`);
    if (['sakuretsu_armor', 'magic_cylinder', 'dimensional_prison'].includes(def.key) && !target) return fail('O monstro atacante já não está disponível.');
    targetResult = { ok: true, target };
  } else if (def.target === 'harpieSummon') targetResult = { ok: true, target: null };
  else targetResult = validateTarget(game, action.target, def.target, player.id);
  if (!targetResult.ok) return fail(targetResult.reason);
  const psvSpellTarget = targetResult.target && resolveCardRef(game, targetResult.target);
  if (psvSpellTarget?.zone === 'monster' && !['none','context'].includes(def.target) && isObeliskProtectedFromTarget(game, psvSpellTarget.card)) return fail('Obelisco não pode ser escolhido como alvo por efeitos de cartas.');
  if (psvSpellTarget?.zone === 'monster' && isPsvUmiImmuneToEffect(game, psvSpellTarget.card, def)) {
    return fail(`${psvSpellTarget.card.name} não é afetado por Magias enquanto Umi está no campo.`);
  }
  if (def.key === 'nobleman_of_crossout') {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || picked.zone !== 'monster' || !picked.card.faceDown || !isMonster(picked.card)) {
      return fail('Nobleman of Crossout exige um monstro colocado com a face para baixo.');
    }
  }
  if (['snatch_steal', 'spellbinding_circle'].includes(def.key)) {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || picked.zone !== 'monster' || Number(picked.player.id) === Number(player.id) || picked.card.faceDown) {
      return fail(`${card.name} exige um monstro do oponente com a face para cima.`);
    }
  }
  if (['darkness_approaches', 'book_of_moon'].includes(def.key) && isPsvLightInterventionActive(game)) return fail('Light of Intervention impede virar monstros para baixo.');
  if (def.key === 'darkness_approaches') {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || picked.zone !== 'monster' || picked.card.faceDown) return fail('Darkness Approaches exige um monstro com a face para cima no campo.');
    if (isMonsterBlockedBySpellbindingCircle(game, picked.card)) return fail('Spellbinding Circle impede que este monstro mude sua posição de batalha.');
    if (!action.darknessApproachesCostPaid) {
      const candidates = player.hand.map((item, index) => ({ card: item, index }))
        .filter(entry => sourceZone !== 'hand' || (entry.card !== card && !(card.instanceId && entry.card?.instanceId === card.instanceId)))
        .map(({ card: candidate, index }) => ({ card: candidate, ownerId: Number(player.id), zone: 'hand', index,
          ref: { ownerId: Number(player.id), zone: 'hand', index, ...(candidate.instanceId ? { instanceId: candidate.instanceId } : {}) } }));
      if (candidates.length < 2) return fail('Darkness Approaches exige descartar 2 outras cartas da sua mão como custo.');
      const resumeAction = { type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', source: action.source,
        ...(action.source === 'hand' ? { handIndex: Number(action.handIndex) } : { slot: Number(action.slot) }),
        target: targetResult.target, darknessApproachesCostPaid: true };
      if (!openEffectMultiChoice(game, player, card, def.key, candidates,
        'Darkness Approaches: escolha exatamente 2 cartas da sua mão para descartar como custo.', 2, 2,
        'darkness_approaches_discard', resumeAction)) return fail('Não foi possível abrir a seleção das duas cartas a descartar.');
      return succeeds({ choicePending: true, effectKey: def.key, costChoicePending: true });
    }
  }
  if (def.key === 'collected_power' && !getLonEquipCards(game).length) return fail('Collected Power exige pelo menos um Equipamento face-up no campo.');
  if (def.key === 'cocoon_of_evolution') {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || picked.zone !== 'monster' || Number(picked.player.id) !== Number(player.id)
      || picked.card.faceDown || normalizeEffectText(picked.card.name) !== 'petit moth') {
      return fail('Cocoon of Evolution só pode equipar da mão um Petit Moth seu com a face para cima.');
    }
  }
  if (def.target === 'opponentMonster') {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || picked.zone !== 'monster' || Number(picked.player.id) === Number(player.id)) return fail(`${card.name} exige um monstro controlado pelo oponente.`);
    if (def.key === 'ring_of_destruction' && (picked.card.faceDown || Number(picked.card.atk || 0) > Number(picked.player.lifePoints || 0))) {
      return fail('Anel da Destruição exige um monstro rival com a face para cima cujo ATK não seja maior que os LP dele.');
    }
    if (def.key === 'change_of_heart' && (firstPsvFreeZone(game, player) < 0)) return fail('Troca de Corações exige uma Zona de Monstros livre para assumir o controle do alvo.');
  }
  if (def.target === 'opponentSpellTrap') {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || !['spell', 'fieldSpell'].includes(picked.zone) || Number(picked.player.id) === Number(player.id) || !isSpellOrTrap(picked.card)) {
      return fail(`${card.name} exige uma Magia/Armadilha controlada pelo oponente.`);
    }
  }
  if (def.target === 'opponentDefenseMonster') {
    const picked = resolveCardRef(game, targetResult.target);
    if (!picked || picked.zone !== 'monster' || Number(picked.player.id) === Number(player.id) || (picked.card.position || 'attack') !== 'defense') return fail('Stop Defense exige um monstro do oponente em Posição de Defesa.');
  }
  if (def.equip && !activeMagicalLabyrinth) {
    const picked = resolveCardRef(game, targetResult.target);
    const compatible = Boolean(EQUIP_SPELL_EFFECTS[def.key]?.any) || (def.attribute
      ? normalizeAttribute(picked?.card?.attribute) === normalizeAttribute(def.attribute)
      : psvEffectiveMonsterRace(game, picked?.card) === normalizeRace(def.race));
    if (!picked || picked.zone !== 'monster' || picked.card.faceDown || !compatible) return fail(def.attribute
      ? `${card.name} só pode ser equipada a um monstro ${def.attribute} com a face para cima.`
      : `${card.name} exige um monstro compatível com a face para cima.`);
    if (EQUIP_SPELL_EFFECTS[def.key]?.ownSideOnly && Number(picked.player.id) !== Number(player.id)) return fail(`${card.name} só pode ser equipada a um monstro que você controla.`);
    if (EQUIP_SPELL_EFFECTS[def.key]?.equipOnlyToName && normalizeEffectText(picked.card.name) !== normalizeEffectText(EQUIP_SPELL_EFFECTS[def.key].equipOnlyToName)) return fail(`${card.name} só pode ser equipada a ${EQUIP_SPELL_EFFECTS[def.key].equipOnlyToName}.`);
    if (sourceZone === 'hand' && player.field.spells.every(Boolean)) return fail('É necessária uma Zona de Magias/Armadilhas livre para equipar esta carta.');
    if (def.key === 'snatch_steal' && (firstPsvFreeZone(game, player) < 0)) return fail('Snatch Steal exige uma Zona de Monstros livre para assumir o controle do alvo.');
  }
  if (def.key === 'swords_of_revealing_light' && sourceZone === 'hand' && player.field.spells.every(Boolean)) return fail('É necessária uma Zona de Magias/Armadilhas livre para Espadas da Luz Reveladora.');
  if (def.key === 'two_pronged_attack') {
    const opponent = game.players[opponentIdFor(game, player.id)];
    if (player.field.monsters.filter(Boolean).length < 2 || !opponent.field.monsters.some(Boolean)) {
      return fail('Two-Pronged Attack exige pelo menos 2 monstros seus e 1 monstro do oponente.');
    }
  }
  if (def.key === 'the_shallow_grave') {
    const rival = game.players[Number(opponentIdFor(game,player.id))];
    if (!rival || (firstPsvFreeZone(game, player) < 0) || (firstPsvFreeZone(game, rival) < 0)
      || !player.graveyard.some(canReviveFromGraveyard) || !rival.graveyard.some(canReviveFromGraveyard))
      return fail('The Shallow Grave exige um monstro Invocável no Cemitério e uma Zona de Monstros livre para cada jogador.');
  }
  let insectTribute = null;
  if (def.key === 'insect_imitation') {
    insectTribute = resolveCardRef(game,targetResult.target);
    const level = Number(insectTribute?.card?.level ?? insectTribute?.card?.level_value);
    if (!insectTribute || insectTribute.zone !== 'monster' || Number(insectTribute.player.id) !== Number(player.id)
      || !isMonster(insectTribute.card) || !Number.isInteger(level) || level < 1
      || !player.deck.some(candidate => isMonster(candidate) && !isExtraDeckMonster(candidate)
        && normalizeRace(candidate.race) === 'insect' && Number(candidate.level ?? candidate.level_value) === level + 1))
      return fail('Insect Imitation exige um Tributo válido e um Inseto de Nível exatamente 1 superior no seu Deck.');
  }
  if (def.key === 'fairy_guardian' && !player.graveyard.some(item => isSpellCardOnly(item)
    && item.lonOpponentSpellSentTurn != null && Number(item.lonOpponentSpellSentTurn)===Number(game.turn)))
    return fail('Fairy Guardian exige uma Magia enviada ao seu Cemitério pelo adversário neste turno.');
  if (def.key === 'miracle_dig' && player.banished.filter(item => isMonster(item) && Number(item.ownerId ?? player.id) === Number(player.id)).length < 5)
    return fail('Miracle Dig exige pelo menos 5 monstros seus banidos.');
  if (def.key === 'gravedigger_ghoul' && !game.players[opponentIdFor(game, player.id)].graveyard.some(isMonster)) return fail('Gravedigger Ghoul exige pelo menos um monstro no Cemitério do oponente.');
  if (['monster_reborn', 'call_of_the_haunted'].includes(def.key)) {
    const targetCard = resolveCardRef(game, targetResult.target)?.card;
    if (!targetCard || !canReviveFromGraveyard(targetCard)) return fail('Este monstro não pode ser Invocado do Cemitério por esta versão do motor.');
    if ((firstPsvFreeZone(game, player) < 0)) return fail('É necessária uma Zona de Monstros livre para ativar esta carta.');
    if (def.key === 'call_of_the_haunted' && Number(targetResult.target.ownerId) !== Number(player.id)) return fail('Chamado dos Assombrados só pode selecionar um monstro do seu Cemitério.');
  }
  if (def.cost === 'tributeSelf' && targetResult.target?.instanceId && targetResult.target.instanceId === card.instanceId) return fail('O monstro tributado como custo não pode ser escolhido como alvo do próprio efeito.');

  let selectedDiscard = null;
  if (['tribute_to_the_doomed', 'magic_jammer', 'type_zero_magic_crusher', 'return_of_the_doomed'].includes(def.key) && action.costCardRef) {
    selectedDiscard = resolveCardRef(game, action.costCardRef);
    if (!selectedDiscard || selectedDiscard.zone !== 'hand' || Number(selectedDiscard.player.id) !== Number(player.id)
      || (def.key === 'type_zero_magic_crusher' && !isSpellCardOnly(selectedDiscard.card))
      || (def.key === 'return_of_the_doomed' && !isMonster(selectedDiscard.card))
      || selectedDiscard.card === card || (selectedDiscard.card.instanceId && selectedDiscard.card.instanceId === card.instanceId)) {
      return fail(`${card.name} exige escolher outra carta da sua mão para descartar como custo.`);
    }
  }
  let selectedTribute = null;
  if (def.key === 'horn_of_heaven' && action.costCardRef) {
    selectedTribute = resolveCardRef(game, action.costCardRef);
    if (!selectedTribute || selectedTribute.zone !== 'monster' || Number(selectedTribute.player.id) !== Number(player.id)
      || !isMonster(selectedTribute.card)) {
      return fail('Horn of Heaven exige um monstro válido que você controla para oferecer como Tributo.');
    }
  }

  if (def.key === 'scroll_of_bewitchment') {
    const attrs=['dark','light','earth','water','fire','wind','divine'];
    if (action.lonDeclaredAttribute == null) {
      const candidates=attrs.map((attribute,index)=>({choiceId:makeChoiceId(game,'lon-scroll-attr',index),attribute,
        ownerId:Number(player.id),card:{id:0,name:attribute.toUpperCase(),type:'Atributo'}}));
      game.pendingChoice={id:makeChoiceId(game,'lon-scroll-choice',7),type:'lon_scroll_attribute',playerId:Number(player.id),
        sourceCard:{...card},prompt:'Scroll of Bewitchment: declare o Atributo do monstro equipado.',
        candidates,resumeAction:{...action,target:targetResult.target}};
      return succeeds({choicePending:true,effectKey:def.key});
    }
    if (!attrs.includes(String(action.lonDeclaredAttribute).toLowerCase())) return fail('Scroll of Bewitchment exige um Atributo válido.');
  }
  // Custos são pagos na ativação, antes de criar o elo da corrente.
  const activatesSpellFromHand = sourceZone === 'hand' && def.kind === 'spell' && isSpellCardOnly(card);
  const handActivationTax = activatesSpellFromHand ? chainEnergyCost(game, 1) : { cost: 0, copies: 0, actionCount: 0 };
  const additionalActivationCost = def.cost === 'pay1000' ? 1000
    : def.cost === 'pay800' ? 800
    : def.cost === 'pay500Control' ? 500 : 0;
  if (handActivationTax.cost && additionalActivationCost
    && Number(player.lifePoints) <= handActivationTax.cost + additionalActivationCost) {
    return fail(`Você precisa ter mais de ${handActivationTax.cost + additionalActivationCost} LP para pagar Chain Energy e o custo de ${card.name}.`);
  }
  if (handActivationTax.cost && def.cost === 'halfLP' && Number(player.lifePoints) - handActivationTax.cost <= 1) {
    return fail('Você não tem LP suficientes para pagar Chain Energy e metade dos seus pontos de vida.');
  }
  if (activatesSpellFromHand) {
    const energyPayment = payChainEnergy(game, player, 1, `ativar ${card.name} da mão`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para ativar ${card.name} da mão.`);
  }
  let ultimateOfferingPaidAtActivation = false;
  if (asChainResponse && def.key === 'ultimate_offering') {
    // O custo é pago ao ativar o efeito; não deve ser cobrado novamente na escolha do monstro.
    player.lifePoints -= 500;
    ultimateOfferingPaidAtActivation = true;
    game.log.push({ message: `${player.username} pagou 500 LP para ativar o efeito de Oferta Suprema.` });
  }
  if (def.cost === 'pay1000') {
    if (player.lifePoints <= 1000) return fail('Você precisa ter mais de 1000 LP para pagar este custo.');
    player.lifePoints -= 1000;
    game.log.push({ message: `${player.username} pagou 1000 LP para ativar ${card.name}.` });
  } else if (def.cost === 'pay800') {
    if (player.lifePoints <= 800) return fail('Você precisa ter mais de 800 LP para pagar o custo de Premature Burial.');
    player.lifePoints -= 800;
    game.log.push({ message: `${player.username} pagou 800 LP para ativar ${card.name}.` });
  } else if (def.cost === 'pay500Control') {
    if (player.lifePoints <= 500) return fail('Você precisa ter mais de 500 LP para pagar este custo.');
    player.lifePoints -= 500;
    game.log.push({ message: `${player.username} pagou 500 LP para transferir o controle de ${card.name}.` });
  } else if (def.cost === 'halfLP') {
    if (player.lifePoints <= 1) return fail('Você não tem LP suficientes para pagar metade dos seus pontos de vida.');
    const cost = Math.floor(player.lifePoints / 2);
    player.lifePoints -= cost;
    game.log.push({ message: `${player.username} pagou ${cost} LP para ativar ${card.name}.` });
  }
  let sourceAlreadyMoved = false;
  let magicalLabyrinthProcedurePaid = false;
  let magicalLabyrinthSummonSlot = null;
  if (activeMagicalLabyrinth) {
    const attached = findMonsterByInstanceId(game, card.equippedToInstanceId);
    if (!attached || Number(attached.player.id) !== Number(player.id)) return fail('Labyrinth Wall não está mais disponível para o Tributo.');
    magicalLabyrinthSummonSlot = Number(attached.slot);
    sendFieldMonsterToDestination(game, player.id, attached.slot, 'graveyard', { destroyed: false });
    sourceAlreadyMoved = true;
    magicalLabyrinthProcedurePaid = true;
    game.log.push({ message: `${player.username} ofereceu Labyrinth Wall como Tributo para ativar o efeito de ${card.name}.` });
  }
  if (selectedDiscard) {
    const [discarded] = selectedDiscard.list.splice(selectedDiscard.index, 1);
    moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || player, discarded, { ownerId: Number(discarded.ownerId ?? player.id), fromZone:'hand' });
    game.log.push({ message: `${player.username} descartou ${discarded.name} como custo de ${card.name}.` });
  }
  if (selectedTribute) {
    const liveSlot = player.field.monsters.findIndex(item => item && item.instanceId === selectedTribute.card.instanceId);
    if (liveSlot < 0) return fail('O monstro escolhido para o Tributo não está mais no campo.');
    sendFieldMonsterToDestination(game, player.id, liveSlot, 'graveyard', { destroyed: false });
    game.log.push({ message: `${player.username} ofereceu ${selectedTribute.card.name} como Tributo para ativar ${card.name}.` });
  }
  let psvInsectLevel = null;
  if (insectTribute) {
    psvInsectLevel = Number(insectTribute.card.level ?? insectTribute.card.level_value);
    const liveSlot = player.field.monsters.findIndex(item => item === insectTribute.card
      || (item && insectTribute.card.instanceId && item.instanceId === insectTribute.card.instanceId));
    if (liveSlot < 0) return fail('O monstro de Insect Imitation deixou de estar no campo.');
    const paid = sendFieldMonsterToDestination(game, player.id, liveSlot, 'graveyard', {destroyed:false});
    if (!paid) return fail('Não foi possível oferecer o monstro como Tributo para Insect Imitation.');
    game.log.push({message:`${player.username} ofereceu ${paid.name} como Tributo de Insect Imitation.`});
  }
  if (['hysteric_fairy','amazoness_archer'].includes(def.key)) {
    const slots=action.lonTributeSlots.map(Number);
    if (slots.length!==2 || new Set(slots).size!==2 || slots.some(slot=>!isMonster(player.field.monsters[slot])))
      return fail('Os monstros a tributar deixaram de estar em campo.');
    if (slots.includes(sourceIndex)) sourceAlreadyMoved=true;
    for (const slot of slots) {
      const name=player.field.monsters[slot].name;
      sendFieldMonsterToDestination(game,player.id,slot,'graveyard',{destroyed:false});
      game.log.push({eventType:'EFFECT_COST',playerId:Number(player.id),cardName:card.name,
        message:`${player.username} ofereceu ${name} como Tributo para ${card.name}.`});
    }
  }
  if (def.key === 'obelisk_the_tormentor') {
    const slots=action.obeliskTributeSlots.map(Number);
    // All slots are validated before moving any monster (cost paid once, at activation).
    if (slots.length!==2 || new Set(slots).size!==2 || slots.some(slot=>!player.field.monsters[slot] || !isMonster(player.field.monsters[slot])))
      return fail('Não há dois Tributos válidos para Obelisco.');
    const sourceIsTributed=slots.includes(sourceIndex);
    if (!sourceIsTributed) player.field.monsters[sourceIndex].obeliskAttackForbiddenTurn=Number(game.turn);
    else sourceAlreadyMoved=true;
    for (const slot of slots) {
      const name=player.field.monsters[slot].name;
      sendFieldMonsterToDestination(game,player.id,slot,'graveyard',{destroyed:false});
      game.log.push({eventType:'EFFECT_COST',playerId:Number(player.id),cardName:card.name,
        message:`${player.username} ofereceu ${name} como Tributo para ativar Obelisco.`});
    }
  }
  if (def.cost === 'tributeSelf' && sourceZone === 'monster') {
    const current = player.field.monsters[sourceIndex];
    if (!current || current.instanceId !== card.instanceId) return fail('O monstro usado como custo não está mais na zona.');
    sendFieldMonsterToDestination(game, player.id, sourceIndex, 'graveyard', { destroyed: false });
    sourceAlreadyMoved = true;
  } else if (sourceZone === 'hand') {
    const currentSourceIndex = player.hand.indexOf(card);
    if (currentSourceIndex < 0) return fail('A carta que deseja ativar não está mais na mão.');
    const [removed] = player.hand.splice(currentSourceIndex, 1);
    card = removed;
    if (['kuriboh', 'thunder_dragon'].includes(def.key)) {
      moveCardToGraveyard(game, game.players[Number(card.ownerId)] || player, card, { ownerId: Number(card.ownerId ?? player.id) });
      sourceAlreadyMoved = true;
      game.log.push({ message: `${player.username} descartou ${card.name} da mão como custo de seu efeito.` });
    }
    if ((options.deferSpellTrapReveal || (def.continuous && def.kind === 'spell' && !def.equip)) && isSpellOrTrap(card)) {
      if (isFieldSpellCard(card)) {
        // A Zona de Campo é independente para cada duelista: substituir o Campo
        // próprio não envia a Magia de Campo do oponente ao Cemitério.
        if (player.field.fieldSpell) sendFieldZoneSpellToGraveyard(game, player.id);
        player.field.fieldSpell = { ...card, ownerId: Number(card.ownerId ?? player.id), faceDown: false,
          activated: true, isFieldSpell: true, activationPending: true };
        activationPreviewZone = 'fieldSpell';
      } else {
        const slot = player.field.spells.findIndex(item => item === null);
        if (slot < 0) {
          player.hand.push(card);
          return fail('Todas as 5 Zonas de Magias/Armadilhas estão ocupadas; não é possível ativar uma Magia da mão.');
        }
        player.field.spells[slot] = { ...card, ownerId: Number(card.ownerId ?? player.id), faceDown: false,
          activated: true, activationPending: true };
        activationPreviewZone = 'spell';
        activationPreviewSlot = slot;
      }
    }
  } else if (sourceZone === 'spell' && !activeMagicalLabyrinth) {
    player.field.spells[sourceIndex].faceDown = false;
    player.field.spells[sourceIndex].activated = true;
  }
  if (sourceZone === 'monster' && !sourceAlreadyMoved && !['cannon_soldier', 'catapult_turtle', 'the_little_swordsman_of_aile', 'obelisk_the_tormentor', 'the_winged_dragon_of_ra','hysteric_fairy','amazoness_archer','jowgen_the_spiritualist'].includes(def.key) && !GUARDIAN_DAMAGE_EFFECT_KEYS.has(def.key)) player.field.monsters[sourceIndex].effectUsedTurn = game.turn;
  if (sourceZone === 'monster' && GUARDIAN_DAMAGE_EFFECT_KEYS.has(def.key)) player.field.monsters[sourceIndex].guardianDamageEffectUsed = true;

  if (card.psvBorrowedByGraverobber && sourceZone === 'hand') {
    player.lifePoints -= 2000;
    game.log.push({eventType:'EFFECT_RESOLVED',playerId:Number(player.id),cardName:'Graverobber',
      message:`Graverobber: ${player.username} sofreu 2000 de dano ao ativar ${card.name} do Cemitério adversário.`});
    finishIfLifePointsReachedZero(game);
  }
  // Jowgen: custo aleatorio pago ANTES de colocar o efeito na corrente.
  if (def.key === 'jowgen_the_spiritualist') {
    if (!player.hand.length || isBanisherOfTheLightActive(game)) return fail('Jowgen: o custo exige enviar uma carta da mao ao Cemiterio.');
    const randomIndex = Math.floor(Math.random() * player.hand.length);
    const [discarded] = player.hand.splice(randomIndex, 1);
    moveCardToGraveyard(game, game.players[Number(discarded.ownerId)] || player, discarded,
      {fromZone:'hand',psvForcedDiscard:true});
    game.log.push({eventType:'EFFECT_COST',playerId:Number(player.id),cardId:41855169,
      message:`Jowgen the Spiritualist: ${player.username} descartou aleatoriamente ${discarded.name} como custo.`});
  }
  const link = makeChainLink(game, player, card, def, sourceZone, sourceIndex, targetResult.target, sourceAlreadyMoved);
  if (magicalLabyrinthProcedurePaid) {
    link.magicalLabyrinthProcedurePaid = true;
    link.magicalLabyrinthSummonSlot = magicalLabyrinthSummonSlot;
  }
  if (def.key === 'insect_imitation') link.psvInsectLevel = psvInsectLevel;
  if (def.key === 'prohibition') link.psvDeclaredName = action.psvDeclaredName;
  if (def.key === 'seven_completed') link.psvMode = action.psvMode;
  if (def.key === 'scroll_of_bewitchment') link.lonDeclaredAttribute=String(action.lonDeclaredAttribute).toLowerCase();
  if (def.key === 'deal_of_phantom') link.lonPhantomCountOnActivation = player.graveyard.filter(isMonster).length;
  if (def.key === 'chosen_one') {link.lonChosenOneRefs=action.lonChosenOneRefs.map(ref=>({...ref}));link.lonChosenOnePosition=action.lonChosenOnePosition;}
  if (def.key === 'skull_lair') {
    link.lonSkullPaidCount=Number(card.lonSkullPendingPaidCount||0);
    link.lonSkullTarget=card.lonSkullPendingTarget ? {...card.lonSkullPendingTarget}:null;
    delete card.lonSkullPendingPaidCount;delete card.lonSkullPendingTarget;
  }
  if (def.key === 'bazoo_the_soul_eater') { link.lonBazooPaidCount=Number(card.lonBazooPendingPaidCount||0); delete card.lonBazooPendingPaidCount; }
  if (def.key === 'earthshaker') link.psvAttributes = [...action.psvAttributes];
  if (['dna_surgery','the_regulation_of_tribe'].includes(def.key)) link.psvDeclaredType = action.psvDeclaredType;
  if (def.key === 'ground_collapse') link.psvBlockedZones = action.psvBlockedZones.map(z=>({...z}));
  if (def.key === 'type_zero_magic_crusher') link.psvCrusherEffect = Boolean(selectedDiscard);
  if (def.key === 'shift' && asChainResponse) {
    link.psvShiftTargetLinkId = game.chain?.links?.at(-1)?.id || null;
    link.psvShiftAttack = Boolean(game.chain?.context?.kind === 'attack' && !link.psvShiftTargetLinkId);
  }
  if (def.key === 'magic_drain' && asChainResponse) link.psvNegateLinkId = game.chain?.links?.at(-1)?.id || null;
  if (def.key === 'tailor_of_the_fickle') link.equipCardRef = { ...action.equipRef };
  if (def.key === 'fairys_hand_mirror' && asChainResponse) {
    link.fairyRespondsToLinkId = game.chain?.links?.at(-1)?.id || null;
  }
  if (def.key === 'call_of_the_grave' && asChainResponse) {
    link.callOfGraveRespondsToLinkId = game.chain?.links?.at(-1)?.id || null;
  }
  if (def.key === 'riryoku_field' && asChainResponse) link.lonRiryokuRespondsToLinkId = game.chain?.links?.at(-1)?.id || null;
  if (def.key === 'anti_raigeki' && asChainResponse) link.antiRaigekiRespondsToLinkId = game.chain?.links?.at(-1)?.id || null;
  if (def.key === 'white_hole' && asChainResponse) {
    link.whiteHoleRespondsToLinkId = game.chain?.links?.at(-1)?.id || null;
  }
  if (activationPreviewZone) {
    link.activationPreviewZone = activationPreviewZone;
    if (activationPreviewSlot != null) link.activationPreviewSlot = activationPreviewSlot;
  }
  if (ultimateOfferingPaidAtActivation) link.ultimateOfferingPaidAtActivation = true;
  if (game.finalPhaseWindow && game.phase === 'END') {
    game.finalPhaseWindow.lastActivatorId = Number(player.id);
    game.finalPhaseWindow.lastPassedPlayerId = null;
  }
  if (!game.chain) {
    const context = { kind: 'effect', sourcePlayerId: player.id, chainLinks: 1 };
    game.chain = { id: `${game.duelId}-${game.turn}-${Date.now()}`, context, links: [link], priorityPlayerId: opponentIdFor(game, player.id), consecutivePasses: 0 };
  } else {
    game.chain.links.push(link);
    game.chain.context.chainLinks = game.chain.links.length;
    game.chain.priorityPlayerId = opponentIdFor(game, player.id);
    game.chain.consecutivePasses = 0;
  }
  game.log.push({ message: `${player.username} ativou ${card.name} (Elo ${game.chain.links.length} da corrente).` });
  if (options.deferSpellTrapReveal && ['hand', 'spell'].includes(sourceZone) && isSpellOrTrap(card)) {
    const revealId = `${game.duelId}-${game.turn}-${Date.now()}-${game.log.length}`;
    game.pendingActivationReveal = { id: revealId, playerId: Number(player.id), cardName: card.name,
      zone: activationPreviewZone || 'spell', cardInstanceId: card.instanceId || null, chainId: game.chain.id, startedAt: Date.now() };
    return succeeds({ type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', effectKey: def.key,
      sourceSlot: sourceZone === 'monster' || sourceZone === 'spell' ? sourceIndex : null,
      chainResolved: false, activationRevealPending: true, activationRevealId: revealId });
  }
  const nextPlayer = game.players[Number(game.chain.priorityPlayerId)];
  const canRespond = hasAvailableResponse(game, nextPlayer, { ...game.chain.context, chainLinks: game.chain.links.length }, Number(game.chain.links.at(-1)?.speed || 0));
  if (!canRespond) {
    const chainToResolve = game.chain;
    if (chainToResolve) resolveChain(game);
    game.log.push({ message: `${nextPlayer?.username || 'O oponente'} não tinha resposta válida; a corrente foi resolvida automaticamente.` });
  }
  return succeeds({ type: asChainResponse ? 'CHAIN_ACTIVATE' : 'ACTIVATE_EFFECT', effectKey: def.key, sourceSlot: sourceZone === 'monster' || sourceZone === 'spell' ? sourceIndex : null, chainResolved: !game.chain });
}
function handleChainAction(game, player, action, options = {}) {
  const chain = game.chain;
  if (!chain) return fail('Não há corrente ou janela de resposta ativa.');
  if (Number(chain.priorityPlayerId) !== Number(player.id)) return fail('Você não tem prioridade para responder agora.');
  if (action.type === 'CHAIN_ACTIVATE') return activateEffect(game, player, { ...action, type: 'ACTIVATE_EFFECT' }, true, options);
  if (action.type !== 'CHAIN_PASS') return fail('Enquanto uma corrente está aberta, responda ou passe a prioridade.');
  game.log.push({ message: `${player.username} passou a prioridade; a corrente será resolvida.` });
  resolveChain(game);
  return succeeds({ chainResolved: true, autoPassed: true });
}

function getUltimateOfferingSlot(player, turn) {
  if (!player?.field?.spells) return -1;
  return player.field.spells.findIndex(item => {
    if (!item || getEffectDefinition(item)?.key !== 'ultimate_offering') return false;
    if (item.faceDown) return Number.isFinite(Number(item.setTurn)) && Number(item.setTurn) < Number(turn);
    return Boolean(item.activated);
  });
}
function applyActionImpl(game, playerId, action, options = {}) {
  if (!game || game.status !== 'active') return fail('Este duelo não está ativo.');
  const player = game.players[Number(playerId)];
  if (!player) return fail('Você não pertence a este duelo.');
  if (!action || typeof action.type !== 'string') return fail('Ação inválida.');

  if (action.type === 'SURRENDER') {
    const winnerId = game.playerOrder.find(id => id !== player.id);
    finishGame(game, winnerId, `${player.username} desistiu. ${game.players[winnerId].username} venceu.`);
    game.chain = null;
    game.pendingActivationReveal = null;
    game.finalPhaseWindow = null;
    return succeeds();
  }

  if (game.pendingChoice) {
    if (action.type !== 'RESOLVE_PENDING_CHOICE') return fail('Há uma escolha de carta pendente. Selecione uma opção no painel para continuar o duelo.');
    const choiceResult = resolvePendingChoice(game, player, action, options);
    if (choiceResult.ok && !game.pendingChoice && game.lonFairyBoxUpkeepQueue?.length) lonNextFairyBoxUpkeep(game);
    if (choiceResult.ok && !game.pendingChoice && Array.isArray(game.lonAquaPhaseQueue)) openNextLonSpiritPhaseChoice(game,'STANDBY');
    if (choiceResult.ok && !game.pendingChoice && game.lonGarudaNeedsFinalWindow && game.phase === 'END') {
      game.lonGarudaNeedsFinalWindow = false;
      if (!openNextLonSpiritPhaseChoice(game,'END')) openFinalPhaseResponseWindow(game,game.players[Number(game.activePlayerId)]);
    }
    if (choiceResult.ok) continueFinalPhaseIfReady(game);
    return choiceResult;
  }
  if (action.type === 'RESOLVE_PENDING_CHOICE') return fail('Não há uma escolha de carta pendente.');
  if (game.pendingActivationReveal) return fail('A carta foi ativada e está sendo exibida na Zona de Magias/Armadilhas. Aguarde 0,7 segundo para continuar.');

  if (game.pendingOfferingSummon) {
    if (Number(game.pendingOfferingSummon.playerId) !== Number(player.id)) return fail('O oponente está aguardando a escolha obrigatória de Oferta Suprema. Aguarde a conclusão da seleção.');
    if (action.type !== 'ULTIMATE_OFFERING_SUMMON') return fail('Oferta Suprema resolveu; selecione agora o monstro e a posição para continuar o duelo.');
  }

  if (lonSummonBlockReason(game)
    && ['SPECIAL_SUMMON','LON_SPIRIT_SUMMON','TOON_SUMMON','GATE_GUARDIAN_SUMMON',
      'FUSION_SUMMON','RITUAL_SUMMON','MOTH_EVOLUTION_SUMMON','LAST_WILL_SUMMON'].includes(action.type))
    return fail(lonSummonBlockReason(game));

  // Jam Breeding Machine: bloqueio do controlador antes de pagar qualquer custo.
  // Colocar em Defesa virada para baixo continua permitido (ate por Oferta Suprema).
  if (lonJamBreedingActive(game,player.id)) {
    const summonActions=['SPECIAL_SUMMON','LON_SPIRIT_SUMMON','TOON_SUMMON','GATE_GUARDIAN_SUMMON',
      'FUSION_SUMMON','RITUAL_SUMMON','MOTH_EVOLUTION_SUMMON','LAST_WILL_SUMMON','FLIP_SUMMON'];
    if (summonActions.includes(action.type)
      || (['SUMMON','ULTIMATE_OFFERING_SUMMON'].includes(action.type)
        && (action.position!=='defense' || isPsvLightInterventionActive(game))))
      return fail('Jam Breeding Machine: o controlador so pode Invocar Fichas de Limo; ainda pode Baixar monstros.');
  }
  // Ultimo Guerreiro permite Colocar monstros, mas nao Invocar (incluindo Virar).
  if (lonLastWarriorStopsSummon(game) && ['FLIP_SUMMON'].includes(action.type))
    return fail('The Last Warrior from Another Planet impede Invocacao por Virar.');
  if (lonMaskOfRestrictActive(game) && ['GATE_GUARDIAN_SUMMON','MOTH_EVOLUTION_SUMMON'].includes(action.type))
    return fail('Mask of Restrict impede oferecer monstros como Tributo.');

  if (Number(player.joeyScapegoatLockTurn) === Number(game.turn) &&
      ['SPECIAL_SUMMON','TOON_SUMMON','GATE_GUARDIAN_SUMMON','FUSION_SUMMON','RITUAL_SUMMON',
       'MOTH_EVOLUTION_SUMMON','LAST_WILL_SUMMON'].includes(action.type))
    return fail('Scapegoat impede outras Invocações neste turno.');

  // Prohibition impede utilizar cartas da mão/Extra Deck antes de custos ou
  // alterações do estado. Os efeitos de cartas já no campo continuam válidos.
  if (['SUMMON','SPECIAL_SUMMON','TOON_SUMMON','GATE_GUARDIAN_SUMMON','SET','ACTIVATE_FIELD_SPELL','MOTH_EVOLUTION_SUMMON','ULTIMATE_OFFERING_SUMMON'].includes(action.type)) {
    const handCard=player.hand[Number(action.handIndex)];
    if (psvCardProhibited(game,handCard)) return fail(`Prohibition impede utilizar ${handCard.name}.`);
  }
  if (action.type === 'FUSION_SUMMON') {
    if (psvCardProhibited(game,player.extraDeck?.[Number(action.extraIndex)])
      || psvCardProhibited(game,action.fusionSpellSlot != null ? player.field.spells?.[Number(action.fusionSpellSlot)] : player.hand[Number(action.fusionSpellHandIndex)])) return fail('Prohibition impede utilizar a carta declarada na Invocação-Fusão.');
  }
  if (action.type === 'RITUAL_SUMMON' && (psvCardProhibited(game,action.ritualSpellSlot != null ? player.field.spells?.[Number(action.ritualSpellSlot)] : player.hand[Number(action.ritualSpellHandIndex)])
    || psvCardProhibited(game,player.hand[Number(action.ritualMonsterHandIndex)]))) return fail('Prohibition impede utilizar a carta declarada na Invocação-Ritual.');
  if (game.chain) {
    if (action.type !== 'CHAIN_ACTIVATE' && action.type !== 'CHAIN_PASS') return fail('Há uma corrente aberta. Responda ou passe a prioridade antes de fazer outra jogada.');
    const chainResult = handleChainAction(game, player, action, options);
    if (chainResult.ok) continueFinalPhaseIfReady(game);
    return chainResult;
  }
  const isFinalPhaseResponder = Boolean(game.finalPhaseWindow && game.phase === 'END'
    && Number(game.finalPhaseWindow.playerId) === Number(player.id));
  const pendingOfferingAction = Boolean(action.type === 'ULTIMATE_OFFERING_SUMMON' && game.pendingOfferingSummon
    && Number(game.pendingOfferingSummon.playerId) === Number(player.id));
  if (game.finalPhaseWindow && !isFinalPhaseResponder) return fail('Aguarde o duelista com prioridade concluir a janela da Fase Final.');
  if (!game.finalPhaseWindow && Number(game.activePlayerId) !== Number(player.id) && !pendingOfferingAction) return fail('Aguarde sua vez.');

  if (game.finalPhaseWindow && action.type !== 'ACTIVATE_EFFECT' && action.type !== 'FINAL_PHASE_PASS') return fail('Responda à janela da Fase Final antes de realizar outra ação.');

  if (action.type === 'FINAL_PHASE_PASS') return passFinalPhaseWindow(game, player);

  if (action.type === 'ACTIVATE_EFFECT') {
    const inFinalPhaseWindow = Boolean(game.finalPhaseWindow && game.phase === 'END' && Number(game.finalPhaseWindow.playerId) === Number(player.id));
    const battleFieldCard = game.phase === 'BATTLE' && Number(game.activePlayerId) === Number(player.id)
      && action.source === 'spell' && Number.isInteger(Number(action.slot))
      && Number(action.slot) >= 0 && Number(action.slot) <= 4
      ? player.field.spells[Number(action.slot)] : null;
    const battleFieldDef = getEffectDefinition(battleFieldCard);
    const battleFieldActivationAllowed = Boolean(battleFieldCard && battleFieldDef
      && Number(battleFieldCard.setTurn ?? game.turn) < Number(game.turn)
      && ((battleFieldDef.kind === 'trap' && !['attack', 'summon', 'negate', 'damage'].includes(battleFieldDef.timing)) || (battleFieldDef.kind === 'spell' && battleFieldDef.quick))
      && (!battleFieldCard.activated || !battleFieldDef.continuous || battleFieldDef.key==='skull_lair')
      && (battleFieldCard.faceDown || battleFieldDef.key==='skull_lair' || (battleFieldDef.kind === 'spell' && battleFieldDef.quick)));
    const battleHandCard = action.source === 'hand' && Number.isInteger(Number(action.handIndex))
      ? player.hand[Number(action.handIndex)] : null;
    const battleHandQuickSpellAllowed = canActivateQuickSpellFromHandInBattle(game, player, battleHandCard);
    if (!isMainPhase(game) && game.phase !== 'STANDBY' && !inFinalPhaseWindow
      && !battleFieldActivationAllowed && !battleHandQuickSpellAllowed) return fail('Na Fase de Batalha, somente Magias Rápidas da mão no seu próprio turno ou Magias Rápidas/Armadilhas colocadas em turno anterior podem ser ativadas.');
    const effectResult = activateEffect(game, player, action, false, options);
    if (effectResult.ok && inFinalPhaseWindow && !game.chain) continueFinalPhaseIfReady(game);
    return effectResult;
  }

  if (action.type === 'GATE_GUARDIAN_SUMMON') {
    if (!isMainPhase(game)) return fail('Gate Guardian só pode ser Invocado pelo procedimento próprio durante uma Fase Principal.');
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    if (!isGateGuardianCard(card)) return fail('Selecione Gate Guardian para usar este procedimento de Invocação.');
    const tributeSlots = getGateGuardianTributeSlots(player);
    if (!tributeSlots) return fail('Gate Guardian exige tributar 1 Sanga of the Thunder, 1 Kazejin e 1 Suijin seus, todos com a face para cima.');
    const zone = tributeSlots[0];
    const energyPayment = payChainEnergy(game, player, 1, 'Invocar Gate Guardian por Invocação-Especial');
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para Invocar Gate Guardian.`);
    for (const tributeSlot of tributeSlots) sendFieldMonsterToDestination(game, player.id, tributeSlot, 'graveyard', { destroyed: false });
    const [taken] = removeHandIndices(player, [handIndex]).values();
    player.field.monsters[zone] = { ...makeSummonedMonster(taken, player, 'attack', 'special'), faceDown: false, position: 'attack' };
    const summoned = player.field.monsters[zone];
    game.log.push({ message: `${player.username} Invocou Gate Guardian por Invocação-Especial, tributando Sanga of the Thunder, Kazejin e Suijin.` });
    const stats = effectiveMonsterStats(game, summoned);
    const context = { kind: 'summon', playerId: Number(player.id), slot: zone, instanceId: summoned.instanceId,
      summonMethod: 'special', position: 'attack', faceDown: false,
      card: { id: summoned.id, name: summoned.name, atk: stats.atk, faceDown: false } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ type: 'GATE_GUARDIAN_SUMMON', slot: zone, cardId: taken.id, chainOpened });
  }

  if (action.type === 'SUMMON' || action.type === 'ULTIMATE_OFFERING_SUMMON') {
    const viaUltimateOffering = action.type === 'ULTIMATE_OFFERING_SUMMON';
    const ownMainPhase = ['MAIN1', 'MAIN2'].includes(game.phase) && Number(game.activePlayerId) === Number(player.id);
    const opponentBattlePhase = game.phase === 'BATTLE' && Number(game.activePlayerId) !== Number(player.id);
    const resolvesPendingOffering = Boolean(viaUltimateOffering && game.pendingOfferingSummon
      && Number(game.pendingOfferingSummon.playerId) === Number(player.id));
    if (viaUltimateOffering) {
      if (resolvesPendingOffering) {
        if (!opponentBattlePhase) return fail('A janela de Oferta Suprema deixou de ser válida.');
        if (getUltimateOfferingSlot(player, game.turn) < 0) return fail('Oferta Suprema não está mais ativa no campo; a Invocação não pode ser concluída.');
      } else {
        // Na Fase de Batalha do oponente, a Oferta Suprema só pode ser usada pela janela padrão de corrente.
        if (!ownMainPhase) return fail('Durante a Fase de Batalha do oponente, responda pela janela de ativação de Oferta Suprema.');
        if (getUltimateOfferingSlot(player, game.turn) < 0) return fail('Você precisa controlar uma Oferta Suprema ativa ou colocada em um turno anterior.');
        const energyCost = chainEnergyCost(game, 1).cost;
        if (Number(player.lifePoints) <= 500 + energyCost) return fail(`Oferta Suprema e Chain Energy exigem mais de ${500 + energyCost} LP para realizar esta Invocação.`);
      }
    } else if (!ownMainPhase) {
      return fail('A Invocação Normal só pode ser feita na Fase Principal 1 ou 2 do seu turno.');
    }
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    if (Number(player.joeyScapegoatLockTurn) === Number(game.turn)
      && (action.position !== 'defense' || isPsvLightInterventionActive(game)))
      return fail('Scapegoat impede Invocar monstros neste turno; apenas Colocar um monstro virado para baixo é permitido.');
    if (isToonMonster(card)) return fail('Monstros Toon não podem ser Invocados Normalmente/Colocados; use TOON_SUMMON enquanto controla Toon World.');
    if (!isMainDeckNormalSummon(card)) return fail('Esta carta não pode ser Invocada Normalmente por esta versão do motor.');
    if (!viaUltimateOffering && player.normalSummoned) return fail('Você já fez sua Invocação Normal neste turno. Use Oferta Suprema e pague 500 LP para Invocar/Colocar outra carta.');
    const level = Number(card.level || 0);
    const requiredTributes = [10000020,10000000,10000010].includes(Number(card.id)) ? 3 : level >= 7 ? 2 : level >= 5 ? 1 : 0;
    if (lonLastWarriorStopsSummon(game) && (action.position !== 'defense' || isPsvLightInterventionActive(game)))
      return fail('The Last Warrior from Another Planet impede Invocacao Normal; apenas Colocar em Defesa face-down e permitido.');
    if (lonMaskOfRestrictActive(game) && requiredTributes > 0)
      return fail('Mask of Restrict impede Invocacao-Tributo de ambos os jogadores.');
    const tributeSlots = Array.isArray(action.tributeSlots) ? [...new Set(action.tributeSlots.map(Number))] : [];
    let soulExchangeTarget = null;
    const soulExchangeApplies = requiredTributes > 0 && Number(player.soulExchangeTurn) === Number(game.turn) && player.soulExchangeTarget;
    if (soulExchangeApplies) {
      const targetOwner = game.players[Number(player.soulExchangeTarget.ownerId)];
      const targetIndex = targetOwner?.field?.monsters?.findIndex(item => item && item.instanceId === player.soulExchangeTarget.instanceId) ?? -1;
      const targetCard = targetIndex >= 0 ? targetOwner.field.monsters[targetIndex] : null;
      if (!targetCard || Number(targetOwner.id) === Number(player.id)) {
        return fail('Troca de Almas exige Tributar o monstro rival escolhido; ele não está mais disponível, portanto você não pode substituí-lo por outro tributo neste turno.');
      }
      if (tributeSlots.length + 1 !== requiredTributes) {
        return fail(`Troca de Almas exige Tributar o monstro rival escolhido. Selecione exatamente ${Math.max(0, requiredTributes - 1)} tributo(s) próprio(s) adicional(is).`);
      }
      soulExchangeTarget = { player: targetOwner, slot: targetIndex, card: targetCard };
    }
    const tributeCount = tributeSlots.length + (soulExchangeTarget ? 1 : 0);
    if (tributeCount !== requiredTributes) {
      return fail(requiredTributes ? `Este monstro exige ${requiredTributes} tributo(s). Selecione seus tributos${Number(player.soulExchangeTurn) === Number(game.turn) ? ' (Troca de Almas obriga usar o monstro rival escolhido)' : ''}.` : '');
    }
    for (const index of tributeSlots) {
      if (!Number.isInteger(index) || index < 0 || index > 4 || !player.field.monsters[index]) return fail('Um dos tributos selecionados não é válido.');
      if (player.field.monsters[index].isToken && player.field.monsters[index].name === 'Sheep Token')
        return fail('Fichas de Ovelha não podem ser usadas para uma Invocação-Tributo.');
    }
    const availableZone = firstPsvFreeZone(game, player, tributeSlots);
    if (availableZone < 0) return fail('Todas as zonas de monstros estão ocupadas.');
    const position = action.position === 'defense' ? 'defense' : action.position === 'attack' ? 'attack' : null;
    if (!position) return fail('Escolha a posição de Ataque ou Defesa antes de invocar.');
    if ([10000020,10000000,10000010].includes(Number(card.id)) && position !== 'attack') return fail('Deuses Egípcios não podem ser Baixados Normalmente. Invoque em Ataque com três Tributos.');

    const energyPayment = payChainEnergy(game, player, 1, `Invocar ${card.name} Normalmente`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para Invocar ${card.name}.`);

    if (viaUltimateOffering && !resolvesPendingOffering) {
      const offeringSlot = getUltimateOfferingSlot(player, game.turn);
      const offering = player.field.spells[offeringSlot];
      if (offering?.faceDown) {
        offering.faceDown = false;
        offering.activated = true;
        offering.continuous = true;
        game.log.push({ message: `${player.username} ativou ${offering.name} para realizar a Invocação/Colocação.` });
      }
      player.lifePoints -= 500;
      game.log.push({ message: `${player.username} pagou 500 LP por Oferta Suprema.` });
    }
    for (const index of tributeSlots) sendFieldMonsterToDestination(game, player.id, index, 'graveyard', { destroyed: false });
    if (soulExchangeTarget) {
      sendFieldMonsterToDestination(game, soulExchangeTarget.player.id, soulExchangeTarget.slot, 'graveyard', { destroyed: false });
      game.log.push({ message: `${soulExchangeTarget.card.name} foi usado como tributo por Troca de Almas.` });
      delete player.soulExchangeTarget;
    }
    const zone = availableZone;
    const summonedCard = takeFromHand(player, handIndex);
    const faceUpDefense = position === 'defense' && isPsvLightInterventionActive(game);
    player.field.monsters[zone] = { ...summonedCard, position, hasAttacked: false, positionChangedThisTurn: false, summonedThisTurn: true, faceDown: position === 'defense' && !faceUpDefense, ownerId: player.id, summonMethod: 'normal', properlySummoned: true,
      ...(position === 'attack' || faceUpDefense ? { psvNormalOrFlipSummonedTurn: Number(game.turn) } : {}) };
    player.normalSummoned = true;
    if (!player.field.monsters[zone].faceDown) player.joeySummonedThisTurn = true;
    game.log.push({ message: `${player.username} ${position === 'defense' && !faceUpDefense ? 'Colocou' : 'Invocou'} ${position === 'defense' && !faceUpDefense ? 'um monstro' : summonedCard.name} ${position === 'defense' ? (faceUpDefense ? 'Normalmente, em Defesa com a face para cima (Light of Intervention)' : 'em Defesa, com a face para baixo') : 'Normalmente em posição de Ataque'}${viaUltimateOffering ? ' por Oferta Suprema' : ''}.` });
    const normalSummonedMonster = player.field.monsters[zone];
    const boarSoldierDestroyedOnSummon = (position === 'attack' && getEffectDefinition(normalSummonedMonster)?.destroyOnNormalSummon)
      || (!normalSummonedMonster.faceDown && Number(normalSummonedMonster.id) === 12953226
        && getEffectDefinition(normalSummonedMonster)?.key === 'nuvia_the_wicked' && !isSkillDrainActive(game));
    if (boarSoldierDestroyedOnSummon) {
      sendFieldMonsterToDestination(game, player.id, zone, 'graveyard', { destroyed: true });
      game.log.push({ eventType: 'EFFECT_RESOLVED', playerId: Number(player.id), cardId: Number(normalSummonedMonster.id), cardName: normalSummonedMonster.name,
        message: `${normalSummonedMonster.name}: foi destruído pelo próprio efeito após ser Invocado Normalmente.` });
      return succeeds({ chainOpened: false, slot: null, type: viaUltimateOffering ? 'ULTIMATE_OFFERING_SUMMON' : 'SUMMON', destroyedOnSummon: true });
    }
    const normalSummonedStats = effectiveMonsterStats(game, normalSummonedMonster);
    const context = { kind: 'summon', playerId: player.id, slot: zone, instanceId: normalSummonedMonster.instanceId,
      summonMethod: 'normal', position: normalSummonedMonster.position, faceDown: normalSummonedMonster.faceDown === true,
      card: { id: normalSummonedMonster.id, name: normalSummonedMonster.name, atk: normalSummonedStats.atk,
        def: normalSummonedStats.def, faceDown: normalSummonedMonster.faceDown === true } };
    if (!normalSummonedMonster.faceDown) {
      queuePuppeteerSummonTrigger(game, normalSummonedMonster, 'normal');
    }
    if (resolvesPendingOffering) {
      // A Invocação acontece durante a resolução da corrente; só depois dela abrimos
      // uma eventual janela de resposta à Invocação e retomamos o ataque suspenso.
      game.pendingOfferingSummon = null;
      // A Colocação Normal com a face para baixo não abre resposta de Invocação
      // nem após a resolução de Oferta Suprema; a corrente/ataque prossegue.
      game.pendingOfferingSummonContext = context;
      const resumed = resumePendingChainResolution(game);
      // Oferta Suprema pode realizar a Invocação-Normal durante a Battle Phase
      // do oponente. A escolha opcional de Rá acontece após a corrente resolver.
      if (!game.chain && !game.pendingResolution && !game.pendingChoice
        && player.field.monsters[zone]?.instanceId === normalSummonedMonster.instanceId)
        openRaNormalSummonLpChoice(game, player, player.field.monsters[zone], zone);
      return succeeds({ chainOpened: Boolean(game.chain), chainResumed: resumed, choicePending:Boolean(game.pendingChoice), slot: zone, type: 'ULTIMATE_OFFERING_SUMMON' });
    }
    // A Colocação de monstro só pode abrir a resposta especial Shadow of Eyes.
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    openRaNormalSummonLpChoice(game, player, normalSummonedMonster, zone);
    if (!chainOpened && !game.pendingChoice) resolvePendingTriggers(game);
    return succeeds({ chainOpened, choicePending:Boolean(game.pendingChoice), slot: zone, type: viaUltimateOffering ? 'ULTIMATE_OFFERING_SUMMON' : 'SUMMON' });
  }

  if (action.type === 'MOTH_EVOLUTION_SUMMON') {
    if (!isMainPhase(game)) return fail('A evolução de Petit Moth só pode ser feita durante uma Fase Principal.');
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    const effectKey = getEffectDefinition(card)?.key;
    const requiredOwnTurns = effectKey === 'larvae_moth' ? 2 : effectKey === 'great_moth' ? 4 : null;
    if (!requiredOwnTurns) return fail('Selecione Larvae Moth ou Great Moth para usar o procedimento de evolução.');
    const position = action.position;
    if (!validPosition(position)) return fail('Escolha Ataque ou Defesa para a evolução.');
    const petitSlot = player.field.monsters.findIndex(monster => monster && !monster.faceDown
      && normalizeEffectText(monster.name) === 'petit moth');
    if (petitSlot < 0) return fail('Você precisa controlar um Petit Moth com a face para cima equipado com Cocoon of Evolution.');
    const petitMoth = player.field.monsters[petitSlot];
    const cocoons = [];
    for (const controllerId of game.playerOrder) {
      const controller = game.players[controllerId];
      for (let slot = 0; slot < controller.field.spells.length; slot++) {
        const equip = controller.field.spells[slot];
        if (!equip || equip.faceDown || !equip.activated || equip.equippedToInstanceId !== petitMoth.instanceId
          || getEffectDefinition(equip)?.key !== 'cocoon_of_evolution') continue;
        if (Number(equip.cocoonEquippedPlayerId) !== Number(player.id)) continue;
        cocoons.push({ equip, controller, slot });
      }
    }
    const eligibleCocoon = cocoons.find(({ equip }) => {
      const equippedTurn = Number(equip.cocoonEquippedTurn);
      const turnsElapsed = Number(game.turn) - equippedTurn;
      return Number.isFinite(equippedTurn) && turnsElapsed >= 0 && turnsElapsed % 2 === 0
        && Math.floor(turnsElapsed / 2) === requiredOwnTurns;
    });
    if (!eligibleCocoon) {
      return fail(`A evolução exige que Petit Moth esteja equipado com Cocoon of Evolution no ${requiredOwnTurns}º turno próprio após a equipagem; a Invocação não pode ser feita antes nem depois desse turno.`);
    }
    const energyPayment = payChainEnergy(game, player, 1, `Invocar ${card.name} por evolução`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para Invocar ${card.name}.`);
    const [taken] = player.hand.splice(handIndex, 1);
    // O tributo libera a própria Zona de Monstros; o equipamento é enviado ao Cemitério junto dele.
    sendFieldMonsterToDestination(game, player.id, petitSlot, 'graveyard', { destroyed: false });
    player.field.monsters[petitSlot] = { ...makeSummonedMonster(taken, player, position, 'special'),
      faceDown: false, position, specialSummonedThisTurn: true, properlySummoned: true };
    const summoned = player.field.monsters[petitSlot];
    game.log.push({ message: `${player.username} Invocou ${summoned.name} por Invocação-Especial tributando Petit Moth no ${requiredOwnTurns}º turno próprio após a equipagem de Cocoon of Evolution.` });
    const context = { kind: 'summon', playerId: player.id, slot: petitSlot, instanceId: summoned.instanceId,
      summonMethod: 'special', position, faceDown: false,
      card: { id: summoned.id, name: summoned.name, atk: summoned.atk, faceDown: false } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ type: 'MOTH_EVOLUTION_SUMMON', slot: petitSlot, cardId: taken.id, chainOpened });
  }

  if (action.type === 'TOON_SUMMON') {
    if (!isMainPhase(game)) return fail('A Invocação Toon só pode ser feita durante uma Fase Principal do seu turno.');
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    const toonDef = getEffectDefinition(card);
    if (!toonDef?.toonMonster || !isToonMonster(card)) return fail('Selecione um monstro Toon registrado para usar este procedimento.');
    if (!hasActiveToonWorld(player)) return fail('Você precisa controlar Toon World com a face para cima para Invocar este monstro Toon.');
    const requiredTributes = Number(toonDef.toonTributeCount || 0);
    if (requiredTributes && lonMaskOfRestrictActive(game)) return fail('Mask of Restrict impede tributar monstros Toon.');
    const rawTributes = Array.isArray(action.tributeSlots) ? action.tributeSlots.map(Number) : [];
    const tributeSlots = [...new Set(rawTributes)];
    if (rawTributes.length !== tributeSlots.length || tributeSlots.length !== requiredTributes) {
      return fail(requiredTributes ? `${card.name} exige exatamente ${requiredTributes} Tributo(s).` : `${card.name} não exige Tributos; deixe a seleção vazia.`);
    }
    if (tributeSlots.some(index => !Number.isInteger(index) || index < 0 || index > 4 || !player.field.monsters[index] || !isMonster(player.field.monsters[index]))) {
      return fail('Todos os Tributos precisam ser monstros que você controla.');
    }
    const zone = firstPsvFreeZone(game, player, tributeSlots);
    if (zone < 0) return fail('Não há Zona de Monstros livre nem Tributo para liberar uma zona.');
    if (!validPosition(action.position)) return fail('Escolha Ataque ou Defesa para o monstro Toon.');
    const energyPayment = payChainEnergy(game, player, 1, `Invocar ${card.name} por Invocação-Especial Toon`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para Invocar ${card.name}.`);
    for (const tributeSlot of tributeSlots) {
      const tribute = player.field.monsters[tributeSlot];
      sendFieldMonsterToDestination(game, player.id, tributeSlot, 'graveyard', { destroyed: false });
      game.log.push({ message: `${player.username} ofereceu ${tribute.name} como Tributo para Invocar ${card.name}.` });
    }
    const [taken] = removeHandIndices(player, [handIndex]).values();
    player.field.monsters[zone] = {
      ...taken, position: action.position, hasAttacked: false, positionChangedThisTurn: false,
      summonedThisTurn: true, specialSummonedThisTurn: true, faceDown: false,
      ownerId: Number(taken.ownerId ?? player.id), summonMethod: 'special', properlySummoned: true,
      toonSummonedTurn: Number(game.turn), toonProcedure: true
    };
    const summoned = player.field.monsters[zone];
    game.log.push({ message: `${player.username} Invocou ${summoned.name} por Invocação-Especial Toon em posição de ${action.position === 'attack' ? 'Ataque' : 'Defesa'} com a face para cima.` });
    const stats = effectiveMonsterStats(game, summoned);
    const context = { kind: 'summon', playerId: Number(player.id), slot: zone, instanceId: summoned.instanceId,
      summonMethod: 'special', position: summoned.position, faceDown: false,
      card: { id: summoned.id, name: summoned.name, atk: stats.atk, faceDown: false } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ type: 'TOON_SUMMON', slot: zone, cardId: taken.id, chainOpened, tributeSlots });
  }

  // LON 01663: Invocação-Especial por banimento de monstros do Cemitério.
  // O cliente escolhe quais cartas pagar; servidor valida tudo antes de mutar estado.
  if (action.type === 'LON_SPIRIT_SUMMON') {
    if (!isMainPhase(game) || Number(game.activePlayerId) !== Number(player.id)) return fail('Invocação possível somente na sua Fase Principal.');
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    const rule = LON_BANISH_SUMMONS[Number(card?.id)];
    if (!rule || !['aqua_spirit','garuda_the_wind_spirit','spirit_of_flames','the_rock_spirit','soul_of_purity_and_light','dark_necrofear'].includes(getEffectDefinition(card)?.key)) return fail('Este monstro não possui procedimento de banimento validado.');
    if (!validPosition(action.position)) return fail('Escolha Ataque ou Defesa.');
    const fieldReplacement=lonSpiritEliminationActive(game,player);
    const slots = fieldReplacement?action.banishFieldSlots:action.banishGraveIndices;
    if (!Array.isArray(slots) || slots.length !== rule.count || !slots.every(Number.isInteger)
      || new Set(slots).size !== rule.count) return fail(`É obrigatório selecionar exatamente ${rule.count} monstro(s) para banir.`);
    if(fieldReplacement ? (action.banishGraveIndices!==undefined || slots.some(idx=>idx<0||idx>=5
        || !player.field.monsters[idx] || player.field.monsters[idx].faceDown
        || !lonBanishCostCardMatches(game,player.field.monsters[idx],rule)))
      : (action.banishFieldSlots!==undefined || slots.some(idx=>idx<0||idx>=player.graveyard.length
        || !lonBanishCostCardMatches(game,player.graveyard[idx],rule))))
      return fail('Os monstros escolhidos não satisfazem o custo de banimento ou a substituição ativa.');
    const zone = freeMonsterZone(player, [], game);
    if (zone < 0 && !fieldReplacement) return fail('Não há Zona de Monstros livre.');
    if (fieldReplacement && zone<0 && slots.length===0) return fail('Não há Zona de Monstros livre.');
    if (!fieldReplacement && lonKycooPreventsGraveBanish(game,player.id)) return fail('Kycoo impede banir monstros dos Cemiterios para esta Invocacao.');
    const energyPayment = payChainEnergy(game, player, 1, `Invocar ${card.name} por banimento`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} PV para Invocar ${card.name}.`);
    if(fieldReplacement){
      for(const idx of slots)sendFieldMonsterToDestination(game,player.id,idx,'banished',{destroyed:false});
    }else for (const idx of [...slots].sort((a,b)=>b-a)) {
      const [removed] = player.graveyard.splice(idx,1);
      player.banished.push({ ...removed, faceDown:false });
    }
    const actualZone=zone>=0?zone:freeMonsterZone(player,[],game);
    if(actualZone<0)return fail('Não há espaço após o banimento.');
    const [taken] = player.hand.splice(handIndex,1);
    player.field.monsters[actualZone] = {...makeSummonedMonster(taken,player,action.position,'special'),faceDown:false,properlySummoned:true};
    const summoned = player.field.monsters[actualZone];
    game.log.push({eventType:'LON_SPIRIT_SUMMON',playerId:Number(player.id),cardId:Number(card.id),
      message:`${player.username} Invocou ${card.name} por Invocação-Especial banindo ${rule.count} monstro(s) de ${(rule.race||rule.attribute).toUpperCase()} ${fieldReplacement?'do campo (Spirit Elimination)':'do Cemitério'}.`});
    const context = {kind:'summon',playerId:player.id,slot:actualZone,instanceId:summoned.instanceId,
      summonMethod:'special',position:summoned.position,faceDown:false,
      card:{id:summoned.id,name:summoned.name,atk:effectiveMonsterStats(game,summoned).atk,faceDown:false}};
    const chainOpened = openResponseWindow(game,context,opponentIdFor(game,player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({type:'LON_SPIRIT_SUMMON',slot:actualZone,cardId:taken.id,chainOpened});
  }

  if (action.type === 'SPECIAL_SUMMON') {
    if (!isMainPhase(game)) return fail('A Invocação Especial só pode ser feita durante uma Fase Principal nesta versão.');
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    if (LON_BANISH_SUMMONS[Number(card?.id)]) return fail('Este monstro exige LON_SPIRIT_SUMMON com seleção de banimentos do Cemitério.');
    if (isToonMonster(card)) return fail('Monstros Toon exigem o procedimento TOON_SUMMON e Toon World com a face para cima.');
    if (getEffectDefinition(card)?.flipSummonOnly) return fail(`${card.name} só pode ser Invocado por Invocação por Virar; não pode ser Invocado por Invocação-Especial.`);
    if (isGateGuardianCard(card)) return fail('Gate Guardian só pode ser Invocado por GATE_GUARDIAN_SUMMON, tributando Sanga, Kazejin e Suijin.');
    if (isHarpieLadySistersCard(card)) return fail('Harpie Lady Sisters só pode ser Invocada por Invocação-Especial através de Elegant Egotist.');
    if (['larvae_moth', 'great_moth'].includes(getEffectDefinition(card)?.key)) return fail('Esta carta precisa ser Invocada pela evolução de Petit Moth com Cocoon of Evolution no turno correto.');
    const position = action.position;
    if (!validPosition(position)) return fail('Escolha a posição de Ataque ou Defesa antes de invocar.');
    const opponentId = game.playerOrder.find(id => id !== player.id);
    const eligibility = canSelfSpecialSummon(card, player, game.players[opponentId]);
    if (!eligibility.ok) return fail(eligibility.reason);
    const zone = freeMonsterZone(player, [], game);
    if (zone < 0) return fail('Todas as zonas de monstros estão ocupadas.');
    const energyPayment = payChainEnergy(game, player, 1, `Invocar ${card.name} por Invocação-Especial`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para Invocar ${card.name}.`);
    const [taken] = removeHandIndices(player, [handIndex]).values();
    player.field.monsters[zone] = makeSummonedMonster(taken, player, position, 'special');
    if (getEffectDefinition(taken)?.key === 'the_fiend_megacyber') player.field.monsters[zone].faceDown = false;
    game.log.push({ message: `${player.username} Invocou ${taken.name} por Invocação Especial em posição de ${position === 'attack' ? 'Ataque' : 'Defesa'}.` });
    const summoned = player.field.monsters[zone];
    if (Number(taken.id)===45894482 && getEffectDefinition(taken)?.key==='gilasaurus') {
      game.pendingTriggers ||= [];
      game.pendingTriggers.push({type:'lon_gilasaurus',playerId:Number(player.id),
        opponentId:Number(opponentIdFor(game,player.id)),sourceInstanceId:summoned.instanceId});
    }
    const context = { kind: 'summon', playerId: player.id, slot: zone, instanceId: summoned.instanceId,
      summonMethod: 'special', position: summoned.position, faceDown: summoned.faceDown === true,
      card: { id: summoned.id, name: summoned.name, atk: summoned.atk, faceDown: summoned.faceDown === true } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ type: 'SPECIAL_SUMMON', slot: zone, cardId: taken.id, chainOpened });
  }

  if (action.type === 'FUSION_SUMMON') {
    if (lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id))
      return fail(lonSummonBlockReason(game) || 'Jam Breeding Machine impede Invocacoes-Fusao.');
    const viaFusionGate = action.fusionGate === true;
    const activeGate = viaFusionGate ? game.playerOrder.map(id=>game.players[id]?.field?.fieldSpell)
      .find(card=>card && Number(card.id)===33550694 && !card.faceDown && card.activated
        && getEffectDefinition(card)?.key==='fusion_gate' && !isPsvContinuousEffectSuppressed(game,card)) : null;
    if (viaFusionGate && !activeGate) return fail('Fusion Gate nao esta ativa e livre de negacao no campo.');
    if (!viaFusionGate && isPsvColdWaveLock(game)) return fail('Cold Wave impede ativar Magias de Fusão.');
    if (!isMainPhase(game)) return fail('A Invocação-Fusão só pode ser feita durante uma Fase Principal.');
    const extraIndex = Number(action.extraIndex);
    if (!Number.isInteger(extraIndex) || extraIndex < 0 || extraIndex >= (player.extraDeck || []).length) return fail('Selecione um monstro do Extra Deck.');
    const fusionCard = player.extraDeck[extraIndex];
    if (!isFusionMonster(fusionCard)) return fail('A carta selecionada não é um Monstro de Fusão.');
    const fromField = !viaFusionGate && action.fusionSpellSlot !== undefined && action.fusionSpellSlot !== null;
    const spellIndex = fromField || viaFusionGate ? -1 : Number(action.fusionSpellHandIndex);
    const spellSlot = fromField ? Number(action.fusionSpellSlot) : -1;
    if (!viaFusionGate && fromField && (!Number.isInteger(spellSlot) || spellSlot < 0 || spellSlot >= 5
        || !player.field.spells[spellSlot]?.faceDown || !isFusionSpell(player.field.spells[spellSlot]))) {
      return fail('Selecione uma Magia de Fusão que você baixou no seu campo.');
    }
    if (!viaFusionGate && !fromField && (!Number.isInteger(spellIndex) || spellIndex < 0 || spellIndex >= player.hand.length || !isFusionSpell(player.hand[spellIndex]))) {
      return fail('Você precisa selecionar uma Magia de Fusão válida na mão.');
    }
    const fusionSpellCard = viaFusionGate ? activeGate : fromField ? player.field.spells[spellSlot] : player.hand[spellIndex];
    if (!validPosition(action.position)) return fail('Escolha Ataque ou Defesa para o Monstro de Fusão.');
    const selection = validateMaterialSelection(player, action.materials, (fromField || viaFusionGate) ? [] : [spellIndex]);
    if (!selection.ok) return fail(selection.reason);
    const recipe = validateFusionMaterials(fusionCard, selection.materials.map(item => item.card));
    if (!recipe.ok) return fail(recipe.reason);
    const reusable = selection.materials.filter(item => item.selection.source === 'field').map(item => item.selection.index);
    const zone = freeMonsterZone(player, reusable, game);
    if (zone < 0) return fail('Não há zona de monstro livre nem material no campo para liberar uma zona.');

    // O efeito continuo de Fusion Gate nao equivale a ativar uma Magia nova para Chain Energy.
    const energyPayment = viaFusionGate ? {ok:true} : payChainEnergy(game, player, 1,
      `ativar ${fusionSpellCard.name} do ${fromField ? 'campo' : 'mao'} para Invocar ${fusionCard.name} por Fusao`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para ativar a Magia de Fusão.`);

    const handMaterialIndices = selection.materials.filter(item => item.selection.source === 'hand').map(item => item.selection.index);
    const removedFromHand = removeHandIndices(player, [...handMaterialIndices, ...(fromField || viaFusionGate ? [] : [spellIndex])]);
    const spell = viaFusionGate ? activeGate : fromField ? fusionSpellCard : removedFromHand.get(spellIndex);
    const finalMaterials = selection.materials.map(item => ({ selection: item.selection,
      card: item.selection.source === 'hand' ? removedFromHand.get(item.selection.index) : item.card }));
    // Registre as instancias fisicas: De-Fusion nao pode fabricar materiais apenas pelos nomes.
    const fusionMaterialInstances = finalMaterials.map(item=>({instanceId:item.card.instanceId,
      id:Number(item.card.id),ownerId:Number(item.card.ownerId??player.id)}));
    if (viaFusionGate) {
      for (const item of finalMaterials) {
        if (item.selection.source === 'field')
          sendFieldMonsterToDestination(game,player.id,item.selection.index,'banished',{destroyed:false});
        else {
          const owner=game.players[Number(item.card.ownerId)] || player;
          owner.banished.push({...item.card,faceDown:false});
        }
      }
    } else {
      sendMaterialsToGraveyard(game, player, finalMaterials);
      if (fromField) sendFieldSpellToGraveyard(game, player.id, spellSlot);
      else moveCardToGraveyard(game, game.players[Number(spell.ownerId)] || player, spell, { ownerId: player.id });
    }
    player.extraDeck.splice(extraIndex, 1);
    player.field.monsters[zone] = {...makeSummonedMonster(fusionCard, player, action.position, 'fusion'),
      fusionMaterialInstances};
    game.log.push({ message: viaFusionGate
      ? `${player.username} usou Fusion Gate e Invocou ${fusionCard.name} por Fusao, banindo ${finalMaterials.map(item=>item.card.name).join(', ')}.`
      : `${player.username} ativou ${spell.name} e realizou Invocação-Fusão de ${fusionCard.name}, utilizando ${finalMaterials.map(item => item.card.name).join(', ')}.` });
    const summoned = player.field.monsters[zone];
    const context = { kind: 'summon', playerId: player.id, slot: zone, instanceId: summoned.instanceId,
      summonMethod: 'fusion', position: summoned.position, faceDown: summoned.faceDown === true,
      card: { id: summoned.id, name: summoned.name, atk: summoned.atk, faceDown: summoned.faceDown === true } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ type: 'FUSION_SUMMON', slot: zone, cardId: fusionCard.id, chainOpened });
  }

  if (action.type === 'RITUAL_SUMMON') {
    if (lonSummonBlockReason(game) || lonJamBreedingActive(game,player.id)) return fail('Invocacao-Ritual impedida por efeito continuo de Invocacao.');
    if (isPsvColdWaveLock(game)) return fail('Cold Wave impede ativar Magias de Ritual.');
    if (!isMainPhase(game)) return fail('A Invocação-Ritual só pode ser feita durante uma Fase Principal.');
    const ritualIndex = Number(action.ritualMonsterHandIndex);
    const fromField = action.ritualSpellSlot !== undefined && action.ritualSpellSlot !== null;
    const spellIndex = fromField ? -1 : Number(action.ritualSpellHandIndex);
    const spellSlot = fromField ? Number(action.ritualSpellSlot) : -1;
    if (!Number.isInteger(ritualIndex) || ritualIndex < 0 || ritualIndex >= player.hand.length) return fail('Selecione um Monstro de Ritual na mão.');
    if (fromField && (!Number.isInteger(spellSlot) || spellSlot < 0 || spellSlot >= 5 || !player.field.spells[spellSlot]?.faceDown)) {
      return fail('Selecione uma Magia de Ritual baixada no campo.');
    }
    if (!fromField && (!Number.isInteger(spellIndex) || spellIndex < 0 || spellIndex >= player.hand.length || spellIndex === ritualIndex)) return fail('Selecione uma Magia de Ritual diferente do monstro-alvo.');
    const ritualMonster = player.hand[ritualIndex];
    const ritualSpell = fromField ? player.field.spells[spellSlot] : player.hand[spellIndex];
    const ritualSpellCheck = validateRitualSpell(ritualSpell, ritualMonster);
    if (!ritualSpellCheck.ok) return fail(ritualSpellCheck.reason);
    if (!validPosition(action.position)) return fail('Escolha Ataque ou Defesa para o Monstro de Ritual.');
    const selection = validateMaterialSelection(player, action.materials, fromField ? [ritualIndex] : [ritualIndex, spellIndex], 1);
    if (!selection.ok) return fail(selection.reason);
    const totalLevels = selection.materials.reduce((sum, item) => sum + Math.max(0, Number(item.card.level || 0)), 0);
    const targetLevel = Math.max(0, Number(ritualMonster.level || 0));
    if (totalLevels < targetLevel) return fail(`Os níveis dos materiais (${totalLevels}) precisam somar pelo menos o Nível ${targetLevel} de ${ritualMonster.name}.`);
    const reusable = selection.materials.filter(item => item.selection.source === 'field').map(item => item.selection.index);
    const zone = freeMonsterZone(player, reusable, game);
    if (zone < 0) return fail('Não há zona de monstro livre nem material no campo para liberar uma zona.');

    const energyPayment = payChainEnergy(game, player, 2, `ativar ${ritualSpell.name} do ${fromField ? 'campo' : 'mão'} e Invocar ${ritualMonster.name} por Ritual`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para ativar a Magia de Ritual e Invocar o Monstro de Ritual da mão.`);

    const handMaterialIndices = selection.materials.filter(item => item.selection.source === 'hand').map(item => item.selection.index);
    const removedFromHand = removeHandIndices(player, [...handMaterialIndices, ritualIndex, ...(fromField ? [] : [spellIndex])]);
    const finalMaterials = selection.materials.map(item => ({ selection: item.selection,
      card: item.selection.source === 'hand' ? removedFromHand.get(item.selection.index) : item.card }));
    sendMaterialsToGraveyard(game, player, finalMaterials);
    if (fromField) sendFieldSpellToGraveyard(game, player.id, spellSlot);
    else moveCardToGraveyard(game, player, removedFromHand.get(spellIndex), { ownerId: player.id });
    const summonedCard = removedFromHand.get(ritualIndex);
    player.field.monsters[zone] = makeSummonedMonster(summonedCard, player, action.position, 'ritual');
    game.log.push({ message: `${player.username} ativou ${ritualSpell.name} e realizou Invocação-Ritual de ${summonedCard.name}, utilizando ${finalMaterials.map(item => item.card.name).join(', ')}.` });
    const summoned = player.field.monsters[zone];
    const context = { kind: 'summon', playerId: player.id, slot: zone, instanceId: summoned.instanceId,
      summonMethod: 'ritual', position: summoned.position, faceDown: summoned.faceDown === true,
      card: { id: summoned.id, name: summoned.name, atk: summoned.atk, faceDown: summoned.faceDown === true } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ type: 'RITUAL_SUMMON', slot: zone, cardId: summonedCard.id, chainOpened });
  }

  if (action.type === 'SET') {
    if (!['MAIN1', 'MAIN2'].includes(game.phase)) return fail('Só é possível colocar cartas no campo durante uma Fase Principal.');
    const handIndex = Number(action.handIndex);
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= player.hand.length) return fail('Carta da mão inválida.');
    const card = player.hand[handIndex];
    if (!isSpellOrTrap(card)) return fail('Nesta versão, apenas Magias e Armadilhas podem ser colocadas nesta zona.');
    if (lonFinalValidMessage(card)) return fail('Spirit Message só pode entrar no campo pelo efeito de Destiny Board.');
    if (isPsvColdWaveLock(game)) return fail('Cold Wave impede baixar Magias ou Armadilhas.');
    const setCard = player.hand[handIndex];
    if (isFieldSpellCard(setCard)) {
      if (isPsvColdWaveLock(game)) return fail('Cold Wave impede baixar ou ativar Magias de Campo.');
      const energyPayment = payChainEnergy(game, player, 1, `${action.faceDown === true ? 'Baixar' : 'ativar'} ${setCard.name} da mão`);
      if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para ${action.faceDown === true ? 'Baixar' : 'ativar'} esta carta da mão.`);
      if (player.field.fieldSpell) sendFieldZoneSpellToGraveyard(game, player.id);
      const [taken] = player.hand.splice(handIndex, 1);
      const setFaceDown = action.faceDown === true;
      player.field.fieldSpell = { ...taken, faceDown: setFaceDown, activated: !setFaceDown, setTurn: game.turn, ownerId: Number(taken.ownerId ?? player.id), isFieldSpell: true };
      if (taken.psvBorrowedByGraverobber && !setFaceDown) {
        player.lifePoints -= 2000;
        game.log.push({message:`Graverobber: ${player.username} sofreu 2000 de dano ao ativar ${taken.name}.`});
        finishIfLifePointsReachedZero(game);
      }
      game.log.push({ message: setFaceDown
        ? `${player.username} baixou uma Magia de Campo virada para baixo.`
        : `${player.username} ativou ${taken.name} na Zona de Campo.` });
      if (!setFaceDown && options.deferSpellTrapReveal) {
        const revealId = `${game.duelId}-${game.turn}-${Date.now()}-${game.log.length}`;
        player.field.fieldSpell.activationPending = true;
        game.pendingActivationReveal = { id: revealId, playerId: Number(player.id), cardName: taken.name,
          zone: 'fieldSpell', cardInstanceId: taken.instanceId || null, chainId: null, startedAt: Date.now() };
        return succeeds({ zone: 'fieldSpell', faceDown: false, activated: true,
          activationRevealPending: true, activationRevealId: revealId });
      }
      if (!setFaceDown) {
        const opened = openResponseWindow(game, { kind:'fieldSpell', playerId:Number(player.id),
          instanceId:taken.instanceId || null }, opponentIdFor(game, player.id));
        if (opened) return succeeds({ zone:'fieldSpell', faceDown:false, chainOpened:true });
      }
      return succeeds({ zone: 'fieldSpell', faceDown: setFaceDown });
    }
    const zone = player.field.spells.findIndex(slot => slot === null);
    if (zone < 0) return fail('Todas as zonas de Magias/Armadilhas estão ocupadas.');
    const energyPayment = payChainEnergy(game, player, 1, `Baixar ${setCard.name} da mão`);
    if (!energyPayment.ok) return fail(`Chain Energy exige ${energyPayment.cost} LP para Baixar esta carta da mão.`);
    const taken = takeFromHand(player, handIndex);
    player.field.spells[zone] = { ...taken, faceDown: true, setTurn: game.turn, ownerId: Number(taken.ownerId ?? player.id) };
    game.log.push({ message: `${player.username} colocou uma carta virada para baixo.` });
    return succeeds({ zone: 'spell', slot: zone });
  }

  if (action.type === 'ACTIVATE_FIELD_SPELL') {
    if (!['MAIN1', 'MAIN2'].includes(game.phase) || Number(game.activePlayerId) !== Number(player.id)) {
      return fail('Uma Magia de Campo colocada só pode ser ativada durante sua Fase Principal.');
    }
    const fieldSpell = player.field.fieldSpell;
    if (!fieldSpell || !fieldSpell.faceDown || Number(fieldSpell.setTurn ?? game.turn) >= Number(game.turn)) {
      return fail('A Zona de Campo não contém uma Magia colocada que possa ser ativada.');
    }
    if (isPsvColdWaveLock(game)) return fail('Cold Wave impede ativar Magias de Campo.');
    fieldSpell.faceDown = false;
    fieldSpell.activated = true;
    game.log.push({ message: `${player.username} ativou ${fieldSpell.name} na Zona de Campo.` });
    if (options.deferSpellTrapReveal) {
      const revealId = `${game.duelId}-${game.turn}-${Date.now()}-${game.log.length}`;
      fieldSpell.activationPending = true;
      game.pendingActivationReveal = { id: revealId, playerId: Number(player.id), cardName: fieldSpell.name,
        zone: 'fieldSpell', cardInstanceId: fieldSpell.instanceId || null, chainId: null, startedAt: Date.now() };
      return succeeds({ zone: 'fieldSpell', activated: true, activationRevealPending: true, activationRevealId: revealId });
    }
    const opened = openResponseWindow(game, { kind:'fieldSpell', playerId:Number(player.id),
      instanceId:fieldSpell.instanceId || null }, opponentIdFor(game, player.id));
    if (opened) return succeeds({zone:'fieldSpell', activated:true, chainOpened:true});
    return succeeds({ zone: 'fieldSpell', activated: true });
  }

  if (action.type === 'FLIP_SUMMON') {
    if (!['MAIN1', 'MAIN2'].includes(game.phase) || Number(game.activePlayerId) !== Number(player.id)) return fail('A Invocação por Virar só pode ser feita durante sua Fase Principal.');
    const slot = Number(action.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot > 4) return fail('Zona de monstro inválida.');
    const monster = player.field.monsters[slot];
    if (!monster || !monster.faceDown || (monster.position || 'attack') !== 'defense') return fail('Selecione um monstro colocado em Defesa para Invocá-lo por Virar.');
    if (Number(monster.lonAquaLockedTurn) === Number(game.turn)) return fail('Aqua Spirit impede que este monstro mude de posição até o fim do turno.');
    if (isThousandEyesRestrictionActive(game, monster)) return fail('Thousand-Eyes Restrict impede que outros monstros mudem de posição.');
    if (isMonsterBlockedBySpellbindingCircle(game, monster)) return fail('Spellbinding Circle impede que este monstro mude sua posição de batalha.');
    if (monster.summonedThisTurn || Number(monster.setTurn) === Number(game.turn)) return fail('Um monstro não pode ser Invocado por Virar no mesmo turno em que foi colocado.');
    if (monster.hasAttacked) return fail('Este monstro já atacou neste turno.');
    if (monster.positionChangedThisTurn) return fail('Este monstro já mudou de posição neste turno.');
    const dragonCaptureActive = game.playerOrder.some(id => game.players[id].field.spells.some(item => item && !item.faceDown && item.activated && !isPsvContinuousEffectSuppressed(game, item) && getEffectDefinition(item)?.key === 'dragon_capture_jar'));
    if (dragonCaptureActive && psvEffectiveMonsterRace(game, monster) === 'dragon') return fail('Dragon Capture Jar impede que monstros Dragão mudem de posição enquanto a Armadilha estiver ativa.');
    monster.position = 'attack';
    monster.faceDown = false;
    monster.psvNormalOrFlipSummonedTurn = Number(game.turn);
    monster.positionChangedThisTurn = true;
    game.log.push({ message: `${player.username} Invocou ${monster.name} por Virar em posição de Ataque.` });
    queueFlipEffectTrigger(game, monster, player);
    queuePuppeteerSummonTrigger(game, monster, 'flip');
    const context = { kind: 'summon', playerId: player.id, slot, instanceId: monster.instanceId,
      summonMethod: 'flip', card: { id: monster.id, name: monster.name, atk: effectiveMonsterStats(game, monster).atk } };
    const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
    if (!chainOpened) resolvePendingTriggers(game);
    return succeeds({ revealed: true, chainOpened, type: 'FLIP_SUMMON' });
  }

  if (action.type === 'SET_POSITION') {
    if (!['MAIN1', 'MAIN2'].includes(game.phase)) return fail('A posição dos monstros só pode ser alterada durante uma Fase Principal.');
    const slot = Number(action.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot > 4) return fail('Zona de monstro inválida.');
    const monster = player.field.monsters[slot];
    if (!monster) return fail('Não há monstro nessa zona.');
    if (Number(monster.lonAquaLockedTurn) === Number(game.turn)) return fail('Aqua Spirit impede que este monstro mude de posição até o fim do turno.');
    if (isThousandEyesRestrictionActive(game, monster)) return fail('Thousand-Eyes Restrict impede que outros monstros mudem de posição.');
    if (isMonsterBlockedBySpellbindingCircle(game, monster)) return fail('Spellbinding Circle impede que este monstro mude sua posição de batalha.');
    if (getEffectDefinition(monster)?.key === 'goblin_attack_force' && Number(monster.cannotChangePositionUntilTurn || 0) >= Number(game.turn)) return fail('Goblin Attack Force não pode mudar sua posição de batalha até o fim do próximo turno.');
    if (monster.faceDown && action.position === 'attack') return applyAction(game, player.id, { type: 'FLIP_SUMMON', slot });
    if (monster.faceDown) return fail('Um monstro colocado em Defesa só pode ser revelado por uma Invocação por Virar.');
    if (monster.summonedThisTurn) return fail('Um monstro não pode mudar de posição no mesmo turno em que foi invocado.');
    if (monster.hasAttacked) return fail('Este monstro já atacou neste turno e não pode mudar de posição.');
    if (monster.positionChangedThisTurn) return fail('Este monstro já mudou de posição neste turno.');
    const nextPosition = action.position;
    if (!['attack', 'defense'].includes(nextPosition)) return fail('Posição inválida. Escolha ataque ou defesa.');
    const dragonCaptureActive = game.playerOrder.some(id => game.players[id].field.spells.some(item => item && !item.faceDown && item.activated && !isPsvContinuousEffectSuppressed(game, item) && getEffectDefinition(item)?.key === 'dragon_capture_jar'));
    if (dragonCaptureActive && psvEffectiveMonsterRace(game, monster) === 'dragon') return fail('Dragon Capture Jar impede que monstros Dragão mudem de posição enquanto a Armadilha estiver ativa.');
    if ((monster.position || 'attack') === nextPosition) return fail('O monstro já está nessa posição.');
    const wasFaceDown = Boolean(monster.faceDown);
    monster.position = nextPosition;
    if (wasFaceDown && nextPosition === 'attack') monster.faceDown = false;
    const previousPosition = nextPosition === 'attack' ? 'defense' : 'attack';
    monster.positionChangedThisTurn = true;
    game.log.push({ message: wasFaceDown && nextPosition === 'attack'
      ? `${player.username} virou ${monster.name} para cima em posição de Ataque.`
      : `${player.username} mudou ${monster.name} para posição de ${nextPosition === 'attack' ? 'Ataque' : 'Defesa'}.` });
    if (!wasFaceDown) queuePositionChangeEffect(game, monster, player, previousPosition, nextPosition);
    if (wasFaceDown && nextPosition === 'attack') {
      queueFlipEffectTrigger(game, monster, player);
      const context = { kind: 'summon', playerId: player.id, slot, instanceId: monster.instanceId,
        summonMethod: 'flip', card: { id: monster.id, name: monster.name, atk: effectiveMonsterStats(game, monster).atk } };
      const chainOpened = openResponseWindow(game, context, opponentIdFor(game, player.id));
      if (!chainOpened) resolvePendingTriggers(game);
      return succeeds({ revealed: true, chainOpened, type: 'FLIP_SUMMON' });
    }
    if (!wasFaceDown) resolvePendingTriggers(game);
    return succeeds({ revealed: false });
  }

  if (action.type === 'ATTACK') {
    if (Number(player.cannotBattleTurn) === Number(game.turn)) return fail('Troca de Almas impede você de atacar neste turno.');
    if (game.phase !== 'BATTLE') return fail('Os ataques só podem ser declarados na Fase de Batalha.');
    const attackerSlot = Number(action.attackerSlot);
    if (!Number.isInteger(attackerSlot) || attackerSlot < 0 || attackerSlot > 4) return fail('Zona atacante inválida.');
    const attacker = player.field.monsters[attackerSlot];
    if (!attacker) return fail('Não há monstro nessa zona.');
    if ((attacker.position || 'attack') !== 'attack') return fail('Monstros em posição de Defesa não podem atacar.');
    if (isThousandEyesRestrictionActive(game, attacker)) return fail('Thousand-Eyes Restrict impede que outros monstros ataquem.');
    const lonActiveSpells = game.playerOrder.flatMap(id => game.players[id].field.spells)
      .filter(spell => spell && !spell.faceDown && spell.activated);
    if (lonActiveSpells.some(spell => getEffectDefinition(spell)?.key === 'vengeful_bog_spirit') && attacker.summonedThisTurn)
      return fail('Vengeful Bog Spirit impede ataques de monstros Invocados neste turno.');
    if (lonActiveSpells.some(spell => getEffectDefinition(spell)?.key === 'the_dark_door')
      && Number(player.lonDarkDoorAttackTurn) === Number(game.turn)
      && player.lonDarkDoorAttackerInstanceId !== attacker.instanceId)
      return fail('The Dark Door permite que apenas um monstro ataque nesta Fase de Batalha.');
    if (attacker.hasAttacked && !(getEffectDefinition(attacker)?.key === 'hayabusa_knight' && !isSkillDrainActive(game) && Number(attacker.psvAttackCount || 0) < 2)) return fail('Este monstro já realizou todos os ataques permitidos neste turno.');
    const attackerEffect = getEffectDefinition(attacker);
    if (attackerEffect?.cannotAttackSummonTurn && Number(attacker.toonSummonedTurn) === Number(game.turn)) return fail(`${attacker.name} não pode atacar no turno em que foi Invocado por Invocação-Especial.`);
    if (!isSkillDrainActive(game) && game.playerOrder.some(id => game.players[id].field.monsters.some(source =>
      source && !source.faceDown && getEffectDefinition(source)?.key === 'invitation_to_a_dark_sleep'
      && source.psvInvitationTargetInstanceId && source.psvInvitationTargetInstanceId === attacker.instanceId)))
      return fail('Invitation to a Dark Sleep impede este monstro de declarar ataques.');
    if (getEffectDefinition(attacker)?.key === 'obelisk_the_tormentor' && Number(attacker.obeliskAttackForbiddenTurn) === Number(game.turn)) return fail('Obelisco não pode atacar no turno em que ativou seu efeito.');
    if (Number(attacker.cannotAttackTurn) === Number(game.turn)) return fail(`${attacker.name} não pode atacar neste turno devido ao efeito de Electric Lizard.`);
    if (game.playerOrder.some(id => game.players[id].field.spells.some(item => item && !item.faceDown && item.activated
      && !isPsvJinzoActive(game) && !isPsvContinuousEffectSuppressed(game,item)
      && getEffectDefinition(item)?.key === 'the_regulation_of_tribe'
      && item.psvDeclaredType === psvEffectiveMonsterRace(game,attacker))))
      return fail('The Regulation of Tribe impede o ataque de monstros do Tipo declarado.');
    if (isPsvContinuousActive(game, 'gravity_bind') && Number(attacker.level || 0) >= 4) return fail('Gravity Bind impede ataques de monstros de Nível 4 ou superior.');
    if (isPsvContinuousActive(game, 'insect_barrier', opponentIdFor(game, player.id)) && psvEffectiveMonsterRace(game, attacker) === 'insect') return fail('Insect Barrier impede que Insetos do oponente ataquem.');
    if (isMonsterBlockedBySpellbindingCircle(game, attacker)) return fail(`Spellbinding Circle impede ${attacker.name} de atacar.`);
    if (!isPsvUmiMonsterSpellImmune(game, attacker) && isAttackBlockedByEquip(game, attacker)) return fail(`Um efeito de Equipamento (Paralyzing Potion, Mask of the Accursed ou Ekibyo Drakmord) impede ${attacker.name} de atacar.`);
    const opponent = game.players[opponentIdFor(game, player.id)];
    const swordsActive = opponent.field.spells.some(item => item && !item.faceDown && item.activated
      && !isPsvContinuousEffectSuppressed(game, item) && getEffectDefinition(item)?.key === 'swords_of_revealing_light' && Number(item.expiresAtTurn || Infinity) > game.turn);
    if (swordsActive && !isPsvUmiMonsterSpellImmune(game, attacker)) return fail('Espadas da Luz Reveladora está ativa: você não pode declarar ataques durante sua duração.');
    if (!isPsvUmiMonsterSpellImmune(game, attacker) && activeContinuousEffectCount(game, 'messenger_of_peace') > 0 && effectiveMonsterStats(game, attacker).atk >= 1500) {
      return fail(`Messenger of Peace impede ${attacker.name} de atacar porque seu ATK atual é 1500 ou maior.`);
    }
    const tollCopies = activeContinuousEffectCount(game, 'toll');
    const gravekeeperServantCopies = opponent.field.spells.filter(item => item && !item.faceDown && item.activated
      && !isPsvContinuousEffectSuppressed(game, item) && getEffectDefinition(item)?.key === 'gravekeepers_servant').length;
    const gravekeeperMillCount = gravekeeperServantCopies;
    if (gravekeeperMillCount > 0 && (isBanisherOfTheLightActive(game) || player.deck.length < gravekeeperMillCount)) {
      return fail(isBanisherOfTheLightActive(game)
        ? "Gravekeeper's Servant impede o ataque: Banisher of the Light não permite enviar a carta do topo do Deck ao Cemitério."
        : "Gravekeeper's Servant impede o ataque: não há cartas suficientes no Deck para enviar ao Cemitério.");
    }
    const targetSlot = action.targetSlot === null || action.targetSlot === undefined ? null : Number(action.targetSlot);
    const magnetismTarget = requiredRingOfMagnetismTarget(game, player.id);
    if (magnetismTarget && !isPsvUmiMonsterSpellImmune(game, attacker) && targetSlot !== magnetismTarget.slot) return fail(`Ring of Magnetism obriga ${player.username} a atacar ${magnetismTarget.monster.name} se declarar um ataque.`);
    const toonAttacker = Boolean(attackerEffect?.toonMonster || isToonMonster(attacker));
    // Um monstro com a face para baixo não é um Toon revelado e não pode bloquear
    // o ataque direto (nem revelar sua identidade para o atacante).
    const opponentToonSlots = opponent.field.monsters.map((monster, slot) => monster && !monster.faceDown && isToonMonster(monster) ? slot : -1).filter(slot => slot >= 0);
    if (targetSlot === null) {
      if (toonAttacker && opponentToonSlots.length) return fail('O oponente controla um monstro Toon; você deve selecionar um monstro Toon como alvo do ataque.');
      if (Number(attacker.id) === 88472456 && attackerEffect?.key === 'zombyra_the_dark' && !isSkillDrainActive(game)) return fail('Zombyra the Dark não pode atacar diretamente.');
      if (psvOpponentHasAttackableMonster(game, opponent) && !attackerEffect?.directAttack) return fail('Você só pode atacar diretamente quando o oponente controla monstros que podem ser atacados.');
    } else {
      if (!Number.isInteger(targetSlot) || targetSlot < 0 || targetSlot > 4) return fail('Zona defensora inválida.');
      if (!opponent.field.monsters[targetSlot]) return fail('Não há monstro na zona selecionada.');
      if (isPsvFishermanUntargetableForBattle(game, opponent.field.monsters[targetSlot])) return fail('The Legendary Fisherman não pode ser escolhido como alvo de ataque enquanto Umi estiver face-up.');
      if (toonAttacker && opponentToonSlots.length && !opponentToonSlots.includes(targetSlot)) {
        return fail('Enquanto o oponente controlar um monstro Toon, este ataque deve selecionar um desses monstros Toon.');
      }
    }
    const attackLpCost = Number(getEffectDefinition(attacker)?.attackLpCost || 0);
    const tollCost = tollCopies * 500;
    const replayAttack = Number(attacker.psvBattleReplayCostPaidTurn) === Number(game.turn);
    if (replayAttack) delete attacker.psvBattleReplayCostPaidTurn;
    const totalAttackCost = replayAttack ? 0 : attackLpCost + tollCost;
    if (totalAttackCost > 0 && Number(player.lifePoints) <= totalAttackCost) {
      return fail(`${attacker.name} não pode declarar ataque: Toll e/ou o efeito próprio exigem ${totalAttackCost} LP; você precisa ter mais LP do que o custo.`);
    }
    if (totalAttackCost > 0) {
      player.lifePoints -= totalAttackCost;
      game.log.push({ message: `${player.username} pagou ${totalAttackCost} LP para declarar um ataque${tollCost ? ` (Toll: ${tollCost} LP)` : ''}${attackLpCost ? ` (${attacker.name}: ${attackLpCost} LP)` : ''}.` });
    }
    for (let i = 0; i < gravekeeperMillCount; i++) {
      const milled = player.deck.pop();
      if (milled) moveCardToGraveyard(game, game.players[Number(milled.ownerId)] || player, milled,
        { ownerId: Number(milled.ownerId ?? player.id), effectControllerId: Number(opponent.id), fromZone: 'deck', byCardEffect: true });
    }
    if (gravekeeperMillCount) game.log.push({ message: `${player.username} enviou ${gravekeeperMillCount} carta(s) do topo do Deck ao Cemitério para declarar ataque sob Gravekeeper's Servant.` });
    player.lonDarkDoorAttackTurn = Number(game.turn);
    player.lonDarkDoorAttackerInstanceId = attacker.instanceId || null;
    attacker.psvAttackCount = Number(attacker.psvAttackCount || 0) + 1;
    attacker.hasAttacked = attacker.psvAttackCount >= (getEffectDefinition(attacker)?.key === 'hayabusa_knight' && !isSkillDrainActive(game) ? 2 : 1);
    if (getEffectDefinition(attacker)?.key === 'goblin_attack_force') attacker.psvGoblinAttackedBattleTurn = Number(game.turn);
    const context = { kind: 'attack', playerId: player.id, attackerSlot, attackerInstanceId: attacker.instanceId || null,
      targetSlot, targetInstanceId: targetSlot === null ? null : opponent.field.monsters[targetSlot].instanceId || null,
      opponentMonsterSnapshot:opponentMonsterSnapshot(game,player.id), attackCancelled: false,attackCount:Number(attacker.psvAttackCount||1) };
    if (getEffectDefinition(attacker)?.key === 'jirai_gumo') {
      const choices = [
        { choiceId: makeChoiceId(game, 'jirai-gumo-call', 0), coinCall: 'heads', card: { id: 0, name: 'Cara', type: 'Escolha de moeda', atk: 0, def: 0 }, ownerId: Number(player.id), hidden: false },
        { choiceId: makeChoiceId(game, 'jirai-gumo-call', 1), coinCall: 'tails', card: { id: 0, name: 'Coroa', type: 'Escolha de moeda', atk: 0, def: 0 }, ownerId: Number(player.id), hidden: false }
      ];
      game.pendingChoice = { id: makeChoiceId(game, 'jirai-gumo-call', 2), type: 'jirai_gumo_coin_call', playerId: Number(player.id),
        sourceCard: { ...attacker }, prompt: 'Jirai Gumo declarou um ataque. Escolha cara ou coroa para chamar o lançamento antes que a moeda seja lançada.', candidates: choices, attackContext: context };
      game.log.push({ eventType: 'EFFECT_TRIGGERED', playerId: Number(player.id), cardId: Number(attacker.id), cardName: attacker.name,
        message: 'Jirai Gumo declarou um ataque; seu controlador deve escolher cara ou coroa antes do lançamento.' });
      return succeeds({ choicePending: true, effectKey: 'jirai_gumo', type: 'ATTACK' });
    }
    if (lonOpenDreamspriteChoice(game,context)) return succeeds({choicePending:true,effectKey:'dreamsprite',type:'ATTACK'});
    const chainOpened = openResponseWindow(game, context, opponent.id);
    if (chainOpened) {
      game.log.push({ message: `${player.username} declarou um ataque com ${attacker.name}. O ataque aguarda respostas.` });
      return succeeds({ chainOpened: true, type: 'ATTACK' });
    }
    resolveCombat(game, player.id, attackerSlot, targetSlot, context.attackerInstanceId, context.targetInstanceId);
    resolvePendingTriggers(game);
    return succeeds({ type: 'ATTACK' });
  }

  if (action.type === 'SELECT_PHASE') {
    const target = String(action.phase || '').toUpperCase();
    if (!PHASES.includes(target)) return fail('Fase inválida.');

    // DP/SP são automáticas. Se um cliente antigo estiver no estado transitório, avance direto à MP1.
    if (target === 'MAIN1' && game.phase === 'STANDBY') {
      game.standbyWindowOpen = false;
      game.phase = 'MAIN1';
      game.log.push({ message: `${player.username} passou pela Fase de Preparação e entrou na MP1.` });
      return succeeds();
    }
    if (target === 'DRAW' || target === 'STANDBY') {
      if (game.phase === 'DRAW') {
        game.phase = 'MAIN1';
        game.log.push({ message: `${player.username} passou automaticamente por DP e SP e entrou na MP1.` });
        return succeeds();
      }
      return fail('DP e SP passam automaticamente no início do turno; não é possível voltar a essas fases.');
    }

    if (target === 'END') {
      if (!['MAIN1', 'BATTLE', 'MAIN2'].includes(game.phase)) return fail('Não é possível encerrar o turno a partir desta fase.');
      game.log.push({ message: `${player.username} avançou para a Fase Final.` });
      return beginFinalPhase(game, player);
    }

    const order = { MAIN1: 0, BATTLE: 1, MAIN2: 2 };
    if (!(target in order)) return fail('Fase não disponível.');
    const extraBattle = game.extraBattlePhase;
    if (target === 'BATTLE' && game.phase === 'MAIN2' && extraBattle
      && Number(extraBattle.playerId) === Number(player.id) && Number(extraBattle.turn) === Number(game.turn) && !extraBattle.used) {
      if (Number(player.cannotBattleTurn) === Number(game.turn)) return fail('Troca de Almas impede você de entrar na Fase de Batalha neste turno.');
      extraBattle.used = true;
      game.phase = 'BATTLE';
      game.log.push({ message: `${player.username} iniciou a Fase de Batalha adicional concedida por Weather Report.` });
      return succeeds({ extraBattlePhase: true });
    }
    if (!(game.phase in order)) {
      if (game.phase === 'DRAW' || game.phase === 'STANDBY') {
        game.phase = 'MAIN1';
      } else {
        return fail('Não é possível selecionar essa fase agora.');
      }
    }
    if (order[target] <= order[game.phase]) return fail('Não é possível voltar para uma fase anterior ou selecionar a fase atual.');
    if (target === 'BATTLE' && Number(player.cannotBattleTurn) === Number(game.turn)) return fail('Troca de Almas impede você de entrar na Fase de Batalha neste turno.');
    if (target === 'BATTLE' && game.turn === 1 && player.id === game.playerOrder[0]) {
      return fail('O jogador inicial não pode entrar na Fase de Batalha no primeiro turno.');
    }
    if (game.phase === 'BATTLE' && target === 'MAIN2') { psvMagicalHatsBattleEnd(game); resolvePsvGoblinBattleEnd(game, player.id); }
    game.phase = target;
    game.log.push({ message: `${player.username} selecionou ${PHASE_LABELS[target]}.` });
    return succeeds();
  }

  if (action.type === 'ADVANCE_PHASE') {
    // Compatibilidade com o botão Próxima Fase: pula automaticamente DP/SP/EP.
    if (game.phase === 'DRAW' || game.phase === 'STANDBY') {
      const wasStandby = game.phase === 'STANDBY';
      game.standbyWindowOpen = false;
      game.phase = 'MAIN1';
      game.log.push({ message: wasStandby ? `${player.username} passou pela Fase de Preparação e entrou na MP1.` : `${player.username} passou automaticamente por DP e SP e entrou na MP1.` });
      return succeeds();
    }
    if (game.phase === 'MAIN1') {
      if (Number(player.cannotBattleTurn) === Number(game.turn)) {
        game.phase = 'MAIN2';
        game.log.push({ message: `${player.username} pulou a Fase de Batalha porque Troca de Almas está ativa e avançou para MP2.` });
      } else if (game.turn === 1 && player.id === game.playerOrder[0]) {
        game.phase = 'MAIN2';
        game.log.push({ message: `${player.username} pulou a Fase de Batalha no primeiro turno e avançou para MP2.` });
      } else {
        game.phase = 'BATTLE';
        game.log.push({ message: `${player.username} avançou para a Fase de Batalha.` });
      }
      return succeeds();
    }
    if (game.phase === 'BATTLE') {
      psvMagicalHatsBattleEnd(game);
      resolvePsvGoblinBattleEnd(game, player.id);
      game.phase = 'MAIN2';
      game.log.push({ message: `${player.username} avançou para a Fase Principal 2.` });
      return succeeds();
    }
    if (game.phase === 'MAIN2') {
      const extraBattle = game.extraBattlePhase;
      if (extraBattle && Number(extraBattle.playerId) === Number(player.id)
        && Number(extraBattle.turn) === Number(game.turn) && !extraBattle.used
        && Number(player.cannotBattleTurn) !== Number(game.turn)) {
        extraBattle.used = true;
        game.phase = 'BATTLE';
        game.log.push({ message: `${player.username} iniciou a Fase de Batalha adicional concedida por Weather Report.` });
        return succeeds({ extraBattlePhase: true });
      }
      game.log.push({ message: `${player.username} avançou para a Fase Final.` });
      return beginFinalPhase(game, player);
    }
    if (game.phase === 'END') {
      if (game.finalPhaseWindow) return fail('Use a opção de não ativar para fechar a janela da Fase Final.');
      return finishTurn(game, player);
    }
    return fail('Não é possível avançar a fase agora.');
  }

  if (action.type === 'END_TURN') {
    if (game.phase === 'MAIN2') return beginFinalPhase(game, player);
    if (game.phase === 'END' && !game.finalPhaseWindow) return finishTurn(game, player);
    if (game.phase === 'END' && game.finalPhaseWindow) return fail('Escolha uma ativação disponível ou encerre a janela da Fase Final.');
    return fail('Avance para a Fase Principal 2 antes de encerrar o turno.');
  }

  return fail('Ação ainda não implementada neste MVP.');
}

function cardForViewer(card, viewerId, game, isHidden = false) {
  if (!card) return null;
  if (isHidden) return { hidden: true };
  const result = { ...card };
  if (isMonster(card)) { const stats = effectiveMonsterStats(game, card); result.atk = stats.atk; result.def = stats.def; result.attribute = lonEffectiveMonsterAttribute(game, card).toUpperCase(); }
  delete result.ownerId;
  for (const key of ['controlOriginalControllerId', 'controlOriginalSlot', 'controlExpiresAtTurn', 'controlExpiresPlayerId', 'snatchStealOriginalControllerId', 'snatchStealOriginalSlot', 'snatchStealControllerId', 'snatchStealEquipInstanceId', 'snatchStealLeavingField']) delete result[key];
  if (result.faceDown && Number(card.ownerId) !== Number(viewerId)) return { hidden: true, faceDown: true, position: card.position || 'attack' };
  return result;
}

// Registra a quantidade efetivamente descartada por cada jogador no último
// processamento, sem confundir descarte com envio ou devolução de cartas.
function processPsvForcedRequisitionEvents(game) {
  if (!game || game.chain || game.pendingChoice || game.pendingActivationReveal || game.pendingResolution) return false;
  const events = game.psvHandDiscardEvents || [];
  if (!events.length) return openPsvForcedRequisitionChoice(game);
  game.psvHandDiscardEvents = [];
  const totals = new Map();
  for (const event of events) totals.set(event.playerId, (totals.get(event.playerId) || 0) + event.count);
  for (const [playerId, count] of totals) {
    const player = game.players[playerId];
    if (!player) continue;
    const active = player.field.spells.filter(item => item && !item.faceDown && item.activated
      && getEffectDefinition(item)?.key === 'forced_requisition' && !isPsvContinuousEffectSuppressed(game, item));
    if (active.length && !isPsvJinzoActive(game)) {
      game.psvForcedRequisitionQueue ||= [];
      game.psvForcedRequisitionQueue.push({playerId:Number(opponentIdFor(game, playerId)),count:count*active.length});
    }
    if (player.field.spells.some(item => item && item.faceDown && getEffectDefinition(item)?.key === 'forced_requisition')) {
      game.psvDiscardResponseQueue ||= [];
      game.psvDiscardResponseQueue.push({playerId:Number(playerId)});
    }
  }
  // A escolha obrigatória do oponente precede novas janelas opcionais.
  return openPsvForcedRequisitionChoice(game);
}
function openPsvForcedRequisitionChoice(game) {
  const queue = game.psvForcedRequisitionQueue || [];
  while (queue.length) {
    const request = queue.shift();
    const player = game.players[Number(request.playerId)];
    if (!player || !player.hand.length) continue;
    const count = Math.min(player.hand.length,Number(request.count));
    game.pendingChoice = {id:makeChoiceId(game,'psv-forced-requisition',count),type:'psv_forced_requisition',
      playerId:Number(player.id),multiSelect:true,minSelect:count,maxSelect:count,
      prompt:`Forced Requisition: escolha ${count} carta(s) da mão para descartar.`,
      candidates:player.hand.map((card,index)=>({choiceId:makeChoiceId(game,'forced-card',index),
        card:{...card},ownerId:Number(player.id),ref:{ownerId:Number(player.id),zone:'hand',index,
          ...(card.instanceId?{instanceId:card.instanceId}:{})}}))};
    return true;
  }
  return false;
}
function applyAction(game, playerId, action, options = {}) {
  const monstersBefore = new Set((game?.playerOrder || []).flatMap(id =>
    (game.players[id]?.field?.monsters || []).filter(Boolean).map(card => card.instanceId || card)));
  const lonGraveInstancesBefore = new Map((game?.playerOrder || []).map(id => [Number(id),
    new Set(game.players[id].graveyard.map(card=>card?.instanceId).filter(Boolean))]));
  const originalLp = new Map((game?.playerOrder || []).map(id => [Number(id), Number(game.players[id].lifePoints)]));
  const lonFinalPrevious = new Map((game?.playerOrder || []).map(id => [Number(id),
    new Set(game.players[id]?.field?.spells?.filter(lonFinalIsCard).map(item=>item.instanceId||item) || [])]));
  const originalLogLength = game?.log?.length || 0;
  const phaseBefore = game?.phase;
  const currentTurn = game?.turn;
  const playerWasActive = Number(game?.activePlayerId) === Number(playerId);
  const result = applyActionImpl(game, playerId, action, options);
  if (result?.ok && !game.lonFinalCleaning) {
    for(const id of game.playerOrder || []) {
      const holder=game.players[id],old=lonFinalPrevious.get(Number(id));
      if (old?.size && [...old].some(instance=>!holder.field.spells.some(card=>lonFinalIsCard(card) &&
          (card.instanceId||card)===instance))) lonFinalCleanup(game,holder);
    }
  }
  if (result?.ok) { reconcileLonSnatchControl(game); lonNecrofearReconcileControl(game); refreshLonEkibyoControlTimers(game); }
  // LON 0.16.88: um evento de Invocacao do proprio Cemiterio permite
  // exatamente uma compra opcional por Card of Safe Return ativa, nao por monstro.
  // Nunca gatilhar na Etapa de Dano: as ressurreicoes desta fase sao processadas como BATTLE.
  if (result?.ok && game.status==='active' && phaseBefore!=='BATTLE') {
    for (const id of game.playerOrder || []) {
      const holder=game.players[id],previous=lonGraveInstancesBefore.get(Number(id));
      if (!previous?.size) continue;
      const summoned=holder.field.monsters.some(card=>card && card.instanceId && previous.has(card.instanceId)
        && card.specialSummonedThisTurn===true && !monstersBefore.has(card.instanceId));
      if (!summoned) continue;
      const active=holder.field.spells.filter(card=>card && Number(card.id)===57953380 && card.activated && !card.faceDown
        && getEffectDefinition(card)?.key==='card_of_safe_return' && !isPsvContinuousEffectSuppressed(game,card));
      game.pendingTriggers ||= [];
      for (const spell of active) game.pendingTriggers.push({type:'lon_card_safe_return',playerId:Number(id),sourceInstanceId:spell.instanceId});
    }
    if (!game.chain && !game.pendingChoice && !game.pendingResolution && !game.pendingActivationReveal) resolvePendingTriggers(game);
  }
  if (result?.ok) {
    // LON: ao sair o alvo de Mask of Dispel, sua Magia Contínua se autodestrói.
    for (const ownerId of game.playerOrder || []) {
      const owner=game.players[ownerId];
      for (let slot=0;slot<5;slot++) {
        const mask=owner.field.spells[slot];
        if (!mask || mask.faceDown || !mask.activated || Number(mask.id)!==20765952
          || getEffectDefinition(mask)?.key!=='mask_of_dispel' || !mask.lonDispelTargetInstanceId) continue;
        const exists=game.playerOrder.some(id=>{
          const field=game.players[id].field;
          return field.spells.some(item=>item?.instanceId===mask.lonDispelTargetInstanceId)
            || field.fieldSpell?.instanceId===mask.lonDispelTargetInstanceId;
        });
        if (!exists) {
          sendFieldSpellToGraveyard(game,ownerId,slot,{destroyed:true});
          game.log.push({message:'Mask of Dispel foi destruída porque a Magia escolhida deixou o campo.'});
        }
      }
    }
  }
  if (result?.ok && !isPsvUmiFaceUp(game)) {
    // Ao sair Umi, Tornado Wall se autodestrói; não devolve PV nem protege monstros.
    for (const id of game.playerOrder || []) {
      const owner=game.players[id];
      for (let slot=0;slot<5;slot++) {
        const card=owner.field.spells[slot];
        if (card && !card.faceDown && card.activated && getEffectDefinition(card)?.key==='tornado_wall') {
          sendFieldSpellToGraveyard(game,id,slot,{destroyedByEffectControllerId:null});
          game.log.push({message:'Tornado Wall foi destruída porque Umi não está mais no campo.'});
        }
      }
    }
  }
  // O ganho de Rá fica ligado à sua permanência com a face para cima.
  // Virar para baixo reinicia esse efeito, inclusive por Book of Moon.
  if (result?.ok) for (const id of game.playerOrder || []) for (const monster of game.players[id]?.field?.monsters || []) {
    if (monster?.faceDown && monster.raLpBonus != null) delete monster.raLpBonus;
  }
  if (result?.ok) for (const id of game.playerOrder || []) for (let slot = 0; slot < 5; slot++) {
    const card = game.players[id]?.field?.monsters?.[slot];
    if (card && !monstersBefore.has(card.instanceId || card)) resolveSliferSummonPenalty(game, id, slot);
  }
  if (result?.ok && phaseBefore === 'MAIN1' && playerWasActive && Number(currentTurn) === Number(game.turn)
    && !['CHAIN_PASS', 'RESOLVE_PENDING_CHOICE', 'CONFIRM_ACTIVATION_REVEAL'].includes(action?.type)
    && action?.type !== 'SURRENDER') game.psvMain1ActionTakenTurn = Number(currentTurn);
  // Janela de dano: custos e pagamentos de LP não produzem este evento.
  // Guardar todas as perdas simultâneas permite a cada jogador responder
  // ao mesmo dano (ex.: Tremendous Fire), em ordem sem sobrepor correntes.
  if (result?.ok && game.status === 'active') {
    const recentLog = (game.log || []).slice(originalLogLength);
    const dealtDamage = recentLog.some(entry => /(?:dano|sofreu\s+\d+|recebeu\s+\d+\s+pontos)/i.test(String(entry?.message || '')));
    if (dealtDamage) {
      const harmed = game.playerOrder.filter(id => Number(game.players[id].lifePoints) < Number(originalLp.get(Number(id))));
      harmed.sort((a, b) => Number(a === game.activePlayerId) - Number(b === game.activePlayerId));
      for (const id of harmed) {
        const player = game.players[id];
        const amount = Number(originalLp.get(Number(id))) - Number(player.lifePoints);
        const context = { kind: 'damage', playerId: Number(id), amount, chainLinks: 0 };
        if (player?.field?.spells?.some((card, slot) => card && cardCanRespondFromZone(game, player, card, 'spell', slot, context, 0))) {
          game.psvDamageResponseQueue ||= [];
          game.psvDamageResponseQueue.push({ playerId: Number(id), amount });
        }
      }
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      processPsvForcedRequisitionEvents(game);
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      while (game.psvDiscardResponseQueue?.length) {
        const item=game.psvDiscardResponseQueue.shift();
        if (openResponseWindow(game,{kind:'psvDiscard',playerId:item.playerId},item.playerId)) break;
      }
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      while (game.psvMonsterBounceResponseQueue?.length) {
        const item=game.psvMonsterBounceResponseQueue.shift();
        if(openResponseWindow(game,{kind:'psvMonsterReturned',playerId:item.playerId},item.playerId))break;
      }
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      while (game.psvMonsterGraveResponseQueue?.length) {
        const item=game.psvMonsterGraveResponseQueue.shift();
        if(openResponseWindow(game,{kind:'psvMonsterGrave',playerId:item.playerId},item.playerId))break;
      }
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      while (game.psvDrawResponseQueue?.length) {
        const item=game.psvDrawResponseQueue.shift();
        if(openResponseWindow(game,{kind:'psvDraw',playerId:item.playerId,drawPlayerId:item.drawPlayerId},item.playerId))break;
      }
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      while (game.psvBackrowResponseQueue?.length) {
        const item = game.psvBackrowResponseQueue.shift();
        if (openResponseWindow(game, { kind: 'backrowDestroyed', playerId: item.playerId, destroyedKind: item.destroyedKind }, item.playerId)) break;
      }
    }
    if (!game.chain && !game.pendingChoice && !game.pendingActivationReveal && !game.pendingResolution) {
      while (game.psvDamageResponseQueue?.length) {
        const item = game.psvDamageResponseQueue.shift();
        if (openResponseWindow(game, { kind:'damage', ...item }, item.playerId)) break;
      }
    }
  }
  return result;
}
// v0.16.124 — Destaques públicos de alvo. Eles pertencem ao estado real da
// corrente/combate, não a um temporizador de animação. Ambos duelistas veem
// somente a POSIÇÃO no campo: nunca imagem/nome de uma carta colocada.
function publicDuelTargeting(game) {
  if (game?.status !== 'active') return [];
  const targets = [];
  const fieldRef = ref => {
    if (!ref || typeof ref !== 'object' || Array.isArray(ref)) return null;
    const ownerId = Number(ref.ownerId);
    const owner = game.players?.[ownerId];
    if (!owner) return null;
    const zone = ref.zone;
    if (zone === 'fieldSpell') {
      const card = owner.field?.fieldSpell;
      if (!card || (ref.instanceId && card.instanceId !== ref.instanceId)) return null;
      return { ownerId, zone: 'fieldSpell', slot: null };
    }
    if (zone !== 'monster' && zone !== 'spell') return null;
    const slot = Number(ref.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= 5) return null;
    const card = owner.field?.[zone === 'monster' ? 'monsters' : 'spells']?.[slot];
    if (!card || (ref.instanceId && card.instanceId !== ref.instanceId)) return null;
    return { ownerId, zone, slot };
  };
  const append = (kind, actorId, source, refs, id) => {
    const uniq = new Map();
    for (const ref of refs) {
      const safe = fieldRef(ref);
      if (safe) uniq.set(`${safe.ownerId}:${safe.zone}:${safe.slot}`, safe);
    }
    if (uniq.size) targets.push({ kind, actorId: Number(actorId), source: fieldRef(source), targets: [...uniq.values()], id: String(id || '') });
  };
  const effectLinks = [];
  if (game.chain?.links?.length) effectLinks.push(...game.chain.links);
  if (game.pendingResolution?.chain?.links?.length) {
    // A corrente resolve do último elo ao primeiro. Elos já resolvidos não
    // devem continuar com destaque enquanto outro elo aguarda uma escolha.
    const pendingCount = Math.max(0, Number(game.pendingResolution.nextIndex) + 2);
    effectLinks.push(...game.pendingResolution.chain.links.slice(0, pendingCount));
  }
  for (const link of effectLinks) {
    // Somente referências públicas efetivamente escolhidas pelo motor; não
    // transformar custos, cartas na mão/cemitério ou candidatos em alvos.
    const selected = link.target;
    const refs = Array.isArray(selected?.targets) ? selected.targets
      : selected && typeof selected === 'object' ? [selected] : [];
    let source = null;
    if (link.sourceZone === 'monster' || link.sourceZone === 'spell') {
      source = { ownerId: link.playerId, zone: link.sourceZone, slot: link.sourceSlot,
        instanceId: link.sourceCard?.instanceId };
    } else if (link.activationPreviewZone === 'spell' || link.activationPreviewZone === 'fieldSpell') {
      source = { ownerId: link.playerId, zone: link.activationPreviewZone,
        slot: link.activationPreviewSlot, instanceId: link.sourceCard?.instanceId };
    }
    append('effect', link.playerId, source, refs, link.id);
  }
  const attackContext = [game.pendingChoice?.attackContext, game.chain?.context,
    game.pendingResolution?.chain?.context, game.pendingOfferingCombatContext]
    .find(context => context?.kind === 'attack' && !context.attackCancelled);
  if (attackContext) {
    const playerId = Number(attackContext.playerId);
    const opponentId = game.playerOrder.find(id => Number(id) !== playerId);
    const attacker = fieldRef({ ownerId: playerId, zone: 'monster', slot: attackContext.attackerSlot,
      instanceId: attackContext.attackerInstanceId });
    if (attacker && opponentId != null) {
      const target = attackContext.targetSlot == null ? null
        : fieldRef({ ownerId: opponentId, zone: 'monster', slot: attackContext.targetSlot,
          instanceId: attackContext.targetInstanceId });
      // Em replay, o alvo original pode ter saído. Nesse caso, apenas o
      // atacante segue identificado até o controlador escolher novo alvo.
      targets.push({ kind: 'attack', actorId: playerId, source: attacker,
        targets: target ? [target] : attackContext.targetSlot == null
          ? [{ ownerId: Number(opponentId), zone: 'lifePoints', slot: null }] : [],
        id: `attack:${game.turn}:${playerId}:${attackContext.attackerSlot}` });
    }
  }
  return targets;
}

// Dicas privadas para a interface montar os assistentes de Fusão/Ritual e procedimentos
// especiais sem duplicar as regras de summon.rules.js. Não autorizam nada: applyAction revalida cada invocação.
function canMothEvolutionForPlayer(game, player, card) {
  const effectKey = getEffectDefinition(card)?.key;
  const requiredOwnTurns = effectKey === 'larvae_moth' ? 2 : effectKey === 'great_moth' ? 4 : null;
  if (!requiredOwnTurns) return false;
  const petitMoth = player.field.monsters.find(monster => monster && !monster.faceDown
    && normalizeEffectText(monster.name) === 'petit moth');
  if (!petitMoth) return false;
  for (const controllerId of game.playerOrder) {
    const controller = game.players[controllerId];
    for (const equip of controller.field.spells) {
      if (!equip || equip.faceDown || !equip.activated || equip.equippedToInstanceId !== petitMoth.instanceId
        || getEffectDefinition(equip)?.key !== 'cocoon_of_evolution') continue;
      if (Number(equip.cocoonEquippedPlayerId) !== Number(player.id)) continue;
      const equippedTurn = Number(equip.cocoonEquippedTurn);
      const turnsElapsed = Number(game.turn) - equippedTurn;
      if (Number.isFinite(equippedTurn) && turnsElapsed >= 0 && turnsElapsed % 2 === 0
        && Math.floor(turnsElapsed / 2) === requiredOwnTurns) return true;
    }
  }
  return false;
}

function summonHintsFor(game, player) {
  const hints = {
    fusionSpellHand: [], fusionSpellSlots: [], ritualSpellHand: {}, ritualSpellSlots: {}, fusionMaterials: {},
    gateGuardianHand: [], mothEvolutionHand: [], lonSpiritHand: {}, selfSpecialSummonHand: [],
    toonSummonHand: {}, handEffectMonsters: {}
  };
  if (!player || !game) return hints;
  const opponentId = game.playerOrder.find(id => Number(id) !== Number(player.id));
  const opponent = game.players[opponentId];
  const ritualTargets = (spell, excludedIndex) => player.hand
    .map((card, index) => ({ card, index }))
    .filter(({ card, index }) => index !== excludedIndex && isRitualMonster(card) && validateRitualSpell(spell, card).ok)
    .map(({ index }) => index);
  const hasGateGuardianTributes = Boolean(getGateGuardianTributeSlots(player));
  const spiritFromField = lonSpiritEliminationActive(game, player);
  const spiritPool = spiritFromField ? player.field.monsters : player.graveyard;
  const controlsToonWorld = hasActiveToonWorld(player);
  const ownMonstersCount = player.field.monsters.filter(Boolean).length;
  const freeMonsterSlot = firstPsvFreeZone(game, player) >= 0;
  const hasFaceUpPetitMoth = player.field.monsters.some(m => m && !m.faceDown && normalizeEffectText(m.name) === 'petit moth');
  const hasFreeSpellSlot = player.field.spells.some(s => s === null);
  const hasThunderDragonInDeck = player.deck.some(item => normalizeEffectText(item?.name) === 'thunder dragon');

  player.hand.forEach((card, index) => {
    if (isFusionSpell(card)) hints.fusionSpellHand.push(index);
    else if (isRitualSpell(card)) hints.ritualSpellHand[index] = ritualTargets(card, index);

    if (!isMonsterCard(card)) return;
    const def = getEffectDefinition(card);
    const lonRule = LON_BANISH_SUMMONS[Number(card?.id)];
    if (lonRule && ['aqua_spirit','garuda_the_wind_spirit','spirit_of_flames','the_rock_spirit','soul_of_purity_and_light','dark_necrofear'].includes(def?.key)) {
      const candidates = spiritPool
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => item && (!spiritFromField || !item.faceDown) && lonBanishCostCardMatches(game, item, lonRule))
        .map(({ item, idx }) => ({ index: idx, name: item.name || 'Monstro' }));
      hints.lonSpiritHand[index] = {
        count: lonRule.count,
        fromField: spiritFromField,
        attribute: lonRule.attribute || null,
        race: lonRule.race || null,
        candidates
      };
      return;
    }
    if (isGateGuardianCard(card)) {
      if (hasGateGuardianTributes) hints.gateGuardianHand.push(index);
      return;
    }
    if (['larvae_moth', 'great_moth'].includes(def?.key)) {
      if (canMothEvolutionForPlayer(game, player, card)) hints.mothEvolutionHand.push(index);
      return;
    }
    if (def?.toonMonster && isToonMonster(card)) {
      const req = Number(def.toonTributeCount || 0);
      const allSlots = player.field.monsters.map((m, slot) => m ? slot : -1).filter(s => s >= 0);
      const zoneAvailable = req > 0 ? firstPsvFreeZone(game, player, allSlots) >= 0 : freeMonsterSlot;
      if (controlsToonWorld && ownMonstersCount >= req && zoneAvailable) {
        hints.toonSummonHand[index] = req;
      }
      return;
    }
    if (def?.key === 'cocoon_of_evolution' && hasFaceUpPetitMoth && hasFreeSpellSlot) {
      hints.handEffectMonsters[index] = 'cocoon_of_evolution';
    } else if (def?.key === 'thunder_dragon' && hasThunderDragonInDeck) {
      hints.handEffectMonsters[index] = 'thunder_dragon';
    }
    if (freeMonsterSlot && !def?.flipSummonOnly && !isHarpieLadySistersCard(card) && canSelfSpecialSummon(card, player, opponent).ok) {
      hints.selfSpecialSummonHand.push(index);
    }
  });
  player.field.spells.forEach((card, slot) => {
    if (!card?.faceDown) return;
    if (isFusionSpell(card)) hints.fusionSpellSlots.push(slot);
    else if (isRitualSpell(card)) hints.ritualSpellSlots[slot] = ritualTargets(card, -1);
  });
  (player.extraDeck || []).forEach((card, index) => {
    if (!isFusionMonster(card)) return;
    const recipe = parseFusionRecipe(card);
    if (recipe) hints.fusionMaterials[index] = { count: recipe.reduce((sum, item) => sum + item.count, 0), minimum: recipe.some(item => item.minimum) };
  });
  return hints;
}

function viewFor(game, viewerId) {
  const me = game.players[Number(viewerId)];
  if (!me) return null;
  const ceremonialBellActive = game.playerOrder.some(id => game.players[id].field.monsters.some(card =>
    card && !card.faceDown && getEffectDefinition(card)?.key === 'ceremonial_bell')) && !isSkillDrainActive(game);
  const respectPlayActive = isPsvActiveContinuousTrap(game, 'respect_play');
  const eyeOfTruthForViewer = game.playerOrder.some(id => Number(id) === Number(viewerId) && isPsvActiveContinuousTrap(game, 'the_eye_of_truth', id));
  const players = {};
  // Exodia revela publicamente as cinco peças no momento da vitória, sem expor o restante da mão.
  const exodiaNamesInOrder = [
    'exodia the forbidden one', 'left arm of the forbidden one', 'right arm of the forbidden one',
    'left leg of the forbidden one', 'right leg of the forbidden one'
  ];
  let exodiaReveal = null;
  if (game.status === 'finished' && (game.winCondition === 'EXODIA' || /exodia/i.test(String(game.finishReason || '')))) {
    const winningPlayer = game.players[Number(game.winnerId)];
    const cardsByName = new Map((winningPlayer?.hand || []).map(card => [normalizeEffectText(card?.name), card]));
    const pieces = exodiaNamesInOrder.map(name => cardsByName.get(name)).filter(Boolean);
    if (pieces.length === 5) {
      exodiaReveal = pieces.map(card => ({ id: card.id, name: card.name, imageUrl: card.imageUrl || null }));
    }
  }
  for (const id of game.playerOrder) {
    const p = game.players[id];
    const soulExchangeTarget = Number(p.soulExchangeTurn) === Number(game.turn) && p.soulExchangeTarget
      ? resolveCardRef(game, { ownerId: Number(p.soulExchangeTarget.ownerId), zone: 'monster', instanceId: p.soulExchangeTarget.instanceId })?.card || null
      : null;
    players[id] = {
      id: p.id, username: p.username, avatarUrl: p.avatarUrl || null, cosmetics: p.cosmetics || {}, lifePoints: p.lifePoints,
      isMe: p.id === me.id,
      hand: p.id === me.id || ceremonialBellActive || (Number(p.id) !== Number(me.id) && (eyeOfTruthForViewer || (respectPlayActive && Number(game.activePlayerId) === Number(p.id))))
        ? p.hand.map(c => ({ ...c })) : [],
      handRevealed: p.id !== me.id && (ceremonialBellActive || eyeOfTruthForViewer || (respectPlayActive && Number(game.activePlayerId) === Number(p.id))),
      // A zona de banimento é pública apenas para cartas com a face para cima.
      // Cartas banidas com a face para baixo pelo adversário jamais enviam ID,
      // instância, arte ou nome. O próprio dono pode consultá-las.
      banished: p.banished.map((c, index) => {
        if (p.id !== me.id && (c.faceDown || c.psvLightforceHidden))
          return { hidden: true, faceDown: true, index };
        return { id: c.id, ...(p.id === me.id ? { instanceId: c.instanceId } : {}), index,
          ownerId: Number(c.ownerId ?? p.id), name: c.name, imageUrl: c.imageUrl,
          description: c.description || '', type: c.type, atk: c.atk, def: c.def,
          level: c.level, race: c.race, attribute: c.attribute,
          faceDown: Boolean(c.faceDown || c.psvLightforceHidden) };
      }),
      banishedCount: p.banished.length,
      handCount: p.hand.length, deckCount: p.deck.length,
      extraDeckCount: (p.extraDeck || []).length,
      extraDeck: p.id === me.id ? (p.extraDeck || []).map(c => ({ ...c })) : [],
      graveyard: p.graveyard.map((c, index) => ({ id: c.id, instanceId: c.instanceId, index, ownerId: p.id, name: c.name, imageUrl: c.imageUrl, description: c.description || '', type: c.type, atk: c.atk, def: c.def, level: c.level, race: c.race, attribute: c.attribute, lonBattleDestroyedTurn: c.lonBattleDestroyedTurn })),
      field: {
        monsters: p.field.monsters.map(c => cardForViewer(c, viewerId, game)),
        spells: p.field.spells.map(c => cardForViewer(c, viewerId, game)),
        fieldSpell: cardForViewer(p.field.fieldSpell, viewerId, game)
      },
      normalSummoned: p.normalSummoned,
      lonSpiritEliminationTurn: p.id === me.id && lonSpiritEliminationActive(game,p) ? Number(game.turn) : null,
      soulExchangeActive: Number(p.soulExchangeTurn) === Number(game.turn) && Boolean(p.soulExchangeTarget),
      // Do not leak the identity of a face-down opponent monster selected by Soul Exchange.
      soulExchangeTargetName: soulExchangeTarget && !soulExchangeTarget.faceDown ? soulExchangeTarget.name : null
    };
  }
  const chain = game.chain ? {
    id: game.chain.id, priorityPlayerId: game.chain.priorityPlayerId, consecutivePasses: game.chain.consecutivePasses,
    topSpeed: Number(game.chain.links.at(-1)?.speed || 0),
    context: { kind: game.chain.context?.kind || 'effect', playerId: game.chain.context?.playerId ?? null,
      attackerSlot: game.chain.context?.attackerSlot ?? null, targetSlot: game.chain.context?.targetSlot ?? null,
      summonMethod: game.chain.context?.summonMethod ?? null, summonedAtk: game.chain.context?.faceDown ? null : (game.chain.context?.card?.atk ?? null),
      summonFaceDown: Boolean(game.chain.context?.faceDown ?? game.chain.context?.card?.faceDown ?? false),
      summonPosition: game.chain.context?.position ?? null, destroyedKind: game.chain.context?.destroyedKind ?? null },
    links: game.chain.links.map((link, index) => {
      const linkDef = effectByKey(link.effectKey);
      const fieldMonsterTargets = ['monster', 'anyMonster', 'ownMonster', 'opponentMonster', 'opponentAttackMonster', 'opponentDefenseMonster'];
      const publicTarget = linkDef?.kind === 'spell' && fieldMonsterTargets.includes(linkDef.target)
        && link.target?.zone === 'monster' && !Array.isArray(link.target?.targets)
        ? { ...link.target } : null;
      return { index: index + 1, playerId: link.playerId,
        card: { id: link.card.id, name: link.card.name, imageUrl: link.card.imageUrl, type: link.card.type },
        effectKey: link.effectKey, speed: link.speed, ...(publicTarget ? { target: publicTarget } : {}) };
    })
  } : null;
  const pendingOfferingSummon = game.pendingOfferingSummon ? (Number(game.pendingOfferingSummon.playerId) === Number(viewerId) ? {
    playerId: Number(game.pendingOfferingSummon.playerId), waiting: false, cardName: game.pendingOfferingSummon.sourceCard?.name || 'Oferta Suprema'
  } : { playerId: Number(game.pendingOfferingSummon.playerId), waiting: true,
    playerName: game.players[Number(game.pendingOfferingSummon.playerId)]?.username || 'o outro duelista' }) : null;
  const choice = game.pendingChoice ? (Number(game.pendingChoice.playerId) === Number(viewerId) ? {
    id: game.pendingChoice.id, type: game.pendingChoice.type, waiting: false, playerId: Number(game.pendingChoice.playerId), prompt: game.pendingChoice.prompt,
    effectKey: game.pendingChoice.effectKey || null, filterKey: game.pendingChoice.filterKey || null,
    minSelect: game.pendingChoice.minSelect ?? 1, maxSelect: game.pendingChoice.maxSelect ?? 1,
    canDecline: Boolean(game.pendingChoice.canDecline), declineLabel: game.pendingChoice.declineLabel || 'Recusar efeito',
    sourceCard: { id: game.pendingChoice.sourceCard?.id, name: game.pendingChoice.sourceCard?.name, type: game.pendingChoice.sourceCard?.type, imageUrl: game.pendingChoice.sourceCard?.imageUrl },
    candidates: game.pendingChoice.candidates.map(candidate => {
      const card = candidate.card;
      const ownerId = Number(candidate.ownerId ?? candidate.ref?.ownerId ?? viewerId);
      // A seleção nunca deve revelar a identidade de uma carta virada para baixo controlada pelo adversário.
      const hidden = Boolean(candidate.hidden) || Boolean(card?.faceDown && ownerId !== Number(viewerId));
      const zone = candidate.ref?.zone || (game.pendingChoice.type === 'deck_search' ? 'deck' : game.pendingChoice.type === 'hand_limit_discard' ? 'hand' : null);
      const baseLabel = hidden ? (zone === 'monster' ? 'Monstro colocado' : zone === 'hand' ? 'Carta da mão do oponente' : 'Magia/Armadilha colocada') : (card?.name || 'Carta');
      const owner = game.players[ownerId];
      const ownerIsViewer = ownerId === Number(viewerId);
      const zoneLabel = ({
        monster: ownerIsViewer ? 'SEU CAMPO' : `CAMPO DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`,
        spell: ownerIsViewer ? 'SUA ZONA DE MAGIAS/ARMADILHAS' : `ZONA DE MAGIAS/ARMADILHAS DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`,
        fieldSpell: ownerIsViewer ? 'SUA ZONA DE CAMPO' : `ZONA DE CAMPO DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`,
        hand: ownerIsViewer ? 'SUA MÃO' : `MÃO DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`,
        deck: ownerIsViewer ? 'SEU DECK' : `DECK DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`,
        graveyard: ownerIsViewer ? 'SEU CEMITÉRIO' : `CEMITÉRIO DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`,
        extra: ownerIsViewer ? 'SEU EXTRA DECK' : `EXTRA DECK DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`
      })[zone] || (ownerIsViewer ? 'SUA CARTA' : `CARTA DE ${String(owner?.username || 'OPONENTE').toLocaleUpperCase('pt-BR')}`);
      return { choiceId: candidate.choiceId, ref: candidate.ref, ownerId, ownerLabel: zoneLabel, zone, hidden,
        label: baseLabel,
        card: hidden ? { type: zone === 'monster' ? 'Monster' : 'Spell/Trap' } : { id: card?.id, name: card?.name, type: card?.type, imageUrl: card?.imageUrl, atk: card?.atk, def: card?.def, level: card?.level, race: card?.race } };
    })
  } : { id: game.pendingChoice.id, type: game.pendingChoice.type, waiting: true, playerId: Number(game.pendingChoice.playerId), playerName: game.players[Number(game.pendingChoice.playerId)]?.username || 'o outro duelista', prompt: 'O outro duelista está escolhendo uma carta.' }) : null;
  const visibleLog = game.log
    .filter(entry => entry?.privateToPlayerId == null || Number(entry.privateToPlayerId) === Number(viewerId))
    .slice(-35)
    .map(({ privateToPlayerId, ...entry }) => entry);
  const sternMysticReveal = game.pendingSternMysticReveal
    && Number(game.pendingSternMysticReveal.playerId) === Number(viewerId)
    && Number(game.pendingSternMysticReveal.expiresAt) > Date.now()
    ? { id: game.pendingSternMysticReveal.id, kind: 'stern_mystic', kicker: 'EFEITO DE VIRAR', cardName: game.pendingSternMysticReveal.cardName,
      subtitle: 'Estas cartas estavam viradas para baixo no campo.', durationMs: STERN_MYSTIC_REVEAL_DURATION_MS, cards: game.pendingSternMysticReveal.cards.map(item => ({ ...item })) }
    : null;
  const privateCardReveal = game.pendingPrivateCardReveal
    && Number(game.pendingPrivateCardReveal.playerId) === Number(viewerId)
    && Number(game.pendingPrivateCardReveal.expiresAt) > Date.now()
    ? { id: game.pendingPrivateCardReveal.id, kind: 'private_card_reveal', kicker: game.pendingPrivateCardReveal.kicker || 'REVELAÇÃO PRIVADA',
      cardName: game.pendingPrivateCardReveal.cardName, subtitle: game.pendingPrivateCardReveal.subtitle,
      durationMs: PRIVATE_CARD_REVEAL_DURATION_MS,
      cards: game.pendingPrivateCardReveal.cards.map(item => ({ id: item.id, name: item.name, type: item.type, imageUrl: item.imageUrl,
        ownerId: item.ownerId, ownerName: item.ownerName, zoneLabel: item.zoneLabel })) }
    : null;
  const psvBlockedMonsterZones = Object.fromEntries(game.playerOrder.map(id=>[id,Array.from({length:5},(_,slot)=>isPsvMonsterZoneBlocked(game,id,slot))]));
  const duelClock = require('../sockets/duel-clock').publicDuelClock(game);
  return { duelClock, psvBlockedMonsterZones, summonHints: summonHintsFor(game, me), publicTargeting: publicDuelTargeting(game), duelId: game.duelId, status: game.status, turn: game.turn, phase: game.phase, phaseLabel: PHASE_LABELS[game.phase] || game.phase, firstPlayerId: game.playerOrder[0], activePlayerId: game.activePlayerId,
    viewerId: me.id, players, chain, pendingChoice: choice, pendingSternMysticReveal: sternMysticReveal, pendingPrivateCardReveal: privateCardReveal, pendingActivationReveal: game.pendingActivationReveal ? { playerId: Number(game.pendingActivationReveal.playerId), cardName: game.pendingActivationReveal.cardName, zone: game.pendingActivationReveal.zone } : null, pendingOfferingSummon, finalPhaseWindow: game.finalPhaseWindow ? { playerId: Number(game.finalPhaseWindow.playerId), turnPlayerId: Number(game.finalPhaseWindow.turnPlayerId ?? game.activePlayerId), turn: Number(game.finalPhaseWindow.turn) } : null, ranked: Boolean(game.ranked), ratingChange: game.ratingChanges ? Number(game.ratingChanges[me.id] || 0) : null, ratingAfter: game.ratingAfter ? Number(game.ratingAfter[me.id] || 0) : null, resultReward: game.resultRewards?.[me.id] || game.resultRewards?.[String(me.id)] || null, resultPersistenceError: Boolean(game.resultPersistenceError), log: visibleLog, winnerId: game.winnerId ?? null, finishReason: game.finishReason ?? null, winCondition: game.winCondition || null, exodiaReveal };
}

module.exports = { createGame, applyAction, completePendingActivationReveal, viewFor, PHASES, PHASE_LABELS, ACTIVATION_REVEAL_DELAY_MS, STERN_MYSTIC_REVEAL_DURATION_MS, PRIVATE_CARD_REVEAL_DURATION_MS };
