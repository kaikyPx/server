CREATE TABLE IF NOT EXISTS reward_mail (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 actor_user_id BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_hash CHAR(64) NOT NULL,
 title VARCHAR(110) NOT NULL,
 message TEXT NOT NULL,
 payload JSON NOT NULL,
 recipient_count INT UNSIGNED NOT NULL DEFAULT 0,
 audience VARCHAR(16) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_reward_mail_request(actor_user_id,request_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS reward_mail_recipients (
 mail_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 claimed_at TIMESTAMP NULL DEFAULT NULL,
 PRIMARY KEY(mail_id,user_id),
 INDEX idx_reward_mail_user(user_id,claimed_at,mail_id),
 CONSTRAINT fk_reward_mail_message FOREIGN KEY(mail_id) REFERENCES reward_mail(id) ON DELETE RESTRICT,
 CONSTRAINT fk_reward_mail_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
