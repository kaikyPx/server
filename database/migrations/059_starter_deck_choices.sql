-- MetaDuel 0.16.41: três modelos editáveis para o deck inicial.
-- Não altera decks, coleções ou resgates de contas existentes.
CREATE TABLE IF NOT EXISTS starter_deck_templates (
  slot TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  cover_card_id BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS starter_deck_template_cards (
  slot TINYINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  deck_section ENUM('main','extra','side') NOT NULL DEFAULT 'main',
  quantity TINYINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (slot, card_id, deck_section),
  CONSTRAINT fk_starter_template FOREIGN KEY (slot) REFERENCES starter_deck_templates(slot) ON DELETE CASCADE,
  CONSTRAINT fk_starter_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

INSERT IGNORE INTO starter_deck_templates (slot,name,description) VALUES
 (1,'Legado dos Magos','Magias e monstros sombrios para quem prefere estratégia.'),
 (2,'Fúria dos Dragões','Dragões e monstros luminosos para duelos ofensivos.'),
 (3,'Honra dos Guerreiros','Guerreiros e monstros terrestres para um campo resistente.');
