import { toast } from '@/lib/toast';

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Não redireciona para /login em caso de HTTP 401 (ex.: probe opcional de sessão). */
  skipAuthRedirect?: boolean;
  /** Suprime o toast automático para erros 403/429/5xx. */
  silentError?: boolean;
}

const DEFAULT_ERROR_MESSAGES: Record<number, string> = {
  400: 'Solicitação inválida.',
  401: 'Sua sessão expirou. Faça login novamente.',
  403: 'Você não tem permissão para realizar esta ação.',
  404: 'Recurso não encontrado.',
  409: 'Conflito ao processar a solicitação.',
  429: 'Muitas tentativas. Aguarde alguns instantes e tente novamente.',
  500: 'Erro interno do servidor. Tente novamente em instantes.',
  503: 'Serviço temporariamente indisponível.',
};

function extractErrorMessage(status: number, payload: unknown): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.error === 'string' && record.error.trim()) return record.error;
    if (typeof record.message === 'string' && record.message.trim()) return record.message;
  }
  return DEFAULT_ERROR_MESSAGES[status] ?? 'Não foi possível concluir a operação.';
}

function handleGlobalHttpError(
  status: number,
  message: string,
  options: Pick<ApiRequestOptions, 'skipAuthRedirect' | 'silentError'>,
): void {
  if (status === 401 && !options.skipAuthRedirect) {
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.assign('/login');
    }
    return;
  }

  if (options.silentError) return;

  if (status === 403) {
    toast({
      title: 'Acesso negado',
      description: message,
      variant: 'destructive',
    });
  } else if (status === 429) {
    toast({
      title: 'Limite de requisições atingido',
      description: message,
      variant: 'warning',
    });
  } else if (status >= 500) {
    toast({
      title: 'Erro no servidor',
      description: message,
      variant: 'destructive',
    });
  }
}

export async function apiFetch<T>(
  url: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { body, headers: customHeaders, skipAuthRedirect, silentError, ...rest } = options;

  const headers = new Headers(customHeaders);
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  let serializedBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (isFormData || typeof body === 'string' || body instanceof Blob) {
      serializedBody = body;
    } else {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      serializedBody = JSON.stringify(body);
    }
  }

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const response = await fetch(url, {
    ...rest,
    headers,
    body: serializedBody,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload: unknown = isJson
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  if (!response.ok) {
    const message = extractErrorMessage(response.status, payload);
    handleGlobalHttpError(response.status, message, { skipAuthRedirect, silentError });
    throw new ApiError(response.status, message, payload);
  }

  if (!isJson && typeof payload === 'string' && /^\s*<(?:!doctype|html)/i.test(payload)) {
    handleGlobalHttpError(401, DEFAULT_ERROR_MESSAGES[401], { skipAuthRedirect, silentError });
    throw new ApiError(401, DEFAULT_ERROR_MESSAGES[401], null);
  }

  // Revalida a associação atual após mutações de clã/convites nesta sessão.
  if (typeof window !== 'undefined' && rest.method !== 'GET' &&
      (/^\/api\/clans\/?$/.test(url) || /^\/api\/clans\/\d+(?:\/(?:leave|disband|members\/\d+|requests\/\d+))?$/.test(url) || /^\/api\/chat\/invites\/\d+\/respond$/.test(url))) {
    window.dispatchEvent(new Event('metaduel:clan-tags-changed'));
  }
  return payload as T;
}

export const apiClient = {
  get: <T>(url: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(url, { ...options, method: 'GET' }),

  post: <T>(url: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(url, { ...options, method: 'POST', body }),

  put: <T>(url: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(url, { ...options, method: 'PUT', body }),

  patch: <T>(url: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(url, { ...options, method: 'PATCH', body }),

  /** DELETE aceita `body` opcional nas opções (rotas que exigem confirmação no corpo). */
  delete: <T>(url: string, options?: Omit<ApiRequestOptions, 'method'>) =>
    apiFetch<T>(url, { ...options, method: 'DELETE' }),
};
