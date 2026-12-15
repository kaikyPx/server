'use strict';

// Display-only translation provider. No card identity, duel rule or MySQL data is changed.
// MyMemory works without a key, but has a daily quota. A self-hosted LibreTranslate
// instance may be configured for larger catalogs using CARD_TRANSLATION_LIBRE_URL.
const MYMEMORY_URL = 'https://api.mymemory.translated.net/get';
const REQUEST_TIMEOUT_MS = 12000;

function getLibreUrl(env = process.env) {
  if (!env.CARD_TRANSLATION_LIBRE_URL) return null;
  let parsed;
  try { parsed = new URL(env.CARD_TRANSLATION_LIBRE_URL); } catch (_) { throw new Error('CARD_TRANSLATION_LIBRE_URL inválida.'); }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('URL do LibreTranslate não pode conter credenciais ou query.');
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))) {
    throw new Error('LibreTranslate exige HTTPS ou servidor local.');
  }
  parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/translate`;
  return parsed.href;
}

function cleanTranslatedText(value) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/&(?:amp|quot|#39|lt|gt);/g, entity => ({'&amp;':'&','&quot;':'"','&#39;':"'",'&lt;':'<','&gt;':'>'}[entity]))
    .trim();
  if (!text || text.length > 8000 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text) || /<\s*\/?\s*[a-z][^>]*>/i.test(text)) return null;
  if (/^(?:you have reached|daily quota|quota exceeded|too many requests)/i.test(text)) return null;
  return text;
}

async function translateText(text, { fetchImpl = fetch, env = process.env } = {}) {
  const source = String(text || '').trim();
  if (!source) return null;
  const libre = getLibreUrl(env);
  let response;
  if (libre) {
    const body = { q: source, source: 'en', target: 'pt', format: 'text' };
    if (env.CARD_TRANSLATION_LIBRE_KEY) body.api_key = env.CARD_TRANSLATION_LIBRE_KEY;
    response = await fetchImpl(libre, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } else {
    if (Buffer.byteLength(source, 'utf8') > 450) throw new Error('Trecho excedeu o limite seguro da tradução automática.');
    const params = new URLSearchParams({ q: source, langpair: 'en|pt-BR', mt: '1' });
    if (env.CARD_TRANSLATION_CONTACT_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.CARD_TRANSLATION_CONTACT_EMAIL)) {
      params.set('de', env.CARD_TRANSLATION_CONTACT_EMAIL);
    }
    response = await fetchImpl(`${MYMEMORY_URL}?${params}`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  }
  if (!response.ok) throw new Error(`Serviço de tradução retornou HTTP ${response.status}.`);
  const payload = await response.json();
  if (!libre && Number(payload.responseStatus || 200) !== 200) {
    throw new Error(`Serviço de tradução: ${String(payload.responseDetails || 'limite ou indisponibilidade').slice(0, 120)}`);
  }
  const translated = cleanTranslatedText(libre ? payload.translatedText : payload.responseData?.translatedText);
  if (!translated) throw new Error('Tradução vazia, inválida ou limite do serviço alcançado.');
  return translated;
}

// Chunk on words/sentence punctuation to respect the MyMemory 500-byte q limit.
function splitTranslationText(text, maxBytes = 400) {
  const input = String(text || '').trim();
  if (!input) return [];
  const chunks = [];
  let remaining = input;
  while (remaining) {
    if (Buffer.byteLength(remaining, 'utf8') <= maxBytes) { chunks.push(remaining); break; }
    let prefix = '';
    for (const ch of remaining) {
      if (Buffer.byteLength(prefix + ch, 'utf8') > maxBytes) break;
      prefix += ch;
    }
    const boundary = Math.max(prefix.lastIndexOf('. '), prefix.lastIndexOf('! '), prefix.lastIndexOf('? '), prefix.lastIndexOf('\n'), prefix.lastIndexOf(' '));
    const cut = boundary > prefix.length / 3 ? boundary + 1 : prefix.length;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  return chunks;
}

module.exports = { translateText, splitTranslationText, cleanTranslatedText, getLibreUrl };
