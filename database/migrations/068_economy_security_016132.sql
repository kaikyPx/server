-- MetaDuel 0.16.132 — segurança, idempotência e auditoria (MySQL 8 / InnoDB).
-- Execute UMA VEZ com mysql -u root -p duel_online < database/migrations/068_economy_security_016132.sql
-- Nunca atualiza nem apaga lançamentos históricos.
CREATE TABLE IF NOT EXISTS shop_purchase_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation VARCHAR(100) NOT NULL,
 request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 response_json JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_shop_purchase_user_request (user_id, request_key),
 INDEX idx_shop_purchase_history (user_id, created_at),
 CONSTRAINT fk_shop_request_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS economy_audit_entries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 event_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 event_type VARCHAR(48) NOT NULL,
 source_log_id BIGINT UNSIGNED NULL,
 coin_delta BIGINT NOT NULL DEFAULT 0,
 diamond_delta BIGINT NOT NULL DEFAULT 0,
 chip_delta BIGINT NOT NULL DEFAULT 0,
 coins_before BIGINT NULL, coins_after BIGINT NULL,
 diamonds_before BIGINT NULL, diamonds_after BIGINT NULL,
 chips_before BIGINT NULL, chips_after BIGINT NULL,
 amount_cents INT UNSIGNED NULL,
 details JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_economy_audit_event (event_key),
 INDEX idx_economy_audit_user (user_id,id),
 INDEX idx_economy_audit_type (event_type,created_at),
 CONSTRAINT fk_economy_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS diamond_payment_checks (
 order_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 last_checked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 last_result VARCHAR(48) NOT NULL,
 CONSTRAINT fk_diamond_check_order FOREIGN KEY (order_id) REFERENCES diamond_payment_orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
