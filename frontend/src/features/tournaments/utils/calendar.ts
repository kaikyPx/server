import type { TournamentCalendarItem, TournamentListItem, TournamentTab } from '../types/tournaments.types';
export const TOURNAMENT_ZONE = 'America/Fortaleza';
const dateKeyFormatter = new Intl.DateTimeFormat('en-CA', {timeZone: TOURNAMENT_ZONE, year:'numeric', month:'2-digit', day:'2-digit'});
export function tournamentDateKey(raw?: string | Date | null): string | null {
  if (!raw) return null;
  const date = typeof raw === 'string' ? new Date(raw) : raw;
  if (!Number.isFinite(date.getTime())) return null;
  const parts = dateKeyFormatter.formatToParts(date);
  const value = (type: string) => parts.find(p => p.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}
export function monthCells(month: string) {
  const [year, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, m - 1, 1));
  const offset = first.getUTCDay();
  return Array.from({length: 42}, (_, i) => {
    const date = new Date(Date.UTC(year, m - 1, i - offset + 1));
    const key = date.toISOString().slice(0,10);
    return {key, day: date.getUTCDate(), inMonth: key.startsWith(`${month}-`)};
  });
}
export function shiftMonth(month: string, amount: number) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + amount, 1)).toISOString().slice(0,7);
}
export function groupCalendar(items: TournamentCalendarItem[]) {
  const groups = new Map<string, TournamentCalendarItem[]>();
  const seen = new Set<number>();
  for (const item of items) {
    if (!['scheduled','live'].includes(item.status) || seen.has(item.id)) continue;
    const key = tournamentDateKey(item.startsAt);
    if (!key) continue;
    seen.add(item.id);
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  for (const group of groups.values()) group.sort((a,b)=>new Date(a.startsAt!).getTime()-new Date(b.startsAt!).getTime() || a.id-b.id);
  return groups;
}
export function filterTournamentList(items: TournamentListItem[], tab: TournamentTab) {
  if (tab === 'registered') return items.filter(t => Boolean(t.isRegistered ?? t.registered) && t.status !== 'cancelled');
  if (tab === 'history') return items.filter(t => t.status === 'completed');
  if (tab === 'live') return items.filter(t => t.status === 'live');
  if (['weekly','monthly','flash','special'].includes(tab)) return items.filter(t => ['scheduled','live'].includes(t.status) && (t.category || 'weekly') === tab);
  return [];
}
