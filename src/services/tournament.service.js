'use strict';

const { pool } = require('../config/database');
const validTrophyUrl = value => value == null || value === '' || typeof value === 'string' && /^\/uploads\/tournament-trophies\/[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(value);

const { createInitialRound, DEFAULT_TOURNAMENT_PRIZES, shouldResolveNoShow } = require('../game/tournament-bracket');
const { validateDeckCardLimits } = require('../game/banlist');
const { createTournamentBanlist, validateTournamentDeck, publicTournamentBanlist } = require('../game/tournament-banlist');
const { ensureTournamentBanlist, loadTournamentBanlist } = require('./tournament-banlist.service');
const { normalizeTournamentAttribute, validateTournamentAttribute } = require('../game/tournament-attribute');
const { normalizeRequiredPatent, patentEligibility, assertTournamentPatent } = require('../game/tournament-patent');
const { normalizeEntryFee, readEntryFee, assertFeeQuote, chargeEntryFee, refundEntryFees } = require('./tournament-entry-fee.service');
const { randomBytes } = require('node:crypto');

function secureRandom() { return randomBytes(4).readUInt32BE(0) / 0x1_0000_0000; }

let tournamentBroadcaster = null;
let schedulerBusy = false;
const MATCH_NO_SHOW_GRACE_MS = 120_000;
const CHECKIN_WINDOW_MINUTES = 30;

function setTournamentBroadcaster(callback) {
  tournamentBroadcaster = typeof callback === 'function' ? callback : null;
}
function broadcastTournamentUpdate(tournamentId) {
  try { tournamentBroadcaster?.(Number(tournamentId)); } catch (error) {
    console.warn('Não foi possível emitir atualização do torneio:', error.message);
  }
}
function tournamentError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}
function sqlUtcDate(date) {
  return new Date(date).toISOString().slice(0, 19).replace('T', ' ');
}

async function validateOwnedDeck(connection, userId, deckId, tournamentId = null) {
  const [rows] = await connection.execute(`SELECT d.id, d.name,
      COALESCE(SUM(CASE WHEN dc.deck_section='main' THEN dc.quantity ELSE 0 END),0) AS main_count,
      COALESCE(SUM(CASE WHEN dc.deck_section='extra' THEN dc.quantity ELSE 0 END),0) AS extra_count,
      COALESCE(SUM(CASE WHEN dc.deck_section='side' THEN dc.quantity ELSE 0 END),0) AS side_count,
      COALESCE(SUM(CASE WHEN dc.card_id IS NOT NULL AND (c.id IS NULL OR c.is_in_game=FALSE) THEN dc.quantity ELSE 0 END),0) AS disabled_count
    FROM decks d LEFT JOIN deck_cards dc ON dc.deck_id=d.id LEFT JOIN cards c ON c.id=dc.card_id
    WHERE d.id=? AND d.user_id=? GROUP BY d.id,d.name`, [deckId, userId]);
  if (!rows.length) throw tournamentError('Selecione um deck que pertença à sua conta.');
  const deck = rows[0];
  const mainCount = Number(deck.main_count || 0), extraCount = Number(deck.extra_count || 0), sideCount = Number(deck.side_count || 0);
  if (mainCount < 40 || mainCount > 60) throw tournamentError(`O deck escolhido precisa ter de 40 a 60 cartas principais (atual: ${mainCount}).`);
  if (extraCount > 15) throw tournamentError('O Extra Deck não pode ultrapassar 15 cartas.');
  if (sideCount > 15) throw tournamentError('O Side Deck não pode ultrapassar 15 cartas.');
  if (Number(deck.disabled_count || 0)) throw tournamentError('O deck contém cartas não habilitadas no jogo. Corrija-o antes de se inscrever.');
  const [ownership] = await connection.execute(`SELECT dc.card_id, dc.quantity,
      COALESCE((SELECT SUM(uc.quantity) FROM user_cards uc WHERE uc.user_id=? AND uc.card_id=dc.card_id),0) AS owned_quantity
    FROM deck_cards dc WHERE dc.deck_id=?`, [userId, deckId]);
  if (ownership.some(row => Number(row.quantity) > Number(row.owned_quantity))) {
    throw tournamentError('O deck contém cópias que não estão na sua coleção em quantidade suficiente.');
  }
  const [banlistRows] = await connection.execute(`SELECT dc.card_id,SUM(dc.quantity) AS quantity,c.name,c.card_type,c.attribute_value
    FROM deck_cards dc JOIN cards c ON c.id=dc.card_id WHERE dc.deck_id=? GROUP BY dc.card_id,c.name,c.card_type,c.attribute_value`, [deckId]);
  const totals = new Map(banlistRows.map(row => [Number(row.card_id), Number(row.quantity)]));
  const names = new Map(banlistRows.map(row => [Number(row.card_id), row.name]));
  const snapshot = tournamentId ? await loadTournamentBanlist(connection, tournamentId) : null;
  validateTournamentAttribute(banlistRows, snapshot?.requiredAttribute);
  const banlistValidation = snapshot ? validateTournamentDeck(totals, names, snapshot) : validateDeckCardLimits(totals, names);
  if (!banlistValidation.ok) throw tournamentError(`O deck não atende à banlist ${snapshot ? 'exclusiva do torneio' : 'global'}: ${banlistValidation.error}`);
  return { id: Number(deck.id), name: deck.name, mainCount, extraCount, sideCount };
}

async function listTournaments(userId, { complete = false } = {}) {
  await ensureTournamentBanlist();
  const [rows] = await pool.execute(`SELECT t.id,t.title,t.description,t.category,t.required_patent,t.entry_fee_currency,t.entry_fee_amount,viewer.rating AS viewer_rating,JSON_UNQUOTE(JSON_EXTRACT(tb.rules_json,'$.requiredAttribute')) AS required_attribute,t.rules_text,t.banner_url,t.status,t.format,t.max_players,t.min_players,t.checkin_required,
      DATE_FORMAT(t.starts_at,'%Y-%m-%dT%H:%i:%sZ') AS starts_at_utc,
      DATE_FORMAT(t.started_at,'%Y-%m-%dT%H:%i:%sZ') AS started_at_utc,
      DATE_FORMAT(t.finished_at,'%Y-%m-%dT%H:%i:%sZ') AS finished_at_utc,
      t.created_by,u.username AS organizer,
      COALESCE(pc.participant_count,0) AS participant_count,
      COALESCE(mc.match_count,0) AS match_count,COALESCE(mc.live_count,0) AS live_count,
      mine.deck_id AS my_deck_id,mine.status AS my_participant_status,
      mine.checked_in_at AS my_checked_in_at,
      (UTC_TIMESTAMP()>=DATE_SUB(t.starts_at,INTERVAL 30 MINUTE) AND UTC_TIMESTAMP()<t.starts_at) AS checkin_open
    FROM tournaments t JOIN users u ON u.id=t.created_by
    LEFT JOIN tournament_banlists tb ON tb.tournament_id=t.id
    LEFT JOIN (SELECT tournament_id,COUNT(*) AS participant_count FROM tournament_participants GROUP BY tournament_id) pc ON pc.tournament_id=t.id
    LEFT JOIN (SELECT tournament_id,COUNT(*) AS match_count,SUM(status IN ('starting','active')) AS live_count FROM tournament_matches GROUP BY tournament_id) mc ON mc.tournament_id=t.id
    LEFT JOIN tournament_participants mine ON mine.tournament_id=t.id AND mine.user_id=?
    LEFT JOIN users viewer ON viewer.id=?
    ${complete ? "WHERE t.status IN ('scheduled','live','completed')" : ""}
    ORDER BY CASE t.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
      CASE WHEN t.status IN ('live','scheduled') THEN t.starts_at END ASC,
      t.finished_at DESC,t.id DESC ${complete ? "" : "LIMIT 50"}`, [userId, userId]);
  return rows.map(row => ({
    id: Number(row.id), title: row.title, description: row.description || '', category: row.category || 'weekly', requiredAttribute: row.required_attribute || null, ...patentEligibility(row.required_patent, row.viewer_rating), entryFee: readEntryFee(row), rulesText: row.rules_text || '', bannerUrl: row.banner_url || null, status: row.status,
    format: row.format, maxPlayers: Number(row.max_players), minPlayers: Number(row.min_players),
    checkinRequired: Boolean(row.checkin_required), checkinOpen: Boolean(row.checkin_open), checkedIn: row.my_checked_in_at != null,
    startsAt: row.starts_at_utc, startedAt: row.started_at_utc, finishedAt: row.finished_at_utc,
    organizer: row.organizer, createdBy: Number(row.created_by), participants: Number(row.participant_count || 0),
    matchCount: Number(row.match_count || 0), liveMatches: Number(row.live_count || 0),
    isRegistered: row.my_deck_id != null, myDeckId: row.my_deck_id == null ? null : Number(row.my_deck_id),
    myParticipantStatus: row.my_participant_status || null
  }));
}

async function getTournamentDetails(tournamentId, userId) {
  const [rows] = await pool.execute(`SELECT t.id,t.title,t.description,t.category,t.required_patent,t.entry_fee_currency,t.entry_fee_amount,viewer.rating AS viewer_rating,t.rules_text,t.banner_url,t.status,t.format,t.max_players,t.min_players,t.checkin_required,
      DATE_FORMAT(t.starts_at,'%Y-%m-%dT%H:%i:%sZ') AS starts_at_utc,
      DATE_FORMAT(t.started_at,'%Y-%m-%dT%H:%i:%sZ') AS started_at_utc,
      DATE_FORMAT(t.finished_at,'%Y-%m-%dT%H:%i:%sZ') AS finished_at_utc,t.created_by,u.username AS organizer,
      (UTC_TIMESTAMP()>=DATE_SUB(t.starts_at,INTERVAL 30 MINUTE) AND UTC_TIMESTAMP()<t.starts_at) AS checkin_open,
      mine.deck_id AS my_deck_id,mine.status AS my_participant_status,mine.checked_in_at AS my_checked_in_at
    FROM tournaments t JOIN users u ON u.id=t.created_by
    LEFT JOIN tournament_participants mine ON mine.tournament_id=t.id AND mine.user_id=?
    LEFT JOIN users viewer ON viewer.id=?
    WHERE t.id=? LIMIT 1`, [userId, userId, tournamentId]);
  if (!rows.length) throw tournamentError('Torneio não encontrado.', 404);
  const t = rows[0];
  const [participantRows] = await pool.execute(`SELECT tp.user_id,tp.deck_id,tp.status,tp.seed,
      tp.checked_in_at,
      DATE_FORMAT(tp.joined_at,'%Y-%m-%dT%H:%i:%sZ') AS joined_at_utc,u.username,u.avatar_url
    FROM tournament_participants tp JOIN users u ON u.id=tp.user_id
    WHERE tp.tournament_id=? ORDER BY CASE tp.status WHEN 'champion' THEN 1 WHEN 'runner_up' THEN 2 WHEN 'third_place' THEN 3 ELSE 4 END,
      tp.seed IS NULL,tp.seed,tp.joined_at`, [tournamentId]);
  const [matchRows] = await pool.execute(`SELECT tm.id,tm.round_no,tm.match_no,tm.bracket_type,tm.player1_id,tm.player2_id,
      tm.player1_resolved,tm.player2_resolved,tm.winner_id,tm.duel_id,tm.status,tm.result_note,
      DATE_FORMAT(tm.ready_at,'%Y-%m-%dT%H:%i:%sZ') AS ready_at_utc,
      DATE_FORMAT(tm.started_at,'%Y-%m-%dT%H:%i:%sZ') AS started_at_utc,
      DATE_FORMAT(tm.finished_at,'%Y-%m-%dT%H:%i:%sZ') AS finished_at_utc,
      p1.username AS player1_name,p2.username AS player2_name,w.username AS winner_name,d.status AS duel_status
    FROM tournament_matches tm
    LEFT JOIN users p1 ON p1.id=tm.player1_id LEFT JOIN users p2 ON p2.id=tm.player2_id
    LEFT JOIN users w ON w.id=tm.winner_id LEFT JOIN duels d ON d.id=tm.duel_id
    WHERE tm.tournament_id=? ORDER BY tm.round_no,tm.bracket_type,tm.match_no`, [tournamentId]);
  const snapshot = await loadTournamentBanlist(pool, tournamentId);
  const banlist = publicTournamentBanlist(snapshot);
  const [prizeRows] = await pool.execute(`SELECT tp.placement,tp.coins,tp.chips,tp.diamonds,tp.cosmetic_key,tp.trophy_image_url,tp.card_id,c.name AS card_name,c.image_url AS card_image
    FROM tournament_prizes tp JOIN cards c ON c.id=tp.card_id WHERE tp.tournament_id=? ORDER BY tp.placement`, [tournamentId]);
  const [receiptRows] = await pool.execute('SELECT placement,user_id FROM tournament_prize_receipts WHERE tournament_id=?', [tournamentId]);
  const prizeRecipients = new Map(receiptRows.map(row => [Number(row.placement), Number(row.user_id)]));
  return {
    tournament: {
      id: Number(t.id), title: t.title, description: t.description || '', category: t.category || 'weekly', requiredAttribute: snapshot?.requiredAttribute || null, ...patentEligibility(t.required_patent, t.viewer_rating), entryFee: readEntryFee(t), rulesText: t.rules_text || '', bannerUrl: t.banner_url || null, status: t.status,
      format: t.format, maxPlayers: Number(t.max_players), minPlayers: Number(t.min_players),
      checkinRequired: Boolean(t.checkin_required), checkinOpen: Boolean(t.checkin_open), checkedIn: t.my_checked_in_at != null,
      startsAt: t.starts_at_utc, startedAt: t.started_at_utc, finishedAt: t.finished_at_utc,
      organizer: t.organizer, createdBy: Number(t.created_by), isRegistered: t.my_deck_id != null,
      myDeckId: t.my_deck_id == null ? null : Number(t.my_deck_id), myParticipantStatus: t.my_participant_status || null
    },
    participants: participantRows.map(row => ({ id: Number(row.user_id), username: row.username, avatarUrl: row.avatar_url || null,
      deckId: Number(row.deck_id), status: row.status, checkedIn: row.checked_in_at != null, seed: row.seed == null ? null : Number(row.seed), joinedAt: row.joined_at_utc })),
    matches: matchRows.map(row => ({ id: Number(row.id), round: Number(row.round_no), matchNumber: Number(row.match_no),
      bracketType: row.bracket_type, player1Id: row.player1_id == null ? null : Number(row.player1_id),
      player2Id: row.player2_id == null ? null : Number(row.player2_id), player1Resolved: Boolean(row.player1_resolved),
      player2Resolved: Boolean(row.player2_resolved), winnerId: row.winner_id == null ? null : Number(row.winner_id),
      duelId: row.duel_id == null ? null : Number(row.duel_id), status: row.status, resultNote: row.result_note || null,
      readyAt: row.ready_at_utc, startedAt: row.started_at_utc, finishedAt: row.finished_at_utc,
      player1: row.player1_name || null, player2: row.player2_name || null, winner: row.winner_name || null, duelStatus: row.duel_status || null })),
    banlist,
    prizes: prizeRows.map(row => ({ placement: Number(row.placement), coins: Number(row.coins), chips: Number(row.chips), diamonds: Number(row.diamonds || 0), cosmeticKey: row.cosmetic_key || null,
      cardId: Number(row.card_id), cardName: row.card_name, cardImage: row.card_image || null,
      rewardedUserId: prizeRecipients.get(Number(row.placement)) || null,
      trophy: ({ 1: 'gold', 2: 'silver', 3: 'bronze' })[Number(row.placement)] || null,
      trophyImage: row.trophy_image_url && validTrophyUrl(row.trophy_image_url) ? row.trophy_image_url : `/assets/trophies/trophy-${({ 1: 'gold', 2: 'silver', 3: 'bronze' })[Number(row.placement)] || 'bronze'}.png`, trophyImageCustom: Boolean(row.trophy_image_url) })),
    canUnregister: t.status === 'scheduled' && t.my_deck_id != null
  };
}

async function listPrizeCardOptions() {
  const [rows] = await pool.execute(`SELECT id,name,image_url,card_type,frame_type FROM cards WHERE is_in_game=TRUE ORDER BY name,id LIMIT 500`);
  return rows.map(row => ({ id: Number(row.id), name: row.name, imageUrl: row.image_url || null,
    type: row.card_type, frameType: row.frame_type || null }));
}

async function createTournament(userId, payload = {}) {
  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim().slice(0, 500);
  const category = String(payload.category || 'weekly');
  const rulesText = String(payload.rulesText || '').trim();
  if (!['weekly','monthly','flash','special'].includes(category)) throw tournamentError('Categoria de torneio inválida.');
  const requiredAttribute = normalizeTournamentAttribute(payload.requiredAttribute, category);
  const requiredPatent = normalizeRequiredPatent(payload.requiredPatent);
  const fee = normalizeEntryFee(payload.entryFee);
  if (rulesText.length > 6000) throw tournamentError('Regulamento limitado a 6.000 caracteres.');
  const bannerUrl = String(payload.bannerUrl || '').trim();
  if (bannerUrl && !/^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(bannerUrl)) throw tournamentError('Banner inválido. Envie uma imagem pelo painel primeiro.');
  const startsAtDate = new Date(payload.startsAt);
  const maxPlayers = Number(payload.maxPlayers || 16);
  const checkinRequired = payload.checkinRequired === true;
  const prizeCardIds = [Number(payload.firstPlaceCardId), Number(payload.secondPlaceCardId), Number(payload.thirdPlaceCardId)];
  // Valores editáveis apenas pelo painel autenticado; defaults preservam integrações antigas.
  if (payload.prizes !== undefined && (!Array.isArray(payload.prizes) || payload.prizes.length !== 3)) {
    throw tournamentError('Informe valores para as três posições do pódio.');
  }
  const prizeAmounts = DEFAULT_TOURNAMENT_PRIZES.map((defaults, index) => {
    const supplied = payload.prizes?.[index];
    if (supplied == null) return { ...defaults, diamonds: 0, cosmeticKey: null, trophyImageUrl: null };
    const coins = Number(supplied.coins), chips = Number(supplied.chips), diamonds = Number(supplied.diamonds || 0);
    const cosmeticKey = String(supplied.cosmeticKey || "").trim();
    const trophyImageUrl = supplied.trophyImageUrl == null ? null : String(supplied.trophyImageUrl).trim();
    if(!validTrophyUrl(trophyImageUrl)) throw tournamentError('Arte de troféu inválida. Envie a imagem pelo Pegasus.');
    if (Number(supplied.placement) !== defaults.placement || !Number.isSafeInteger(coins) || !Number.isSafeInteger(chips) || !Number.isSafeInteger(diamonds)
      || coins < 0 || coins > 50000 || chips < 0 || chips > 1000 || diamonds < 0 || diamonds > 10000) {
      throw tournamentError('Premiação inválida: Ouro (0 a 50.000) e chips (0 a 1.000), inteiros por posição.');
    }
    if (cosmeticKey && !/^[a-z0-9_]{1,64}$/.test(cosmeticKey)) throw tournamentError('Cosmético de premiação inválido.');
    return { placement: defaults.placement, coins, chips, diamonds, cosmeticKey: cosmeticKey || null, trophyImageUrl: trophyImageUrl || null };
  });
  if (title.length < 4 || title.length > 100) throw tournamentError('O nome do torneio precisa ter entre 4 e 100 caracteres.');
  if (!Number.isFinite(startsAtDate.getTime()) || startsAtDate.getTime() < Date.now() + 5 * 60_000) {
    throw tournamentError('Escolha uma data e horário pelo menos 5 minutos no futuro.');
  }
  if (!Number.isInteger(maxPlayers) || maxPlayers < 4 || maxPlayers > 64) throw tournamentError('O torneio deve aceitar de 4 a 64 jogadores.');
  if (new Set(prizeCardIds).size !== 3 || prizeCardIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw tournamentError('Escolha três cartas diferentes como recompensas exclusivas do pódio.');
  }

  await ensureTournamentBanlist();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [creatorRows] = await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [userId]);
    if (!creatorRows.length) throw tournamentError('Conta não encontrada.', 404);
    const [existing] = await connection.execute(`SELECT COUNT(*) AS amount FROM tournaments
      WHERE created_by=? AND status='scheduled' AND starts_at>UTC_TIMESTAMP()`, [userId]);
    if (Number(existing[0]?.amount || 0) >= 5) throw tournamentError('Você já organizou 5 torneios futuros. Aguarde um deles começar ou terminar.');
    const [cards] = await connection.execute(`SELECT id FROM cards WHERE is_in_game=TRUE AND id IN (?,?,?)`, prizeCardIds);
    if (cards.length !== 3) throw tournamentError('As três cartas de premiação precisam estar habilitadas no catálogo do jogo.');
    const cosmeticKeys = prizeAmounts.map(x=>x.cosmeticKey).filter(Boolean);
    if(cosmeticKeys.length){const [cosmetics]=await connection.query(`SELECT item_key FROM game_cosmetic_catalog WHERE item_key IN (${cosmeticKeys.map(()=>'?').join(',')})`,cosmeticKeys);
      if(new Set(cosmetics.map(x=>x.item_key)).size !== new Set(cosmeticKeys).size)throw tournamentError('Cosmético de premiação não encontrado.');}
    const [insert] = await connection.execute(`INSERT INTO tournaments
      (title,description,category,rules_text,banner_url,starts_at,status,format,max_players,min_players,checkin_required,created_by,entry_fee_currency,entry_fee_amount,required_patent)
      VALUES (?,?,?,?,?,?,'scheduled','MD1',?,4,?,?,?,?,?)`, [title, description, category, rulesText, bannerUrl || null, sqlUtcDate(startsAtDate), maxPlayers, checkinRequired ? 1 : 0, userId, fee.currency, fee.amount, requiredPatent]);
    const tournamentId = Number(insert.insertId);
    const [catalog] = await connection.execute('SELECT id,name,is_in_game FROM cards WHERE is_in_game=TRUE ORDER BY id');
    const banlist = createTournamentBanlist(catalog, payload.banlist || {});
    if (requiredAttribute) banlist.requiredAttribute = requiredAttribute;
    await connection.execute('INSERT INTO tournament_banlists (tournament_id,rules_json) VALUES (?,?)', [tournamentId, JSON.stringify(banlist)]);
    for (let index = 0; index < prizeAmounts.length; index++) {
      const prize = prizeAmounts[index];
      await connection.execute(`INSERT INTO tournament_prizes (tournament_id,placement,coins,chips,diamonds,cosmetic_key,trophy_image_url,card_id)
        VALUES (?,?,?,?,?,?,?,?)`, [tournamentId, prize.placement, prize.coins, prize.chips, prize.diamonds || 0, prize.cosmeticKey || null, prize.trophyImageUrl || null, prizeCardIds[index]]);
    }
    await connection.commit();
    broadcastTournamentUpdate(tournamentId);
    return { id: tournamentId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

async function registerForTournament(userId, tournamentId, deckId, expectedEntryFee) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [tournaments] = await connection.execute(`SELECT id,status,max_players,required_patent,entry_fee_currency,entry_fee_amount,(starts_at>UTC_TIMESTAMP()) AS signup_open FROM tournaments WHERE id=? FOR UPDATE`, [tournamentId]);
    if (!tournaments.length) throw tournamentError('Torneio não encontrado.', 404);
    const tournament = tournaments[0];
    if (tournament.status !== 'scheduled') throw tournamentError('As inscrições estão encerradas porque o torneio já começou.');
    if (!Number(tournament.signup_open)) throw tournamentError('O horário de inscrição deste torneio já terminou.');
    // Read and lock the authoritative rating in the same transaction as the registration.
    if (tournament.required_patent != null) {
      const [[player]] = await connection.execute('SELECT rating FROM users WHERE id=? FOR UPDATE', [userId]);
      if (!player) throw tournamentError('Conta não encontrada.', 404);
      assertTournamentPatent(tournament.required_patent, player.rating);
    }
    const fee = readEntryFee(tournament);
    assertFeeQuote(fee, expectedEntryFee);
    const deck = await validateOwnedDeck(connection, userId, deckId, tournamentId);
    const [already] = await connection.execute('SELECT user_id FROM tournament_participants WHERE tournament_id=? AND user_id=? FOR UPDATE', [tournamentId, userId]);
    if (already.length) throw tournamentError('Você já está inscrito neste torneio.');
    const [count] = await connection.execute('SELECT COUNT(*) AS amount FROM tournament_participants WHERE tournament_id=?', [tournamentId]);
    if (Number(count[0]?.amount || 0) >= Number(tournament.max_players)) throw tournamentError('As vagas deste torneio já foram preenchidas.');
    if (fee.amount) await chargeEntryFee(connection, userId, tournamentId, fee);
    await connection.execute(`INSERT INTO tournament_participants (tournament_id,user_id,deck_id,status,paid_fee_currency,paid_fee_amount) VALUES (?,?,?,'registered',?,?)`, [tournamentId, userId, deck.id, fee.currency, fee.amount]);
    await connection.commit();
    broadcastTournamentUpdate(tournamentId);
    return { ok: true, deckName: deck.name, entryFee: fee };
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') throw tournamentError('Você já está inscrito neste torneio.');
    throw error;
  } finally { connection.release(); }
}

async function checkInTournament(userId, tournamentId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT id,status,checkin_required,
      (UTC_TIMESTAMP()>=DATE_SUB(starts_at,INTERVAL 30 MINUTE) AND UTC_TIMESTAMP()<starts_at) AS checkin_open
      FROM tournaments WHERE id=? FOR UPDATE`, [tournamentId]);
    const tournament = rows[0];
    if (!tournament) throw tournamentError('Torneio não encontrado.', 404);
    if (tournament.status !== 'scheduled') throw tournamentError('Check-in encerrado: o torneio já começou.');
    if (!Number(tournament.checkin_required)) throw tournamentError('Este torneio não exige check-in.');
    if (!Number(tournament.checkin_open)) throw tournamentError('Check-in disponível somente nos 30 minutos anteriores ao início.');
    const [registrations] = await connection.execute(`SELECT deck_id,checked_in_at FROM tournament_participants
      WHERE tournament_id=? AND user_id=? FOR UPDATE`, [tournamentId, userId]);
    if (!registrations.length) throw tournamentError('Faça sua inscrição antes do check-in.', 403);
    if (!registrations[0].checked_in_at) {
      await validateOwnedDeck(connection, userId, Number(registrations[0].deck_id), tournamentId);
      await connection.execute(`UPDATE tournament_participants SET checked_in_at=UTC_TIMESTAMP()
        WHERE tournament_id=? AND user_id=? AND checked_in_at IS NULL`, [tournamentId, userId]);
    }
    await connection.commit();
    broadcastTournamentUpdate(tournamentId);
    return { ok: true, checkedIn: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

async function unregisterFromTournament(userId, tournamentId) {
  const cn = await pool.getConnection();
  try {
    await cn.beginTransaction();
    const [[t]] = await cn.execute("SELECT id,status,(starts_at>UTC_TIMESTAMP()) AS signup_open FROM tournaments WHERE id=? FOR UPDATE", [tournamentId]);
    if (!t || t.status !== 'scheduled' || !Number(t.signup_open)) throw tournamentError('Não foi possível cancelar a inscrição. O torneio já começou ou você não está inscrito.');
    await refundEntryFees(cn, tournamentId, userId);
    const [result] = await cn.execute('DELETE FROM tournament_participants WHERE tournament_id=? AND user_id=?', [tournamentId,userId]);
    if (!result.affectedRows) throw tournamentError('Você não está inscrito neste torneio.');
    await cn.commit();
    broadcastTournamentUpdate(tournamentId);
    return { ok: true };
  } catch(error) { await cn.rollback(); throw error; } finally { cn.release(); }
}

async function writeBracketSlot(connection, matchId, slot, playerId) {
  if (!matchId || !['player1','player2'].includes(slot)) return;
  const playerColumn = slot === 'player1' ? 'player1_id' : 'player2_id';
  const resolvedColumn = slot === 'player1' ? 'player1_resolved' : 'player2_resolved';
  await connection.execute(`UPDATE tournament_matches SET ${playerColumn}=?,${resolvedColumn}=TRUE WHERE id=? AND status='pending'`, [playerId == null ? null : playerId, matchId]);
  await settleResolvedMatch(connection, Number(matchId));
}

async function propagateMatchResult(connection, match) {
  if (match.next_match_id) await writeBracketSlot(connection, Number(match.next_match_id), match.next_slot, match.winner_id == null ? null : Number(match.winner_id));
  if (match.loser_next_match_id) {
    let loserId = null;
    if (match.status === 'completed' && match.player1_id != null && match.player2_id != null && match.winner_id != null) {
      loserId = Number(match.winner_id) === Number(match.player1_id) ? Number(match.player2_id) : Number(match.player1_id);
    }
    await writeBracketSlot(connection, Number(match.loser_next_match_id), match.loser_next_slot, loserId);
  }
}

async function settleResolvedMatch(connection, matchId) {
  const [rows] = await connection.execute('SELECT * FROM tournament_matches WHERE id=? FOR UPDATE', [matchId]);
  const match = rows[0];
  if (!match || match.status !== 'pending' || !Number(match.player1_resolved) || !Number(match.player2_resolved)) return;
  const player1 = match.player1_id == null ? null : Number(match.player1_id);
  const player2 = match.player2_id == null ? null : Number(match.player2_id);
  if (player1 != null && player2 != null) {
    await connection.execute(`UPDATE tournament_matches SET status='ready',ready_at=COALESCE(ready_at,UTC_TIMESTAMP()) WHERE id=?`, [matchId]);
    return;
  }
  if (player1 != null || player2 != null) {
    const winnerId = player1 ?? player2;
    await connection.execute(`UPDATE tournament_matches SET status='bye',winner_id=?,finished_at=UTC_TIMESTAMP(),result_note='Avanço automático por chave/byes.' WHERE id=?`, [winnerId, matchId]);
    if (match.bracket_type === 'main' && Number(match.round_no) === await getFinalRound(connection, Number(match.tournament_id))) {
      await connection.execute(`UPDATE tournament_participants SET status='champion' WHERE tournament_id=? AND user_id=? AND status<>'no_show'`, [match.tournament_id, winnerId]);
    }
    if (match.bracket_type === 'third_place') await connection.execute(`UPDATE tournament_participants SET status='third_place' WHERE tournament_id=? AND user_id=? AND status<>'no_show'`, [match.tournament_id, winnerId]);
    const [updated] = await connection.execute('SELECT * FROM tournament_matches WHERE id=?', [matchId]);
    await propagateMatchResult(connection, updated[0]);
    await completeTournamentIfReady(connection, Number(match.tournament_id));
    return;
  }
  await connection.execute(`UPDATE tournament_matches SET status='forfeit',winner_id=NULL,finished_at=UTC_TIMESTAMP(),result_note='Ambos os jogadores ausentes.' WHERE id=?`, [matchId]);
  const [updated] = await connection.execute('SELECT * FROM tournament_matches WHERE id=?', [matchId]);
  await propagateMatchResult(connection, updated[0]);
  await completeTournamentIfReady(connection, Number(match.tournament_id));
}

async function getFinalRound(connection, tournamentId) {
  const [rows] = await connection.execute(`SELECT COALESCE(MAX(round_no),1) AS last_round FROM tournament_matches WHERE tournament_id=? AND bracket_type='main'`, [tournamentId]);
  return Number(rows[0]?.last_round || 1);
}

async function completeTournamentIfReady(connection, tournamentId) {
  const finalRound = await getFinalRound(connection, tournamentId);
  const [rows] = await connection.execute(`SELECT round_no,bracket_type,status FROM tournament_matches
    WHERE tournament_id=? AND ((bracket_type='main' AND round_no=?) OR bracket_type='third_place') FOR UPDATE`, [tournamentId, finalRound]);
  const finalMatch = rows.find(row => row.bracket_type === 'main');
  const thirdMatch = rows.find(row => row.bracket_type === 'third_place');
  const terminal = new Set(['completed','bye','forfeit','cancelled']);
  if (!finalMatch || !thirdMatch || !terminal.has(finalMatch.status) || !terminal.has(thirdMatch.status)) return false;

  const [updated] = await connection.execute(`UPDATE tournaments SET status='completed',finished_at=UTC_TIMESTAMP()
    WHERE id=? AND status='live'`, [tournamentId]);
  if (!updated.affectedRows) return false;
  const [prizes] = await connection.execute(`SELECT pr.placement,pr.coins,pr.chips,pr.diamonds,pr.cosmetic_key,pr.card_id,tp.user_id,c.name AS card_name
    FROM tournament_prizes pr JOIN tournament_participants tp ON tp.tournament_id=pr.tournament_id
      AND ((pr.placement=1 AND tp.status='champion') OR (pr.placement=2 AND tp.status='runner_up') OR (pr.placement=3 AND tp.status='third_place'))
    JOIN cards c ON c.id=pr.card_id WHERE pr.tournament_id=? ORDER BY pr.placement`, [tournamentId]);
  for (const prize of prizes) {
    const [receipt] = await connection.execute(`INSERT IGNORE INTO tournament_prize_receipts
      (tournament_id,placement,user_id,card_id,coins,chips,diamonds,cosmetic_key) VALUES (?,?,?,?,?,?,?,?)`,
      [tournamentId, prize.placement, prize.user_id, prize.card_id, prize.coins, prize.chips, prize.diamonds || 0, prize.cosmetic_key || null]);
    if (Number(receipt.affectedRows) !== 1) continue; // recibo único persistido no mesmo COMMIT da entrega
    await connection.execute('UPDATE users SET coins=coins+?,tournament_chips=tournament_chips+?,diamonds=diamonds+? WHERE id=?', [prize.coins, prize.chips, prize.diamonds || 0, prize.user_id]);
    if(prize.cosmetic_key)await connection.execute('INSERT IGNORE INTO game_cosmetic_inventory(user_id,item_key) VALUES (?,?)',[prize.user_id,prize.cosmetic_key]);
    await connection.execute(`INSERT INTO user_cards (user_id,card_id,rarity,quantity)
      VALUES (?,?,'tournament_exclusive',1) ON DUPLICATE KEY UPDATE quantity=quantity+1`, [prize.user_id, prize.card_id]);
    await connection.execute(`INSERT INTO user_economy_log (user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,card_id,quantity,details)
      VALUES (?,'tournament_prize',?,?,?,?,?,?)`, [prize.user_id, prize.coins, prize.diamonds || 0, prize.chips, prize.card_id, 1,
      JSON.stringify({ tournamentId, placement: Number(prize.placement), cardName: prize.card_name, rarity: 'tournament_exclusive', cosmeticKey: prize.cosmetic_key || null })]);
    // O clan recebe um bônus equivalente a 10% dos chips do prêmio, sem reduzir o prêmio individual.
    const [memberships] = await connection.execute('SELECT clan_id FROM clan_members WHERE user_id=? LIMIT 1', [prize.user_id]);
    const clanId = memberships[0]?.clan_id ? Number(memberships[0].clan_id) : null;
    const chipContribution = Math.floor(Math.max(0, Number(prize.chips || 0)) * 0.10);
    if (clanId && chipContribution > 0) {
      await connection.execute('UPDATE clans SET chips_vault=chips_vault+? WHERE id=?', [chipContribution, clanId]);
      await connection.execute(`INSERT INTO clan_vault_transactions (clan_id,actor_user_id,currency,amount,transaction_type,note)
        VALUES (?,?,'tournament_chips',?,'tournament_contribution',?)`, [clanId, prize.user_id, chipContribution, `10% de chips bônus do torneio #${tournamentId}`]);
    }
    // Cada posição do pódio fica registrada no clã do jogador na entrega.
    const trophyType = ({1:'gold',2:'silver',3:'bronze'})[Number(prize.placement)];
    if (trophyType && clanId) {
      const [tournaments] = await connection.execute('SELECT title FROM tournaments WHERE id=? LIMIT 1', [tournamentId]);
      await connection.execute(`INSERT IGNORE INTO clan_trophies (clan_id,tournament_id,tournament_title,winner_user_id,trophy_type)
        VALUES (?,?,?,?,?)`, [clanId, tournamentId, tournaments[0]?.title || 'Torneio MetaDuel', prize.user_id, trophyType]);
    }
  }
  return true;
}

async function createBracket(connection, tournamentId, participants) {
  const plan = createInitialRound(participants.map(row => Number(row.user_id)), secureRandom);
  await connection.execute(`UPDATE tournament_participants SET status='active' WHERE tournament_id=?`, [tournamentId]);
  for (const [userId, seed] of Object.entries(plan.seeds)) {
    await connection.execute('UPDATE tournament_participants SET seed=? WHERE tournament_id=? AND user_id=?', [seed, tournamentId, userId]);
  }
  const idsByRound = new Map();
  for (let round = 1; round <= plan.roundsCount; round++) {
    const matchesThisRound = plan.bracketSize / (2 ** round);
    const ids = [];
    for (let index = 0; index < matchesThisRound; index++) {
      const initial = round === 1 ? plan.matches[index] : null;
      const status = initial ? (initial.isBye ? 'bye' : 'ready') : 'pending';
      const winner = initial?.isBye ? initial.player1Id : null;
      const [insert] = await connection.execute(`INSERT INTO tournament_matches
        (tournament_id,round_no,match_no,bracket_type,player1_id,player2_id,winner_id,status,player1_resolved,player2_resolved,ready_at,finished_at,result_note)
        VALUES (?,?,?,'main',?,?,?,?,?,?,IF(?='ready',UTC_TIMESTAMP(),NULL),IF(?='bye',UTC_TIMESTAMP(),NULL),IF(?='bye','Avanço automático sorteado. ',NULL))`,
      [tournamentId, round, index + 1, initial?.player1Id ?? null, initial?.player2Id ?? null, winner, status,
        round === 1 ? 1 : 0, round === 1 ? 1 : 0, status, status, status]);
      ids.push(Number(insert.insertId));
    }
    idsByRound.set(round, ids);
  }
  const [third] = await connection.execute(`INSERT INTO tournament_matches
    (tournament_id,round_no,match_no,bracket_type,status,player1_resolved,player2_resolved)
    VALUES (?,?,1,'third_place','pending',FALSE,FALSE)`, [tournamentId, plan.roundsCount]);
  const thirdPlaceId = Number(third.insertId);
  for (let round = 1; round < plan.roundsCount; round++) {
    const ids = idsByRound.get(round), nextIds = idsByRound.get(round + 1);
    for (let index = 0; index < ids.length; index++) {
      await connection.execute(`UPDATE tournament_matches SET next_match_id=?,next_slot=? WHERE id=?`,
        [nextIds[Math.floor(index / 2)], index % 2 === 0 ? 'player1' : 'player2', ids[index]]);
    }
  }
  const semiIds = idsByRound.get(plan.roundsCount - 1) || [];
  for (let index = 0; index < semiIds.length; index++) {
    await connection.execute(`UPDATE tournament_matches SET loser_next_match_id=?,loser_next_slot=? WHERE id=?`,
      [thirdPlaceId, index === 0 ? 'player1' : 'player2', semiIds[index]]);
  }
  const [byes] = await connection.execute(`SELECT * FROM tournament_matches WHERE tournament_id=? AND round_no=1 AND bracket_type='main' AND status='bye' ORDER BY match_no`, [tournamentId]);
  for (const bye of byes) await propagateMatchResult(connection, bye);
  return plan;
}

async function startDueTournaments() {
  const [rows] = await pool.execute(`SELECT id FROM tournaments WHERE status='scheduled' AND starts_at<=UTC_TIMESTAMP() ORDER BY starts_at,id LIMIT 10`);
  for (const row of rows) {
    const connection = await pool.getConnection();
    let didStart = false;
    try {
      await connection.beginTransaction();
      const [tournaments] = await connection.execute('SELECT id,status,min_players,max_players,checkin_required FROM tournaments WHERE id=? FOR UPDATE', [row.id]);
      const tournament = tournaments[0];
      if (!tournament || tournament.status !== 'scheduled') { await connection.rollback(); continue; }
      const [participants] = await connection.execute(`SELECT user_id,deck_id,checked_in_at FROM tournament_participants WHERE tournament_id=? ORDER BY joined_at,user_id FOR UPDATE`, [row.id]);
      const eligible = Number(tournament.checkin_required)
        ? participants.filter(participant => participant.checked_in_at != null) : participants;
      if (Number(tournament.checkin_required)) {
        await connection.execute(`UPDATE tournament_participants SET status='no_show'
          WHERE tournament_id=? AND checked_in_at IS NULL AND status='registered'`, [row.id]);
      }
      if (eligible.length < Number(tournament.min_players)) {
        await refundEntryFees(connection, Number(row.id));
        await connection.execute(`UPDATE tournaments SET status='cancelled',finished_at=UTC_TIMESTAMP(),
          cancellation_reason=? WHERE id=?`,
          [Number(tournament.checkin_required) ? 'Check-ins insuficientes para iniciar o torneio.' : 'Inscrições insuficientes; são necessários pelo menos 4 jogadores.', row.id]);
      } else {
        await connection.execute(`UPDATE tournaments SET status='live',started_at=UTC_TIMESTAMP() WHERE id=?`, [row.id]);
        await createBracket(connection, Number(row.id), eligible);
        didStart = true;
      }
      await connection.commit();
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      console.error(`Falha ao iniciar torneio #${row.id}:`, error.message);
    } finally { connection.release(); }
    broadcastTournamentUpdate(Number(row.id));
    if (didStart) console.log(`Torneio #${row.id} iniciado: chave eliminatória MD1 gerada aleatoriamente.`);
  }
}

async function resolveNoShow(match, availableIds) {
  const connection = await pool.getConnection();
  let tournamentId = Number(match.tournament_id);
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT * FROM tournament_matches WHERE id=? FOR UPDATE', [match.id]);
    const current = rows[0];
    if (!current || !['ready','starting'].includes(current.status)) { await connection.rollback(); return; }
    const playerIds = [current.player1_id, current.player2_id].filter(value => value != null).map(Number);
    const available = playerIds.filter(id => availableIds.includes(id));
    const winnerId = available.length === 1 ? available[0] : null;
    const noShowIds = winnerId == null ? playerIds : playerIds.filter(id => id !== winnerId);
    for (const userId of noShowIds) {
      await connection.execute(`UPDATE tournament_participants SET status='no_show' WHERE tournament_id=? AND user_id=?`, [tournamentId, userId]);
    }
    await connection.execute(`UPDATE tournament_matches SET status='forfeit',winner_id=?,finished_at=UTC_TIMESTAMP(),
      result_note=?,duel_id=NULL WHERE id=?`, [winnerId, winnerId ? 'Vitória por ausência do adversário.' : 'Ambos os jogadores ausentes/indisponíveis.', current.id]);
    if (winnerId != null) {
      const finalRound = await getFinalRound(connection, tournamentId);
      if (current.bracket_type === 'third_place') {
        await connection.execute(`UPDATE tournament_participants SET status='third_place' WHERE tournament_id=? AND user_id=?`, [tournamentId, winnerId]);
      } else if (Number(current.round_no) === finalRound) {
        await connection.execute(`UPDATE tournament_participants SET status='champion' WHERE tournament_id=? AND user_id=?`, [tournamentId, winnerId]);
      } else {
        await connection.execute(`UPDATE tournament_participants SET status='active' WHERE tournament_id=? AND user_id=?`, [tournamentId, winnerId]);
      }
    }
    const [updated] = await connection.execute('SELECT * FROM tournament_matches WHERE id=?', [current.id]);
    await propagateMatchResult(connection, updated[0]);
    await completeTournamentIfReady(connection, tournamentId);
    await connection.commit();
  } catch (error) {
    try { await connection.rollback(); } catch (_rollbackError) {}
    console.error(`Falha ao registrar ausência no torneio #${tournamentId}:`, error.message);
  } finally { connection.release(); }
  broadcastTournamentUpdate(tournamentId);
}

async function runTournamentScheduler(io, launchTournamentMatch) {
  if (schedulerBusy) return;
  schedulerBusy = true;
  try {
    await startDueTournaments();
    const [rows] = await pool.execute(`SELECT tm.*,t.max_players,tp1.deck_id AS player1_deck_id,tp2.deck_id AS player2_deck_id,
      TIMESTAMPDIFF(SECOND,tm.ready_at,UTC_TIMESTAMP()) AS wait_seconds FROM tournament_matches tm JOIN tournaments t ON t.id=tm.tournament_id
      LEFT JOIN tournament_participants tp1 ON tp1.tournament_id=tm.tournament_id AND tp1.user_id=tm.player1_id
      LEFT JOIN tournament_participants tp2 ON tp2.tournament_id=tm.tournament_id AND tp2.user_id=tm.player2_id
      WHERE t.status='live' AND tm.bracket_type IN ('main','third_place') AND tm.status='ready'
        AND tm.player1_id IS NOT NULL AND tm.player2_id IS NOT NULL
      ORDER BY t.starts_at,tm.round_no,tm.match_no LIMIT 32`);
    for (const match of rows) {
      const [claim] = await pool.execute(`UPDATE tournament_matches SET status='starting' WHERE id=? AND status='ready'`, [match.id]);
      if (!claim.affectedRows) continue;
      broadcastTournamentUpdate(Number(match.tournament_id));
      let launchResult = { ok: false, availableIds: [] };
      try { launchResult = await launchTournamentMatch(io, match); }
      catch (error) { launchResult = { ok: false, availableIds: [], error: error.message }; }
      if (!launchResult?.ok) {
        await pool.execute(`UPDATE tournament_matches SET status='ready' WHERE id=? AND status='starting'`, [match.id]);
        broadcastTournamentUpdate(Number(match.tournament_id));
        const waitingMs = Number(match.wait_seconds || 0) * 1000;
        if (shouldResolveNoShow(waitingMs, launchResult?.onlineIds, launchResult?.availableIds, launchResult?.permanentError, MATCH_NO_SHOW_GRACE_MS)) {
          await resolveNoShow(match, launchResult.onlineIds);
        }
      }
    }
  } catch (error) {
    console.error('Erro no ciclo de torneios:', error.message);
  } finally { schedulerBusy = false; }
}

async function applyTournamentMatchResult(connection, { tournamentMatchId, duelId, winnerId, administrative = false, forfeit = false }) {
  if (!tournamentMatchId) return null;
  const [rows] = await connection.execute(`SELECT tm.*,t.status AS tournament_status FROM tournament_matches tm
    JOIN tournaments t ON t.id=tm.tournament_id WHERE tm.id=? FOR UPDATE`, [tournamentMatchId]);
  const match = rows[0];
  if (!match) throw new Error('Partida do torneio vinculada ao duelo não foi encontrada.');
  if (['completed','bye','forfeit'].includes(match.status)) {
    if (administrative) throw tournamentError('Este confronto já possui resultado oficial.', 409);
    return Number(match.tournament_id);
  }
  if (administrative && (match.tournament_status !== 'live' || match.status !== 'ready' || match.duel_id != null))
    throw tournamentError('Resultado manual permitido apenas para confronto pronto, sem duelo iniciado.', 409);
  const p1 = Number(match.player1_id), p2 = Number(match.player2_id), winner = Number(winnerId);
  if (![p1,p2].includes(winner)) throw new Error('O vencedor do duelo não pertence à partida do torneio.');
  const finalRound = await getFinalRound(connection, Number(match.tournament_id));
  const loser = winner === p1 ? p2 : p1;
  await connection.execute(`UPDATE tournament_matches SET status=?,winner_id=?,duel_id=?,finished_at=UTC_TIMESTAMP(),result_note=? WHERE id=?`,
    [administrative && forfeit ? 'forfeit' : 'completed', winner, duelId || null, administrative ? (forfeit ? 'W.O. registrado pela administração.' : 'Resultado validado pela administração.') : 'MD1 concluído.', tournamentMatchId]);
  if (match.bracket_type === 'third_place') {
    await connection.execute(`UPDATE tournament_participants SET status=CASE WHEN user_id=? THEN 'third_place' ELSE 'eliminated' END
      WHERE tournament_id=? AND user_id IN (?,?)`, [winner, match.tournament_id, p1, p2]);
  } else if (Number(match.round_no) === finalRound) {
    await connection.execute(`UPDATE tournament_participants SET status=CASE WHEN user_id=? THEN 'champion' WHEN user_id=? THEN 'runner_up' ELSE status END
      WHERE tournament_id=? AND user_id IN (?,?)`, [winner, loser, match.tournament_id, p1, p2]);
  } else if (Number(match.round_no) === finalRound - 1) {
    await connection.execute(`UPDATE tournament_participants SET status='active' WHERE tournament_id=? AND user_id IN (?,?)`, [match.tournament_id, p1, p2]);
  } else {
    await connection.execute(`UPDATE tournament_participants SET status=CASE WHEN user_id=? THEN 'active' ELSE 'eliminated' END
      WHERE tournament_id=? AND user_id IN (?,?)`, [winner, match.tournament_id, p1, p2]);
  }
  const [updated] = await connection.execute('SELECT * FROM tournament_matches WHERE id=?', [tournamentMatchId]);
  await propagateMatchResult(connection, updated[0]);
  await completeTournamentIfReady(connection, Number(match.tournament_id));
  return Number(match.tournament_id);
}

async function markTournamentMatchActive(tournamentMatchId, duelId) {
  if (!tournamentMatchId) return;
  const [rows] = await pool.execute(`UPDATE tournament_matches SET status='active',duel_id=?,started_at=UTC_TIMESTAMP()
    WHERE id=? AND status='starting'`, [duelId, tournamentMatchId]);
  if (rows.affectedRows) broadcastTournamentUpdate(await getTournamentIdForMatch(tournamentMatchId));
}
async function getTournamentIdForMatch(matchId) {
  const [rows] = await pool.execute('SELECT tournament_id FROM tournament_matches WHERE id=?', [matchId]);
  return Number(rows[0]?.tournament_id || 0);
}
async function resetTournamentMatchToReady(matchId) {
  if (!matchId) return;
  const [rows] = await pool.execute(`UPDATE tournament_matches SET status='ready',ready_at=UTC_TIMESTAMP(),duel_id=NULL
    WHERE id=? AND status IN ('starting','active')`, [matchId]);
  if (rows.affectedRows) broadcastTournamentUpdate(await getTournamentIdForMatch(matchId));
}

module.exports = {
  setTournamentBroadcaster, broadcastTournamentUpdate, listTournaments, getTournamentDetails,
  listPrizeCardOptions, createTournament, registerForTournament, unregisterFromTournament, checkInTournament, validateOwnedDeck,
  runTournamentScheduler, applyTournamentMatchResult, markTournamentMatchActive, resetTournamentMatchToReady
};
