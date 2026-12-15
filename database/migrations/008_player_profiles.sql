USE duel_online;

-- Adiciona suporte a foto de perfil sem alterar os dados das contas existentes.
DELIMITER //
CREATE PROCEDURE add_avatar_url_if_missing()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar_url'
  ) THEN
    ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) NULL AFTER email;
  END IF;
END//
CALL add_avatar_url_if_missing()//
DROP PROCEDURE add_avatar_url_if_missing//
DELIMITER ;
