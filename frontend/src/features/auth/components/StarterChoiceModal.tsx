import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { useBodyClass } from '@/lib/legacyStyles';
import {
  chooseStarterDeck,
  fetchStarterOptions,
  type StarterCardSection,
  type StarterOption,
} from '@/features/auth/services/starter.service';

const SECTION_LABELS: Record<StarterCardSection, string> = {
  main: 'Main Deck',
  extra: 'Extra Deck',
  side: 'Side Deck',
};
const FALLBACK_ART = '/assets/metaduel-emblem.svg';

function safeArt(url: string | null | undefined): string {
  return /^(?:https?:\/\/|\/(?:assets|uploads)\/)/i.test(String(url || '')) ? String(url) : FALLBACK_ART;
}

interface StarterChoiceModalProps {
  /** `pending` de GET /api/auth/starter-choice/status. */
  open: boolean;
}

/**
 * Porte do starter-choice-modal-01642 do legado: a conta já existe e precisa
 * escolher um dos três decks iniciais antes de jogar. Não fecha no Escape nem
 * no clique fora; a escolha é gravada uma única vez pelo servidor.
 */
export function StarterChoiceModal({ open }: StarterChoiceModalProps) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);
  const [details, setDetails] = useState<StarterOption | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useBodyClass('md-starter-choice-open', open);

  const optionsQuery = useQuery({
    queryKey: ['auth', 'starter-options'],
    queryFn: fetchStarterOptions,
    enabled: open,
    staleTime: 0,
    retry: false,
  });
  const options = optionsQuery.data ?? [];
  const loadError =
    optionsQuery.error?.message ||
    (optionsQuery.isSuccess && options.length !== 3
      ? 'Os três decks iniciais ainda não estão disponíveis.'
      : null);
  const active = options.find((deck) => deck.slot === selected && deck.available) ?? null;

  useEffect(() => {
    if (open) headingRef.current?.focus();
  }, [open]);

  const chooseMutation = useMutation({
    mutationFn: (slot: number) => chooseStarterDeck(slot),
    onMutate: () => setMessage({ text: 'Preparando sua coleção…', error: false }),
    onSuccess: async () => {
      setMessage(null);
      qc.setQueryData(queryKeys.auth.starterStatus, { pending: false });
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.decks.mine }),
        qc.invalidateQueries({ queryKey: queryKeys.collection.mine }),
      ]);
      toast({
        title: 'Deck inicial recebido!',
        description: 'Ele já está disponível no seu Deckbuild.',
        variant: 'success',
        durationMs: 5200,
      });
    },
    onError: async (error) => {
      setMessage({ text: error instanceof Error ? error.message : 'Não foi possível escolher o deck.', error: true });
      // Escolha concluída em outra sessão: sincroniza o status com o servidor.
      if (error instanceof ApiError && error.status === 409) {
        await qc.invalidateQueries({ queryKey: queryKeys.auth.starterStatus });
      }
    },
  });

  if (!open) return null;

  const submitting = chooseMutation.isPending;
  const confirmLabel = submitting
    ? 'Entregando suas cartas…'
    : active
      ? `Confirmar ${active.name} ↗`
      : 'Selecione um deck para começar';

  const pick = (slot: number) => {
    setSelected(slot);
    setMessage(null);
  };

  return (
    <div
      className="md-starter-onboard-backdrop"
      id="md-starter-onboard"
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-starter-onboard-title"
      aria-describedby="md-starter-onboard-subtitle"
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.preventDefault();
      }}
    >
      <section className="md-starter-onboard-panel" aria-label="Escolha seu primeiro deck">
        <div className="md-starter-onboard-heading">
          <span className="md-starter-onboard-kicker">◆ INÍCIO DA SUA JORNADA</span>
          <h2 id="md-starter-onboard-title" ref={headingRef} tabIndex={-1}>
            Escolha seu <span>primeiro deck</span>
          </h2>
          <p id="md-starter-onboard-subtitle">
            Sua conta já está criada! Veja as cartas dos três decks e escolha qual deseja receber
            gratuitamente.
          </p>
        </div>

        <div id="md-starter-onboard-content" className="md-starter-picker">
          {optionsQuery.isPending ? (
            <p className="md-starter-loading">Carregando os três decks iniciais…</p>
          ) : loadError ? (
            <p className="md-starter-load-error">
              {loadError}{' '}
              <button type="button" data-retry-starter onClick={() => void optionsQuery.refetch()}>
                Recarregar os decks
              </button>
            </p>
          ) : (
            <>
              <div className="md-starter-intro">
                <strong>TRÊS CAMINHOS, UMA ESCOLHA</strong>
                <span>Confira as cartas antes de escolher. Você receberá somente um deck inicial.</span>
              </div>
              <div className="md-starter-options">
                {options.map((deck, index) => {
                  const isSelected = selected === deck.slot;
                  return (
                    <article
                      key={deck.slot}
                      className={`md-starter-option${isSelected ? ' is-selected' : ''}${deck.available ? '' : ' is-disabled'}`}
                    >
                      <img
                        src={safeArt(deck.coverImageUrl)}
                        alt={`Capa do deck ${deck.name}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                      <div className="md-starter-option-body">
                        <span className="md-starter-option-num">OPÇÃO {index + 1}</span>
                        <strong>{deck.name}</strong>
                        <small>{deck.description}</small>
                        <em>{Number(deck.total || 0)} cartas</em>
                        <button type="button" data-view-starter={deck.slot} onClick={() => setDetails(deck)}>
                          Ver cartas
                        </button>
                        <label className="md-starter-radio">
                          <input
                            type="radio"
                            name="md-starter-onboarding-slot"
                            value={deck.slot}
                            checked={isSelected}
                            disabled={!deck.available || submitting}
                            onChange={() => pick(deck.slot)}
                          />{' '}
                          {isSelected ? 'Selecionado' : 'Escolher deck'}
                        </label>
                      </div>
                    </article>
                  );
                })}
              </div>
              <p className="md-starter-note">
                Seu deck será criado no Deckbuild e as cartas serão adicionadas à sua coleção após
                confirmar.
              </p>
            </>
          )}
        </div>

        <div className="md-starter-onboard-actions">
          <p
            id="md-starter-onboard-message"
            role="status"
            aria-live="polite"
            className={message?.error ? 'is-error' : undefined}
          >
            {message?.text ??
              (loadError ? 'A conta está segura. A escolha poderá ser retomada sem criar outra conta.' : '')}
          </p>
          <button
            type="button"
            id="md-starter-onboard-confirm"
            className="md-starter-confirm"
            ref={confirmRef}
            disabled={submitting || !active}
            onClick={() => active && chooseMutation.mutate(active.slot)}
          >
            {confirmLabel}
          </button>
        </div>
      </section>

      {details ? (
        <StarterDeckDetails
          deck={details}
          onClose={() => setDetails(null)}
          onChoose={() => {
            pick(details.slot);
            setDetails(null);
            confirmRef.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

interface StarterDeckDetailsProps {
  deck: StarterOption;
  onClose: () => void;
  onChoose: () => void;
}

function StarterDeckDetails({ deck, onClose, onChoose }: StarterDeckDetailsProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="md-starter-dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <article className="md-starter-dialog" role="dialog" aria-modal="true" aria-labelledby="md-starter-details-title">
        <header className="md-starter-dialog-head">
          <div>
            <small>CONHEÇA SEU BARALHO</small>
            <h3 id="md-starter-details-title">{deck.name}</h3>
            <p>{deck.description}</p>
          </div>
          <button
            ref={closeRef}
            className="md-starter-dialog-close"
            type="button"
            aria-label="Fechar visualização"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        {(['main', 'extra', 'side'] as const).map((section) => {
          const cards = (deck.cards || []).filter((card) => card.section === section);
          if (!cards.length) return null;
          const count = cards.reduce((sum, card) => sum + Number(card.quantity || 0), 0);
          return (
            <section key={section}>
              <h4>
                {SECTION_LABELS[section]} · {count} cartas
              </h4>
              <div className="md-starter-card-catalog">
                {cards.map((card) => (
                  <article key={`${section}-${card.cardId}`} className="md-starter-card">
                    <img src={safeArt(card.imageUrl)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    <span>
                      {card.name} <small>×{Number(card.quantity)}</small>
                    </span>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
        <button type="button" className="md-starter-confirm" disabled={!deck.available} onClick={onChoose}>
          Escolher este deck
        </button>
      </article>
    </div>
  );
}
