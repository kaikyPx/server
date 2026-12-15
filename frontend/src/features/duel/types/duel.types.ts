// Contratos espelham viewFor() em src/game/duel.engine.js e os eventos de src/sockets/duel.socket.js.

export type CardPosition = 'attack' | 'defense';

export interface DuelCard {
  id: number;
  cardId?: number;
  card_id?: number;
  instanceId?: string;
  index?: number;
  ownerId?: number;
  name?: string;
  namePtBr?: string;
  namePTBR?: string;
  localizedName?: string;
  name_pt_br?: string;
  type?: string;
  frameType?: string;
  description?: string;
  imageUrl?: string | null;
  fallbackImageUrl?: string;
  isToken?: boolean;
  counters?: {type:number;count:number}[];
  /** Contador real de turnos informado pelo OCGCore (não é contador de magia). */
  turnCounter?: number;
  turnCounterLimit?: number;
  atk?: number | null;
  /** ATK impresso conhecido, apenas para monstros públicos no campo. */
  originalAtk?: number;
  def?: number | null;
  level?: number | null;
  race?: string | null;
  attribute?: string | null;
  position?: CardPosition;
  faceDown?: boolean;
  hidden?: boolean;
  activated?: boolean;
  setTurn?: number | null;
  effectUsedTurn?: number | null;
  summonedThisTurn?: boolean;
  hasAttacked?: boolean;
  positionChangedThisTurn?: boolean;
  summonMethod?: string | null;
  equippedToInstanceId?: string | null;
}

export interface DuelPlayerField {
  monsters: Array<DuelCard | null>;
  spells: Array<DuelCard | null>;
  fieldSpell?: DuelCard | null;
}

export interface DuelPlayerState {
  id: number;
  username: string;
  avatarUrl?: string | null;
  cosmetics?: Record<string, string | null>;
  lifePoints: number;
  isMe: boolean;
  hand: DuelCard[];
  handRevealed?: boolean;
  revealedHand?: DuelCard[];
  handCount: number;
  deckCount: number;
  publicDeckTop?: DuelCard | null;
  extraDeckCount: number;
  extraDeck?: DuelCard[];
  graveyard: DuelCard[];
  banished: DuelCard[];
  banishedCount: number;
  field: DuelPlayerField;
  normalSummoned?: boolean;
  soulExchangeActive?: boolean;
}

export interface DuelClockState {
  mode: 'turn' | 'response';
  playerId?: number;
  turnPlayerId?: number;
  turn?: number;
  deadlineAt: number;
  turnRemainingMs?: number;
  serverNow?: number;
  turnDurationMs?: number;
  responseDurationMs?: number;
}

export interface DuelChoiceCandidate {
  choiceId: string;
  ref?: { ownerId?: number; zone?: string; slot?: number; index?: number; instanceId?: string } | null;
  ownerId: number;
  ownerLabel?: string;
  zone?: string | null;
  hidden?: boolean;
  label?: string;
  option?: string;
  card?: Partial<DuelCard>;
}

/** Escolha pendente: completa para quem decide, apenas marcador `waiting` para o outro duelista. */
export interface DuelPendingChoice {
  id: string;
  type: string;
  waiting: boolean;
  playerId: number;
  playerName?: string;
  prompt?: string;
  effectKey?: string | null;
  filterKey?: string | null;
  minSelect?: number;
  maxSelect?: number;
  canDecline?: boolean;
  declineLabel?: string;
  sourceCard?: Partial<DuelCard>;
  candidates?: DuelChoiceCandidate[];
}

export interface DuelChainLink {
  index: number;
  playerId: number;
  card: Partial<DuelCard>;
  effectKey?: string | null;
  speed?: number;
  /** Alvo público do elo (o servidor só envia para magias que miram um monstro no campo). */
  target?: DuelTargetRef | null;
}

/** Referência pública a uma zona do campo usada como alvo. */
export interface DuelTargetRef {
  ownerId?: number;
  zone?: string;
  slot?: number | null;
}

export interface DuelChain {
  id?: string;
  priorityPlayerId: number;
  consecutivePasses?: number;
  topSpeed: number;
  context?: {
    kind?: string;
    playerId?: number | null;
    attackerSlot?: number | null;
    targetSlot?: number | null;
    summonMethod?: string | null;
    destroyedKind?: string | null;
  };
  links: DuelChainLink[];
}

export interface DuelChanceRoll {
  id: string;
  kind: 'coin' | 'dice';
  outcomes: Array<'heads' | 'tails' | number>;
  cardId?: number | null;
  cardName?: string;
  playerId?: number | null;
  at?: number;
}

export interface DuelDeclaration {
  id:string; playerId:number; title:string; labels:string[]; imageUrl?:string|null;
}

export interface DuelLogEntry {
  message: string;
  eventType?: string;
  playerId?: number;
  chanceRoll?: DuelChanceRoll | null;
  declaration?: DuelDeclaration;
}

export interface DuelLonSpiritHint {
  count: number;
  fromField: boolean;
  attribute?: string | null;
  race?: string | null;
  candidates: Array<{ index: number; name: string }>;
}

/** Dicas privadas do servidor (viewFor().summonHints) para os assistentes de Fusão/Ritual e procedimentos especiais. */
export interface DuelSummonHints {
  fusionSpellHand: number[];
  fusionSpellSlots: number[];
  /** índice da Magia de Ritual na mão → índices dos Monstros de Ritual compatíveis na mão */
  ritualSpellHand: Record<string, number[]>;
  /** zona da Magia de Ritual baixada → índices dos Monstros de Ritual compatíveis na mão */
  ritualSpellSlots: Record<string, number[]>;
  /** índice no Extra Deck → quantidade de materiais da receita */
  fusionMaterials: Record<string, { count: number; minimum: boolean }>;
  /** índices de Gate Guardian na mão prontos para invocar */
  gateGuardianHand?: number[];
  /** índices de Larvae Moth / Great Moth na mão prontos para evoluir no turno atual */
  mothEvolutionHand?: number[];
  /** índice do Espírito LON / Dark Necrofear na mão → regra de banimento e candidatos */
  lonSpiritHand?: Record<string, DuelLonSpiritHint>;
  /** índices de monstros na mão que podem realizar SPECIAL_SUMMON por condição própria */
  selfSpecialSummonHand?: number[];
  /** índice de monstro Toon na mão que pode usar TOON_SUMMON agora → tributos exigidos */
  toonSummonHand?: Record<string, number>;
  /** índice de monstro na mão com efeito ativável na Fase Principal → key do efeito */
  handEffectMonsters?: Record<string, 'cocoon_of_evolution' | 'thunder_dragon'>;
}

export interface DuelPrivateRevealCard {
  id: number | null;
  name?: string;
  type?: string;
  imageUrl?: string | null;
  ownerId?: number | null;
  ownerName?: string;
  zone?: string;
  slot?: number | null;
  zoneLabel?: string;
}

export interface DuelPrivateReveal {
  id: string;
  kind: 'stern_mystic' | 'private_card_reveal' | 'private' | 'public_top';
  kicker?: string;
  cardName?: string;
  subtitle?: string;
  durationMs: number;
  cards: DuelPrivateRevealCard[];
}

export interface DuelState {
  engine?: 'server';
  ocgPrompt?: import('../ocgcore/model').Prompt | null;
  ocgPromptNames?: import('../ocgcore/PromptPanel').Names;
  ocgRevision?: number;
  ocgWaitingPlayerId?: number | null;
  ocgVisual?: import('../ocgcore/visual').VisualState;

  duelId: number;
  revision?: number;
  status: 'active' | 'finished';
  ranked?: boolean;
  aiPractice?: boolean;
  aiRanked?: boolean;
  resultPersistenceError?: boolean;
  turn: number;
  phase: string;
  phaseLabel?: string;
  firstPlayerId?: number;
  activePlayerId: number;
  viewerId: number;
  winnerId?: number | null;
  finishReason?: string | null;
  winCondition?: string | null;
  duelClock?: DuelClockState | null;
  pendingChoice?: DuelPendingChoice | null;
  pendingSternMysticReveal?: DuelPrivateReveal | null;
  pendingPrivateCardReveal?: DuelPrivateReveal | null;
  pendingActivationReveal?: { playerId: number; cardName?: string; zone?: string } | null;
  pendingOfferingSummon?: { playerId: number; waiting: boolean; cardName?: string; playerName?: string } | null;
  finalPhaseWindow?: { playerId: number; turnPlayerId: number; turn: number } | null;
  chain?: DuelChain | null;
  players: Record<string, DuelPlayerState>;
  playerOrder: number[];
  psvBlockedMonsterZones?: Record<string, boolean[]>;
  publicTargeting?: Array<{
    kind?: string;
    source?: { ownerId?: number; zone?: string; slot?: number | null };
    targets?: Array<{ ownerId?: number; zone?: string; slot?: number | null }>;
  }>;
  summonHints?: DuelSummonHints;
  log?: DuelLogEntry[];
  ratingChange?: number | null;
  ratingAfter?: number | null;
  resultReward?: DuelResultReward | null;
  exodiaReveal?: Array<{ id: number; name: string; imageUrl?: string | null }> | null;
}

/** Recompensa persistida por persistDuelResult (game.resultRewards[viewerId]). */
export interface DuelResultReward {
  receiptId?: string;
  duelId: number;
  applied: boolean;
  ranked: boolean;
  outcome: 'win' | 'loss';
  coinsEarned: number;
  coinsBalance?: number;
  tournamentChipsEarned?: number;
  ratingBefore?: number;
  ratingAfter?: number;
  ratingChange: number;
}

/** Evento visual efêmero (duel:visual-event): animação/som, nunca altera o estado do duelo. */
export interface DuelVisualEvent {
  duelId: number;
  type: string;
  playerId?: number;
  targetPlayerId?: number | null;
  targetSlot?: number | null;
  attackerSlot?: number | null;
  cardName?: string | null;
  cardId?: number | null;
  sourceZone?: string | null;
  sourceSlot?: number | null;
  audioKind?: string | null;
  /** EFFECT_ACTIVATED / CHAIN_ACTIVATE: alvo escolhido na ativação. */
  targetRef?: DuelTargetRef | null;
  /** TARGET_SELECTED: alvos escolhidos numa escolha pendente. */
  targets?: DuelTargetRef[];
}

export interface JankenPlayer {
  id: number;
  username: string;
  avatarUrl?: string | null;
  rating?: number;
  deckboxKey?: string | null;
}

export type JankenChoice = 'rock' | 'paper' | 'scissors';

export interface JankenState {
  matchId: string;
  me?: JankenPlayer;
  opponent?: JankenPlayer;
  round?: number;
  deadlineAt?: number | null;
  serverNow?: number;
  myChoiceSubmitted?: boolean;
  opponentReady?: boolean;
  tie?: boolean;
  choices?: Record<string, JankenChoice>;
  winnerId?: number | null;
  firstPlayerId?: number | null;
  firstPlayerName?: string;
  message?: string;
}

/** Snapshot inicial ou retomado do servidor (match:ready). */
export interface JankenReady extends JankenState {
  resumed?: boolean;
  result?: Pick<JankenState, 'tie' | 'choices' | 'winnerId' | 'message'> | null;
  turnChoice?: Pick<JankenState, 'firstPlayerId' | 'firstPlayerName'> | null;
}

/** Presença de duelo da conta (`duel:presence` / `duel:presence:get`, src/sockets/duel.socket.js). */
export interface DuelPresence {
  status: 'none' | 'janken' | 'active';
  duelId: number | null;
  matchId: string | null;
  ranked?: boolean;
  tournament?: boolean;
  /** Prazo do jokenpô no relógio do servidor. */
  deadlineAt?: number | null;
  serverNow: number;
  opponent: JankenPlayer | null;
}

/** Item de serializeRecentDuel (src/game/duel-lobby-summary.js). */
export interface DuelHistoryEntry {
  id: number;
  isBot?: boolean;
  opponentName: string;
  opponentId: number | null;
  opponentAvatarUrl: string | null;
  ranked: boolean;
  result: 'win' | 'loss' | 'draw';
  /** Só em ranqueada com resultado aplicado. */
  pointsChange: number | null;
  finishedAt: string | null;
}

/** GET /api/duel-lobby/history: até 100 duelos finalizados do próprio jogador. */
export interface DuelHistoryResponse {
  history: DuelHistoryEntry[];
  limit: number;
}

export interface DuelLobbyOverview {
  history: DuelHistoryEntry[];
  rankedStats: { games: number; wins: number; losses: number };
  overallStats: { games: number; wins: number; losses: number };
}

/** Metadados públicos do registro de efeitos (GET /api/cards/effect-catalog). */
export interface EffectDefinition {
  key: string;
  kind: 'spell' | 'trap' | 'monster';
  speed: number;
  quick: boolean;
  timing: string;
  target: string;
  equip: boolean;
  continuous: boolean;
  triggerOnly: boolean;
  toonMonster: boolean;
  toonTributeCount: number;
  flipSummonOnly: boolean;
  directAttack: boolean;
  ids: number[];
  names: string[];
}
