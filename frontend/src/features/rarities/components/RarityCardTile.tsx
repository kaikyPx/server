import { useEffect, useState } from 'react';
import {
  RARITY_LABEL_MAP,
  RARITY_OPTIONS,
  type CardRarity,
  type RarityCardItem,
} from '@/features/rarities/types/rarity.types';

const RARITY_CLASS_MAP: Record<CardRarity, string> = {
  common: 'rare-common',
  rare: 'rare-rare',
  'super rare': 'rare-super',
  'ultra rare': 'rare-ultra',
  'secret rare': 'rare-secret',
};

interface RarityCardTileProps {
  card: RarityCardItem;
  selected: boolean;
  busy: boolean;
  onToggleSelect: (id: number, checked: boolean) => void;
  onSave: (card: RarityCardItem, rarity: CardRarity) => void;
  onRestore: (card: RarityCardItem) => void;
}

export function RarityCardTile({
  card,
  selected,
  busy,
  onToggleSelect,
  onSave,
  onRestore,
}: RarityCardTileProps) {
  const [draftRarity, setDraftRarity] = useState<CardRarity>(card.rarity);

  useEffect(() => {
    setDraftRarity(card.rarity);
  }, [card.rarity]);

  return (
    <article className={`card${card.customized ? ' customized' : ''}`}>
      <div className="card-header">
        <input
          type="checkbox"
          value={String(card.id)}
          checked={selected}
          aria-label={`Selecionar ${card.name}`}
          onChange={(e) => onToggleSelect(card.id, e.target.checked)}
        />
        <img
          src={card.imageUrl || '/assets/metaduel-emblem.svg'}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        <div className="identity">
          <strong>{card.name}</strong>
          <small>
            ID {card.id} · {card.type || 'Carta'}
          </small>
          <span className={`badge ${RARITY_CLASS_MAP[card.rarity] || 'rare-common'}`}>
            {RARITY_LABEL_MAP[card.rarity] || card.rarity}
          </span>
        </div>
      </div>

      <div className="card-actions">
        <label>
          RARIDADE
          <select
            value={draftRarity}
            disabled={busy}
            onChange={(e) => setDraftRarity(e.target.value as CardRarity)}
          >
            {RARITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="save"
          disabled={busy}
          onClick={() => onSave(card, draftRarity)}
        >
          Salvar
        </button>
        <button
          type="button"
          className="restore"
          disabled={busy || !card.customized}
          onClick={() => onRestore(card)}
        >
          Restaurar
        </button>
      </div>

      <small className="note">
        {card.customized
          ? 'Personalizada · clique Restaurar para reverter'
          : `Original: ${RARITY_LABEL_MAP[card.defaultRarity] || 'Comum'}`}
      </small>
    </article>
  );
}
