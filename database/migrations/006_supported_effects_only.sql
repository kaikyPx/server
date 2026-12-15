-- Duel Online v0.8.1.2: somente cartas aprovadas pelo motor de regras entram no catálogo.
-- Monstros Normais clássicos não precisam de registro de efeito; efeitos ativos usam IDs explícitos.
-- Execute depois de 005_classic_cards_2003.sql.
-- Execute com Safe Update Mode ligado ou desligado no MySQL Workbench.
-- Guardamos a configuração da sessão, desativamos somente durante esta migração,
-- e restauramos o valor original ao final. Isto não altera a configuração permanente.
SET @duel_old_sql_safe_updates = @@SQL_SAFE_UPDATES;
SET SQL_SAFE_UPDATES = 0;

USE duel_online;
START TRANSACTION;

UPDATE cards SET is_in_game=FALSE WHERE id > 0;

UPDATE cards SET is_in_game=TRUE
WHERE (
  card_type LIKE '%Normal Monster%'
  AND (first_tcg_date <= '2003-12-31' OR (first_tcg_date IS NULL AND id IN (32274490, 32452818, 13069066, 89091579, 40374923, 17881964, 85639257, 70681994, 45231177, 91152256, 15025844, 6368038, 28279543, 24094653, 53129443, 12580477, 72302403, 4206964, 66788016, 55144522, 54652250, 39111158, 89631139, 46986414, 74677422, 83764718, 33396948)))
) OR (
  id IN (74131780, 26202165, 78010363) AND card_type LIKE '%Monster%'
  AND (first_tcg_date IS NULL OR first_tcg_date <= '2003-12-31')
) OR (
  id IN (55144522, 12580477, 53129443, 83764718, 32807846, 5318639, 18144506, 19613556, 66788016, 97169186, 70368879, 14087893, 42703248, 90928333, 72892473, 79571449, 79759861) AND card_type LIKE '%Spell%'
  AND (first_tcg_date IS NULL OR first_tcg_date <= '2003-12-31')
) OR (
  id IN (97077563, 44095762, 56120475, 62279055, 14315573, 70342110, 4206964, 41420027, 77538567, 82732705, 60082869, 53582587, 83555666) AND card_type LIKE '%Trap%'
  AND (first_tcg_date IS NULL OR first_tcg_date <= '2003-12-31')
) OR (
  id=24094653 AND card_type LIKE '%Spell%'
  AND (first_tcg_date IS NULL OR first_tcg_date <= '2003-12-31')
);

-- Remove do pack as cartas que não passaram na aprovação.
DELETE pc FROM card_pack_cards pc
JOIN cards c ON c.id=pc.card_id
WHERE c.is_in_game=FALSE
  AND pc.pack_id > 0;

COMMIT;
SET SQL_SAFE_UPDATES = @duel_old_sql_safe_updates;
