import { cachedPlayerLabel, formatDuelSystemText } from '@/components/shared/player-name/PlayerName';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { isExodiaWin } from '@/features/duel/components/DuelResultCeremony';
import '../styles/ocg-visual-stage12.css';
import { pulseCoreMovements } from '../ocgcore/movementVisuals';
import { hasLethalFinalField } from '../utils/terminalPresentation';
import type { DuelState } from '@/features/duel/types/duel.types';

type BannerKind = 'start' | 'damage' | 'attack' | 'win' | 'phase' | 'activation' | 'chain' | 'summon' | 'special' | 'fusion' | 'ritual' | 'position' | 'destroy';

interface BannerState {
  kicker: string;
  title: string;
  subtitle: string;
  kind: BannerKind;
  seq: number;
  /** Arte da carta ativada/invocada, exibida acima da faixa. */
  art?: string | null;
}

interface DamageFloatItem {
  id: number;
  amount: number;
  selfDamage: boolean;
  xPercent: number;
  yPercent: number;
}

const VISUAL_EVENT_META: Record<string, [BannerKind, string]> = {
  SPECIAL_SUMMON: ['special', 'INVOCAÇÃO ESPECIAL'],
  FUSION_SUMMON: ['fusion', 'INVOCAÇÃO-FUSÃO'],
  RITUAL_SUMMON: ['ritual', 'INVOCAÇÃO-RITUAL'],
  EFFECT_ACTIVATED: ['activation', 'CARTA ATIVADA'],
  TRIGGER_EFFECT_ACTIVATED: ['activation', 'EFEITO DE MONSTRO ATIVADO'],
  MONSTER_REVEALED: ['position', 'MONSTRO REVELADO'],
};

function kickerForKind(kind: BannerKind): string {
  switch (kind) {
    case 'damage':
      return 'IMPACTO CONFIRMADO';
    case 'attack':
      return 'DECLARAÇÃO DE ATAQUE';
    case 'win':
      return 'DUEL RESULT';
    case 'phase':
      return 'TURNO EM ANDAMENTO';
    case 'activation':
      return 'ATIVAÇÃO DE CARTA';
    case 'chain':
      return 'CORRENTE · NOVO ELO';
    default:
      return 'METADUEL · LIVE';
  }
}

function quantizePct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value * 20) * 5));
}

function computeLpCoords(boardEl: HTMLElement | null, selfDamage: boolean): { xPercent: number; yPercent: number } {
  const fallback = selfDamage ? { xPercent: 75, yPercent: 85 } : { xPercent: 75, yPercent: 10 };
  if (!boardEl) return fallback;
  const lpBlock = boardEl.querySelector<HTMLElement>(
    selfDamage ? '.own-bar .lp-block' : '.opponent-bar .lp-block',
  );
  if (!lpBlock) return fallback;
  const boardRect = boardEl.getBoundingClientRect();
  const lpRect = lpBlock.getBoundingClientRect();
  if (!boardRect.width || !boardRect.height || !lpRect.width || !lpRect.height) return fallback;
  const relX = (lpRect.left + lpRect.width / 2 - boardRect.left) / boardRect.width;
  const relY = (lpRect.top + lpRect.height / 2 - boardRect.top) / boardRect.height;
  return { xPercent: quantizePct(relX), yPercent: quantizePct(relY) };
}

interface DuelVisualOverlaysProps {
  boardRef: RefObject<HTMLDivElement | null>;
}

/**
 * Faixa de anúncios (`#duel-banner`) e números flutuantes de dano (`#duel-damage-floats`),
 * dirigidos por `duel:visual-event` e pela variação de LP / turno / fase do estado do duelo.
 */
export function DuelVisualOverlays({ boardRef }: DuelVisualOverlaysProps) {
  const duelState = useDuelStore((s) => s.duelState);
  const visualEvent = useDuelStore((s) => s.visualEvent);
  const lowFx = useDuelStore((s) => s.lowFx);

  const [banner, setBanner] = useState<BannerState | null>(null);
  const [floats, setFloats] = useState<DamageFloatItem[]>([]);

  const bannerTimerRef = useRef<number | null>(null);
  const floatTimersRef = useRef<Map<number, number>>(new Map());
  const floatSeqRef = useRef(0);
  const bannerSeqRef = useRef(0);
  const prevStateRef = useRef<DuelState | null>(null);
  const lowFxRef = useRef(lowFx);
  lowFxRef.current = lowFx;

  const clearAll = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    for (const timer of floatTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    floatTimersRef.current.clear();
    setBanner(null);
    setFloats([]);
  }, []);

  const showBanner = useCallback((title: string, subtitle: string, kind: BannerKind = 'start', duration = 1900, art: string | null = null) => {
    if (lowFxRef.current || (typeof document !== 'undefined' && document.hidden)) return;
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    bannerSeqRef.current += 1;
    setBanner({
      kicker: kickerForKind(kind),
      title,
      subtitle,
      kind,
      seq: bannerSeqRef.current,
      art,
    });
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setBanner(null);
    }, duration);
  }, []);

  const spawnDamageFloat = useCallback(
    (amount: number, selfDamage: boolean) => {
      if (lowFxRef.current || amount <= 0 || (typeof document !== 'undefined' && document.hidden)) return;
      const coords = computeLpCoords(boardRef.current, selfDamage);
      floatSeqRef.current += 1;
      const id = floatSeqRef.current;
      setFloats((prev) => [...prev, { id, amount, selfDamage, ...coords }]);
      const timer = window.setTimeout(() => {
        floatTimersRef.current.delete(id);
        setFloats((prev) => prev.filter((item) => item.id !== id));
      }, 1500);
      floatTimersRef.current.set(id, timer);
    },
    [boardRef],
  );

  // Limpa overlays ao ativar Modo Leve ou ocultar a aba
  useEffect(() => {
    if (lowFx) clearAll();
  }, [lowFx, clearAll]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) clearAll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearAll();
    };
  }, [clearAll]);

  // Reage a transições de estado (início, fim, variação de LP, turno, fase)
  useEffect(() => {
    const previous = prevStateRef.current;
    prevStateRef.current = duelState;
    if (!duelState) {
      clearAll();
      return;
    }

    if (!previous || Number(previous.duelId) !== Number(duelState.duelId)) {
      clearAll();
      if (duelState.status === 'active') {
        showBanner('DUELO INICIADO', 'Prepare sua estratégia', 'start', 2300);
      }
      return;
    }

    if (previous.status !== 'finished' && duelState.status === 'finished' && !hasLethalFinalField(duelState)) {
      if (!isExodiaWin(duelState)) {
        const won = Number(duelState.winnerId) === Number(duelState.viewerId);
        const title = duelState.winnerId == null ? 'EMPATE' : won ? 'VITÓRIA' : 'DERROTA';
        showBanner(
          title,
          formatDuelSystemText(duelState.finishReason || (won ? 'A arena é sua.' : 'Prepare-se para a revanche.'),Object.values(duelState.players).map(p=>({username:p.username,label:cachedPlayerLabel(p.username,p.id)}))),
          'win',
          4000,
        );
      }
      return;
    }

    // Clear old banners on lethal resolution, but continue processing final core movements.
    if (previous.status !== 'finished' && hasLethalFinalField(duelState)) clearAll();
    // Use exact core events, not the net change of LP. A cost is not damage.
    if(duelState.ocgVisual){
      if(duelState.ocgRevision!==previous.ocgRevision && Number(duelState.ocgRevision)===Number(previous.ocgRevision)+1 && !document.hidden){
        // Preserve the old damage float for actual damage only, never for costs.
        const lost=new Map<number,number>();
        for(const e of duelState.ocgVisual.events)if(e.kind==='lp'&&e.action==='damage'&&e.amount>0)lost.set(e.player,(lost.get(e.player)??0)+e.amount);
        for(const [seat,amount] of lost)spawnDamageFloat(amount,duelState.playerOrder[seat]===duelState.viewerId);
        if(!lowFxRef.current) pulseCoreMovements(boardRef.current,duelState.ocgVisual.events,duelState.playerOrder.indexOf(duelState.viewerId));
      }
      return;
    }
    const oldPlayers = previous.players ?? {};
    const newPlayers = duelState.players ?? {};
    // Troca de fase e de turno é anunciada pela faixa do DuelPhaseBanner, não por aqui.
    for (const [id, current] of Object.entries(newPlayers)) {
      const old = oldPlayers[id];
      if (!old) continue;
      const lostLp = Math.max(0, Number(old.lifePoints || 0) - Number(current.lifePoints || 0));
      if (lostLp > 0) {
        const selfDamage = Number(id) === Number(duelState.viewerId);
        spawnDamageFloat(lostLp, selfDamage);
        if (lostLp >= 1000 && !hasLethalFinalField(duelState)) {
          showBanner('DANO CRÍTICO', `−${lostLp.toLocaleString('pt-BR')} pontos de vida`, 'damage', 1350);
        }
      }
    }
  }, [duelState, clearAll, showBanner, spawnDamageFloat, boardRef]);

  // Reage a eventos visuais efêmeros (duel:visual-event)
  useEffect(() => {
    if (!visualEvent) return;
    const state = useDuelStore.getState().duelState;
    if (!state || state.status === 'finished' || Number(visualEvent.duelId) !== Number(state.duelId)) return;

    if (visualEvent.type === 'ATTACK') {
      const attackerPlayer = state.players[String(visualEvent.playerId)];
      const attackerCard =
        visualEvent.attackerSlot != null
          ? attackerPlayer?.field?.monsters?.[Number(visualEvent.attackerSlot)]
          : null;
      showBanner(
        'ATAQUE DECLARADO',
        visualEvent.cardName || attackerCard?.name || 'Ataque de monstro',
        'attack',
        1100,
      );
      return;
    }

    const meta = VISUAL_EVENT_META[visualEvent.type];
    if (!meta) return;
    const [kind, title] = meta;
    const actor = state.players[String(visualEvent.playerId)];
    const subtitle =
      kind === 'activation' || kind === 'chain'
        ? `${cachedPlayerLabel(actor?.username || 'Duelista',actor?.id)} ativou ${visualEvent.cardName || 'um efeito'}`
        : visualEvent.cardName || 'Energia arcana concentrada no campo';
    const isMonsterEffect =
      visualEvent.sourceZone === 'monster' ||
      visualEvent.sourceZone === 'trigger' ||
      visualEvent.type === 'TRIGGER_EFFECT_ACTIVATED';
    const duration = isMonsterEffect ? 1500 : kind === 'activation' || kind === 'chain' ? 1350 : 1200;
    const art = visualEvent.cardId ? `/api/deck-share-art/${Number(visualEvent.cardId)}` : null;
    showBanner(title, subtitle, kind, duration, art);
  }, [visualEvent, showBanner]);

  // Mesmo contêiner do legado: `.duel-fx-overlay` tem pointer-events:none, então a faixa e os
  // números de dano (que cobrem o tabuleiro inteiro) não engolem os cliques nas cartas.
  return (
    <div className="duel-fx-overlay" id="duel-fx-overlay">
      {banner?.art ? (
        <div key={banner.seq} className="md-fx-card-spotlight" data-kind={banner.kind} aria-hidden="true">
          <img src={banner.art} alt="" referrerPolicy="no-referrer" onError={(e) => { if (e.currentTarget.parentElement) e.currentTarget.parentElement.style.display = 'none'; }} />
        </div>
      ) : null}
      <div
        className={`duel-banner${banner ? ' show' : ''}`}
        id="duel-banner"
        data-kind={banner?.kind ?? 'start'}
        role="status"
        aria-live="polite"
      >
        <span id="duel-banner-kicker">{banner?.kicker ?? 'METADUEL · LIVE'}</span>
        <strong id="duel-banner-title">{banner?.title ?? ''}</strong>
        <small id="duel-banner-subtitle">{banner?.subtitle ?? ''}</small>
      </div>

      <div className="duel-damage-floats" id="duel-damage-floats" aria-hidden="true">
        {floats.map((item) => (
          <div
            key={item.id}
            className={`duel-damage-float${item.selfDamage ? ' self-damage' : ''} damage-x-${item.xPercent} damage-y-${item.yPercent}`}
          >
            −{item.amount.toLocaleString('pt-BR')} LP
          </div>
        ))}
      </div>
    </div>
  );
}
