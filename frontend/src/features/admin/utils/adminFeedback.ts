import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import { dismissToast, toast } from '@/lib/toast';

const ADMIN_TOAST_ID = 'pegasus-status';

function isProgressText(text: string): boolean {
  return /(\.\.\.|…)\s*$/.test(text);
}

/**
 * Feedback das ações do Pegasus como toast. Mensagens que terminam em "…" viram
 * "processando" e o resultado seguinte substitui o mesmo toast.
 */
export function adminFeedback(text: string, isError = false): void {
  const clean = (text || '').trim();
  if (!clean) {
    dismissToast(ADMIN_TOAST_ID);
    return;
  }
  if (!isError && isProgressText(clean)) {
    toast({ id: ADMIN_TOAST_ID, title: 'Processando', description: clean, variant: 'loading' });
    return;
  }
  toast({
    id: ADMIN_TOAST_ID,
    title: isError ? 'Ação não concluída' : 'Feito',
    description: clean,
    variant: isError ? 'error' : 'success',
  });
}

export interface AdminStatus {
  text: string;
  error: boolean;
}

/**
 * Estado da linha de status da aba (carregamento, resumo da consulta) + `notifyStatus`
 * para o resultado das ações, que sai como toast.
 */
export function useAdminStatus(
  initial: AdminStatus,
): [AdminStatus, Dispatch<SetStateAction<AdminStatus>>, (msg: AdminStatus) => void] {
  const [status, setStatus] = useState<AdminStatus>(initial);
  const notifyStatus = useCallback((msg: AdminStatus) => adminFeedback(msg.text, msg.error), []);
  return [status, setStatus, notifyStatus];
}

/** Mesmo que `adminFeedback`, no formato `{ text, error }` usado pelas abas. */
export function notifyAdmin(msg: AdminStatus): void {
  adminFeedback(msg.text, msg.error);
}
