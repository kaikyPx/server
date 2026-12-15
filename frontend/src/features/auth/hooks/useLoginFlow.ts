import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import {
  confirmPasswordReset,
  loginWithPassword,
  registerAccount,
  requestPasswordReset,
  validateResetToken,
} from '@/features/auth/services/auth.service';
import { useSession } from '@/features/auth/hooks/useSession';
import {
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
  type AuthViewMode,
  type ForgotPasswordFormValues,
  type LoginFormValues,
  type RegisterFormValues,
  type ResetPasswordFormValues,
} from '@/features/auth/types/auth.types';

export interface StatusBanner {
  type: 'error' | 'success';
  text: string;
}

function readInitialResetToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const hash = window.location.hash;
    if (!hash.startsWith('#reset=')) return null;
    const token = decodeURIComponent(hash.slice(7)).trim();
    if (token) {
      // Mantém o token apenas em memória, evitando histórico/referrer.
      window.history.replaceState(null, '', '/login');
      return token;
    }
  } catch {
    return null;
  }
  return null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function useLoginFlow() {
  const qc = useQueryClient();
  const [resetToken, setResetToken] = useState<string | null>(() => readInitialResetToken());
  const [referralCode, setReferralCode] = useState(() => new URLSearchParams(window.location.search).get('ref') || '');
  const [view, setView] = useState<AuthViewMode>(() => (resetToken ? 'reset' : referralCode ? 'register' : 'login'));
  const [status, setStatus] = useState<StatusBanner | null>(null);
  const [resetTokenInvalid, setResetTokenInvalid] = useState(false);
  const [resetCompleted, setResetCompleted] = useState(false);

  const sessionQuery = useSession();

  // Se já existe sessão válida e não está redefinindo senha, entra direto no jogo.
  useEffect(() => {
    if (!resetToken && sessionQuery.data) {
      window.location.replace('/');
    }
  }, [resetToken, sessionQuery.data]);

  // Valida o token de redefinição assim que a página abre com #reset=...
  useEffect(() => {
    if (!resetToken) return;
    let active = true;
    validateResetToken(resetToken)
      .then((res) => {
        if (!active) return;
        if (!res.valid) {
          setResetTokenInvalid(true);
          setStatus({
            type: 'error',
            text: 'O link expirou ou já foi utilizado. Solicite uma nova recuperação.',
          });
        }
      })
      .catch(() => {
        // O envio do formulário continua validando o token no servidor.
      });
    return () => {
      active = false;
    };
  }, [resetToken]);

  function switchView(next: AuthViewMode) {
    setStatus(null);
    if (next === 'login') {
      setResetToken(null);
      setResetTokenInvalid(false);
      setResetCompleted(false);
    }
    setView(next);
  }

  const loginMutation = useMutation({
    mutationFn: (values: LoginFormValues & {activationPassword?:string;legalAccepted?:boolean;termsVersion?:string;privacyVersion?:string}) => loginWithPassword(values),
    onMutate: () => setStatus(null),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.auth.session });
      setStatus({ type: 'success', text: 'Acesso confirmado. Entrando no templo…' });
      window.location.replace('/');
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: getErrorMessage(error, 'Não foi possível autenticar sua conta.'),
      });
    },
  });

  const registerMutation = useMutation({
    mutationFn: (values: RegisterFormValues) =>
      registerAccount({
        username: values.username,
        email: values.email,
        password: values.password,
        referralCode: referralCode || undefined,
        legalAccepted: values.legalAccepted,
        termsVersion: LEGAL_TERMS_VERSION,
        privacyVersion: LEGAL_PRIVACY_VERSION,
      }),
    onMutate: () => setStatus(null),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.auth.session });
      setStatus({
        type: 'success',
        text: 'Conta criada. Escolha seu deck na página inicial…',
      });
      window.location.replace('/');
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: getErrorMessage(error, 'Não foi possível criar sua conta.'),
      });
    },
  });

  const forgotMutation = useMutation({
    mutationFn: (values: ForgotPasswordFormValues) => requestPasswordReset(values.email),
    onMutate: () => setStatus(null),
    onSuccess: (data) => {
      setStatus({
        type: 'success',
        text: data.message || 'Confira seu e-mail para continuar a recuperação.',
      });
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: getErrorMessage(error, 'Não foi possível solicitar o link de recuperação.'),
      });
    },
  });

  const resetMutation = useMutation({
    mutationFn: (values: ResetPasswordFormValues) => {
      if (!resetToken) {
        throw new Error('Link de redefinição ausente ou expirado.');
      }
      return confirmPasswordReset({
        token: resetToken,
        newPassword: values.newPassword,
      });
    },
    onMutate: () => setStatus(null),
    onSuccess: (data) => {
      setResetToken(null);
      setResetCompleted(true);
      setStatus({
        type: 'success',
        text: data.message || 'Senha alterada com sucesso. Faça login novamente.',
      });
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: getErrorMessage(error, 'Não foi possível alterar a senha.'),
      });
    },
  });

  return {
    view,
    switchView,
    status,
    resetTokenInvalid,
    resetCompleted,
    loginMutation,
    referralCode,
    clearReferral: () => { setReferralCode(''); window.history.replaceState(null, '', '/login'); },
    registerMutation,
    forgotMutation,
    resetMutation,
  };
}
