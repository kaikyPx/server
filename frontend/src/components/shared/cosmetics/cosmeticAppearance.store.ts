import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { getSocket } from '@/lib/socket';
import {
  APPEARANCE_BATCH_SIZE,
  fetchPlayerAppearances,
  type PlayerAppearance,
} from '@/components/shared/cosmetics/cosmeticAppearance.service';

/**
 * Aparência pública dos jogadores (moldura, cor do nome, playmat…), compartilhada pelo app.
 *
 * Os componentes só *registram* os ids que estão na tela; um agendador único junta todos
 * os ids visíveis e busca `/api/cosmetics/appearance` em lotes de até 65, com cache de 45 s.
 * Nenhum componente faz requisição própria. Atualizações chegam também pelo socket
 * (`cosmetics:appearance-updated`) e pelo estado público do duelo.
 */

const FRESH_MS = 45_000;
const FLUSH_DELAY_MS = 150;
const MAX_TRACKED_IDS = 250;

const COLUMN_PREFIX: Record<keyof PlayerAppearance, string> = {
  deckbox_key: 'deckbox_',
  sleeve_key: 'sleeve_',
  playmat_key: 'playmat_',
  frame_key: 'frame_',
  nickname_color: 'color_',
};
const KEY_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;

export const EMPTY_APPEARANCE: PlayerAppearance = Object.freeze({
  deckbox_key: null,
  sleeve_key: null,
  playmat_key: null,
  frame_key: null,
  nickname_color: null,
});

/** Aceita só chaves no formato do catálogo e do tipo certo para cada coluna. */
export function cleanAppearance(raw: unknown): PlayerAppearance {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const result = { ...EMPTY_APPEARANCE };
  for (const [column, prefix] of Object.entries(COLUMN_PREFIX) as Array<[keyof PlayerAppearance, string]>) {
    const value = source[column];
    if (typeof value === 'string' && KEY_PATTERN.test(value) && value.startsWith(prefix)) result[column] = value;
  }
  return result;
}

function sameAppearance(a: PlayerAppearance | undefined, b: PlayerAppearance): boolean {
  if (!a) return false;
  return (Object.keys(COLUMN_PREFIX) as Array<keyof PlayerAppearance>).every((c) => a[c] === b[c]);
}

function validId(value: unknown): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

interface AppearanceState {
  byId: Record<number, PlayerAppearance>;
}

const useAppearanceStore = create<AppearanceState>(() => ({ byId: {} }));

// ---------------------------------------------------------------------------
// Agendador global (fora do React): contagem de referência dos ids visíveis.
// ---------------------------------------------------------------------------
const visibleRefs = new Map<number, number>();
const refreshedAt = new Map<number, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let flushQueued = false;

function storeAppearances(entries: Array<[number, PlayerAppearance]>) {
  const now = Date.now();
  for (const [id] of entries) refreshedAt.set(id, now);
  const current = useAppearanceStore.getState().byId;
  const changed = entries.filter(([id, appearance]) => !sameAppearance(current[id], appearance));
  if (!changed.length) return;
  useAppearanceStore.setState({ byId: { ...current, ...Object.fromEntries(changed) } });
}

/** Grava a aparência já conhecida (estado do duelo, socket, equipamento próprio) sem requisição. */
export function seedPlayerAppearance(userId: unknown, raw: unknown) {
  const id = validId(userId);
  if (id === null) return;
  storeAppearances([[id, cleanAppearance(raw)]]);
}

async function flushVisible(force = false) {
  if (flushing) {
    flushQueued = true;
    return;
  }
  if (typeof document !== 'undefined' && document.hidden) return;
  const now = Date.now();
  const ids = [...visibleRefs.keys()]
    .filter((id) => force || now - (refreshedAt.get(id) ?? 0) > FRESH_MS)
    .slice(0, MAX_TRACKED_IDS);
  if (!ids.length) return;
  flushing = true;
  try {
    for (let i = 0; i < ids.length; i += APPEARANCE_BATCH_SIZE) {
      const batch = ids.slice(i, i + APPEARANCE_BATCH_SIZE);
      const result = await fetchPlayerAppearances(batch);
      const entries: Array<[number, PlayerAppearance]> = batch.map((id) => [
        id,
        cleanAppearance(result.appearances?.[String(id)]),
      ]);
      storeAppearances(entries);
    }
  } catch {
    // Sem a API cosmética o app segue com a aparência padrão; nova tentativa no próximo ciclo.
  } finally {
    flushing = false;
    if (flushQueued) {
      flushQueued = false;
      scheduleFlush();
    }
  }
}

function scheduleFlush() {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushVisible();
  }, FLUSH_DELAY_MS);
}

function retain(ids: number[]) {
  for (const id of ids) visibleRefs.set(id, (visibleRefs.get(id) ?? 0) + 1);
  scheduleFlush();
}

function release(ids: number[]) {
  for (const id of ids) {
    const next = (visibleRefs.get(id) ?? 0) - 1;
    if (next > 0) visibleRefs.set(id, next);
    else visibleRefs.delete(id);
  }
}

/**
 * Liga o ciclo global (montado uma vez no layout autenticado): refresh a cada 45 s dos ids
 * visíveis, retomada ao voltar para a aba e atualizações em tempo real pelo socket.
 */
export function startAppearanceSync(): () => void {
  const socket = getSocket();
  const onUpdate = (payload: { userId?: unknown; equipped?: unknown } | null) => {
    seedPlayerAppearance(payload?.userId, payload?.equipped);
  };
  const onVisibility = () => {
    if (!document.hidden) scheduleFlush();
  };
  socket.on('cosmetics:appearance-updated', onUpdate);
  document.addEventListener('visibilitychange', onVisibility);
  const interval = setInterval(() => {
    if (!document.hidden) void flushVisible(true);
  }, FRESH_MS);
  return () => {
    socket.off('cosmetics:appearance-updated', onUpdate);
    document.removeEventListener('visibilitychange', onVisibility);
    clearInterval(interval);
  };
}

function normalizeIds(ids: ReadonlyArray<unknown>): number[] {
  const unique = new Set<number>();
  for (const value of ids) {
    const id = validId(value);
    if (id !== null) unique.add(id);
  }
  return [...unique].sort((a, b) => a - b);
}

/**
 * Aparência de vários jogadores de uma lista (chat, ranking…). Uma chamada por lista:
 * os ids entram no agendador global e são buscados junto com os das outras telas.
 */
export function usePlayerAppearances(ids: ReadonlyArray<unknown>): Record<number, PlayerAppearance | undefined> {
  const signature = normalizeIds(ids).join(',');
  const list = useMemo(() => (signature ? signature.split(',').map(Number) : []), [signature]);
  useEffect(() => {
    if (!list.length) return;
    retain(list);
    return () => release(list);
  }, [list]);
  return useAppearanceStore(
    useShallow((state) => {
      const picked: Record<number, PlayerAppearance | undefined> = {};
      for (const id of list) picked[id] = state.byId[id];
      return picked;
    }),
  );
}

/** Aparência de um único jogador. */
export function usePlayerAppearance(userId: unknown): PlayerAppearance | undefined {
  const id = validId(userId);
  return usePlayerAppearances(id === null ? [] : [id])[id ?? 0];
}
