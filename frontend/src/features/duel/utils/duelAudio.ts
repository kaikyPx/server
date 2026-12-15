import type { DuelState } from '@/features/duel/types/duel.types';

const STORAGE_KEY = 'metaduel:duel-audio:v1';
const MUSIC_SRC = '/assets/audio/metaduel-arena-016104.mp3';
const INTRO_SRC = '/assets/audio/start-016140.mp3';
const MAX_VOICES = 5;

const SAMPLE_PATHS: Record<string, string> = Object.freeze({
  attack: '/assets/audio/attack-016140.mp3',
  battlePhase: '/assets/audio/battle-phase-016140.mp3',
  bounce: '/assets/audio/bounce-016140.mp3',
  cancel: '/assets/audio/cancel-016140.mp3',
  destroyEffect: '/assets/audio/destroy-effect-016140.mp3',
  cardEffect: '/assets/audio/card-effect-016140.mp3',
  chainLink: '/assets/audio/chain-link-016140.mp3',
  coinToss: '/assets/audio/coin-toss-016140.mp3',
  confirm: '/assets/audio/confirm-016140.mp3',
  damage: '/assets/audio/damage-016140.mp3',
  draw: '/assets/audio/draw-016140.mp3',
  equip: '/assets/audio/equip-016140.mp3',
  error: '/assets/audio/error-016140.mp3',
  exodia1: '/assets/audio/exodia1-016140.mp3',
  exodia2: '/assets/audio/exodia2-016140.mp3',
  exodia3: '/assets/audio/exodia3-016140.mp3',
  exodia4: '/assets/audio/exodia4-016140.mp3',
  exodia5: '/assets/audio/exodia5-016140.mp3',
  fieldSpell: '/assets/audio/field-spell-016140.mp3',
  flip: '/assets/audio/flip-016140.mp3',
  fusionComplete: '/assets/audio/fusion-complete-016140.mp3',
  fusion: '/assets/audio/fusion-016140.mp3',
  lpIncrease: '/assets/audio/lp-increase-016140.mp3',
  destroyBattle: '/assets/audio/destroy-battle-016140.mp3',
  selectHand: '/assets/audio/select-hand-016140.mp3',
  specialSummon: '/assets/audio/special-summon-016140.mp3',
  start: '/assets/audio/start-016140.mp3',
  swords: '/assets/audio/swords-016140.mp3',
  tribute: '/assets/audio/tribute-016140.mp3',
  turnChange: '/assets/audio/turn-change-016140.mp3',
  // Aliases da integração anterior
  summon: '/assets/audio/confirm-016140.mp3',
  setMonster: '/assets/audio/confirm-016140.mp3',
  setSpellTrap: '/assets/audio/confirm-016140.mp3',
  spell: '/assets/audio/card-effect-016140.mp3',
  trap: '/assets/audio/card-effect-016140.mp3',
});

const EXODIA_KINDS = ['exodia1', 'exodia2', 'exodia3', 'exodia4', 'exodia5'] as const;
const EXODIA_DELAYS = [0, 1370, 3090, 4780, 10010] as const;

export interface DuelAudioPreferences {
  music: boolean;
  effects: boolean;
}

function readStoredPreferences(): DuelAudioPreferences {
  if (typeof window === 'undefined') return { music: true, effects: true };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { music: true, effects: true };
    const parsed = JSON.parse(raw) as Partial<DuelAudioPreferences>;
    return {
      music: parsed.music !== false,
      effects: parsed.effects !== false,
    };
  } catch {
    return { music: true, effects: true };
  }
}

function writeStoredPreferences(prefs: DuelAudioPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Armazenamento indisponível em modo privado restrito.
  }
}

class DuelAudioController {
  private preferences: DuelAudioPreferences = readStoredPreferences();
  private music: HTMLAudioElement | null = null;
  private intro: HTMLAudioElement | null = null;
  private arenaActive = false;
  /** Overlay de duelo em andamento ou jokenpô: toca a trilha da arena antes do tabuleiro. */
  private readonly preludeSources = new Set<string>();
  private userInteracted = false;
  private audioContext: AudioContext | null = null;
  private fxGain: GainNode | null = null;
  private pendingPlay: Promise<void> | null = null;
  private duelId: string | null = null;
  private introPending = false;
  private introPlaying = false;
  private introStarting = false;
  private exodiaPlaying = false;
  private fusionTimer: number | null = null;
  private readonly consumedDuels = new Set<string>();
  private readonly lastEffects = new Map<string, number>();
  private readonly playingSamples = new Set<HTMLAudioElement>();
  private readonly sequenceTimers = new Set<number>();
  private listenersBound = false;

  private ensureInitialized(): void {
    if (typeof window === 'undefined') return;

    if (!this.music && typeof window.Audio === 'function') {
      const track = new window.Audio(MUSIC_SRC);
      track.loop = true;
      track.preload = 'none';
      track.volume = 0.22;
      this.music = track;
    }

    if (!this.intro && typeof window.Audio === 'function') {
      const introTrack = new window.Audio(INTRO_SRC);
      introTrack.loop = false;
      introTrack.preload = 'none';
      introTrack.volume = 0.44;
      const onIntroFinished = () => {
        this.introPlaying = false;
        this.introPending = false;
        this.synchronizeMusic();
      };
      introTrack.addEventListener('ended', onIntroFinished);
      introTrack.addEventListener('error', onIntroFinished);
      this.intro = introTrack;
    }

    if (!this.listenersBound) {
      this.listenersBound = true;
      const unlock = () => this.unlockFromGesture();
      document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
      document.addEventListener('keydown', unlock, { capture: true });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.tryPlayIntro();
        this.synchronizeMusic();
      });
      window.addEventListener('pagehide', () => {
        this.arenaActive = false;
        this.preludeSources.clear();
        this.clearSequences();
        this.stopIntro();
        this.music?.pause();
      });
    }
  }

  /**
   * Gesto do usuário nesta página (requisito de autoplay). Além do clique capturado aqui,
   * vale a ativação registrada pelo próprio navegador: o clique em "Buscar duelo" feito
   * antes de o áudio ser inicializado já libera a trilha.
   */
  private hasUserActivation(): boolean {
    if (this.userInteracted) return true;
    const activation = typeof navigator !== 'undefined'
      ? (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation
      : undefined;
    if (activation?.hasBeenActive) this.userInteracted = true;
    return this.userInteracted;
  }

  private introStorageKey(id: string): string {
    return `metaduel:duel-intro:${id}`;
  }

  private introAlreadyPlayed(id: string): boolean {
    if (this.consumedDuels.has(id)) return true;
    try {
      return window.sessionStorage.getItem(this.introStorageKey(id)) === '1';
    } catch {
      return false;
    }
  }

  private markIntroPlayed(id: string | null): void {
    if (!id) return;
    this.consumedDuels.add(id);
    try {
      window.sessionStorage.setItem(this.introStorageKey(id), '1');
    } catch {
      // sessionStorage indisponível.
    }
  }

  private clearSequences(): void {
    for (const id of this.sequenceTimers) window.clearTimeout(id);
    this.sequenceTimers.clear();
    if (this.fusionTimer !== null) {
      window.clearTimeout(this.fusionTimer);
      this.fusionTimer = null;
    }
    this.exodiaPlaying = false;
  }

  private stopIntro(): void {
    this.introPending = false;
    this.introStarting = false;
    this.introPlaying = false;
    if (this.intro) {
      this.intro.pause();
      try {
        this.intro.currentTime = 0;
      } catch {
        // Ignora erro de seek antes do carregamento.
      }
    }
  }

  private tryPlayIntro(): void {
    if (
      !this.introPending ||
      this.introPlaying ||
      this.introStarting ||
      !this.intro ||
      !this.arenaActive ||
      !this.preferences.effects ||
      !this.hasUserActivation() ||
      document.hidden
    ) {
      return;
    }
    this.introStarting = true;
    this.music?.pause();
    try {
      const result = this.intro.play();
      const onSuccess = () => {
        this.introStarting = false;
        if (!this.arenaActive || !this.preferences.effects || !this.introPending) {
          this.stopIntro();
          this.synchronizeMusic();
          return;
        }
        this.introPlaying = true;
        this.introPending = false;
        this.markIntroPlayed(this.duelId);
      };
      const onFailure = () => {
        this.introStarting = false;
        this.introPending = false;
        this.synchronizeMusic();
      };
      if (result && typeof result.then === 'function') {
        result.then(onSuccess, onFailure);
      } else {
        onSuccess();
      }
    } catch {
      this.introStarting = false;
      this.introPending = false;
      this.synchronizeMusic();
    }
  }

  private synchronizeMusic(): void {
    if (!this.music) return;
    if (
      (!this.arenaActive && this.preludeSources.size === 0) ||
      !this.preferences.music ||
      // Tabuleiro pausa em segundo plano; o prelúdio (overlay/jokenpô) não, pois avisa a partida.
      (document.hidden && this.preludeSources.size === 0) ||
      !this.hasUserActivation() ||
      this.introPending ||
      this.introPlaying ||
      this.introStarting ||
      this.exodiaPlaying
    ) {
      this.music.pause();
      return;
    }
    if (this.pendingPlay || !this.music.paused) return;
    try {
      const result = this.music.play();
      if (result && typeof result.then === 'function') {
        this.pendingPlay = result;
        result
          .catch(() => {
            // Política de autoplay: aguardar próxima interação.
          })
          .finally(() => {
            this.pendingPlay = null;
            if ((!this.arenaActive && this.preludeSources.size === 0) || !this.preferences.music) {
              this.music?.pause();
            }
          });
      }
    } catch {
      // Reprodução indisponível.
    }
  }

  private initAudioContext(): AudioContext | null {
    if (!this.hasUserActivation() || typeof window === 'undefined') return null;
    if (this.audioContext) return this.audioContext;
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    try {
      this.audioContext = new AudioContextCtor();
      this.fxGain = this.audioContext.createGain();
      this.fxGain.gain.value = this.preferences.effects ? 0.18 : 0;
      this.fxGain.connect(this.audioContext.destination);
      return this.audioContext;
    } catch {
      return null;
    }
  }

  private playFallbackTone(context: AudioContext): void {
    if (!this.fxGain) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(360, now);
    oscillator.frequency.exponentialRampToValueAtTime(630, now + 0.22);
    volume.gain.setValueAtTime(0.001, now);
    volume.gain.exponentialRampToValueAtTime(0.15, now + 0.026);
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    oscillator.connect(volume);
    volume.connect(this.fxGain);
    oscillator.start(now);
    oscillator.stop(now + 0.235);
  }

  private playSample(kind: string): boolean {
    const src = SAMPLE_PATHS[kind];
    if (!src || typeof window === 'undefined' || typeof window.Audio !== 'function') {
      return false;
    }
    const now = Date.now();
    if (now - Number(this.lastEffects.get(kind) || 0) < 160) return true;
    this.lastEffects.set(kind, now);
    try {
      const sound = new window.Audio(src);
      sound.preload = 'none';
      sound.volume = ['damage', 'destroyBattle', 'destroyEffect'].includes(kind)
        ? 0.35
        : ['fusion', 'swords', 'fieldSpell'].includes(kind)
          ? 0.4
          : 0.36;
      const cleanup = () => {
        this.playingSamples.delete(sound);
      };
      sound.addEventListener('ended', cleanup, { once: true });
      sound.addEventListener('error', cleanup, { once: true });
      if (this.playingSamples.size >= MAX_VOICES) {
        const oldest = this.playingSamples.values().next().value;
        if (oldest) {
          try {
            oldest.pause();
          } catch {
            // Ignora falha ao pausar instância antiga.
          }
          this.playingSamples.delete(oldest);
        }
      }
      this.playingSamples.add(sound);
      const playPromise = sound.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(cleanup);
      }
      return true;
    } catch {
      return false;
    }
  }

  unlockFromGesture(): void {
    this.ensureInitialized();
    this.userInteracted = true;
    this.tryPlayIntro();
    this.synchronizeMusic();
    const context = this.preferences.effects ? this.initAudioContext() : this.audioContext;
    if (context?.state === 'suspended') {
      context.resume().catch(() => undefined);
    }
  }

  getPreferences(): DuelAudioPreferences {
    return { ...this.preferences };
  }

  setMusicEnabled(enabled: boolean): void {
    this.ensureInitialized();
    this.preferences = { ...this.preferences, music: Boolean(enabled) };
    writeStoredPreferences(this.preferences);
    this.unlockFromGesture();
    if (!this.preferences.music) {
      this.music?.pause();
    } else {
      this.synchronizeMusic();
    }
  }

  setEffectsEnabled(enabled: boolean): void {
    this.ensureInitialized();
    this.preferences = { ...this.preferences, effects: Boolean(enabled) };
    writeStoredPreferences(this.preferences);
    this.unlockFromGesture();
    if (this.fxGain) {
      this.fxGain.gain.value = this.preferences.effects ? 0.18 : 0;
    }
    if (!this.preferences.effects) {
      this.clearSequences();
      for (const sound of this.playingSamples) {
        try {
          sound.pause();
        } catch {
          // Ignora falha ao pausar amostra.
        }
      }
      this.playingSamples.clear();
      if (this.introPending || this.introPlaying || this.introStarting) {
        this.stopIntro();
        this.markIntroPlayed(this.duelId);
      }
      this.synchronizeMusic();
    }
  }

  setArenaActive(active: boolean, activeDuelId?: number | null): void {
    this.ensureInitialized();
    const isActive = Boolean(active);
    const candidateId = Number(activeDuelId);
    const nextId = Number.isSafeInteger(candidateId) && candidateId > 0 ? String(candidateId) : null;
    if (isActive && nextId && nextId !== this.duelId) {
      this.stopIntro();
      this.duelId = nextId;
      if (!this.introAlreadyPlayed(this.duelId) && this.preferences.effects && this.intro) {
        this.introPending = true;
      } else {
        this.markIntroPlayed(this.duelId);
      }
    }
    this.arenaActive = isActive;
    if (!isActive) {
      this.stopIntro();
      this.clearSequences();
      for (const sound of this.playingSamples) {
        try {
          sound.pause();
        } catch {
          // Ignora falha ao pausar amostra.
        }
      }
      this.playingSamples.clear();
    } else {
      this.tryPlayIntro();
    }
    this.synchronizeMusic();
  }

  /**
   * Liga/desliga a trilha fora do tabuleiro (overlay de duelo e jokenpô). Respeita a
   * preferência de música e o desbloqueio de autoplay; efeitos continuam pelo playEffect.
   */
  setPreludeActive(source: string, active: boolean): void {
    this.ensureInitialized();
    if (active) this.preludeSources.add(source);
    else this.preludeSources.delete(source);
    this.synchronizeMusic();
  }

  playExodiaVictory(): void {
    this.ensureInitialized();
    if (this.exodiaPlaying || !this.hasUserActivation() || !this.preferences.effects || document.hidden) {
      return;
    }
    this.clearSequences();
    this.exodiaPlaying = true;
    this.music?.pause();
    EXODIA_KINDS.forEach((kind, index) => {
      if (index === 0) {
        this.playSample(kind);
        return;
      }
      const timer = window.setTimeout(() => {
        this.sequenceTimers.delete(timer);
        if (!this.exodiaPlaying || !this.preferences.effects || document.hidden) return;
        this.playSample(kind);
        if (index === EXODIA_KINDS.length - 1) {
          const done = window.setTimeout(() => {
            this.sequenceTimers.delete(done);
            this.exodiaPlaying = false;
            this.synchronizeMusic();
          }, 3200);
          this.sequenceTimers.add(done);
        }
      }, EXODIA_DELAYS[index]);
      this.sequenceTimers.add(timer);
    });
  }

  playEffect(kind: string | null | undefined, options?: { allowOutsideArena?: boolean }): void {
    if (!kind) return;
    this.ensureInitialized();
    if (kind === 'exodia') {
      this.playExodiaVictory();
      return;
    }
    if (
      (!this.arenaActive && !options?.allowOutsideArena) ||
      !this.hasUserActivation() ||
      !this.preferences.effects ||
      (document.hidden && !options?.allowOutsideArena)
    ) {
      return;
    }
    if (this.playSample(kind)) {
      if (kind === 'fusion' && this.fusionTimer === null) {
        this.fusionTimer = window.setTimeout(() => {
          this.fusionTimer = null;
          if (this.arenaActive && this.preferences.effects && !document.hidden) {
            this.playSample('fusionComplete');
          }
        }, 2800);
      }
      return;
    }
    const context = this.initAudioContext();
    if (!context || context.state === 'suspended') return;
    try {
      this.playFallbackTone(context);
    } catch {
      // SFX jamais pode interromper o duelo.
    }
  }
}

export const duelAudio = new DuelAudioController();

/** Dispara os efeitos sonoros contextuais correspondentes à transição de estado do duelo. */
export function playDuelAudioTransitions(previous: DuelState | null, next: DuelState | null): void {
  if (!previous || !next || Number(previous.duelId) !== Number(next.duelId) || previous.status !== 'active') {
    return;
  }
  if (Number(previous.turn) !== Number(next.turn)) {
    duelAudio.playEffect('turnChange');
  } else if (String(next.phase) === 'BATTLE' && String(previous.phase) !== 'BATTLE') {
    duelAudio.playEffect('battlePhase');
  }

  const wasAttack =
    Array.isArray(previous.publicTargeting) &&
    previous.publicTargeting.some((item) => item?.kind === 'attack');

  const nextPlayers = next.players ?? {};
  for (const [id, current] of Object.entries(nextPlayers)) {
    const old = previous.players?.[id];
    if (!old) continue;

    const lpChange = Number(current.lifePoints || 0) - Number(old.lifePoints || 0);
    if (lpChange > 0) duelAudio.playEffect('lpIncrease');
    else if (lpChange < 0) duelAudio.playEffect('damage');

    const oldMonsters = old.field?.monsters ?? [];
    const newMonsters = current.field?.monsters ?? [];
    const currentHand = Array.isArray(current.hand) ? current.hand : [];
    let bounced = false;

    oldMonsters.forEach((card, slot) => {
      const after = newMonsters[slot];
      if (!card || (after && String(card.instanceId || '') === String(after.instanceId || '') && after.id === card.id)) {
        return;
      }
      if (card.instanceId && currentHand.some((held) => held?.instanceId === card.instanceId)) {
        bounced = true;
        duelAudio.playEffect('bounce');
      } else if (!after || Number(card.id) !== Number(after.id)) {
        const tributeAction =
          (Array.isArray(next.log) ? next.log : [])
            .slice(-6)
            .some((log) => /tribut|sacrific/i.test(String(log?.message || ''))) ||
          newMonsters.some(
            (fresh, index) =>
              fresh &&
              (!oldMonsters[index] || String(oldMonsters[index]?.instanceId) !== String(fresh.instanceId)) &&
              String(fresh.summonMethod || '').toLowerCase() === 'normal' &&
              Number(fresh.level || 0) >= 5,
          );
        if (!tributeAction) {
          duelAudio.playEffect(wasAttack ? 'destroyBattle' : 'destroyEffect');
        }
      }
    });

    newMonsters.forEach((card, slot) => {
      const before = oldMonsters[slot];
      if (!card || (before && before.instanceId === card.instanceId && Number(before.id) === Number(card.id))) {
        if (card && before && (before.faceDown || before.hidden) && !card.faceDown && !card.hidden) {
          duelAudio.playEffect('flip');
        }
        return;
      }
      const method = String(card.summonMethod || '').toLowerCase();
      if (card.faceDown) duelAudio.playEffect('setMonster');
      else if (method === 'fusion') duelAudio.playEffect('fusion');
      else if (['special', 'ritual', 'toon'].includes(method)) duelAudio.playEffect('specialSummon');
      else duelAudio.playEffect('summon');
    });

    const oldSpells = old.field?.spells ?? [];
    const newSpells = current.field?.spells ?? [];
    newSpells.forEach((card, slot) => {
      const before = oldSpells[slot];
      if (card && !before && card.faceDown) duelAudio.playEffect('setSpellTrap');
      if (
        card &&
        !card.faceDown &&
        card.activated &&
        card.equippedToInstanceId &&
        String(card.equippedToInstanceId) !== String(before?.equippedToInstanceId || '')
      ) {
        duelAudio.playEffect('equip');
      }
    });

    if (current.field?.fieldSpell && !current.field.fieldSpell.faceDown) {
      const oldField = old.field?.fieldSpell;
      if (!oldField || oldField.faceDown || oldField.instanceId !== current.field.fieldSpell.instanceId) {
        duelAudio.playEffect('fieldSpell');
      }
    }

    if (
      Number(current.handCount ?? current.hand?.length ?? 0) >
        Number(old.handCount ?? old.hand?.length ?? 0) &&
      !bounced
    ) {
      duelAudio.playEffect('draw');
    }
  }
}
