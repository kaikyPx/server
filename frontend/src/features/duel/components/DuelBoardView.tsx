import { tileChoices, handPlayable, type Action, type CardRef } from '../ocgcore/model';
import { mayAutoPassFreeResponse, essentialResponsesEnabled, toggleAllResponsesDuel } from '../ocgcore/responsePreference';
import { ocgBoardContext } from '../ocgcore/boardContext';
import '../ocgcore/prompt.css';
import '../styles/ocg-board.css';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHtmlClass } from '@/lib/legacyStyles';
import { useOcgBoardDecision, type DragPlay } from '@/features/duel/hooks/useOcgBoardDecision';
import { useAnchoredCardActions } from '@/features/duel/hooks/useAnchoredCardActions';
import { useBoardHandlers } from '@/features/duel/hooks/useBoardHandlers';
import { dropKey, useHandCardDrag } from '@/features/duel/hooks/useHandCardDrag';
import { OcgSelectedActions } from '@/features/duel/components/ocg/OcgSelectedActions';
import { OcgDecisionWindow } from '@/features/duel/components/ocg/OcgDecisionWindow';
import { OcgWaitNotice as OcgWaitNoticeBase } from '@/features/duel/components/ocg/OcgWaitNotice';
import { OcgRevealWindow as OcgRevealWindowBase } from '@/features/duel/components/ocg/OcgRevealWindow';
import { duelNotice } from '@/features/duel/store/duelNotice.store';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { useEffectIndex } from '@/features/duel/hooks/useEffectIndex';
import { useDismissOnOutsideTap } from '@/features/duel/hooks/useDismissOnOutsideTap';
import { duelAudio } from '@/features/duel/utils/duelAudio';
import { boardCardArt } from '@/features/duel/utils/cardArt';
import { sceneForFieldCard } from '@/features/duel/utils/fieldScenes';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import {
  seedPlayerAppearance,
  usePlayerAppearance,
} from '@/components/shared/cosmetics/cosmeticAppearance.store';
import { DuelSleeves, SleeveBack } from '@/features/duel/components/board/DuelSleeves';
import { sleeveArtFor } from '@/features/duel/utils/sleeveArt';
import { playmatArtFor, useCosmeticArt } from '@/components/shared/cosmetics/useCosmeticCatalog';
import { DuelPlaymatSurfaces as DuelPlaymatSurfacesBase } from '@/features/duel/components/DuelPlaymatSurfaces';
import {
  ChainWindow,
  FinalPhaseWindow,
  OfferingSummonWindow,
  PendingChoiceWindow,
  SternMysticRevealWindow,
} from '@/features/duel/components/DuelDecisionPanels';
import type { FieldRef } from '../ocgcore/visual';
import { DuelChanceOverlay as DuelChanceOverlayBase } from '@/features/duel/components/DuelChanceOverlay';
import { DuelVisualOverlays as DuelVisualOverlaysBase } from '@/features/duel/components/DuelVisualOverlays';
import { SummonWizardWindow, type SummonWizard } from '@/features/duel/components/SummonWizardWindow';
import { DuelClockBadge as DuelClockBadgeBase } from '@/features/duel/components/DuelClockBadge';
import { DuelPhaseBanner as DuelPhaseBannerBase } from '@/features/duel/components/DuelPhaseBanner';
import { DuelCardMotion as DuelCardMotionBase } from '@/features/duel/components/DuelCardMotion';
import { DuelTargetArrows as DuelTargetArrowsBase } from '@/features/duel/components/DuelTargetArrows';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DuelConfirmDialog } from '@/features/duel/components/DuelConfirmDialog';
import { ArenaPileModal, type PileModalState } from '@/features/duel/components/board/ArenaPileModal';
import { BoardZoneButton } from '@/features/duel/components/board/BoardZoneButton';
import { DuelBottomPanels } from '@/features/duel/components/board/DuelBottomPanels';
import { DuelCardInspector } from '@/features/duel/components/board/DuelCardInspector';
import { DuelPhaseStrip } from '@/features/duel/components/board/DuelPhaseStrip';
import { DuelPlayerBar } from '@/features/duel/components/board/DuelPlayerBar';
import { DuelSettingsMenu } from '@/features/duel/components/board/DuelSettingsMenu';
import { DuelHistoryDialog } from './board/DuelHistoryDialog';
import { HandCardButton } from '@/features/duel/components/board/HandCardButton';
import { PileZone, type PileId } from '@/features/duel/components/board/PileZone';
import { PHASE_ORDER, PHASE_SHORT, PHASE_TITLES } from '@/features/duel/components/board/duelPhases';
import { DUEL_ACTION_ICONS, DUEL_ARENA_ICONS, type DuelActionIcon } from '@/features/duel/utils/duelIcons';

/** Ícone à esquerda do texto nos botões de ação da carta. */
const actionIcon = (name: DuelActionIcon) => <DuelIcon src={DUEL_ACTION_ICONS[name]} className="md-action-icon" />;

import { ActionPrompt } from '@/features/duel/components/ActionPrompt';
import type { DuelCard, DuelPlayerState } from '@/features/duel/types/duel.types';
import {
  EGYPTIAN_GOD_IDS,
  activeFusionGate,
  canActFreely,
  canActivateFieldMonsterEffect,
  canActivateHandSpell,
  canActivateSetCard,
  canAttack,
  canChangePosition,
  canGateGuardianSummon,
  canMothEvolutionSummon,
  canNormalSummon,
  canSelfSpecialSummon,
  canSetSpellTrap,
  canToonSummon,
  effectFor,
  getMe,
  getOpponent,
  handMonsterEffectFor,
  isFieldSpell,
  isFusionMonster,
  isGateGuardianCard,
  isMonster,
  isMothEvolutionCard,
  isRitualMonster,
  isSpell,
  isTrap,
  lonSpiritHintFor,
  requiredTributes,
  summonSpellKind,
} from '@/features/duel/utils/duelRules';

/*
 * Camadas que assinam o store por conta própria (ou recebem props estáveis). Sem `memo`, cada
 * toque no tabuleiro (selecionar carta, abrir menu) as redesenhava junto com o pai.
 */
const DuelCardMotion = memo(DuelCardMotionBase);
const DuelTargetArrows = memo(DuelTargetArrowsBase);
const DuelVisualOverlays = memo(DuelVisualOverlaysBase);
const DuelChanceOverlay = memo(DuelChanceOverlayBase);
const DuelPhaseBanner = memo(DuelPhaseBannerBase);
const DuelPlaymatSurfaces = memo(DuelPlaymatSurfacesBase);
const DuelClockBadge = memo(DuelClockBadgeBase);
const OcgWaitNotice = memo(OcgWaitNoticeBase);
const OcgRevealWindow = memo(OcgRevealWindowBase);

interface DuelBoardViewProps {
  onAction: (action: Record<string, unknown>) => void;
}

const CARD_BACK = '/assets/cards/metaduel-card-back.svg';

/** Invocação aguardando a escolha de tributos no próprio campo. */
interface TributeSelection {
  handIndex: number;
  position: 'attack' | 'defense';
  actionType: 'SUMMON' | 'TOON_SUMMON';
  needed: number;
  slots: number[];
}

type Selection =
  | { kind: 'hand'; index: number }
  | { kind: 'monster'; index: number }
  | { kind: 'spell'; index: number }
  | null;

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    window.addEventListener('orientationchange', update, { passive: true });
    return () => {
      mq.removeEventListener?.('change', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [query]);

  return matches;
}

export function DuelBoardView({ onAction }: DuelBoardViewProps) {
  const cardNames = useCardNames();
  const duelState = useDuelStore((s) => s.duelState);
  const inspectedCard = useDuelStore((s) => s.inspectedCard);
  const setInspectedCard = useDuelStore((s) => s.setInspectedCard);
  const lowFx = useDuelStore((s) => s.lowFx);
  const effects = useEffectIndex();

  const boardRef = useRef<HTMLDivElement | null>(null);
  // Ações estáveis para os pedaços memoizados (zonas, mão, pilhas, fases): ver useBoardHandlers.
  const { live, handlers } = useBoardHandlers();
  // `<html>` marcado enquanto o tabuleiro está na tela (o CSS mobile usava html:has(#duel-board-view)).
  useHtmlClass('md-duel-board-mounted', Boolean(duelState && getMe(duelState) && getOpponent(duelState)));
  const isMobileTouch = useMediaQuery('(pointer: coarse) and (max-width: 1180px)');
  const isLandscapeTouch = useMediaQuery(
    '(orientation: landscape) and (pointer: coarse) and (max-width: 1150px) and (max-height: 650px)',
  );
  // Celular deitado ou em pé (mesmas media queries dos CSS duel-mobile-landscape e duel-mobile-portrait):
  // o toque na carta só seleciona; o preview abre pelo "i" no canto da carta e o toque no vazio desfaz a seleção.
  const isPhoneLayout = useMediaQuery(
    '(orientation: landscape) and (max-width: 1100px) and (max-height: 500px), (orientation: portrait) and (max-width: 767px)',
  );
  const compactInspector = isMobileTouch || isPhoneLayout;

  const [selection, setSelection] = useState<Selection>(null);
  const [ocgMinimized,setOcgMinimized]=useState(false);
  const [allResponsesDuelId,setAllResponsesDuelId]=useState<number|null>(null);
  const autoFreeResponses=essentialResponsesEnabled(duelState?.duelId,allResponsesDuelId);
  const toggleAutoFree=useCallback(()=>setAllResponsesDuelId(id=>toggleAllResponsesDuel(duelState?.duelId,id)),[duelState?.duelId]);
  const autoPassedRevision=useRef<string|null>(null);
  const [autoPassFallback,setAutoPassFallback]=useState<string|null>(null);
  useEffect(()=>{autoPassedRevision.current=null;},[duelState?.duelId]);
  useEffect(()=>{setOcgMinimized(false);},[duelState?.duelId,duelState?.ocgRevision]);
  const [tribute, setTribute] = useState<TributeSelection | null>(null);
  const [wizard, setWizard] = useState<SummonWizard | null>(null);
  const [pileModal, setPileModal] = useState<PileModalState | null>(null);
  const [lonBanishIndices, setLonBanishIndices] = useState<number[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [historyDuelId,setHistoryDuelId]=useState<number|null>(null);
  useEffect(()=>{setHistoryDuelId(null);},[duelState?.duelId,duelState?.status]);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [confirmSurrender, setConfirmSurrender] = useState(false);
  // Em celular na horizontal o CSS do legado esconde o trilho de fases até o botão "FASES" abri-lo.
  const [phaseMenuOpen, setPhaseMenuOpen] = useState(false);
  const phaseToggleRef = useRef<HTMLButtonElement | null>(null);
  const phaseStripRef = useRef<HTMLDivElement | null>(null);

  // Toda mudança de estado do servidor invalida seleções locais que apontam para índices antigos.
  const revision = duelState?.revision;
  useEffect(() => {
    setSelection(null);
    setTribute(null);
    setWizard(null);
    setLonBanishIndices([]);
    setMobileInspectorOpen(false);
  }, [revision,duelState?.ocgRevision,duelState?.duelId]);

  // Fecha menu e inspetor mobile com Escape
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (mobileInspectorOpen) {
        setMobileInspectorOpen(false);
      } else if (menuOpen) {
        setMenuOpen(false);
      }
    };
    const onFullscreen = () => setMenuOpen(false);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [menuOpen, mobileInspectorOpen]);

  // Trilho de fases em paisagem: fecha com Escape, toque fora dele ou ao sair da paisagem.
  useEffect(() => {
    if (!phaseMenuOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPhaseMenuOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (phaseStripRef.current?.contains(target) || phaseToggleRef.current?.contains(target)) return;
      setPhaseMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [phaseMenuOpen]);

  useEffect(() => {
    if (!isLandscapeTouch) setPhaseMenuOpen(false);
  }, [isLandscapeTouch]);

  // Toque/clique em qualquer espaço vazio desfaz a seleção (fora de tributo/assistente), em qualquer tela.
  const hasSelection = selection !== null;
  useEffect(() => {
    if (!hasSelection || tribute || wizard) return undefined;
    const keep =
      '.hand-card, .zone.occupied, #duel-landscape-action-dock, #selected-card-actions, .ocg-context-actions, #duel-card-inspector, ' +
      '.md-card-info-badge, .duel-settings-menu, #phase-strip, .arena-special-zones, .arena-pile-modal, ' +
      '.arena-pile-backdrop, .md-confirm-backdrop, [role="dialog"]';
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(keep)) return;
      setSelection(null);
      setMobileInspectorOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [hasSelection, tribute, wizard]);

  // Fecha o inspetor em ambas as orientações e no desktop; no toque evita uma jogada acidental.
  useDismissOnOutsideTap(Boolean(inspectedCard) && (!compactInspector || mobileInspectorOpen), '#duel-card-inspector', () => {setMobileInspectorOpen(false);setInspectedCard(null);}, compactInspector);

  // Classe auxiliar `md-landscape-low` para telas horizontais muito baixas (<= 370px)
  useEffect(() => {
    let raf = 0;
    const syncViewport = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const vv = window.visualViewport;
        const width = vv?.width || document.documentElement.clientWidth || window.innerWidth;
        const height = vv?.height || document.documentElement.clientHeight || window.innerHeight;
        document.body.classList.toggle('md-landscape-low', width > height && width <= 1150 && height <= 370);
      });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('orientationchange', syncViewport, { passive: true });
    window.visualViewport?.addEventListener('resize', syncViewport, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      document.body.classList.remove('md-landscape-low');
    };
  }, []);

  // A aparência chega com o estado público do duelo: semeia o store global (sem requisição)
  // e lê de lá, para que o socket `cosmetics:appearance-updated` também reflita aqui.
  const duelPlayers = duelState?.players;
  useEffect(() => {
    for (const player of Object.values(duelPlayers ?? {})) {
      if (player?.cosmetics) seedPlayerAppearance(player.id, player.cosmetics);
    }
  }, [duelPlayers]);
  const ownLook = usePlayerAppearance(duelState ? getMe(duelState)?.id : null);
  const rivalLook = usePlayerAppearance(duelState ? getOpponent(duelState)?.id : null);
  const cosmeticArt = useCosmeticArt();

  // OCGCore: decisões que se resolvem clicando no campo (zona, alvo, tributo). Antes dos returns: é hook.
  const ocgCtx = useMemo(()=>ocgBoardContext(duelState),[duelState]);
  const ownSleeve = sleeveArtFor(ownLook?.sleeve_key, cosmeticArt);
  const rivalSleeve = sleeveArtFor(rivalLook?.sleeve_key, cosmeticArt);
  const sleeves = useMemo(() => ({own: ownSleeve, opponent: rivalSleeve, ownSeat: ocgCtx.ownSeat}), [ownSleeve, rivalSleeve, ocgCtx.ownSeat]);
  const sendOcgResponse = useCallback(
    (response: Action) => {
      const current = useDuelStore.getState().duelState;
      if (!current) return;
      setSelection(null);
      onAction({ type: 'OCG_RESPONSE', ocgRevision: current.ocgRevision, response });
    },
    [onAction],
  );
  const autoResponseKey=autoFreeResponses&&duelState&&mayAutoPassFreeResponse(ocgCtx.prompt,duelState)?`${duelState.duelId}:${duelState.ocgRevision}`:null;
  const autoPassPending=autoResponseKey!==null&&autoPassFallback!==autoResponseKey;
  useEffect(()=>{
    if(!autoResponseKey)return;
    const key=autoResponseKey;
    const current=useDuelStore.getState().duelState;
    if(!current||`${current.duelId}:${current.ocgRevision}`!==key||!mayAutoPassFreeResponse(current.ocgPrompt??null,current))return;
    if(autoPassedRevision.current!==key){
      autoPassedRevision.current=key;
      sendOcgResponse({kind:'chainPrompt',index:null});
    }
    // Não pisca a janela em respostas rotineiras. Se a resposta não avançar a revisão,
    // volta a mostrar a decisão para o jogador responder manualmente.
    const timer=window.setTimeout(()=>setAutoPassFallback(key),1800);
    return ()=>window.clearTimeout(timer);
  },[autoResponseKey,sendOcgResponse]);
  const ocgBoard = useOcgBoardDecision({
    prompt: ocgCtx.prompt,
    view: duelState,
    rendered: ocgCtx.renderedRefs,
    ownSeat: ocgCtx.ownSeat,
    onSend: sendOcgResponse,
  });
  // Arrastar da mão para uma zona: a jogada é montada no momento do toque (ver dragPlayRef abaixo).
  const dragPlayRef = useRef<(index: number) => DragPlay | null>(() => null);
  const handDrag = useHandCardDrag((index) => dragPlayRef.current(index));
  // Carta da mão solta numa zona: fica pousada lá com o menu de jogadas aberto (mesmo menu do clique).
  const [droppedHand, setDroppedHand] = useState<number | null>(null);
  const abandonDropRef = useRef(ocgBoard.abandonDrop);
  abandonDropRef.current = ocgBoard.abandonDrop;
  const droppedStillSelected = droppedHand !== null && selection?.kind === 'hand' && selection.index === droppedHand;
  useEffect(() => {
    if (droppedHand === null || droppedStillSelected) return;
    abandonDropRef.current(); // menu fechado sem jogada (ou jogada enviada: aí não há nada a desfazer)
    setDroppedHand(null);
  }, [droppedHand, droppedStillSelected]);
  // Clicar no vazio desfaz a jogada em andamento (zona marcada, alvo, tributo) e a seleção da carta.
  const ocgCancelable = ocgBoard.cancelable;
  const cancelOcg = ocgBoard.cancel;
  const cancelRef = useRef(cancelOcg);
  cancelRef.current = cancelOcg;
  useEffect(() => {
    if (!ocgCancelable) return undefined;
    const keep =
      '.zone.md-legal-zone, .zone.md-legal-attack-target, .arena-special-zone.md-legal-zone, .md-direct-target, ' +
      '.hand-card, #duel-landscape-action-dock, #selected-card-actions, .ocg-context-actions, #duel-card-inspector, ' +
      '.md-card-info-badge, .duel-settings-menu, #phase-strip, .md-ocg-board-actions, .arena-pile-modal, .arena-pile-backdrop, ' +
      '.md-confirm-backdrop, [role="dialog"]';
    // O clique que abriu a marcação ainda pode estar propagando até o documento: ignora-o.
    const armedAt = performance.now();
    const onClick = (event: MouseEvent) => {
      if (event.timeStamp <= armedAt) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest(keep)) return;
      cancelRef.current();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [ocgCancelable]);
  // Desktop: botões da carta selecionada flutuando acima dela (ver useAnchoredCardActions).
  const anchoredActionsRef = useAnchoredCardActions(
    !isLandscapeTouch && !isPhoneLayout,
    `${selection?.kind ?? ''}:${selection?.index ?? ''}:${droppedHand ?? ''}:${duelState?.ocgRevision ?? ''}`,
  );

  // Callbacks estáveis entregues aos componentes memoizados.
  const openCardInfo = useCallback(
    (card: DuelCard) => {
      setInspectedCard(card);
      setMobileInspectorOpen(true);
    },
    [setInspectedCard],
  );
  const closeInspector = useCallback(() => {
    // No celular o painel só recolhe; no desktop ele fecha até inspecionar outra carta.
    if (compactInspector) setMobileInspectorOpen(false);
    else setInspectedCard(null);
  }, [compactInspector, setInspectedCard]);
  const toggleMenu = useCallback(() => setMenuOpen((open) => !open), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const askSurrender = useCallback(() => {
    setMenuOpen(false);
    setConfirmSurrender(true);
  }, []);
  const closePhaseMenu = useCallback(() => setPhaseMenuOpen(false), []);
  const closePileModal = useCallback(() => setPileModal(null), []);
  const inspectPileIndex = useCallback(
    (inspectedIndex: number | null) => setPileModal((prev) => (prev ? { ...prev, inspectedIndex } : null)),
    [],
  );

  if (!duelState) return null;
  const view = duelState;
  const me = getMe(view);
  const opponent = getOpponent(view);
  if (!me || !opponent) return null;

  const isMyTurn = Number(view.activePlayerId) === Number(view.viewerId);
  const free = canActFreely(view);
  const { ocg, prompt: ocgPrompt, main: ocgMain, commands: ocgCommands, ownSeat, fieldRef, renderedRefs } = ocgCtx;
  const boardDecision = ocgBoard.mode !== null;
  const inlineDecision = boardDecision;
  const names = view.ocgPromptNames ?? {};
  const sendOcg = ocgBoard.send;
  dragPlayRef.current = (index) => {
    const card = me.hand[index];
    const play = ocg && card ? ocgBoard.dragPlay({ controller: ownSeat, location: 2, sequence: card.index ?? index }, card) : null;
    if (!play || !card) return null;
    return {
      ...play,
      drop: (zone) => {
        play.drop(zone);
        duelAudio.playEffect('selectHand');
        setTribute(null);
        setLonBanishIndices([]);
        setMobileInspectorOpen(false);
        setInspectedCard(card);
        setSelection({ kind: 'hand', index });
        setDroppedHand(index);
      },
    };
  };
  /** Marcação de uma zona durante uma decisão no campo: brilho, espada (alvo de ataque) ou ✓ (escolhida). */
  const zoneCue = (ref: CardRef) => {
    const t = ocgBoard.tile(ref);
    const cls = [t.attack ? 'md-legal-attack-target' : t.legal ? 'md-legal-zone' : '', t.picked ? 'md-picked-zone' : ''].filter(Boolean).join(' ');
    const mark: 'attack' | 'picked' | null = t.attack ? 'attack' : t.picked ? 'picked' : null;
    return { ...t, cls, glow: Boolean(t.legal), mark };
  };
  const phaseCommand=(phase:string)=>ocgCommands.find(c=>!c.option&&c.action.command===({BATTLE:'battle',MAIN2:'main2',END:'end'} as Record<string,string>)[phase]);

  const currentPhaseIndex = PHASE_ORDER.indexOf(view.phase as (typeof PHASE_ORDER)[number]);

  const selectedHand = selection?.kind === 'hand' ? (me.hand[selection.index] ?? null) : null;
  const selectedMonster = selection?.kind === 'monster' ? (me.field.monsters[selection.index] ?? null) : null;
  const selectedSpell = selection?.kind === 'spell' ? (selection.index===5?me.field.fieldSpell??null:me.field.spells[selection.index] ?? null) : null;
  const attackerSlot =
    selection?.kind === 'monster' && selectedMonster && canAttack(selectedMonster, view) ? selection.index : null;

  function act(action: Record<string, unknown>) {
    setSelection(null);
    setTribute(null);
    onAction(action);
  }

  function openWizard(type: 'fusion' | 'ritual', spell: SummonWizard['spell']) {
    if (type === 'fusion' && !(me!.extraDeck ?? []).some(isFusionMonster)) {
      duelNotice({ title: 'Invocação-Fusão', description: 'Seu Extra Deck não possui Monstros de Fusão.' });
      return;
    }
    setSelection(null);
    setTribute(null);
    setWizard({ type, spell, targetIndex: null, materials: [], position: 'attack' });
  }

  function startSummon(handIndex: number, card: DuelCard, position: 'attack' | 'defense') {
    if (EGYPTIAN_GOD_IDS.includes(Number(card.id)) && position !== 'attack') {
      duelNotice({ title: 'Invocação', description: 'Deuses Egípcios não podem ser Baixados em Defesa.' });
      return;
    }
    const def = effectFor(effects, card);
    const toon = Boolean(def?.toonMonster);
    const actionType = toon ? 'TOON_SUMMON' : 'SUMMON';
    const needed = requiredTributes(card, me as DuelPlayerState, toon, def);
    if (needed > 0) {
      setTribute({ handIndex, position, actionType, needed, slots: [] });
      setSelection(null);
      return;
    }
    act({ type: actionType, handIndex, position, tributeSlots: [] });
  }

  function selectPhase(phase: string) {
    if(ocg){const cmd=phaseCommand(phase);if(cmd)sendOcg(cmd.action);return;}
    if (phase === 'END' && view.phase === 'END') return;
    onAction({ type: 'SELECT_PHASE', phase });
  }

  function handleOwnMonsterClick(index: number, card: DuelCard | null) {
    if (tribute) {
      if (!card) return;
      setTribute((prev) => {
        if (!prev) return prev;
        const slots = prev.slots.includes(index)
          ? prev.slots.filter((s) => s !== index)
          : prev.slots.length < prev.needed
            ? [...prev.slots, index]
            : prev.slots;
        return { ...prev, slots };
      });
      return;
    }
    if (!card) return;
    if (!card.hidden) setInspectedCard(card);
    setSelection((prev) => (prev?.kind === 'monster' && prev.index === index ? null : { kind: 'monster', index }));
  }

  /** Toque numa zona de monstro ou de magia/armadilha (sua ou do oponente). */
  const handleZoneClick = (kind: 'monster' | 'spell', index: number, isOpponent: boolean) => {
    const owner = isOpponent ? opponent : me;
    const card = (kind === 'monster' ? owner.field.monsters[index] : owner.field.spells[index]) ?? null;
    const ref = fieldRef(kind, index, isOpponent);
    const canTarget = !ocg && isOpponent && kind === 'monster' && attackerSlot !== null && Boolean(card);
    if (ocg && boardDecision) {
      // Zona válida: resolve. Fora dela só mostra a carta; o clique no vazio cancela (efeito do documento).
      if (ocgBoard.clickTile(ref)) return;
      if (card && !card.hidden && (!card.faceDown || !isOpponent)) setInspectedCard(card);
      return;
    }
    if (ocg && ocgMain && !isOpponent && kind === 'monster' && card) {
      // Na Batalha, tocar no monstro já declara o ataque; as espadas marcam os alvos possíveis.
      const actions = tileChoices(ocgPrompt, ref);
      const attack = actions.find((c) => c.action.command === 'attack');
      if (attack && actions.length === 1 && !(attack.option?.direct === true && opponent.field.monsters.some(Boolean))) {
        setInspectedCard(card);
        sendOcg(attack.action);
        return;
      }
    }
    if (canTarget && attackerSlot !== null) {
      act({ type: 'ATTACK', attackerSlot, targetSlot: index });
      return;
    }
    if (!isOpponent && kind === 'monster') {
      handleOwnMonsterClick(index, card);
      return;
    }
    if (card && !card.hidden && (!card.faceDown || !isOpponent)) setInspectedCard(card);
    if (!isOpponent && kind === 'spell' && card) {
      setSelection((prev) => (prev?.kind === 'spell' && prev.index === index ? null : { kind: 'spell', index }));
    }
  };

  /** Toque numa carta da mão: seleciona (ou desfaz a seleção) e mostra no painel. */
  const handleHandSelect = (index: number) => {
    const card = me.hand[index];
    if (!card) return;
    const deselecting = selection?.kind === 'hand' && selection.index === index;
    duelAudio.playEffect(deselecting ? 'cancel' : 'selectHand');
    setTribute(null);
    setLonBanishIndices([]);
    setMobileInspectorOpen(false);
    setInspectedCard(card);
    setSelection(deselecting ? null : { kind: 'hand', index });
  };

  const opponentFieldRef = fieldRef('spell', 5, true);
  const ownFieldRef = fieldRef('spell', 5, false);
  const pileActions: Record<PileId, () => void> = {
    'opponent-deck-zone': () =>
      duelNotice({
        title: 'Deck adversário',
        description: `${Number(opponent.deckCount || 0)} carta(s) restantes no Deck adversário. A ordem das cartas permanece oculta.`,
      }),
    'opponent-grave-zone': () => setPileModal({ owner: 'opponent', kind: 'graveyard', inspectedIndex: null }),
    'opponent-banished-zone': () => setPileModal({ owner: 'opponent', kind: 'banished', inspectedIndex: null }),
    'opponent-field-zone': () => {
      if (ocg && boardDecision && ocgBoard.tile(opponentFieldRef).legal) {
        ocgBoard.clickTile(opponentFieldRef);
        return;
      }
      if (opponent.field.fieldSpell && !opponent.field.fieldSpell.hidden && !opponent.field.fieldSpell.faceDown) {
        setInspectedCard(opponent.field.fieldSpell);
      }
      setPileModal({ owner: 'opponent', kind: 'field', inspectedIndex: null });
    },
    'opponent-extra-zone': () => setPileModal({ owner: 'opponent', kind: 'extra', inspectedIndex: null }),
    'own-field-zone': () => {
      if (ocg) {
        if (boardDecision && ocgBoard.tile(ownFieldRef).legal) {
          ocgBoard.clickTile(ownFieldRef);
          return;
        }
        if (me.field.fieldSpell) {
          setInspectedCard(me.field.fieldSpell);
          setSelection({ kind: 'spell', index: 5 });
        } else setPileModal({ owner: 'me', kind: 'field', inspectedIndex: null });
        return;
      }
      if (selectedHand && selection?.kind === 'hand' && isFieldSpell(selectedHand)) {
        act({ type: 'SET', handIndex: selection.index });
        return;
      }
      const currentFieldSpell = me.field.fieldSpell;
      if (
        currentFieldSpell?.faceDown &&
        Number(currentFieldSpell.setTurn ?? view.turn) < Number(view.turn) &&
        free &&
        ['MAIN1', 'MAIN2'].includes(view.phase)
      ) {
        act({ type: 'ACTIVATE_FIELD_SPELL' });
        return;
      }
      if (currentFieldSpell) setInspectedCard(currentFieldSpell);
      setPileModal({ owner: 'me', kind: 'field', inspectedIndex: null });
    },
    'own-extra-zone': () => setPileModal({ owner: 'me', kind: 'extra', inspectedIndex: null }),
    'own-grave-zone': () => setPileModal({ owner: 'me', kind: 'graveyard', inspectedIndex: null }),
    'own-banished-zone': () => setPileModal({ owner: 'me', kind: 'banished', inspectedIndex: null }),
    'own-deck-zone': () =>
      duelNotice({
        title: 'Seu Deck',
        description: `${Number(me.deckCount || 0)} carta(s) restantes no seu Deck. A ordem das cartas permanece oculta.`,
      }),
  };

  const nextPhaseCommand = () => ocgCommands.find((c) => !c.option && ['battle', 'main2', 'end'].includes(String(c.action.command)));

  // Ações do render atual, chamadas pelas funções estáveis de `handlers`.
  live.current = {
    zoneClick: handleZoneClick,
    handSelect: handleHandSelect,
    handPointerDown: (index, image, event) => handDrag.onPointerDown(index, image, event),
    pileInspect: (pile) => pileActions[pile](),
    attackDirect: () => ocgBoard.attackDirect(),
    selectPhase: (phase) => selectPhase(phase),
    nextPhase: () => {
      if (ocg) {
        const cmd = nextPhaseCommand();
        if (cmd) sendOcg(cmd.action);
      } else onAction({ type: 'ADVANCE_PHASE' });
    },
  };

  const relationLabelFor=(ref:FieldRef)=>{const matches=(r:FieldRef)=>r.controller===ref.controller&&r.location===ref.location&&r.sequence===ref.sequence;return (view.ocgVisual?.relations??[]).map((r,i)=>matches(r.source)||matches(r.target)?String(i+1):'').filter(Boolean).join('·');};
  const renderZone = (card: DuelCard | null, kind: 'monster' | 'spell', index: number, isOpponent: boolean) => {
    const isHidden = !card || Boolean(card.faceDown) || Boolean(card.hidden);
    const isDefense = kind === 'monster' && card && (card.position || 'attack') === 'defense';
    const ref = fieldRef(kind, index, isOpponent);
    const cue = zoneCue(ref);
    const blocked=Boolean(ocg&&((view.ocgVisual?.disabledMask??0)>>> (ref.controller*16+(kind==='spell'?8:0)+index)&1));
    const relationLabel=relationLabelFor(ref as FieldRef);
    const playable = ocgMain && !isOpponent && tileChoices(ocgPrompt, ref).length > 0;
    const canTarget = !ocg && isOpponent && kind === 'monster' && attackerSlot !== null && Boolean(card);
    const isSelected =
      !isOpponent &&
      ((selection?.kind === kind && selection.index === index) || (kind === 'monster' && tribute?.slots.includes(index)));
    const isTributeCandidate = !isOpponent && kind === 'monster' && Boolean(tribute) && Boolean(card);
    const className = [
      'zone',
      card ? 'occupied' : '',
      card && isHidden ? 'face-down-card' : '',
      isDefense ? 'defense-position' : '',
      isDefense && isHidden ? 'face-down-defense' : '',
      isSelected ? 'selected' : '',
      canTarget || isTributeCandidate ? 'targetable' : '',
      cue.cls,
      blocked?'md-visual-blocked':'',
      playable ? 'md-playable-card' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <BoardZoneButton
        key={`${isOpponent ? 'opp' : 'own'}-${kind}-${index}`}
        card={card}
        kind={kind}
        index={index}
        isOpponent={isOpponent}
        className={className}
        dropRef={dropKey(ref)}
        slot={ref as FieldRef}
        name={card ? cardNames.name(card) : ''}
        glow={cue.glow}
        mark={cue.mark}
        blocked={blocked}
        relationLabel={relationLabel}
        showInfoBadge={isPhoneLayout}
        onZoneClick={handlers.zoneClick}
        onOpenInfo={openCardInfo}
      />
    );
  };

  function renderSelectedActions() {
    if(ocg){
      if(!ocgPrompt||boardDecision)return null;
      const selectedCard=selectedHand??selectedMonster??selectedSpell;
      const ocgSelection=selection?{kind:selection.kind,card:selectedCard,ref:{controller:ownSeat,location:selection.kind==='hand'?2:selection.kind==='monster'?4:8,sequence:selectedCard?.index??selection.index}}:null;
      // Jogadas de cartas fora das zonas visíveis (Cemitério, Extra Deck...) ficam como botões nomeados.
      const offboard=ocgCommands.filter(c=>{if(!c.option)return false;const r=c.option.card??c.option;return !(renderedRefs.some(t=>t.controller===r.controller&&t.location===r.location&&t.sequence===r.sequence)||r.controller===ownSeat&&r.location===2&&me!.hand.some((card,i)=>(card.index??i)===r.sequence));});
      const hasContent=ocgMain&&(Boolean(selectedCard)||offboard.length>0);
      if(!hasContent)return null;
      return <OcgSelectedActions prompt={ocgPrompt} selection={ocgSelection} offboard={offboard} names={names} opponentHasMonsters={opponent!.field.monsters.some(Boolean)} isMyTurn={isMyTurn} phase={view.phase} ownSeat={ownSeat} send={sendOcg} choose={(choice,card)=>{setSelection(null);ocgBoard.choose(choice,card);}}/>;
    }
    if (tribute) {
      return (
        <ActionPrompt
          icon={DUEL_ACTION_ICONS[tribute.position === 'defense' ? 'summonDefense' : 'summonAttack']}
          tone="gold"
          title={`Ofereça ${tribute.needed} tributo${tribute.needed > 1 ? 's' : ''}`}
          detail={
            tribute.slots.length === tribute.needed
              ? 'Tudo pronto. Confirme para invocar.'
              : 'Clique nos monstros do seu campo que vão para o Cemitério.'
          }
          progress={{ done: tribute.slots.length, total: tribute.needed }}
        >
          <button
            type="button"
            className="btn btn-primary btn-small md-prompt-confirm"
            disabled={tribute.slots.length !== tribute.needed}
            onClick={() =>
              act({
                type: tribute.actionType,
                handIndex: tribute.handIndex,
                position: tribute.position,
                tributeSlots: tribute.slots,
              })
            }
          >
            {tribute.position === 'defense' ? 'Baixar' : 'Invocar'}
          </button>
          <button type="button" className="btn btn-outline btn-small md-prompt-cancel" onClick={() => setTribute(null)}>
            Cancelar
          </button>
        </ActionPrompt>
      );
    }

    if (selectedHand && selection?.kind === 'hand') {
      const index = selection.index;
      const def = effectFor(effects, selectedHand);
      if (isMonster(selectedHand)) {
        if (isRitualMonster(selectedHand)) {
          return null;
        }
        const lonHint = lonSpiritHintFor(index, view);
        if (lonHint) {
          const allowed =
            free &&
            ['MAIN1', 'MAIN2'].includes(view.phase) &&
            lonHint.candidates.length >= lonHint.count &&
            // `me` já foi garantido no topo; a função interna só perde o estreitamento do TS.
            (me?.field.monsters.some((m) => !m) || lonHint.fromField);
          const ready = allowed && lonBanishIndices.length === lonHint.count;
          const toggleBanish = (candidateIndex: number) => {
            setLonBanishIndices((prev) =>
              prev.includes(candidateIndex)
                ? prev.filter((item) => item !== candidateIndex)
                : prev.length < lonHint.count
                  ? [...prev, candidateIndex]
                  : prev,
            );
          };
          return (
            <>
              <ActionPrompt
                icon={DUEL_ACTION_ICONS.specialSummon}
                tone="gold"
                title={`Bana ${lonHint.count} monstro${lonHint.count > 1 ? 's' : ''} ${(lonHint.race || lonHint.attribute || '').toUpperCase()}`}
                detail={`${lonHint.race ? 'Tipo' : 'Atributo'} exigido · ${lonHint.fromField ? 'do seu campo (Spirit Elimination)' : 'do seu Cemitério'}. Escolha abaixo e a posição da invocação.`}
                progress={{ done: lonBanishIndices.length, total: lonHint.count }}
              />
              {lonHint.candidates.map((entry) => (
                <label key={entry.index} className="summon-material-option md-choice-chip">
                  <input
                    type="checkbox"
                    data-lon-banish={entry.index}
                    checked={lonBanishIndices.includes(entry.index)}
                    onChange={() => toggleBanish(entry.index)}
                  />
                  <span>{cardNames.name(entry)}</span>
                </label>
              ))}
              {(['attack', 'defense'] as const).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  className={`btn ${pos === 'attack' ? 'btn-primary' : 'btn-outline'} btn-small`}
                  data-lon-spirit-position={pos}
                  disabled={!ready}
                  onClick={() =>
                    act({
                      type: 'LON_SPIRIT_SUMMON',
                      handIndex: index,
                      position: pos,
                      ...(lonHint.fromField
                        ? { banishFieldSlots: lonBanishIndices }
                        : { banishGraveIndices: lonBanishIndices }),
                    })
                  }
                >
                  {actionIcon('specialSummon')}
                  {pos === 'attack' ? 'Especial em Ataque' : 'Especial em Defesa'}
                </button>
              ))}
            </>
          );
        }

        if (isGateGuardianCard(selectedHand)) {
          const gateReady = canGateGuardianSummon(index, view);
          return (
            <button
              type="button"
              className="btn btn-primary btn-small"
              data-hand-gate-guardian="1"
              data-hand-index={index}
              disabled={!gateReady}
              onClick={() => act({ type: 'GATE_GUARDIAN_SUMMON', handIndex: index })}
            >
              {actionIcon('specialSummon')}
              Invocar Gate Guardian
            </button>
          );
        }

        if (isMothEvolutionCard(def)) {
          const mothReady = canMothEvolutionSummon(index, view);
          return (
            <>
              <button
                type="button"
                className="btn btn-primary btn-small"
                data-hand-moth-evolution="attack"
                data-hand-index={index}
                disabled={!mothReady}
                onClick={() => act({ type: 'MOTH_EVOLUTION_SUMMON', handIndex: index, position: 'attack' })}
              >
                {actionIcon('specialSummon')}
                Evoluir em Ataque
              </button>
              <button
                type="button"
                className="btn btn-outline btn-small"
                data-hand-moth-evolution="defense"
                data-hand-index={index}
                disabled={!mothReady}
                onClick={() => act({ type: 'MOTH_EVOLUTION_SUMMON', handIndex: index, position: 'defense' })}
              >
                {actionIcon('summonDefense')}
                Evoluir em Defesa
              </button>
            </>
          );
        }

        if (def?.toonMonster) {
          const toonReady = canToonSummon(index, view);
          return (
            <>
              <button
                type="button"
                className="btn btn-primary btn-small"
                data-hand-summon-type="TOON_SUMMON"
                data-hand-summon-position="attack"
                data-hand-index={index}
                disabled={!toonReady}
                onClick={() => startSummon(index, selectedHand, 'attack')}
              >
                {actionIcon('summonAttack')}
                Invocar Toon (Ataque)
              </button>
              <button
                type="button"
                className="btn btn-outline btn-small"
                data-hand-summon-type="TOON_SUMMON"
                data-hand-summon-position="defense"
                data-hand-index={index}
                disabled={!toonReady}
                onClick={() => startSummon(index, selectedHand, 'defense')}
              >
                {actionIcon('summonDefense')}
                Invocar Toon (Defesa)
              </button>
            </>
          );
        }

        const summonable = canNormalSummon(selectedHand, me as DuelPlayerState, view, def);
        const canSetNormal = summonable && !EGYPTIAN_GOD_IDS.includes(Number(selectedHand.id)) && !def?.flipSummonOnly;
        const canSelfSpecial = canSelfSpecialSummon(index, view);
        const handEffect = handMonsterEffectFor(index, view);
        const isHandEffectMonster = def?.key === 'cocoon_of_evolution' || def?.key === 'thunder_dragon';
        return (
          <>
            <button type="button" className="btn btn-primary btn-small" disabled={!summonable} onClick={() => startSummon(index, selectedHand, 'attack')}>
              {actionIcon('summonAttack')}
              Invocar
            </button>
            <button type="button" className="btn btn-outline btn-small" disabled={!canSetNormal} onClick={() => startSummon(index, selectedHand, 'defense')}>
              {actionIcon('summonDefense')}
              Baixar
            </button>
            {canSelfSpecial ? (
              <>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  data-special-position="attack"
                  onClick={() => act({ type: 'SPECIAL_SUMMON', handIndex: index, position: 'attack' })}
                >
                  {actionIcon('specialSummon')}
                  Especial em Ataque
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  data-special-position="defense"
                  onClick={() => act({ type: 'SPECIAL_SUMMON', handIndex: index, position: 'defense' })}
                >
                  {actionIcon('specialSummon')}
                  Especial em Defesa
                </button>
              </>
            ) : null}
            {isHandEffectMonster ? (
              <button
                type="button"
                className="btn btn-outline btn-small"
                data-hand-card-action={def?.key === 'cocoon_of_evolution' ? 'cocoon' : 'monster-effect'}
                data-hand-index={index}
                disabled={!handEffect}
                onClick={() => act({ type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: index })}
              >
                {actionIcon('activateHandMonsterEffect')}
                {def?.key === 'cocoon_of_evolution' ? 'Equipar em Petit Moth' : 'Ativar efeito'}
              </button>
            ) : null}
          </>
        );
      }
      if (isSpell(selectedHand) || isTrap(selectedHand)) {
        const field = isFieldSpell(selectedHand);
        const summonKind = summonSpellKind(view, 'hand', index);
        const canActivate = isSpell(selectedHand) && canActivateHandSpell(selectedHand, me as DuelPlayerState, view, def, index);
        const canSet = canSetSpellTrap(selectedHand, me as DuelPlayerState, view);
        return (
          <>
            {isSpell(selectedHand) ? (
              <button
                type="button"
                className="btn btn-primary btn-small"
                disabled={!canActivate}
                onClick={() => {
                  if (summonKind) {
                    openWizard(summonKind, { from: 'hand', index });
                    return;
                  }
                  // Field Spell ativada vai com a face para cima para a Zona de Campo.
                  act(field ? { type: 'SET', handIndex: index } : { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: index });
                }}
              >
                {actionIcon(summonKind === 'fusion' ? 'fusionSummon' : summonKind === 'ritual' ? 'ritualSummon' : 'activateHandSpell')}
                Ativar
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-small"
              disabled={!canSet}
              onClick={() => act({ type: 'SET', handIndex: index, ...(field ? { faceDown: true } : {}) })}
            >
              {actionIcon('setSpellTrap')}
              Baixar
            </button>
          </>
        );
      }
      return null;
    }

    if (selectedMonster && selection?.kind === 'monster') {
      const slot = selection.index;
      const def = effectFor(effects, selectedMonster);
      const faceDown = Boolean(selectedMonster.faceDown || selectedMonster.hidden);
      const nextPosition = faceDown || selectedMonster.position === 'defense' ? 'attack' : 'defense';
      const attacking = canAttack(selectedMonster, view);
      const opponentHasMonsters = opponent!.field.monsters.some(Boolean);
      return (
        <>
          {attacking ? (
            <ActionPrompt
              icon={DUEL_ACTION_ICONS.attack}
              tone="red"
              title={opponentHasMonsters ? 'Escolha o alvo do ataque' : 'Campo do oponente vazio'}
              detail={
                opponentHasMonsters
                  ? def?.directAttack
                    ? 'Clique em um monstro do oponente ou ataque os pontos de vida direto.'
                    : 'Clique em um monstro do oponente para atacar.'
                  : 'Ataque direto os pontos de vida do oponente.'
              }
            >
              {!opponentHasMonsters || def?.directAttack ? (
                <button
                  type="button"
                  className="btn btn-primary btn-small md-prompt-confirm"
                  onClick={() => act({ type: 'ATTACK', attackerSlot: slot, targetSlot: null })}
                >
                  Ataque direto
                </button>
              ) : null}
              <button type="button" className="btn btn-outline btn-small md-prompt-cancel" onClick={() => setSelection(null)}>
                Cancelar
              </button>
            </ActionPrompt>
          ) : null}
          {canChangePosition(selectedMonster, view) ? (
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => act({ type: faceDown ? 'FLIP_SUMMON' : 'SET_POSITION', slot, position: nextPosition })}
            >
              {actionIcon(faceDown ? 'flipSummon' : 'changePosition')}
              {faceDown ? 'Virar' : nextPosition === 'defense' ? 'Modo Defesa' : 'Modo Ataque'}
            </button>
          ) : null}
          {canActivateFieldMonsterEffect(selectedMonster, view, def) ? (
            <button type="button" className="btn btn-outline btn-small" onClick={() => act({ type: 'ACTIVATE_EFFECT', source: 'monster', slot })}>
              {actionIcon('activateFieldEffect')}
              Ativar efeito
            </button>
          ) : null}
        </>
      );
    }

    if (selectedSpell && selection?.kind === 'spell') {
      const slot = selection.index;
      const def = effectFor(effects, selectedSpell);
      const summonKind = selectedSpell.faceDown ? summonSpellKind(view, 'spell', slot) : null;
      if (summonKind) {
        return free && ['MAIN1', 'MAIN2'].includes(view.phase) ? (
          <button type="button" className="btn btn-primary btn-small" onClick={() => openWizard(summonKind, { from: 'spell', index: slot })}>
            {actionIcon(summonKind === 'fusion' ? 'fusionSummon' : 'ritualSummon')}
            Ativar Magia de {summonKind === 'fusion' ? 'Fusão' : 'Ritual'}
          </button>
        ) : (
          <ActionPrompt
            icon={DUEL_ACTION_ICONS[summonKind === 'fusion' ? 'fusionSummon' : 'ritualSummon']}
            tone="muted"
            title={`Magia de ${summonKind === 'fusion' ? 'Fusão' : 'Ritual'} ainda não`}
            detail="Ela só pode ser ativada na sua Fase Principal (MP1 ou MP2)."
          />
        );
      }
      return canActivateSetCard(selectedSpell, view, def) ? (
        <button type="button" className="btn btn-primary btn-small" onClick={() => act({ type: 'ACTIVATE_EFFECT', source: 'spell', slot })}>
          {actionIcon('activateSpellTrap')}
          Ativar
        </button>
      ) : (
        <ActionPrompt
          icon={DUEL_ACTION_ICONS.activateSpellTrap}
          tone="muted"
          title="Não dá para ativar agora"
          detail={
            Number(selectedSpell.setTurn ?? -1) === Number(view.turn)
              ? 'Carta baixada neste turno: espere o próximo turno para ativá-la.'
              : 'A condição do efeito ainda não foi cumprida (fase, corrente ou alvo).'
          }
        />
      );
    }
    if (free && ['MAIN1', 'MAIN2'].includes(view.phase) && activeFusionGate(view) && (me!.extraDeck ?? []).some(isFusionMonster)) {
      return (
        <button type="button" className="btn btn-primary btn-small" id="fusion-gate-summon-btn" onClick={() => openWizard('fusion', { from: 'gate' })}>
          {actionIcon('fusionSummon')}
          Invocar por Fusão com Fusion Gate
        </button>
      );
    }
    return null;
  }

  const isPhaseSelectable = (ph: string, idx: number) => {
    if(ocg)return Boolean(phaseCommand(ph));
    if (!free || idx <= currentPhaseIndex) return false;
    if (ph === 'DRAW' || ph === 'STANDBY') return false;
    // O jogador inicial não entra na Fase de Batalha no primeiro turno.
    if (ph === 'BATTLE' && view.turn === 1 && Number(view.firstPlayerId) === Number(view.viewerId)) return false;
    return true;
  };

  const ownScene = sceneForFieldCard(me.field.fieldSpell);
  const opponentScene = sceneForFieldCard(opponent.field.fieldSpell);
  const sceneCount = Number(Boolean(opponentScene)) + Number(Boolean(ownScene));
  const sceneMode = sceneCount === 2 ? 'split' : sceneCount === 1 ? 'single' : 'none';

  const selectedActions = renderSelectedActions();
  const hasSelectedActions = selectedActions !== null;
  const hasInspectedCard = Boolean(inspectedCard);
  // No celular (deitado ou em pé) o "i" de cada carta substitui o botão "Informações".
  const showHandInfoTrigger = isMobileTouch && !isPhoneLayout && hasInspectedCard && selection?.kind === 'hand';
  const showFieldInfoTrigger =
    isMobileTouch && !isPhoneLayout && hasInspectedCard && (selection?.kind === 'monster' || selection?.kind === 'spell');
  const inspectorOpen = compactInspector && hasInspectedCard && mobileInspectorOpen;
  const nextPhaseEndsTurn =
    view.phase === 'MAIN2' ||
    view.phase === 'END' ||
    (view.phase === 'MAIN1' && view.turn === 1 && Number(view.firstPlayerId) === Number(view.viewerId));
  const phaseSelectable = PHASE_ORDER.map((ph, idx) => (isPhaseSelectable(ph, idx) ? '1' : '0')).join('');
  const nextPhaseDisabled = ocg ? !nextPhaseCommand() : !free;
  // Atributos lidos pelo CSS mobile no lugar dos antigos `:has()` na raiz do tabuleiro.
  const handRows = me.hand.length >= 13 ? '3' : me.hand.length >= 7 ? '2' : undefined;
  const fieldSelected =
    selection?.kind !== 'hand' &&
    (((selection?.kind === 'monster' || selection?.kind === 'spell') && selection.index < 5) || (tribute?.slots.length ?? 0) > 0);

  return (
    <DuelSleeves.Provider value={sleeves}>
    <section
      id="duel-board-view"
      data-md-own-playmat={ownLook?.playmat_key || ''}
      data-md-opponent-playmat={rivalLook?.playmat_key || ''}
      data-md-hand-rows={handRows}
      data-md-field-selected={fieldSelected ? '' : undefined}
      className={
        [
          inspectorOpen ? 'card-inspector-open' : '',
          phaseMenuOpen ? 'md-mobile-phase-open' : '',
          ocgBoard.mode ? `md-ocg-picking md-ocg-${ocgBoard.mode}` : '',
          lowFx ? 'md-low-fx' : '',
        ]
          .filter(Boolean)
          .join(' ') || undefined
      }
    >
      <DuelChanceOverlay localizeName={cardNames.name} />
      {confirmSurrender ? (
        <DuelConfirmDialog
          title="Desistir do duelo?"
          message="Você perde a partida na hora e o adversário fica com a vitória. Não dá para desfazer."
          confirmLabel="Desistir"
          cancelLabel="Continuar duelando"
          danger
          onCancel={() => setConfirmSurrender(false)}
          onConfirm={() => {
            setConfirmSurrender(false);
            onAction({ type: 'SURRENDER' });
          }}
        />
      ) : null}
      <DuelCardMotion />
      <DuelTargetArrows />
      <DuelPhaseBanner
        phase={view.phase}
        turn={view.turn}
        title={PHASE_TITLES[view.phase] || view.phaseLabel || view.phase}
        isMyTurn={isMyTurn}
        hidden={view.status === 'finished'}
      />

      <div className="duel-top-actions">
        <div>
          <h2 id="duel-round-title">
            {view.status === 'finished' ? 'DUELO FINALIZADO' : PHASE_TITLES[view.phase] || view.phaseLabel || 'METADUEL'}
          </h2>
        </div>
        <div className="duel-top-right">
          <span id="turn-chip" className="turn-chip">TURNO {view.turn}</span>
          <span id="duel-clock">
            <DuelClockBadge />
          </span>
        </div>
      </div>

      <DuelSettingsMenu
        open={menuOpen}
        onToggle={toggleMenu}
        onClose={closeMenu}
        canSurrender={view.status === 'active'}
        onSurrender={askSurrender}
        autoFreeResponses={autoFreeResponses}
        onToggleAutoFree={toggleAutoFree}
        onOpenHistory={view.status==='active'&&view.ocgVisual?()=>{setMenuOpen(false);setHistoryDuelId(view.duelId);}:undefined}
      />
      {view.status==='active'&&historyDuelId===view.duelId&&<DuelHistoryDialog duelId={view.duelId} revision={view.ocgRevision??0} ownSeat={view.playerOrder.indexOf(view.viewerId)} onClose={()=>setHistoryDuelId(null)}/>}

      <div ref={boardRef} className="duel-board panel duel-board-reference" data-md-field-background={sceneMode}>
        <button
          type="button"
          ref={phaseToggleRef}
          id="md-mobile-phase-toggle"
          className="md-mobile-phase-toggle"
          aria-controls="phase-strip"
          aria-expanded={phaseMenuOpen}
          aria-label={phaseMenuOpen ? 'Fechar controles das fases do turno' : 'Abrir controles das fases do turno'}
          onClick={() => setPhaseMenuOpen((open) => !open)}
        >
          <span className="md-mobile-phase-icon" aria-hidden="true">⬡</span>
          <span className="md-mobile-phase-label">{PHASE_SHORT[view.phase] ?? 'FASES'}</span>
        </button>
        {sceneCount > 0 ? (
          <div id="md-field-scene-art" className="md-field-scene-art is-active" data-mode={sceneMode} aria-hidden="true">
            {opponentScene ? <div className="md-field-scene-layer" data-side="opponent" data-scene={opponentScene} /> : null}
            {ownScene ? <div className="md-field-scene-layer" data-side="own" data-scene={ownScene} /> : null}
          </div>
        ) : null}

        <DuelVisualOverlays boardRef={boardRef} />

        {ocg && (ocgBoard.mode === 'direct' || ocgBoard.confirm || ocgBoard.abort) ? (
          <div className={`md-ocg-board-actions${ocgBoard.mode === 'direct' ? ' md-ocg-direct-actions' : ''}`} role="group" aria-label="Escolha no campo">
            {ocgBoard.mode === 'direct' ? (
              <>
                <button type="button" className="md-ocg-confirm md-ocg-direct-button" onClick={ocgBoard.attackDirect}>Ataque direto</button>
                <button type="button" className="md-ocg-confirm md-ocg-monster-button" onClick={ocgBoard.chooseMonsterTarget}>Escolher monstro</button>
              </>
            ) : null}
            {ocgBoard.confirm ? (
              // Só quando dá para escolher menos que o máximo: um toque confirma o que já foi marcado.
              <button type="button" className="md-ocg-confirm" onClick={ocgBoard.confirm.onConfirm} aria-label={`Confirmar ${ocgBoard.confirm.count} carta(s)`}>
                ✓ {ocgBoard.confirm.count}
              </button>
            ) : null}
            {ocgBoard.abort ? (
              <button type="button" className="md-ocg-abort" onClick={ocgBoard.abort}>
                ✕ Cancelar
              </button>
            ) : null}
          </div>
        ) : null}
        {ocg ? <OcgWaitNotice view={view} isMyTurn={isMyTurn} /> : null}
        {ocg ? <OcgRevealWindow view={view} /> : null}
        {ocg && ocgPrompt && !ocgMain && !inlineDecision && !autoPassPending ? (
          <OcgDecisionWindow key={`${view.duelId}:${view.ocgRevision}`} prompt={ocgPrompt} view={view} names={names} ownSeat={ownSeat} minimized={ocgMinimized} onMinimize={setOcgMinimized} send={sendOcg} autoFreeResponses={autoFreeResponses} onAutoFree={()=>setAllResponsesDuelId(null)} />
        ) : null}
        {view.status === 'active' && !ocg ? (
          <>
            {view.pendingActivationReveal ? (
              <div className="duel-opponent-wait-notice md-wait-notice is-activation" role="status">
                <DuelIcon src={DUEL_ACTION_ICONS.activateSpellTrap} className="md-wait-icon" />
                <span>
                  Ativando <strong>{view.pendingActivationReveal.cardName || 'carta'}</strong>…
                </span>
              </div>
            ) : null}
            <PendingChoiceWindow view={view} onAction={onAction} />
            {!view.pendingChoice ? <OfferingSummonWindow view={view} me={me} onAction={onAction} /> : null}
            {!view.pendingChoice && !view.pendingOfferingSummon ? (
              <ChainWindow view={view} me={me} effects={effects} onAction={onAction} />
            ) : null}
            <FinalPhaseWindow view={view} me={me} effects={effects} onAction={onAction} />
            <SternMysticRevealWindow view={view} />
            {wizard && !view.chain && !view.pendingChoice ? (
              <SummonWizardWindow
                view={view}
                me={me}
                wizard={wizard}
                onChange={setWizard}
                onCancel={() => setWizard(null)}
                onAction={onAction}
              />
            ) : null}
          </>
        ) : null}

        <div className="duel-player-bars">
          <DuelPlayerBar
            side="opponent"
            username={opponent.username}
            userId={opponent.id}
            avatarUrl={opponent.avatarUrl}
            lifePoints={opponent.lifePoints}
            frameKey={rivalLook?.frame_key}
            nicknameColor={rivalLook?.nickname_color}
            directTarget={ocgBoard.mode === 'direct'}
            onAttackDirect={handlers.attackDirect}
          />
          <DuelPlayerBar
            side="own"
            username={me.username}
            userId={me.id}
            avatarUrl={me.avatarUrl}
            lifePoints={me.lifePoints}
            frameKey={ownLook?.frame_key}
            nicknameColor={ownLook?.nickname_color}
          />
        </div>

        <div className="duel-table-layout">
          <DuelCardInspector card={inspectedCard} cardNames={cardNames} compact={compactInspector} open={mobileInspectorOpen} onClose={closeInspector} />

          <div className="duel-playmat">
            <DuelPlaymatSurfaces
              ownArt={playmatArtFor(ownLook?.playmat_key, cosmeticArt)}
              opponentArt={playmatArtFor(rivalLook?.playmat_key, cosmeticArt)}
            />
            <div className="opponent-hand-row">
              <span className="mat-label">MÃO DO OPONENTE</span>
              <div className="opponent-hand-backs" id="opponent-hand-backs">
                {(opponent.revealedHand??[]).slice(0,10).map((card,i)=>(<button key={`revealed-${card.id}-${i}`} type="button" className="hand-back is-revealed" title="Carta revelada por efeito" onClick={()=>setInspectedCard(card)}><img src={boardCardArt(card.imageUrl)||CARD_BACK} alt={cardNames.name(card)||'Carta revelada'} referrerPolicy="no-referrer"/></button>))}
                {opponent.handRevealed && opponent.hand.length
                  ? opponent.hand.map((card, i) => (
                      <button key={i} type="button" className="hand-back is-revealed" onClick={() => setInspectedCard(card)}>
                        <img src={boardCardArt(card.imageUrl) || CARD_BACK} alt={cardNames.name(card) || 'Carta revelada'} referrerPolicy="no-referrer" />
                      </button>
                    ))
                  : Array.from({ length: Math.max(0,Math.min(opponent.handCount,10)-(opponent.revealedHand?.length??0)) }, (_, i) => (
                      <span key={i} className="hand-back" aria-hidden="true">
                        <SleeveBack side="opponent" alt="" draggable={false} />
                      </span>
                    ))}
              </div>
            </div>

            <div className="arena-special-zones" aria-label="Zonas auxiliares do campo de duelo">
              <PileZone id="opponent-deck-zone" className="opponent-pile-deck" icon={DUEL_ARENA_ICONS.deck} count={opponent.deckCount} label="DECK" cardBack={!opponent.publicDeckTop} topCard={opponent.publicDeckTop} reversed={duelState.ocgVisual?.deckReversed} onInspect={handlers.pileInspect} />
              <PileZone
                id="opponent-grave-zone"
                className="opponent-pile-grave"
                icon={DUEL_ARENA_ICONS.graveyard}
                count={opponent.graveyard.length}
                label="CEMITÉRIO"
                glyph="✥"
                topCard={opponent.graveyard[opponent.graveyard.length - 1] ?? null}
                onInspect={handlers.pileInspect}
              />
              <PileZone
                id="opponent-banished-zone"
                className="arena-banish-zone opponent-pile-banished"
                icon={DUEL_ARENA_ICONS.banished}
                count={opponent.banishedCount ?? opponent.banished.length}
                label="BANIDAS"
                glyph="⦸"
                topCard={opponent.banished[opponent.banished.length - 1] ?? null}
                onInspect={handlers.pileInspect}
              />
              <PileZone
                id="opponent-field-zone"
                className={`opponent-pile-field ${zoneCue(opponentFieldRef).cls}`}
                icon={DUEL_ARENA_ICONS.fieldZone}
                count={opponent.field.fieldSpell ? 1 : 0}
                label="CAMPO"
                glyph="✦"
                topCard={opponent.field.fieldSpell ?? null}
                counterSlot={opponentFieldRef as FieldRef}
                relationLabel={relationLabelFor(opponentFieldRef as FieldRef)}
                onInspect={handlers.pileInspect}
              />
              <PileZone id="opponent-extra-zone" className="opponent-pile-extra" icon={DUEL_ARENA_ICONS.extraDeck} count={opponent.extraDeckCount} label="EXTRA" glyph="◇" cardBack onInspect={handlers.pileInspect} />
              <PileZone
                id="own-field-zone"
                className={`own-pile-field ${zoneCue(ownFieldRef).cls}${ocgMain && tileChoices(ocgPrompt, ownFieldRef).length ? ' md-playable-card' : ''}`}
                icon={DUEL_ARENA_ICONS.fieldZone}
                count={me.field.fieldSpell ? 1 : 0}
                label="CAMPO"
                glyph="✦"
                topCard={me.field.fieldSpell ?? null}
                counterSlot={ownFieldRef as FieldRef}
                relationLabel={relationLabelFor(ownFieldRef as FieldRef)}
                onInspect={handlers.pileInspect}
              />
              <PileZone id="own-extra-zone" className="own-pile-extra" icon={DUEL_ARENA_ICONS.extraDeck} count={me.extraDeckCount ?? me.extraDeck?.length ?? 0} label="EXTRA" glyph="◇" cardBack onInspect={handlers.pileInspect} />
              <PileZone
                id="own-grave-zone"
                className="own-pile-grave"
                icon={DUEL_ARENA_ICONS.graveyard}
                count={me.graveyard.length}
                label="CEMITÉRIO"
                glyph="✥"
                topCard={me.graveyard[me.graveyard.length - 1] ?? null}
                onInspect={handlers.pileInspect}
              />
              <PileZone
                id="own-banished-zone"
                className="arena-banish-zone own-pile-banished"
                icon={DUEL_ARENA_ICONS.banished}
                count={me.banishedCount ?? me.banished.length}
                label="BANIDAS"
                glyph="⦸"
                topCard={me.banished[me.banished.length - 1] ?? null}
                onInspect={handlers.pileInspect}
              />
              <PileZone id="own-deck-zone" className="own-pile-deck" icon={DUEL_ARENA_ICONS.deck} count={me.deckCount} label="DECK" cardBack={!me.publicDeckTop} topCard={me.publicDeckTop} reversed={duelState.ocgVisual?.deckReversed} onInspect={handlers.pileInspect} />
            </div>

            <div className="field-area opponent-field">
              <div className="field-label-row">
                <span>CAMPO DO OPONENTE</span>
                <span>MONSTROS</span>
              </div>
              <div className="zone-row" id="opponent-monsters">
                {Array.from({ length: 5 }, (_, i) => renderZone(opponent.field.monsters[i] ?? null, 'monster', i, true))}
              </div>
              <div className="zone-row spell-zone-row" id="opponent-spells">
                {Array.from({ length: 5 }, (_, i) => renderZone(opponent.field.spells[i] ?? null, 'spell', i, true))}
              </div>
            </div>

            <DuelPhaseStrip
              phase={view.phase}
              selectable={phaseSelectable}
              nextDisabled={nextPhaseDisabled}
              nextEndsTurn={nextPhaseEndsTurn}
              stripRef={phaseStripRef}
              onCloseMenu={closePhaseMenu}
              onSelectPhase={handlers.selectPhase}
              onNextPhase={handlers.nextPhase}
            />

            <button
              type="button"
              className="mdm-card-info-trigger mdm-card-info-field"
              aria-label="Informações da carta selecionada no campo"
              title="Ver informações da carta selecionada"
              aria-controls="duel-card-inspector"
              aria-expanded={showFieldInfoTrigger && mobileInspectorOpen}
              hidden={!showFieldInfoTrigger}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setMobileInspectorOpen(true);
              }}
            >
              <DuelIcon src={DUEL_ARENA_ICONS.cardInfo} className="md-info-icon" />
              <span>Informações</span>
            </button>

            <div className="field-area own-field">
              <div className="field-label-row">
                <span>SUAS ZONAS</span>
                <span>MONSTROS · MAGIAS / ARMADILHAS</span>
              </div>
              <div className="zone-row" id="own-monsters">
                {Array.from({ length: 5 }, (_, i) => renderZone(me.field.monsters[i] ?? null, 'monster', i, false))}
              </div>
              <div className="zone-row spell-zone-row" id="own-spells">
                {Array.from({ length: 5 }, (_, i) => renderZone(me.field.spells[i] ?? null, 'spell', i, false))}
              </div>
            </div>

            <div className="hand-area">
              <div className="hand-heading">
                {!isLandscapeTouch ? (
                  <div ref={anchoredActionsRef} id="selected-card-actions" className="hand-actions" aria-label="Ações da carta selecionada">
                    {selectedActions}
                  </div>
                ) : null}
                <button
                  type="button"
                  className="mdm-card-info-trigger mdm-card-info-hand"
                  aria-label="Informações da carta selecionada na mão"
                  title="Ver informações da carta selecionada"
                  aria-controls="duel-card-inspector"
                  aria-expanded={showHandInfoTrigger && mobileInspectorOpen}
                  hidden={!showHandInfoTrigger}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMobileInspectorOpen(true);
                  }}
                >
                  <DuelIcon src={DUEL_ARENA_ICONS.cardInfo} className="md-info-icon" />
                  <span>Informações</span>
                </button>
              </div>

              <div className="hand-cards" id="own-hand" aria-label="Cartas na sua mão">
                {me.hand.map((card, idx) => (
                  <HandCardButton
                    key={`${card.instanceId ?? card.id}-${idx}`}
                    card={card}
                    index={idx}
                    selected={selection?.kind === 'hand' && selection.index === idx}
                    dragSource={droppedHand === idx}
                    playable={Boolean(ocg && handPlayable(ocgPrompt, { controller: ownSeat, location: 2, sequence: card.index ?? idx }))}
                    name={cardNames.name(card)}
                    showInfoBadge={isPhoneLayout}
                    onPointerDown={handlers.handPointerDown}
                    onSelect={handlers.handSelect}
                    onOpenInfo={openCardInfo}
                  />
                ))}
              </div>
            </div>

            <div
              id="duel-landscape-action-dock"
              className={`duel-landscape-action-dock${isLandscapeTouch && hasSelectedActions ? ' has-actions has-controls' : ''}`}
              role="group"
              aria-label="Ações da carta selecionada"
            >
              {isLandscapeTouch && hasSelectedActions ? (
                <div id="selected-card-actions" className="hand-actions" aria-label="Ações da carta selecionada">
                  {selectedActions}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <ArenaPileModal pileModal={pileModal} me={me} opponent={opponent} targets={(view.publicTargeting ?? []).filter(t=>t.kind==='effect').flatMap(t=>t.targets??[])} onClose={closePileModal} onInspectIndex={inspectPileIndex} />

      {/* Mesmas media queries que já ocultavam o rodapé no celular. No desktop ele permanece disponível. */}
      {!isPhoneLayout ? (
        <DuelBottomPanels log={view.log} isMyTurn={isMyTurn} phase={view.phase} opponentName={opponent.username} opponentId={opponent.id} ownName={me.username} ownId={me.id} />
      ) : null}
    </section>
    </DuelSleeves.Provider>
  );
}
