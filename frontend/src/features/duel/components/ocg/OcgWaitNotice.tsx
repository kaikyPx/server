import { PlayerName } from '@/components/shared/player-name/PlayerName';
import type { DuelState } from '@/features/duel/types/duel.types';
import { WaitNotice } from '@/features/duel/components/decision/DecisionShell';

/** Diz o que o adversário está decidindo (corrente, ataque, Fase Final ou resposta). */
export function OcgWaitNotice({ view, isMyTurn }: { view: DuelState; isMyTurn: boolean }) {
  const waitingId = view.ocgWaitingPlayerId;
  if (view.status !== 'active' || view.ocgPrompt || waitingId == null || Number(waitingId) === Number(view.viewerId)) return null;
  const name = view.players[String(waitingId)]?.username || 'o adversário';
  const chain = view.chain;
  if (chain?.context?.kind === 'attack') {
    return (
      <WaitNotice>
        <strong>{<PlayerName name={name} userId={waitingId}/>}</strong> está decidindo se responde ao ataque
      </WaitNotice>
    );
  }
  if (chain?.links?.length) {
    return (
      <WaitNotice>
        <strong>Corrente em andamento</strong> · aguardando {<PlayerName name={name} userId={waitingId}/>} responder
      </WaitNotice>
    );
  }
  if (view.phase === 'END' && isMyTurn) {
    return (
      <WaitNotice>
        <strong>{<PlayerName name={name} userId={waitingId}/>}</strong> está vendo se ativa algo na Fase Final
      </WaitNotice>
    );
  }
  if (!isMyTurn) return null;
  return (
    <WaitNotice>
      Aguardando a resposta de <strong>{<PlayerName name={name} userId={waitingId}/>}</strong>…
    </WaitNotice>
  );
}
