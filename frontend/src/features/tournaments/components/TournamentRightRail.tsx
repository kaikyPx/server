import { ChampionPortrait } from './ChampionPortrait';
import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useState } from 'react';
import { Award, CalendarDays, Crown, Medal, Swords, Trophy } from 'lucide-react';
import { toast } from '@/lib/toast';
import type {
  TournamentCalendarItem,
  TournamentHubSummaryResponse,
  TournamentMyMatch,
  TournamentTab,
} from '@/features/tournaments/types/tournaments.types';

const CATEGORY_LABELS: Record<string, string> = {
  weekly: 'Torneio Semanal',
  monthly: 'Torneio Mensal',
  flash: 'Modo Blitz',
  special: 'Torneio Especial',
};

function formatShortDate(raw?: string | null): string {
  if (!raw) return 'A definir';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'A definir';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: 'short' });
}

function formatTimePt(raw?: string | null): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatNumber(value?: number | null): string {
  return Number(value || 0).toLocaleString('pt-BR');
}

interface TournamentRightRailProps {
  hub?: TournamentHubSummaryResponse;
  fallbackCalendar?: TournamentCalendarItem[];
  myMatches: TournamentMyMatch[];
  onOpenTournament: (tournamentId: number) => void;
  onSelectTab: (tab: TournamentTab) => void;
}

export function TournamentRightRail({
  hub,
  fallbackCalendar,
  myMatches,
  onOpenTournament,
  onSelectTab,
}: TournamentRightRailProps) {
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported',
  );

  const calendarItems = [...(fallbackCalendar ?? hub?.calendar ?? [])].sort((a,b) => (Date.parse(a.startsAt || '') || Number.MAX_SAFE_INTEGER) - (Date.parse(b.startsAt || '') || Number.MAX_SAFE_INTEGER)).slice(0, 6);
  const season = hub?.season ?? null;
  const miniStandings = (hub?.standings ?? []).slice(0, 3);

  async function handleEnableNativeAlerts() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast({ title: 'O navegador não suporta notificações locais.' });
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setNotifPermission(permission);
      toast({
        title:
          permission === 'granted'
            ? 'Avisos de partida ativados neste navegador.'
            : 'Notificações não autorizadas. Os alertas no jogo continuam ativos.',
      });
    } catch (err) {
      toast({
        title: 'Não foi possível ativar notificações',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      });
    }
  }

  return (
    <aside className="tc-right" aria-label="Calendário e temporada competitiva">
      <section className="tc-right-card ta-reward-rail">
        <header>
          <span className="ta-rail-icon" aria-hidden="true">
            <Crown size={17} />
          </span>
          <h3>Recompensas e troféus</h3>
        </header>
        <div className="ta-reward-art"><img src="/assets/trophies/trophy-gold.png" alt="Troféu de ouro"/><div><img src="/assets/game-icons/ouro.webp" alt="Ouro"/><img src="/assets/game-icons/diamantes.webp" alt="Diamantes"/><img src="/assets/game-icons/chips.webp" alt="Fichas"/></div></div>
        <p>Conquiste o pódio. Confira os prêmios oficiais de cada competição em seus detalhes.</p>
        <button className="tc-right-button" type="button" onClick={() => onSelectTab('rules')}>Ver regulamento ›</button>
      </section>
      <section className="tc-right-card">
        <header>
          <span className="ta-rail-icon" aria-hidden="true">
            <Award size={17} />
          </span>
          <h3>Hall dos campeões</h3>
        </header>
        <div className="ta-champions">{(hub?.champions || []).slice(0,3).map(c => <div key={c.userId}>
          <ChampionPortrait champion={c}/><span><strong>{<PlayerName name={c.username} userId={c.userId}/>}</strong><small>{c.titles} título(s) · {formatShortDate(c.lastWin)}</small></span>
        </div>)}{!hub?.champions?.length && <p className="tc-empty-rail">Nenhum campeão registrado.</p>}</div>
        <button className="tc-right-button" type="button" onClick={() => onSelectTab('champions')}>Ver campeões ›</button>
      </section>
      <section className="tc-right-card">
        <header>
          <span className="ta-rail-icon" aria-hidden="true">
            <CalendarDays size={17} />
          </span>
          <h3>Calendário de Torneios</h3>
        </header>
        <div id="tournament-calendar-preview" className="tc-calendar-list">
          {calendarItems.length === 0 ? (
            <p className="tc-empty-rail">Nenhum torneio futuro cadastrado.</p>
          ) : (
            calendarItems.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tc-calendar-row tc-category-${t.category || 'weekly'}`}
                onClick={() => onOpenTournament(t.id)}
              >
                <time>
                  {formatShortDate(t.startsAt)}
                  <small>{formatTimePt(t.startsAt)}</small>
                </time>
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {CATEGORY_LABELS[t.category || 'weekly'] || 'Torneio'} · {t.participants}/
                    {t.maxPlayers} vagas
                  </small>
                </span>
                <em>{t.status === 'live' ? 'AO VIVO' : 'AGENDADO'}</em>
              </button>
            ))
          )}
        </div>
      </section>

      <section className="tc-right-card">
        <header>
          <span className="ta-rail-icon" aria-hidden="true">
            <Trophy size={17} />
          </span>
          <h3>Temporada Competitiva</h3>
        </header>
        <div id="tournament-circuit-season" className="tc-season-card">
          {season ? (
            <>
              <strong>{season.title || season.name}</strong>
              <small>
                {formatShortDate(season.startAt)} até {formatShortDate(season.endAt)}
              </small>
              <div className="tc-season-points">
                {formatNumber(hub?.mySeasonPoints)} <span>PT</span>
              </div>
              <p>Pontos de Torneio acumulados</p>
              <div className="tc-season-mini-ranking">
                {miniStandings.length > 0 ? (
                  miniStandings.map((row) => (
                    <div key={row.userId}>
                      <b>{row.rank}º</b>
                      <span>{<PlayerName name={row.username} userId={row.userId}/>}</span>
                      <strong>{formatNumber(row.points)} PT</strong>
                    </div>
                  ))
                ) : (
                  <p>Sem pontuação registrada.</p>
                )}
              </div>
            </>
          ) : (
            <p className="tc-empty-rail">Nenhuma temporada competitiva ativa.</p>
          )}
        </div>
        <button
          type="button"
          className="tc-right-button"
          onClick={() => onSelectTab('season')}
        >
          Ver ranking e recompensas ›
        </button>
      </section>

      <section className="tc-right-card">
        <header>
          <span className="ta-rail-icon" aria-hidden="true">
            <Swords size={17} />
          </span>
          <h3>Meus confrontos</h3>
        </header>
        <div id="tournament-circuit-next-matches">
          {myMatches.length === 0 ? (
            <p className="tc-empty-rail">Sem confrontos pendentes no momento.</p>
          ) : (
            myMatches.slice(0, 4).map((m) => (
              <button
                key={m.matchId}
                type="button"
                className="tc-next-match"
                onClick={() => onOpenTournament(m.tournamentId)}
              >
                <strong>{m.title}</strong>
                <small>
                  Rodada {m.round} · {<PlayerName name={m.opponentName} userId={m.opponentId}/>}
                </small>
                <b>
                  {m.matchStatus === 'ready'
                    ? 'PRONTO PARA DUELAR'
                    : m.matchStatus === 'active'
                      ? 'EM DUELO'
                      : 'PREPARANDO'}
                </b>
              </button>
            ))
          )}
        </div>
        {notifPermission !== 'unsupported' && notifPermission !== 'granted' ? (
          <button
            type="button"
            id="tournament-native-alerts"
            className="tc-right-button mb-2"
            onClick={() => void handleEnableNativeAlerts()}
          >
            <Medal size={14} className="ta-rail-btn-icon" aria-hidden="true" />
            Ativar avisos no dispositivo
          </button>
        ) : null}
        <button
          type="button"
          className="tc-right-button"
          onClick={() => onSelectTab('registered')}
        >
          Meus torneios ›
        </button>
      </section>
    </aside>
  );
}
