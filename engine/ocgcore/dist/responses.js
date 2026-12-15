"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.promptKinds = void 0;
exports.isPrompt = isPrompt;
exports.supportsPrompt = supportsPrompt;
exports.encodeResponse = encodeResponse;
// Only prompts whose response encoding has been audited are enabled. Others
// are detected by the session and stop it, never forwarded as arbitrary bytes.
exports.promptKinds = ['idle', 'battlePrompt', 'chainPrompt', 'place', 'selectDisabledField', 'selectPosition', 'effectYesNo', 'yesNo', 'option', 'selectCard', 'selectTribute', 'selectUnselect', 'selectCounter', 'selectSum', 'announceMask', 'announceCard', 'announceNumber', 'sortCards'];
function isPrompt(e) { return exports.promptKinds.includes(e.kind); }
function supportsPrompt(p, canAnnounce = false) { return p.kind !== 'announceCard' || canAnnounce; }
function invalid() { throw new Error('DUEL_ACTION_INVALID'); }
function integer(value, min, max) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
        return invalid();
    return value;
}
function record(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return invalid();
    return value;
}
function keys(a, ...allowed) { if (Object.keys(a).length !== allowed.length || allowed.some(k => !Object.hasOwn(a, k)))
    invalid(); }
function i32(...values) { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeInt32LE(v, i * 4)); return b; }
function command(a, id, len) { keys(a, 'kind', 'command', 'index'); return i32((integer(a.index, 0, Math.min(len - 1, 32767)) << 16) | id); }
function phase(a, id, allowed) { keys(a, 'kind', 'command'); if (!allowed)
    invalid(); return i32(id); }
function indices(value, max) { if (!Array.isArray(value) || value.length > 254)
    return invalid(); const list = Array.from(value, x => integer(x, 0, max - 1)); if (new Set(list).size !== list.length)
    invalid(); return list; }
function encodeResponse(p, input, validateCard) {
    const a = record(input);
    if (a.kind !== p.kind || !supportsPrompt(p, !!validateCard))
        return invalid();
    switch (p.kind) {
        case 'idle': switch (a.command) {
            case 'summon': return command(a, 0, p.summon.length);
            case 'specialSummon': return command(a, 1, p.specialSummon.length);
            case 'reposition': return command(a, 2, p.reposition.length);
            case 'setMonster': return command(a, 3, p.setMonster.length);
            case 'setSpellTrap': return command(a, 4, p.setSpellTrap.length);
            case 'activate': return command(a, 5, p.activate.length);
            case 'battle': return phase(a, 6, p.battle);
            case 'end': return phase(a, 7, p.end);
            // Manual hand shuffle is not exposed in MetaDuel; effect-driven shuffles remain native.
            case 'shuffle': return invalid();
            default: return invalid();
        }
        case 'battlePrompt': switch (a.command) {
            case 'activate': return command(a, 0, p.activate.length);
            case 'attack': return command(a, 1, p.attack.length);
            case 'main2': return phase(a, 2, p.main2);
            case 'end': return phase(a, 3, p.end);
            default: return invalid();
        }
        case 'chainPrompt':
            keys(a, 'kind', 'index');
            if (a.index === null && !p.forced)
                return i32(-1);
            return i32(integer(a.index, 0, p.options.length - 1));
        case 'effectYesNo':
        case 'yesNo':
            keys(a, 'kind', 'yes');
            if (typeof a.yes !== 'boolean')
                return invalid();
            return i32(a.yes ? 1 : 0);
        case 'sortCards': {
            keys(a, 'kind', 'indices');
            const order = indices(a.indices, p.cards.length);
            if (order.length !== p.cards.length || order.length > 128)
                return invalid();
            const ranks = Buffer.alloc(order.length);
            order.forEach((index, rank) => { ranks[index] = rank; });
            return ranks;
        }
        case 'option':
            keys(a, 'kind', 'index');
            return i32(integer(a.index, 0, p.options.length - 1));
        case 'selectPosition': {
            keys(a, 'kind', 'position');
            const pos = integer(a.position, 1, 8);
            if (![1, 2, 4, 8].includes(pos) || !(p.positions & pos))
                return invalid();
            return i32(pos);
        }
        case 'place':
        case 'selectDisabledField': {
            keys(a, 'kind', 'zones');
            if (!Array.isArray(a.zones) || a.zones.length !== p.count || !p.count || p.count > 30)
                return invalid();
            const bytes = [];
            let mask = p.mask >>> 0;
            for (const value of a.zones) {
                const z = record(value);
                keys(z, 'controller', 'location', 'sequence');
                const controller = integer(z.controller, 0, 1), location = integer(z.location, 4, 8);
                if (location !== 4 && location !== 8)
                    return invalid();
                const sequence = integer(z.sequence, 0, location === 4 ? 6 : 7);
                const bit = (1 << ((controller === p.player ? 0 : 16) + (location === 4 ? 0 : 8) + sequence)) >>> 0;
                if (mask & bit)
                    return invalid();
                mask = (mask | bit) >>> 0;
                bytes.push(controller, location, sequence);
            }
            return Buffer.from(bytes);
        }
        case 'selectCard':
        case 'selectTribute': {
            keys(a, 'kind', 'indices');
            if (a.indices === null) {
                if (!p.cancelable)
                    return invalid();
                return i32(-1);
            }
            const list = indices(a.indices, p.cards.length);
            if (list.length > p.max)
                return invalid();
            const total = p.kind === 'selectTribute' ? list.reduce((n, i) => n + p.cards[i].release, 0) : list.length;
            if (total < p.min)
                return invalid();
            return i32(0, list.length, ...list);
        }
        case 'selectUnselect': {
            keys(a, 'kind', 'index');
            if (a.index === null) {
                if (!p.finishable && !p.cancelable)
                    return invalid();
                return i32(-1);
            }
            return i32(1, integer(a.index, 0, p.selectable.length + p.selected.length - 1));
        }
        case 'selectCounter': {
            keys(a, 'kind', 'amounts');
            if (!Array.isArray(a.amounts) || a.amounts.length !== p.cards.length || p.cards.length > 254)
                return invalid();
            const amounts = Array.from(a.amounts, (v, i) => integer(v, 0, Math.min(32767, p.cards[i].available)));
            if (amounts.reduce((n, x) => n + x, 0) !== p.count)
                return invalid();
            const b = Buffer.alloc(amounts.length * 2);
            amounts.forEach((n, i) => b.writeInt16LE(n, i * 2));
            return b;
        }
        case 'announceMask': {
            keys(a, 'kind', 'mask');
            if (typeof a.mask !== 'string' || !/^(0|[1-9][0-9]{0,19})$/.test(a.mask))
                return invalid();
            const mask = BigInt(a.mask), available = BigInt(p.mask), width = p.action === 'race' ? 64 : 32;
            if (mask >= (1n << BigInt(width)) || (mask & ~available) !== 0n || mask.toString(2).replace(/0/g, '').length !== p.count)
                return invalid();
            const b = Buffer.alloc(width / 8);
            if (width === 64)
                b.writeBigUInt64LE(mask);
            else
                b.writeUInt32LE(Number(mask));
            return b;
        }
        case 'announceCard': {
            keys(a, 'kind', 'code');
            const code = integer(a.code, 1, 0x7fffffff);
            if (!validateCard?.(code, p.opcodes))
                return invalid();
            return i32(code);
        }
        case 'announceNumber':
            keys(a, 'kind', 'index');
            return i32(integer(a.index, 0, p.options.length - 1));
        case 'selectSum': {
            keys(a, 'kind', 'indices');
            const list = indices(a.indices, p.cards.length);
            const params = [...p.mandatory, ...list.map(i => p.cards[i])].map(c => [c.parameter & 0xffff, c.parameter >> 16]);
            if (!params.length || params.length > 254 || p.target > 65535)
                return invalid();
            if (p.mode === 'exact') {
                if (list.length < p.min || list.length > p.max)
                    return invalid();
                // Mirror select_sum_check1: all prefixes leave a positive remainder;
                // the last card must match the remaining sum. DP bounds runtime.
                let sums = new Set([0]);
                for (let i = 0; i < params.length; i++) {
                    const [lo, hi] = params[i];
                    const next = new Set();
                    const last = i === params.length - 1;
                    for (const sum of sums)
                        for (const v of [lo, hi]) {
                            if (v <= 0)
                                continue; // Positive choices are order-independent after native pointer sorting.
                            const total = sum + v;
                            if (sum < p.target && (last ? total === p.target : total < p.target))
                                next.add(total);
                        }
                    sums = next;
                    if (!sums.size)
                        return invalid();
                }
                if (!sums.has(p.target))
                    return invalid();
            }
            else {
                // The pinned core checks max reach and minimality, not min/max counts in this mode.
                let sum = 0, mx = 0, mn = 0x7fffffff;
                for (const [lo, hi] of params) {
                    const ms = hi !== 0 && hi < lo ? hi : lo;
                    sum += ms;
                    mx += Math.max(lo, hi);
                    mn = Math.min(mn, ms);
                }
                if (mx < p.target || sum - mn >= p.target)
                    return invalid();
            }
            return i32(0, list.length, ...list);
        }
        default: return invalid();
    }
}
