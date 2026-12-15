"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DuelSession = void 0;
const match_history_js_1 = require("./match-history.js");
const node_crypto_1 = require("node:crypto");
const protocol_js_1 = require("./protocol.js");
const responses_js_1 = require("./responses.js");
const visual_events_js_1 = require("./visual-events.js");
// Bound synchronous automatic responses per externally initiated operation.
const MAX_EMPTY_CHAIN_PASSES = 128;
// Pinned core field.h timing masks. A nonzero specialCount means an event-specific
// or timing-recommended response exists (processor.cpp QuickEffect). Keep the
// complete prompt in that case: only the core knows which options are legal.
const MSET = 0x200, SSET = 0x400, ROUTINE_DRAW = 0x210003;
// The core offers free-chain windows at several battle boundaries. Only a
// nonempty, identical list of options already declined by this seat may be
// marked redundant. No client preference is applied by the native adapter.
function attackChoices(p) {
    if (p.kind !== 'chainPrompt' || p.forced || !p.options.length || !p.options.every(o => o.mode === 0))
        return null;
    const keys = p.options.map(o => JSON.stringify([o.code, o.controller, o.location, o.sequence, o.position, o.description, o.mode])).sort();
    // Two indistinguishable effects are not evidence of the same option.
    if (new Set(keys).size !== keys.length)
        return null;
    return JSON.stringify(keys);
}
function skipOpponentSetResponse(p, window) {
    return window !== null && p.kind === 'chainPrompt' && p.player !== window.seat &&
        !p.forced && p.specialCount === 0 && p.options.length > 0 && p.options.length < 256 &&
        p.options.every(o => o.mode === 0) &&
        (p.opponentTiming & window.timing) !== 0 &&
        (p.opponentTiming & ~(window.timing | ROUTINE_DRAW)) === 0 &&
        (p.timing & ~ROUTINE_DRAW) === 0;
}
// The native bridge uses fixed Portuguese messages, sometimes followed by private
// paths/passcodes or Lua error text. Classify only known prefixes, never forward suffixes.
function failureCode(message) {
    if (/^(?:DUEL_ENGINE_|OCGCORE_|OCG_QUERY_)[A-Z0-9_]{1,80}$/.test(message))
        return message;
    const known = [
        ['OCGCore indisponível. Execute npm run engine:install', 'OCGCORE_NATIVE_UNAVAILABLE'],
        ['OCGCore não inicializado.', 'OCGCORE_NATIVE_NOT_INITIALIZED'],
        ['Main Deck deve ter 1 a 60 cartas', 'OCGCORE_NATIVE_DECK_INVALID'],
        ['Uma carta do deck não existe na tabela datas', 'OCGCORE_NATIVE_CARD_MISSING'],
        ['OCG_CreateDuel falhou;', 'OCGCORE_NATIVE_CREATE_FAILED'],
        ['Script obrigatório ausente:', 'OCGCORE_NATIVE_SCRIPT_MISSING'],
        ['Script Lua não encontrado:', 'OCGCORE_NATIVE_SCRIPT_MISSING'],
        ['Não foi possível carregar constant.lua/utility.lua.', 'OCGCORE_NATIVE_GLOBAL_SCRIPT_FAILED'],
        ['Não foi possível ler o script:', 'OCGCORE_NATIVE_SCRIPT_READ_FAILED'],
        ['Script Lua vazio:', 'OCGCORE_NATIVE_SCRIPT_EMPTY'],
        ['Erro Lua ao carregar:', 'OCGCORE_NATIVE_SCRIPT_LOAD_FAILED'],
        ['Erro OCGCore/Lua:', 'OCGCORE_NATIVE_LUA_ERROR'],
        ['Mensagens acumuladas do OCGCore excedem o limite', 'OCGCORE_NATIVE_MESSAGE_LIMIT'],
        ['Mensagem do OCGCore excede o limite', 'OCGCORE_NATIVE_MESSAGE_LIMIT'],
        ['OCGCore excedeu o limite de passos', 'OCGCORE_NATIVE_STEP_LIMIT'],
        ['Consulta OCGCore inválida ou excede o limite.', 'OCGCORE_NATIVE_QUERY_INVALID'],
        ['Duelo OCGCore inexistente.', 'OCGCORE_NATIVE_SESSION_MISSING'],
        ['Duelo não encontrado.', 'OCGCORE_NATIVE_SESSION_MISSING'],
    ];
    return known.find(([prefix]) => message.startsWith(prefix))?.[1] ?? 'NATIVE_OR_INTERNAL_FAILURE';
}
// A synchronous, in-memory server-side session. Identity MUST come from the
// authenticated server context, never from a client-supplied seat or user ID.
// Only bounded, public visual events from the latest revision are exposed; no raw
// engine messages or native IDs. The transport uses individual authenticated views.
class DuelSession {
    id = (0, node_crypto_1.randomUUID)();
    #driver;
    #nativeId = null;
    #users;
    #stage = 'create';
    #messageType = null;
    #frameTypes = [];
    #revision = 0;
    #status = 'waiting';
    #turn = 0;
    #turnPlayer = null;
    #phase = null;
    #visual = (0, visual_events_js_1.newVisualState)();
    #history = new match_history_js_1.MatchHistory();
    #reveals = [[], []];
    #setWindow = null;
    #attackStage = null;
    #attackDeclines = [null, null];
    #attackResponse;
    #clearAttackDeclines() { this.#attackDeclines = [null, null]; }
    #cardTypePrompt = false;
    #promptPurpose;
    #prompt = null;
    #fields = null;
    #outcome = null;
    constructor(driver, a, b) {
        if (![a.userId, b.userId].every(x => Number.isSafeInteger(x) && x > 0) || a.userId === b.userId)
            throw Error('DUEL_PLAYERS_INVALID');
        this.#driver = driver;
        this.#users = [a.userId, b.userId];
        try {
            const created = driver.createDuel(a.main, a.extra, b.main, b.extra);
            this.#nativeId = created.id;
            this.#consume(created.initial);
        }
        catch (e) {
            this.#report(e);
            this.#abort();
            throw Error('DUEL_ENGINE_FAILURE');
        }
    }
    #seat(userId) { if (userId === this.#users[0])
        return 0; if (userId === this.#users[1])
        return 1; throw Error('DUEL_ACCESS_DENIED'); }
    #report(error) {
        // Never log raw buffers, responses, card codes, deck order or private prompts.
        const message = error instanceof Error ? error.message : '';
        const code = failureCode(message);
        const d = { stage: this.#stage, code, messageType: this.#messageType, revision: this.#revision, turn: this.#turn, phase: this.#phase, promptKind: this.#prompt?.kind ?? null, frameTypes: this.#frameTypes.slice(-32) };
        try {
            this.#driver.onFailure?.(d);
        }
        catch { /* diagnostic must never affect match cleanup */ }
    }
    #release() { const id = this.#nativeId; this.#nativeId = null; if (id !== null)
        this.#driver.destroyDuel(id); }
    #abort() { this.#history.clear(); this.#visual = (0, visual_events_js_1.newVisualState)(); this.#reveals = [[], []]; this.#status = 'aborted'; this.#prompt = null; this.#fields = null; this.#outcome = null; this.#revision++; try {
        this.#release();
    }
    catch (e) {
        this.#stage = 'destroy';
        this.#report(e);
    } }
    #consume(result, declaredType) {
        let automaticPasses = 0;
        this.#visual.events = [];
        this.#reveals = [[], []];
        this.#attackResponse = undefined;
        if (declaredType)
            this.#visual.events.push({ kind: 'declaration', action: 'cardType', ...declaredType });
        for (;;) {
            this.#stage = 'framing';
            this.#messageType = null;
            this.#frameTypes = [];
            const nativeId = this.#nativeId;
            if (!nativeId || ![0, 1].includes(result.status))
                throw Error('DUEL_ENGINE_STATUS');
            if (!Buffer.isBuffer(result.message) || result.message.length > 4 * 1024 * 1024)
                throw Error('DUEL_ENGINE_MESSAGE');
            const frames = (0, protocol_js_1.splitOcgFrames)(result.message);
            this.#frameTypes = frames.map(f => f.type).slice(-32);
            this.#stage = 'decode';
            let prompt = null;
            let outcome = null;
            let attackHint = null;
            let cardTypeHint = null;
            for (const [i, frame] of frames.entries()) {
                this.#messageType = frame.type;
                this.#stage = 'decode';
                const e = (0, protocol_js_1.decodeOcgFrame)(frame);
                if (e.kind === 'retry')
                    throw Error('DUEL_ENGINE_RETRY');
                if (e.kind === 'unsupported')
                    throw Error('DUEL_ENGINE_UNSUPPORTED');
                this.#stage = 'event';
                // A real MSG_SET in a main phase starts a short-lived response window.
                // Never infer a set from residual timing bits or hidden card identities.
                if (e.kind === 'set') {
                    const c = e.card;
                    this.#setWindow = this.#visual.chains.length === 0 && !this.#visual.attack &&
                        (this.#phase === 4 || this.#phase === 256) && c.controller === this.#turnPlayer &&
                        (c.position & 10) !== 0 && (c.location === 4 || c.location === 8)
                        ? { seat: c.controller, timing: c.location === 4 ? MSET : SSET } : null;
                }
                else if (e.kind !== 'hint' && e.kind !== 'presentationHint' && e.kind !== 'chainPrompt') {
                    // Any other event or decision invalidates the evidence, including a
                    // chain activation, summon, phase transition or return to idle.
                    this.#setWindow = null;
                }
                // Restart the evidence on every actual declaration/replay. Any game
                // event other than a timing hint or the start of damage invalidates
                // declines, including a revealed defender, a chain or movement.
                if (e.kind === 'attack') {
                    this.#attackStage = 'declaration';
                    this.#clearAttackDeclines();
                }
                else if (e.kind === 'damageStep' && e.action === 'start') {
                    if (this.#attackStage)
                        this.#attackStage = 'damage';
                }
                else if (e.kind === 'hint' && e.hintType === 1 && e.value === '24' && this.#attackStage === 'declaration') {
                    this.#attackStage = 'beforeDamage';
                }
                else if (e.kind !== 'hint' && e.kind !== 'presentationHint' && e.kind !== 'chainPrompt') {
                    this.#clearAttackDeclines();
                    if (e.kind === 'damageStep' || e.kind === 'attackDisabled' || e.kind === 'turn' || e.kind === 'phase' || e.kind === 'idle' || e.kind === 'battlePrompt' || e.kind === 'win')
                        this.#attackStage = null;
                }
                // History is isolated: a presentation failure must never affect legal play.
                try {
                    this.#history.consume(e);
                }
                catch {
                    this.#history.clear();
                }
                (0, visual_events_js_1.consumeVisual)(this.#visual, e);
                if (!this.#visual.attack) {
                    this.#attackStage = null;
                    this.#clearAttackDeclines();
                }
                if (e.kind === 'confirmCards') {
                    const seen = (0, protocol_js_1.projectOcgEvent)(e, e.player);
                    if (seen && seen.kind === 'confirmCards' && seen.cards.length && this.#reveals[e.player].length < 16)
                        this.#reveals[e.player].push({ cards: seen.cards.slice(0, 40) });
                }
                if (e.kind === 'confirmTop') {
                    for (const seat of [0, 1]) {
                        const seen = (0, protocol_js_1.projectOcgEvent)(e, seat);
                        if (seen?.kind === 'confirmTop' && seen.codes.length && this.#reveals[seat].length < 16)
                            this.#reveals[seat].push({ publicTop: true, cards: seen.codes.slice(0, 40).filter(code => code > 0).map(code => ({ code, controller: e.player, location: e.pile === 'deck' ? 1 : 64 })) });
                    }
                }
                if (e.kind === 'hint' && e.hintType === 3) {
                    attackHint = e.value === '549' ? e.player : null;
                    cardTypeHint = e.value === '554' ? e.player : null;
                }
                if (e.kind === 'turn') {
                    this.#turn++;
                    this.#turnPlayer = e.player;
                    this.#phase = null;
                }
                if (e.kind === 'phase')
                    this.#phase = e.phase;
                if (e.kind === 'win') {
                    outcome = { winner: e.winner, reason: e.reason };
                    break;
                }
                if ((0, responses_js_1.isPrompt)(e)) {
                    if (prompt || i !== frames.length - 1 || !(0, responses_js_1.supportsPrompt)(e, !!this.#driver.validateAnnounceCard))
                        throw Error('DUEL_ENGINE_PROMPT');
                    prompt = e;
                }
            }
            // MSG_WIN is terminal, even if a later idle prompt/status AWAITING follows.
            if (!outcome && (result.status !== 1 || !prompt))
                throw Error('DUEL_ENGINE_STATE');
            // SelectChain accepts int32(-1) only when not forced. Empty prompts are
            // always passed. Nonempty prompts are passed ONLY for a confirmed set
            // and the opponent's free-chain-only window. Never suppress a trigger.
            if (!outcome && prompt?.kind === 'chainPrompt' && (prompt.options.length === 0 || skipOpponentSetResponse(prompt, this.#setWindow))) {
                if (prompt.forced)
                    throw Error('DUEL_ENGINE_PROMPT');
                if (automaticPasses >= MAX_EMPTY_CHAIN_PASSES)
                    throw Error('DUEL_ENGINE_AUTO_PASS_LIMIT');
                automaticPasses++;
                this.#stage = 'automaticPass';
                result = this.#driver.respond(nativeId, (0, responses_js_1.encodeResponse)(prompt, { kind: 'chainPrompt', index: null }));
                continue;
            }
            // Publish only the final stable boundary, never intermediate empty prompts.
            this.#stage = 'snapshot';
            this.#messageType = null;
            const fields = [this.#driver.snapshot(nativeId, 0), this.#driver.snapshot(nativeId, 1)];
            this.#visual.turnCounters = this.#visual.turnCounters.filter(({ card }) => fields.every(f => {
                const c = f.players.find(p => p.seat === card.controller)?.zones[card.location === 4 ? 'monsters' : 'spells'][card.sequence];
                return !!c?.code && !!((c.position ?? 0) & 5) && !((c.position ?? 0) & 10);
            }));
            // Public equipment links are rebuilt each snapshot; no stale slot associations.
            for (const seat of [0, 1])
                if (fields[0].players[seat]?.counts.deck === 0)
                    this.#visual.deckTopCodes[seat] = null;
            const visible = (r) => fields.every(f => { const c = f.players[r.controller]?.zones[r.location === 4 ? 'monsters' : 'spells'][r.sequence]; return !!c?.code && !!((c.position ?? 0) & 5) && !((c.position ?? 0) & 10); });
            this.#visual.relations = this.#visual.relations.filter(r => r.kind === 'target' && visible(r.source) && visible(r.target));
            for (const p of fields[0].players)
                for (const location of [4, 8])
                    for (const [sequence, c] of p.zones[location === 4 ? 'monsters' : 'spells'].entries()) {
                        const t = c?.equip;
                        if (!t || (t.controller !== 0 && t.controller !== 1) || (t.location !== 4 && t.location !== 8))
                            continue;
                        const source = { controller: p.seat, location, sequence }, target = { controller: t.controller, location: t.location, sequence: t.sequence };
                        if (visible(source) && visible(target)) {
                            this.#visual.relations = this.#visual.relations.filter(r => !(r.source.controller === source.controller && r.source.location === source.location && r.source.sequence === source.sequence && r.target.controller === target.controller && r.target.location === target.location && r.target.sequence === target.sequence));
                            this.#visual.relations.push({ source, target, kind: 'equip' });
                        }
                    }
            this.#visual.graveTargets = this.#visual.graveTargets.filter(r => fields.every(f => {
                const c = f.players.find(p => p.seat === r.controller)?.zones.grave[r.sequence];
                return !!c?.code;
            }));
            // A snapshot change invalidates the previous decline even if the core
            // did not emit a presentation event (e.g. a continuous stat modifier).
            if (this.#attackStage && this.#attackDeclines.some(x => x !== null) && this.#fields && JSON.stringify(this.#fields, (k, v) => k === 'revealedHand' ? undefined : v) !== JSON.stringify(fields, (k, v) => k === 'revealedHand' ? undefined : v))
                this.#clearAttackDeclines();
            if (!outcome && prompt?.kind === 'chainPrompt' && this.#attackStage && this.#visual.attack) {
                const choices = attackChoices(prompt), timing = prompt.timing | prompt.opponentTiming;
                const repeat = !!choices && prompt.specialCount === 0 && this.#visual.chains.length === 0 && fields.every(f => f.chainCount === 0) &&
                    (timing === 0 || timing === 0x1000000) && this.#attackDeclines[prompt.player] === choices;
                this.#attackResponse = { stage: this.#attackStage, repeat };
            }
            if (!outcome) {
                try {
                    this.#history.seed(fields);
                }
                catch {
                    this.#history.clear();
                }
            }
            this.#fields = structuredClone(fields);
            this.#prompt = prompt;
            this.#cardTypePrompt = !outcome && prompt?.kind === 'option' && prompt.player === cardTypeHint && prompt.options.length > 0 && prompt.options.every(x => ['70', '71', '72'].includes(x));
            this.#promptPurpose = !outcome && prompt?.kind === 'selectCard' && prompt.player === attackHint && prompt.min === 1 && prompt.max === 1 ? 'attackTarget' : !outcome && (prompt?.kind === 'yesNo' || prompt?.kind === 'effectYesNo') && prompt.description === '31' ? 'directAttack' : undefined;
            this.#outcome = outcome;
            this.#revision++;
            if (outcome) {
                this.#status = 'finished';
                this.#prompt = null;
                this.#release();
            }
            return;
        }
    }
    history(userId, before) { const seat = this.#seat(userId); return this.#status === 'waiting' ? this.#history.page(seat, before) : { entries: [], hasOlder: false, truncated: false }; }
    view(userId) {
        const seat = this.#seat(userId);
        return structuredClone({ id: this.id, revision: this.#revision, seat, status: this.#status, turn: this.#turn, turnPlayer: this.#turnPlayer, phase: this.#phase,
            attackResponse: this.#prompt?.player === seat ? this.#attackResponse : undefined, promptPurpose: this.#prompt?.player === seat ? this.#promptPurpose : undefined, waitingFor: this.#prompt?.player ?? null, prompt: this.#prompt?.player === seat ? (0, protocol_js_1.projectOcgEvent)(this.#prompt, seat) : null, field: this.#fields?.[seat] ?? null, outcome: this.#outcome, visual: { ...this.#visual, events: this.#visual.events.filter(e => e.kind !== 'missedEffect' || e.player === seat) }, reveals: this.#reveals[seat] });
    }
    submit(userId, revision, action) {
        const seat = this.#seat(userId);
        if (this.#status !== 'waiting' || !this.#prompt || !this.#nativeId)
            throw Error('DUEL_NOT_WAITING');
        if (revision !== this.#revision)
            throw Error('DUEL_STALE_REVISION');
        if (this.#prompt.player !== seat)
            throw Error('DUEL_NOT_YOUR_PROMPT');
        // Invalid client actions never advance native state or consume the prompt.
        const response = (0, responses_js_1.encodeResponse)(this.#prompt, action, this.#driver.validateAnnounceCard);
        const declaredType = this.#cardTypePrompt && this.#prompt.kind === 'option' ? { player: seat, value: this.#prompt.options[response.readInt32LE()] } : undefined;
        // Only declining a chain can continue the same confirmed set window.
        if (this.#prompt.kind !== 'chainPrompt' || response.readInt32LE() !== -1)
            this.#setWindow = null;
        if (this.#prompt.kind === 'chainPrompt' && response.readInt32LE() === -1 && this.#attackResponse && this.#visual.chains.length === 0) {
            const choices = attackChoices(this.#prompt);
            // Only the actual accepted decline is remembered; no stale client data.
            this.#attackDeclines[seat] = choices;
        }
        else
            this.#clearAttackDeclines();
        try {
            this.#stage = 'respond';
            this.#messageType = null;
            this.#frameTypes = [];
            this.#consume(this.#driver.respond(this.#nativeId, response), declaredType);
        }
        catch (e) {
            this.#report(e);
            this.#abort();
            throw Error('DUEL_ENGINE_FAILURE');
        }
        return this.view(userId);
    }
    // Only the trusted manager may call this; no native response or fabricated engine message.
    forfeit(userId, reason) {
        const seat = this.#seat(userId);
        if (this.#status !== 'waiting')
            throw Error('DUEL_NOT_WAITING');
        this.#history.clear();
        this.#status = 'finished';
        this.#prompt = null;
        this.#outcome = { winner: seat === 0 ? 1 : 0, reason };
        this.#visual = (0, visual_events_js_1.newVisualState)();
        this.#reveals = [[], []];
        this.#revision++;
        this.#release();
    }
    close() { this.#history.clear(); if (this.#status === 'waiting')
        this.#abort(); }
}
exports.DuelSession = DuelSession;
