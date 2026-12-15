'use strict';

// Display-only Portuguese names and descriptions: never modifies canonical MySQL cards, duel objects or engine.
// YGOPRODeck language=pt is a presentation source keyed by immutable card passcodes.
const fs = require('node:fs/promises');
const path = require('node:path');
const { fetchCardsByIdsResilient } = require('./ygoprodeck.service');
const { translateText, splitTranslationText } = require('./card-machine-translation.service');
const { SHOP_SINGLE_ONLY_CARDS } = require('../game/shop-single-only-cards');
const SHOP_NAME_BY_ID = new Map(SHOP_SINGLE_ONLY_CARDS.map(card => [card.id, card]));

const CACHE_FILE = path.join(__dirname, '../../.cache/card-names-pt.json');
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;
const BATCH_SIZE = 35;
const AUTO_BATCH_SIZE = 20;
const AUTO_MAX_ITEMS_PER_RUN = 120;
const AUTO_RETRY_MS = 15 * 60 * 1000;
const AUTO_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;
const AUTO_REQUEST_INTERVAL_MS = 350;
let memoryCache = null;
let cacheRead = false;
let cacheReading = null;
let pending = null;
let lastFailedAt = 0;
let autoWorker = null;
let autoRetryAt = 0;

function cleanId(id) {
  const value = Number(id);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
function normalizePortugueseName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name && name.length <= 200 && !/[<>\x00-\x1F]/.test(name) ? name : null;
}
function normalizePortugueseDescription(value) {
  if (typeof value !== 'string') return null;
  const desc = value.trim().replace(/\r\n?/g, '\n');
  if (!desc || desc.length > 8000 || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(desc) || /<\s*\/?\s*[a-z][^>]*>/i.test(desc)) return null;
  return desc;
}
function mergeLocalization(rows, sourceCards, originalNames = {}, checked = [], originalDescriptions = {}) {
  const eligible = new Set(rows.map(row => cleanId(row.id)).filter(Boolean));
  const names = { ...originalNames };
  const descriptions = { ...originalDescriptions };
  const visited = new Set(checked.map(cleanId).filter(id => eligible.has(id)));
  for (const card of sourceCards || []) {
    const id = cleanId(card.id);
    const translated = normalizePortugueseName(card.name);
    if (!eligible.has(id)) continue;
    const desc = normalizePortugueseDescription(card.description ?? card.desc);
    if (translated) names[id] = translated;
    if (desc) descriptions[id] = desc;
    if (translated || desc) visited.add(id);
  }
  return { names, descriptions, checked: [...visited] };
}
function buildPayload(rows, cache) {
  const byId = {};
  const canonical = {};
  const descriptionsById = {};
  const descriptionsByCanonicalName = {};
  for (const row of rows) {
    const id = cleanId(row.id);
    const english = String(row.name || '').trim();
    if (!id || !english) continue;
    const singleOnly = SHOP_NAME_BY_ID.get(id);
    const officialName = normalizePortugueseName(cache.names?.[id]);
    const isUntranslated = officialName && officialName.toLowerCase() === english.toLowerCase();
    const pt = (!isUntranslated && officialName)
      || normalizePortugueseName(singleOnly?.namePt)
      || normalizePortugueseName(cache.autoNames?.[id])
      || officialName;
    if (pt) {
      byId[id] = pt;
      canonical[english] = pt;
    }
    const desc = normalizePortugueseDescription(cache.descriptions?.[id])
      || normalizePortugueseDescription(singleOnly?.description)
      || normalizePortugueseDescription(cache.autoDescriptions?.[id]);
    if (desc) {
      descriptionsById[id] = desc;
      descriptionsByCanonicalName[english] = desc;
    }
  }
  return {
    language: 'pt', source: 'YGOPRODeck + tradução automática',
    byId, byCanonicalName: canonical, descriptionsById, descriptionsByCanonicalName,
    translatedDescriptionCount: Object.keys(descriptionsById).length,
    translatedCount: Object.keys(byId).length,
    catalogCount: rows.length,
    autoTranslatedCount: rows.filter(row => !!cache.autoNames?.[cleanId(row.id)]).length,
    autoDescriptionCount: rows.filter(row => !!cache.autoDescriptions?.[cleanId(row.id)]).length,
    pendingAutoCount: countPendingAutomatic(rows, cache),
    autoRetryAt: autoRetryAt ? new Date(autoRetryAt).toISOString() : null,
    updatedAt: cache.updatedAt || null
  };
}
async function readCache() {
  if (cacheReading) return cacheReading;
  if (cacheRead) return memoryCache;
  cacheReading = (async () => {
    try {
      const data = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8'));
      if ([1, 2].includes(data?.version) && data.names && typeof data.names === 'object' && Array.isArray(data.checked)) memoryCache = data;
    } catch (_error) { /* First launch or an invalid cache file. */ }
    cacheRead = true;
    return memoryCache;
  })();
  try { return await cacheReading; } finally { cacheReading = null; }
}
async function writeCache(data) {
  try {
    await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true });
    const tempPath = `${CACHE_FILE}.${process.pid}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(data), 'utf8');
    await fs.rename(tempPath, CACHE_FILE);
  } catch (error) {
    console.warn('[PT nomes] Cache persistente indisponível:', error.message);
  }
}
async function getEligibleCards() {
  const { pool } = require('../config/database');
  const [rows] = await pool.execute('SELECT id, name FROM cards WHERE is_in_game = TRUE ORDER BY id');
  return rows;
}

async function synchronizeNames(rows, getBatch = ids => fetchCardsByIdsResilient(ids, undefined, 'pt'), now = Date.now()) {
  const cache = (await readCache()) || { version: 2, names: {}, descriptions: {}, checked: [], updatedAt: null };
  const eligible = [...new Set(rows.map(row => cleanId(row.id)).filter(Boolean))];
  const lastUpdate = Date.parse(cache.updatedAt || '');
  const mustRefresh = cache.version !== 2 || !Number.isFinite(lastUpdate) || now - lastUpdate > REFRESH_AFTER_MS;
  const alreadyChecked = new Set(mustRefresh ? [] : (cache.checked || []));
  const missing = eligible.filter(id => !alreadyChecked.has(id));
  if (!missing.length || (lastFailedAt && now - lastFailedAt < RETRY_AFTER_FAILURE_MS)) return buildPayload(rows, cache);

  let names = { ...cache.names };
  let descriptions = { ...(cache.descriptions || {}) };
  let checked = [...(mustRefresh ? [] : cache.checked)];
  try {
    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      const batch = missing.slice(i, i + BATCH_SIZE);
      const result = await getBatch(batch);
      const merged = mergeLocalization(rows, result.cards || [], names, checked, descriptions);
      names = merged.names;
      descriptions = merged.descriptions;
      checked = [...new Set([...merged.checked, ...batch])]; // absent PT names fall back to English in UI
    }
    const next = { ...cache, version: 2, names, descriptions, checked, updatedAt: new Date(now).toISOString() };
    memoryCache = next;
    await writeCache(next);
    lastFailedAt = 0;
    const payload = buildPayload(rows, next);
    console.log(`[PT nomes] ${payload.translatedCount}/${payload.catalogCount} cartas habilitadas com nome disponível em português (cache independente).`);
    return payload;
  } catch (error) {
    lastFailedAt = now;
    console.warn('[PT nomes] Traduções indisponíveis; nomes canônicos preservados:', error.message);
    return buildPayload(rows, cache);
  }
}

// Unknown PT names are queued for automatic translation; already translated official
// names always win. Failed/unchanged outputs are retried after one week, not on every GET.
function isNameMissing(row, cache, now = Date.now()) {
  const id = cleanId(row.id);
  if (!id || !row.name || SHOP_NAME_BY_ID.get(id)?.namePt) return false;
  const official = normalizePortugueseName(cache.names?.[id]);
  if (official && official.toLowerCase() !== String(row.name).trim().toLowerCase()) return false;
  if (normalizePortugueseName(cache.autoNames?.[id])) return false;
  return now - (Number(cache.autoNameAttempt?.[id]) || 0) >= AUTO_RECHECK_MS;
}
function isDescriptionMissing(row, cache, now = Date.now()) {
  const id = cleanId(row.id);
  if (!id || normalizePortugueseDescription(cache.descriptions?.[id])
    || normalizePortugueseDescription(SHOP_NAME_BY_ID.get(id)?.description)
    || normalizePortugueseDescription(cache.autoDescriptions?.[id])) return false;
  return now - (Number(cache.autoDescriptionAttempt?.[id]) || 0) >= AUTO_RECHECK_MS;
}
function countPendingAutomatic(rows, cache, now = Date.now()) {
  return rows.filter(row => isNameMissing(row, cache, now) || isDescriptionMissing(row, cache, now)).length;
}
function remainingDailyQuota(cache, env = process.env, now = Date.now()) {
  if (env.CARD_TRANSLATION_LIBRE_URL) return Infinity;
  const day = new Date(now).toISOString().slice(0, 10);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.CARD_TRANSLATION_CONTACT_EMAIL || '');
  const ceiling = validEmail ? 46000 : 4500;
  return Math.max(0, ceiling - (cache.autoUsage?.day === day ? Number(cache.autoUsage.used || 0) : 0));
}
function chargeTranslation(cache, text, env = process.env, now = Date.now()) {
  if (env.CARD_TRANSLATION_LIBRE_URL) return;
  const day = new Date(now).toISOString().slice(0, 10);
  if (!cache.autoUsage || cache.autoUsage.day !== day) cache.autoUsage = { day, used: 0 };
  const cost = [...String(text)].length;
  if (cost > remainingDailyQuota(cache, env, now)) {
    const error = new Error('Cota diária de tradução automática atingida; continuação no dia seguinte.');
    error.code = 'AUTO_DAILY_QUOTA';
    throw error;
  }
  cache.autoUsage.used += cost;
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

// Injectable and network-free in tests; returns the updated cache without DB changes.
async function translateMissingCards(rows, cache, {
  fetchEnglish = ids => fetchCardsByIdsResilient(ids, undefined, 'en'),
  translate = text => translateText(text),
  save = async () => {},
  pause = sleep,
  now = () => Date.now(),
  env = process.env,
  maxItems = AUTO_MAX_ITEMS_PER_RUN,
  prioritizeDescriptions = false
} = {}) {
  const updated = { ...cache,
    autoNames: { ...(cache.autoNames || {}) },
    autoDescriptions: { ...(cache.autoDescriptions || {}) },
    autoNameAttempt: { ...(cache.autoNameAttempt || {}) },
    autoDescriptionAttempt: { ...(cache.autoDescriptionAttempt || {}) },
    autoUsage: { ...(cache.autoUsage || {}) }
  };
  const clean = rows.filter(row => cleanId(row.id) && row.name);
  const names = clean.filter(row => isNameMissing(row, updated, now()));
  const descriptions = clean.filter(row => isDescriptionMissing(row, updated, now()));
  // Backwards-compatible public routine: older callers still translate names
  // first. The background worker opts into balanced work so texts never starve
  // behind a large queue of untranslated names.
  let candidates;
  if (prioritizeDescriptions) {
    const descriptionBudget = Math.max(1, Math.ceil(maxItems * 0.7));
    const descFirst = descriptions.slice(0, descriptionBudget).map(row => ({ row, kind: 'description' }));
    const nameNext = names.slice(0, Math.max(0, maxItems - descFirst.length)).map(row => ({ row, kind: 'name' }));
    candidates = [...descFirst, ...nameNext];
    // If there aren't enough names, continue with more untranslated effects.
    if (candidates.length < maxItems) {
      candidates.push(...descriptions.slice(descFirst.length, descFirst.length + maxItems - candidates.length).map(row => ({ row, kind: 'description' })));
    }
  } else {
    const isNames = names.length > 0;
    candidates = (isNames ? names : descriptions).slice(0, maxItems).map(row => ({ row, kind: isNames ? 'name' : 'description' }));
  }
  let translated = 0;
  for (let i = 0; i < candidates.length; i += AUTO_BATCH_SIZE) {
    const batch = candidates.slice(i, i + AUTO_BATCH_SIZE);
    const englishIds = batch.filter(item => item.kind === 'description').map(item => cleanId(item.row.id));
    let englishById = new Map();
    if (englishIds.length) {
      const english = await fetchEnglish(englishIds);
      englishById = new Map((english.cards || []).map(card => [cleanId(card.id), card]));
    }
    for (const { row, kind } of batch) {
      const id = cleanId(row.id);
      const isNames = kind === 'name';
      const text = isNames ? String(row.name).trim() : String(englishById.get(id)?.description || '').trim();
      const attempt = isNames ? updated.autoNameAttempt : updated.autoDescriptionAttempt;
      const dest = isNames ? updated.autoNames : updated.autoDescriptions;
      if (!text) { attempt[id] = now(); await save(updated); continue; }
      const parts = isNames && Buffer.byteLength(text, 'utf8') <= 400 ? [text] : splitTranslationText(text, 400);
      const result = [];
      for (const part of parts) {
        chargeTranslation(updated, part, env, now());
        // Persist budget before issuing the request, including on network failure.
        await save(updated);
        const value = await translate(part);
        if (!value) throw new Error('Tradutor retornou texto vazio.');
        result.push(value);
        if (!env.CARD_TRANSLATION_LIBRE_URL) await pause(AUTO_REQUEST_INTERVAL_MS);
      }
      const candidate = result.join(' ');
      const cleanText = isNames ? normalizePortugueseName(candidate) : normalizePortugueseDescription(candidate);
      attempt[id] = now();
      if (cleanText && cleanText.toLowerCase() !== text.toLowerCase()) {
        dest[id] = cleanText;
        translated++;
      }
      await save(updated);
    }
  }
  return { cache: updated, translated, processed: candidates.length };
}

function scheduleAutoTranslations(rows) {
  if (autoWorker || Date.now() < autoRetryAt || !countPendingAutomatic(rows, memoryCache || {})) return;
  // Intentionally asynchronous: a player never waits for dozens of third-party
  // translation requests just to open the catalog or duel screen.
  autoWorker = (async () => {
    try {
      const result = await translateMissingCards(rows, memoryCache || {}, {
        prioritizeDescriptions: true,
        save: async data => { memoryCache = data; await writeCache(data); }
      });
      memoryCache = result.cache;
      await writeCache(result.cache);
      if (result.translated) console.log(`[PT nomes] Tradução automática: +${result.translated} registros salvos sem alterar o catálogo.`);
      // Long jobs continue when the client polls; avoids unbounded API load.
      if (result.processed >= AUTO_MAX_ITEMS_PER_RUN) autoRetryAt = Date.now() + 10000;
    } catch (error) {
      const tomorrow = new Date(); tomorrow.setUTCHours(24, 0, 0, 0);
      autoRetryAt = error.code === 'AUTO_DAILY_QUOTA' ? tomorrow.getTime() : Date.now() + AUTO_RETRY_MS;
      console.warn('[PT nomes] Tradução automática adiada:', error.message);
    }
  })().finally(() => { autoWorker = null; });
}

async function getCardNameLocalization() {
  if (pending) return pending;
  pending = (async () => {
    const rows = await getEligibleCards();
    await synchronizeNames(rows);
    scheduleAutoTranslations(rows);
    return buildPayload(rows, memoryCache || {});
  })();
  try { return await pending; } finally { pending = null; }
}
// Search aliases are read-only and never schedule translation/network work.
function normalizeSearchName(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}
function findLocalizedCardIds(query, cache = {}, exact = false) {
  const term = normalizeSearchName(query);
  if (!term) return [];
  const ids = new Set();
  const add = (rawId, rawName) => {
    const id = cleanId(rawId), name = normalizePortugueseName(rawName);
    if (!id || !name) return;
    const normalized = normalizeSearchName(name);
    if (exact ? normalized === term : normalized.includes(term)) ids.add(id);
  };
  for (const [id, name] of Object.entries(cache.names || {})) add(id, name);
  for (const [id, name] of Object.entries(cache.autoNames || {})) add(id, name);
  for (const [id, card] of SHOP_NAME_BY_ID) add(id, card.namePt);
  return [...ids];
}
async function searchLocalizedCardIds(query, exact = false) {
  return findLocalizedCardIds(query, (await readCache()) || {}, exact);
}
module.exports = { searchLocalizedCardIds, findLocalizedCardIds, normalizeSearchName, getCardNameLocalization, mergeLocalization, buildPayload, normalizePortugueseName, normalizePortugueseDescription, synchronizeNames,
  isNameMissing, isDescriptionMissing, translateMissingCards, remainingDailyQuota, chargeTranslation };
