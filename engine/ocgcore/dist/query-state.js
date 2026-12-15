"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.projectSnapshot = projectSnapshot;
const zones = [2, 4, 8, 16, 32, 64];
const names = ['hand', 'monsters', 'spells', 'grave', 'banished', 'extra'];
class Cursor {
    offset = 0;
    buffer;
    constructor(buffer) {
        this.buffer = buffer;
        if (!Buffer.isBuffer(buffer) || buffer.length > 4 * 1024 * 1024)
            throw Error('OCG_QUERY_BUFFER');
    }
    bytes(n) { if (!Number.isSafeInteger(n) || n < 0 || n > this.remaining)
        throw Error('OCG_QUERY_TRUNCATED'); const b = this.buffer.subarray(this.offset, this.offset + n); this.offset += n; return b; }
    get remaining() { return this.buffer.length - this.offset; }
    u8() { return this.bytes(1).readUInt8(0); }
    u16() { return this.bytes(2).readUInt16LE(0); }
    u32() { return this.bytes(4).readUInt32LE(0); }
    i32() { return this.bytes(4).readInt32LE(0); }
    u64() { return this.bytes(8).readBigUInt64LE(0).toString(); }
    bool() { const n = this.u8(); if (n > 1)
        throw Error('OCG_QUERY_BOOLEAN'); return n === 1; }
    done() { if (this.remaining !== 0)
        throw Error('OCG_QUERY_TRAILING'); }
}
function position(n) { if (n < 1 || n > 15)
    throw Error('OCG_QUERY_POSITION'); return n; }
function faceUp(n) { return (n & 5) !== 0 && (n & 10) === 0; }
function count(n) { if (n > 4096)
    throw Error('OCG_QUERY_COUNT'); return n; }
function ref(r) {
    const controller = r.u8(), location = r.u8(), sequence = r.u32(), pos = r.u32();
    if (location === 0) {
        if (controller !== 0 || sequence !== 0 || pos !== 0)
            throw Error('OCG_QUERY_REFERENCE');
        return null;
    }
    if (controller > 1 || ![1, 2, 4, 8, 16, 32, 64, 128, 129, 130, 132, 136, 144, 160, 192].includes(location))
        throw Error('OCG_QUERY_REFERENCE');
    return { controller, location, sequence, position: pos };
}
function slots(r, n) { return Array.from({ length: n }, () => r.bool() ? { position: position(r.u8()), materials: count(r.u32()) } : null); }
function fieldState(buffer) {
    const r = new Cursor(buffer);
    const options = r.u32();
    const players = Array.from({ length: 2 }, () => {
        // Core stores LP as int32_t (negative after lethal damage).
        const lp = r.i32(), monsters = slots(r, 7), spells = slots(r, 8);
        const deck = count(r.u32()), hand = count(r.u32()), grave = count(r.u32()), banished = count(r.u32()), extra = count(r.u32()), extraFaceUp = count(r.u32());
        if (extraFaceUp > extra)
            throw Error('OCG_QUERY_COUNT');
        return { lp, monsters, spells, deck, hand, grave, banished, extra, extraFaceUp };
    });
    const chainCount = count(r.u32());
    // 4 code + 10 loc_info + 6 trigger + 8 description. Do not retain private chain details.
    r.bytes(chainCount * 28);
    r.done();
    return { options, players, chainCount };
}
const flags = [1, 2, 8, 16, 32, 64, 128, 256, 512, 0x4000, 0x10000, 0x20000, 0x100000, 0x200000, 0x400000, 0x800000, 0x1000000];
function cardRecord(r) {
    let size = r.u16();
    if (size === 0)
        return null;
    const seen = new Set();
    const card = { code: 0, position: 0, type: 0, level: 0, rank: 0, attribute: 0, race: '0', attack: 0, defense: 0, leftScale: 0, rightScale: 0, link: 0, linkMarkers: 0, materialCount: 0, counters: [], equip: null, hidden: false, public: false };
    for (;;) {
        if (size < 4)
            throw Error('OCG_QUERY_RECORD_SIZE');
        const q = new Cursor(r.bytes(size));
        const flag = q.u32();
        if (flag === 0x80000000) {
            q.done();
            if (flags.some(f => !seen.has(f)))
                throw Error('OCG_QUERY_REQUIRED');
            return card;
        }
        if (seen.has(flag))
            throw Error('OCG_QUERY_DUPLICATE');
        seen.add(flag);
        switch (flag) {
            case 1:
                card.code = q.u32();
                break;
            case 2:
                card.position = position(q.u32());
                break;
            case 8:
                card.type = q.u32();
                break;
            case 16:
                card.level = q.u32();
                break;
            case 32:
                card.rank = q.u32();
                break;
            case 64:
                card.attribute = q.u32();
                break;
            case 128:
                card.race = q.u64();
                break;
            case 256:
                card.attack = q.i32();
                break;
            case 512:
                card.defense = q.i32();
                break;
            case 0x4000:
                card.equip = ref(q);
                break;
            case 0x10000:
                card.materialCount = count(q.u32());
                q.bytes(card.materialCount * 4);
                break; // no material identities yet
            case 0x20000: {
                const n = count(q.u32());
                for (let i = 0; i < n; i++)
                    card.counters.push({ type: q.u16(), count: q.u16() });
                break;
            }
            case 0x100000:
                card.public = q.bool();
                break;
            case 0x200000:
                card.leftScale = q.u32();
                break;
            case 0x400000:
                card.rightScale = q.u32();
                break;
            case 0x800000:
                card.link = q.u32();
                card.linkMarkers = q.u32();
                break;
            case 0x1000000:
                card.hidden = q.bool();
                break;
            default: throw Error('OCG_QUERY_FLAG');
        }
        q.done();
        size = r.u16();
    }
}
function zoneCards(buffer, expected) {
    const r = new Cursor(buffer);
    if (r.u32() !== r.remaining)
        throw Error('OCG_QUERY_ZONE_LENGTH');
    const cards = Array.from({ length: expected }, () => cardRecord(r));
    r.done();
    return cards;
}
// Snapshot is a replacement (not a delta). No main-deck order, opponent hand
// identities, hidden card stats, private extra-deck order or raw buffers.
function projectSnapshot(raw, viewer) {
    if (viewer !== 0 && viewer !== 1)
        throw Error('OCG_QUERY_VIEWER');
    const field = fieldState(raw.field);
    if (!Array.isArray(raw.players) || raw.players.length !== 2)
        throw Error('OCG_QUERY_PLAYERS');
    const all = field.players.map((p, seat) => {
        const buffers = raw.players[seat];
        if (!Array.isArray(buffers) || buffers.length !== 6)
            throw Error('OCG_QUERY_ZONES');
        const sizes = [p.hand, 7, 8, p.grave, p.banished, p.extra];
        return sizes.map((n, i) => {
            const b = buffers[i];
            if (!b)
                throw Error('OCG_QUERY_ZONE');
            const cards = zoneCards(b, n);
            const expected = i === 1 ? p.monsters : i === 2 ? p.spells : null;
            for (const [seq, c] of cards.entries()) {
                if (expected) {
                    const slot = expected[seq];
                    if (Boolean(slot) !== Boolean(c) || slot && c && (slot.position !== c.position || slot.materials !== c.materialCount))
                        throw Error('OCG_QUERY_INCONSISTENT');
                }
                else if (!c)
                    throw Error('OCG_QUERY_INCONSISTENT');
            }
            if (i === 5 && cards.filter(c => c && faceUp(c.position)).length !== p.extraFaceUp)
                throw Error('OCG_QUERY_INCONSISTENT');
            return cards;
        });
    });
    const players = field.players.map((p, seat) => {
        const cardsByZone = all[seat];
        const result = Object.fromEntries(names.map((name, i) => {
            const location = zones[i];
            const cards = cardsByZone[i];
            if (location === 2)
                return [name, seat === viewer ? cards.map(c => c && !c.hidden ? { code: c.code } : null) : []];
            if (location === 64)
                return [name, cards.filter(c => c && !c.hidden && (seat === viewer || faceUp(c.position))).map(c => ({ code: c.code, faceUp: faceUp(c.position) })).sort((a, b) => a.code - b.code || Number(a.faceUp) - Number(b.faceUp))];
            const projected = cards.map((c, sequence) => {
                if (!c)
                    return null;
                const visible = !c.hidden && (location === 16 || faceUp(c.position) || seat === viewer);
                const base = location === 32 ? { position: c.position } : { sequence, position: c.position };
                const onField = location === 4 || location === 8;
                if (!visible)
                    return { ...base, code: 0, ...(onField ? { materialCount: c.materialCount } : {}) };
                if (!onField || !faceUp(c.position))
                    return { ...base, code: c.code };
                const target = c.equip;
                const targetCard = target && [4, 8].includes(target.location) ? all[target.controller]?.[target.location === 4 ? 1 : 2]?.[target.sequence] : null;
                const equip = target && targetCard && !targetCard.hidden && faceUp(targetCard.position) ? { controller: target.controller, location: target.location, sequence: target.sequence } : null;
                return { ...base, code: c.code, type: c.type, level: c.level, rank: c.rank, attribute: c.attribute, race: c.race, attack: c.attack, defense: c.defense, leftScale: c.leftScale, rightScale: c.rightScale, link: c.link, linkMarkers: c.linkMarkers, materialCount: c.materialCount, counters: c.counters, equip };
            });
            if (location === 32)
                projected.sort((a, b) => (a?.code ?? 0) - (b?.code ?? 0) || (a?.position ?? 0) - (b?.position ?? 0));
            return [name, projected];
        }));
        return { seat: seat, lp: Math.max(0, p.lp), counts: { deck: p.deck, hand: p.hand, grave: p.grave, banished: p.banished, extra: p.extra, extraFaceUp: p.extraFaceUp }, zones: result, ...(seat !== viewer ? { revealedHand: cardsByZone[0].filter(c => c && !c.hidden && c.public && c.code > 0).map(c => ({ code: c.code })).sort((a, b) => a.code - b.code) } : {}) };
    });
    return { options: field.options, chainCount: field.chainCount, players };
}
