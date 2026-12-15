'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { pool } = require('../config/database');
const {
  listTournaments, getTournamentDetails, listPrizeCardOptions, createTournament,
  registerForTournament, unregisterFromTournament, checkInTournament, validateOwnedDeck, broadcastTournamentUpdate
} = require('../services/tournament.service');

const { isRarityAdmin } = require('../services/card-rarity-admin.service');
const router = express.Router();
router.use(requireAuth);

router.get('/cards', async (_req, res, next) => {
  try { res.json({ cards: await listPrizeCardOptions() }); }
  catch (error) { next(error); }
});

router.get('/', async (req, res, next) => {
  try { res.json({ tournaments: await listTournaments(req.user.id, { complete: req.query.complete === '1' }), canCreate: false, adminCanCreate: isRarityAdmin(req.user.id), signupIsFree: true }); }
  catch (error) { next(error); }
});

router.post('/', (_req, res) => res.status(403).json({ error: 'Criação de torneios é exclusiva do Painel Administrativo.' }));

// 0.16.160: banners das quatro categorias, inclusive sem torneios agendados.
router.get('/category-banners', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    res.json({ banners: await require('../services/tournament-category-banners-016160.service').listCategoryBanners() });
  } catch (error) { next(error); }
});

router.get('/central/summary', async (req, res, next) => {
  try { res.set('Cache-Control','private, no-store'); res.json(await require('../services/tournament-hub-016153.service').getTournamentHub(req.user.id)); }
  catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) return res.status(400).json({ error: 'Identificador de torneio inválido.' });
    res.json(await getTournamentDetails(tournamentId, req.user.id));
  } catch (error) { next(error); }
});

router.post('/:id/register', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id), deckId = Number(req.body?.deckId);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0 || !Number.isSafeInteger(deckId) || deckId <= 0) {
      return res.status(400).json({ error: 'Torneio ou deck inválido.' });
    }
    const result = await registerForTournament(req.user.id, tournamentId, deckId, req.body?.expectedEntryFee);
    res.json({ ...result, message: `Inscrição confirmada usando ${result.deckName}.` });
  } catch (error) { next(error); }
});

router.post('/:id/check-in', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) return res.status(400).json({ error: 'Torneio inválido.' });
    res.json(await checkInTournament(req.user.id, tournamentId));
  } catch (error) { next(error); }
});

router.delete('/:id/register', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) return res.status(400).json({ error: 'Identificador de torneio inválido.' });
    res.json(await unregisterFromTournament(req.user.id, tournamentId));
  } catch (error) { next(error); }
});

// Escolher outra lista antes do round inicial, caso o usuário altere o deck depois de se inscrever.
router.patch('/:id/deck', async (req, res, next) => {
  let connection;
  try {
    const tournamentId = Number(req.params.id), deckId = Number(req.body?.deckId);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0 || !Number.isSafeInteger(deckId) || deckId <= 0) {
      return res.status(400).json({ error: 'Torneio ou deck inválido.' });
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT t.status,(t.starts_at>UTC_TIMESTAMP()) AS signup_open,tp.user_id
      FROM tournaments t JOIN tournament_participants tp ON tp.tournament_id=t.id
      WHERE t.id=? AND tp.user_id=? FOR UPDATE`, [tournamentId, req.user.id]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ error: 'Inscrição não encontrada.' }); }
    if (rows[0].status !== 'scheduled' || !Number(rows[0].signup_open)) {
      await connection.rollback(); return res.status(400).json({ error: 'O deck só pode ser alterado antes do início do torneio.' });
    }
    await validateOwnedDeck(connection, Number(req.user.id), deckId, tournamentId);
    await connection.execute('UPDATE tournament_participants SET deck_id=?,checked_in_at=NULL WHERE tournament_id=? AND user_id=?', [deckId, tournamentId, req.user.id]);
    await connection.commit();
    broadcastTournamentUpdate(tournamentId);
    res.json({ ok: true, message: 'Deck do torneio atualizado.' });
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} }
    next(error);
  } finally { if (connection) connection.release(); }
});

module.exports = router;
