import { useEffect, useState } from 'react';
import { useBodyClass } from '@/lib/legacyStyles';
import { dismissToast } from '@/lib/toast';
import { ArenaStage } from '@/components/layout';
import { useDuelArena } from '@/features/duel/hooks/useDuelArena';
import { useDuelPreludeMusic } from '@/features/duel/hooks/useDuelPreludeMusic';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { DuelLobbyView } from '@/features/duel/components/DuelLobbyView';
import { JankenView } from '@/features/duel/components/JankenView';
import { DuelBoardView } from '@/features/duel/components/DuelBoardView';
import { DuelResultCeremony } from '@/features/duel/components/DuelResultCeremony';
import { FINAL_FIELD_MS, hasLethalFinalField } from '../utils/terminalPresentation';
import { DuelNoticeStrip } from '@/features/duel/components/DuelNoticeStrip';

export default function DuelPage() {
  const phase = useDuelStore((s) => s.phase);
  const duelId = useDuelStore((s) => s.duelState?.duelId ?? null);
  const finalField = useDuelStore((s) => hasLethalFinalField(s.duelState));
  const [presentedDuelId, setPresentedDuelId] = useState<number | null>(null);
  // Keep the authoritative finished board mounted. Repeated terminal packets do not reset this timer.
  useEffect(() => {
    if (phase !== 'ended' || !finalField || duelId === null) {
      setPresentedDuelId(null);
      return;
    }
    const timer = window.setTimeout(() => setPresentedDuelId(duelId), FINAL_FIELD_MS);
    return () => window.clearTimeout(timer);
  }, [phase, finalField, duelId]);
  const showResult = phase === 'ended' && (!finalField || presentedDuelId === duelId);
  const lowFx = useDuelStore((s) => s.lowFx);
  const { findMatch, cancelMatch, chooseJanken, chooseTurnOrder, sendAction } = useDuelArena();

  useDuelPreludeMusic('janken', phase === 'janken');
  useBodyClass('janken-active', phase === 'janken');
  useBodyClass('duel-immersive', phase === 'board' || phase === 'ended');
  useBodyClass('md-low-fx', lowFx);

  // Na arena não ficam toasts do site; o feedback é a faixa do tabuleiro.
  useEffect(() => {
    dismissToast();
  }, []);

  return (
    <section className="view active" id="view-duelo">
      <DuelNoticeStrip />
      {phase === 'janken' ? (
        <ArenaStage>
          <JankenView
            onChoose={chooseJanken}
            onChooseTurnOrder={chooseTurnOrder}
            onCancel={cancelMatch}
          />
        </ArenaStage>
      ) : phase === 'board' || phase === 'ended' ? (
        <ArenaStage>
          <DuelBoardView onAction={sendAction} />
          {showResult ? <DuelResultCeremony key={duelId} /> : null}
        </ArenaStage>
      ) : (
        <DuelLobbyView onFindMatch={findMatch} onCancelMatch={cancelMatch} />
      )}
    </section>
  );
}
