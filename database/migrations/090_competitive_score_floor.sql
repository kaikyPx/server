-- Aditiva. O marco preserva os pontos positivos anteriores e impede dívidas futuras.
CREATE TABLE IF NOT EXISTS competitive_score_floor_control (
 id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 activated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
