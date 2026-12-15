const { pool } = require('../config/database');
const { ensureGameCatalog } = require('./game-catalog.service');
const { PACK_PRICE, CARDS_PER_PACK, SINGLE_CARD_PRICE, PACK_CARDS, weightedPick } = require('../game/shop.rules');
const { getCardsBySet } = require('./ygoprodeck.service');
const { SET_NAME, SET_SLUG, PACK_CARD_NAMES } = require('../game/legend-blue-eyes-pack');
const { normalizeYugiCardName } = require('../game/starter-deck-yugi');
const { SET_NAME: MRD_SET_NAME, SET_SLUG: MRD_SET_SLUG, METAL_RAIDERS_CARD_NAMES } = require('../game/metal-raiders-pack');
const { SET_NAME: TP1_SET_NAME, SET_SLUG: TP1_SET_SLUG, TOURNAMENT_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK, TOURNAMENT_PACK_CARD_NAMES, buildTournamentPackCandidates } = require('../game/tournament-pack');
const { SET_NAME: PSV_SET_NAME, SET_SLUG: PSV_SET_SLUG, CARD_NAMES: PSV_CARD_NAMES, buildPsvCandidates } = require('../game/pharaohs-servant');
const { SET_NAME: LON_SET_NAME, SET_SLUG: LON_SET_SLUG, CARD_NAMES: LON_CARD_NAMES, buildLonCandidates } = require('../game/labyrinth-of-nightmare');
const { SET_NAME: TP2_SET_NAME, SET_SLUG: TP2_SET_SLUG, TOURNAMENT_CHIPS_PRICE: TP2_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK: TP2_CARDS_PER_PACK, TOURNAMENT_PACK_2_NAMES, buildTournamentPack2Candidates } = require('../game/tournament-pack-2');
const { SET_NAME: TP3_SET_NAME, SET_SLUG: TP3_SET_SLUG, TOURNAMENT_CHIPS_PRICE: TP3_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK: TP3_CARDS_PER_PACK, TOURNAMENT_PACK_3_NAMES, buildTournamentPack3Candidates } = require('../game/tournament-pack-3');
const { SET_NAME: SRL_SET_NAME, SET_SLUG: SRL_SET_SLUG, SPELL_RULER_CARD_NAMES, SPELL_RULER_CATALOG_CARD_IDS, spellRulerRarity } = require('../game/spell-ruler-pack');
const { groupCardsByRarity, calculateRarityOdds } = require('../game/store-product-preview');
const { getBoosterCover } = require('../game/booster-cover-art');
const { resolvePackItem } = require('../game/card-rarity-editor');
const { ensureRarityOverrides } = require('./card-rarity-admin.service');
const { ensureAdminBanlist } = require('./admin-banlist.service');
const { filterBoosterEligibleCards } = require('../game/booster-banlist-policy');
const { listManagedPackSlugs } = require('./shop-pack-editor.service');
const { mergeApprovedOfficialNormals } = require('../game/booster-normal-fallback');
const { SALE_ENABLED_SQL, ensureShopSingleSaleControls } = require('./shop-single-sale.service');
const { appendNewApprovedLonCards } = require('./lon-pack-reconciliation.service');


// Uma sincronização parcial da API não deve remover Normais já aprovados do
// booster oficial. Busca somente nomes documentados naquele set e nunca mexe
// em boosters que o administrador marcou como gerenciados.

async function backfillOfficialNormalCandidates(candidates, officialNames, defaultWeight = 875) {
  if (!officialNames.length) return candidates;
  const names = [...new Set(officialNames.map(name => String(name).toLowerCase()))];
  const [rows] = await pool.execute(`SELECT id, name FROM cards WHERE is_in_game=TRUE
    AND card_type LIKE '%Normal Monster%' AND LOWER(name) IN (${names.map(() => '?').join(',')})`, names);
  return mergeApprovedOfficialNormals(candidates, officialNames, rows, defaultWeight);
}

let storeCatalogReady = false;
let storeCatalogPromise = null;

async function ensureStoreCatalog() {
  if (storeCatalogReady) return;
  if (storeCatalogPromise) return storeCatalogPromise;
  storeCatalogPromise = (async () => {
    await ensureGameCatalog();
    // In a migrated database, Pegasus pack definitions are authoritative.
    // Never rebuild existing pack membership when the annual cutoff changes.
    const [[existing]] = await pool.execute('SELECT COUNT(*) AS amount FROM card_packs');
    if (Number(existing.amount) > 0) { storeCatalogReady = true; return; }
    const managedSlugs = await listManagedPackSlugs();

    // Somente boosters explicitamente suportados são ativados; históricos de outros packs são preservados.
    await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE id > 0 AND slug NOT IN (?, ?, ?, ?, ?, ?, ?, ?) AND id NOT IN (SELECT pack_id FROM shop_pack_editor_state)', [SET_SLUG, MRD_SET_SLUG, TP1_SET_SLUG, SRL_SET_SLUG, TP2_SET_SLUG, TP3_SET_SLUG, PSV_SET_SLUG, LON_SET_SLUG]);

    if (!managedSlugs.has(SET_SLUG)) {
      // Prefer the complete, deduplicated set returned by YGOPRODeck. The hard-coded list remains
      // a safe offline fallback for databases without a successful LOB sync.
      let candidates = PACK_CARDS.map(card => ({ ...card, id: Number(card.id) }));
      try {
        const setCards = await getCardsBySet(SET_NAME);
        const seen = new Set();
        const rarityWeights = {
          common: 875, rare: 567, 'super rare': 80, 'ultra rare': 80, 'secret rare': 100
        };
        const dynamic = [];
        for (const card of setCards) {
          const id = Number(card.id);
          if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
          const setEntry = (card.sets || []).find(item => String(item.setName || '').trim().toLowerCase() === SET_NAME.toLowerCase());
          const rawRarity = String(setEntry?.setRarity || 'Common').replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
          const rarity = Object.prototype.hasOwnProperty.call(rarityWeights, rawRarity) ? rawRarity : 'common';
          seen.add(id);
          dynamic.push({ id, rarity, weight: rarityWeights[rarity] });
        }
        if (dynamic.length >= CARDS_PER_PACK) {
          candidates = dynamic;
          console.log(`Loja: catálogo dinâmico ${SET_NAME} carregado com ${dynamic.length} carta(s) únicas.`);
        } else if (setCards.length) {
          console.warn(`Loja: a API retornou apenas ${dynamic.length} carta(s) únicas para ${SET_NAME}; usando o conjunto local de reserva.`);
        }
      } catch (error) {
        console.warn(`Loja: não foi possível atualizar as cartas de ${SET_NAME}; usando o catálogo local de reserva. ${error.message}`);
      }

      await backfillOfficialNormalCandidates(candidates, PACK_CARD_NAMES);
      const allowed = [...new Set(candidates.map(card => Number(card.id)).filter(id => Number.isSafeInteger(id) && id > 0))];
      if (!allowed.length) throw new Error('O pack Legend of Blue Eyes White Dragon não possui IDs locais para montar a loja.');
      const placeholders = allowed.map(() => '?').join(',');
      const [presentRows] = await pool.execute(
        `SELECT id, name, image_url, card_type FROM cards WHERE id IN (${placeholders}) AND is_in_game=TRUE`, allowed
      );
      const presentIds = new Set(presentRows.map(row => Number(row.id)));
      const poolCards = candidates.filter(card => presentIds.has(Number(card.id)));
      const [existingPacks] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [SET_SLUG]);

      // Não publicar boosters com cartas ainda não aprovadas pelo motor/testes.
      if (poolCards.length < CARDS_PER_PACK) {
        if (existingPacks.length) {
          const packId = Number(existingPacks[0].id);
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE id=?', [packId]);
          await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId]);
        }
        storeCatalogReady = true;
        console.log(`Loja em modo de validação: ${poolCards.length} carta(s) do pack aprovadas; necessário ${CARDS_PER_PACK} para reabrir boosters.`);
        return;
      }

      const cover = getBoosterCover(SET_SLUG);
      await pool.execute(`INSERT INTO card_packs
        (slug, name, description, price_coins, cards_per_pack, cover_image_url, is_active, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, TRUE, 1)
        ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description),
        price_coins=VALUES(price_coins), cards_per_pack=VALUES(cards_per_pack),
        cover_image_url=COALESCE(VALUES(cover_image_url), card_packs.cover_image_url), is_active=TRUE`,
        [SET_SLUG, SET_NAME, 'Pack clássico de 126 cartas únicas. A loja inclui apenas cartas aprovadas pelo catálogo e pelas regras/testes do motor. Raridades são ajustadas para o jogo digital e não representam odds oficiais de boosters físicos.',
          PACK_PRICE, CARDS_PER_PACK, cover]);
      const [packRows] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [SET_SLUG]);
      const packId = Number(packRows[0].id);
      const activeIds = [...new Set(poolCards.map(card => Number(card.id)))];
      const activePlaceholders = activeIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM card_pack_cards WHERE pack_id=? AND card_id NOT IN (${activePlaceholders})`, [packId, ...activeIds]);
      for (const item of poolCards) {
        await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
          VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rarity=VALUES(rarity), weight=VALUES(weight)`,
        [packId, item.id, item.rarity, item.weight]);
      }
      console.log(`Loja pronta: ${poolCards.length} carta(s) aprovadas disponíveis no pack ${SET_NAME}.`);
    }

    if (!managedSlugs.has(MRD_SET_SLUG)) {
      // Metal Raiders: sincroniza o set oficial e publica somente cartas habilitadas pelo catálogo/validação do motor.
      try {
        const setCards = await getCardsBySet(MRD_SET_NAME);
        const rarityWeights = { common: 875, rare: 567, 'super rare': 80, 'ultra rare': 80, 'secret rare': 100,
          'short print': 350, 'super short print': 180 };
        const seen = new Set();
        const candidates = [];
        for (const card of setCards) {
          const id = Number(card.id);
          if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
          const setEntry = (card.sets || []).find(item => String(item.setName || '').trim().toLowerCase() === MRD_SET_NAME.toLowerCase());
          const raw = String(setEntry?.setRarity || 'Common').replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
          const rarity = Object.prototype.hasOwnProperty.call(rarityWeights, raw) ? raw : 'common';
          seen.add(id);
          candidates.push({ id, rarity: rarity.includes('short print') ? 'rare' : rarity, weight: rarityWeights[rarity] || rarityWeights.common });
        }
        await backfillOfficialNormalCandidates(candidates, METAL_RAIDERS_CARD_NAMES);
        if (candidates.length) {
          const ids = candidates.map(item => item.id);
          const placeholders = ids.map(() => '?').join(',');
          const [rows] = await pool.execute(`SELECT id, name, image_url FROM cards WHERE id IN (${placeholders}) AND is_in_game=TRUE`, ids);
          const activeIds = new Set(rows.map(row => Number(row.id)));
          const active = candidates.filter(item => activeIds.has(item.id));
          if (active.length >= CARDS_PER_PACK) {
            const cover = getBoosterCover(MRD_SET_SLUG);
            await pool.execute(`INSERT INTO card_packs
              (slug, name, description, price_coins, cards_per_pack, cover_image_url, is_active, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, TRUE, 2)
              ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=VALUES(price_coins),
              cards_per_pack=VALUES(cards_per_pack), cover_image_url=COALESCE(VALUES(cover_image_url), card_packs.cover_image_url), is_active=TRUE`,
              [MRD_SET_SLUG, MRD_SET_NAME, 'Booster Metal Raiders. Inclui cartas clássicas aprovadas no catálogo e pelo motor de duelo. Cartas com efeitos ainda não validados permanecem bloqueadas; raridades digitais não representam odds físicas oficiais.', PACK_PRICE, CARDS_PER_PACK, cover]);
            const [packRows] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [MRD_SET_SLUG]);
            const packId = Number(packRows[0].id);
            const activePlaceholders = active.map(() => '?').join(',');
            await pool.execute(`DELETE FROM card_pack_cards WHERE pack_id=? AND card_id NOT IN (${activePlaceholders})`, [packId, ...active.map(item => item.id)]);
            for (const item of active) await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
              VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rarity=VALUES(rarity), weight=VALUES(weight)`, [packId, item.id, item.rarity, item.weight]);
            console.log(`Loja pronta: ${active.length} carta(s) aprovadas disponíveis no pack ${MRD_SET_NAME}.`);
          } else {
            await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [MRD_SET_SLUG]);
            console.warn(`Metal Raiders permanece inativo: apenas ${active.length} carta(s) aprovadas; são necessárias ${CARDS_PER_PACK}.`);
          }
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [MRD_SET_SLUG]);
          console.warn('Metal Raiders permanece inativo: a API não retornou cartas do set.');
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [MRD_SET_SLUG]);
        console.warn(`Não foi possível preparar Metal Raiders: ${error.message}`);
      }
    }

    if (!managedSlugs.has(SRL_SET_SLUG)) {
      // Spell Ruler: 105 impressões oficiais / 104 nomes únicos; só publica cartas aprovadas pelo catálogo.
      try {
        let setCards = [];
        try {
          setCards = await getCardsBySet(SRL_SET_NAME);
        } catch (error) {
          console.warn(`Spell Ruler: API indisponível; será usado o catálogo local aprovado: ${error.message}`);
        }

        const candidatesById = new Map();
        const rarityWeights = { common: 875, rare: 567, 'super rare': 80, 'ultra rare': 80, 'secret rare': 100 };
        for (const card of setCards) {
          const id = Number(card.id);
          if (!Number.isSafeInteger(id) || id <= 0) continue;
          const allowedRarities = ['short print', 'super short print', ...Object.keys(rarityWeights)];
          const setEntries = (card.sets || []).filter(item =>
            String(item.setName || '').trim().toLowerCase() === SRL_SET_NAME.toLowerCase());
          const printedRarities = setEntries.map(item =>
            String(item.setRarity || '').replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase())
            .filter(rarity => allowedRarities.includes(rarity));
          const fallback = spellRulerRarity(card.name);
          // Quando uma carta tem mais de uma impressão no mesmo set (Jigen Bakudan),
          // prevalece a raridade mais alta/menor peso, sem duplicar o ID no booster.
          const sourceRarity = [...printedRarities, fallback.sourceRarity]
            .filter(rarity => allowedRarities.includes(rarity))
            .sort((a, b) => {
              const weightOf = rarity => rarity === 'short print' ? 350
                : rarity === 'super short print' ? 180
                  : (rarityWeights[rarity] || rarityWeights.common);
              return weightOf(a) - weightOf(b);
            })[0] || 'common';
          const rarity = sourceRarity.includes('short print') ? 'rare' : sourceRarity;
          const weight = sourceRarity === 'short print' ? 350
            : sourceRarity === 'super short print' ? 180
              : (rarityWeights[rarity] || rarityWeights.common);
          const current = candidatesById.get(id);
          if (!current || weight < current.weight) candidatesById.set(id, { id, rarity, weight });
        }

        // A resposta do cardset pode ser parcial (por exemplo, sem as traduções PT de
        // seis passcodes clássicos). Sempre completa a lista com os IDs aprovados que já
        // foram importados e habilitados no catálogo local, sem exigir que a API retorne 0.
        if (SPELL_RULER_CATALOG_CARD_IDS.length) {
          const ids = [...new Set(SPELL_RULER_CATALOG_CARD_IDS.map(Number))];
          const placeholders = ids.map(() => '?').join(',');
          const [localFallbackRows] = await pool.execute(
            `SELECT id, name FROM cards WHERE is_in_game=TRUE AND id IN (${placeholders})`, ids
          );
          for (const row of localFallbackRows) {
            const item = spellRulerRarity(row.name);
            const rarity = item.rarity;
            const current = candidatesById.get(Number(row.id));
            if (!current || item.weight < current.weight) {
              candidatesById.set(Number(row.id), { id: Number(row.id), rarity, weight: item.weight });
            }
          }
        }

        const candidates = [...candidatesById.values()];
        await backfillOfficialNormalCandidates(candidates, SPELL_RULER_CARD_NAMES);
        if (candidates.length) {
          const ids = candidates.map(item => item.id);
          const placeholders = ids.map(() => '?').join(',');
          const [rows] = await pool.execute(
            `SELECT id, name, image_url FROM cards WHERE id IN (${placeholders}) AND is_in_game=TRUE`, ids
          );
          const rowById = new Map(rows.map(row => [Number(row.id), row]));
          const active = candidates.filter(item => rowById.has(item.id));
          if (active.length >= CARDS_PER_PACK) {
            const cover = getBoosterCover(SRL_SET_SLUG);
            await pool.execute(`INSERT INTO card_packs
              (slug, name, description, price_coins, cards_per_pack, cover_image_url, is_active, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, TRUE, 4)
              ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=VALUES(price_coins),
              cards_per_pack=VALUES(cards_per_pack), cover_image_url=COALESCE(VALUES(cover_image_url), card_packs.cover_image_url), is_active=TRUE`,
              [SRL_SET_SLUG, SRL_SET_NAME, 'Booster Spell Ruler. O set possui 105 impressões físicas e 104 cartas únicas; o jogo usa IDs únicos. Apenas Monstros Normais clássicos, procedimentos de Invocação e efeitos já validados no motor entram no sorteio. Raridades e probabilidades digitais são próprias do jogo e não representam odds oficiais dos boosters físicos.', PACK_PRICE, CARDS_PER_PACK, cover]);
            const [packRows] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [SRL_SET_SLUG]);
            const packId = Number(packRows[0].id);
            const activeIds = active.map(item => item.id);
            const activePlaceholders = activeIds.map(() => '?').join(',');
            await pool.execute(`DELETE FROM card_pack_cards WHERE pack_id=? AND card_id NOT IN (${activePlaceholders})`, [packId, ...activeIds]);
            for (const item of active) {
              await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
                VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rarity=VALUES(rarity), weight=VALUES(weight)`,
                [packId, item.id, item.rarity, item.weight]);
            }
            console.log(`Loja pronta: ${active.length}/${SPELL_RULER_CARD_NAMES.length} carta(s) Spell Ruler aprovadas disponíveis.`);
            const missing = SPELL_RULER_CARD_NAMES.filter(name => !rows.some(row => normalizeYugiCardName(row.name) === normalizeYugiCardName(name)));
            if (missing.length) console.warn(`Spell Ruler: cartas ainda bloqueadas/ausentes no catálogo: ${missing.join(', ')}.`);
          } else {
            await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [SRL_SET_SLUG]);
            console.warn(`Spell Ruler permanece inativo: apenas ${active.length} carta(s) aprovadas; são necessárias ${CARDS_PER_PACK}.`);
          }
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [SRL_SET_SLUG]);
          console.warn('Spell Ruler permanece inativo: a API e o catálogo local não retornaram cartas elegíveis.');
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [SRL_SET_SLUG]);
        console.warn(`Não foi possível preparar Spell Ruler: ${error.message}`);
      }
    }

    if (!managedSlugs.has(TP1_SET_SLUG)) {
      // Tournament Pack: 1st Season: pool histórico e moeda independente de torneio.
      try {
        let setCards = [];
        try {
          setCards = await getCardsBySet(TP1_SET_NAME);
        } catch (error) {
          console.warn(`Tournament Pack: API indisponível; será usado o catálogo local do TP1: ${error.message}`);
        }

        // A lista da API pode ser parcial. Sempre reconciliamos contra todas as cartas
        // já habilitadas no catálogo local, em vez de usar o fallback apenas quando a API retorna zero.
        const localRows = await pool.execute('SELECT id, name, image_url FROM cards WHERE is_in_game=TRUE ORDER BY id ASC');
        const enabledLocalCards = localRows[0] || [];
        const active = buildTournamentPackCandidates(setCards, enabledLocalCards);
        const presentRows = enabledLocalCards;
        const candidateIds = [...new Set(active.map(card => Number(card.id)))];
        const missingOfficialNames = TOURNAMENT_PACK_CARD_NAMES.filter(name =>
          !active.some(card => normalizeYugiCardName(card.name) === normalizeYugiCardName(name)));

        if (active.length >= TOURNAMENT_CARDS_PER_PACK) {
          const cover = getBoosterCover(TP1_SET_SLUG);
          await pool.execute(`INSERT INTO card_packs
            (slug, name, description, price_coins, price_currency, price_tournament_chips, cards_per_pack, cover_image_url, is_active, sort_order)
            VALUES (?, ?, ?, 0, 'tournament_chips', ?, ?, ?, TRUE, 3)
            ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=0,
            price_currency='tournament_chips', price_tournament_chips=VALUES(price_tournament_chips),
            cards_per_pack=VALUES(cards_per_pack), cover_image_url=COALESCE(VALUES(cover_image_url), card_packs.cover_image_url), is_active=TRUE`,
            [TP1_SET_SLUG, TP1_SET_NAME, 'Pack histórico de torneio. Cada abertura concede 3 cartas; custa exclusivamente Chips de Torneio. O pool é reconciliado com os 30 nomes oficiais e inclui somente cartas TP1 habilitadas e validadas no MetaDuel; raridades são ajustadas para o jogo digital.', TOURNAMENT_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK, cover]);
          const [packRows] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [TP1_SET_SLUG]);
          const packId = Number(packRows[0].id);
          if (candidateIds.length) {
            const activePlaceholders = candidateIds.map(() => '?').join(',');
            await pool.execute(`DELETE FROM card_pack_cards WHERE pack_id=? AND card_id NOT IN (${activePlaceholders})`, [packId, ...candidateIds]);
          } else {
            await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId]);
          }
          for (const item of active) {
            await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight) VALUES (?, ?, ?, ?)
              ON DUPLICATE KEY UPDATE rarity=VALUES(rarity), weight=VALUES(weight)`, [packId, item.id, item.rarity, item.weight]);
          }
          console.log(`Loja pronta: ${active.length}/${TOURNAMENT_PACK_CARD_NAMES.length} carta(s) TP1 habilitada(s); preço ${TOURNAMENT_CHIPS_PRICE} Chips de Torneio.`);
          if (missingOfficialNames.length) {
            console.warn(`Tournament Pack: cartas oficiais ainda não habilitadas no catálogo e, por isso, fora do sorteio: ${missingOfficialNames.join(', ')}.`);
          }
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [TP1_SET_SLUG]);
          console.warn(`Tournament Pack: 1st Season permanece inativo: apenas ${active.length} carta(s) validadas; são necessárias ${TOURNAMENT_CARDS_PER_PACK}.`);
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [TP1_SET_SLUG]);
        console.warn(`Não foi possível preparar Tournament Pack: ${error.message}`);
      }
    }

    if (!managedSlugs.has(TP2_SET_SLUG)) {
      // Tournament Pack: 2nd Season (TP2): lista oficial, 3 cartas, somente Chips.
      try {
        let remoteCards = [];
        try { remoteCards = await getCardsBySet(TP2_SET_NAME); }
        catch (error) { console.warn(`TP2: sincronização remota indisponível; usando cartas locais: ${error.message}`); }
        const [enabledRows] = await pool.execute('SELECT id, name, image_url FROM cards WHERE is_in_game=TRUE ORDER BY id ASC');
        const active = buildTournamentPack2Candidates(remoteCards, enabledRows);
        if (active.length >= TP2_CARDS_PER_PACK) {
          const cover = getBoosterCover(TP2_SET_SLUG);
          await pool.execute(`INSERT INTO card_packs
            (slug, name, description, price_coins, price_currency, price_tournament_chips, cards_per_pack, cover_image_url, is_active, sort_order)
            VALUES (?, ?, ?, 0, 'tournament_chips', ?, ?, ?, TRUE, 5)
            ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=0,
            price_currency='tournament_chips', price_tournament_chips=VALUES(price_tournament_chips),
            cards_per_pack=VALUES(cards_per_pack), cover_image_url=VALUES(cover_image_url), is_active=TRUE`,
            [TP2_SET_SLUG, TP2_SET_NAME,
              'Segunda temporada de Tournament Pack: 30 cartas oficiais (15 Comuns, 10 Raras, 4 Super Raras, 1 Ultra Rara). Cada abertura concede 3 cartas por Chips de Torneio. Apenas cartas com mecânicas validadas entram no sorteio.',
              TP2_CHIPS_PRICE, TP2_CARDS_PER_PACK, cover]);
          const [[pack]] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [TP2_SET_SLUG]);
          const packId = Number(pack.id);
          // A chave legada do pivot inclui raridade; UPDATE não apaga variantes antigas.
          // Recriar só a composição do booster evita duplicar a mesma carta em duas
          // raridades após edições administrativas (sem afetar cartas já adquiridas).
          await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId]);
          for (const item of active) {
            await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
              VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rarity=VALUES(rarity), weight=VALUES(weight)`,
            [packId, item.id, item.rarity, item.weight]);
          }
          console.log(`TP2 pronto: ${active.length}/${TOURNAMENT_PACK_2_NAMES.length} cartas validadas, preço ${TP2_CHIPS_PRICE} Chips, ${TP2_CARDS_PER_PACK} cartas/pack.`);
          if (active.length !== TOURNAMENT_PACK_2_NAMES.length) console.warn(`TP2: ainda ausentes do catálogo: ${TOURNAMENT_PACK_2_NAMES.filter(name => !active.some(item => item.name === name)).join(', ')}.`);
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [TP2_SET_SLUG]);
          console.warn(`TP2 inativo: somente ${active.length} cartas habilitadas; necessário pelo menos ${TP2_CARDS_PER_PACK}.`);
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [TP2_SET_SLUG]);
        console.warn(`Falha ao preparar TP2: ${error.message}`);
      }
    }

    if (!managedSlugs.has(TP3_SET_SLUG)) {
      // Tournament Pack: 3rd Season (TP3): lista oficial, 3 cartas, somente Chips.
      try {
        let remoteCards = [];
        try { remoteCards = await getCardsBySet(TP3_SET_NAME); }
        catch (error) { console.warn(`TP3: sincronização remota indisponível; usando cartas locais: ${error.message}`); }
        const [enabledRows] = await pool.execute('SELECT id, name, image_url FROM cards WHERE is_in_game=TRUE ORDER BY id ASC');
        const active = buildTournamentPack3Candidates(remoteCards, enabledRows);
        if (active.length === TOURNAMENT_PACK_3_NAMES.length) {
          const cover = getBoosterCover(TP3_SET_SLUG);
          await pool.execute(`INSERT INTO card_packs
            (slug, name, description, price_coins, price_currency, price_tournament_chips, cards_per_pack, cover_image_url, is_active, sort_order)
            VALUES (?, ?, ?, 0, 'tournament_chips', ?, ?, ?, TRUE, 6)
            ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=0,
            price_currency='tournament_chips', price_tournament_chips=VALUES(price_tournament_chips),
            cards_per_pack=VALUES(cards_per_pack), cover_image_url=VALUES(cover_image_url), is_active=TRUE, sort_order=VALUES(sort_order)`,
            [TP3_SET_SLUG, TP3_SET_NAME,
              'Terceira temporada de Tournament Pack: 20 cartas oficiais (11 Comuns, 4 Raras, 4 Super Raras, 1 Ultra Rara). Cada abertura concede 3 cartas por Chips de Torneio. Apenas cartas com mecânicas validadas entram no sorteio.',
              TP3_CHIPS_PRICE, TP3_CARDS_PER_PACK, cover]);
          const [[pack]] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [TP3_SET_SLUG]);
          const packId = Number(pack.id);
          // A chave legada do pivot inclui raridade; UPDATE não apaga variantes antigas.
          // Recriar só a composição do booster evita duplicar a mesma carta em duas
          // raridades após edições administrativas (sem afetar cartas já adquiridas).
          await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId]);
          for (const item of active) {
            await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
              VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rarity=VALUES(rarity), weight=VALUES(weight)`,
            [packId, item.id, item.rarity, item.weight]);
          }
          console.log(`TP3 pronto: ${active.length}/${TOURNAMENT_PACK_3_NAMES.length} cartas validadas, preço ${TP3_CHIPS_PRICE} Chips, ${TP3_CARDS_PER_PACK} cartas/pack.`);
          if (active.length !== TOURNAMENT_PACK_3_NAMES.length) console.warn(`TP3: ainda ausentes do catálogo: ${TOURNAMENT_PACK_3_NAMES.filter(name => !active.some(item => item.name === name)).join(', ')}.`);
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [TP3_SET_SLUG]);
          console.warn(`TP3 inativo: somente ${active.length}/${TOURNAMENT_PACK_3_NAMES.length} cartas aprovadas; pack fechado até validar as 20.`);
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [TP3_SET_SLUG]);
        console.warn(`Falha ao preparar TP3: ${error.message}`);
      }
    }

    if (!managedSlugs.has(PSV_SET_SLUG)) {
      // Pharaoh's Servant (PSV): official 105-card manifest, only approved cards and the
      // collectible-but-forbidden Imperial Order are eligible for the pack.
      try {
        let remoteCards = [];
        try { remoteCards = await getCardsBySet(PSV_SET_NAME); }
        catch (error) { console.warn(`PSV: API indisponível; usando cartas locais: ${error.message}`); }
        const [enabledRows] = await pool.execute('SELECT id, name FROM cards WHERE is_in_game=TRUE ORDER BY id ASC');
        const active = buildPsvCandidates(remoteCards, enabledRows);
        if (active.length >= CARDS_PER_PACK) {
          const cover = getBoosterCover(PSV_SET_SLUG);
          await pool.execute(`INSERT INTO card_packs
            (slug, name, description, price_coins, price_currency, price_tournament_chips, cards_per_pack, cover_image_url, is_active, sort_order)
            VALUES (?, ?, ?, ?, 'coins', 0, ?, ?, TRUE, 7)
            ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=VALUES(price_coins),
            price_currency='coins', price_tournament_chips=0, cards_per_pack=VALUES(cards_per_pack),
            cover_image_url=VALUES(cover_image_url), is_active=TRUE, sort_order=VALUES(sort_order)`,
            [PSV_SET_SLUG, PSV_SET_NAME,
              'Pharaoh’s Servant: conjunto histórico com 105 cartas oficiais. Cartas validadas e Imperial Order colecionável (Proibida: 0 cópias em decks) integram os sorteios; odds digitais próprias.',
              PACK_PRICE, CARDS_PER_PACK, cover]);
          const [[pack]] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [PSV_SET_SLUG]);
          const packId = Number(pack.id);
          // A PK inclui a raridade: um UPSERT de raridade alterada deixava dois
          // vínculos para o mesmo card_id. Reconstituir somente as associações
          // PSV preserva os registros/cards, inventários e links de outros packs.
          await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId]);
          for (const item of active) await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
            VALUES (?, ?, ?, ?)`, [packId, item.id, item.rarity, item.weight]);
          console.log(`PSV ativo: ${active.length}/${PSV_CARD_NAMES.length} cartas aprovadas, ${PACK_PRICE} Ouro, ${CARDS_PER_PACK} cartas/booster (IDs globais reutilizados, sem duplicatas).`);
          if (active.length < PSV_CARD_NAMES.length) console.warn(`PSV: ${PSV_CARD_NAMES.length - active.length} carta(s) ainda aguardam validação ou sincronização.`);
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [PSV_SET_SLUG]);
          console.warn(`PSV inativo: somente ${active.length} cartas aprovadas.`);
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [PSV_SET_SLUG]);
        console.warn(`Falha ao preparar PSV: ${error.message}`);
      }
    }

    if (!managedSlugs.has(LON_SET_SLUG)) {
      // LON: 118 impressões, 105 cartas distintas. Cartas com efeito não testado
      // continuam fora dos boosters/decks; Normais históricos são aprovados.
      try {
        let remoteCards = [];
        try { remoteCards = await getCardsBySet(LON_SET_NAME); }
        catch (error) { console.warn(`LON: API indisponível; usando catálogo local aprovado: ${error.message}`); }
        const [enabledRows] = await pool.execute('SELECT id, name FROM cards WHERE is_in_game=TRUE ORDER BY id ASC');
        const active = filterBoosterEligibleCards(buildLonCandidates(remoteCards, enabledRows));
        if (active.length >= CARDS_PER_PACK) {
          const cover = getBoosterCover(LON_SET_SLUG);
          await pool.execute(`INSERT INTO card_packs
            (slug, name, description, price_coins, price_currency, price_tournament_chips, cards_per_pack, cover_image_url, is_active, sort_order)
            VALUES (?, ?, ?, ?, 'coins', 0, ?, ?, TRUE, 8)
            ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price_coins=VALUES(price_coins),
            price_currency='coins', price_tournament_chips=0, cards_per_pack=VALUES(cards_per_pack),
            cover_image_url=VALUES(cover_image_url), is_active=TRUE, sort_order=VALUES(sort_order)`,
            [LON_SET_SLUG, LON_SET_NAME,
              'Labyrinth of Nightmare: 118 impressões históricas e 105 cartas distintas. Apenas Normais, procedimentos e efeitos aprovados no motor estão disponíveis. As chances de sorteio são próprias do jogo.',
              PACK_PRICE, CARDS_PER_PACK, cover]);
          const [[pack]] = await pool.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1', [LON_SET_SLUG]);
          const packId = Number(pack.id);
          // A chave física inclui a raridade: reconstruir associações evita
          // duplicações quando o Pegasus modifica a raridade global.
          await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId]);
          for (const item of active) await pool.execute(`INSERT INTO card_pack_cards (pack_id, card_id, rarity, weight)
            VALUES (?, ?, ?, ?)`, [packId, item.id, item.rarity, item.weight]);
          console.log(`LON ativo: ${active.length}/${LON_CARD_NAMES.length} cartas validadas, ${PACK_PRICE} Ouro, ${CARDS_PER_PACK} cartas/booster.`);
          if (active.length < LON_CARD_NAMES.length) console.warn(`LON: ${LON_CARD_NAMES.length - active.length} carta(s) aguardam validação ou sincronização.`);
        } else {
          await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [LON_SET_SLUG]);
          console.warn(`LON inativo: apenas ${active.length} cartas aprovadas; necessário mínimo de ${CARDS_PER_PACK}.`);
        }
      } catch (error) {
        await pool.execute('UPDATE card_packs SET is_active=FALSE WHERE slug=?', [LON_SET_SLUG]);
        console.warn(`Falha ao preparar LON: ${error.message}`);
      }
    }

    // Um booster oficial LON alterado no Pegasus não era mais sincronizado.
    // Acrescentar SOMENTE IDs aprovados ainda não oferecidos ao pack, sem
    // trocar capas, pesos, preços ou seleção já feita pelo administrador.
    if (managedSlugs.has(LON_SET_SLUG)) {
      try {
        let remoteCards = [];
        try { remoteCards = await getCardsBySet(LON_SET_NAME); }
        catch (error) { console.warn(`LON gerenciado: API indisponível; usando IDs locais já validados: ${error.message}`); }
        const [enabledRows] = await pool.execute('SELECT id, name FROM cards WHERE is_in_game=TRUE ORDER BY id ASC');
        const approved = filterBoosterEligibleCards(buildLonCandidates(remoteCards, enabledRows));
        const updated = await appendNewApprovedLonCards(pool, approved, LON_SET_SLUG);
        console.log(`LON gerenciado: ${updated.added} carta(s) aprovada(s) acrescentada(s), composição e personalizações existentes preservadas.`);
      } catch (error) {
        // A falha de uma atualização aditiva não deve retirar boosters já à venda.
        console.warn(`LON gerenciado: falha ao incluir novas cartas aprovadas: ${error.message}`);
      }
    }

    storeCatalogReady = true;
  })();
  try { await storeCatalogPromise; }
  catch (error) { storeCatalogPromise = null; throw error; }
  finally { if (storeCatalogReady) storeCatalogPromise = null; }
}

async function listPacks() {
  await ensureStoreCatalog();
  await ensureShopSingleSaleControls();
  await ensureRarityOverrides();
  await ensureAdminBanlist();
  const [rows] = await pool.execute(`SELECT p.id, p.slug, p.name, p.description, p.price_coins, p.price_currency, p.price_tournament_chips,
      p.cards_per_pack, p.cover_image_url, p.created_at,
      EXISTS(SELECT 1 FROM shop_pack_editor_state s WHERE s.pack_id=p.id) AS is_managed,
      COUNT(DISTINCT CASE WHEN c.id IS NOT NULL AND pc.weight>0 THEN pc.card_id END) AS unique_cards,
      SUM(CASE WHEN c.id IS NOT NULL AND pc.weight>0 AND pc.rarity='common' THEN 1 ELSE 0 END) AS common_count,
      SUM(CASE WHEN c.id IS NOT NULL AND pc.weight>0 AND pc.rarity='rare' THEN 1 ELSE 0 END) AS rare_count,
      SUM(CASE WHEN c.id IS NOT NULL AND pc.weight>0 AND pc.rarity='super rare' THEN 1 ELSE 0 END) AS super_count,
      SUM(CASE WHEN c.id IS NOT NULL AND pc.weight>0 AND pc.rarity='ultra rare' THEN 1 ELSE 0 END) AS ultra_count,
      SUM(CASE WHEN c.id IS NOT NULL AND pc.weight>0 AND pc.rarity='secret rare' THEN 1 ELSE 0 END) AS secret_count
    FROM card_packs p LEFT JOIN card_pack_cards pc ON pc.pack_id=p.id AND pc.weight>0
    LEFT JOIN cards c ON c.id=pc.card_id AND c.is_in_game=TRUE AND ${SALE_ENABLED_SQL}
    WHERE p.is_active=TRUE GROUP BY p.id ORDER BY p.sort_order, p.id`);
  if (!rows.length) return [];

  // A lista pública é a mesma lista efetivamente consultada pela abertura do booster:
  // apenas cartas habilitadas, no pool ativo e com peso de sorteio positivo.
  const [cardRows] = await pool.execute(`SELECT pc.pack_id, pc.card_id AS id, pc.rarity, pc.weight, o.rarity AS override_rarity, p.price_currency,
      c.name, c.card_type, c.frame_type, c.description, c.atk, c.def, c.level_value,
      c.race, c.attribute_value, c.image_url
    FROM card_pack_cards pc
    JOIN card_packs p ON p.id=pc.pack_id AND p.is_active=TRUE
    JOIN cards c ON c.id=pc.card_id AND c.is_in_game=TRUE
    LEFT JOIN card_rarity_overrides o ON o.card_id=pc.card_id
    WHERE pc.weight>0 AND ${SALE_ENABLED_SQL}
    ORDER BY pc.pack_id, FIELD(pc.rarity, 'common','rare','super rare','ultra rare','secret rare'), c.name`);
  const managedIds = new Set(rows.filter(row => Boolean(row.is_managed)).map(row => Number(row.id)));
  const byPack = new Map();
  for (const rawRow of filterBoosterEligibleCards(cardRows)) {
    const row = resolvePackItem(rawRow, rawRow.price_currency);
    // No editor, os pesos são por booster, mesmo com sobrescrita global de raridade.
    if (managedIds.has(Number(rawRow.pack_id))) row.weight = Number(rawRow.weight);
    const id = Number(row.pack_id);
    if (!byPack.has(id)) byPack.set(id, []);
    byPack.get(id).push({
      id: Number(row.id), name: row.name, type: row.card_type, frameType: row.frame_type || null,
      description: row.description || '', atk: row.atk == null ? null : Number(row.atk),
      def: row.def == null ? null : Number(row.def), level: row.level_value == null ? null : Number(row.level_value),
      race: row.race || null, attribute: row.attribute_value || null, imageUrl: row.image_url || null,
      rarity: row.rarity, weight: Number(row.weight || 0)
    });
  }

  return rows.map(row => {
    const cards = byPack.get(Number(row.id)) || [];
    const rarityGroups = groupCardsByRarity(cards).map(group => ({
      rarity: group.rarity,
      count: group.count,
      cards: group.cards.map(({ id, name, type, frameType, description, imageUrl, atk, def, level, race, attribute, rarity }) =>
        ({ id, name, type, frameType, description, imageUrl, atk, def, level, race, attribute, rarity }))
    }));
    const product = {
      id: Number(row.id), slug: row.slug, name: row.name, description: row.description, createdAt: row.created_at || null,
      priceCoins: Number(row.price_coins), priceCurrency: row.price_currency || 'coins', priceTournamentChips: Number(row.price_tournament_chips || 0), cardsPerPack: Number(row.cards_per_pack),
      coverImage: getBoosterCover(row.slug, row.cover_image_url), uniqueCards: new Set(cards.map(card => card.id)).size,
      rarityCounts: { common: cards.filter(c => c.rarity === 'common').length, rare: cards.filter(c => c.rarity === 'rare').length, superRare: cards.filter(c => c.rarity === 'super rare').length, ultraRare: cards.filter(c => c.rarity === 'ultra rare').length, secretRare: cards.filter(c => c.rarity === 'secret rare').length },
      possibleCardCount: cards.length,
      rarityGroups,
      // Probabilidade de raridade por carta sorteada, baseada na soma dos pesos reais.
      odds: calculateRarityOdds(cards)
    };
    // Capas históricas continuam fixas salvo quando o administrador personalizar o booster.
    if (row.is_managed) product.coverImage = row.cover_image_url || getBoosterCover(row.slug);
    return product;
  }).filter(pack => pack.possibleCardCount > 0); // Packs sem cartas permitidas não podem ser ofertados.
}

module.exports = { PACK_PRICE, CARDS_PER_PACK, SINGLE_CARD_PRICE, PACK_CARDS, ensureStoreCatalog, listPacks, weightedPick };
