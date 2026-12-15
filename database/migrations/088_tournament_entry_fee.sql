ALTER TABLE tournaments ADD COLUMN entry_fee_currency VARCHAR(16) NULL DEFAULT NULL;
ALTER TABLE tournaments ADD COLUMN entry_fee_amount INT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE tournament_participants ADD COLUMN paid_fee_currency VARCHAR(16) NULL DEFAULT NULL;
ALTER TABLE tournament_participants ADD COLUMN paid_fee_amount INT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE tournament_participants ADD COLUMN fee_refunded_at DATETIME NULL DEFAULT NULL;
