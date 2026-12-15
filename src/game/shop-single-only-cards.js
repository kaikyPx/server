'use strict';
// Cartas avulsas liberadas individualmente, sem inserção em qualquer booster.
// IDs canônicos e condições de aprovação continuam vinculados ao motor.
const HARPIE_FEATHER_DUSTER = Object.freeze({
  id: 18144506, name: "Harpie's Feather Duster", namePt: 'Espanador de Penas da Harpia', cardType: 'Spell Card',
  description: 'Destrua todas as Magias e Armadilhas que seu oponente controla.',
  firstTcgDate: '2003-04-15',
  imageUrl: 'https://images.ygoprodeck.com/images/cards/18144506.jpg',
  sourceUrl: 'https://ygoprodeck.com/card/harpie-s-feather-duster-1573/'
});
const SALAMANDRA = Object.freeze({
  id: 32268901, name: 'Salamandra', namePt: 'Salamandra', cardType: 'Spell Card',
  description: 'Só pode ser equipado a um monstro de FOGO. Ele ganha 700 de ATK.',
  firstTcgDate: '2002-03-19',
  imageUrl: 'https://images.ygoprodeck.com/images/cards/32268901.jpg',
  sourceUrl: 'https://ygoprodeck.com/card/2739'
});
const ACID_TRAP_HOLE = Object.freeze({
  id: 41356845, name: 'Acid Trap Hole', namePt: 'Buraco Armadilha Ácido', cardType: 'Trap Card',
  description: 'Escolha 1 monstro com a face para baixo em Posição de Defesa no campo; vire-o com a face para cima e, depois, destrua-o se a DEF dele for 2000 ou menos, ou devolva-o com a face para baixo se a DEF dele for maior que 2000.',
  firstTcgDate: '2002-03-19',
  imageUrl: 'https://images.ygoprodeck.com/images/cards/41356845.jpg',
  sourceUrl: 'https://ygoprodeck.com/card/acid-trap-hole-3528'
});
const SLIFER_THE_SKY_DRAGON = Object.freeze({
  id: 10000020, name: 'Slifer the Sky Dragon', namePt: 'Slifer, o Dragão Celeste', cardType: 'Effect Monster',
  description: 'Requer 3 Tributos para ser Invocado por Invocação-Normal (não pode ser Baixado Normalmente). Sua Invocação-Normal não pode ser negada; quando Invocado por Invocação-Normal, cartas e efeitos não podem ser ativados. Se Invocado por Invocação-Especial, envie-o ao Cemitério durante a Fase Final. Ganha 1000 de ATK/DEF por cada carta na sua mão. Se um monstro for Invocado no campo do oponente em Ataque, ele perde 2000 de ATK, e, se o ATK foi reduzido a 0 como resultado, destrua-o.',
  firstTcgDate: '2012-08-27', imageUrl: 'https://images.ygoprodeck.com/images/cards/10000020.jpg',
  sourceUrl: 'https://ygoprodeck.com/card/slifer-the-sky-dragon-854',
  frameType: 'effect', atk:-1, def:-1, level:10, race:'Divine-Beast', attribute:'DIVINE', archetype:'Egyptian God'
});
const OBELISK_THE_TORMENTOR = Object.freeze({
  id: 10000000, name: 'Obelisk the Tormentor', namePt: 'Obelisco, o Atormentador', cardType: 'Effect Monster',
  description: 'Requer 3 Tributos para ser Invocado por Invocação-Normal (não pode ser Baixado Normalmente). Sua Invocação-Normal não pode ser negada e cartas ou efeitos não podem ser ativados quando ele for Invocado Normalmente. Nenhum duelista pode escolher este card como alvo de efeitos. Se Invocado por Invocação-Especial, envie-o ao Cemitério durante a Fase Final. Você pode oferecer 2 monstros como Tributo; destrua todos os monstros que seu oponente controla. Este card não pode declarar um ataque no turno em que esse efeito for ativado.',
  firstTcgDate: '2010-01-01', imageUrl: 'https://images.ygoprodeck.com/images/cards/10000000.jpg',
  sourceUrl: 'https://ygoprodeck.com/card/obelisk-the-tormentor-847',
  frameType: 'effect', atk:4000, def:4000, level:10, race:'Divine-Beast', attribute:'DIVINE', archetype:'Egyptian God'
});
const THE_WINGED_DRAGON_OF_RA = Object.freeze({
  id: 10000010, name: 'The Winged Dragon of Ra', namePt: 'O Dragão Alado de Rá', cardType: 'Effect Monster',
  description: 'Não pode ser Invocado por Invocação-Especial. Requer 3 Tributos para ser Invocado por Invocação-Normal (não pode ser Baixado Normalmente). Sua Invocação-Normal não pode ser negada e, quando Invocado Normalmente, nenhum outro card ou efeito pode ser ativado. Quando Invocado Normalmente: você pode pagar PV até restarem apenas 100; este card ganha ATK/DEF igual à quantidade de PV pagos. Você pode pagar 1000 PV e depois escolher 1 monstro no campo; destrua o alvo.',
  firstTcgDate: '2011-01-01', imageUrl: 'https://images.ygoprodeck.com/images/cards/10000010.jpg',
  sourceUrl: 'https://ygoprodeck.com/card/the-winged-dragon-of-ra-850',
  frameType: 'effect', atk:-1, def:-1, level:10, race:'Divine-Beast', attribute:'DIVINE', archetype:'Egyptian God'
});
const SHOP_SINGLE_ONLY_CARDS = Object.freeze([HARPIE_FEATHER_DUSTER, SALAMANDRA, ACID_TRAP_HOLE, SLIFER_THE_SKY_DRAGON, OBELISK_THE_TORMENTOR, THE_WINGED_DRAGON_OF_RA]);
const SHOP_SINGLE_ONLY_IDS = Object.freeze(SHOP_SINGLE_ONLY_CARDS.map(card => card.id));
function isShopSingleOnlyCard(card) {
  return SHOP_SINGLE_ONLY_CARDS.some(entry => Number(card?.id ?? card?.card_id) === entry.id
    && (!([10000020,10000000,10000010].includes(entry.id)) || String(card?.name || '').toLowerCase() === entry.name.toLowerCase())
    && new RegExp(entry.cardType === 'Trap Card' ? 'trap' : entry.cardType === 'Effect Monster' ? 'effect monster' : 'spell', 'i').test(String(card?.card_type ?? card?.type ?? '')));
}
module.exports = { HARPIE_FEATHER_DUSTER, SALAMANDRA, ACID_TRAP_HOLE, SLIFER_THE_SKY_DRAGON, OBELISK_THE_TORMENTOR, THE_WINGED_DRAGON_OF_RA, SHOP_SINGLE_ONLY_CARDS, SHOP_SINGLE_ONLY_IDS, isShopSingleOnlyCard };
