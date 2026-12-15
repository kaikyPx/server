/**
 * OCGCore emits a concatenation of length-prefixed binary messages. This
 * module validates outer framing and decodes a limited subset. It does not relay
 * frames to browsers: the per-message parser and private/public visibility
 * router must be completed before multiplayer response events are enabled.
 */
export interface OcgFrame {
  type: number;
  payload: Buffer;
}

export function splitOcgFrames(buffer: Buffer): OcgFrame[] {
  const frames: OcgFrame[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 4 > buffer.length) throw new Error("OCGCORE_FRAME_HEADER_TRUNCATED");
    const length = buffer.readUInt32LE(offset);
    offset += 4;
    if (length < 1 || length > 1024 * 1024 || offset + length > buffer.length) {
      throw new Error("OCGCORE_FRAME_LENGTH_INVALID");
    }
    const payload = buffer.subarray(offset, offset + length);
    frames.push({ type: payload.readUInt8(0), payload });
    offset += length;
  }
  return frames;
}

export const protocolRouter = {
  ready: false,
  explain(): string {
    return "O roteador YGOPro ainda não está habilitado. Não envie buffers binários do motor diretamente aos jogadores: mensagens privadas podem conter cartas e opções ocultas.";
  }
};

// Wire format verified against ygopro-core 46779fbe (OCGCore 11.0).
// Internal server-side events only. Never serialize these directly to clients.
type Player = 0 | 1;
interface CardRef { code: number; controller: Player; location: number; sequence: number }
interface LocationRef { controller: Player; location: number; sequence: number; position: number }
interface ChainTrigger { controller: Player; location: number; sequence: number }
interface ChainOption extends CardRef { position?: number; description: string; mode: number }
interface LocatedOption { code: number; card: LocationRef | null }
interface SumOption extends LocatedOption { parameter: number }
interface ShortRef { controller: Player; location: number; sequence: number }
interface BattleCard { card: LocationRef; attack: number; defense: number; destroyed: boolean }
export type OcgEvent =
  | { kind: 'turn'; player: Player }
  | { kind: 'phase'; phase: number }
  | { kind: 'win'; winner: Player | 2; reason: number }
  | { kind: 'lp'; action: 'damage' | 'recover' | 'update' | 'cost'; player: Player; amount: number }
  | { kind: 'draw'; player: Player; cards: { code: number; position: number }[] }
  | { kind: 'idle'; player: Player; summon: CardRef[]; specialSummon: CardRef[]; reposition: CardRef[]; setMonster: CardRef[]; setSpellTrap: CardRef[]; activate: ChainOption[]; battle: boolean; end: boolean; shuffle: boolean }
  | { kind: 'chainPrompt'; player: Player; specialCount: number; forced: boolean; timing: number; opponentTiming: number; options: ChainOption[] }
  | { kind: 'place'; player: Player; count: number; mask: number }
  | { kind: 'chainProgress'; action: 'chained' | 'solving' | 'solved'; index: number }
  | { kind: 'chainEnd' }
  | { kind: 'hint'; hintType: number; player: Player; value: string }
  | { kind: 'move'; code: number; from: LocationRef | null; to: LocationRef | null; reason: number }
  | { kind: 'position'; code: number; card: LocationRef; previousPosition: number }
  | { kind: 'set'; code: number; card: LocationRef }
  | { kind: 'chaining'; code: number; card: LocationRef | null; trigger: ChainTrigger; description: string; index: number }
  | { kind: 'battlePrompt'; player: Player; activate: ChainOption[]; attack: (CardRef & { direct: boolean })[]; main2: boolean; end: boolean }
  | { kind: 'effectYesNo'; player: Player; code: number; card: LocationRef | null; description: string }
  | { kind: 'yesNo'; player: Player; description: string }
  | { kind: 'option'; player: Player; options: string[] }
  | { kind: 'sortCards'; player: Player; chain: boolean; cards: CardRef[] }
  | { kind: 'selectCard'; player: Player; cancelable: boolean; min: number; max: number; cards: { code: number; card: LocationRef | null }[] }
  | { kind: 'selectPosition'; player: Player; code: number; positions: number }
  | { kind: 'confirmCards'; player: Player; cards: CardRef[] }
  | { kind: 'shuffleDeck'; player: Player }
  | { kind: 'shuffleHand' | 'shuffleExtra'; player: Player; codes: number[] }
  | { kind: 'summoning'; method: 'normal' | 'special' | 'flip'; code: number; card: LocationRef }
  | { kind: 'summoned'; method: 'normal' | 'special' | 'flip' }
  | { kind: 'chainNegation'; action: 'negated' | 'disabled'; index: number }
  | { kind: 'targets'; cards: LocationRef[] }
  | { kind: 'attack'; attacker: LocationRef; target: LocationRef | null }
  | { kind: 'battle'; attacker: BattleCard; target: BattleCard | null }
  | { kind: 'attackDisabled' }
  | { kind: 'damageStep'; action: 'start' | 'end' }
  | { kind: 'selectTribute'; player: Player; cancelable: boolean; min: number; max: number; cards: (CardRef & { release: number })[] }
  | { kind: 'selectCounter'; player: Player; counterType: number; count: number; cards: (CardRef & { available: number })[] }
  | { kind: 'selectSum'; player: Player; mode: 'exact' | 'atLeast'; target: number; min: number; max: number; mandatory: SumOption[]; cards: SumOption[] }
  | { kind: 'selectUnselect'; player: Player; finishable: boolean; cancelable: boolean; min: number; max: number; selectable: LocatedOption[]; selected: LocatedOption[] }
  | { kind: 'selectDisabledField'; player: Player; count: number; mask: number }
  | { kind: 'swap'; first: {code: number; card: LocationRef}; second: {code: number; card: LocationRef} }
  | { kind: 'fieldDisabled'; mask: number }
  | { kind: 'relation'; action: 'equip' | 'target' | 'cancelTarget'; source: LocationRef; target: LocationRef }
  | { kind: 'counter'; action: 'add' | 'remove'; counterType: number; card: ShortRef; count: number }
  | { kind: 'missedEffect'; card: LocationRef | null; code: number }
  | { kind: 'random'; action: 'coin' | 'dice'; player: Player; results: number[] }
  | { kind: 'announceMask'; action: 'race' | 'attribute'; player: Player; count: number; mask: string }
  | { kind: 'announceCard'; player: Player; opcodes: string[] }
  | { kind: 'announceNumber'; player: Player; options: string[] }
  | { kind: 'confirmTop'; pile: 'deck' | 'extra'; player: Player; cards: CardRef[] }
  | { kind: 'swapGraveDeck'; player: Player }
  | { kind: 'shuffleSet'; location: number; before: LocationRef[]; after: (LocationRef | null)[] }
  | { kind: 'reverseDeck' }
  | { kind: 'deckTop'; player: Player; offset:number; code:number; position:number }
  | { kind: 'removeCards'; cards: LocationRef[] }
  | { kind: 'turnCounter'; card: LocationRef; count: number }
  | { kind: 'presentationHint' }
  | { kind: 'retry' }
  | { kind: 'unsupported'; type: number };

class Reader {
  private offset = 1;
  private readonly data: Buffer;
  constructor(data: Buffer) { this.data = data; }
  private take(size: number): number {
    const start = this.offset;
    if (start + size > this.data.length) throw new Error('OCGCORE_MESSAGE_TRUNCATED');
    this.offset += size;
    return start;
  }
  skip(size: number): void { this.take(size); }
  u8(): number { return this.data.readUInt8(this.take(1)); }
  u16(): number { return this.data.readUInt16LE(this.take(2)); }
  u32(): number { return this.data.readUInt32LE(this.take(4)); }
  u64(): string { return this.data.readBigUInt64LE(this.take(8)).toString(); }
  player(): Player {
    const n = this.u8();
    if (n !== 0 && n !== 1) throw new Error('OCGCORE_PLAYER_INVALID');
    return n;
  }
  bool(): boolean {
    const n = this.u8();
    if (n > 1) throw new Error('OCGCORE_BOOLEAN_INVALID');
    return n === 1;
  }
  list<T>(width: number, parse: () => T): T[] {
    const count = this.u32();
    if (count > Math.floor((this.data.length - this.offset) / width)) throw new Error('OCGCORE_LIST_LENGTH_INVALID');
    return Array.from({ length: count }, parse);
  }
  shortLocation(): ShortRef {
    const controller = this.player(); const location = this.u8(); const sequence = this.u8();
    if (!onField(location)) throw new Error('OCGCORE_LOCATION_INVALID');
    return {controller, location, sequence};
  }
  fieldLocation(): LocationRef {
    const card = this.requiredLocation();
    if (!onField(card.location)) throw new Error('OCGCORE_LOCATION_INVALID');
    return card;
  }
  locatedOption(): LocatedOption { return {code: this.u32(), card: this.location()}; }
  card(shortSequence = false): CardRef {
    return { code: this.u32(), controller: this.player(), location: this.u8(), sequence: shortSequence ? this.u8() : this.u32() };
  }
  // loc_info is serialized field by field, not as a padded C++ struct.
  location(): LocationRef | null {
    const controller = this.u8(); const location = this.u8();
    const sequence = this.u32(); const position = this.u32();
    if (location === 0) {
      // A removed card can have PLAYER_NONE (2); its old position may remain.
      if (controller > 2 || sequence !== 0) throw new Error('OCGCORE_LOCATION_INVALID');
      return null;
    }
    if (controller > 1) throw new Error('OCGCORE_PLAYER_INVALID');
    if (!validLocation(location)) throw new Error('OCGCORE_LOCATION_INVALID');
    return { controller: controller as Player, location, sequence, position };
  }
  requiredLocation(): LocationRef {
    const card = this.location();
    if (!card) throw new Error('OCGCORE_LOCATION_INVALID');
    return card;
  }
  monsterLocation(): LocationRef {
    const card = this.requiredLocation();
    if (card.location !== 4 || ![1,2,4,8].includes(card.position)) throw new Error('OCGCORE_LOCATION_INVALID');
    return card;
  }
  battleCard(): BattleCard | null {
    const card = this.location();
    const attack = this.u32(); const defense = this.u32(); const destroyed = this.bool();
    if (!card) {
      if (attack !== 0 || defense !== 0 || destroyed) throw new Error('OCGCORE_BATTLE_INVALID');
      return null;
    }
    if (card.location !== 4 || ![1,2,4,8].includes(card.position)) throw new Error('OCGCORE_LOCATION_INVALID');
    return { card, attack, defense, destroyed };
  }
  finish(): void {
    if (this.offset !== this.data.length) throw new Error('OCGCORE_MESSAGE_TRAILING_BYTES');
  }
}

function validLocation(location: number): boolean {
  return [1, 2, 4, 8, 16, 32, 64, 128, 129, 130, 132, 136, 144, 160, 192].includes(location);
}
function onField(location: number): boolean { return location === 4 || location === 8; }
function faceUp(position: number): boolean { return (position & 5) !== 0 && (position & 10) === 0; }
function identityVisible(ref: LocationRef | null, viewer: Player): boolean {
  if (!ref) return false;
  if (ref.location === 16) return true;
  if (ref.location === 1 || (ref.location & 128)) return false;
  if (ref.location === 2) return ref.controller === viewer;
  if (onField(ref.location) || ref.location === 32 || ref.location === 64) {
    return ref.controller === viewer || faceUp(ref.position);
  }
  return false;
}
function projectLocation(ref: LocationRef | null, viewer: Player) {
  if (!ref) return null;
  // Do not expose deck order or allow tracking a particular hidden hand card.
  // Overlay position is a material index, not a face-up/down flag.
  if (ref.location === 1 || (ref.location === 2 && ref.controller !== viewer) ||
      (ref.location === 64 && !faceUp(ref.position)) ||
      (ref.location === 32 && !identityVisible(ref, viewer)) || (ref.location & 128)) {
    return { controller: ref.controller, location: ref.location };
  }
  return { ...ref };
}

export function decodeOcgFrame(frame: OcgFrame): OcgEvent {
  if (!frame.payload.length || frame.payload[0] !== frame.type) throw new Error('OCGCORE_MESSAGE_TYPE_INVALID');
  const r = new Reader(frame.payload);
  let event: OcgEvent;
  switch (frame.type) {
    case 1: event = { kind: 'retry' }; break;
    case 2: event = { kind: 'hint', hintType: r.u8(), player: r.player(), value: r.u64() }; break;
    case 5: {
      const winner = r.u8();
      if (winner !== 0 && winner !== 1 && winner !== 2) throw new Error('OCGCORE_WINNER_INVALID');
      event = { kind: 'win', winner, reason: r.u8() }; break;
    }
    case 10: {
      const player = r.player();
      const activate = r.list(19, () => ({ ...r.card(), description: r.u64(), mode: r.u8() }));
      const attack = r.list(8, () => ({ ...r.card(true), direct: r.bool() }));
      event = { kind: 'battlePrompt', player, activate, attack, main2: r.bool(), end: r.bool() }; break;
    }
    case 11: {
      const player = r.player();
      const summon = r.list(10, () => r.card());
      const specialSummon = r.list(10, () => r.card());
      // Unlike the other lists, reposition uses a one-byte sequence.
      const reposition = r.list(7, () => r.card(true));
      const setMonster = r.list(10, () => r.card());
      const setSpellTrap = r.list(10, () => r.card());
      const activate = r.list(19, () => ({ ...r.card(), description: r.u64(), mode: r.u8() }));
      event = { kind: 'idle', player, summon, specialSummon, reposition, setMonster, setSpellTrap, activate, battle: r.bool(), end: r.bool(), shuffle: r.bool() }; break;
    }
    case 12: event = { kind: 'effectYesNo', player: r.player(), code: r.u32(), card: r.location(), description: r.u64() }; break;
    case 13: event = { kind: 'yesNo', player: r.player(), description: r.u64() }; break;
    case 14: {
      const player = r.player(); const count = r.u8();
      event = { kind: 'option', player, options: Array.from({ length: count }, () => r.u64()) }; break;
    }
    case 15: {
      const player = r.player(); const cancelable = r.bool(); const min = r.u32(); const max = r.u32();
      const cards = r.list(14, () => ({ code: r.u32(), card: r.location() }));
      if (min > max || max > cards.length) throw new Error('OCGCORE_SELECTION_RANGE_INVALID');
      event = { kind: 'selectCard', player, cancelable, min, max, cards }; break;
    }
    case 16: event = { kind: 'chainPrompt', player: r.player(), specialCount: r.u8(), forced: r.bool(), timing: r.u32(), opponentTiming: r.u32(), options: r.list(23, () => ({ ...r.card(), position: r.u32(), description: r.u64(), mode: r.u8() })) }; break;
    case 18: event = { kind: 'place', player: r.player(), count: r.u8(), mask: r.u32() }; break;
    case 19: {
      const player = r.player(); const code = r.u32(); const positions = r.u8();
      if (!positions || (positions & ~15)) throw new Error('OCGCORE_POSITION_INVALID');
      event = { kind: 'selectPosition', player, code, positions }; break;
    }
    case 20: {
      const player = r.player(); const cancelable = r.bool(); const min = r.u32(); const max = r.u32();
      const cards = r.list(11, () => ({ ...r.card(), release: r.u8() }));
      // min is tribute value, not number of cards (double tributes exist).
      if (min > max || cards.some(c => !validLocation(c.location))) throw new Error('OCGCORE_SELECTION_RANGE_INVALID');
      event = {kind:'selectTribute', player, cancelable, min, max, cards}; break;
    }
    case 21: case 25: {
      const player=r.player();
      const cards=r.list(13,()=>({code:r.u32(),controller:r.player(),location:r.u32(),sequence:r.u32()}));
      if(!cards.length||cards.length>128||cards.some(c=>!validLocation(c.location)))throw Error('OCGCORE_SORT_INVALID');
      event={kind:'sortCards',player,chain:frame.type===21,cards};break;
    }
    case 22: {
      const player = r.player(); const counterType = r.u16(); const count = r.u16();
      const cards = r.list(9, () => ({ ...r.card(true), available: r.u16() }));
      if (cards.some(c => !onField(c.location)) || cards.reduce((n,c) => n+c.available,0) < count) throw new Error('OCGCORE_COUNTER_INVALID');
      event = {kind:'selectCounter', player, counterType, count, cards}; break;
    }
    case 23: {
      const player = r.player(); const mode = r.bool() ? 'atLeast' : 'exact';
      const target = r.u32(); const min = r.u32(); const max = r.u32();
      const read = () => ({...r.locatedOption(), parameter:r.u32()});
      const mandatory = r.list(18,read); const cards = r.list(18,read);
      if (min > max) throw new Error('OCGCORE_SELECTION_RANGE_INVALID');
      event = {kind:'selectSum', player, mode, target, min, max, mandatory, cards}; break;
    }
    case 24: event = {kind:'selectDisabledField', player:r.player(), count:r.u8(), mask:r.u32()}; break;
    case 26: {
      const player = r.player(); const finishable = r.bool(); const cancelable = r.bool(); const min = r.u32(); const max = r.u32();
      const selectable = r.list(14, () => r.locatedOption()); const selected = r.list(14, () => r.locatedOption());
      if (min > max) throw new Error('OCGCORE_SELECTION_RANGE_INVALID');
      event = {kind:'selectUnselect', player, finishable, cancelable, min, max, selectable, selected}; break;
    }
    case 30: case 42: {
      const player=r.player(), pile=frame.type===30?'deck':'extra';
      const cards=r.list(10,()=>r.card());
      if(cards.some(c=>c.controller!==player||c.location!==(pile==='deck'?1:64)))throw Error('OCGCORE_LOCATION_INVALID');
      event={kind:'confirmTop',pile,player,cards};break;
    }
    case 35: {
      const player=r.player();r.u32(); // old extra count
      const size=r.u32();r.skip(size); // bitmap mapping old grave to extra; never publish mapping
      event={kind:'swapGraveDeck',player};break;
    }
    case 36: {
      const location=r.u8(), count=r.u8();
      // Lua Duel.ShuffleSetCard allows a group of one (e.g. Wandering Mummy).
      if(!onField(location)||count<1||count>7)throw Error('OCGCORE_LOCATION_INVALID');
      const before=Array.from({length:count},()=>r.fieldLocation());
      const after=Array.from({length:count},()=>r.location());
      if(before.some(c=>c.location!==location)||after.some(c=>c&&c.location!==location))throw Error('OCGCORE_LOCATION_INVALID');
      if(new Set(before.map(c=>`${c.controller}:${c.sequence}`)).size!==count)throw Error('OCGCORE_LOCATION_INVALID');
      event={kind:'shuffleSet',location,before,after};break;
    }
    case 37: event={kind:'reverseDeck'};break;
    case 38: {
      const player=r.player(),offset=r.u32(),code=r.u32(),position=r.u32(); // internal only; projected conservatively in visual-events
      event={kind:'deckTop',player,offset,code,position};break;
    }
    case 190: event={kind:'removeCards',cards:r.list(10,()=>r.requiredLocation())};break;
    case 31: event = { kind: 'confirmCards', player: r.player(), cards: r.list(10, () => r.card()) }; break;
    case 32: event = { kind: 'shuffleDeck', player: r.player() }; break;
    case 33: case 39: event = { kind: frame.type === 33 ? 'shuffleHand' : 'shuffleExtra', player: r.player(), codes: r.list(4, () => r.u32()) }; break;
    case 40: event = { kind: 'turn', player: r.player() }; break;
    case 41: event = { kind: 'phase', phase: r.u16() }; break;
    case 50: event = { kind: 'move', code: r.u32(), from: r.location(), to: r.location(), reason: r.u32() }; break;
    case 53: {
      const code = r.u32(); const controller = r.player(); const location = r.u8();
      const sequence = r.u8(); const previousPosition = r.u8(); const position = r.u8();
      if (!onField(location) || ![1,2,4,8,5,10].includes(previousPosition) || ![1,2,4,8,5,10].includes(position)) throw new Error('OCGCORE_POSITION_INVALID');
      event = { kind: 'position', code, card: { controller, location, sequence, position }, previousPosition }; break;
    }
    case 54: {
      const code = r.u32(); const card = r.location();
      if (!card || !onField(card.location)) throw new Error('OCGCORE_LOCATION_INVALID');
      event = { kind: 'set', code, card }; break;
    }
    case 55: {
      const first = {code:r.u32(),card:r.fieldLocation()}; const second = {code:r.u32(),card:r.fieldLocation()};
      event = {kind:'swap', first, second}; break;
    }
    case 56: event = {kind:'fieldDisabled', mask:r.u32()}; break;
    case 60: case 62: case 64:
      event = { kind: 'summoning', method: frame.type === 60 ? 'normal' : frame.type === 62 ? 'special' : 'flip', code: r.u32(), card: r.monsterLocation() }; break;
    case 61: case 63: case 65:
      event = { kind: 'summoned', method: frame.type === 61 ? 'normal' : frame.type === 63 ? 'special' : 'flip' }; break;
    case 70: {
      const code = r.u32(); const card = r.location();
      const controller = r.player(); const location = r.u8(); const sequence = r.u32();
      if (location !== 0 && !validLocation(location)) throw new Error('OCGCORE_LOCATION_INVALID');
      const description = r.u64(); const index = r.u32();
      if (index === 0) throw new Error('OCGCORE_CHAIN_INDEX_INVALID');
      event = { kind: 'chaining', code, card, trigger: { controller, location, sequence }, description, index }; break;
    }
    case 71: case 72: case 73:
      event = { kind: 'chainProgress', action: frame.type === 71 ? 'chained' : frame.type === 72 ? 'solving' : 'solved', index: r.u8() }; break;
    case 74: event = { kind: 'chainEnd' }; break;
    case 75: case 76: {
      const index = r.u8();
      if (!index) throw new Error('OCGCORE_CHAIN_INDEX_INVALID');
      event = { kind: 'chainNegation', action: frame.type === 75 ? 'negated' : 'disabled', index }; break;
    }
    case 83: event = { kind: 'targets', cards: r.list(10, () => r.requiredLocation()) }; break;
    case 110: {
      const attacker = r.monsterLocation(); const target = r.location();
      if (target && (target.location !== 4 || ![1,2,4,8].includes(target.position))) throw new Error('OCGCORE_LOCATION_INVALID');
      event = { kind: 'attack', attacker, target }; break;
    }
    case 111: {
      const attacker = r.battleCard(); const target = r.battleCard();
      if (!attacker) throw new Error('OCGCORE_BATTLE_INVALID');
      event = { kind: 'battle', attacker, target }; break;
    }
    case 112: event = { kind: 'attackDisabled' }; break;
    case 113: case 114: event = { kind: 'damageStep', action: frame.type === 113 ? 'start' : 'end' }; break;
    case 93: case 96: case 97:
      event = {kind:'relation', action:frame.type === 93 ? 'equip' : frame.type === 96 ? 'target' : 'cancelTarget', source:r.requiredLocation(), target:r.requiredLocation()}; break;
    // MSG_UNEQUIP (95) has no producer in this pinned core. Leave unsupported.
    case 101: case 102:
      event = {kind:'counter', action:frame.type === 101 ? 'add' : 'remove', counterType:r.u16(), card:r.shortLocation(), count:r.u16()}; break;
    // Hints are cosmetic. Validate their complete format but never route descriptions
    // from private cards. The authoritative snapshot still carries current stats.
    // Selection notifications are presentation-only. Validate and discard all
    // references (including private hand locations) rather than routing them.
    case 80: case 81:
      if(frame.type===81)r.player();
      r.list(10,()=>r.requiredLocation());event={kind:'presentationHint'};break;
    case 160: { const card=r.location(), hint=r.u8(), value=r.u64();
      const count=Number(value);
      event=hint===1&&card&&onField(card.location)&&faceUp(card.position)&&Number.isInteger(count)&&count>=0&&count<=65535
        ? {kind:'turnCounter',card,count} : {kind:'presentationHint'}; break; }
    case 165: r.player(); r.u8(); r.u64(); event={kind:'presentationHint'}; break;
    case 120: event = {kind:'missedEffect', card:r.location(), code:r.u32()}; break;
    case 130: case 131: {
      const player = r.player(); const count = r.u8(); const action = frame.type === 130 ? 'coin' : 'dice';
      const results = Array.from({length:count}, () => r.u8());
      if (results.some(n => action === 'coin' ? n > 1 : n < 1 || n > 6)) throw new Error('OCGCORE_RANDOM_RESULT_INVALID');
      event = {kind:'random', action, player, results}; break;
    }
    case 140: case 141: {
      const player = r.player(); const count = r.u8(); const action = frame.type === 140 ? 'race' : 'attribute';
      const mask = frame.type === 140 ? r.u64() : r.u32().toString();
      if (count > BigInt(mask).toString(2).replace(/0/g,'').length) throw new Error('OCGCORE_SELECTION_RANGE_INVALID');
      event = {kind:'announceMask', action, player, count, mask}; break;
    }
    case 142: case 143: {
      const player = r.player(); const count = r.u8(); const options = Array.from({length:count}, () => r.u64());
      event = frame.type === 142 ? {kind:'announceCard',player,opcodes:options} : {kind:'announceNumber',player,options}; break;
    }
    case 90: event = { kind: 'draw', player: r.player(), cards: r.list(8, () => ({ code: r.u32(), position: r.u32() })) }; break;
    case 91: case 92: case 94: case 100:
      event = { kind: 'lp', action: frame.type === 91 ? 'damage' : frame.type === 92 ? 'recover' : frame.type === 94 ? 'update' : 'cost', player: r.player(), amount: r.u32() }; break;
    default: return { kind: 'unsupported', type: frame.type };
  }
  r.finish();
  return event;
}

export function decodeOcgMessages(buffer: Buffer): OcgEvent[] {
  return splitOcgFrames(buffer).map(decodeOcgFrame);
}

// Conservative projection for an authenticated seat. This is NOT a complete
// visibility router: unsupported events and retries are withheld, and public
// reveals of drawn cards must be handled separately in a later stage.
// Short references carry no position; never infer that an opponent card is public.
function projectShortOption<T extends CardRef>(option: T, viewer: Player) {
  const {code, controller, location, sequence, ...rest} = option;
  const visible = controller === viewer || location === 16;
  const showSequence = onField(location) || location === 16 || (controller === viewer && location === 2);
  return { ...rest, code: visible ? code : 0, controller, location, ...(showSequence ? {sequence} : {}) };
}
function projectLocatedOption(option: LocatedOption, viewer: Player) {
  const {code,card} = option;
  return {code: card === null || card.controller === viewer || identityVisible(card,viewer) ? code : 0, card:projectLocation(card,viewer)};
}
export function projectOcgEvent(event: OcgEvent, viewer: Player) {
  if (viewer !== 0 && viewer !== 1) throw new Error('OCGCORE_PLAYER_INVALID');
  switch (event.kind) {
    case 'unsupported': case 'retry': case 'presentationHint': return null;
    case 'turnCounter': return onField(event.card.location)&&faceUp(event.card.position)?event:null;
    case 'confirmTop':
      // Both seats receive this explicit reveal (not a general query of a pile).
      return {kind:'confirmTop' as const,pile:event.pile,player:event.player,codes:event.cards.map(c=>c.code)};
    case 'deckTop': return {kind:'deckTop' as const,player:event.player};
    case 'shuffleSet':
      // Notify affected slots, never link prior identity to its shuffled destination.
      return {kind:'shuffleSet' as const,location:event.location,slots:event.before.map(c=>({controller:c.controller,sequence:c.sequence}))};
    case 'removeCards':
      // The next snapshot supplies counts. No private removal indexes or overlay mapping.
      return {kind:'removeCards' as const,count:event.cards.length,field:event.cards.filter(c=>onField(c.location)).map(c=>({controller:c.controller,location:c.location,sequence:c.sequence}))};
    case 'missedEffect': return event.card?.controller === viewer ? {kind:'missedEffect' as const, card:projectLocation(event.card,viewer), code:identityVisible(event.card,viewer) ? event.code : 0} : null;
    case 'selectTribute': case 'selectCounter':
      return event.player === viewer ? {...event, cards:event.cards.map(c => projectShortOption(c,viewer))} : null;
    case 'selectSum': {
      if (event.player !== viewer) return null;
      const project = (c: SumOption) => ({...projectLocatedOption(c,viewer), parameter:c.parameter});
      // The parameter is an explicit selection constraint supplied to this seat.
      return {...event, mandatory:event.mandatory.map(project), cards:event.cards.map(project)};
    }
    case 'selectUnselect':
      return event.player === viewer ? {...event, selectable:event.selectable.map(c => projectLocatedOption(c,viewer)), selected:event.selected.map(c => projectLocatedOption(c,viewer))} : null;
    // The sort prompt explicitly discloses the cards to the selecting seat.
    // The other seat receives no identities or deck order.
    case 'sortCards': return event.player===viewer?event:null;
    case 'selectDisabledField': case 'announceMask': case 'announceCard': case 'announceNumber':
      return event.player === viewer ? event : null;
    case 'swap': {
      const project = (entry: {code:number;card:LocationRef}) => ({card:{...entry.card}, code:identityVisible(entry.card,viewer) ? entry.code : 0});
      // The references describe the two original slots, not the final slots.
      return {kind:'swap' as const, first:project(event.first), second:project(event.second)};
    }
    case 'relation':
      // Do not publish relationships involving private deck/hand/overlay locations.
      return onField(event.source.location) && onField(event.target.location) ? event : null;
    case 'hint': {
      // EDOPro generic_duel.cpp: types 1/2/3/5 to the named seat;
      // 4/6/7/8/9/11 to its opponent; 10 to both. Other types withheld.
      const allowed = [1,2,3,5].includes(event.hintType) ? viewer === event.player
        : [4,6,7,8,9,11].includes(event.hintType) ? viewer !== event.player
        : event.hintType === 10;
      return allowed ? { ...event } : null;
    }
    case 'move': {
      const destination = event.to ?? event.from;
      // An absent destination must not accidentally grant access to player 0.
      // Prefer destination visibility; don't expose known identities in a hidden destination.
      return { kind: 'move' as const, code: identityVisible(destination, viewer) ? event.code : 0,
        from: projectLocation(event.from, viewer), to: projectLocation(event.to, viewer), reason: event.reason };
    }
    case 'position': return { ...event, code: identityVisible(event.card, viewer) ? event.code : 0, card: { ...event.card } };
    case 'set': return { kind: 'set' as const, code: event.card.controller === viewer ? event.code : 0, card: { ...event.card } };
    case 'chaining': {
      const visible = identityVisible(event.card, viewer);
      const publicTrigger = event.trigger.location === 16 ||
        (onField(event.trigger.location) && event.card !== null && faceUp(event.card.position));
      const showSequence = publicTrigger || (event.trigger.controller === viewer && event.trigger.location === 2);
      return { kind: 'chaining' as const, index: event.index, code: visible ? event.code : 0,
        card: projectLocation(event.card, viewer), trigger: { controller: event.trigger.controller, location: event.trigger.location,
          ...(showSequence ? { sequence: event.trigger.sequence } : {}) }, description: visible ? event.description : null };
    }
    case 'selectCard': {
      if (event.player !== viewer) return null;
      // Preserve option indexes, not private card identities or deck order.
      return { ...event, cards: event.cards.map(({code, card}) => ({
        code: card === null || card.controller === viewer || identityVisible(card, viewer) ? code : 0,
        card: projectLocation(card, viewer)
      })) };
    }
    case 'confirmCards': {
      // Explicit reveal is scoped to the named recipient, even for mixed zones.
      // No implicit public reveal or persistent tracking of deck order.
      if (event.player !== viewer) return null;
      return { ...event, cards: event.cards.map(({code, controller, location, sequence}) => ({code, controller, location,
        ...(onField(location) || location === 16 ? {sequence} : {})})) };
    }
    case 'shuffleHand': return event.player === viewer ? { ...event, count: event.codes.length } : { kind: event.kind, player: event.player, count: event.codes.length };
    case 'shuffleExtra': return { kind: event.kind, player: event.player, count: event.codes.length };
    case 'summoning': return { ...event, code: identityVisible(event.card, viewer) ? event.code : 0, card: { ...event.card } };
    case 'targets': return { kind: 'targets' as const, cards: event.cards.filter(card => onField(card.location)).map(card => projectLocation(card,viewer)) };
    case 'battle': {
      const redact = (entry: BattleCard | null) => entry && ({ card: { ...entry.card }, destroyed: entry.destroyed,
        attack: identityVisible(entry.card, viewer) ? entry.attack : null, defense: identityVisible(entry.card, viewer) ? entry.defense : null });
      return { kind: 'battle' as const, attacker: redact(event.attacker), target: redact(event.target) };
    }
    case 'battlePrompt': case 'effectYesNo': case 'yesNo': case 'option': case 'selectPosition':
    case 'idle': case 'chainPrompt': case 'place': return event.player === viewer ? event : null;
    case 'draw': return event.player === viewer
      ? { kind: 'draw' as const, player: event.player, count: event.cards.length, cards: event.cards }
      : { kind: 'draw' as const, player: event.player, count: event.cards.length };
    default: return event;
  }
}
