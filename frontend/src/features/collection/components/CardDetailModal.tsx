import { BanlistBadge } from '@/components/shared/banlist/BanlistBadge';
import { useBanlistRules } from '@/components/shared/banlist/useBanlistRules';
import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { buySingleCard } from '@/features/shop/services/shop.service';
import type { GameCardItem } from '@/features/collection/services/collection.service';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { useSingleCardPrice } from '@/features/shop/hooks/useSingleCardPrice';

const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super rara',
  'ultra rare': 'Ultra rara',
  'secret rare': 'Secreta',
  tournament_exclusive: 'Exclusiva de Torneio',
};

interface CardDetailModalProps {
  card: GameCardItem | null;
  onClose: () => void;
  elevated?: boolean;
  collectionVariant?: boolean;
  onAddToDeck?: (card: GameCardItem) => void;
  onRemoveFromDeck?: (card: GameCardItem) => void;
}

export function CardDetailModal({
  card,
  onClose,
  elevated = false,
  collectionVariant = false,
  onAddToDeck,
  onRemoveFromDeck,
}: CardDetailModalProps) {
  const qc = useQueryClient();
  const cardNames = useCardNames();
  const banlistMap = useBanlistRules(Boolean(card));
  const canBuyDirect = Boolean(card) && String(card?.rarity || 'common').toLowerCase() !== 'tournament_exclusive';
  const price = useSingleCardPrice(card?.id, canBuyDirect);

  const buyMutation = useMutation({
    mutationFn: ({ cardId, currency }: { cardId: number; currency: 'gold' | 'diamonds' }) =>
      buySingleCard(cardId, 1, currency),
    onSuccess: async (res) => {
      const msg = res.message || 'Carta adicionada à sua coleção!';
      toast({ title: 'Carta adquirida!', description: msg, variant: 'success' });
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
        qc.invalidateQueries({ queryKey: queryKeys.collection.mine }),
      ]);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível concluir a compra.';
      toast({ title: 'Erro na compra', description: msg, variant: 'destructive' });
    },
  });
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const isMonster = String(card.type || '').toLowerCase().includes('monster');
  const tags = [card.type, card.attribute, card.race, card.archetype].filter(Boolean) as string[];
  const rarityKey = String(card.rarity || 'common').toLowerCase();
  const raritySlug = rarityKey.replace(/[^a-z0-9_-]+/g, '-');
  const stats: Array<[string, string | number]> = [];
  if (isMonster) {
    stats.push(['ATK', card.atk ?? '—'], ['DEF', card.def ?? '—']);
    if (card.level != null) stats.push(['NÍVEL', card.level]);
  }
  if (card.attribute) stats.push(['ATRIBUTO', card.attribute]);
  if (card.race) stats.push(['TIPO', card.race]);

  return (
    <div
      className={`modal-backdrop card-details-backdrop${collectionVariant ? ' collection-card-details' : ''}${elevated ? ' deck-details-elevated' : ''}`}
      id="card-details-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="details-name"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <article className="card-details-modal panel">
        <button
          type="button"
          className="modal-close"
          id="close-card-details"
          aria-label="Fechar detalhes"
          onClick={onClose}
        >
          ×
        </button>

        <div className="card-detail-art">
          <img
            id="details-image"
            src={card.imageUrl || '/assets/metaduel-emblem.svg'}
            alt={cardNames.name(card)}
            referrerPolicy="no-referrer"
          />
          <BanlistBadge status={banlistMap.get(card.id)?.status} />
        </div>

        <div className="card-detail-copy">
          <div className="eyebrow">
            <span className="eyebrow-line" /> CARD ARCHIVE / DOSSIÊ
          </div>
          <h2 id="details-name">{cardNames.name(card)}</h2>

          <div className="card-detail-tags" id="details-tags">
            {tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>

          {collectionVariant && card.quantity != null ? (
            <div className="collection-details-meta" id="details-collection-meta" aria-live="polite">
              <span className={`collection-detail-rarity rarity-${raritySlug}`}>
                {RARITY_LABELS[rarityKey] || card.rarity || 'Comum'}
              </span>
              <span className="collection-detail-owned">
                <strong>×{card.quantity}</strong> cópia(s) no seu acervo
              </span>
              <span className="collection-detail-seal">𓋹 VARIANTE REGISTRADA</span>
            </div>
          ) : null}

          <div className="card-detail-stats" id="details-stats">
            {stats.map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>

          <div className="card-detail-divider" />

          <p className="card-detail-description" id="details-description">
            {cardNames.description(card) || 'Esta carta não possui descrição cadastrada.'}
          </p>

          <div className="card-detail-identifiers" id="details-identifiers">
            <span>
              ID <strong>{card.id}</strong>
            </span>
            {card.frameType ? (
              <span>
                Frame <strong>{card.frameType}</strong>
              </span>
            ) : null}
          </div>

          <div className="card-detail-actions">
            {onAddToDeck ? (
              <button
                type="button"
                className="btn btn-primary"
                id="details-add-card"
                onClick={() => onAddToDeck(card)}
              >
                + Adicionar ao deck
              </button>
            ) : null}
            {onRemoveFromDeck ? (
              <button
                type="button"
                className="btn btn-outline"
                id="details-remove-card"
                onClick={() => onRemoveFromDeck(card)}
              >
                − Remover do deck
              </button>
            ) : null}
            {canBuyDirect ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  id="details-buy-gold"
                  disabled={buyMutation.isPending || price.gold === null}
                  onClick={() => buyMutation.mutate({ cardId: card.id, currency: 'gold' })}
                >
                  {price.gold !== null
                    ? `◈ Comprar (${price.gold.toLocaleString('pt-BR')} Ouro)`
                    : price.isLoading
                      ? 'Carregando preço em Ouro…'
                      : '◈ Preço indisponível'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  id="details-buy-diamonds"
                  disabled={buyMutation.isPending || price.diamonds === null}
                  onClick={() => buyMutation.mutate({ cardId: card.id, currency: 'diamonds' })}
                >
                  {price.diamonds !== null
                    ? `◆ Comprar (${price.diamonds.toLocaleString('pt-BR')} Diamantes)`
                    : price.isLoading
                      ? 'Carregando preço em Diamantes…'
                      : '◆ Preço indisponível'}
                </button>
              </div>
            ) : null}
            {canBuyDirect && price.error ? (
              <p className="text-xs mt-1" role="status">
                Preço indisponível: {price.error}
              </p>
            ) : null}
          </div>
        </div>
      </article>
    </div>
  );
}
