-- MetaDuel 0.16.146: conversas privadas, anúncios e convites de clã.
-- Execute uma única vez antes de publicar a atualização.
CREATE TABLE IF NOT EXISTS game_private_chat_messages (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 sender_id BIGINT UNSIGNED NOT NULL,
 recipient_id BIGINT UNSIGNED NOT NULL,
 message VARCHAR(400) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_private_sender_recipient (sender_id, recipient_id, id),
 INDEX idx_private_recipient_sender (recipient_id, sender_id, id),
 CONSTRAINT fk_social_private_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_social_private_recipient FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_chat_announcements (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 author_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(120) NOT NULL,
 message VARCHAR(400) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_announcement_date (id),
 CONSTRAINT fk_social_announcement_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_clan_invites (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 clan_id BIGINT UNSIGNED NOT NULL,
 sender_id BIGINT UNSIGNED NOT NULL,
 recipient_id BIGINT UNSIGNED NOT NULL,
 status ENUM('pending','accepted','declined') NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_clan_invite_recipient (clan_id,recipient_id),
 INDEX idx_clan_invite_inbox (recipient_id,status,updated_at),
 CONSTRAINT fk_social_clan_invite FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
 CONSTRAINT fk_social_clan_invite_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_social_clan_invite_recipient FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
