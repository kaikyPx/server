import { z } from 'zod';

export const LEGAL_TERMS_VERSION = '2026-12-10';
export const LEGAL_PRIVACY_VERSION = '2026-12-10';

export const NICKNAME_REGEX = /^(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)(?![\s\S])/;

export const loginSchema = z.object({
  login: z
    .string()
    .trim()
    .min(1, 'Informe seu nome de duelista ou e-mail.')
    .max(190, 'Identificação muito longa.'),
  password: z
    .string()
    .min(1, 'Informe sua senha.')
    .max(72, 'A senha deve ter no máximo 72 caracteres.'),
});

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(
      NICKNAME_REGEX,
      'Nickname: Use duas letras ou 3 a 32 caracteres (letras, números e espaços simples entre palavras). Sem símbolos.',
    ),
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(190, 'E-mail muito longo.'),
  password: z
    .string()
    .min(8, 'A senha deve ter pelo menos 8 caracteres.')
    .max(72, 'A senha deve ter no máximo 72 caracteres.'),
  legalAccepted: z.boolean().refine((val) => val === true, {
    message: 'Leia e aceite os Termos de Uso antes de criar a conta.',
  }),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(190, 'E-mail muito longo.'),
});

export const resetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'A nova senha deve ter entre 8 e 72 caracteres.')
      .max(72, 'A nova senha deve ter entre 8 e 72 caracteres.'),
    confirmPassword: z.string().min(8, 'Confirme sua nova senha.').max(72),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'As senhas precisam ser iguais.',
  });

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export type AuthViewMode = 'login' | 'register' | 'forgot' | 'reset';
