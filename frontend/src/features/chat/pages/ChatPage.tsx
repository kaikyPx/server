import { PlayerName, cachedPlayerLabel } from '@/components/shared/player-name/PlayerName';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import {
  Mail,
  Share2,
  Megaphone,
  MessageCircle,
  Search,
  SendHorizontal,
  Shield,
  Swords,
  Users,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { CACHE_TIMES, queryKeys } from "@/lib/queryClient";
import { toast } from "@/lib/toast";
import { useSession } from "@/features/auth/hooks/useSession";
import { fetchMyDecks } from "@/features/decks/services/decks.service";
import {
  isDuelReadyDeck,
  pickDefaultDeck,
} from "@/features/decks/utils/deckReadiness";
import { sendDuelChallenge } from "@/features/chat/services/duelChallenge.socket";
import {
  appendChatMessage,
  FALLBACK_MESSAGES_POLL_MS,
  FALLBACK_ONLINE_POLL_MS,
  useChatRealtime,
  type ChatCacheTarget,
} from "@/features/chat/hooks/useChatRealtime";
import { usePlayerAppearances } from "@/components/shared/cosmetics/cosmeticAppearance.store";
import {
  fetchAnnouncementsChat,
  fetchChatChannels,
  fetchClanChat,
  fetchClanInvites,
  fetchGlobalChat,
  fetchOnlinePlayers,
  fetchPrivateConversations,
  fetchPrivateMessages,
  respondClanInvite,
  sendAnnouncementChat,
  sendClanChat,
  sendGlobalChat,
  sendPrivateMessage,
} from "@/features/chat/services/chat.service";
import "./ChatPage.css";
import SocialLinks, { OfficialSocialLinks } from "./SocialLinks";

type ChatChannel = "global" | "clan" | "announcements" | "private" | "social";

type ChatTarget = { id: number; username: string };

/** Estado de navegação que outras telas (ex.: ações de membro do clã) usam para abrir o chat. */
export interface ChatNavigationState {
  channel?: "clan";
  privateUser?: ChatTarget;
  challengeUser?: ChatTarget;
}

/** Mensagens do mesmo autor com até 5 min de intervalo aparecem agrupadas, sem repetir avatar e nome. */
const GROUP_WINDOW_MS = 5 * 60 * 1000;
/** Distância do fim do feed (px) dentro da qual novas mensagens rolam a tela sozinhas. */
const STICK_TO_BOTTOM_PX = 120;
/** Altura mínima do chat (px) quando a tela é baixa demais. */
const MIN_SHELL_HEIGHT = 220;
/** Com o teclado aberto sobra pouca tela (principalmente deitado): aceita um chat mais baixo. */
const MIN_SHELL_HEIGHT_TYPING = 110;
/** Diferença (px) entre a página e a área visível a partir da qual consideramos o teclado aberto. */
const KEYBOARD_MIN_HEIGHT = 120;

function readChatTarget(value: unknown): ChatTarget | null {
  if (!value || typeof value !== "object") return null;
  const { id, username } = value as Record<string, unknown>;
  const numericId = Number(id);
  if (
    !Number.isSafeInteger(numericId) ||
    numericId <= 0 ||
    typeof username !== "string"
  )
    return null;
  return { id: numericId, username };
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Avatar({
  url,
  name,
  frame,
  className,
}: {
  url?: string | null;
  name: string;
  frame?: string | null;
  className: string;
}) {
  return (
    <span
      className={`${className} md-avatar-portrait`}
      data-md-frame={frame || undefined}
    >
      {url ? (
        <img className="avatar-image" src={url} alt="" loading="lazy" />
      ) : (
        (name || "?").slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

const CHANNEL_META: Record<ChatChannel, { label: string; icon: ReactNode }> = {
  global: { label: "Geral", icon: <MessageCircle aria-hidden="true" /> },
  clan: { label: "Clã", icon: <Shield aria-hidden="true" /> },
  announcements: { label: "Anúncios", icon: <Megaphone aria-hidden="true" /> },
  private: { label: "Privado", icon: <Mail aria-hidden="true" /> },
  social: { label: "Indicações", icon: <Share2 aria-hidden="true" /> },
};

export default function ChatPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: sessionUser } = useSession();
  const location = useLocation();
  const [initialTargets] = useState(() => {
    const state = (location.state ?? {}) as ChatNavigationState;
    return {
      channel: state.channel === "clan" ? "clan" as const : undefined,
      privateUser: readChatTarget(state.privateUser),
      challengeUser: readChatTarget(state.challengeUser),
    };
  });

  const [channel, setChannel] = useState<ChatChannel>(
    initialTargets.privateUser ? "private" : initialTargets.channel ?? "global",
  );
  const [privateTarget, setPrivateTarget] = useState<{
    id: number;
    username: string;
  } | null>(initialTargets.privateUser);
  const [draft, setDraft] = useState("");
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceBody, setAnnounceBody] = useState("");
  const [peopleSearch, setPeopleSearch] = useState("");
  const [playersOpen, setPlayersOpen] = useState(false);

  const [challengeTarget, setChallengeTarget] = useState<{
    id: number;
    username: string;
  } | null>(initialTargets.challengeUser);

  // Consome o estado de navegação para que recarregar a página não reabra a conversa/desafio.
  useEffect(() => {
    if (location.state)
      navigate(location.pathname, { replace: true, state: null });
  }, []); // só na montagem: o alvo inicial já foi lido no useState
  const [challengeDeckChoice, setChallengeDeckChoice] = useState("");

  const realtimeConnected = useChatRealtime(qc);

  const channelsQuery = useQuery({
    queryKey: ["chat", "channels"],
    queryFn: fetchChatChannels,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const onlineQuery = useQuery({
    queryKey: ["chat", "online"],
    queryFn: fetchOnlinePlayers,
    staleTime: CACHE_TIMES.REALTIME.staleTime,
    // Com o socket, a lista só é refeita quando o servidor avisa que mudou.
    refetchInterval: realtimeConnected ? false : FALLBACK_ONLINE_POLL_MS,
    refetchIntervalInBackground: false,
  });

  const invitesQuery = useQuery({
    queryKey: ["chat", "invites"],
    queryFn: fetchClanInvites,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const privateListQuery = useQuery({
    queryKey: ["chat", "private-list"],
    queryFn: fetchPrivateConversations,
    enabled: channel === "private",
    staleTime: CACHE_TIMES.REALTIME.staleTime,
  });

  const decksQuery = useQuery({
    queryKey: queryKeys.decks.mine,
    queryFn: fetchMyDecks,
    enabled: Boolean(challengeTarget),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const myClan = channelsQuery.data?.myClan ?? null;
  const canAnnounce = Boolean(channelsQuery.data?.canAnnounce);

  const messagesQuery = useQuery({
    queryKey: [
      "chat",
      "messages",
      channel,
      myClan?.id ?? 0,
      privateTarget?.id ?? 0,
    ],
    enabled: channel !== "social",
    queryFn: async () => {
      if (channel === "social") return {messages: []};
      if (channel === "clan") return myClan ? fetchClanChat(myClan.id) : { messages: [] };
      if (channel === "announcements") return fetchAnnouncementsChat();
      if (channel === "private") {
        if (!privateTarget) return { messages: [] };
        return fetchPrivateMessages(privateTarget.id);
      }
      return fetchGlobalChat();
    },
    staleTime: CACHE_TIMES.REALTIME.staleTime,
    // Mensagens novas chegam pelo socket; o polling fica só de reserva sem conexão.
    refetchInterval: realtimeConnected ? false : FALLBACK_MESSAGES_POLL_MS,
    refetchIntervalInBackground: false,
  });

  // Fecha a gaveta de jogadores com Esc (celular e telas estreitas).
  useEffect(() => {
    if (!playersOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlayersOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playersOpen]);

  // Desafio recebido e início da partida ficam no DuelChallengeCenter (vale em qualquer tela).
  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      // O destino é fixado no envio: trocar de canal durante a requisição não desvia a mensagem.
      if (channel === "clan") {
        if (!myClan) throw new Error("Clã indisponível");
        const target: ChatCacheTarget = { channel: "clan", clanId: myClan.id };
        return { target, response: await sendClanChat(myClan.id, text) };
      }
      if (channel === "private" && privateTarget) {
        const target: ChatCacheTarget = {
          channel: "private",
          conversationUserId: privateTarget.id,
        };
        return { target, response: await sendPrivateMessage(privateTarget.id, text) };
      }
      const target: ChatCacheTarget = { channel: "global" };
      return { target, response: await sendGlobalChat(text) };
    },
    onSuccess: async ({ target, response }) => {
      setDraft("");
      stickToBottomRef.current = true;
      // A resposta já traz a mensagem; sem ela (publicação falhou no servidor), refaz o GET.
      if (response.message) appendChatMessage(qc, target, response.message);
      else await qc.invalidateQueries({ queryKey: ["chat", "messages"] });
      if (target.channel === "private")
        await qc.invalidateQueries({ queryKey: ["chat", "private-list"] });
    },
    onError: (err) => {
      toast({
        title: "Mensagem não enviada",
        description:
          err instanceof ApiError ? err.message : "Aguarde alguns segundos.",
        variant: "warning",
      });
    },
  });

  const announceMutation = useMutation({
    mutationFn: () =>
      sendAnnouncementChat(announceTitle.trim(), announceBody.trim()),
    onSuccess: async (response) => {
      setAnnounceTitle("");
      setAnnounceBody("");
      stickToBottomRef.current = true;
      if (response.message)
        appendChatMessage(qc, { channel: "announcements" }, response.message);
      else await qc.invalidateQueries({ queryKey: ["chat", "messages"] });
      toast({ title: "Anúncio publicado!", variant: "success" });
    },
    onError: (err) => {
      toast({
        title: "Erro ao publicar anúncio",
        description:
          err instanceof ApiError ? err.message : "Verifique os campos.",
        variant: "destructive",
      });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: ({
      inviteId,
      decision,
    }: {
      inviteId: number;
      decision: "accept" | "decline";
    }) => respondClanInvite(inviteId, decision),
    onSuccess: async (_res, vars) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["chat", "invites"] }),
        qc.invalidateQueries({ queryKey: ["chat", "channels"] }),
        qc.invalidateQueries({ queryKey: queryKeys.clans.mine }),
      ]);
      toast({
        title:
          vars.decision === "accept"
            ? "Convite de clã aceito!"
            : "Convite recusado",
        variant: "success",
      });
    },
  });

  const messages = messagesQuery.data?.messages ?? [];
  const onlinePlayers = onlineQuery.data?.players ?? [];
  const invites = invitesQuery.data?.invites ?? [];
  const conversations = privateListQuery.data?.conversations ?? [];
  const readyDecks = useMemo(
    () => (decksQuery.data?.data ?? []).filter(isDuelReadyDeck),
    [decksQuery.data],
  );
  const challengeDeckId =
    challengeDeckChoice || String(pickDefaultDeck(readyDecks)?.id ?? "");

  const filteredPlayers = useMemo(() => {
    const term = peopleSearch.trim().toLowerCase();
    if (!term) return onlinePlayers;
    return onlinePlayers.filter((p) =>
      String(p?.username || "")
        .toLowerCase()
        .includes(term),
    );
  }, [onlinePlayers, peopleSearch]);

  // Moldura e cor do nome de quem está na tela: um registro só, buscado em lote pelo store global.
  const appearances = usePlayerAppearances([
    ...messages.map((m) => m.userId),
    ...filteredPlayers.map((p) => p.id),
  ]);

  // Rolagem do feed: abre no fim e acompanha mensagens novas enquanto o jogador estiver perto do fim.
  const feedRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const feedKey = `${channel}:${privateTarget?.id ?? 0}`;
  useEffect(() => {
    stickToBottomRef.current = true;
  }, [feedKey]);
  const lastMessageId = messages.length ? messages[messages.length - 1].id : 0;
  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (feed && stickToBottomRef.current) feed.scrollTop = feed.scrollHeight;
  }, [lastMessageId, feedKey, messages.length]);
  const onFeedScroll = () => {
    const feed = feedRef.current;
    if (!feed) return;
    stickToBottomRef.current =
      feed.scrollHeight - feed.scrollTop - feed.clientHeight <
      STICK_TO_BOTTOM_PX;
  };

  // Altura do chat = o que sobra da área visível abaixo do topo dele, descontando a barra
  // inferior do app. Medido na hora: barra do navegador, topo do app expandido/recolhido,
  // rotação e teclado virtual mudam isso. No iPhone e no Chrome Android atual o teclado não
  // encolhe a página, só a área visível (visualViewport) — por isso a conta usa ela.
  const shellRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const visual = window.visualViewport;
    let frame = 0;
    let lastKeyboardOpen = false;
    const measure = () => {
      const visibleHeight = visual
        ? Math.min(visual.height, window.innerHeight)
        : window.innerHeight;
      const keyboardOpen =
        window.innerHeight - visibleHeight > KEYBOARD_MIN_HEIGHT;
      // Ao abrir/fechar o teclado o layout da página só assenta no quadro seguinte
      // (o chat sai/volta do modo tela cheia): mede de novo depois.
      if (keyboardOpen !== lastKeyboardOpen) {
        lastKeyboardOpen = keyboardOpen;
        requestAnimationFrame(() => requestAnimationFrame(schedule));
      }
      // Com o teclado aberto a barra inferior do app só roubaria espaço da conversa.
      document.body.classList.toggle("mdc-keyboard-open", keyboardOpen);
      // Deitado, teclado + barra superior do app não deixam espaço: o chat cobre a área
      // visível inteira enquanto o teclado estiver aberto.
      const fullscreen =
        keyboardOpen && Boolean(shell.closest(".md-shell-landscape"));
      document.body.classList.toggle("mdc-keyboard-fullscreen", fullscreen);
      const feed = feedRef.current;
      if (fullscreen) {
        shell.style.setProperty(
          "--mdc-fit-h",
          `${Math.floor(visibleHeight)}px`,
        );
        shell.style.setProperty(
          "--mdc-visible-top",
          `${Math.round(visual?.offsetTop ?? 0)}px`,
        );
        if (feed && stickToBottomRef.current)
          feed.scrollTop = feed.scrollHeight;
        return;
      }

      const page = shell.parentElement;
      const top = shell.getBoundingClientRect().top + window.scrollY;
      const nav = document.querySelector<HTMLElement>(".md-mobile-bottom-nav");
      const navHeight =
        nav && getComputedStyle(nav).display !== "none"
          ? nav.getBoundingClientRect().height
          : 0;
      const gap = page
        ? parseFloat(getComputedStyle(page).paddingBottom) || 0
        : 0;
      const height = Math.floor(visibleHeight - top - navHeight - gap);
      shell.style.setProperty(
        "--mdc-fit-h",
        `${Math.max(height, keyboardOpen ? MIN_SHELL_HEIGHT_TYPING : MIN_SHELL_HEIGHT)}px`,
      );

      // O navegador rola a página para mostrar o campo; com o chat já do tamanho da área
      // visível, volta ao topo para não esconder o cabeçalho.
      if (keyboardOpen && window.scrollY > 0) window.scrollTo(0, 0);
      if (feed && stickToBottomRef.current) feed.scrollTop = feed.scrollHeight;
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    visual?.addEventListener("resize", schedule);
    // A animação de entrada da página move o chat; mede de novo quando ela termina.
    shell.parentElement?.addEventListener("animationend", schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    document
      .querySelectorAll(".md-shell-topbar, .main-area > :not(#view-chat)")
      .forEach((el) => observer.observe(el));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      visual?.removeEventListener("resize", schedule);
      shell.parentElement?.removeEventListener("animationend", schedule);
      observer.disconnect();
      document.body.classList.remove(
        "mdc-keyboard-open",
        "mdc-keyboard-fullscreen",
      );
    };
  }, []);

  const challengeMutation = useMutation({
    mutationFn: ({
      userId,
      deckId,
    }: {
      userId: number;
      deckId: number;
      username: string;
    }) => sendDuelChallenge(userId, deckId),
    onSuccess: (_ack, vars) => {
      toast({
        title: `Desafio enviado para ${cachedPlayerLabel(vars.username)}!`,
        description: "Aguardando resposta do duelista.",
        variant: "success",
      });
      closeChallengeDialog();
    },
    onError: (err) => {
      toast({
        title: "Erro ao desafiar",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    },
  });

  function openChallengeDialog(target: { id: number; username: string }) {
    setChallengeDeckChoice("");
    setChallengeTarget(target);
    setPlayersOpen(false);
  }

  function closeChallengeDialog() {
    setChallengeTarget(null);
    setChallengeDeckChoice("");
  }

  function openPrivateChat(target: { id: number; username: string }) {
    setChannel("private");
    setPrivateTarget(target);
    setPlayersOpen(false);
  }

  const submitDuelChallenge = () => {
    if (!challengeTarget || !challengeDeckId || challengeMutation.isPending)
      return;
    challengeMutation.mutate({
      userId: challengeTarget.id,
      deckId: Number(challengeDeckId),
      username: challengeTarget.username,
    });
  };

  const channelTitle =
    channel === "social" ? "Indicações" : channel === "clan" && myClan
      ? `Clã ${myClan.name}`
      : channel === "announcements"
        ? "Anúncios oficiais"
        : channel === "private"
          ? privateTarget
            ? privateTarget.username
            : "Mensagens privadas"
          : "Chat geral";
  const channelSubtitle =
    channel === "social" ? "Convide novos duelistas e acompanhe suas recompensas." : channel === "clan"
      ? "Canal exclusivo dos membros da sua aliança."
      : channel === "announcements"
        ? "Comunicados oficiais da administração do MetaDuel."
        : channel === "private"
          ? privateTarget
            ? "Conversa privada · só vocês dois veem"
            : "Mensagens diretas entre duelistas."
          : "Converse com todos os duelistas do Meta Duel.";

  const composerBlocked = (channel === "private" && !privateTarget) || (channel === "clan" && !myClan);
  const showSubbar =
    (channel === "private" && conversations.length > 0) || invites.length > 0;

  return (
    <section
      className="view active mdc-page"
      id="view-chat"
      aria-label="Chat do MetaDuel"
    >
      <div
        className={`mdc-shell${playersOpen ? " is-players-open" : ""}${showSubbar ? " has-subbar" : ""}`}
        id="md-chat-shell"
        ref={shellRef}
      >
        <header className="mdc-topbar">
          <nav className="mdc-tabs" aria-label="Canais de chat">
            {(Object.keys(CHANNEL_META) as ChatChannel[]).map((key) => {
              const meta = CHANNEL_META[key];
              const disabled = key === "clan" && !myClan;
              return (
                <button
                  key={key}
                  type="button"
                  className={`mdc-tab${channel === key ? " is-active" : ""}`}
                  data-chat-channel={key}
                  aria-pressed={channel === key}
                  disabled={disabled}
                  title={
                    disabled
                      ? "Entre em um clã para usar este canal"
                      : undefined
                  }
                  onClick={() => setChannel(key)}
                >
                  {meta.icon}
                  <span>
                    {key === "clan" && myClan
                      ? `Clã [${myClan.tag}]`
                      : meta.label}
                  </span>
                </button>
              );
            })}
          </nav>
          <OfficialSocialLinks />
          <button
            type="button"
            className="mdc-online-toggle"
            aria-expanded={playersOpen}
            aria-controls="md-chat-presence"
            onClick={() => setPlayersOpen((v) => !v)}
          >
            <Users aria-hidden="true" />
            <span className="mdc-online-toggle-label">Online</span>
            <b>{onlinePlayers.length}</b>
          </button>
        </header>

        {showSubbar ? (
          <div className="mdc-subbar">
            {channel === "private" && conversations.length > 0 ? (
              <div
                className="mdc-conversations"
                id="md-chat-private-list"
                aria-label="Conversas recentes"
              >
                {conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    className={`mdc-conversation${privateTarget?.id === conv.id ? " is-active" : ""}`}
                    onClick={() =>
                      setPrivateTarget({ id: conv.id, username: conv.username })
                    }
                  >
                    <Avatar
                      url={conv.avatarUrl}
                      name={conv.username}
                      className="mdc-conversation-avatar"
                    />
                    <span>{<PlayerName name={conv.username} userId={conv.id}/>}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {invites.length > 0 ? (
              <div
                className="mdc-invites"
                id="md-chat-invites"
                aria-live="polite"
              >
                {invites.map((inv) => (
                  <div key={inv.id} className="mdc-invite">
                    <Shield aria-hidden="true" />
                    <p>
                      <strong>
                        [{inv.clanTag}] {inv.clanName}
                      </strong>
                      <small>Convite de {<PlayerName name={inv.senderName}/>}</small>
                    </p>
                    <button
                      type="button"
                      className="mdc-btn mdc-btn-gold"
                      disabled={inviteMutation.isPending}
                      onClick={() =>
                        inviteMutation.mutate({
                          inviteId: inv.id,
                          decision: "accept",
                        })
                      }
                    >
                      Aceitar
                    </button>
                    <button
                      type="button"
                      className="mdc-btn mdc-btn-ghost"
                      disabled={inviteMutation.isPending}
                      onClick={() =>
                        inviteMutation.mutate({
                          inviteId: inv.id,
                          decision: "decline",
                        })
                      }
                    >
                      Recusar
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mdc-body">
          <main className="mdc-main">
            <header className="mdc-main-head">
              <span className="mdc-main-icon" id="md-chat-title-icon">
                {CHANNEL_META[channel].icon}
              </span>
              <div className="mdc-main-copy">
                <h2 id="md-chat-title">{channel === "private" && privateTarget ? <PlayerName name={privateTarget.username} userId={privateTarget.id}/> : channelTitle}</h2>
                <p id="md-chat-subtitle">{channelSubtitle}</p>
              </div>
              {channel === "private" && privateTarget ? (
                <button
                  type="button"
                  className="mdc-icon-btn"
                  title={`Desafiar ${cachedPlayerLabel(privateTarget.username,privateTarget.id)} para duelo casual`}
                  aria-label={`Desafiar ${cachedPlayerLabel(privateTarget.username,privateTarget.id)} para duelo casual`}
                  onClick={() => openChallengeDialog(privateTarget)}
                >
                  <Swords aria-hidden="true" />
                </button>
              ) : null}
            </header>

            {channel === "social" ? <SocialLinks /> : <>
            <div
              className="mdc-feed"
              id="md-chat-feed"
              ref={feedRef}
              onScroll={onFeedScroll}
              role="log"
              aria-label="Mensagens"
              aria-live="polite"
            >
              {channel === "clan" && !myClan ? (
                <div className="mdc-empty"><p>{channelsQuery.isPending ? "Carregando seu clã…" : "Canal do clã indisponível."}</p></div>
              ) : composerBlocked ? (
                <div className="mdc-empty">
                  <Mail aria-hidden="true" />
                  <p>
                    {conversations.length
                      ? "Escolha uma conversa acima ou toque em ✉ ao lado de um jogador online."
                      : "Toque em ✉ ao lado de um jogador online para começar uma conversa privada."}
                  </p>
                  <button
                    type="button"
                    className="mdc-btn mdc-btn-ghost mdc-empty-cta"
                    onClick={() => setPlayersOpen(true)}
                  >
                    <Users aria-hidden="true" /> Ver jogadores online
                  </button>
                </div>
              ) : messagesQuery.isPending ? (
                <div className="mdc-empty">
                  <p>Conectando…</p>
                </div>
              ) : messages.length === 0 ? (
                <div className="mdc-empty">
                  {CHANNEL_META[channel].icon}
                  <p>
                    Nenhuma mensagem neste canal ainda. Seja o primeiro a
                    conversar!
                  </p>
                </div>
              ) : (
                messages.map((m, idx) => {
                  const isOwn = Boolean(
                    sessionUser && Number(m.userId) === Number(sessionUser.id),
                  );
                  const look = appearances[Number(m.userId)];
                  const prev = idx > 0 ? messages[idx - 1] : null;
                  const grouped = Boolean(
                    prev &&
                    !m.title &&
                    Number(prev.userId) === Number(m.userId) &&
                    new Date(m.createdAt).getTime() -
                      new Date(prev.createdAt).getTime() <
                      GROUP_WINDOW_MS,
                  );
                  return (
                    <article
                      key={m.id}
                      className={`mdc-msg${isOwn ? " is-own" : ""}${grouped ? " is-grouped" : ""}${m.title ? " is-announcement" : ""}`}
                    >
                      {grouped ? (
                        <span
                          className="mdc-msg-avatar-spacer"
                          aria-hidden="true"
                        />
                      ) : (
                        <Avatar
                          url={m.avatarUrl}
                          name={m.username || "?"}
                          frame={look?.frame_key}
                          className="mdc-msg-avatar"
                        />
                      )}
                      <div className="mdc-msg-body">
                        {grouped ? null : (
                          <div className="mdc-msg-head">
                            <button
                              type="button"
                              className="mdc-msg-name"
                              data-md-cosmetic-color={
                                look?.nickname_color || undefined
                              }
                              onClick={() =>
                                m.userId && navigate(`/perfil/${m.userId}`)
                              }
                            >
                              {<PlayerName name={m.username || "Duelista"} userId={m.userId}/>}
                            </button>
                            <time dateTime={m.createdAt}>
                              {formatTime(m.createdAt)}
                            </time>
                          </div>
                        )}
                        <div
                          className="mdc-bubble"
                          title={grouped ? formatTime(m.createdAt) : undefined}
                        >
                          {m.title ? (
                            <strong className="mdc-bubble-title">
                              {m.title}
                            </strong>
                          ) : null}
                          <p>{m.message}</p>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {channel === "announcements" ? (
              canAnnounce ? (
                <form
                  id="md-announcement-form"
                  className="mdc-composer mdc-composer-announce"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (announceTitle.trim() && announceBody.trim())
                      announceMutation.mutate();
                  }}
                >
                  <input
                    className="mdc-input"
                    maxLength={120}
                    required
                    placeholder="Título do anúncio oficial…"
                    aria-label="Título do anúncio"
                    value={announceTitle}
                    onChange={(e) => setAnnounceTitle(e.target.value)}
                  />
                  <div className="mdc-composer-row">
                    <input
                      className="mdc-input"
                      maxLength={400}
                      required
                      placeholder="Conteúdo do anúncio…"
                      aria-label="Conteúdo do anúncio"
                      value={announceBody}
                      onChange={(e) => setAnnounceBody(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="mdc-send"
                      disabled={announceMutation.isPending}
                    >
                      <Megaphone aria-hidden="true" />
                      <span>Publicar</span>
                    </button>
                  </div>
                </form>
              ) : (
                <p className="mdc-readonly">
                  <Megaphone aria-hidden="true" /> Só a administração publica
                  neste canal.
                </p>
              )
            ) : (
              <form
                id="md-chat-form"
                className="mdc-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  const text = draft.trim();
                  if (!text || composerBlocked) return;
                  sendMutation.mutate(text);
                }}
              >
                <label className="sr-only" htmlFor="md-chat-input">
                  Mensagem
                </label>
                <div className="mdc-composer-row">
                  <input
                    className="mdc-input"
                    id="md-chat-input"
                    minLength={1}
                    maxLength={400}
                    required
                    autoComplete="off"
                    enterKeyHint="send"
                    inputMode="text"
                    autoCapitalize="sentences"
                    disabled={composerBlocked}
                    placeholder={
                      composerBlocked
                        ? channel === "clan" ? "Canal indisponível…" : "Escolha um duelista para conversar…"
                        : channel === "private" && privateTarget
                          ? `Mensagem para ${cachedPlayerLabel(privateTarget.username,privateTarget.id)}…`
                          : "Digite sua mensagem…"
                    }
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <button
                    className="mdc-send"
                    type="submit"
                    aria-label="Enviar mensagem"
                    // Tocar no botão não tira o foco do campo: o teclado continua aberto
                    // para a próxima mensagem.
                    onPointerDown={(e) => e.preventDefault()}
                    onMouseDown={(e) => e.preventDefault()}
                    disabled={
                      sendMutation.isPending || !draft.trim() || composerBlocked
                    }
                  >
                    <SendHorizontal aria-hidden="true" />
                    <span>Enviar</span>
                  </button>
                </div>
                <small className="mdc-guidance">
                  Histórico salvo com segurança · Respeite os duelistas
                </small>
              </form>
            )}
            </>}
          </main>

          <button
            type="button"
            className="mdc-backdrop"
            aria-label="Fechar lista de jogadores"
            tabIndex={-1}
            onClick={() => setPlayersOpen(false)}
          />

          <aside
            className="mdc-players"
            id="md-chat-presence"
            aria-label="Duelistas conectados"
          >
            <header className="mdc-players-head">
              <strong>
                <span className="mdc-presence-dot" aria-hidden="true" />{" "}
                Jogadores online
              </strong>
              <span
                className="mdc-count"
                id="md-chat-online-count"
                aria-live="polite"
              >
                {onlinePlayers.length}
              </span>
              <button
                type="button"
                className="mdc-icon-btn mdc-players-close"
                aria-label="Fechar lista de jogadores"
                onClick={() => setPlayersOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </header>

            <label className="mdc-search">
              <Search aria-hidden="true" />
              <input
                id="md-chat-people-search"
                type="search"
                placeholder="Buscar duelista"
                aria-label="Buscar duelista"
                value={peopleSearch}
                onChange={(e) => setPeopleSearch(e.target.value)}
              />
            </label>

            <div
              className="mdc-player-list"
              id="md-chat-online-list"
              aria-label="Jogadores conectados"
            >
              {filteredPlayers.length === 0 ? (
                <p className="mdc-empty mdc-empty-small">
                  {peopleSearch
                    ? "Nenhum duelista encontrado."
                    : "Nenhum duelista conectado."}
                </p>
              ) : (
                filteredPlayers.map((p) => {
                  const isSelf = Number(p.id) === Number(sessionUser?.id);
                  const look = appearances[Number(p.id)];
                  return (
                    <div
                      key={p.id}
                      className={`mdc-player${isSelf ? " is-self" : ""}`}
                    >
                      <span className="mdc-player-avatar-wrap">
                        <Avatar
                          url={p.avatarUrl}
                          name={p.username}
                          frame={look?.frame_key}
                          className="mdc-player-avatar"
                        />
                        <span
                          className="mdc-presence-dot is-on-avatar"
                          aria-hidden="true"
                        />
                      </span>
                      <div className="mdc-player-meta">
                        <button
                          type="button"
                          className="mdc-player-name"
                          data-md-cosmetic-color={
                            look?.nickname_color || undefined
                          }
                          title={`Ver perfil de ${cachedPlayerLabel(p.username,p.id)}`}
                          onClick={() => navigate(`/perfil/${p.id}`)}
                        >
                          {<PlayerName name={p.username} userId={p.id}/>}
                        </button>
                        <small>{isSelf ? "Você" : "Online"}</small>
                      </div>
                      {!isSelf ? (
                        <div className="mdc-player-actions">
                          <button
                            type="button"
                            className="mdc-icon-btn"
                            title={`Mensagem privada para ${cachedPlayerLabel(p.username,p.id)}`}
                            aria-label={`Mensagem privada para ${cachedPlayerLabel(p.username,p.id)}`}
                            onClick={() =>
                              openPrivateChat({
                                id: p.id,
                                username: p.username,
                              })
                            }
                          >
                            <Mail aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="mdc-icon-btn mdc-icon-btn-gold"
                            title={`Desafiar ${cachedPlayerLabel(p.username,p.id)} para duelo casual`}
                            aria-label={`Desafiar ${cachedPlayerLabel(p.username,p.id)} para duelo casual`}
                            onClick={() =>
                              openChallengeDialog({
                                id: p.id,
                                username: p.username,
                              })
                            }
                          >
                            <Swords aria-hidden="true" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      </div>

      {challengeTarget ? (
        <div
          className="modal-backdrop"
          id="md-chat-challenge-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-chat-challenge-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeChallengeDialog();
          }}
        >
          <div
            className="modal-card panel"
            style={{ maxWidth: 440, width: "92vw" }}
          >
            <button
              type="button"
              className="modal-close"
              aria-label="Fechar"
              onClick={closeChallengeDialog}
            >
              ×
            </button>
            <div className="eyebrow">DESAFIO CASUAL</div>
            <h3 id="md-chat-challenge-title">
              Desafiar {<PlayerName name={challengeTarget.username} userId={challengeTarget.id}/>}
            </h3>
            <p id="md-chat-challenge-description">
              Desafiar {<PlayerName name={challengeTarget.username} userId={challengeTarget.id}/>} para uma partida casual (sem
              pontos de ranking).
            </p>
            <label className="block my-3">
              <span>Escolha seu deck</span>
              <select
                className="form-control mt-1"
                id="md-chat-challenge-deck"
                value={challengeDeckId}
                disabled={decksQuery.isPending || !readyDecks.length}
                onChange={(e) => setChallengeDeckChoice(e.target.value)}
              >
                {decksQuery.isPending ? (
                  <option value="">Carregando decks…</option>
                ) : readyDecks.length ? (
                  readyDecks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.mainCount} Main)
                    </option>
                  ))
                ) : (
                  <option value="">
                    Prepare um deck válido de 40 a 60 cartas
                  </option>
                )}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary btn-full"
              id="md-chat-challenge-confirm"
              disabled={!challengeDeckId || challengeMutation.isPending}
              onClick={submitDuelChallenge}
            >
              {challengeMutation.isPending ? "Enviando…" : "⚔ Enviar desafio"}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
