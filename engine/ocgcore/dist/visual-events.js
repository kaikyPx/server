"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.newVisualState = void 0;
exports.consumeVisual = consumeVisual;
const newVisualState = () => ({ attack: null, targets: [], graveTargets: [], chains: [], events: [], turnCounters: [], disabledMask: 0, relations: [], deckReversed: false, deckTopCodes: [null, null] });
exports.newVisualState = newVisualState;
function field(ref) {
    if (!ref || (ref.location !== 4 && ref.location !== 8) || !Number.isInteger(ref.sequence) || ref.sequence < 0 || ref.sequence >= (ref.location === 4 ? 7 : 8))
        return null;
    return { controller: ref.controller, location: ref.location, sequence: ref.sequence };
}
const faceUp = (position) => (position & 5) !== 0 && (position & 10) === 0;
const publicCode = (code) => Number.isSafeInteger(code) && code > 0 ? code : undefined;
// The visual state is shared by both seats: a code is attached only when the card is
// public to both. Activating a card from the hand reveals it under the game rules.
function publicActivation(card) {
    if (!card)
        return false;
    if (card.location === 2 || card.location === 16)
        return true;
    return (card.location === 4 || card.location === 8 || card.location === 32) && faceUp(card.position);
}
function same(a, b) { return !!a && a.controller === b.controller && a.location === b.location && a.sequence === b.sequence; }
function grave(ref) {
    return ref && ref.location === 16 && (ref.controller === 0 || ref.controller === 1) && Number.isInteger(ref.sequence) && ref.sequence >= 0 ? { controller: ref.controller, location: 16, sequence: ref.sequence } : null;
}
function removeGrave(s, refs) {
    s.graveTargets = s.graveTargets.flatMap(r => { const removed = new Set(refs.filter(x => x.controller === r.controller).map(x => x.sequence)); if (removed.has(r.sequence))
        return []; return [{ ...r, sequence: r.sequence - [...removed].filter(i => i < r.sequence).length }]; });
}
function push(s, e) { s.events.push(e); if (s.events.length > 64)
    s.events.shift(); }
// Never expose raw messages or private IDs. Only explicit public declarations carry a card ID.
// All retained markers refer only to public field slots; invalidate on movement before
// another card can occupy that slot. A marker is presentation only, never a legal action.
function invalidate(s, r) {
    if (!r)
        return;
    if (s.attack) {
        if (same(s.attack.attacker, r))
            s.attack = null;
        else if (same(s.attack.target, r))
            s.attack.target = null;
    }
    s.targets = s.targets.filter(x => !same(x, r));
    s.relations = s.relations.filter(x => !same(x.source, r) && !same(x.target, r));
    s.turnCounters = s.turnCounters.filter(x => !same(x.card, r));
    for (const c of s.chains)
        if (same(c.source, r))
            c.source = null;
    for (const e of s.events) {
        if ((e.kind === 'summon' || e.kind === 'counter' || e.kind === 'reveal') && same(e.card, r))
            e.card = null;
        if (e.kind === 'chain' && same(e.source ?? null, r))
            e.source = null;
        if (e.kind === 'target')
            e.cards = e.cards.filter(x => !same(x, r));
    }
    // Attack events keep their slots: they record the declaration of this revision. Clearing the
    // target when it is destroyed in the same batch turned a monster attack into a "direct" one.
}
function consumeVisual(s, e) {
    switch (e.kind) {
        case 'turn':
            s.attack = null;
            s.targets = [];
            s.graveTargets = [];
            s.chains = [];
            break;
        case 'phase':
            if ([1, 2, 4, 256, 512].includes(e.phase))
                s.attack = null;
            break;
        case 'fieldDisabled':
            s.disabledMask = e.mask >>> 0;
            break;
        case 'relation': {
            const source = field(e.source), target = field(e.target);
            if (!source || !target)
                break;
            const matches = (r) => same(r.source, source) && same(r.target, target);
            if (e.action === 'cancelTarget') {
                s.relations = s.relations.filter(r => !(r.kind === 'target' && matches(r)));
                break;
            }
            // Only public on-field endpoints. Equipment is refreshed from the authoritative snapshot.
            if (e.action === 'target' && faceUp(e.source.position) && faceUp(e.target.position) && !s.relations.some(matches) && s.relations.length < 64)
                s.relations.push({ source, target, kind: 'target' });
            break;
        }
        case 'win':
            s.deckReversed = false;
            s.deckTopCodes = [null, null];
            s.disabledMask = 0;
            s.relations = [];
            s.attack = null;
            s.targets = [];
            s.graveTargets = [];
            s.chains = [];
            s.turnCounters = [];
            break;
        case 'move': {
            if (e.from?.location === 1)
                s.deckTopCodes[e.from.controller] = null;
            if (e.to?.location === 1)
                s.deckTopCodes[e.to.controller] = null;
            const from = field(e.from), to = field(e.to);
            const cause = (e.reason & 0x20) ? 'battle' : (e.reason & 0x40) ? 'effect' : 'other';
            // Grave sequence is an index in a compact public pile. Remove the exact
            // departing card, shift surviving indices, and shift again for insertion.
            const gf = grave(e.from), gt = grave(e.to);
            if (gf)
                removeGrave(s, [gf]);
            if (gt)
                s.graveTargets = s.graveTargets.map(r => r.controller === gt.controller && r.sequence >= gt.sequence ? { ...r, sequence: r.sequence + 1 } : r);
            // A move may be part of a multi-card relocation. Never attach a stale turn count to a replacement.
            invalidate(s, from);
            invalidate(s, to);
            // Constants from pinned ocgapi_constants.h; never include a private card code.
            if (from && to && from.controller !== to.controller)
                push(s, { kind: 'control', from, to });
            else if (from && !to) {
                const action = (e.reason & 2) ? 'release' : (e.reason & 1) ? 'destroy' : 'other';
                push(s, { kind: 'fieldDeparture', card: from, action, destination: e.to?.location ?? 0, ...(action === 'destroy' ? { cause } : {}) });
                if (action === 'release')
                    push(s, { kind: 'release', controller: from.controller, card: from });
            }
            else if (from && to && (e.reason & 1))
                push(s, { kind: 'fieldDeparture', card: from, action: 'destroy', destination: e.to?.location ?? 0, cause });
            break;
        }
        case 'set': {
            const card = field(e.card);
            if (card)
                s.turnCounters = s.turnCounters.filter(x => !same(x.card, card));
            break;
        }
        case 'turnCounter': {
            const card = field(e.card);
            if (card && faceUp(e.card.position)) {
                s.turnCounters = s.turnCounters.filter(x => !same(x.card, card));
                s.turnCounters.push({ card, count: e.count });
            }
            break;
        }
        case 'position': {
            // A face-down monster turned face-up (attacked, flipped by an effect or flip summoned).
            const card = field(e.card);
            if (card && !faceUp(e.card.position)) {
                s.turnCounters = s.turnCounters.filter(x => !same(x.card, card));
                s.relations = s.relations.filter(x => !same(x.source, card) && !same(x.target, card));
            }
            if (card && card.location === 4 && (e.previousPosition & 10) && faceUp(e.card.position)) {
                const code = publicCode(e.code);
                push(s, { kind: 'reveal', card, ...(code ? { code } : {}) });
            }
            break;
        }
        case 'swap': {
            const a = field(e.first.card), b = field(e.second.card);
            const ac = a && s.turnCounters.find(x => same(x.card, a)), bc = b && s.turnCounters.find(x => same(x.card, b));
            invalidate(s, a);
            invalidate(s, b);
            if (a && b && a.location === b.location && faceUp(e.first.card.position) && faceUp(e.second.card.position)) {
                if (ac)
                    s.turnCounters.push({ card: b, count: ac.count });
                if (bc)
                    s.turnCounters.push({ card: a, count: bc.count });
            }
            if (a && b && a.controller !== b.controller) {
                push(s, { kind: 'control', from: a, to: b });
                push(s, { kind: 'control', from: b, to: a });
            }
            break;
        }
        case 'draw':
            s.deckTopCodes[e.player] = null;
            break;
        case 'deckTop':
            s.deckTopCodes[e.player] = (e.offset === 0 && (s.deckReversed || e.position === 4)) ? publicCode(e.code) ?? null : null;
            break;
        case 'shuffleDeck':
        case 'shuffleHand':
        case 'shuffleExtra':
        case 'swapGraveDeck':
            if (e.kind === 'shuffleDeck' || e.kind === 'swapGraveDeck')
                s.deckTopCodes[e.player] = null;
            if (e.kind === 'swapGraveDeck')
                s.graveTargets = s.graveTargets.filter(r => r.controller !== e.player);
            push(s, { kind: 'shuffle', pile: e.kind === 'shuffleDeck' ? 'deck' : e.kind === 'shuffleHand' ? 'hand' : e.kind === 'shuffleExtra' ? 'extra' : 'graveDeck', player: e.player });
            break;
        case 'reverseDeck':
            s.deckTopCodes = [null, null];
            s.deckReversed = !s.deckReversed;
            push(s, { kind: 'reverseDeck', reversed: s.deckReversed });
            break;
        case 'missedEffect':
            if (e.card)
                push(s, { kind: 'missedEffect', player: e.card.controller });
            break;
        case 'shuffleSet': {
            const slots = [...new Map([...e.before, ...e.after].map(field).filter((r) => r !== null).map(r => [`${r.controller}:${r.location}:${r.sequence}`, r])).values()].sort((a, b) => a.controller - b.controller || a.location - b.location || a.sequence - b.sequence);
            for (const r of [...e.before, ...e.after])
                invalidate(s, field(r));
            push(s, { kind: 'shuffleSet', slots });
            break;
        }
        case 'removeCards':
            for (const r of e.cards)
                if (r.location === 1)
                    s.deckTopCodes[r.controller] = null;
            removeGrave(s, e.cards.map(grave).filter((r) => r !== null));
            for (const r of e.cards)
                invalidate(s, field(r));
            break;
        case 'summoning': {
            const card = field(e.card);
            const code = faceUp(e.card.position) ? publicCode(e.code) : undefined;
            if (card)
                push(s, { kind: 'summon', method: e.method, card, ...(code ? { code } : {}) });
            break;
        }
        case 'attack': {
            const attacker = field(e.attacker), target = field(e.target);
            if (!attacker)
                break;
            const direct = e.target === null;
            const defender = attacker.controller === 0 ? 1 : 0;
            s.attack = { attacker, target, direct, defender };
            push(s, { kind: 'attack', attacker, target, direct, defender });
            break;
        }
        case 'attackDisabled':
            push(s, { kind: 'attackDisabled' });
            s.attack = null;
            break;
        case 'damageStep':
            if (e.action === 'end')
                s.attack = null;
            break;
        case 'targets': {
            const cards = [];
            for (const card of e.cards) {
                const g = grave(card);
                if (g && !s.graveTargets.some(r => r.controller === g.controller && r.sequence === g.sequence))
                    s.graveTargets.push(g);
                const r = field(card);
                if (!r)
                    continue;
                if (!cards.some(x => same(x, r)))
                    cards.push(r);
                if (!s.targets.some(x => same(x, r)))
                    s.targets.push(r);
            }
            if (cards.length)
                push(s, { kind: 'target', cards });
            break;
        }
        case 'chaining': {
            const code = publicActivation(e.card) ? publicCode(e.code) : undefined;
            const mark = { index: e.index, source: field(e.card), status: 'activating', controller: e.trigger.controller, from: e.trigger.location, ...(code ? { code } : {}) };
            s.chains = s.chains.filter(c => c.index !== e.index);
            s.chains.push(mark);
            push(s, { kind: 'chain', index: e.index, status: mark.status, controller: mark.controller, from: mark.from, source: mark.source, ...(code ? { code } : {}) });
            break;
        }
        case 'chainProgress':
        case 'chainNegation': {
            const c = s.chains.find(c => c.index === e.index);
            if (c && !(e.action === 'solved' && (c.status === 'negated' || c.status === 'disabled')))
                c.status = e.action;
            push(s, { kind: 'chain', index: e.index, status: c?.status ?? e.action, ...(c?.code ? { code: c.code } : {}), ...(c?.controller !== undefined ? { controller: c.controller } : {}) });
            break;
        }
        case 'chainEnd':
            push(s, { kind: 'chainEnd' });
            s.chains = [];
            s.targets = [];
            s.graveTargets = [];
            break;
        case 'idle':
        case 'battlePrompt':
            s.attack = null;
            if (s.chains.length === 0) {
                s.targets = [];
                s.graveTargets = [];
            }
            break;
        case 'counter': {
            const card = field(e.card);
            if (card && e.count > 0)
                push(s, { kind: 'counter', action: e.action, card, counterType: e.counterType, count: e.count });
            break;
        }
        case 'hint': {
            const action = { 6: 'race', 7: 'attribute', 8: 'card', 9: 'number' }[e.hintType];
            if (action)
                push(s, { kind: 'declaration', action, player: e.player, value: e.value });
            break;
        }
        case 'random':
            push(s, { kind: 'random', action: e.action, player: e.player, results: [...e.results] });
            break;
        case 'lp':
            push(s, { kind: 'lp', action: e.action, player: e.player, amount: e.amount });
            break;
    }
}
