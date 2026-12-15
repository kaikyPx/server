-- MetaDuel v0.15.90 · Publicações e pôsteres gerenciados pelo administrador.
-- A criação também é tentada automaticamente na inicialização da Central.
CREATE TABLE IF NOT EXISTS site_content_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  page_key VARCHAR(24) NOT NULL,
  content_type VARCHAR(12) NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(1200) NOT NULL DEFAULT '',
  label VARCHAR(60) NOT NULL DEFAULT '',
  image_url VARCHAR(320) NOT NULL DEFAULT '',
  action_label VARCHAR(48) NOT NULL DEFAULT '',
  action_view VARCHAR(24) NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_site_content_published (is_published,page_key,sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
