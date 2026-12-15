import { mayAutoPassFreeResponse } from '../../ocgcore/responsePreference';
import type { DuelState } from '@/features/duel/types/duel.types';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { CardArt } from '@/features/duel/components/decision/DecisionShell';
import { options, type Action, type Option, type Prompt, type Seat } from '@/features/duel/ocgcore/model';
import { choiceLocationLabel, type Names } from '@/features/duel/ocgcore/PromptPanel';


/** Janela de corrente do OCGCore no layout da arena: elos abertos, cartas que respondem e "passar". */
export function OcgChainPanel({
  prompt,
  view,
  names,
  ownSeat,
  send,
  autoFreeResponses, onAutoFree,
}: {
  prompt: Prompt;
  view: DuelState;
  names: Names;
  ownSeat: Seat;
  send: (action: Action) => void;
  autoFreeResponses:boolean;
  onAutoFree:()=>void;
}) {
  const cardNames = useCardNames();
  const links = view.chain?.links ?? [];
  const attack = view.chain?.context?.kind === 'attack';
  const list = options(prompt, 'options');
  const sameCard = (a: Option, b: Option) => a.code === b.code && a.controller === b.controller && a.location === b.location && a.sequence === b.sequence;
  return (
    <div className="chain-controls md-ocg-chain">
      {links.length ? (
        <div className="chain-stack">
          {links.map((link) => (
            <div key={link.index} className="chain-link">
              <span className="chain-link-index">ELO {link.index}</span>
              <strong>{cardNames.name(link.card) || link.card?.name || 'Efeito'}</strong>
              <small>{Number(link.playerId) === Number(view.viewerId) ? 'Você' : 'Oponente'}</small>
            </div>
          ))}
        </div>
      ) : null}
      <div className="chain-responses">
        {list.map((option, index) => {
          const info = names[option.code];
          const variants = list.filter((other) => sameCard(other, option)).length;
          return (
            <article key={index} className="activation-option chain-response-option">
              <div className="activation-option-art">
                <CardArt card={info ? { id: option.code, name: info.name, imageUrl: info.imageUrl } : undefined} hidden={!option.code} />
              </div>
              <div className="activation-option-copy chain-response-label">
                <small className="card-choice-owner">
                  {choiceLocationLabel(option, ownSeat)}
                </small>
                <strong>{cardNames.name(info ?? { id: option.code, name: '' }) || info?.name || 'Carta'}</strong>
                {option.label && (variants > 1 || option.label !== 'Ativar efeito') ? <small className="md-ocg-effect-label">{option.label}</small> : null}
              </div>
              <button type="button" className="btn btn-primary activation-option-button" onClick={() => send({ kind: prompt.kind, index })}>
                Ativar
              </button>
            </article>
          );
        })}
      </div>
      {!autoFreeResponses && (mayAutoPassFreeResponse(prompt,view) || (attack && !prompt.forced && !links.length)) ? <button type="button" className="btn btn-outline btn-small" onClick={onAutoFree}>Essenciais: passar janelas rotineiras<small className="md-btn-sub">Reduz repetições já recusadas no mesmo ataque; mantém novas respostas, correntes, efeitos específicos e fim do turno</small></button> : null}
      {!prompt.forced ? (
        <button type="button" className="btn btn-primary" id="chain-pass-btn" onClick={() => send({ kind: prompt.kind, index: null })}>
          Não responder
          <small className="md-btn-sub">{attack ? 'o ataque segue' : links.length ? 'a corrente resolve' : 'o duelo continua'}</small>
        </button>
      ) : (
        <p className="chain-no-response">Este efeito é obrigatório: escolha qual ativar.</p>
      )}
    </div>
  );
}
