// Load the database driver only for routines that actually need persistence.
// Pure API normalizers/import helpers can then be tested without a live MySQL dependency.
function getPool() { return require('../config/database').pool; }
const BASE_URL = 'https://db.ygoprodeck.com/api/v7/cardinfo.php';
// YGOPRODeck usa `pt` para a tradução portuguesa; não existe código separado pt-BR na API.
const TEXT_LANGUAGE = 'pt';
const memoryCache = new Map();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const { getCardBanlistInfo, normalizeCardIdentity } = require('../game/banlist');

function validDate(value) {
  const date = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01' || date > '2099-12-31') return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function normalizeCard(card) {
  const image = card.card_images && card.card_images[0];
  return {
    id: Number(card.id), name: card.name, type: card.type, frameType: card.frameType || null,
    description: card.desc || '', atk: card.atk ?? null, def: card.def ?? null,
    level: card.level ?? null, race: card.race ?? null, attribute: card.attribute ?? null,
    archetype: card.archetype ?? null, firstTcgDate: card.misc_info?.[0]?.tcg_date || null,
    imageUrl: image?.image_url_small || image?.image_url || null, imageLarge: image?.image_url || null, sourceUrl: card.ygoprodeck_url || null,
    sets: (card.card_sets || []).map(set => ({ setName: set.set_name || '', setCode: set.set_code || '', setRarity: set.set_rarity || '', setPrice: set.set_price || null }))
  };
}

async function persistCards(cards, { preserveExistingName = true } = {}) {
  if (!cards.length) return;
  // O texto (desc) vem em português; nomes canônicos em inglês são preservados para que
  // o motor, as listas fixas e a auditoria continuem identificando as cartas por nome/ID.
  const nameUpdate = preserveExistingName
    ? "name=COALESCE(NULLIF(name, ''), VALUES(name)),"
    : 'name=VALUES(name),';
  const pool = getPool();
  const sql = `INSERT INTO cards
    (id, name, card_type, frame_type, description, atk, def, level_value, race, attribute_value, archetype, first_tcg_date, image_url, source_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE ${nameUpdate} card_type=VALUES(card_type), frame_type=VALUES(frame_type),
    description=VALUES(description), atk=VALUES(atk), def=VALUES(def), level_value=VALUES(level_value),
    race=VALUES(race), attribute_value=VALUES(attribute_value), archetype=VALUES(archetype),
    first_tcg_date=COALESCE(VALUES(first_tcg_date), first_tcg_date), image_url=VALUES(image_url), source_url=VALUES(source_url), synced_at=CURRENT_TIMESTAMP`;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const c of cards) {
      await connection.execute(sql, [c.id, c.name, c.type, c.frameType, c.description,
        c.atk, c.def, c.level, c.race, c.attribute, c.archetype, validDate(c.firstTcgDate), c.imageLarge || c.imageUrl, c.sourceUrl]);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

async function searchCards({ name, fname, limit = 20, offset = 0 }) {
  const params = new URLSearchParams();
  if (name) params.set('name', name);
  else params.set('fname', fname);
  params.set('language', 'pt');
  params.set('num', String(limit));
  params.set('offset', String(offset));
  const url = `${BASE_URL}?${params.toString()}`;
  const cacheKey = url;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    // Se o MySQL estava desligado na primeira consulta, tenta persistir novamente ao usar o cache.
    try { await persistCards(cached.data, { preserveExistingName: true }); }
    catch (error) { console.warn('Catálogo em cache não foi persistido no MySQL:', error.message); }
    return cached.data;
  }

  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  } catch (error) {
    const wrapped = new Error(error.name === 'TimeoutError' ? 'A API de cartas demorou demais para responder.' : 'Não foi possível conectar à API de cartas. Verifique sua internet.');
    wrapped.status = 502;
    throw wrapped;
  }
  if (response.status === 400 || response.status === 404) {
    const empty = [];
    memoryCache.set(cacheKey, { data: empty, expiresAt: Date.now() + 60_000 });
    return empty;
  }
  if (!response.ok) {
    const error = new Error(`A API de cartas retornou HTTP ${response.status}.`);
    error.status = 502;
    throw error;
  }
  const payload = await response.json();
  const cards = (payload.data || []).map(normalizeCard);
  memoryCache.set(cacheKey, { data: cards, expiresAt: Date.now() + CACHE_TTL_MS });
  // Pesquisa continua disponível mesmo se o banco estiver desligado; a persistência é tentada quando há conexão.
  try { await persistCards(cards, { preserveExistingName: true }); }
  catch (error) { console.warn('Catálogo: não foi possível persistir resultado no MySQL:', error.message); }
  return cards;
}



async function fetchCardsForSet(setName, language = TEXT_LANGUAGE, fetchImpl = fetch) {
  const cleanName = String(setName || '').trim();
  if (!cleanName || cleanName.length > 120) throw new Error('Nome de coleção inválido.');
  const params = new URLSearchParams({ cardset: cleanName });
  // A API usa o idioma omitido para inglês e `pt` para português.
  if (language && language !== 'en') params.set('language', language);
  let response;
  try {
    response = await fetchImpl(`${BASE_URL}?${params.toString()}`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    const wrapped = new Error(error.name === 'TimeoutError' ? 'A API de cartas demorou demais para carregar o set.' : 'Não foi possível conectar à API para carregar o set de cartas.');
    wrapped.status = 502;
    throw wrapped;
  }
  if (response.status === 400 || response.status === 404) return [];
  if (!response.ok) {
    const wrapped = new Error(`A API de cartas respondeu HTTP ${response.status} ao carregar o set.`);
    wrapped.status = 502;
    throw wrapped;
  }
  const payload = await response.json();
  return (payload.data || []).map(normalizeCard);
}

const fetchCardsBySet = fetchCardsForSet;

function mergePortugueseTextWithCanonicalNames(portugueseCards = [], englishCards = []) {
  const englishById = new Map(englishCards.map(card => [Number(card.id), card]));
  return portugueseCards.map(card => {
    const canonical = englishById.get(Number(card.id));
    // Só o nome vem da resposta inglesa. Description, atributos e tipos continuam da API pt.
    return { ...card, name: canonical?.name || card.name };
  });
}

// A resposta PT do endpoint cardset pode omitir Normais clássicos presentes no EN.
// Sempre une os DOIS catálogos; texto PT prevalece para o mesmo passcode.
// Exige confirmação de pertencimento à coleção em cada registro retornado.
function mergeLocalizedSetCards(setName, portugueseCards = [], englishCards = []) {
  const belongsToSet = card => Array.isArray(card?.sets) && card.sets.some(
    set => String(set.setName || '').trim().toLowerCase() === String(setName).trim().toLowerCase()
  );
  const english = englishCards.filter(belongsToSet);
  const byId = new Map(english.map(card => [Number(card.id), card]));
  for (const card of mergePortugueseTextWithCanonicalNames(portugueseCards.filter(belongsToSet), english)) {
    byId.set(Number(card.id), card);
  }
  return [...byId.values()].filter(card => Number.isSafeInteger(Number(card.id)) && Number(card.id) > 0);
}

async function getCardsBySet(setName) {
  const cleanName = String(setName || '').trim();
  if (!cleanName || cleanName.length > 120) throw new Error('Nome de coleção inválido.');
  const cacheKey = `cardset:pt:${cleanName.toLowerCase()}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    try { await persistCards(cached.data, { preserveExistingName: cached.preserveExistingName !== false }); }
    catch (error) { console.warn('Catálogo em cache não foi persistido no MySQL:', error.message); }
    return cached.data;
  }

  let portugueseCards = [];
  let englishCards = [];
  let ptError = null;
  let enError = null;
  try { portugueseCards = await fetchCardsForSet(cleanName, TEXT_LANGUAGE); }
  catch (error) { ptError = error; }
  try { englishCards = await fetchCardsForSet(cleanName, 'en'); }
  catch (error) { enError = error; }
  // A falha de um idioma não deve deixar a coleção inteira fora do sorteio.
  if (ptError && enError) throw ptError;
  if (ptError) console.warn(`Catálogo PT indisponível para ${cleanName}; usando EN: ${ptError.message}`);
  if (enError) console.warn(`Catálogo EN indisponível para ${cleanName}; usando PT: ${enError.message}`);
  const cards = mergeLocalizedSetCards(cleanName, portugueseCards, englishCards);
  if (englishCards.length > portugueseCards.length) {
    console.log(`YGOPRODeck: ${Math.max(0, cards.length - portugueseCards.length)} carta(s) adicionais de ${cleanName} recuperadas pela base inglesa.`);
  }
  const englishIds = new Set(englishCards.map(card => Number(card.id)));
  const preserveExistingName = cards.some(card => !englishIds.has(Number(card.id)));
  if (cards.length) await persistCards(cards, { preserveExistingName });
  memoryCache.set(cacheKey, {
    data: cards, preserveExistingName, expiresAt: Date.now() + CACHE_TTL_MS
  });
  return cards;
}

// A API pode responder HTTP 400 a um lote de IDs quando apenas um deles não existe
// em sua base. Consultar o lote inteiro falhava então a importação de todas as cartas.
// Em caso de 400/404, dividimos o lote e isolamos o ID problemático sem perder os válidos.
const ID_API_MIN_INTERVAL_MS = 55; // respeita o limite documentado de 20 requisições/segundo
let idApiQueue = Promise.resolve();
let lastIdApiRequestAt = 0;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function fetchIdApi(url, options) {
  const request = idApiQueue.then(async () => {
    const waitMs = ID_API_MIN_INTERVAL_MS - (Date.now() - lastIdApiRequestAt);
    if (waitMs > 0) await delay(waitMs);
    lastIdApiRequestAt = Date.now();
    return fetch(url, options);
  });
  idApiQueue = request.then(() => undefined, () => undefined);
  return request;
}

async function fetchCardsByIdsResilient(ids, fetchImpl = fetchIdApi, language = TEXT_LANGUAGE) {
  if (!ids.length) return { cards: [], invalidIds: [] };
  // A API usa passcodes de oito dígitos; algumas cartas antigas começam com zero.
  // Os IDs internos/SQL são numéricos, então repomos o zero só na chamada HTTP.
  const params = new URLSearchParams({
    id: ids.map(id => String(id).padStart(8, '0')).join(',')
  });
  // YGOPRODeck v7: English is the default. `language=en` is NOT valid;
  // the only accepted language values are fr/de/it/pt. Sending en caused
  // the fallback to fail with HTTP 400 and mark available cards as missing.
  if (language && language !== 'en') params.set('language', language);
  let response;
  try {
    response = await fetchImpl(`${BASE_URL}?${params.toString()}`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    const wrapped = new Error(error.name === 'TimeoutError' ? 'A API de cartas demorou demais para responder.' : 'Não foi possível conectar à API de cartas. Verifique a internet.');
    wrapped.status = 502;
    throw wrapped;
  }

  if (response.status === 400 || response.status === 404) {
    if (ids.length === 1) {
      let apiMessage = '';
      try {
        const body = await response.json();
        apiMessage = typeof body?.error === 'string' ? body.error : '';
      } catch (_) { /* Algumas respostas de erro não contêm JSON. */ }
      return { cards: [], invalidIds: [{ id: ids[0], message: apiMessage }] };
    }
    const midpoint = Math.ceil(ids.length / 2);
    const left = await fetchCardsByIdsResilient(ids.slice(0, midpoint), fetchImpl, language);
    const right = await fetchCardsByIdsResilient(ids.slice(midpoint), fetchImpl, language);
    return {
      cards: [...left.cards, ...right.cards],
      invalidIds: [...left.invalidIds, ...right.invalidIds]
    };
  }

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json();
      if (typeof body?.error === 'string') detail = ` ${body.error}`;
    } catch (_) { /* Mantém o diagnóstico HTTP mesmo sem corpo JSON. */ }
    const wrapped = new Error(`A API de cartas respondeu HTTP ${response.status} ao importar cartas por ID.${detail}`);
    wrapped.status = 502;
    throw wrapped;
  }

  const payload = await response.json();
  return { cards: (payload.data || []).map(normalizeCard), invalidIds: [] };
}

// A base localizada em português pode omitir cartas antigas que existem na base inglesa.
// Para passcodes aprovados, tenta pt primeiro e consulta en apenas para os IDs faltantes.
// O resultado mantém os textos PT quando disponíveis e usa o registro EN como fallback.
async function fetchCardsByIdsWithLanguageFallback(ids, fetchImpl = fetchIdApi) {
  const clean = [...new Set(ids.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
  if (!clean.length) return { cards: [], fallbackCards: [], invalidIds: [] };

  let portuguese = { cards: [], invalidIds: [] };
  let portugueseError = null;
  try {
    portuguese = await fetchCardsByIdsResilient(clean, fetchImpl, 'pt');
  } catch (error) {
    portugueseError = error;
  }

  const foundPt = new Set(portuguese.cards.map(card => Number(card.id)));
  const missingPt = clean.filter(id => !foundPt.has(id));
  let english = { cards: [], invalidIds: [] };
  let englishError = null;
  if (missingPt.length) {
    try {
      english = await fetchCardsByIdsResilient(missingPt, fetchImpl, 'en');
    } catch (error) {
      englishError = error;
    }
  }

  if (portugueseError && englishError) {
    throw new Error(`Falha ao consultar a API em português (${portugueseError.message}) e em inglês (${englishError.message}).`);
  }
  if (portugueseError && !english.cards.length) throw portugueseError;
  if (englishError && !portuguese.cards.length) throw englishError;

  const fallbackIds = new Set(english.cards.map(card => Number(card.id)));
  const byId = new Map();
  for (const card of english.cards) byId.set(Number(card.id), card);
  // A versão PT sempre prevalece quando existe para o mesmo passcode.
  for (const card of portuguese.cards) byId.set(Number(card.id), card);
  const cards = [...byId.values()];
  const returnedIds = new Set(cards.map(card => Number(card.id)));
  const unresolvedIds = clean.filter(id => !returnedIds.has(id));
  return {
    cards,
    fallbackCards: cards.filter(card => fallbackIds.has(Number(card.id))),
    invalidIds: unresolvedIds.map(id => ({ id }))
  };
}

// An unavailable passcode is not proof that the card is invalid; another
// endpoint, a pre-existing SQL record or a future API refresh may contain it.
// Keep retrying on later cache refreshes, but avoid repeating the same warning
// every six hours when the provider continually omits a verified legacy ID.
const missingIdWarnings = new Map();
const MISSING_ID_WARNING_INTERVAL_MS = 24 * 60 * 60 * 1000;
function warnUnresolvedIds(unresolvedIds, now = Date.now()) {
  if (!unresolvedIds.length) return false;
  const key = [...new Set(unresolvedIds)].sort((a, b) => a - b).join(',');
  if (now - (missingIdWarnings.get(key) || 0) < MISSING_ID_WARNING_INTERVAL_MS) return false;
  missingIdWarnings.set(key, now);
  if (missingIdWarnings.size > 128) {
    for (const [signature, timestamp] of missingIdWarnings)
      if (now - timestamp >= MISSING_ID_WARNING_INTERVAL_MS) missingIdWarnings.delete(signature);
    if (missingIdWarnings.size > 128) missingIdWarnings.delete(missingIdWarnings.keys().next().value);
  }
  console.warn(`YGOPRODeck: ${unresolvedIds.length} passcode(s) não encontrados na API PT/EN (${key}); registros locais verificados permanecem preservados. Nova tentativa após expiração do cache.`);
  return true;
}

async function getCardsByIds(ids = []) {
  const clean = [...new Set(ids.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
  if (!clean.length) return [];
  const sortedIds = [...clean].sort((a, b) => a - b);
  const cacheKey = `ids:pt-en:${sortedIds.join(',')}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const result = await fetchCardsByIdsWithLanguageFallback(clean);
  const cards = result.cards;
  if (cards.length) await persistCards(cards, { preserveExistingName: true });

  const unresolvedIds = result.invalidIds.map(item => Number(item.id));
  if (unresolvedIds.length) warnUnresolvedIds(unresolvedIds);
  if (result.fallbackCards.length) {
    console.log(`YGOPRODeck: ${result.fallbackCards.length} carta(s) recuperada(s) pela base inglesa após ausência na versão portuguesa.`);
  }

  memoryCache.set(cacheKey, { data: cards, expiresAt: Date.now() + CACHE_TTL_MS });
  return cards;
}

function isExtraDeckMonster(card) {
  const type = `${card?.card_type || card?.type || ''} ${card?.frame_type || card?.frameType || ''}`;
  return /(fusion|synchro|xyz|link)/i.test(type);
}

function selectStarterCards(rows = [], limit = 40) {
  const requested = Math.max(1, Math.min(Number(limit) || 40, 60));
  const eligible = rows.filter(row => {
    const id = Number(row.id);
    if (!Number.isSafeInteger(id) || id <= 0 || !row.name) return false;
    if (isExtraDeckMonster(row)) return false;
    if (getCardBanlistInfo(id, row.name).status === 'forbidden') return false;
    return true;
  });

  const selected = [];
  const seenIds = new Set();
  const seenNames = new Set();
  const isNormal = row => /normal monster/i.test(String(row.card_type || row.type || ''));
  const isMonster = row => /monster/i.test(String(row.card_type || row.type || ''));
  const isSpell = row => /spell/i.test(String(row.card_type || row.type || ''));
  const isTrap = row => /trap/i.test(String(row.card_type || row.type || ''));
  function take(predicate, amount) {
    let added = 0;
    for (const row of eligible) {
      if (added >= amount) break;
      const id = Number(row.id);
      const identity = normalizeCardIdentity(row.name);
      if (seenIds.has(id) || !identity || seenNames.has(identity) || !predicate(row)) continue;
      selected.push(row);
      seenIds.add(id);
      seenNames.add(identity);
      added += 1;
    }
  }

  // Deck inicial equilibrado: monstros normais, poucos efeitos e uma base de Magias/Armadilhas.
  // Cartas proibidas e monstros de Fusão/Sincro/Xyz/Link são excluídos do Main Deck.
  const normalTarget = Math.floor(requested * 0.60);
  const effectMonsterTarget = Math.min(3, Math.floor(requested * 0.075));
  const spellTarget = Math.floor(requested * 0.20);
  const trapTarget = Math.max(0, requested - normalTarget - effectMonsterTarget - spellTarget);
  const beforeNormal = selected.length;
  take(row => isNormal(row) && isMonster(row) && Number(row.level_value || 0) <= 4, normalTarget);
  take(row => isNormal(row) && isMonster(row), Math.max(0, normalTarget - (selected.length - beforeNormal)));
  const beforeEffects = selected.length;
  take(row => isMonster(row) && !isNormal(row) && Number(row.level_value || 0) <= 4, effectMonsterTarget);
  take(row => isMonster(row) && !isNormal(row), Math.max(0, effectMonsterTarget - (selected.length - beforeEffects)));
  take(isSpell, spellTarget);
  take(isTrap, trapTarget);
  take(() => true, requested - selected.length);

  if (selected.length < requested) {
    const error = new Error(`O catálogo jogável possui apenas ${selected.length} carta(s) única(s), não proibida(s) e compatíveis com o Main Deck; são necessárias ${requested} para montar o deck inicial.`);
    error.status = 422;
    throw error;
  }
  return selected.slice(0, requested).map(row => ({
    id: Number(row.id), name: row.name, type: row.card_type, frameType: row.frame_type || null,
    description: row.description || '', atk: row.atk == null ? null : Number(row.atk),
    def: row.def == null ? null : Number(row.def), level: row.level_value == null ? null : Number(row.level_value),
    race: row.race || null, attribute: row.attribute_value || null, archetype: row.archetype || null,
    firstTcgDate: row.first_tcg_date, imageUrl: row.image_url || null, imageLarge: row.image_url || null,
    sourceUrl: row.source_url || null
  }));
}

async function createStarterCatalog(limit = 40) {
  const pool = getPool();
  const fields = `id, name, card_type, frame_type, description, atk, def, level_value, race,
    attribute_value, archetype, first_tcg_date, image_url, source_url`;
  // Lemos o catálogo habilitado e fazemos a seleção em memória para que filtros de banlist,
  // identidade canônica e tipo de carta continuem consistentes com as regras do duelo.
  const [rows] = await pool.execute(`SELECT ${fields} FROM cards WHERE is_in_game=TRUE ORDER BY RAND()`);
  return selectStarterCards(rows, limit);
}

module.exports = { searchCards, normalizeCard, createStarterCatalog, selectStarterCards, isExtraDeckMonster, getCardsByIds, getCardsBySet, fetchCardsBySet, mergeLocalizedSetCards, fetchCardsByIdsResilient, fetchCardsByIdsWithLanguageFallback, mergePortugueseTextWithCanonicalNames, warnUnresolvedIds };
