USE duel_online;

-- Reseta apenas a disponibilidade no jogo. Não apaga cards, inventário dos jogadores nem decks.
-- Safe Update Mode é desativado apenas nesta conexão durante a migração e restaurado ao final.
SET @duel_previous_sql_safe_updates = @@SQL_SAFE_UPDATES;
SET SQL_SAFE_UPDATES = 0;

START TRANSACTION;
UPDATE cards SET is_in_game = FALSE WHERE id > 0;
DELETE FROM card_pack_cards WHERE pack_id > 0;
UPDATE card_packs SET is_active = FALSE WHERE id > 0;
COMMIT;

SET SQL_SAFE_UPDATES = @duel_previous_sql_safe_updates;
