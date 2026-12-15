// Only the authoritative terminal result can trigger the Exodia ceremony/audio.
export function isExodiaWin(view: { status?: string; winCondition?: string | null; winnerId?: number | null } | null | undefined): boolean {
  return view?.status === 'finished' && view.winCondition === 'EXODIA' &&
    typeof view.winnerId === 'number' && Number.isSafeInteger(view.winnerId) && view.winnerId > 0;
}
