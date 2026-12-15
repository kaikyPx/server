const express = require('express');
const { ensureGameCatalog, searchGameCards } = require('../services/game-catalog.service');
const router = express.Router();

// Exclusivo para exibição: dados canônicos e registros MySQL continuam inalterados.
router.get('/localized-names', async (_req, res, next) => {
  try {
    const { getCardNameLocalization } = require('../services/card-name-localization.service');
    res.setHeader('Cache-Control', 'private, no-store'); // Traduções automáticas chegam em etapas.
    res.json(await getCardNameLocalization());
  } catch (error) { next(error); }
});

// Metadados dos efeitos implementados para a arena decidir quais ações oferecer.
router.get('/effect-catalog', (_req, res) => {
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.json({ effects: [] });
});

router.get('/popular', async (_req, res, next) => {
  try {
    const names = ['Dark Magician', 'Blue-Eyes White Dragon', 'Red-Eyes Black Dragon'];
    const results = await Promise.all(names.map(name => searchGameCards({ exactName: name, limit: 1 })));
    res.json({ data: results.flatMap(result => result.data), totalInGame: results[0]?.totalInGame || 0,
      source: 'Catálogo oficial do MetaDuel' });
  } catch (error) { next(error); }
});

router.get('/', async (req, res, next) => {
  try {
    const query = String(req.query.q || req.query.fname || '').trim();
    const exactName = String(req.query.name || '').trim();
    const limit = Math.min(Math.max(Number(req.query.limit || 60), 1), 100);
    const offset = Math.max(Number(req.query.offset || 0), 0);
    if ((query || exactName).length > 100) return res.status(400).json({ error: 'A pesquisa deve ter até 100 caracteres.' });
    const result = await searchGameCards({ query, exactName, limit, offset });
    res.json({ ...result, count: result.data.length, source: 'MetaDuel · pool de cartas do jogo' });
  } catch (error) { next(error); }
});

router.get('/pool', async (_req, res, next) => {
  try {
    await ensureGameCatalog();
    const result = await searchGameCards({ limit: 1 });
    res.json({ totalInGame: result.totalInGame, source: 'MetaDuel · pool de cartas do jogo' });
  } catch (error) { next(error); }
});

module.exports = router;
