-- MetaDuel 0.16.136: atividade diária, sem IP, token ou outros identificadores de sessão.
CREATE TABLE IF NOT EXISTS analytics_user_activity_daily (
  user_id BIGINT UNSIGNED NOT NULL,
  activity_day DATE NOT NULL,
  first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,activity_day),
  KEY idx_analytics_activity_day (activity_day,user_id),
  CONSTRAINT fk_analytics_activity_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
