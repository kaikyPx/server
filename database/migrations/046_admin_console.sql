-- MetaDuel v0.15.82: personalizações de banlist administradas no painel.
CREATE TABLE IF NOT EXISTS admin_banlist_overrides (
 card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 status VARCHAR(24) NOT NULL,
 changed_by BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB;
