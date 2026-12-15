'use strict';

const DOCUMENTS = Object.freeze({
  '/regras': 'regras',
  '/termos': 'termos',
  '/privacidade': 'privacidade'
});
const TERMS_VERSION = '2026-12-10';
const PRIVACY_VERSION = '2026-12-10';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function operatorName(env = process.env) {
  return env.LEGAL_OPERATOR_NAME?.trim() || 'Identificação do operador pendente';
}
function contactMarkup(env = process.env) {
  const email = String(env.LEGAL_PRIVACY_CONTACT_EMAIL || '').trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 190) {
    return '<span class="legal-pending">Canal de contato ainda não configurado pelo operador</span>';
  }
  return `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`;
}
function getPublicMeta(env = process.env) {
  const email = String(env.LEGAL_PRIVACY_CONTACT_EMAIL || '').trim();
  const validEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) && email.length <= 190 ? email : null;
  return {
    operatorName: operatorName(env),
    operatorDocument: String(env.LEGAL_OPERATOR_DOCUMENT || '').trim() || 'Não informada',
    privacyContactEmail: validEmail,
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION
  };
}

module.exports = { DOCUMENTS, TERMS_VERSION, PRIVACY_VERSION, getPublicMeta, escapeHtml, contactMarkup };
