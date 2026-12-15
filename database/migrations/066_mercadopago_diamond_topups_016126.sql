-- MetaDuel 0.16.126. Execute no MySQL da VPS, uma vez (idempotente).
-- Pedidos e comprovantes de pagamentos Mercado Pago para crédito único.
-- NÃO grava tokens ou informações financeiras sensíveis do comprador.
CREATE TABLE IF NOT EXISTS diamond_payment_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  external_reference VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  diamonds INT UNSIGNED NOT NULL,
  amount_cents INT UNSIGNED NOT NULL,
  preference_id VARCHAR(130) NULL,
  payment_id VARCHAR(80) NULL,
  status ENUM('created','pending','approved','rejected','cancelled','error','refunded','charged_back') NOT NULL DEFAULT 'created',
  credited_at DATETIME(3) NULL,
  review_required TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_diamond_pay_reference (external_reference),
  UNIQUE KEY uq_diamond_pay_payment (payment_id),
  INDEX idx_diamond_pay_user (user_id, created_at),
  CONSTRAINT fk_diamond_pay_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
