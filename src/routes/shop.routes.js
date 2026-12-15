const {cardSearchPredicate}=require('../services/card-search.service');
const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { searchGameCards } = require('../services/game-catalog.service');
const { ensureStoreCatalog, listPacks, weightedPick, SINGLE_CARD_PRICE } = require('../services/shop.service');
const { CARD_RARITY_PRICES, CARD_RARITY_DIAMOND_PRICES, CARD_RARITY_SELL_PRICES, GOLD_PER_DIAMOND, normalizeCardRarity, getSingleCardPrice, getSingleCardDiamondPrice, getSingleCardSellPrice } = require('../game/shop.rules');
const { ensureGameCatalog } = require('../services/game-catalog.service');
const { buildMonsterSubtypePredicate } = require('../game/shop-monster-filter');
const {listStructureDecks,seedStructuresIfNeeded,getStructureForPurchase,structureRewards} = require('../services/shop-structures.service');

const { DIAMOND_PACKAGES } = require('../game/diamond-tiers');
const router = express.Router();
router.use(requireAuth);

// A raridade comercial é definida pelo catálogo ativo no servidor, nunca pelo payload do navegador.
// Se a mesma carta aparecer em mais de um booster, prevalece a maior raridade/preço.
// Cartas aprovadas ainda sem entrada em booster são tratadas como comuns.
const { STORE_RARITY_SQL: CARD_STORE_RARITY_SQL, resolvePackItem } = require('../game/card-rarity-editor');
const { ensureRarityOverrides } = require('../services/card-rarity-admin.service');
const { ensureAdminBanlist } = require('../services/admin-banlist.service');
const { filterBoosterEligibleCards } = require('../game/booster-banlist-policy');
const { ensureShopFeatured } = require('../services/shop-featured.service');
const { SALE_ENABLED_SQL, SALE_ENABLED_LOCKED_SQL, ensureShopSingleSaleControls, excludeDisabledSingleSales } = require('../services/shop-single-sale.service');
const commerce = require('../services/shop-commerce-controls.service');
const economy = require('../services/economy-security-016132.service');
const resale = require('../services/card-diamond-resale.service');

router.use(async (_req, _res, next) => {
  try { await ensureGameCatalog(); await ensureRarityOverrides(); await ensureAdminBanlist(); await ensureShopSingleSaleControls(); await commerce.ensureShopCommerceControls(); next(); } catch (error) { next(error); }
});

async function getBalance(userId) {
  const [rows] = await pool.execute('SELECT coins FROM users WHERE id=? LIMIT 1', [userId]);
  return Number(rows[0]?.coins ?? 0);
}
async function getTournamentChipBalance(userId) {
  const [rows] = await pool.execute('SELECT tournament_chips FROM users WHERE id=? LIMIT 1', [userId]);
  return Number(rows[0]?.tournament_chips ?? 0);
}
async function getDiamondBalance(userId) {
  const [rows] = await pool.execute('SELECT diamonds FROM users WHERE id=? LIMIT 1', [userId]);
  return Number(rows[0]?.diamonds ?? 0);
}


router.get('/diamond-packages', (_req, res) => res.json({ packages: DIAMOND_PACKAGES, goldPerDiamond: GOLD_PER_DIAMOND, checkoutAvailable: require('../services/mercadopago-diamonds.service').configured() }));

// Somente o histórico da própria conta autenticada; paginação por ID, sem expor outros usuários.
router.get('/economy/history', async(req,res,next)=>{
  try {res.setHeader('Cache-Control','private, no-store');res.json(await economy.playerHistory(req.user.id,{
    before:req.query.before,limit:req.query.limit
  }));}catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});


router.get('/catalog', async (req, res, next) => {
  try {
    const query = String(req.query.q || '').trim();
    const type = String(req.query.type || 'all').toLowerCase();
    const attribute = String(req.query.attribute || 'all').trim().toLowerCase();
    const race = String(req.query.race || 'all').trim();
    const sort = String(req.query.sort || 'name').toLowerCase();
    const levelFilter = String(req.query.level || 'all');
    const requestedLimit = Number(req.query.limit || 48);
    const requestedOffset = Number(req.query.offset || 0);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 60) : 48;
    const offset = Number.isFinite(requestedOffset) ? Math.max(0, Math.min(Math.trunc(requestedOffset), 1000000)) : 0;
    if (query.length > 100) return res.status(400).json({ error: 'A pesquisa deve ter até 100 caracteres.' });

    const clauses = ['c.is_in_game=TRUE', SALE_ENABLED_SQL];
    const params = [];
    if (query) {
      const match = await cardSearchPredicate(query, { archetype: true });
      clauses.push(match.sql); params.push(...match.params);
    }
    const monsterSubtypePredicate = buildMonsterSubtypePredicate(type);
    if (monsterSubtypePredicate) clauses.push(monsterSubtypePredicate);
    else if (type === 'monster') clauses.push("LOWER(c.card_type) LIKE '%monster%'");
    else if (type === 'spell') clauses.push("LOWER(c.card_type) LIKE '%spell%'");
    else if (type === 'trap') clauses.push("LOWER(c.card_type) LIKE '%trap%'");
    else if (type === 'extra') clauses.push("(LOWER(COALESCE(c.frame_type,'')) LIKE '%fusion%' OR LOWER(COALESCE(c.frame_type,'')) LIKE '%synchro%' OR LOWER(COALESCE(c.frame_type,'')) LIKE '%xyz%' OR LOWER(COALESCE(c.frame_type,'')) LIKE '%link%' OR LOWER(c.card_type) LIKE '%fusion%' OR LOWER(c.card_type) LIKE '%synchro%' OR LOWER(c.card_type) LIKE '%xyz%' OR LOWER(c.card_type) LIKE '%link monster%')");
    if (attribute !== 'all') { clauses.push("LOWER(COALESCE(c.attribute_value,''))= ?"); params.push(attribute); }
    if (race.toLowerCase() !== 'all') { clauses.push("LOWER(COALESCE(c.race,'')) LIKE ?"); params.push(`%${race.toLowerCase()}%`); }
    if (levelFilter !== 'all') {
      if (!/^(?:[1-9]|1[0-2])$/.test(levelFilter)) return res.status(400).json({error:'Nível inválido.'});
      clauses.push('c.level_value = ?'); params.push(Number(levelFilter));
    }

    const priceExpression = `COALESCE(prices.price_gold, CASE (${CARD_STORE_RARITY_SQL})
      WHEN 'secret rare' THEN ${CARD_RARITY_PRICES['secret rare']} WHEN 'ultra rare' THEN ${CARD_RARITY_PRICES['ultra rare']}
      WHEN 'super rare' THEN ${CARD_RARITY_PRICES['super rare']} WHEN 'rare' THEN ${CARD_RARITY_PRICES.rare} ELSE ${CARD_RARITY_PRICES.common} END)`;
    const ordering = {
      name: 'c.name ASC, c.id ASC',
      attack: 'c.atk DESC, c.name ASC', attack_asc: 'c.atk IS NULL, c.atk ASC, c.name ASC',
      defense: 'c.def DESC, c.name ASC', defense_asc: 'c.def IS NULL, c.def ASC, c.name ASC',
      level: 'c.level_value DESC, c.name ASC', level_asc: 'c.level_value IS NULL, c.level_value ASC, c.name ASC',
      price_asc: `${priceExpression} ASC, c.name ASC`, price_desc: `${priceExpression} DESC, c.name ASC`
    }[sort] || 'c.name ASC, c.id ASC';
    const where = clauses.join(' AND ');
    const [rows] = await pool.execute(`SELECT c.id, c.name, c.card_type, c.frame_type, c.description, c.atk, c.def,
        c.level_value, c.race, c.attribute_value, c.archetype, c.first_tcg_date, c.image_url, c.source_url,
        ${CARD_STORE_RARITY_SQL} AS rarity, prices.price_gold AS custom_price_gold, prices.price_diamonds AS custom_price_diamonds
      FROM cards c LEFT JOIN shop_single_card_prices prices ON prices.card_id=c.id WHERE ${where} ORDER BY ${ordering} LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const [[filtered]] = await pool.execute(`SELECT COUNT(*) AS amount FROM cards c WHERE ${where}`, params);
    const [[allCards]] = await pool.execute('SELECT COUNT(*) AS amount FROM cards WHERE is_in_game=TRUE');
    const data = rows.map(row => ({
      id: Number(row.id), name: row.name, type: row.card_type, frameType: row.frame_type || null,
      description: row.description || '', atk: row.atk == null ? null : Number(row.atk),
      def: row.def == null ? null : Number(row.def), level: row.level_value == null ? null : Number(row.level_value),
      race: row.race || null, attribute: row.attribute_value || null, archetype: row.archetype || null,
      releaseDate: row.first_tcg_date ? String(row.first_tcg_date).slice(0, 10) : null,
      imageUrl: row.image_url || null, imageLarge: row.image_url || null, sourceUrl: row.source_url || null,
      rarity: row.rarity || 'common',
      ...commerce.resolveCardPrices(row.rarity||'common',row.custom_price_gold,row.custom_price_diamonds)
    }));
    res.json({ data, count: data.length, total: Number(filtered.amount || 0), totalInGame: Number(allCards.amount || 0), limit, offset,
      singleCardPrice: SINGLE_CARD_PRICE, singleCardSellPrice: getSingleCardSellPrice(SINGLE_CARD_PRICE), cardRarityPrices: CARD_RARITY_PRICES, cardRaritySellPrices: CARD_RARITY_SELL_PRICES, wallet: { coins: await getBalance(req.user.id), diamonds: await getDiamondBalance(req.user.id), tournamentChips: await getTournamentChipBalance(req.user.id) } });
  } catch (error) { next(error); }
});

router.get('/structures', async (req, res, next) => {
  try {
    const structures = await listStructureDecks();
    res.json({structures, totalInGame:structures.reduce((n,item)=>n+item.availableCards,0),
      wallet:{coins:await getBalance(req.user.id),diamonds:await getDiamondBalance(req.user.id),tournamentChips:await getTournamentChipBalance(req.user.id)}});
  } catch(error) {next(error);}
});

router.post('/structures/:slug/buy', async (req, res, next) => {
  let connection;
  try {
    await seedStructuresIfNeeded();
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const reservation=await economy.reservePurchase(connection,req,'structure_buy:'+String(req.params.slug||''),{});
    if(reservation.replay){await connection.rollback();res.setHeader?.('X-Idempotent-Replay','1');return res.json(reservation.replay);}
    const {deck:product,cards} = await getStructureForPurchase(connection,String(req.params.slug||''));
    const [users] = await connection.execute('SELECT id,coins FROM users WHERE id=? FOR UPDATE',[req.user.id]);
    if (!users.length) {const e=new Error('Conta não encontrada.');e.status=404;throw e;}
    const price = Number(product.price_coins);
    if (Number(users[0].coins)<price) {const e=new Error(`Saldo insuficiente. ${product.name} custa ${price} Ouro.`);e.status=400;throw e;}
    const [debit]=await connection.execute('UPDATE users SET coins=coins-? WHERE id=? AND coins>=?',[price,req.user.id,price]);
    if (!debit.affectedRows) {const e=new Error('Não foi possível concluir a compra. Confira seu saldo.');e.status=400;throw e;}
    const [created]=await connection.execute('INSERT INTO decks (user_id,name,is_active) VALUES (?,?,FALSE)',[req.user.id,product.name]);
    const deckId=Number(created.insertId);
    let total=0;
    for (const card of cards) {
      const count=Number(card.quantity); total+=count;
      await connection.execute(`INSERT INTO user_cards (user_id,card_id,rarity,quantity) VALUES (?,?,?,?)
        ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity)`,[req.user.id,Number(card.card_id),card.rarity||'common',count]);
      await connection.execute(`INSERT INTO deck_cards (deck_id,card_id,quantity,deck_section) VALUES (?,?,?,?)`,
        [deckId,Number(card.card_id),count,card.deck_section]);
    }
    // Brindes exclusivos: catálogo e inventário na MESMA transação da compra.
    // Não expõe itens de recompensa à venda e não sobrescreve cosméticos antigos.
    const rewards=structureRewards(product);
    for(const item of rewards){
      await connection.execute(`INSERT IGNORE INTO game_cosmetic_catalog
        (item_key,type,name,price_coins,price_diamonds,preview,image_url,is_active,sort_order)
        VALUES (?,?,?,0,0,'✦',?,0,1000)`,[item.key,item.type,item.name,item.imageUrl]);
      await connection.execute('INSERT IGNORE INTO game_cosmetic_inventory (user_id,item_key) VALUES (?,?)',[req.user.id,item.key]);
    }
    const giftDeckbox=rewards.find(item=>item.type==='deckbox');
    if(giftDeckbox){
      await connection.execute(`INSERT INTO game_deck_cosmetic_equipment (deck_id,user_id,deckbox_key) VALUES (?,?,?)
        ON DUPLICATE KEY UPDATE deckbox_key=VALUES(deckbox_key)`,[deckId,req.user.id,giftDeckbox.key]);
    }
    const [logResult]=await connection.execute(`INSERT INTO user_economy_log (user_id,action_type,coin_delta,quantity,details)
      VALUES (?,'structure_deck_purchase',?,?,?)`,[req.user.id,-price,total,
      JSON.stringify({slug:product.slug,name:product.name,deckId,cardIds:cards.map(card=>Number(card.card_id)),cosmetics:rewards.map(item=>item.key),requestKey:reservation.key})]);
    const [wallet]=await connection.execute('SELECT coins,diamonds,tournament_chips FROM users WHERE id=?',[req.user.id]);
    const after={coins:Number(wallet[0].coins),diamonds:Number(wallet[0].diamonds||0),chips:Number(wallet[0].tournament_chips||0)};
    const response={ok:true,deck:{id:deckId,name:product.name,cardCount:total},
      cosmetics:rewards.map(item=>({key:item.key,type:item.type,name:item.name,imageUrl:item.imageUrl})),
      wallet:{coins:after.coins,diamonds:after.diamonds,tournamentChips:after.chips},
      message:`${product.name} comprado! ${total} cartas adicionadas ao Deck Lab.${rewards.length?' Brindes recebidos: '+rewards.map(item=>item.type==='deckbox'?'Deckbox':'Verso de carta').join(' + ')+'.':''}`};
    if(Number(logResult?.insertId)>0)await economy.appendAudit(connection,{userId:req.user.id,eventKey:economy.eventKey('SHOP',logResult.insertId),
      eventType:'structure_deck_purchase',sourceLogId:logResult.insertId,delta:{coins:-price},
      before:{coins:after.coins+price,diamonds:after.diamonds,chips:after.chips},after,
      details:{deckId,slug:product.slug,requestKey:reservation.key}});
    await economy.completePurchase(connection,req,reservation,response);
    await connection.commit();
    res.json(response);
  } catch(error) {
    if (connection) {try {await connection.rollback();} catch(_error) {}}
    if ([400,404,409].includes(error.status)) return res.status(error.status).json({error:error.message});
    next(error);
  } finally {if (connection) connection.release();}
});

router.get('/packs', async (_req, res, next) => {
  try {
    const packs = await listPacks();
    const balance = await getBalance(_req.user.id);
    res.json({ packs, wallet: { coins: balance, diamonds: await getDiamondBalance(_req.user.id), tournamentChips: await getTournamentChipBalance(_req.user.id) }, singleCardPrice: SINGLE_CARD_PRICE, cardRarityPrices: CARD_RARITY_PRICES, cardRaritySellPrices: CARD_RARITY_SELL_PRICES });
  } catch (error) { next(error); }
});

router.get('/featured', async (req, res, next) => {
  try {
    await ensureStoreCatalog();
    await ensureShopFeatured();
    const [curatedRows] = await pool.execute(`SELECT c.id, c.name, c.card_type, c.frame_type, c.description, c.atk, c.def,
          c.level_value, c.race, c.attribute_value, c.archetype, c.first_tcg_date, c.image_url, c.source_url,
          ${CARD_STORE_RARITY_SQL} AS rarity, 0 AS weight,
          (SELECT price_gold FROM shop_single_card_prices p WHERE p.card_id=c.id) AS custom_price_gold,
          (SELECT price_diamonds FROM shop_single_card_prices p WHERE p.card_id=c.id) AS custom_price_diamonds
      FROM shop_featured_cards s JOIN cards c ON c.id=s.card_id
      WHERE c.is_in_game=TRUE AND ${SALE_ENABLED_SQL} ORDER BY s.sort_order, s.card_id LIMIT 12`);
    let rows = curatedRows;
    if (!rows.length) {
    const [automaticRows] = await pool.execute(`SELECT featured_cards.* FROM (
      SELECT c.id, c.name, c.card_type, c.frame_type, c.description, c.atk, c.def,
          c.level_value, c.race, c.attribute_value, c.archetype, c.first_tcg_date, c.image_url, c.source_url,
          ${CARD_STORE_RARITY_SQL} AS rarity,
          (SELECT price_gold FROM shop_single_card_prices p WHERE p.card_id=c.id) AS custom_price_gold,
          (SELECT price_diamonds FROM shop_single_card_prices p WHERE p.card_id=c.id) AS custom_price_diamonds,
          (SELECT MAX(pc.weight)
            FROM card_pack_cards pc
            JOIN card_packs p ON p.id=pc.pack_id AND p.is_active=TRUE AND p.price_currency='coins'
            WHERE pc.card_id=c.id AND pc.weight>0
              AND pc.rarity IN ('common','rare','super rare','ultra rare','secret rare')) AS weight
      FROM cards c
      WHERE c.is_in_game=TRUE AND ${SALE_ENABLED_SQL} AND EXISTS (
        SELECT 1 FROM card_pack_cards pc
        JOIN card_packs p ON p.id=pc.pack_id AND p.is_active=TRUE AND p.price_currency='coins'
        WHERE pc.card_id=c.id AND pc.weight>0
          AND pc.rarity IN ('common','rare','super rare','ultra rare','secret rare')
      )
    ) featured_cards
    ORDER BY CASE featured_cards.rarity
      WHEN 'secret rare' THEN 0 WHEN 'ultra rare' THEN 1 WHEN 'super rare' THEN 2
      WHEN 'rare' THEN 3 ELSE 4 END, featured_cards.weight ASC, featured_cards.name ASC
    LIMIT 18`);
    rows = automaticRows;
    }
    const data = rows.map(row => ({
      id: Number(row.id), name: row.name, type: row.card_type, frameType: row.frame_type || null,
      description: row.description || '', atk: row.atk == null ? null : Number(row.atk),
      def: row.def == null ? null : Number(row.def), level: row.level_value == null ? null : Number(row.level_value),
      race: row.race || null, attribute: row.attribute_value || null, archetype: row.archetype || null,
      releaseDate: row.first_tcg_date ? String(row.first_tcg_date).slice(0, 10) : null,
      imageUrl: row.image_url || null, imageLarge: row.image_url || null, sourceUrl: row.source_url || null,
      rarity: row.rarity || 'common', weight: Number(row.weight || 0),
      ...commerce.resolveCardPrices(row.rarity||'common',row.custom_price_gold,row.custom_price_diamonds)
    }));
    res.json({ data, count: data.length, singleCardPrice: SINGLE_CARD_PRICE, singleCardSellPrice: getSingleCardSellPrice(SINGLE_CARD_PRICE), cardRarityPrices: CARD_RARITY_PRICES, cardRaritySellPrices: CARD_RARITY_SELL_PRICES, wallet: { coins: await getBalance(req.user.id), diamonds: await getDiamondBalance(req.user.id), tournamentChips: await getTournamentChipBalance(req.user.id) } });
  } catch (error) { next(error); }
});

router.get('/cards', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2 || q.length > 100) return res.status(400).json({ error: 'Digite pelo menos 2 caracteres (máximo 100) para pesquisar cartas na loja.' });
    const limit = Math.min(Math.max(Number(req.query.limit || 20), 1), 30);
    const result = await searchGameCards({ query: q, limit, offset: 0 });
    const forSale = await excludeDisabledSingleSales(result.data);
    res.json({ data: forSale, count: forSale.length, total: result.total, totalInGame: result.totalInGame,
      singleCardPrice: SINGLE_CARD_PRICE, singleCardSellPrice: getSingleCardSellPrice(SINGLE_CARD_PRICE), cardRarityPrices: CARD_RARITY_PRICES, cardRaritySellPrices: CARD_RARITY_SELL_PRICES, wallet: { coins: await getBalance(req.user.id), diamonds: await getDiamondBalance(req.user.id), tournamentChips: await getTournamentChipBalance(req.user.id) } });
  } catch (error) { next(error); }
});

router.post('/packs/:id/open', async (req, res, next) => {
  let connection;
  try {
    await ensureStoreCatalog();
    const packId = Number(req.params.id);
    const packQuantity = Number(req.body?.quantity ?? 1);
    if (!Number.isSafeInteger(packId) || packId <= 0) return res.status(400).json({ error: 'ID do pack inválido.' });
    if (![1, 10].includes(packQuantity)) return res.status(400).json({ error: 'A loja permite abrir 1 ou 10 boosters por compra.' });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const reservation=await economy.reservePurchase(connection,req,'pack_open:'+packId,{quantity:packQuantity});
    if(reservation.replay){await connection.rollback();res.setHeader?.('X-Idempotent-Replay','1');return res.json(reservation.replay);}
    const [packs] = await connection.execute('SELECT id, name, price_coins, price_currency, price_tournament_chips, cards_per_pack, EXISTS(SELECT 1 FROM shop_pack_editor_state s WHERE s.pack_id=card_packs.id) AS is_managed FROM card_packs WHERE id=? AND is_active=TRUE FOR UPDATE', [packId]);
    if (!packs.length) { await connection.rollback(); return res.status(404).json({ error: 'Pack não encontrado ou indisponível.' }); }
    const pack = packs[0];
    const priceCurrency = pack.price_currency === 'tournament_chips' ? 'tournament_chips' : 'coins';
    const unitPrice = priceCurrency === 'tournament_chips' ? Number(pack.price_tournament_chips || 0) : Number(pack.price_coins || 0);
    const totalPrice = unitPrice * packQuantity;
    const cardsPerPack = Number(pack.cards_per_pack);
    const rewardCount = cardsPerPack * packQuantity;
    if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0 || !Number.isSafeInteger(totalPrice) || totalPrice <= 0) {
      await connection.rollback();
      return res.status(409).json({ error: 'O preço deste pack não está configurado corretamente.' });
    }
    if (!Number.isSafeInteger(cardsPerPack) || cardsPerPack <= 0 || !Number.isSafeInteger(rewardCount) || rewardCount > 500) {
      await connection.rollback();
      return res.status(409).json({ error: 'A quantidade de cartas configurada neste booster é inválida.' });
    }
    const [items] = await connection.execute(`SELECT pc.card_id, pc.rarity, pc.weight, o.rarity AS override_rarity, c.name, c.card_type, c.frame_type,
      c.description, c.atk, c.def, c.level_value, c.race, c.attribute_value, c.archetype, c.image_url, c.source_url
      FROM card_pack_cards pc JOIN cards c ON c.id=pc.card_id LEFT JOIN card_rarity_overrides o ON o.card_id=pc.card_id WHERE pc.pack_id=? AND pc.weight>0 AND c.is_in_game=TRUE AND ${SALE_ENABLED_LOCKED_SQL} FOR UPDATE`, [packId]);
    // A lista da banlist é verificada na abertura, não apenas na vitrine.
    // Assim nem o POST direto, nem uma vitrine desatualizada, sorteiam uma carta proibida.
    const eligibleItems = filterBoosterEligibleCards(items);
    if (!eligibleItems.length) { await connection.rollback(); return res.status(409).json({ error: 'Este booster não possui cartas liberadas para venda e permitidas pela banlist atual. Nenhuma moeda foi debitada.' }); }
    const debitSql = priceCurrency === 'tournament_chips'
      ? 'UPDATE users SET tournament_chips=tournament_chips-? WHERE id=? AND tournament_chips>=?'
      : 'UPDATE users SET coins=coins-? WHERE id=? AND coins>=?';
    const [debit] = await connection.execute(debitSql, [totalPrice, req.user.id, totalPrice]);
    if (!debit.affectedRows) {
      await connection.rollback();
      return res.status(400).json({ error: priceCurrency === 'tournament_chips'
        ? `Saldo insuficiente. ${pack.name} x${packQuantity} custa ${totalPrice} Chips de Torneio.`
        : `Saldo insuficiente. ${pack.name} x${packQuantity} custa ${totalPrice} Ouro.` });
    }
    const rewards = [];
    // Preserva raridade/peso da impressão e evita recalcular em cada sorteio.
    const prizePool = eligibleItems.map(item => resolvePackItem(item, priceCurrency));
    if (pack.is_managed) {
      // Boosters editados preservam pesos personalizados, inclusive com raridades globais.
      prizePool.forEach((item, index) => { item.weight = Number(eligibleItems[index].weight); });
    }
    for (let i = 0; i < rewardCount; i++) {
      const selected = weightedPick(prizePool);
      await connection.execute(`INSERT INTO user_cards (user_id, card_id, rarity, quantity) VALUES (?, ?, ?, 1)
        ON DUPLICATE KEY UPDATE quantity=quantity+1`, [req.user.id, selected.card_id, selected.rarity]);
      rewards.push({ id: Number(selected.card_id), rarity: selected.rarity, name: selected.name,
        type: selected.card_type, frameType: selected.frame_type, description: selected.description,
        atk: selected.atk, def: selected.def, level: selected.level_value, race: selected.race,
        attribute: selected.attribute_value, archetype: selected.archetype, imageUrl: selected.image_url, sourceUrl: selected.source_url });
    }
    const [logResult] = await connection.execute(`INSERT INTO user_economy_log (user_id, action_type, coin_delta, tournament_chip_delta, pack_id, quantity, details)
      VALUES (?, 'pack_opening', ?, ?, ?, ?, ?)`, [req.user.id, priceCurrency === 'coins' ? -totalPrice : 0, priceCurrency === 'tournament_chips' ? -totalPrice : 0,
      packId, rewards.length, JSON.stringify({ currency: priceCurrency, unitPrice, price: totalPrice, packQuantity, cardsGranted: rewards.length, rewards: rewards.map(card => ({ cardId: card.id, rarity: card.rarity })),requestKey:reservation.key })]);
    const [wallet] = await connection.execute('SELECT coins, diamonds, tournament_chips FROM users WHERE id=?', [req.user.id]);
    const after={coins:Number(wallet[0].coins),diamonds:Number(wallet[0].diamonds||0),chips:Number(wallet[0].tournament_chips||0)};
    const packResponse = { id: Number(pack.id), name: pack.name, priceCoins: Number(pack.price_coins || 0), priceCurrency,
      priceTournamentChips: Number(pack.price_tournament_chips || 0), cardsPerPack, quantity: packQuantity,
      totalPriceCoins: priceCurrency === 'coins' ? totalPrice : 0,
      totalPriceTournamentChips: priceCurrency === 'tournament_chips' ? totalPrice : 0 };
    const response={ ok: true, pack: packResponse, rewards,
      wallet: {coins:after.coins,diamonds:after.diamonds,tournamentChips:after.chips},
      message: `${packQuantity} ${packQuantity === 1 ? 'booster aberto' : 'boosters abertos'}! ${rewards.length} cartas foram adicionadas à sua coleção.` };
    const delta={coins:priceCurrency==='coins'?-totalPrice:0,chips:priceCurrency==='tournament_chips'?-totalPrice:0};
    if(Number(logResult?.insertId)>0)await economy.appendAudit(connection,{userId:req.user.id,eventKey:economy.eventKey('SHOP',logResult.insertId),
      eventType:'pack_opening',sourceLogId:logResult.insertId,delta,
      before:{coins:after.coins-delta.coins,diamonds:after.diamonds,chips:after.chips-delta.chips},after,
      details:{packId,packQuantity,rewards:rewards.length,requestKey:reservation.key}});
    await economy.completePurchase(connection,req,reservation,response);
    await connection.commit();
    res.json(response);
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} }
    next(error);
  } finally { if (connection) connection.release(); }
});

router.get('/cards/:id/price', async (req, res, next) => {
  try {
    const cardId = Number(req.params.id);
    if (!Number.isSafeInteger(cardId) || cardId <= 0) return res.status(400).json({ error: 'ID da carta inválido.' });
    const [rows] = await pool.execute(`SELECT c.id, c.name, ${CARD_STORE_RARITY_SQL} AS rarity, (${SALE_ENABLED_SQL}) AS sale_enabled,
      prices.price_gold AS custom_price_gold,prices.price_diamonds AS custom_price_diamonds
      FROM cards c LEFT JOIN shop_single_card_prices prices ON prices.card_id=c.id WHERE c.id=? AND c.is_in_game=TRUE LIMIT 1`, [cardId]);
    if (!rows.length) return res.status(404).json({ error: 'Esta carta não faz parte do catálogo jogável e não pode ser comprada.' });
    if (Number(rows[0].sale_enabled) === 0) return res.status(409).json({ error: 'A venda avulsa desta carta foi desabilitada pelo administrador.' });
    const rarity = normalizeCardRarity(rows[0].rarity || 'common');
    let unitPrice = getSingleCardPrice(rarity);
    let diamondUnitPrice = getSingleCardDiamondPrice(rarity);
    ({priceGold:unitPrice,priceDiamonds:diamondUnitPrice}=commerce.resolveCardPrices(rarity,rows[0].custom_price_gold,rows[0].custom_price_diamonds));
    return res.json({ id: Number(rows[0].id), name: rows[0].name, rarity, unitPrice, diamondUnitPrice,
      sellUnitPrice: getSingleCardSellPrice(getSingleCardPrice(rarity)), priceCoins: unitPrice,
      priceGold: unitPrice, priceDiamonds: diamondUnitPrice, goldPerDiamond: GOLD_PER_DIAMOND,
      cardRarityPrices: CARD_RARITY_PRICES, cardRarityDiamondPrices: CARD_RARITY_DIAMOND_PRICES,
      cardRaritySellPrices: CARD_RARITY_SELL_PRICES,
      wallet: { coins: await getBalance(req.user.id), diamonds: await getDiamondBalance(req.user.id) } });
  } catch (error) { next(error); }
});

router.post('/cards/:id/buy', async (req, res, next) => {
  let connection;
  try {
    const cardId = Number(req.params.id);
    const quantity = Number(req.body.quantity || 1);
    const requestedCurrency = String(req.body.currency || 'gold').toLowerCase();
    const currency = requestedCurrency === 'coins' ? 'gold' : requestedCurrency;
    if (!['gold', 'diamonds'].includes(currency)) return res.status(400).json({ error: 'Escolha pagar com Ouro ou Diamantes.' });
    if (!Number.isSafeInteger(cardId) || cardId <= 0) return res.status(400).json({ error: 'ID da carta inválido.' });
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3) return res.status(400).json({ error: 'Você pode comprar de 1 a 3 cópias por operação.' });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const reservation=await economy.reservePurchase(connection,req,'card_buy:'+cardId,{quantity,currency});
    if(reservation.replay){await connection.rollback();res.setHeader?.('X-Idempotent-Replay','1');return res.json(reservation.replay);}
    const [users] = await connection.execute('SELECT id, coins, diamonds FROM users WHERE id=? FOR UPDATE', [req.user.id]);
    if (!users.length) { await connection.rollback(); return res.status(404).json({ error: 'Conta não encontrada.' }); }
    const [cards] = await connection.execute(`SELECT c.id, c.name, ${CARD_STORE_RARITY_SQL} AS rarity, (${SALE_ENABLED_LOCKED_SQL}) AS sale_enabled
      FROM cards c WHERE c.id=? AND c.is_in_game=TRUE LIMIT 1 FOR UPDATE`, [cardId]);
    if (!cards.length) { await connection.rollback(); return res.status(404).json({ error: 'Esta carta não faz parte do pool atual do jogo e não pode ser comprada.' }); }
    if (Number(cards[0].sale_enabled) === 0) { await connection.rollback(); return res.status(409).json({ error: 'A venda avulsa desta carta foi desabilitada pelo administrador.' }); }

    // Raridade e preços são sempre calculados no servidor a partir do catálogo ativo.
    const rarity = normalizeCardRarity(cards[0].rarity || 'common');
    const originalUnitPrice = getSingleCardPrice(rarity);
    const diamondUnitPrice = getSingleCardDiamondPrice(rarity);
    // A linha da carta já está bloqueada, impedindo que o Pegasus altere o preço antes do débito.
    const [customPrices]=await connection.execute('SELECT price_gold,price_diamonds FROM shop_single_card_prices WHERE card_id=? LIMIT 1',[cardId]);
    const pricing=commerce.resolveCardPrices(rarity,customPrices[0]?.price_gold,customPrices[0]?.price_diamonds);
    // Preço de revenda permanece a regra original de raridade (10% do preço padrão).
    const sellUnitPrice = getSingleCardSellPrice(originalUnitPrice);
    const unitPrice = currency === 'diamonds' ? pricing.priceDiamonds : pricing.priceGold;
    const price = unitPrice * quantity;
    const balanceColumn = currency === 'diamonds' ? 'diamonds' : 'coins';
    const [debit] = await connection.execute(
      `UPDATE users SET ${balanceColumn}=${balanceColumn}-? WHERE id=? AND ${balanceColumn}>=?`,
      [price, req.user.id, price]
    );
    if (!debit.affectedRows) {
      await connection.rollback();
      return res.status(400).json({ error: currency === 'diamonds'
        ? `Saldo insuficiente. Esta compra custa ${price} Diamante(s). Diamantes são creditados após compra confirmada ou recompensas diárias.`
        : `Saldo insuficiente. Esta compra custa ${price} Ouro.` });
    }
    await connection.execute(`INSERT INTO user_cards (user_id, card_id, rarity, quantity) VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity)`, [req.user.id, cardId, rarity, quantity]);
    const [logResult]=await connection.execute(`INSERT INTO user_economy_log (user_id, action_type, coin_delta, diamond_delta, card_id, quantity, details)
      VALUES (?, 'single_card_purchase', ?, ?, ?, ?, ?)`, [req.user.id,
      currency === 'gold' ? -price : 0, currency === 'diamonds' ? -price : 0, cardId, quantity,
      JSON.stringify({ cardName: cards[0].name, rarity, currency, unitPrice, goldUnitPrice: pricing.priceGold,
        diamondUnitPrice: pricing.priceDiamonds, sellUnitPrice, goldPerDiamond: GOLD_PER_DIAMOND,requestKey:reservation.key })]);
    const [wallet] = await connection.execute('SELECT coins, diamonds FROM users WHERE id=?', [req.user.id]);
    const after={coins:Number(wallet[0].coins),diamonds:Number(wallet[0].diamonds)};
    const delta={coins:currency==='gold'?-price:0,diamonds:currency==='diamonds'?-price:0};
    const currencyName = currency === 'diamonds' ? 'Diamantes' : 'Ouro';
    const response={ ok: true, card: { id: cardId, name: cards[0].name, rarity }, quantity, rarity, currency,
      originalUnitPrice:pricing.priceGold, diamondUnitPrice:pricing.priceDiamonds, unitPrice, sellUnitPrice, priceCoins: currency === 'gold' ? price : 0,
      priceDiamonds: currency === 'diamonds' ? price : 0,
      wallet: after,
      message: `${quantity} cópia(s) ${rarity} de ${cards[0].name} adicionada(s) à sua coleção por ${price} ${currencyName}.` };
    if(Number(logResult?.insertId)>0)await economy.appendAudit(connection,{userId:req.user.id,eventKey:economy.eventKey('SHOP',logResult.insertId),
      eventType:'single_card_purchase',sourceLogId:logResult.insertId,delta,
      before:{coins:after.coins-delta.coins,diamonds:after.diamonds-delta.diamonds},after,
      details:{cardId,quantity,currency,requestKey:reservation.key}});
    await economy.completePurchase(connection,req,reservation,response);
    await connection.commit();
    res.json(response);
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} }
    next(error);
  } finally { if (connection) connection.release(); }
});

// Revenda em Ouro: 10% do preço padrão da raridade. Em Diamantes: 50%
// do valor comprovadamente pago por cada cópia ainda na coleção.
router.post('/cards/:id/sell', async (req, res, next) => {
  let connection;
  try {
    const cardId = Number(req.params.id);
    const quantity = req.body.quantity === undefined ? 1 : Number(req.body.quantity);
    const currency = req.body.currency === undefined ? 'gold' : req.body.currency;
    if (!['gold','diamonds'].includes(currency)) return res.status(400).json({error:'Escolha receber Ouro ou Diamantes.'});
    const expectedDiamonds = req.body.expectedDiamonds;
    if (currency==='diamonds' && (!Number.isSafeInteger(expectedDiamonds)||expectedDiamonds<=0)) return res.status(400).json({error:'Atualize a cotação de revenda em Diamantes.'});
    let rarity;
    try { rarity = normalizeCardRarity(req.body.rarity || 'common'); }
    catch (_error) { return res.status(400).json({ error: 'Raridade inválida para venda.' }); }
    if (!Number.isSafeInteger(cardId) || cardId <= 0) return res.status(400).json({ error: 'ID da carta inválido.' });
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return res.status(400).json({ error: 'Escolha uma quantidade entre 1 e 99 cópias.' });

    connection = await pool.getConnection();
    await connection.beginTransaction();
    const reservation=await economy.reservePurchase(connection,req,'card_sell:'+cardId,{quantity,rarity,currency,expectedDiamonds:currency==='diamonds'?expectedDiamonds:null});
    if(reservation.replay){await connection.rollback();res.setHeader?.('X-Idempotent-Replay','1');return res.json(reservation.replay);}
    const [users] = await connection.execute('SELECT id, coins, diamonds FROM users WHERE id=? FOR UPDATE', [req.user.id]);
    if (!users.length) { await connection.rollback(); return res.status(404).json({ error: 'Conta não encontrada.' }); }
    const [cards] = await connection.execute('SELECT id, name FROM cards WHERE id=? AND is_in_game=TRUE LIMIT 1', [cardId]);
    if (!cards.length) { await connection.rollback(); return res.status(404).json({ error: 'Esta carta não está habilitada no catálogo do jogo.' }); }

    const [variants] = await connection.execute('SELECT rarity, quantity FROM user_cards WHERE user_id=? AND card_id=? FOR UPDATE', [req.user.id, cardId]);
    const totalOwned = variants.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
    const variant = variants.find(row => String(row.rarity).toLowerCase() === rarity);
    if (!variant || Number(variant.quantity) < quantity) {
      await connection.rollback();
      return res.status(400).json({ error: `Você não possui ${quantity} cópia(s) ${rarity} de ${cards[0].name} para vender.` });
    }

    // Evita vender cópias necessárias à lista de qualquer deck salvo. O mesmo
    // cartão usado em dois decks diferentes conta apenas a maior lista, já que
    // decks salvos compartilham a coleção do jogador.
    const [[deckUsage]] = await connection.execute(`SELECT COALESCE(MAX(deck_totals.total_qty),0) AS required_qty
      FROM (SELECT d.id, SUM(dc.quantity) AS total_qty
        FROM decks d JOIN deck_cards dc ON dc.deck_id=d.id
        WHERE d.user_id=? AND dc.card_id=? GROUP BY d.id) deck_totals`, [req.user.id, cardId]);
    const requiredToPreserveDecks = Number(deckUsage?.required_qty || 0);
    if (totalOwned - quantity < requiredToPreserveDecks) {
      await connection.rollback();
      return res.status(400).json({ error: `Venda bloqueada: mantenha ao menos ${requiredToPreserveDecks} cópia(s) de ${cards[0].name} para preservar a composição dos seus decks.` });
    }

    const originalUnitPrice = getSingleCardPrice(rarity);
    const unitPrice = getSingleCardSellPrice(originalUnitPrice);
    const origins = await resale.loadDiamondLots(connection,req.user.id,cardId);
    const {lots, discarded} = resale.eligibleState(origins,cardId,rarity,Number(variant.quantity));
    const plan = resale.planSale(lots,Number(variant.quantity),quantity,currency);
    if(currency==='diamonds' && plan.priceDiamonds!==expectedDiamonds){await connection.rollback();return res.status(409).json({error:'A cotação mudou. Atualize sua coleção antes de vender.'});}
    const totalPrice = currency==='gold' ? unitPrice * quantity : 0;
    const [removed] = await connection.execute('UPDATE user_cards SET quantity=quantity-? WHERE user_id=? AND card_id=? AND rarity=? AND quantity>=?', [quantity, req.user.id, cardId, rarity, quantity]);
    if(removed.affectedRows!==1) throw Error('Quantidade da coleção alterada durante a venda.');
    await connection.execute('DELETE FROM user_cards WHERE user_id=? AND card_id=? AND rarity=? AND quantity<=0', [req.user.id, cardId, rarity]);
    await connection.execute('UPDATE users SET coins=coins+?, diamonds=diamonds+? WHERE id=?', [totalPrice, plan.priceDiamonds, req.user.id]);
    const [logResult]=await connection.execute(`INSERT INTO user_economy_log (user_id, action_type, coin_delta, diamond_delta, card_id, quantity, details)
      VALUES (?, 'single_card_sale', ?, ?, ?, ?, ?)`, [req.user.id, totalPrice, plan.priceDiamonds, cardId, quantity,
      JSON.stringify({cardName:cards[0].name,rarity,currency,originalUnitPrice,sellUnitPrice:currency==='gold'?unitPrice:null,totalPrice:currency==='gold'?totalPrice:plan.priceDiamonds,diamondCopiesConsumed:plan.diamondCopiesConsumed,diamondCopiesDiscarded:discarded,resaleOriginVersion:1,requestKey:reservation.key})]);
    const [wallet] = await connection.execute('SELECT coins, diamonds FROM users WHERE id=?', [req.user.id]);
    const after={coins:Number(wallet[0].coins),diamonds:Number(wallet[0].diamonds||0)};
    const delta={coins:totalPrice,diamonds:plan.priceDiamonds};
    const response={ok:true,card:{id:cardId,name:cards[0].name,rarity},quantity,currency,originalUnitPrice,sellUnitPrice:currency==='gold'?unitPrice:null,priceCoins:totalPrice,priceDiamonds:plan.priceDiamonds,wallet:after,
      message:currency==='diamonds'?`${quantity} cópia(s) vendida(s) por ${plan.priceDiamonds} Diamantes.`:`${quantity} cópia(s) ${rarity} de ${cards[0].name} vendida(s) por ${totalPrice} Ouro. Você recebeu 10% do preço de compra por cópia.`};
    if(Number(logResult?.insertId)>0) await economy.appendAudit(connection,{userId:req.user.id,eventKey:economy.eventKey('SHOP',logResult.insertId),eventType:'single_card_sale',sourceLogId:logResult.insertId,delta,before:{coins:Number(users[0].coins),diamonds:Number(users[0].diamonds)},after,details:{cardId,rarity,quantity,currency,diamondCopiesConsumed:plan.diamondCopiesConsumed,requestKey:reservation.key}});
    await economy.completePurchase(connection,req,reservation,response);
    await connection.commit();
    return res.json(response);
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} }
    if(error.status) return res.status(error.status).json({error:error.message});
    next(error);
  } finally { if (connection) connection.release(); }
});

module.exports = router;
