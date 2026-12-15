import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useEffect, useState } from 'react';
import type {
  DuelCard,
  DuelPlayerState,
  DuelState,
} from '@/features/duel/types/duel.types';
import {
  EGYPTIAN_GOD_IDS,
  canChainRespond,
  canFinalPhaseActivate,
  effectFor,
  isNormalSummonable,
  requiredTributes,
  type ChainSource,
  type EffectIndex,
} from '@/features/duel/utils/duelRules';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { CardArt, DecisionShell, WaitNotice } from '@/features/duel/components/decision/DecisionShell';
import { DUEL_ACTION_ICONS, DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';

type SendAction = (action: Record<string, unknown>) => void;

interface PanelProps {
  view: DuelState;
  me: DuelPlayerState;
  effects: EffectIndex;
  onAction: SendAction;
}

function ActivationOption({
  card,
  ownerLabel,
  onActivate,
}: {
  card: DuelCard;
  ownerLabel: string;
  onActivate: () => void;
}) {
  const cardNames = useCardNames();
  return (
    <article className="activation-option chain-response-option">
      <div className="activation-option-art">
        <CardArt card={card} />
      </div>
      <div className="activation-option-copy chain-response-label">
        <small className="card-choice-owner">{ownerLabel}</small>
        <strong>{cardNames.name(card) || 'Carta colocada'}</strong>
      </div>
      <button type="button" className="btn btn-primary activation-option-button" onClick={onActivate}>
        Ativar
      </button>
    </article>
  );
}

const SOURCE_LABEL: Record<ChainSource, string> = {
  hand: 'SUA MÃO',
  spell: 'SUA ZONA DE MAGIAS/ARMADILHAS',
  monster: 'SEU CAMPO',
};

function collectOptions(
  me: DuelPlayerState,
  accept: (card: DuelCard, source: ChainSource) => boolean,
) {
  const options: Array<{ card: DuelCard; source: ChainSource; index: number }> = [];
  me.hand.forEach((card, index) => {
    if (accept(card, 'hand')) options.push({ card, source: 'hand', index });
  });
  me.field.spells.forEach((card, index) => {
    if (card && accept(card, 'spell')) options.push({ card, source: 'spell', index });
  });
  me.field.monsters.forEach((card, index) => {
    if (card && accept(card, 'monster')) options.push({ card, source: 'monster', index });
  });
  return options;
}

const sourceRef = (source: ChainSource, index: number) =>
  source === 'hand' ? { source, handIndex: index } : { source, slot: index };

/** Janela da corrente: CHAIN_ACTIVATE / CHAIN_PASS (legado: renderActivationWindow). */
export function ChainWindow({ view, me, effects, onAction }: PanelProps) {
  const cardNames = useCardNames();
  const [minimized, setMinimized] = useState(false);
  const chain = view.chain;
  if (!chain) return null;
  const ownsPriority = Number(chain.priorityPlayerId) === Number(view.viewerId);
  const priorityPlayer = view.players[String(chain.priorityPlayerId)];
  const options = ownsPriority
    ? collectOptions(me, (card, source) => canChainRespond(card, source, chain, view, me, effectFor(effects, card)))
    : [];

  if (!ownsPriority) {
    return (
      <WaitNotice>
        <strong>Corrente em andamento</strong> · aguardando {<PlayerName name={priorityPlayer?.username || 'o oponente'} userId={priorityPlayer?.id}/>} responder
      </WaitNotice>
    );
  }

  const isAttackWindow = chain.context?.kind === 'attack';
  return (
    <DecisionShell
      id="duel-activation-window"
      minimizeId="minimize-duel-activation"
      icon={isAttackWindow ? DUEL_ACTION_ICONS.attack : DUEL_ACTION_ICONS.activateSpellTrap}
      kicker={isAttackWindow ? 'ATAQUE DECLARADO · SUA RESPOSTA' : 'CORRENTE · SUA RESPOSTA'}
      title={isAttackWindow ? 'Responder ao ataque?' : 'Responder ao efeito?'}
      subtitle={
        isAttackWindow
          ? 'A seta mostra quem está sendo atacado. Ative uma carta agora ou deixe o ataque seguir.'
          : 'Ative uma carta em corrente ou passe a vez para os efeitos resolverem.'
      }
      minimized={minimized}
      onMinimize={setMinimized}
    >
      <div className="chain-controls">
        <div className="chain-stack">
          {chain.links.length ? (
            chain.links.map((link) => (
              <div key={link.index} className="chain-link">
                <span className="chain-link-index">ELO {link.index}</span>
                <strong>{cardNames.name(link.card) || 'Efeito'}</strong>
                <small>{Number(link.playerId) === Number(view.viewerId) ? 'Você' : 'Oponente'}</small>
              </div>
            ))
          ) : (
            <div className="chain-link-empty">Nenhum efeito na corrente ainda · você pode ser o primeiro a responder</div>
          )}
        </div>
        <div className="chain-responses">
          {options.length ? (
            options.map(({ card, source, index }) => (
              <ActivationOption
                key={`${source}-${index}`}
                card={card}
                ownerLabel={SOURCE_LABEL[source]}
                onActivate={() => onAction({ type: 'CHAIN_ACTIVATE', ...sourceRef(source, index) })}
              />
            ))
          ) : (
            <p className="chain-no-response">
              Você não tem nenhuma carta que possa responder agora.
            </p>
          )}
        </div>
        <button type="button" className="btn btn-primary" id="chain-pass-btn" onClick={() => onAction({ type: 'CHAIN_PASS' })}>
          {options.length ? 'Não responder' : 'Continuar'}
          <small className="md-btn-sub">{isAttackWindow ? 'o ataque segue' : 'a corrente resolve'}</small>
        </button>
      </div>
    </DecisionShell>
  );
}

export { PendingChoiceWindow } from '@/features/duel/components/choice/PendingChoiceWindow';

/** Janela de ativação da Fase Final: ACTIVATE_EFFECT / FINAL_PHASE_PASS. */
export function FinalPhaseWindow({ view, me, effects, onAction }: PanelProps) {
  const [minimized, setMinimized] = useState(false);
  const phaseWindow = view.finalPhaseWindow;
  if (!phaseWindow || view.chain || view.pendingChoice) return null;
  if (Number(phaseWindow.playerId) !== Number(view.viewerId)) {
    const owner = view.players[String(phaseWindow.playerId)];
    return (
      <WaitNotice>
        <strong>{<PlayerName name={owner?.username || 'O duelista'} userId={owner?.id}/>}</strong> está vendo se ativa algo na Fase Final
      </WaitNotice>
    );
  }
  const options = collectOptions(me, (card, source) => canFinalPhaseActivate(card, source, view, effectFor(effects, card)));
  return (
    <DecisionShell
      id="duel-activation-window"
      minimizeId="minimize-duel-activation"
      icon={DUEL_ARENA_ICONS.phase}
      kicker="FASE FINAL · ÚLTIMA CHANCE"
      title="Ativar algo antes de encerrar o turno?"
      minimized={minimized}
      onMinimize={setMinimized}
    >
      <div className="final-phase-prompt">
        <span className="activation-pulse-mark">!</span>
        <p>
          {options.length
            ? 'Você possui efeitos que podem ser ativados nesta fase.'
            : 'Não há uma ativação disponível no momento.'}
        </p>
      </div>
      <div className="final-phase-options">
        {options.length ? (
          options.map(({ card, source, index }) => (
            <ActivationOption
              key={`${source}-${index}`}
              card={card}
              ownerLabel={SOURCE_LABEL[source]}
              onActivate={() => onAction({ type: 'ACTIVATE_EFFECT', ...sourceRef(source, index) })}
            />
          ))
        ) : (
          <div className="chain-no-response">Nenhuma carta pode ser ativada agora. Pode encerrar o turno.</div>
        )}
      </div>
      <div className="activation-window-footer">
        <button type="button" className="btn btn-outline" id="final-phase-pass-btn" onClick={() => onAction({ type: 'FINAL_PHASE_PASS' })}>
          Encerrar turno
        </button>
      </div>
    </DecisionShell>
  );
}

/** Resolução de Oferta Suprema: ULTIMATE_OFFERING_SUMMON (legado: renderUltimateOfferingSummonPanel). */
export function OfferingSummonWindow({ view, me, onAction }: Omit<PanelProps, 'effects'>) {
  const cardNames = useCardNames();
  const [wizard, setWizard] = useState<{ turn: number; handIndex: number | null; tributes: number[] }>({
    turn: view.turn,
    handIndex: null,
    tributes: [],
  });
  const pending = view.pendingOfferingSummon;
  if (!pending) return null;
  if (pending.waiting) {
    return (
      <WaitNotice>
        <strong>{<PlayerName name={pending.playerName || 'O oponente'} userId={pending.playerId}/>}</strong> está escolhendo um monstro por Oferta Suprema
      </WaitNotice>
    );
  }
  const current = wizard.turn === view.turn ? wizard : { turn: view.turn, handIndex: null, tributes: [] };
  const ownCount = me.field.monsters.filter(Boolean).length;
  const candidates = me.hand
    .map((card, index) => ({ card, index }))
    .filter(({ card }) => {
      if (!isNormalSummonable(card)) return false;
      const needed = requiredTributes(card, me);
      return ownCount >= needed && (ownCount < 5 || needed > 0);
    });
  const selected = current.handIndex != null ? me.hand[current.handIndex] : null;
  const needed = selected ? requiredTributes(selected, me) : 0;
  const canSubmit = Boolean(selected) && current.tributes.length === needed;

  return (
    <DecisionShell
      id="duel-activation-window"
      minimizeId="minimize-duel-activation"
      icon={DUEL_ACTION_ICONS.specialSummon}
      kicker="OFERTA SUPREMA · INVOCAÇÃO EXTRA"
      title="Oferta Suprema"
      subtitle="Os 500 LP já foram pagos. Escolha um monstro da mão para invocar ou baixar agora."
      minimized={false}
      onMinimize={() => undefined}
    >
      {!selected ? (
        <div className="final-phase-options">
          {candidates.length ? (
            candidates.map(({ card, index }) => (
              <article key={index} className="activation-option">
                <div className="activation-option-art">
                  <CardArt card={card} />
                </div>
                <div className="activation-option-copy">
                  <strong>{cardNames.name(card)}</strong>
                  <small>
                    Nível {Number(card.level ?? 0)} · {Number(card.atk ?? 0)} ATK / {Number(card.def ?? 0)} DEF
                  </small>
                </div>
                <button
                  type="button"
                  className="btn btn-primary activation-option-button"
                  onClick={() => setWizard({ turn: view.turn, handIndex: index, tributes: [] })}
                >
                  Escolher
                </button>
              </article>
            ))
          ) : (
            <div className="chain-no-response">Nenhum monstro pode ser Invocado agora.</div>
          )}
        </div>
      ) : (
        <>
          <div className="final-phase-prompt md-offering-prompt">
            <strong>{cardNames.name(selected)}</strong>
            <p>
              {needed
                ? `Escolha ${needed} monstro${needed > 1 ? 's' : ''} do seu campo como tributo.`
                : 'Este monstro não precisa de tributos.'}
            </p>
            {needed ? (
              <span className="md-prompt-progress" aria-label={`${current.tributes.length} de ${needed} tributos`}>
                {Array.from({ length: needed }, (_, i) => (
                  <span key={i} className={i < current.tributes.length ? 'is-done' : ''} />
                ))}
                <b>
                  {current.tributes.length}/{needed}
                </b>
              </span>
            ) : null}
          </div>
          {needed ? (
            <div className="chain-responses">
              {me.field.monsters.map((card, slot) =>
                card ? (
                  <button
                    key={slot}
                    type="button"
                    className={`btn ${current.tributes.includes(slot) ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => {
                      const tributes = current.tributes.includes(slot)
                        ? current.tributes.filter((s) => s !== indexEqual(s, slot))
                        : current.tributes.length < needed
                          ? [...current.tributes, slot]
                          : current.tributes;
                      setWizard({ ...current, tributes });
                    }}
                  >
                    {current.tributes.includes(slot) ? '✓ ' : ''}
                    {card.faceDown ? 'Monstro baixado' : cardNames.name(card)}
                    <small className="md-btn-sub">Zona {slot + 1}</small>
                  </button>
                ) : null,
              )}
            </div>
          ) : null}
          <div className="activation-window-footer">
            {(['attack', 'defense'] as const).map((position) => (
              <button
                key={position}
                type="button"
                className="btn btn-primary"
                disabled={!canSubmit || (position === 'defense' && EGYPTIAN_GOD_IDS.includes(Number(selected.id)))}
                onClick={() =>
                  onAction({
                    type: 'ULTIMATE_OFFERING_SUMMON',
                    handIndex: current.handIndex,
                    position,
                    tributeSlots: current.tributes,
                  })
                }
              >
                {position === 'attack' ? 'Invocar em Ataque' : 'Baixar em Defesa'}
              </button>
            ))}
            <button type="button" className="btn btn-outline" onClick={() => setWizard({ turn: view.turn, handIndex: null, tributes: [] })}>
              Voltar à mão
            </button>
          </div>
        </>
      )}
    </DecisionShell>
  );
}

const indexEqual = (_a: number, b: number) => b;

/** Janela privada de cartas reveladas: Stern Mystic, Patrol Robo, Confiscation, etc. */
export function SternMysticRevealWindow({ view }: { view: DuelState }) {
  const reveal = view.pendingPrivateCardReveal || view.pendingSternMysticReveal;
  const [expiredId, setExpiredId] = useState<string>('');

  const waitingForOpponent =
    view.pendingChoice?.waiting === true ||
    view.pendingOfferingSummon?.waiting === true ||
    Boolean(
      view.chain &&
        !view.pendingChoice &&
        !view.pendingOfferingSummon &&
        Number(view.chain.priorityPlayerId) !== Number(view.viewerId),
    ) ||
    Boolean(
      view.finalPhaseWindow &&
        !view.chain &&
        !view.pendingChoice &&
        !view.pendingOfferingSummon &&
        Number(view.finalPhaseWindow.playerId) !== Number(view.viewerId),
    );

  if (!reveal || view.status === 'finished' || waitingForOpponent || expiredId === String(reveal.id)) {
    return null;
  }

  return (
    <SternMysticRevealPanel
      key={reveal.id}
      reveal={reveal}
      onExpire={(id) => setExpiredId(id)}
    />
  );
}

export function SternMysticRevealPanel({
  reveal,
  onExpire,
}: {
  reveal: NonNullable<DuelState['pendingSternMysticReveal']>;
  onExpire: (id: string) => void;
}) {
  const cardNames = useCardNames();
  useEffect(() => {
    const duration = Math.max(500, Number(reveal.durationMs || 3000));
    const timer = window.setTimeout(() => onExpire(String(reveal.id)), duration);
    return () => window.clearTimeout(timer);
  }, [reveal.id, reveal.durationMs, onExpire]);

  const kicker = reveal.kicker || (reveal.kind === 'stern_mystic' ? 'EFEITO DE VIRAR' : 'REVELAÇÃO PRIVADA');
  const title = reveal.cardName || 'Cartas reveladas';
  const subtitle =
    reveal.subtitle ||
    (reveal.kind === 'stern_mystic'
      ? 'Estas cartas estavam viradas para baixo no campo.'
      : 'Estas cartas ficam visíveis apenas para você por 3 segundos.');
  const cards = Array.isArray(reveal.cards) ? reveal.cards : [];

  return (
    <div
      id="stern-mystic-reveal-window"
      className="stern-mystic-reveal-window"
      data-reveal-id={String(reveal.id)}
      data-public-top={reveal.kind==='public_top'?'true':undefined}
      role="status"
      aria-live="polite"
      aria-label={reveal.kind==='public_top'?'Revelação do Deck':'Janela de cartas reveladas'}
    >
      <section className="stern-mystic-reveal-panel">
        <header className="stern-mystic-reveal-heading">
          <span className="stern-mystic-reveal-sigil" aria-hidden="true">
            ✧
          </span>
          <div>
            <span className="eyebrow" id="stern-mystic-reveal-kicker">
              {kicker}
            </span>
            <h2 id="stern-mystic-reveal-title">{title}</h2>
            <p id="stern-mystic-reveal-subtitle">{subtitle}</p>
          </div>
          {reveal.kind==='public_top'?<button type="button" className="md-reveal-close" onClick={()=>onExpire(String(reveal.id))}>Fechar</button>:null}
        </header>
        <div id="stern-mystic-reveal-cards" className="stern-mystic-reveal-cards">
          {cards.length ? (
            cards.map((card, idx) => {
              const details = [card.ownerName, card.zoneLabel].filter(Boolean).join(' · ');
              return (
                <article key={`${card.id ?? idx}-${idx}`} className="stern-mystic-reveal-card">
                  <div className="stern-mystic-reveal-art">
                    {card.imageUrl ? (
                      <img src={card.imageUrl} alt={cardNames.name(card) || 'Carta revelada'} loading={idx<5?'eager':'lazy'} decoding="async" draggable={false} referrerPolicy="no-referrer" />
                    ) : (
                      <div className="stern-mystic-reveal-fallback" aria-hidden="true">
                        ✧
                      </div>
                    )}
                  </div>
                  <strong>{cardNames.name(card) || 'Carta'}</strong>
                  {details ? <small>{details}</small> : null}
                </article>
              );
            })
          ) : (
            <div className="stern-mystic-reveal-empty">Nenhuma carta para revelar.</div>
          )}
        </div>
      </section>
    </div>
  );
}
