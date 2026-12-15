"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateDeck = validateDeck;
const EXTRA = 0x40 | 0x2000 | 0x800000 | 0x4000000;
const TOKEN = 0x4000, MONSTER = 1, SPELL = 2, TRAP = 4;
function invalid() { throw Error('DUEL_DECK_INVALID'); }
function validateDeck(deck, lookup) {
    if (!Number.isSafeInteger(deck.userId) || deck.userId < 1)
        return invalid();
    const side = deck.side ?? [];
    if (!Array.isArray(deck.main) || !Array.isArray(deck.extra) || !Array.isArray(side) || deck.main.length < 40 || deck.main.length > 60 || deck.extra.length > 15 || side.length > 15)
        return invalid();
    const copies = new Map();
    for (const [zone, cards] of [['main', deck.main], ['extra', deck.extra], ['side', side]]) {
        for (const code of cards) {
            if (!Number.isSafeInteger(code) || code <= 0 || code > 0x7fffffff)
                return invalid();
            const card = lookup(code);
            if (!card || !Number.isSafeInteger(card.type) || !Number.isSafeInteger(card.alias) || card.alias < 0)
                return invalid();
            const base = card.type & 7;
            if (![MONSTER, SPELL, TRAP].includes(base) || (card.type & TOKEN))
                return invalid();
            const extra = base === MONSTER && !!(card.type & EXTRA);
            if ((zone === 'extra' && !extra) || (zone === 'main' && extra))
                return invalid();
            const key = card.alias || code;
            const count = (copies.get(key) ?? 0) + 1;
            if (count > 3)
                return invalid();
            copies.set(key, count);
        }
    }
    return { userId: deck.userId, main: [...deck.main], extra: [...deck.extra] };
}
