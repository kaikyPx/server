-- Marco imutável para preservar os resultados anteriores.
CREATE TABLE IF NOT EXISTS pantheon_score_control (
 id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 activated_at DATETIME(6) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
