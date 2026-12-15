'use strict';

const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { getPublicBanlist, getCardBanlistInfo, getCardCopyIdentity } = require('../game/banlist');
const { listPacks } = require('../services/shop.service');
const { listTournaments } = require('../services/tournament.service');
const { listSiteContent } = require('../services/site-content.service');
const { listHomeBanners } = require('../services/home-banners.service');

const { ensureAdminBanlist } = require('../services/admin-banlist.service');
const router = express.Router();
router.use(async (_req,_res,next) => { try { await ensureAdminBanlist(); next(); } catch(error) { next(error); } });
router.use(requireAuth);
router.use('/daily-news', require('./daily-news.routes').player);

function mapHomePack(pack) {
  const groups = Array.isArray(pack.rarityGroups) ? pack.rarityGroups : [];
  const previewCards = groups.flatMap(group => (group.cards || []).slice(0, 2)).slice(0, 4)
    .map(card => ({ id: Number(card.id), name: card.name, imageUrl: card.imageUrl || null, rarity: card.rarity }));
  return {
    id: Number(pack.id), slug: pack.slug, name: pack.name,
    description: pack.description || '', coverImage: pack.coverImage || null,
    createdAt: pack.createdAt || null, priceCurrency: pack.priceCurrency || 'coins',
    priceCoins: Number(pack.priceCoins || 0), priceTournamentChips: Number(pack.priceTournamentChips || 0),
    cardsPerPack: Number(pack.cardsPerPack || 0),
    possibleCardCount: Number(pack.possibleCardCount ?? pack.uniqueCards ?? 0),
    rarityCounts: pack.rarityCounts || {}, odds: pack.odds || {}, previewCards
  };
}

// Prévia compacta da página inicial. Tudo vem das tabelas reais do jogo;
// consultas opcionais não impedem o portal de abrir se um módulo estiver indisponível.
async function listHomeDecks(userId) {
  const [rows] = await pool.execute(`SELECT d.id,d.name,d.is_active,
      COALESCE(SUM(CASE WHEN dc.deck_section='main' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS main_count,
      COALESCE(SUM(CASE WHEN dc.deck_section='extra' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS extra_count
    FROM decks d LEFT JOIN deck_cards dc ON dc.deck_id=d.id LEFT JOIN cards c ON c.id=dc.card_id
    WHERE d.user_id=? GROUP BY d.id ORDER BY d.is_active DESC,d.created_at DESC LIMIT 4`, [userId]);
  return rows.map(row => ({ id:Number(row.id),name:row.name,
    isActive:Boolean(row.is_active),mainCount:Number(row.main_count||0),extraCount:Number(row.extra_count||0) }));
}

async function listHomeClans(userId) {
  const [top, mine] = await Promise.all([
    pool.execute(`SELECT c.id,c.name,c.tag,c.emblem,c.logo_url,c.rating_points,COALESCE(m.member_count,0) AS member_count
      FROM clans c LEFT JOIN (SELECT clan_id,COUNT(*) AS member_count FROM clan_members GROUP BY clan_id) m ON m.clan_id=c.id
      ORDER BY c.rating_points DESC,c.created_at ASC,c.id ASC LIMIT 4`),
    pool.execute(`SELECT cm.clan_id AS id FROM clan_members cm WHERE cm.user_id=? LIMIT 1`, [userId])
  ]);
  return { mineId:mine[0][0] ? Number(mine[0][0].id) : null, top:top[0].map((row,index)=>({
    rank:index+1,id:Number(row.id),name:row.name,tag:row.tag,emblem:row.emblem,logoUrl:row.logo_url||null,
    ratingPoints:Number(row.rating_points||0),memberCount:Number(row.member_count||0)
  })) };
}

async function optionalHomeData(label, callback, fallback) {
  try { return await callback(); } catch (error) {
    console.warn(`[HOME] ${label}:`, error.message);
    return fallback;
  }
}

// A Home apresenta apenas restrições do catálogo atualmente habilitado.
// A regra global continua intacta, inclusive para futuras expansões e outras rotas.
async function listHomeCatalog() {
  const [cards] = await pool.execute('SELECT id, name FROM cards WHERE is_in_game=TRUE ORDER BY id');
  const banlist = getPublicBanlist();
  const entries = new Map();
  for (const card of cards) {
    const cardId = Number(card.id);
    const rule = getCardBanlistInfo(cardId, card.name);
    if (rule.status === 'unlimited') continue;
    const copyIdentity = getCardCopyIdentity(cardId, card.name);
    const previous = entries.get(copyIdentity);
    // Uma entrada por identidade de jogo. Prefira o ID da regra quando
    // habilitado; caso contrário, use uma impressão habilitada da mesma carta.
    const canonical = cardId === Number(rule.cardId);
    if (!previous || rule.maxCopies < previous.entry.maxCopies ||
        (rule.maxCopies === previous.entry.maxCopies && canonical && !previous.canonical)) {
      entries.set(copyIdentity, { canonical, entry: { ...rule, cardId, name: card.name, copyIdentity } });
    }
  }
  return { activeCards: cards.length, banlist: { ...banlist, entries: [...entries.values()].map(item => item.entry) } };
}

router.get('/overview', async (req, res, next) => {
  try {
    const [packs, { banlist, activeCards }, tournaments, siteContent, homeBanners, decks, clans, sectionHeroes] = await Promise.all([
      listPacks(),
      listHomeCatalog(),
      listTournaments(req.user.id).catch(error => {
        console.warn('[HOME] Não foi possível carregar torneios para a página inicial:', error.message);
        return [];
      }),
      listSiteContent(true),
      listHomeBanners(true),
      optionalHomeData('Falha ao consultar decks do jogador', () => listHomeDecks(req.user.id), []),
      optionalHomeData('Falha ao consultar clãs', () => listHomeClans(req.user.id), { mineId:null, top:[] }),
      optionalHomeData('Capas das seções indisponíveis', () => require('../services/section-heroes.service').listSectionHeroes(true), [])
    ]);

    const counts = { forbidden: 0, limited: 0, 'semi-limited': 0, unlimited: 0 };
    for (const entry of banlist.entries || []) counts[entry.status] = (counts[entry.status] || 0) + 1;
    const recentPacks = [...packs].sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA || Number(b.id) - Number(a.id);
    }).slice(0, 4).map(mapHomePack);
    const tournamentRows = Array.isArray(tournaments) ? tournaments : [];
    const currentTournaments = tournamentRows.filter(item => ['scheduled', 'live'].includes(String(item.status || '').toLowerCase()));
    // Sem eventos abertos, mostramos os últimos concluídos em vez de um painel vazio.
    const publicTournaments = (currentTournaments.length ? currentTournaments : tournamentRows.filter(item => String(item.status || '').toLowerCase() === 'completed'))
      .slice(0, 3)
      .map(item => ({
        id: Number(item.id), title: item.title, description: item.description || '',
        status: item.status, startsAt: item.startsAt || null,
        participants: Number(item.participants || 0), maxPlayers: Number(item.maxPlayers || 0),
        format: item.format || 'MD1'
      }));

    // Feed editorial publicado: rascunhos nunca entram no portal; ordem definida no painel.
    const publicItems = Array.isArray(siteContent) ? siteContent : [];
    const news = publicItems.filter(item => item.pageKey === 'inicio' && item.type === 'home-news').slice(0, 12).map(item => ({
      id: item.id, title: item.title, description: item.body, category: item.label || 'NOVIDADE',
      imageUrl: item.imageUrl, actionLabel: item.actionLabel, actionView: item.actionView,
      publishedAt: item.updatedAt
    }));
    const roadmap = publicItems.filter(item => item.pageKey === 'inicio' && item.type === 'home-roadmap').slice(0, 10).map(item => ({
      id: item.id, title: item.title, description: item.body,
      status: item.label || 'Em planejamento', category: 'PLANEJAMENTO', icon: '✦'
    }));
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      generatedAt: new Date().toISOString(),
      stats: { activeCards, activePacks: packs.length },
      news,
      siteContent,
      homeBanners,
      sectionHeroes,
      roadmap,
      banlist: {
        format: banlist.format,
        effectiveDate: banlist.effectiveDate,
        sourceUrl: banlist.sourceUrl,
        scope: banlist.scope,
        counts,
        entries: banlist.entries
      },
      packs: recentPacks,
      decks, clans,
      tournaments: publicTournaments
    });
  } catch (error) { next(error); }
});

module.exports = router;
