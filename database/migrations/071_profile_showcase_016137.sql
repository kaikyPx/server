-- MetaDuel 0.16.137 — oito cartas da vitrine pública, vinculadas ao acervo atual.
CREATE TABLE IF NOT EXISTS profile_featured_cards (
 user_id BIGINT UNSIGNED NOT NULL,
 slot TINYINT UNSIGNED NOT NULL,
 card_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY (user_id,slot),
 UNIQUE KEY uq_profile_featured_card (user_id,card_id),
 CONSTRAINT fk_profile_featured_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_profile_featured_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
