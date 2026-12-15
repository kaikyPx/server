"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MatchHistory = void 0;
const MAX_ENTRIES = 2000;
const faceUp = (p) => !!p && !!(p & 5) && !(p & 10);
const codeOk = (n) => Number.isSafeInteger(n) && n > 0 && n <= 0xffffffff;
const field = (r) => !!r && (r.location === 4 || r.location === 8);
const key = (r) => `${r.controller}:${r.location}:${r.sequence}`;
const publicLocation = (r) => !!r && (r.location === 16 || ((field(r) || r.location === 32) && faceUp(r.position)));
const label = (r) => r.location === 4 ? `Monstro na zona ${r.sequence + 1}` : r.location === 8 ? (r.sequence === 5 ? 'Magia de Campo' : `Magia/Armadilha na zona ${r.sequence + 1}`) : r.location === 16 ? 'Carta no Cemitério' : r.location === 32 ? 'Carta banida' : r.location === 2 ? 'Carta na mão' : r.location === 1 ? 'Carta no Deck' : 'Carta';
/** Presentation-only history. Never stores private prompt options, hidden card codes or raw frames. */
class MatchHistory {
    rows = [[], []];
    seq = [0, 0];
    turn = 0;
    known = new Map();
    chains = new Map();
    add(row) { const { privateSeat, ...publicRow } = row; for (const seat of [0, 1]) {
        if (privateSeat !== undefined && privateSeat !== seat)
            continue;
        const rows = this.rows[seat];
        rows.push({ seq: ++this.seq[seat], turn: this.turn, ...publicRow });
        if (rows.length > MAX_ENTRIES)
            rows.shift();
    } }
    ref(r) { const code = publicLocation(r) ? this.known.get(key(r)) : undefined; return { label: label(r), player: r.controller, ...(code ? { code } : {}) }; }
    put(r, code) { if (!r || !field(r))
        return; this.known.delete(key(r)); if (publicLocation(r) && codeOk(code))
        this.known.set(key(r), code); }
    updateGrave(r, delta) { if (r?.location !== 16)
        return; const prefix = `${r.controller}:16:`; const next = []; for (const [k, v] of this.known) {
        if (!k.startsWith(prefix))
            continue;
        const i = Number(k.slice(prefix.length));
        this.known.delete(k);
        if (delta === -1 && i === r.sequence)
            continue;
        const n = delta === 1 ? (i >= r.sequence ? i + 1 : i) : (i > r.sequence ? i - 1 : i);
        next.push([`${prefix}${n}`, v]);
    } for (const [k, v] of next)
        this.known.set(k, v); }
    clearPile(r) { if (r?.location !== 16)
        return; for (const k of this.known.keys())
        if (k.startsWith(`${r.controller}:16:`))
            this.known.delete(k); }
    seed(fields) { this.known.clear(); for (const p of fields[0].players)
        for (const loc of [4, 8, 16]) {
            const zone = loc === 4 ? 'monsters' : loc === 8 ? 'spells' : 'grave';
            for (const [i, c] of p.zones[zone].entries()) {
                const other = fields[1].players.find(x => x.seat === p.seat)?.zones[zone][i];
                if (c && other && c.code === other.code && codeOk(c.code) && (loc === 16 || faceUp(c.position) && faceUp(other.position)))
                    this.known.set(key({ controller: p.seat, location: loc, sequence: i }), c.code);
            }
        } }
    consume(e) {
        switch (e.kind) {
            case 'turn':
                this.turn++;
                this.chains.clear();
                this.add({ title: 'Início do turno', player: e.player });
                break;
            case 'phase': {
                const detail = { 1: 'Compra', 2: 'Preparação', 4: 'Principal 1', 8: 'Início da batalha', 16: 'Batalha', 32: 'Etapa de dano', 64: 'Cálculo de dano', 128: 'Fim da batalha', 256: 'Principal 2', 512: 'Final' }[e.phase];
                if (detail)
                    this.add({ title: 'Mudança de fase', detail });
                break;
            }
            case 'draw':
                this.add({ title: 'Compra de cartas', player: e.player, detail: `${e.cards.length} carta(s)` });
                break;
            case 'set':
                this.put(e.card, e.code);
                this.add({ title: e.card.location === 4 ? 'Monstro baixado' : 'Magia/Armadilha baixada', player: e.card.controller, card: { label: label(e.card) } });
                break;
            case 'summoning':
                this.put(e.card, e.code);
                this.add({ title: e.method === 'normal' ? 'Invocação-Normal declarada' : e.method === 'special' ? 'Invocação-Especial declarada' : 'Invocação-Flip declarada', player: e.card.controller, card: this.ref(e.card) });
                break;
            case 'summoned':
                this.add({ title: e.method === 'normal' ? 'Invocação-Normal concluída' : e.method === 'special' ? 'Invocação-Especial concluída' : 'Invocação-Flip concluída' });
                break;
            case 'position':
                this.put(e.card, e.code);
                this.add({ title: 'Posição de batalha alterada', player: e.card.controller, card: this.ref(e.card), detail: faceUp(e.card.position) ? (e.card.position === 1 ? 'Ataque' : 'Defesa') : 'Face para baixo' });
                break;
            case 'move': {
                const { from, to, code, reason } = e;
                const visible = publicLocation(to) || !!from && publicLocation(from) && this.known.get(key(from)) === code;
                const card = { label: from && field(from) ? label(from) : to ? label(to) : 'Carta', ...(visible && codeOk(code) ? { code } : {}) };
                if (field(from) && field(to) && from.controller !== to.controller)
                    this.add({ title: 'Controle alterado', player: to.controller, card });
                else if (reason & 2)
                    this.add({ title: 'Tributo realizado', player: from?.controller, card });
                else if (reason & 1)
                    this.add({ title: reason & 32 ? 'Destruída em batalha' : reason & 64 ? 'Destruída por efeito' : 'Carta destruída', player: from?.controller, card });
                else if (to?.location === 32)
                    this.add({ title: 'Carta banida', player: to.controller, card });
                else if (reason & 0x4000)
                    this.add({ title: 'Carta descartada', player: from?.controller, card });
                else if (field(from) && !field(to))
                    this.add({ title: 'Carta saiu do campo', player: from.controller, card, detail: to ? label(to) : undefined });
                if (from && field(from))
                    this.known.delete(key(from));
                this.updateGrave(from, -1);
                this.updateGrave(to, 1);
                this.put(to, code);
                if (to?.location === 16 && codeOk(code))
                    this.known.set(key(to), code);
                break;
            }
            case 'swap': {
                const a = e.first.card, b = e.second.card; // invalidate rather than guess positions after a swap
                if (field(a))
                    this.known.delete(key(a));
                if (field(b))
                    this.known.delete(key(b));
                this.clearPile(a);
                this.clearPile(b);
                if (a.controller !== b.controller)
                    this.add({ title: 'Controle de cartas trocado', targets: [{ label: label(a), ...(publicLocation(a) && codeOk(e.first.code) ? { code: e.first.code } : {}) }, { label: label(b), ...(publicLocation(b) && codeOk(e.second.code) ? { code: e.second.code } : {}) }] });
                break;
            }
            case 'attack':
                this.add({ title: e.target ? 'Ataque declarado' : 'Ataque direto', player: e.attacker.controller, card: this.ref(e.attacker), targets: e.target ? [this.ref(e.target)] : [{ label: 'Pontos de Vida do adversário' }] });
                break;
            case 'attackDisabled':
                this.add({ title: 'Ataque negado' });
                break;
            case 'chaining': {
                const r = e.card;
                const visible = !!r && (r.location === 2 || publicLocation(r));
                const code = visible && codeOk(e.code) ? e.code : undefined;
                const card = { label: r && (field(r) || r.location === 16 || code) ? label(r) : 'Efeito de carta', ...(code ? { code } : {}) };
                this.chains.set(e.index, { card, player: e.trigger.controller, negated: false });
                // Description IDs may point to other cards. Only allow system labels or the activated public card itself.
                let description;
                if (code && /^\d{1,20}$/.test(e.description)) {
                    const n = BigInt(e.description);
                    if ((n >> 20n) === BigInt(code) || (n >> 20n) === 0n)
                        description = e.description;
                }
                this.add({ title: 'Efeito ativado', player: e.trigger.controller, card, detail: `Elo ${e.index}`, description });
                break;
            }
            case 'targets': {
                const targets = e.cards.filter(r => field(r) || r.location === 16);
                if (targets.length)
                    this.add({ title: 'Alvo(s) selecionado(s)', targets: targets.slice(0, 40).map(r => this.ref(r)) });
                break;
            }
            case 'relation':
                if (e.action !== 'cancelTarget' && field(e.source) && field(e.target))
                    this.add({ title: e.action === 'equip' ? 'Equipamento vinculado' : 'Vínculo de efeito', player: e.source.controller, card: this.ref(e.source), targets: [this.ref(e.target)] });
                break;
            case 'chainNegation': {
                const c = this.chains.get(e.index);
                if (c)
                    c.negated = true;
                this.add({ title: e.action === 'negated' ? 'Ativação negada' : 'Efeito negado', card: c?.card, player: c?.player, detail: `Elo ${e.index}` });
                break;
            }
            case 'chainProgress':
                if (e.action === 'solved') {
                    const c = this.chains.get(e.index);
                    if (!c?.negated)
                        this.add({ title: 'Efeito resolvido', card: c?.card, player: c?.player, detail: `Elo ${e.index}` });
                }
                break;
            case 'chainEnd':
                this.chains.clear();
                break;
            case 'shuffleDeck':
            case 'shuffleHand':
            case 'shuffleExtra':
            case 'swapGraveDeck':
                if (e.kind === 'swapGraveDeck')
                    this.clearPile({ controller: e.player, location: 16, sequence: 0 });
                this.add({ title: e.kind === 'shuffleDeck' ? 'Deck embaralhado' : e.kind === 'shuffleHand' ? 'Mão embaralhada' : e.kind === 'shuffleExtra' ? 'Extra Deck embaralhado' : 'Deck e Cemitério trocados', player: e.player });
                break;
            case 'shuffleSet':
                for (const r of [...e.before, ...e.after])
                    if (r)
                        this.known.delete(key(r));
                this.add({ title: 'Cartas baixadas embaralhadas' });
                break;
            case 'removeCards':
                for (const r of e.cards) {
                    this.known.delete(key(r));
                    this.clearPile(r);
                }
                break;
            case 'confirmTop':
                if (e.cards.length)
                    this.add({ title: e.pile === 'deck' ? 'Cartas do Deck reveladas' : 'Cartas do Extra Deck reveladas', player: e.player, targets: e.cards.slice(0, 40).map(c => ({ label: 'Carta revelada', ...(codeOk(c.code) ? { code: c.code } : {}) })) });
                break;
            case 'reverseDeck':
                this.add({ title: 'Orientação dos Decks alterada' });
                break;
            case 'fieldDisabled':
                this.add({ title: 'Bloqueio de zonas atualizado' });
                break;
            case 'missedEffect':
                if (e.card)
                    this.add({ title: 'Efeito perdeu o timing', privateSeat: e.card.controller, player: e.card.controller });
                break;
            case 'lp':
                if (e.action !== 'update')
                    this.add({ title: e.action === 'cost' ? 'Pagamento de PV' : e.action === 'recover' ? 'Recuperação de PV' : 'Dano recebido', player: e.player, detail: `${e.amount.toLocaleString('pt-BR')} PV` });
                break;
            case 'random':
                this.add({ title: e.action === 'coin' ? 'Moeda lançada' : 'Dado lançado', player: e.player, detail: e.results.map(n => e.action === 'coin' ? (n === 1 ? 'Cara' : 'Coroa') : String(n)).join(' · ') });
                break;
            case 'win':
                this.clear();
                break;
        }
    }
    page(seat, before) { const filtered = this.rows[seat].filter(r => before === undefined || r.seq < before); const rows = filtered.slice(-40); return { entries: rows.map(({ privateSeat, ...r }) => ({ ...r, card: r.card ? { ...r.card } : undefined, targets: r.targets?.map(t => ({ ...t })) })), hasOlder: filtered.length > rows.length, truncated: this.seq[seat] > MAX_ENTRIES }; }
    clear() { this.rows = [[], []]; this.known.clear(); this.chains.clear(); this.seq = [0, 0]; this.turn = 0; }
}
exports.MatchHistory = MatchHistory;
