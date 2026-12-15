export type TournamentEntryFee = { currency: 'coins' | 'diamonds' | 'chips' | null; amount: number };

export type TournamentCategory = 'weekly' | 'monthly' | 'flash' | 'special';

export type TournamentTab =
  | TournamentCategory
  | 'registered'
  | 'history'
  | 'live'
  | 'rules'
  | 'champions'
  | 'season';

export type BanlistStatus = 'forbidden' | 'limited' | 'semi-limited';

export interface TournamentListItem {
  id: number;
  title: string;
  category?: TournamentCategory | string;
  requiredAttribute?: string | null;
  requiredPatent?: string | null;
  entryFee?: TournamentEntryFee;
  viewerPatent?: string | null;
  patentEligible?: boolean;
  description?: string;
  rulesText?: string;
  status: string;
  startsAt?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  organizer?: string;
  participants: number;
  maxPlayers: number;
  minPlayers?: number;
  matchCount?: number;
  liveMatches?: number;
  format?: string;
  bannerUrl?: string | null;
  checkinRequired?: boolean;
  checkinOpen?: boolean;
  checkedIn?: boolean;
  registered?: boolean;
  isRegistered?: boolean;
  myDeckId?: number | null;
  myParticipantStatus?: string | null;
}

export interface TournamentBanlistEntry {
  copyIdentity?: string;
  cardId: number;
  name: string;
  status: BanlistStatus;
  maxCopies: number;
}

export interface TournamentBanlist {
  custom: boolean;
  mode: 'global' | 'unlimited' | 'legacy' | string;
  entries: TournamentBanlistEntry[];
  totalCards?: number;
}

export interface TournamentPrize {
  placement: number;
  coins: number;
  chips: number;
  diamonds?: number;
  cosmeticKey?: string | null;
  cardId?: number;
  cardName?: string;
  cardImage?: string | null;
  rewardedUserId?: number | null;
  trophy?: string | null;
  trophyImage?: string | null;
  trophyImageCustom?: boolean;
}

export interface TournamentParticipant {
  id: number;
  username: string;
  avatarUrl?: string | null;
  deckId?: number;
  status: string;
  checkedIn?: boolean;
  seed?: number | null;
  joinedAt?: string | null;
}

export interface TournamentMatch {
  id: number;
  round: number;
  matchNumber?: number;
  bracketType?: 'main' | 'third_place' | string;
  player1Id?: number | null;
  player2Id?: number | null;
  player1Resolved?: boolean;
  player2Resolved?: boolean;
  player1?: string | null;
  player2?: string | null;
  winnerId?: number | null;
  winner?: string | null;
  duelId?: number | null;
  duelStatus?: string | null;
  status: string;
  resultNote?: string | null;
  readyAt?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface TournamentDetailResponse {
  tournament: {
    id: number;
    title: string;
    category?: TournamentCategory | string;
    requiredAttribute?: string | null;
    requiredPatent?: string | null;
    entryFee?: TournamentEntryFee;
    viewerPatent?: string | null;
    patentEligible?: boolean;
    description?: string;
    rulesText?: string;
    status: string;
    format?: string;
    startsAt?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
    organizer?: string;
    createdBy?: number;
    maxPlayers: number;
    minPlayers?: number;
    checkinRequired?: boolean;
    checkinOpen?: boolean;
    bannerUrl?: string | null;
    isRegistered?: boolean;
    checkedIn?: boolean;
    myDeckId?: number | null;
    myParticipantStatus?: string | null;
  };
  viewer?: {
    registered?: boolean;
    checkedIn?: boolean;
    deckId?: number | null;
  };
  banlist?: TournamentBanlist;
  prizes: TournamentPrize[];
  participants: TournamentParticipant[];
  matches: TournamentMatch[];
  canUnregister?: boolean;
}

export interface TournamentCardOption {
  id: number;
  name: string;
  imageUrl?: string | null;
  type?: string | null;
  frameType?: string | null;
}

export interface TournamentCalendarItem {
  id: number;
  title: string;
  category?: string;
  status: string;
  startsAt?: string | null;
  participants: number;
  maxPlayers: number;
}

export interface TournamentMyMatch {
  matchId: number;
  tournamentId: number;
  title: string;
  matchStatus: string;
  duelId?: number | null;
  round: number;
  opponentId?: number | null;
  opponentName: string;
}

export interface TournamentSeason {
  id: number;
  name?: string;
  title?: string;
  status?: string;
  startAt?: string;
  endAt?: string;
}

export interface TournamentHubSummaryResponse {
  categories?: Record<string, string>;
  generalRules?: string;
  season?: TournamentSeason | null;
  previousSeasons?: TournamentSeason[];
  seasonRules?: string;
  mySeasonPoints?: number;
  standings?: Array<{
    rank: number;
    userId: number;
    username: string;
    avatarUrl?: string | null;
    points: number;
    titles: number;
    events: number;
  }>;
  champions?: Array<{
    userId: number;
    username: string;
    avatarUrl?: string | null;
    frameKey?: string | null;
    titles: number;
    lastWin?: string | null;
    trophyImage?: string | null;
  }>;
  calendar?: TournamentCalendarItem[];
  myMatches?: TournamentMyMatch[];
  myAwards?: Array<{
    tournamentId: number;
    title: string;
    category?: string;
    placement: string;
    finishedAt?: string | null;
    delivered: boolean;
    coins: number;
    chips: number;
    diamonds: number;
  }>;
}

export interface TournamentCategoryBannerItem {
  category: string;
  imageUrl?: string | null;
  title?: string | null;
  subtitle?: string | null;
}


export type TournamentCategoryBannersPayload =
  | Record<string, string | null>
  | TournamentCategoryBannerItem[];

export interface TournamentDuelProgressPayload {
  tournamentId: number;
  matchId: number;
  duelId: number;
  status?: string;
  turn: number;
  phase?: string | null;
  phaseLabel?: string | null;
  activePlayerId?: number | null;
  players: Array<{
    id: number;
    username: string;
    lifePoints: number;
  }>;
}

export interface DeckValidationIssue {
  code: 'size' | 'disabled' | 'banlist' | 'attribute';
  cardId?: number;
  cardName?: string;
  message: string;
}

export interface DeckTournamentValidationResult {
  valid: boolean;
  mainCount: number;
  extraCount: number;
  sideCount: number;
  issues: DeckValidationIssue[];
}
