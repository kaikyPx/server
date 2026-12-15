-- MetaDuel 0.16.160: artes independentes por categoria do circuito.
-- Aplicar uma vez depois da 078. Segura para reexecutar; preserva torneios e banners existentes.
CREATE TABLE IF NOT EXISTS tournament_category_banners (
  category ENUM('weekly','monthly','flash','special') NOT NULL PRIMARY KEY,
  banner_url VARCHAR(255) NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
