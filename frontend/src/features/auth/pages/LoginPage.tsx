import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { LEGAL_TERMS_VERSION, LEGAL_PRIVACY_VERSION } from '@/features/auth/types/auth.types';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { useBodyClass, useLegacyStylesheets } from '@/lib/legacyStyles';
import { useLoginFlow } from '@/features/auth/hooks/useLoginFlow';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  type AuthViewMode,
  type ForgotPasswordFormValues,
  type LoginFormValues,
  type RegisterFormValues,
  type ResetPasswordFormValues,
} from '@/features/auth/types/auth.types';

const HEADINGS: Record<AuthViewMode, { kicker: string; title: string; subtitle: string }> = {
  login: {
    kicker: 'SEU RETORNO FOI REGISTRADO',
    title: 'Entre no templo',
    subtitle: 'Acesse sua conta para continuar sua jornada.',
  },
  register: {
    kicker: 'SUA LENDA COMEÇA AQUI',
    title: 'Crie seu legado',
    subtitle: 'Cadastre-se para guardar sua coleção, decks e rating.',
  },
  forgot: {
    kicker: 'SEGURANÇA DE CONTA',
    title: 'Recuperar senha',
    subtitle: 'Informe seu e-mail para receber o link de acesso.',
  },
  reset: {
    kicker: 'NOVAS CREDENCIAIS',
    title: 'Nova senha',
    subtitle: 'Cadastre uma senha segura para sua conta.',
  },
};

export default function LoginPage() {
  useLegacyStylesheets('login', 'Entrar · MetaDuel');

  const {
    view,
    switchView,
    status,
    resetTokenInvalid,
    resetCompleted,
    loginMutation,
    registerMutation,
    forgotMutation,
    resetMutation,
  } = useLoginFlow();

  useBodyClass('register-mode', view === 'register');
  const registration=useQuery({queryKey:['auth','registration-status'],queryFn:()=>apiClient.get<{enabled:boolean}>('/api/auth/registration-status',{cache:'no-store',silentError:true}),enabled:view==='register',retry:false,refetchInterval:view==='register'?15000:false,refetchOnWindowFocus:true});
  const registrationOpen=registration.data?.enabled===true&&!registration.isError;

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { login: '', password: '' },
  });

  const [activationPassword,setActivationPassword]=useState('');
  const [activationConfirm,setActivationConfirm]=useState('');
  const [activationAccepted,setActivationAccepted]=useState(false);
  const activationRequired=loginMutation.error instanceof ApiError && loginMutation.error.status===428;
  // Keep the first-access form available after validation errors on the second request.
  const [activationShown,setActivationShown]=useState(false);
  const showActivation=activationShown||activationRequired;
  const activationValid=activationAccepted&&activationPassword.length>=8&&new TextEncoder().encode(activationPassword).length<=72&&activationPassword===activationConfirm;
  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { username: '', email: '', password: '', legalAccepted: false },
  });

  const forgotForm = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const resetForm = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const heading = HEADINGS[view];
  const isAuthTabs = view === 'login' || view === 'register';

  const firstLoginError =
    loginForm.formState.errors.login?.message || loginForm.formState.errors.password?.message;
  const firstRegisterError =
    registerForm.formState.errors.username?.message ||
    registerForm.formState.errors.email?.message ||
    registerForm.formState.errors.password?.message ||
    registerForm.formState.errors.legalAccepted?.message;
  const firstForgotError = forgotForm.formState.errors.email?.message;
  const firstResetError =
    resetForm.formState.errors.newPassword?.message ||
    resetForm.formState.errors.confirmPassword?.message;

  const authMessageText =
    status?.text || (view === 'login' ? firstLoginError : firstRegisterError) || '';
  const authMessageType =
    status?.type ?? ((view === 'login' ? firstLoginError : firstRegisterError) ? 'error' : null);

  const forgotMessageText = status?.text || firstForgotError || '';
  const forgotMessageType = status?.type ?? (firstForgotError ? 'error' : null);

  const resetMessageText = status?.text || firstResetError || '';
  const resetMessageType = status?.type ?? (firstResetError ? 'error' : null);

  return (
    <>
      <div className="login-atmosphere" aria-hidden="true" />
      <main className="login-layout">
        <section className="login-legend" aria-label="MetaDuel — O destino é forjado no duelo">
          <a className="login-brand" href="/login" aria-label="MetaDuel — início">
            <img
              className="login-brand-logo"
              src="/assets/identity/metaduel-logo-prata-transparente.png"
              alt="MetaDuel — O destino é forjado no duelo"
            />
          </a>
          <div className="legend-copy">
            <span className="login-kicker">
              <i /> BEM-VINDO AO UNIVERSO METADUEL
            </span>
            <h1>
              O destino
              <br />é forjado <span>no duelo.</span>
            </h1>
            <p>
              Desperte o poder das cartas. Construa seu deck, invoque criaturas lendárias e
              conquiste seu lugar entre os grandes duelistas do Egito antigo.
            </p>
            <div className="legend-seals" aria-label="Recursos do jogo">
              <span>
                <b>𓂀</b> DUELOS
              </span>
              <span>
                <b>𓆣</b> COLEÇÃO
              </span>
              <span>
                <b>𓃭</b> GLÓRIA
              </span>
            </div>
          </div>
          <div className="temple-art" aria-hidden="true">
            <div className="temple-sun" />
            <div className="temple-ring ring-one" />
            <div className="temple-ring ring-two" />
            <div className="temple-pyramid pyramid-back" />
            <div className="temple-pyramid pyramid-front" />
            <div className="temple-obelisk obelisk-left" />
            <div className="temple-obelisk obelisk-right" />
            <div className="temple-steps" />
            <div className="temple-ground" />
            <span className="temple-glyph glyph-one">𓂀</span>
            <span className="temple-glyph glyph-two">𓆣</span>
            <span className="temple-glyph glyph-three">𓋹</span>
          </div>
          <div className="legend-footer">
            <span>ESTRATÉGIA · HONRA · ETERNIDADE</span>
            <span>
              O DESTINO É FORJADO NO DUELO <b>◆</b>
            </span>
          </div>
        </section>

        <section className="login-side" aria-label="Acesso à conta">
          <div className="login-panel">
            <div className="panel-emblem" aria-hidden="true">
              <img src="/assets/metaduel-emblem.svg" alt="" />
            </div>
            <div className="panel-heading">
              <span className="panel-overline" id="form-kicker">
                {heading.kicker}
              </span>
              <h2 id="form-title">{heading.title}</h2>
              <p id="form-subtitle">{heading.subtitle}</p>
            </div>

            <div
              className={`login-tabs${isAuthTabs ? '' : ' hidden'}`}
              role="tablist"
              aria-label="Acesso ou cadastro"
            >
              <button
                type="button"
                className={`login-tab${view === 'login' ? ' active' : ''}`}
                data-mode="login"
                role="tab"
                aria-selected={view === 'login'}
                onClick={() => switchView('login')}
              >
                Entrar
              </button>
              <button
                type="button"
                className={`login-tab${view === 'register' ? ' active' : ''}`}
                data-mode="register"
                role="tab"
                aria-selected={view === 'register'}
                onClick={() => switchView('register')}
              >
                Criar conta
              </button>
            </div>

            {view === 'login' ? (
              <form
                id="login-form"
                noValidate
                onSubmit={loginForm.handleSubmit(values=>{
                  if(showActivation){if(!activationValid)return;setActivationShown(true);loginMutation.mutate({...values,activationPassword,legalAccepted:true,termsVersion:LEGAL_TERMS_VERSION,privacyVersion:LEGAL_PRIVACY_VERSION});}
                  else loginMutation.mutate(values);
                })}
              >
                <div className="field-group" id="login-identity-group">
                  <label htmlFor="login-identity" id="login-identity-label">
                    NOME DE DUELISTA OU E-MAIL
                  </label>
                  <input
                    id="login-identity"
                    autoComplete="username"
                    required
                    maxLength={190}
                    placeholder="Seu usuário ou e-mail"
                    {...loginForm.register('login')}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="login-password">SENHA</label>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    minLength={8}
                    maxLength={72}
                    required
                    placeholder="Mínimo de 8 caracteres"
                    {...loginForm.register('password')}
                  />
                </div>
                {showActivation&&<div className="field-group"><p>Primeiro acesso pelo Pegasus: defina sua senha pessoal e aceite os documentos abaixo.</p><label htmlFor="activation-password">NOVA SENHA PESSOAL</label><input id="activation-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={activationPassword} onChange={e=>{setActivationShown(true);setActivationPassword(e.target.value)}} required/><label htmlFor="activation-confirm">CONFIRMAR NOVA SENHA</label><input id="activation-confirm" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={activationConfirm} onChange={e=>setActivationConfirm(e.target.value)} required/><label className="legal-register-accept"><input type="checkbox" checked={activationAccepted} onChange={e=>setActivationAccepted(e.target.checked)}/><span>Li e aceito os <Link to="/termos" target="_blank" rel="noopener noreferrer">Termos de Uso</Link> e tomei conhecimento da <Link to="/privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</Link>.</span></label><button type="button" onClick={()=>{setActivationShown(false);setActivationPassword('');setActivationConfirm('');setActivationAccepted(false);loginMutation.reset()}}>Usar outra conta</button></div>}
                <button
                  id="login-forgot"
                  className="password-link"
                  type="button"
                  onClick={() => switchView('forgot')}
                >
                  Esqueceu sua senha?
                </button>
                <button
                  type="submit"
                  className={`login-submit${loginMutation.isPending ? ' is-loading' : ''}`}
                  id="login-submit"
                  disabled={loginMutation.isPending || (showActivation&&!activationValid)}
                >
                  <span>{loginMutation.isPending ? 'Validando acesso…' : 'Entrar no MetaDuel'}</span>
                  <b aria-hidden="true">↗</b>
                </button>
                <p
                  className={`login-message${authMessageType === 'error' ? ' is-error' : ''}${authMessageType === 'success' ? ' is-success' : ''}`}
                  id="login-message"
                  role="status"
                  aria-live="polite"
                >
                  {authMessageText}
                </p>
              </form>
            ) : null}

            {view === 'register' ? (
              <form
                id="login-form"
                noValidate
                onSubmit={registerForm.handleSubmit((values) => {if(registrationOpen)registerMutation.mutate(values);})}
              >
                {!registrationOpen&&<div role="status" className="login-message is-error" style={{position:'static',display:'block',marginBottom:12}}>{registration.isError?'Não foi possível consultar os cadastros. Tente novamente.':registration.data?.enabled===false?'Novos cadastros temporariamente suspensos para a preparação do lançamento. Já tem uma conta? Entre normalmente.':'Consultando disponibilidade de cadastro…'}{registration.isError&&<button type="button" onClick={()=>void registration.refetch()}>Tentar novamente</button>}</div>}
                <div className="field-group register-only">
                  <label htmlFor="register-username">NOME DE DUELISTA</label>
                  <input
                    id="register-username"
                    autoComplete="username"
                    minLength={2}
                    maxLength={32}
                    placeholder="Ex.: AB ou Farao Azul"
                    {...registerForm.register('username')}
                  />
                </div>
                <div className="field-group register-only">
                  <label htmlFor="register-email">E-MAIL</label>
                  <input
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    maxLength={190}
                    placeholder="voce@exemplo.com"
                    {...registerForm.register('email')}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="login-password">SENHA</label>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    required
                    placeholder="Mínimo de 8 caracteres"
                    {...registerForm.register('password')}
                  />
                </div>
                <label className="legal-register-accept register-only" htmlFor="register-legal-accept">
                  <input
                    type="checkbox"
                    id="register-legal-accept"
                    data-terms-version="2026-12-10"
                    data-privacy-version="2026-12-10"
                    {...registerForm.register('legalAccepted')}
                  />
                  <span>
                    Li e aceito os{' '}
                    <Link to="/termos" target="_blank" rel="noopener noreferrer">
                      Termos de Uso
                    </Link>{' '}
                    e tomei conhecimento da{' '}
                    <Link to="/privacidade" target="_blank" rel="noopener noreferrer">
                      Política de Privacidade
                    </Link>{' '}
                    e das{' '}
                    <Link to="/regras" target="_blank" rel="noopener noreferrer">
                      Regras da Comunidade
                    </Link>
                    .
                  </span>
                </label>
                <button
                  type="submit"
                  className={`login-submit${registerMutation.isPending ? ' is-loading' : ''}`}
                  id="login-submit"
                  disabled={registerMutation.isPending || !registrationOpen}
                >
                  <span>
                    {registerMutation.isPending ? 'Criando sua conta…' : 'Criar conta de duelista'}
                  </span>
                  <b aria-hidden="true">↗</b>
                </button>
                <p
                  className={`login-message${authMessageType === 'error' ? ' is-error' : ''}${authMessageType === 'success' ? ' is-success' : ''}`}
                  id="login-message"
                  role="status"
                  aria-live="polite"
                >
                  {authMessageText}
                </p>
              </form>
            ) : null}

            {view === 'forgot' ? (
              <form
                id="forgot-form"
                autoComplete="off"
                noValidate
                onSubmit={forgotForm.handleSubmit((values) => forgotMutation.mutate(values))}
              >
                <div className="field-group">
                  <label htmlFor="forgot-email">E-MAIL CADASTRADO</label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    maxLength={190}
                    required
                    placeholder="seuemail@dominio.com"
                    {...forgotForm.register('email')}
                  />
                </div>
                <p className="password-help">
                  Vamos enviar um link de recuperação de uso único. Ele expira em 20 minutos.
                </p>
                <button
                  type="submit"
                  className="login-submit"
                  id="forgot-submit"
                  disabled={forgotMutation.isPending}
                >
                  <span>
                    {forgotMutation.isPending
                      ? 'Enviando instruções…'
                      : 'Enviar link de recuperação'}
                  </span>
                  <b aria-hidden="true">↗</b>
                </button>
                <p
                  className={`login-message${forgotMessageType === 'error' ? ' is-error' : ''}${forgotMessageType === 'success' ? ' is-success' : ''}`}
                  id="forgot-message"
                  role="status"
                  aria-live="polite"
                >
                  {forgotMessageText}
                </p>
                <button
                  type="button"
                  className="password-link"
                  data-return-login
                  onClick={() => switchView('login')}
                >
                  ← Voltar para entrar
                </button>
              </form>
            ) : null}

            {view === 'reset' ? (
              <form
                id="reset-form"
                autoComplete="off"
                noValidate
                onSubmit={resetForm.handleSubmit((values) => resetMutation.mutate(values))}
              >
                {!resetCompleted ? (
                  <>
                    <div className="field-group">
                      <label htmlFor="reset-password">NOVA SENHA</label>
                      <input
                        id="reset-password"
                        type="password"
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                        required
                        disabled={resetTokenInvalid}
                        placeholder="Mínimo de 8 caracteres"
                        {...resetForm.register('newPassword')}
                      />
                    </div>
                    <div className="field-group">
                      <label htmlFor="reset-confirm">CONFIRMAR NOVA SENHA</label>
                      <input
                        id="reset-confirm"
                        type="password"
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                        required
                        disabled={resetTokenInvalid}
                        placeholder="Repita a nova senha"
                        {...resetForm.register('confirmPassword')}
                      />
                    </div>
                    <button
                      type="submit"
                      className="login-submit"
                      id="reset-submit"
                      disabled={resetTokenInvalid || resetMutation.isPending}
                    >
                      <span>
                        {resetMutation.isPending ? 'Atualizando senha…' : 'Redefinir minha senha'}
                      </span>
                      <b aria-hidden="true">↗</b>
                    </button>
                  </>
                ) : null}
                <p
                  className={`login-message${resetMessageType === 'error' ? ' is-error' : ''}${resetMessageType === 'success' ? ' is-success' : ''}`}
                  id="reset-message"
                  role="status"
                  aria-live="polite"
                >
                  {resetMessageText}
                </p>
                <button
                  type="button"
                  className="password-link"
                  data-return-login
                  onClick={() => switchView('login')}
                >
                  ← Voltar para entrar
                </button>
              </form>
            ) : null}

            <nav className="legal-login-footer" aria-label="Informações legais">
              <Link to="/regras" target="_blank" rel="noopener noreferrer">
                Regras
              </Link>
              <Link to="/termos" target="_blank" rel="noopener noreferrer">
                Termos
              </Link>
              <Link to="/privacidade" target="_blank" rel="noopener noreferrer">
                Privacidade
              </Link>
            </nav>
            <p className="login-security">
              <span aria-hidden="true">◈</span> Sua sessão é protegida. O acesso ao jogo exige uma
              conta autenticada.
            </p>
          </div>
          <div className="login-side-footer">
            <span>AO ENTRAR, VOCÊ RETORNA À SUA JORNADA.</span>
            <span>
              <a href="/health" target="_blank" rel="noreferrer">
                STATUS DA ARENA
              </a>
            </span>
          </div>
        </section>
      </main>
    </>
  );
}
