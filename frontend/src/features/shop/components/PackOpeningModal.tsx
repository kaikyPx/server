import { BanlistBadge } from '@/components/shared/banlist/BanlistBadge';
import { useBanlistRules } from '@/components/shared/banlist/useBanlistRules';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBodyClass } from '@/lib/legacyStyles';
import type { OpenedPackCard, ShopPack } from '@/features/shop/services/shop.service';
import { useCardNames } from '@/components/shared/card-names/useCardNames';

export interface PackOpeningModalProps {
  open: boolean;
  sessionKey: number;
  pack: ShopPack | null;
  packName: string;
  quantity: number;
  cardsPerPack?: number;
  cards: OpenedPackCard[];
  dailyReward?: boolean;
  rewardSource?: 'daily' | 'mission' | 'mail';
  randomCards?: boolean;
  walletCoins?: number;
  walletTournamentChips?: number;
  isBuyingMore?: boolean;
  onBuyOneMore?: (pack: ShopPack) => void;
  onViewCollection?: () => void;
  onClose: () => void;
}

type RitualPhase = 'sealed' | 'opening' | 'bursting' | 'ready' | 'revealed' | 'summary';

const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super rara',
  'ultra rare': 'Ultra rara',
  'secret rare': 'Secreta',
  tournament_exclusive: 'Exclusiva de Torneio',
};

const CARD_BACK_URL = '/assets/cards/metaduel-card-back.svg';

function raritySlugOf(rarity?: string | null): string {
  return (
    String(rarity || 'common')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'common'
  );
}

function rarityLabelOf(rarity?: string | null): string {
  const key = String(rarity || 'common').toLowerCase();
  return RARITY_LABELS[key] || String(rarity || 'Comum');
}

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

interface PackCardTileProps {
  card: OpenedPackCard;
  index: number;
  revealed: boolean;
  banlistStatus?: string;
  autoRevealed?: boolean;
  spotlight?: boolean;
  imageFailed: boolean;
  onImageError: (index: number) => void;
  onActivate?: () => void;
}

function PackCardTile({
  card,
  index,
  revealed,
  banlistStatus,
  autoRevealed = false,
  spotlight = false,
  imageFailed,
  onImageError,
  onActivate,
}: PackCardTileProps) {
  const cardNames = useCardNames();
  const raritySlug = raritySlugOf(card.rarity);
  const rarityText = rarityLabelOf(card.rarity);
  const name = cardNames.name(card) || 'Carta misteriosa';
  const type = card.type || 'Carta';
  const hasImage = Boolean(card.imageUrl) && !imageFailed;

  const classNames = [
    'pack-opening-card',
    `rarity-frame-${raritySlug}`,
    revealed ? 'is-revealed' : '',
    autoRevealed ? 'is-auto-revealed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article
      className={classNames}
      data-pack-card-index={index}
      data-revealed={String(revealed)}
      tabIndex={0}
      role="button"
      data-pack-reveal-info={index}
      aria-label={
        revealed
          ? `${name} — ${rarityText}`
          : `Carta oculta: toque para revelar`
      }
      onClick={onActivate}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivate?.();
        }
      }}
    >
      <div className="pack-opening-card-inner">
        <div className="pack-opening-card-back" aria-hidden="true">
          <img src={CARD_BACK_URL} alt="" />
          <span>𓂀</span>
          <small>METADUEL</small>
        </div>
        <div className="pack-opening-card-front">
          <div className={`pack-opening-card-art${hasImage ? '' : ' image-missing'}`}>
            {card.imageUrl ? (
              <img
                className="pack-opening-art-image"
                src={card.imageUrl}
                alt={name}
                loading={spotlight ? 'eager' : 'lazy'}
                referrerPolicy="no-referrer"
                onError={() => onImageError(index)}
              />
            ) : (
              <span className="pack-opening-no-art">✧</span>
            )}
            {revealed ? <BanlistBadge status={banlistStatus} /> : null}
          </div>
          <span className="pack-opening-card-index">{String(index + 1).padStart(2, '0')}</span>
          <div className="pack-opening-card-copy">
            <span className={`rarity-badge rarity-${raritySlug}`}>{rarityText}</span>
            <strong>{name}</strong>
            <small>{type}</small>
          </div>
        </div>
      </div>
    </article>
  );
}

export function PackOpeningModal({
  open,
  sessionKey,
  pack,
  packName,
  quantity,
  cardsPerPack,
  cards,
  dailyReward = false,
  rewardSource = 'daily',
  randomCards = false,
  walletCoins = 0,
  walletTournamentChips = 0,
  isBuyingMore = false,
  onBuyOneMore,
  onViewCollection,
  onClose,
}: PackOpeningModalProps) {
  const cardNames = useCardNames();
  const banlistMap = useBanlistRules(open);
  useBodyClass('pack-opening-active', open);

  const groups = useMemo(() => {
    const qty = Math.max(1, Number(quantity || 1));
    const perPack = Number(cardsPerPack || pack?.cardsPerPack || 0);
    const valid =
      Number.isSafeInteger(perPack) && perPack > 0 && cards.length === perPack * qty;
    if (valid) {
      return Array.from({ length: qty }, (_, idx) => ({
        start: idx * perPack,
        end: (idx + 1) * perPack,
      }));
    }
    return [{ start: 0, end: cards.length }];
  }, [cards.length, cardsPerPack, pack?.cardsPerPack, quantity]);

  const [phase, setPhase] = useState<RitualPhase>('sealed');
  const [groupIndex, setGroupIndex] = useState(0);
  const [cardIndex, setCardIndex] = useState(-1);
  const [autoRevealed, setAutoRevealed] = useState(false);
  const [revealedCount, setRevealedCount] = useState(0);
  const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());
  const [packCoverFailed, setPackCoverFailed] = useState(false);

  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  const startOpeningGroup = useCallback(
    (targetGroupIndex: number, expectedRunId: number) => {
      const targetGroup = groups[targetGroupIndex];
      if (!targetGroup || targetGroup.end <= targetGroup.start) {
        setPhase('summary');
        setRevealedCount(cards.length);
        return;
      }

      const reduced = isReducedMotionPreferred();
      setPhase('opening');

      schedule(() => {
        if (runIdRef.current !== expectedRunId) return;
        setPhase('bursting');

        schedule(() => {
          if (runIdRef.current !== expectedRunId) return;
          setCardIndex(targetGroup.start);
          setAutoRevealed(false);
          setPhase('ready');
        }, reduced ? 25 : 570);
      }, reduced ? 25 : 900);
    },
    [cards.length, groups, schedule],
  );

  // Reinicia a cerimônia toda vez que o modal abre ou uma nova compra chega.
  useEffect(() => {
    clearTimers();
    runIdRef.current += 1;
    const currentRunId = runIdRef.current;

    if (!open) return;

    setFailedImages(new Set());
    setPackCoverFailed(false);
    setGroupIndex(0);
    setCardIndex(-1);
    setAutoRevealed(false);

    if (!cards.length) {
      setRevealedCount(0);
      setPhase('summary');
      return;
    }

    setRevealedCount(0);
    if (randomCards) {
      setCardIndex(0);
      setPhase('ready');
      return;
    }
    setPhase('sealed');

    // Compra confirmada: inicia automaticamente o rompimento do lacre (como no legado 0.16.159).
    schedule(() => {
      if (runIdRef.current !== currentRunId) return;
      startOpeningGroup(0, currentRunId);
    }, 80);

    return () => {
      clearTimers();
    };
  }, [open, sessionKey, cards.length, clearTimers, schedule, startOpeningGroup, randomCards]);

  const goToSummary = useCallback(() => {
    clearTimers();
    runIdRef.current += 1;
    setRevealedCount(cards.length);
    setPhase('summary');
  }, [cards.length, clearTimers]);

  const handleAdvance = useCallback(() => {
    if (phase === 'summary' || phase === 'opening' || phase === 'bursting') return;
    const currentGroup = groups[groupIndex];
    if (!currentGroup) {
      goToSummary();
      return;
    }

    if (phase === 'sealed') {
      clearTimers();
      runIdRef.current += 1;
      startOpeningGroup(groupIndex, runIdRef.current);
      return;
    }

    if (phase === 'ready') {
      setAutoRevealed(false);
      setPhase('revealed');
      setRevealedCount((prev) => Math.max(prev, cardIndex + 1));
      return;
    }

    if (phase === 'revealed') {
      if (cardIndex + 1 < currentGroup.end) {
        const nextCard = cardIndex + 1;
        setCardIndex(nextCard);
        setAutoRevealed(!randomCards);
        setPhase(randomCards ? 'ready' : 'revealed');
        if (!randomCards) setRevealedCount((prev) => Math.max(prev, nextCard + 1));
      } else if (groupIndex + 1 < groups.length) {
        const nextGroup = groupIndex + 1;
        clearTimers();
        runIdRef.current += 1;
        const nextRunId = runIdRef.current;
        setGroupIndex(nextGroup);
        setCardIndex(-1);
        setAutoRevealed(false);
        setPhase('sealed');
        schedule(() => {
          if (runIdRef.current !== nextRunId) return;
          startOpeningGroup(nextGroup, nextRunId);
        }, 130);
      } else {
        goToSummary();
      }
    }
  }, [
    cardIndex,
    clearTimers,
    goToSummary,
    groupIndex,
    groups,
    phase,
    schedule,
    startOpeningGroup,
    randomCards,
  ]);

  // Fechar com Escape apenas quando o resumo final estiver completo (igual ao legado).
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && phase === 'summary') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, phase, onClose]);

  const handleImageError = useCallback((idx: number) => {
    setFailedImages((prev) => {
      if (prev.has(idx)) return prev;
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  }, []);

  if (!open) return null;

  const isSummary = phase === 'summary';
  const isAnimatingSeal = phase === 'opening' || phase === 'bursting';
  const currentGroup = groups[groupIndex] ?? { start: 0, end: cards.length };
  const currentGroupSize = Math.max(0, currentGroup.end - currentGroup.start);
  const currentCardPosition =
    cardIndex >= currentGroup.start ? cardIndex - currentGroup.start + 1 : 0;
  const activeCard = cardIndex >= 0 && cardIndex < cards.length ? cards[cardIndex] : null;
  const groupDone = cardIndex >= 0 && cardIndex + 1 >= currentGroup.end;

  const basePackName = packName || pack?.name || 'MetaDuel';
  const coverUrl =
    !packCoverFailed && pack?.coverImage ? pack.coverImage : CARD_BACK_URL;

  const stageClass =
    phase === 'summary'
      ? 'pack-opening-stage is-revealing is-complete is-summary'
      : phase === 'opening'
        ? 'pack-opening-stage is-sealed is-opening'
        : phase === 'bursting'
          ? 'pack-opening-stage is-sealed is-bursting'
          : phase === 'sealed'
            ? 'pack-opening-stage is-sealed'
            : 'pack-opening-stage is-revealing';

  const titleText = isSummary
    ? 'Todas as cartas recebidas!'
    : dailyReward
      ? `${basePackName} · ${rewardSource === 'mission' ? 'Recompensa de missão' : rewardSource === 'mail' ? 'Presente do correio' : 'Presente diário'}`
      : `${basePackName} · Booster ${groupIndex + 1}/${groups.length}`;

  const subtitleText = isSummary
    ? 'Confira todas as recompensas desta abertura. Elas já estão na sua coleção.'
    : randomCards ? `${cards.length} cartas recebidas · toque em cada carta para revelar.`
    : `${cards.length} cartas recebidas · a primeira carta de cada booster vira; as demais surgem reveladas.`;

  const packPositionText = randomCards ? 'Cartas aleatórias' : isSummary
    ? `${groups.length} ${groups.length === 1 ? 'booster aberto' : 'boosters abertos'}`
    : `Booster ${groupIndex + 1} de ${groups.length}`;

  const cardPositionText = isSummary
    ? `${cards.length} cartas reveladas`
    : cardPositionLabel(phase, currentCardPosition, currentGroupSize);

  const statusText = (() => {
    if (isSummary) {
      return `${cards.length} de ${cards.length} cartas reveladas. Suas cartas já estão salvas na coleção.`;
    }
    if (phase === 'opening') return 'O lacre do booster está se rompendo…';
    if (phase === 'bursting') return 'As cartas estão surgindo!';
    if (phase === 'sealed') return 'Toque em Abrir booster para romper o lacre.';
    if (phase === 'ready') {
      return randomCards ? 'Toque na carta para revelar seu prêmio.' : `Primeira carta do booster ${groupIndex + 1}: toque para revelar.`;
    }
    return `${(activeCard ? cardNames.name(activeCard) : '') || 'Carta'} · ${rarityLabelOf(activeCard?.rarity)}`;
  })();

  const stepButtonLabel = (() => {
    if (phase === 'sealed' || isAnimatingSeal) {
      return `Abrir booster ${groupIndex + 1} de ${groups.length}`;
    }
    if (phase === 'ready') return randomCards ? 'Revelar carta' : 'Revelar primeira carta';
    if (!groupDone) return 'Próxima carta';
    if (groupIndex + 1 < groups.length) return 'Próximo booster';
    return 'Ver todas as cartas';
  })();

  // Configuração do botão "Comprar mais 1" no resumo final
  const usesTournamentChips = pack?.priceCurrency === 'tournament_chips';
  const currencyLabel = usesTournamentChips ? 'Chips de Torneio' : 'Ouro';
  const unitPrice = usesTournamentChips
    ? Number(pack?.priceTournamentChips ?? 0)
    : Number(pack?.priceCoins ?? 0);
  const balance = usesTournamentChips ? Number(walletTournamentChips) : Number(walletCoins);
  const canAffordAnother =
    !dailyReward &&
    Boolean(pack && onBuyOneMore) &&
    Number.isFinite(unitPrice) &&
    unitPrice > 0 &&
    Number.isFinite(balance) &&
    balance >= unitPrice;

  const secureNoteText = !isSummary
    ? dailyReward
      ? 'Recompensa confirmada · todas as cartas já estão na sua coleção.'
      : 'Compra confirmada · todas as cartas já estão na sua coleção.'
    : dailyReward
      ? 'Recompensa gratuita · cartas registradas na sua coleção · nenhuma moeda foi descontada.'
      : canAffordAnother
        ? 'Recompensas registradas na coleção · você pode comprar mais um booster.'
        : `Recompensas registradas na coleção · saldo insuficiente em ${currencyLabel} para outra compra.`;

  const modalNode = (
    <div
      className="pack-opening-backdrop"
      id="pack-opening-modal"
      role="dialog"
      aria-modal="true"
      aria-hidden="false"
      aria-labelledby="pack-opening-title"
      aria-describedby="pack-opening-status"
      data-complete={String(isSummary)}
      data-pack-id={pack ? String(pack.id) : ''}
      data-source={dailyReward ? rewardSource : 'shop'}
      data-pack-phase={phase}
      onClick={(e) => {
        if (e.target === e.currentTarget && isSummary) {
          onClose();
        }
      }}
    >
      <section className="pack-opening-shell">
        <button
          type="button"
          className="pack-opening-close"
          id="pack-opening-close"
          aria-label="Fechar abertura do booster"
          disabled={!isSummary}
          onClick={onClose}
        >
          ×
        </button>

        <header className="pack-opening-heading">
          <span className="pack-opening-kicker">
            <i /> METADUEL · RITUAL DE REVELAÇÃO
          </span>
          <h2 id="pack-opening-title">{titleText}</h2>
          <p id="pack-opening-subtitle">{subtitleText}</p>
        </header>

        <div className="pack-opening-positions">
          <strong id="pack-opening-pack-position">{packPositionText}</strong>
          <span id="pack-opening-card-position">{cardPositionText}</span>
        </div>

        <div className={stageClass} id="pack-opening-stage">
          <div className="pack-opening-aura" aria-hidden="true" />
          <div className="pack-opening-sigil" aria-hidden="true">
            𓂀
          </div>
          <div className="pack-opening-flare" aria-hidden="true" />

          {!randomCards ? <div
            className="pack-opening-pack-replica"
            id="pack-opening-pack-replica"
            role="button"
            tabIndex={phase === 'sealed' ? 0 : -1}
            aria-label={`Booster fechado: ${basePackName}`}
            onClick={() => {
              if (phase === 'sealed') handleAdvance();
            }}
            onKeyDown={(e) => {
              if (phase === 'sealed' && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                handleAdvance();
              }
            }}
          >
            <div className="pack-opening-pack-shell">
              <img
                id="pack-opening-pack-image"
                src={coverUrl}
                alt={`Booster fechado: ${basePackName}`}
                referrerPolicy="no-referrer"
                onError={() => setPackCoverFailed(true)}
              />
              <span className="pack-opening-pack-glow" />
              <span className="pack-opening-pack-emblem">
                META
                <br />
                <strong>DUEL</strong>
                <small>SEALED BOOSTER</small>
              </span>
              <span className="pack-opening-pack-seal">✦</span>
            </div>
          </div> : null}

          <div
            className="pack-opening-focus"
            id="pack-opening-focus"
            aria-label="Carta em destaque"
          >
            {!isSummary && activeCard && (phase === 'ready' || phase === 'revealed') ? (
              <PackCardTile
                key={`focus-${sessionKey}-${groupIndex}-${cardIndex}`}
                card={activeCard}
                banlistStatus={banlistMap.get(activeCard.id)?.status}
                index={cardIndex}
                revealed={phase === 'revealed'}
                autoRevealed={phase === 'revealed' && autoRevealed}
                spotlight
                imageFailed={failedImages.has(cardIndex)}
                onImageError={handleImageError}
                onActivate={handleAdvance}
              />
            ) : null}
          </div>

          <div className="pack-opening-gallery-heading">
            Resumo da abertura{' '}
            <strong id="pack-opening-count">
              {revealedCount} / {cards.length}
            </strong>
          </div>

          <div
            className="pack-opening-cards"
            id="pack-opening-cards"
            aria-hidden={!isSummary}
            aria-label="Todas as cartas reveladas."
          >
            {isSummary
              ? cards.map((card, idx) => (
                  <PackCardTile
                    key={`summary-${sessionKey}-${card.id}-${idx}`}
                    card={card}
                    banlistStatus={banlistMap.get(card.id)?.status}
                    index={idx}
                    revealed
                    imageFailed={failedImages.has(idx)}
                    onImageError={handleImageError}
                  />
                ))
              : null}
          </div>
        </div>

        <p className="pack-opening-status" id="pack-opening-status" aria-live="polite">
          {statusText}
        </p>

        <progress
          className="pack-opening-progress"
          id="pack-opening-progress"
          value={revealedCount}
          max={Math.max(1, cards.length)}
          aria-label="Progresso da revelação das cartas"
        />

        <div className="pack-opening-footer">
          <span className="pack-opening-secure-note" id="pack-opening-secure-note">
            {secureNoteText}
          </span>
          <div className="pack-opening-actions">
            {!isSummary ? (
              <>
                <button
                  type="button"
                  className="btn btn-outline"
                  id="pack-opening-reveal-all"
                  disabled={isAnimatingSeal}
                  onClick={handleAdvance}
                >
                  {stepButtonLabel}
                </button>
                <button
                  type="button"
                  className="btn btn-outline pack-opening-skip"
                  id="pack-opening-skip"
                  aria-label="Pular a animação e mostrar todas as cartas recebidas"
                  onClick={goToSummary}
                >
                  Pular abertura
                </button>
              </>
            ) : null}

            {isSummary && onViewCollection ? (
              <button
                type="button"
                className="btn btn-outline"
                id="pack-opening-view-collection"
                onClick={() => {
                  onClose();
                  onViewCollection();
                }}
              >
                Ver coleção
              </button>
            ) : null}

            <button
              type="button"
              className="btn btn-primary"
              id="pack-opening-close-footer"
              disabled={
                !isSummary ||
                isBuyingMore ||
                (!dailyReward && Boolean(pack && onBuyOneMore) && !canAffordAnother)
              }
              onClick={() => {
                if (!isSummary) return;
                if (dailyReward || !pack || !onBuyOneMore) {
                  onClose();
                  return;
                }
                onBuyOneMore(pack);
              }}
            >
              {dailyReward || !pack || !onBuyOneMore
                ? 'Concluir abertura'
                : isBuyingMore
                  ? 'Abrindo…'
                  : 'Comprar mais 1'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}

function cardPositionLabel(phase: RitualPhase, position: number, groupSize: number): string {
  if (phase === 'ready' || phase === 'revealed') {
    return `Carta ${position} de ${groupSize}`;
  }
  return `0 de ${groupSize} cartas`;
}
