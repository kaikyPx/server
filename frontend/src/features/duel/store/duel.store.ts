import { create } from 'zustand';
import { jankenClockOffset } from '@/features/duel/utils/jankenCountdown';
import { defaultLowFx, isMobileArenaDevice, visualPreferenceKey } from '@/features/duel/utils/arenaVisualPreference';
import { duelAudio } from '@/features/duel/utils/duelAudio';
import type {
  DuelCard,
  DuelPresence,
  DuelState,
  DuelVisualEvent,
  JankenState,
} from '@/features/duel/types/duel.types';

export type ArenaPhase = 'lobby' | 'searching' | 'janken' | 'board' | 'ended';

// Perfil fixado ao carregar a aplicação, não muda no meio de uma jogada ao girar a tela.
const mobileVisualProfile = isMobileArenaDevice();
const VISUAL_FX_STORAGE_KEY = visualPreferenceKey(mobileVisualProfile);

function readInitialLowFx(): boolean {
  if (typeof window === 'undefined') return false;
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(VISUAL_FX_STORAGE_KEY);
  } catch {
    // Modo privado restrito: usar detecção do sistema.
  }
  const prefersReduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const saveData = Boolean(
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
  );
  return defaultLowFx(mobileVisualProfile, stored, prefersReduced, saveData);
}

function writeLowFxPreference(lowFx: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VISUAL_FX_STORAGE_KEY, lowFx ? 'off' : 'on');
  } catch {
    // Armazenamento indisponível.
  }
}

interface DuelStoreState {
  phase: ArenaPhase;
  searchMessage: string;
  rankedBotAvailable: boolean;
  setRankedBotAvailable: (available: boolean) => void;
  janken: JankenState | null;
  /** Diferença do relógio do servidor para este pareamento. */
  jankenClockOffset: number;
  duelState: DuelState | null;
  /** Diferença relógio servidor − cliente no recebimento do snapshot. */
  duelClockOffset: number;
  inspectedCard: DuelCard | null;
  musicEnabled: boolean;
  effectsEnabled: boolean;
  /** Modo leve visual (`body.md-low-fx`): desativa animações decorativas da arena. */
  lowFx: boolean;
  /** Último evento visual recebido; `seq` força re-render mesmo com payload igual. */
  visualEvent: (DuelVisualEvent & { seq: number }) | null;
  /** Jokenpô/duelo em andamento na conta, vindo do servidor (todas as guias). */
  presence: DuelPresence | null;
  /** Diferença relógio do servidor − relógio local, medida ao receber a presença. */
  presenceClockOffset: number;

  setSearching: (message: string) => void;
  setJanken: (janken: Partial<JankenState> & { matchId?: string }) => void;
  setDuelState: (state: DuelState) => void;
  setDuelEnded: (state: DuelState) => void;
  resetToLobby: () => void;
  setInspectedCard: (card: DuelCard | null) => void;
  toggleMusic: () => void;
  toggleEffects: () => void;
  toggleLowFx: () => void;
  pushVisualEvent: (event: DuelVisualEvent) => void;
  setPresence: (presence: DuelPresence) => void;
}

const initialAudioPrefs = duelAudio.getPreferences();

export const useDuelStore = create<DuelStoreState>((set) => ({
  phase: 'lobby',
  searchMessage: '',
  rankedBotAvailable: false,
  janken: null,
  jankenClockOffset: 0,
  duelState: null,
  duelClockOffset: 0,
  inspectedCard: null,
  musicEnabled: initialAudioPrefs.music,
  effectsEnabled: initialAudioPrefs.effects,
  lowFx: readInitialLowFx(),
  visualEvent: null,
  presence: null,
  presenceClockOffset: 0,

  setRankedBotAvailable: (rankedBotAvailable) => set({ rankedBotAvailable }),
  setSearching: (message) => set({ phase: 'searching', searchMessage: message, janken: null, rankedBotAvailable:false }),

  setJanken: (janken) =>
    set((prev) => {
      // Uma nova partida (matchId diferente) descarta o estado da disputa anterior.
      const base =
        prev.janken && (!janken.matchId || prev.janken.matchId === janken.matchId) ? prev.janken : null;
      return {
        phase: 'janken',
        jankenClockOffset: jankenClockOffset(janken.serverNow, Date.now(), base ? prev.jankenClockOffset : 0),
        janken: { ...(base ?? { matchId: janken.matchId ?? '' }), ...janken } as JankenState,
      };
    }),

  setDuelState: (duelState) =>
    set((prev) => ({
      duelClockOffset: jankenClockOffset(duelState.duelClock?.serverNow, Date.now(), prev.duelState?.duelId === duelState.duelId ? prev.duelClockOffset : 0),
      phase: duelState.status === 'finished' ? 'ended' : 'board',
      duelState,
      janken: null,
    })),

  setDuelEnded: (duelState) => set({ phase: 'ended', duelState, janken: null, duelClockOffset: 0 }),

  resetToLobby: () =>
    set({
      phase: 'lobby',
      searchMessage: '',
  rankedBotAvailable: false,
      janken: null,
      duelState: null,
      duelClockOffset: 0,
      inspectedCard: null,
      visualEvent: null,
    }),

  setInspectedCard: (inspectedCard) => set({ inspectedCard }),

  toggleMusic: () =>
    set((s) => {
      const next = !s.musicEnabled;
      duelAudio.setMusicEnabled(next);
      return { musicEnabled: next };
    }),

  toggleEffects: () =>
    set((s) => {
      const next = !s.effectsEnabled;
      duelAudio.setEffectsEnabled(next);
      return { effectsEnabled: next };
    }),

  toggleLowFx: () =>
    set((s) => {
      const next = !s.lowFx;
      writeLowFxPreference(next);
      return { lowFx: next };
    }),

  pushVisualEvent: (event) =>
    set((s) => ({ visualEvent: { ...event, seq: (s.visualEvent?.seq ?? 0) + 1 } })),

  setPresence: (presence) =>
    set({
      presence,
      presenceClockOffset: Number.isFinite(presence?.serverNow) ? presence.serverNow - Date.now() : 0,
    }),
}));
