'use strict';
const { SHOP_SINGLE_ONLY_CARDS } = require('../game/shop-single-only-cards');
const { getCardsByIds } = require('./ygoprodeck.service');

// O registro é criado mesmo se a API externa cair; nenhuma moeda é creditada,
// nenhuma carta é colocada em booster e nenhuma compra é feita durante o sync.
async function ensureStandaloneShopCards(pool, fetchCard = getCardsByIds) {
  for (const card of SHOP_SINGLE_ONLY_CARDS) {
    try {
      await fetchCard([card.id]); // nomes e textos PT são consultados na API v7
    } catch (error) {
      console.warn(`[Loja avulsa] API indisponível para #${card.id}: ${error.message}. Usando registro validado local.`);
    }
    await pool.execute(`INSERT INTO cards
      (id, name, card_type, description, first_tcg_date, image_url, source_url, frame_type, atk, def, level_value, race, attribute_value, archetype)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        name=VALUES(name),
        card_type=VALUES(card_type),
        description=COALESCE(NULLIF(description,''), VALUES(description)),
        first_tcg_date=COALESCE(first_tcg_date, VALUES(first_tcg_date)),
        image_url=COALESCE(NULLIF(image_url,''), VALUES(image_url)),
        source_url=COALESCE(NULLIF(source_url,''), VALUES(source_url)),
        frame_type=COALESCE(VALUES(frame_type),frame_type), atk=COALESCE(VALUES(atk),atk),
        def=COALESCE(VALUES(def),def), level_value=COALESCE(VALUES(level_value),level_value),
        race=COALESCE(VALUES(race),race), attribute_value=COALESCE(VALUES(attribute_value),attribute_value),
        archetype=COALESCE(VALUES(archetype),archetype)`,
    [card.id, card.name, card.cardType, card.description, card.firstTcgDate, card.imageUrl, card.sourceUrl,
      card.frameType ?? null, card.atk ?? null, card.def ?? null, card.level ?? null, card.race ?? null, card.attribute ?? null, card.archetype ?? null]);
  }
}
module.exports = { ensureStandaloneShopCards };
