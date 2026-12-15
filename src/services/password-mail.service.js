'use strict';
// Envio via API HTTPS do Resend (fetch nativo do Node 20+; sem dependências extras).
// Sem configuração, a recuperação informa indisponibilidade; nunca expõe tokens na resposta/log.
function mailConfiguration() {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.PASSWORD_RESET_FROM || '').trim();
  const publicUrl = String(process.env.PUBLIC_BASE_URL || '').trim();
  let base;
  try { base = new URL(publicUrl); } catch (_error) { base = null; }
  const local = base && ['localhost', '127.0.0.1'].includes(base.hostname);
  if (!apiKey || !from || !base || (base.protocol !== 'https:' && !(local && base.protocol === 'http:')) || base.username || base.password || base.search || base.hash) {
    throw Object.assign(new Error('A recuperação por e-mail ainda não está configurada. Contate o suporte.'), { status: 503 });
  }
  return { apiKey, from, base: base.origin };
}
function resetLink(base, token) { return `${base}/login#reset=${encodeURIComponent(token)}`; }
async function sendRecoveryEmail(email, token, fetcher = fetch) {
  const config = mailConfiguration();
  const link = resetLink(config.base, token);
  const text = `Você solicitou uma nova senha para sua conta MetaDuel.\n\nAcesse este link para cadastrar sua nova senha:\n${link}\n\nO link expira em 20 minutos e só pode ser usado uma vez.\n\nSe você não pediu isso, ignore esta mensagem. Sua senha continuará a mesma.\n`;
  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.from, to: [email], subject: 'MetaDuel — redefinição de senha', text }),
    signal: AbortSignal.timeout(12000), redirect: 'error'
  });
  if (!response.ok) throw new Error(`Provedor de e-mail recusou o envio (HTTP ${response.status}).`);
  return true;
}
module.exports = { mailConfiguration, resetLink, sendRecoveryEmail };
