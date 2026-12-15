export interface AuthUser {
  id: number;
  username: string;
  email: string;
  avatarUrl: string | null;
  rating: number;
  coins: number;
  diamonds: number;
  tournamentChips: number;
  createdAt: string | null;
}

export interface AuthMeResponse {
  user: AuthUser;
  token?: string;
}

export interface WalletBalance {
  coins: number;
  diamonds: number;
  tournamentChips: number;
}
