'use strict';

// Pacotes oficiais de preço e quantidade. Pagamento autorizado no servidor com confirmação do Mercado Pago.
const DIAMOND_PACKAGES = Object.freeze([
  Object.freeze({ diamonds: 100, priceBrl: 5 }),
  Object.freeze({ diamonds: 200, priceBrl: 10 }),
  Object.freeze({ diamonds: 500, priceBrl: 20 }),
  Object.freeze({ diamonds: 1200, priceBrl: 50 }),
  Object.freeze({ diamonds: 2500, priceBrl: 100 })
]);

function validDiamondPurchase(amount, brl) {
  return DIAMOND_PACKAGES.some(tier => tier.diamonds === Number(amount) && tier.priceBrl === Number(brl));
}

module.exports = { DIAMOND_PACKAGES, validDiamondPurchase };
