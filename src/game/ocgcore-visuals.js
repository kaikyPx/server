'use strict';
// Traduz o estado visual público do OCGCore para o contrato visual da arena
// (banners, sons, corrente e setas). Só recebe dados já públicos para os dois
// assentos; revelações privadas chegam separadas por assento (reveals).
const TYPE = { MONSTER: 0x1, SPELL: 0x2, TRAP: 0x4, FUSION: 0x40, RITUAL: 0x80, FIELD: 0x80000 };
const LOCATION_ZONE = { 1: 'deck', 2: 'hand', 4: 'monster', 8: 'spell', 16: 'grave', 32: 'banished', 64: 'extra' };
const LOCATION_LABEL = { 1: 'Deck', 2: 'Mão', 4: 'Zona de Monstros', 8: 'Zona de Magias/Armadilhas', 16: 'Cemitério', 32: 'Banidas', 64: 'Extra Deck' };
const SWORDS_OF_REVEALING_LIGHT = 72302403;
const CLOSED_CHAIN = new Set(['solved', 'negated', 'disabled']);

function fieldZone(ref) {
  if (!ref) return null;
  return ref.location === 4 ? 'monster' : ref.sequence === 5 ? 'fieldSpell' : 'spell';
}

function publicRef(ref, uid) {
  if (!ref) return null;
  return { ownerId: uid(ref.controller), zone: fieldZone(ref), slot: ref.sequence };
}

function activationAudio(code, rawType) {
  if (code === SWORDS_OF_REVEALING_LIGHT) return 'swords';
  if (rawType & TYPE.SPELL) return rawType & TYPE.FIELD ? 'fieldSpell' : 'spell';
  if (rawType & TYPE.TRAP) return 'trap';
  return 'cardEffect';
}

/**
 * Converte os eventos de uma revisão em eventos `duel:visual-event`.
 * @param {object} p
 * @param {Array} p.events eventos de visual.events (já públicos)
 * @param {(seat:number)=>number} p.uid assento → id do usuário
 * @param {(code:number)=>{name:string,type:number}|null} p.info dados públicos da carta
 * @param {number} p.actorId quem enviou a resposta (alvos escolhidos)
 */
function publicVisualEvents({ events, uid, info, actorId }) {
  const out = [];
  const flipSummoned = new Set();
  const tributes = new Set();
  for (const e of events || []) {
    if (e.kind === 'summon' && e.method === 'flip' && e.card) flipSummoned.add(`${e.card.controller}:${e.card.sequence}`);
  }
  for (const e of events || []) {
    if (e.kind === 'attack' && e.attacker) {
      out.push({ type: 'ATTACK', playerId: uid(e.attacker.controller), attackerSlot: e.attacker.sequence,
        targetPlayerId: uid(e.defender), targetSlot: !e.direct && e.target ? e.target.sequence : null });
    } else if (e.kind === 'summon') {
      const card = e.code ? info(e.code) : null;
      const playerId = e.card ? uid(e.card.controller) : null;
      const slot = e.card ? e.card.sequence : null;
      if (e.method === 'normal') {
        out.push({ type: 'CARD_AUDIO', playerId, audioKind: 'summon' });
      } else if (e.method === 'flip') {
        out.push({ type: 'CARD_AUDIO', playerId, audioKind: 'flip' });
        out.push({ type: 'MONSTER_REVEALED', playerId, targetSlot: slot, cardId: e.code || null, cardName: card?.name || null });
      } else {
        const raw = card?.type || 0;
        const type = raw & TYPE.FUSION ? 'FUSION_SUMMON' : raw & TYPE.RITUAL ? 'RITUAL_SUMMON' : 'SPECIAL_SUMMON';
        out.push({ type: 'CARD_AUDIO', playerId, audioKind: type === 'FUSION_SUMMON' ? 'fusion' : 'specialSummon' });
        out.push({ type, playerId, targetSlot: slot, cardId: e.code || null, cardName: card?.name || null });
      }
    } else if (e.kind === 'reveal' && e.card && !flipSummoned.has(`${e.card.controller}:${e.card.sequence}`)) {
      const card = e.code ? info(e.code) : null;
      out.push({ type: 'CARD_AUDIO', playerId: uid(e.card.controller), audioKind: 'flip' });
      out.push({ type: 'MONSTER_REVEALED', playerId: uid(e.card.controller), targetSlot: e.card.sequence, cardId: e.code || null, cardName: card?.name || null });
    } else if (e.kind === 'release') {
      // Um som de tributo por jogador e revisão, mesmo com dois tributos.
      if (!tributes.has(e.controller)) {
        tributes.add(e.controller);
        out.push({ type: 'CARD_AUDIO', playerId: uid(e.controller), audioKind: 'tribute' });
      }
    } else if (e.kind === 'chain' && e.status === 'activating') {
      const card = e.code ? info(e.code) : null;
      const raw = card?.type || 0;
      const isMonster = Boolean(raw & TYPE.MONSTER);
      const type = e.index > 1 ? 'CHAIN_ACTIVATE' : isMonster ? 'TRIGGER_EFFECT_ACTIVATED' : 'EFFECT_ACTIVATED';
      const playerId = e.controller == null ? null : uid(e.controller);
      if (type === 'EFFECT_ACTIVATED') out.push({ type: 'CARD_AUDIO', playerId, audioKind: activationAudio(e.code, raw) });
      out.push({ type, playerId, chainIndex: e.index,
        sourceZone: e.source ? fieldZone(e.source) : LOCATION_ZONE[e.from] || null,
        sourceSlot: e.source ? e.source.sequence : null,
        cardId: e.code || null, cardName: card?.name || null });
    } else if (e.kind === 'target' && e.cards?.length) {
      out.push({ type: 'TARGET_SELECTED', playerId: actorId, targets: e.cards.map(c => publicRef(c, uid)) });
    }
  }
  return out;
}

/** Corrente pública no formato antigo de `view.chain` (janela de resposta, setas e ataque). */
function chainView({ visual, uid, card, waitingPlayerId, revision }) {
  const live = (visual?.chains || []).filter(c => !CLOSED_CHAIN.has(c.status)).sort((a, b) => a.index - b.index);
  const attack = visual?.attack || null;
  if (!live.length && !attack) return null;
  const target = (visual?.targets || [])[0] || null;
  return {
    id: `ocg-${revision}`,
    priorityPlayerId: waitingPlayerId,
    topSpeed: 0,
    context: attack
      ? { kind: 'attack', playerId: uid(attack.attacker.controller), attackerSlot: attack.attacker.sequence,
        targetSlot: attack.target ? attack.target.sequence : null }
      : { kind: 'effect' },
    links: live.map((c, i) => ({
      index: c.index,
      playerId: c.controller == null ? null : uid(c.controller),
      status: c.status,
      sourceZone: c.source ? fieldZone(c.source) : LOCATION_ZONE[c.from] || null,
      card: c.code ? card(c.code) : { name: 'Efeito de carta oculta' },
      target: i === live.length - 1 && target ? publicRef(target, uid) : null,
    })),
  };
}

/** Revelações privadas (Duel.ConfirmCards) no formato da janela de revelação da arena. */
function revealView({ reveals, uid, card, players, idPrefix }) {
  const cards = [];
  for (const reveal of reveals || []) {
    for (const c of reveal.cards || []) {
      if (!c.code) continue;
      const owner = players[uid(c.controller)];
      cards.push({ ...card(c.code), ownerName: owner?.username || null,
        zoneLabel: `${LOCATION_LABEL[c.location] || 'Zona'}${c.location === 4 || c.location === 8 ? ` ${Number(c.sequence) + 1}` : ''}` });
    }
  }
  if (!cards.length) return null;
  const publicTop = reveals.every(r=>r.publicTop===true);
  const mixed = !publicTop && reveals.some(r=>r.publicTop===true);
  return { id: idPrefix, kind: publicTop?'public_top':'private', kicker: publicTop?'REVELAÇÃO DO DECK':mixed?'CARTAS REVELADAS':'REVELAÇÃO PRIVADA', cardName: cards.length === 1 ? cards[0].name : 'Cartas reveladas',
    subtitle: publicTop?'Cartas reveladas pelo efeito para ambos os duelistas.': mixed?'Cartas que o efeito autorizou você a ver.':'Só você está vendo estas cartas.', cards: cards.slice(0, 40), durationMs: publicTop?5000:3500 };
}

module.exports = { publicVisualEvents, chainView, revealView };
