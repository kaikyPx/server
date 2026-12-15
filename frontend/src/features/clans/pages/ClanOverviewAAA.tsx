import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  MessageCircle,
  ScrollText,
  Send,
  Shield,
  Swords,
  Users,
  Wallet,
} from 'lucide-react';
import { PlayerName, usePlayerLabel } from '@/components/shared/player-name/PlayerName';
import { usePlayerAppearances } from '@/components/shared/cosmetics/cosmeticAppearance.store';
import { fetchClanChat, sendClanChat } from '@/features/chat/services/chat.service';
import { ApiError } from '@/lib/api';
import type { ClanCenterResponse, ClanDetail, ClanSummaryItem } from '../services/clans.service';

type Center = NonNullable<ClanCenterResponse['center']>;

type Props = {
  clan: ClanDetail;
  center: Center | null;
  ranking: ClanSummaryItem[];
  centerPending: boolean;
  centerError: boolean;
  viewerId?: number;
  claimPending: boolean;
  onClaim: (key: string) => void;
  onMembers: () => void;
  onWars: () => void;
  onMissions: () => void;
  onRewards: () => void;
  onMember: (id: number) => void;
  onChat: () => void;
};

const fmt = (n: number) => Number(n || 0).toLocaleString('pt-BR');

function ActivityText({
  item,
}: {
  item: {
    description: string;
    username?: string | null;
    userId?: number | null;
    targetUsername?: string | null;
    targetUserId?: number | null;
  };
}) {
  const actor = usePlayerLabel(item.username || '', item.userId);
  const target = usePlayerLabel(item.targetUsername || '', item.targetUserId);
  let text = item.description;
  if (item.username && text.startsWith(item.username + ' ')) {
    text = actor + text.slice(item.username.length);
  }
  if (item.targetUsername && text.endsWith(' para ' + item.targetUsername + '.')) {
    text = text.slice(0, -item.targetUsername.length - 1) + target + '.';
  }
  return <>{text}</>;
}

const roles: Record<string, string> = {
  leader: 'Líder',
  vice_leader: 'Vice-líder',
  officer: 'Administrador',
  member: 'Membro',
  recruit: 'Recruta',
};

export const progressPercent = (progress: number, target: number) =>
  target > 0 ? Math.min(100, Math.max(0, (Number(progress || 0) / target) * 100)) : 0;

function Portrait({
  name,
  url,
  frame,
}: {
  name: string;
  url?: string | null;
  frame?: string | null;
}) {
  return (
    <span className="ca-avatar">
      <span className="md-avatar-portrait" data-md-frame={frame || undefined}>
        {url ? (
          <img className="avatar-image" src={url} alt="" loading="lazy" />
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </span>
    </span>
  );
}

function Emblem({ clan }: { clan: { logoUrl?: string | null; emblem?: string } }) {
  return (
    <span className="ca-emblem">
      {clan.logoUrl ? (
        <img src={clan.logoUrl} alt="" loading="lazy" />
      ) : (
        clan.emblem || <Shield aria-hidden="true" />
      )}
    </span>
  );
}

function Money({ kind, amount }: { kind: 'gold' | 'diamonds' | 'chips'; amount: number }) {
  return (
    <span className={`ca-money ca-money-${kind}`}>
      <img
        src={`/assets/game-icons/${kind === 'gold' ? 'ouro' : kind === 'diamonds' ? 'diamantes' : 'chips'}.webp`}
        alt={kind === 'gold' ? 'Ouro' : kind === 'diamonds' ? 'Diamantes' : 'Fichas'}
      />
      <b>{fmt(amount)}</b>
    </span>
  );
}

function More({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="ca-more" type="button" onClick={onClick}>
      {label}
      <ChevronRight size={15} aria-hidden="true" />
    </button>
  );
}

function Stamp({ date }: { date?: string | null }) {
  const t = Date.parse(date || '');
  return Number.isFinite(t) ? (
    <time dateTime={date || undefined}>
      {new Date(t).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })}
    </time>
  ) : null;
}

function ClanChatPreview({
  clanId,
  viewerId,
  onChat,
}: {
  clanId: number;
  viewerId?: number;
  onChat: () => void;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const key = ['clans', 'aaa-chat', viewerId, clanId];
  const chat = useQuery({
    queryKey: key,
    queryFn: () => fetchClanChat(clanId),
    enabled: !!viewerId,
    staleTime: 5000,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const send = useMutation({
    mutationFn: (message: string) => sendClanChat(clanId, message),
    onSuccess: async () => {
      setDraft('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: key }),
        qc.invalidateQueries({ queryKey: ['chat', 'messages', 'clan', clanId] }),
      ]);
    },
  });
  const messages = chat.isError ? [] : (chat.data?.messages ?? []).slice(-4);
  const appearances = usePlayerAppearances(messages.map((m) => m.userId));

  return (
    <article className="ca-panel ca-chat">
      <header>
        <h3>
          <MessageCircle aria-hidden="true" /> Chat do clã
        </h3>
        <More label="Abrir chat" onClick={onChat} />
      </header>
      <div className="ca-chat-feed" aria-live="polite">
        {chat.isError ? (
          <p className="ca-empty">Não foi possível carregar o chat.</p>
        ) : chat.isPending ? (
          <p className="ca-empty">Carregando mensagens…</p>
        ) : !messages.length ? (
          <p className="ca-empty">Nenhuma mensagem recente.</p>
        ) : (
          messages.map((m) => (
            <div className="ca-chat-row" key={m.id}>
              <Portrait
                name={m.username}
                url={m.avatarUrl}
                frame={appearances[m.userId]?.frame_key}
              />
              <div>
                <div className="ca-chat-meta">
                  <b>
                    <PlayerName name={m.username} userId={m.userId} />
                  </b>
                  <Stamp date={m.createdAt} />
                </div>
                <p>{m.message}</p>
              </div>
            </div>
          ))
        )}
      </div>
      <form
        className="ca-chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim() && !send.isPending && viewerId) send.mutate(draft.trim());
        }}
      >
        <input
          aria-label="Mensagem do clã"
          placeholder="Digite uma mensagem…"
          maxLength={400}
          value={draft}
          disabled={!viewerId || send.isPending || chat.isError}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="submit"
          aria-label="Enviar mensagem"
          disabled={!draft.trim() || send.isPending || !viewerId || chat.isError}
        >
          <Send size={17} aria-hidden="true" />
        </button>
      </form>
      {send.isError ? (
        <p role="alert" className="ca-error">
          {send.error instanceof ApiError
            ? send.error.message
            : 'Não foi possível enviar a mensagem.'}
        </p>
      ) : null}
    </article>
  );
}

export default function ClanOverviewAAA(p: Props) {
  const { clan, center } = p;
  const members = clan.members.slice(0, 4);
  const appearances = usePlayerAppearances(members.map((m) => m.id));
  const online = center?.onlineMemberIds ? new Set(center.onlineMemberIds) : null;
  const missions = center?.missions ?? [];
  const war =
    center?.wars?.find((w) => w.status === 'active') ??
    center?.wars?.find((w) => w.status === 'pending');
  const warEmblem = (id: number) =>
    id === clan.id ? clan : p.ranking.find((r) => r.id === id) ?? {};
  const activities = (center?.activities ?? [])
    .filter((a) =>
      ['diamond_donation', 'coin_donation', 'tournament_contribution', 'vault_distribution'].includes(
        a.type,
      ),
    )
    .slice(0, 3);
  const stateText = p.centerError
    ? 'Não foi possível carregar.'
    : p.centerPending
      ? 'Sincronizando…'
      : null;

  return (
    <div className="ca-dashboard">
      <article className="ca-panel ca-members">
        <header>
          <h3>
            <Users aria-hidden="true" /> Membros{' '}
            <small>
              {clan.memberCount}/{clan.capacity}
            </small>
          </h3>
          <More label="Ver todos" onClick={p.onMembers} />
        </header>
        <div className="ca-member-list">
          {members.length ? (
            members.map((m) => (
              <button
                type="button"
                className="ca-member"
                key={m.id}
                onClick={() => p.onMember(m.id)}
              >
                <Portrait
                  name={m.username}
                  url={m.avatarUrl}
                  frame={appearances[m.id]?.frame_key}
                />
                <span className="ca-member-id">
                  <b>
                    <PlayerName name={m.username} userId={m.id} />
                  </b>
                  <small>{roles[m.role] || m.role}</small>
                </span>
                <span className="ca-member-presence">
                  {online ? (
                    <span className={online.has(m.id) ? 'ca-online' : 'ca-offline'}>
                      {online.has(m.id) ? 'Online' : 'Offline'}
                    </span>
                  ) : null}
                  <b>{fmt(m.earnedPoints)} SP</b>
                </span>
              </button>
            ))
          ) : (
            <p className="ca-empty">Nenhum membro disponível.</p>
          )}
        </div>
      </article>

      <article className="ca-panel ca-vault">
        <header>
          <h3>
            <Wallet aria-hidden="true" /> Cofre do clã
          </h3>
          <More label="Gerenciar" onClick={p.onRewards} />
        </header>
        {clan.vault ? (
          <div className="ca-vault-balances">
            <div className="ca-vault-art" aria-hidden="true">
              <Wallet size={40} />
              <span>TESOURO</span>
            </div>
            <div>
              <Money kind="gold" amount={clan.vault.coins} />
              <Money kind="diamonds" amount={clan.vault.diamonds} />
              <Money kind="chips" amount={clan.vault.tournamentChips} />
            </div>
          </div>
        ) : (
          <p className="ca-empty">Saldo indisponível.</p>
        )}
        <h4>Operações recentes</h4>
        {stateText ? (
          <p className="ca-empty">{stateText}</p>
        ) : activities.length ? (
          activities.map((a) => (
            <div key={a.id} className="ca-activity">
              <span>
                <ActivityText item={a} />
              </span>
              <Stamp date={a.createdAt} />
            </div>
          ))
        ) : (
          <p className="ca-empty">Nenhuma operação recente.</p>
        )}
      </article>

      <article className="ca-panel ca-missions">
        <header>
          <h3>
            <ScrollText aria-hidden="true" /> Missões do clã
          </h3>
          <More label="Ver todas" onClick={p.onMissions} />
        </header>
        {stateText ? (
          <p className="ca-empty">{stateText}</p>
        ) : missions.length ? (
          missions.slice(0, 3).map((m) => (
            <div className={`ca-mission${m.claimable ? ' is-ready' : ''}`} key={m.key}>
              <div className="ca-mission-top">
                <b>{m.title}</b>
                <Money kind="gold" amount={m.rewardCoins} />
              </div>
              <div className="ca-progress-line">
                <progress
                  max={100}
                  value={progressPercent(m.progress, m.target)}
                  aria-label={`Progresso: ${m.title}`}
                />
                <small>
                  {fmt(m.progress)}/{fmt(m.target)}
                </small>
              </div>
              <button
                type="button"
                className="ca-claim"
                disabled={m.claimed || !m.claimable || p.claimPending}
                onClick={() => p.onClaim(m.key)}
              >
                {m.claimed ? 'Resgatada' : m.claimable ? 'Resgatar' : 'Em andamento'}
              </button>
            </div>
          ))
        ) : (
          <p className="ca-empty">Nenhuma missão disponível.</p>
        )}
      </article>

      <article className="ca-panel ca-war">
        <header>
          <h3>
            <Swords aria-hidden="true" /> Guerra de clãs
          </h3>
          <More label="Ver guerras" onClick={p.onWars} />
        </header>
        {stateText ? (
          <p className="ca-empty">{stateText}</p>
        ) : war ? (
          <>
            <div className="ca-war-status">
              {war.status === 'active' ? 'Em andamento' : 'Aguardando resposta'}
            </div>
            <div className="ca-war-battle">
              <div>
                <Emblem clan={warEmblem(war.challengerId)} />
                <b>[{war.challengerTag}]</b>
                <small>{war.challengerName}</small>
                <strong>{fmt(war.challengerScore)}</strong>
              </div>
              <span>VS</span>
              <div>
                <Emblem clan={warEmblem(war.defenderId)} />
                <b>[{war.defenderTag}]</b>
                <small>{war.defenderName}</small>
                <strong>{fmt(war.defenderScore)}</strong>
              </div>
            </div>
            {war.endsAt ? (
              <p className="ca-war-date">
                Encerra em <Stamp date={war.endsAt} />
              </p>
            ) : null}
          </>
        ) : (
          <div className="ca-war-empty">
            <Swords size={34} aria-hidden="true" />
            <p>Nenhuma guerra em andamento.</p>
            <More label="Ver desafios" onClick={p.onWars} />
          </div>
        )}
      </article>


      <ClanChatPreview
        key={`${p.viewerId}:${clan.id}`}
        clanId={clan.id}
        viewerId={p.viewerId}
        onChat={p.onChat}
      />
    </div>
  );
}
