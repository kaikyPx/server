-- MetaDuel 0.16.161 · Etiqueta de edição exclusiva no catálogo, sem alterar carteira ou inventários.
-- Requer 057_cosmetic_catalog_admin_01633.sql (tabela game_cosmetic_catalog).
ALTER TABLE game_cosmetic_catalog
  ADD COLUMN is_exclusive TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active;
