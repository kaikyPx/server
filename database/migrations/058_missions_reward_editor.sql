-- MetaDuel v0.16.37. Execute após 014, 056 e 057. Sem DROP, sem resetar usuários.
-- Mantenha backups do MySQL antes da migração. Fuso dos ciclos: America/Fortaleza.
CREATE TABLE IF NOT EXISTS game_missions (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 title VARCHAR(110) NOT NULL,
 description VARCHAR(255) NOT NULL DEFAULT '',
 cadence ENUM('daily','weekly','monthly') NOT NULL,
 metric ENUM('duels','wins','ranked_duels','ranked_wins','boosters','cards_bought','logins','shop_orders') NOT NULL,
 target INT UNSIGNED NOT NULL,
 reward_json JSON NOT NULL,
 is_active TINYINT(1) NOT NULL DEFAULT 1,
 sort_order INT NOT NULL DEFAULT 100,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX idx_missions_cadence_active (cadence,is_active,sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS game_mission_claims (
 user_id BIGINT UNSIGNED NOT NULL,
 mission_id BIGINT UNSIGNED NOT NULL,
 period_key VARCHAR(12) NOT NULL,
 progress_value INT UNSIGNED NOT NULL,
 reward_snapshot JSON NOT NULL,
 claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (user_id,mission_id,period_key),
 INDEX idx_mission_claim_recent (user_id,claimed_at),
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY (mission_id) REFERENCES game_missions(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS game_daily_login_reward_settings (
 day_number TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 reward_json JSON NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Missões iniciais são modelos e podem ser editadas/desabilitadas no Pegasus.
-- Somente inseridas ao migrar para uma tabela vazia; reaplicação não duplica modelos.
INSERT INTO game_missions (title,description,cadence,metric,target,reward_json,sort_order)
SELECT seed.title,seed.description,seed.cadence,seed.metric,seed.target,seed.reward_json,seed.sort_order FROM (
 SELECT 'Primeiro duelo do dia' title,'Conclua uma partida na arena.' description,'daily' cadence,'duels' metric,1 target,JSON_OBJECT('coins',700,'diamonds',0,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()) reward_json,10 sort_order
 UNION ALL SELECT 'Vencedor do dia','Vença um duelo contra outro jogador.','daily','wins',1,JSON_OBJECT('coins',1200,'diamonds',0,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),20
 UNION ALL SELECT 'Login do dia','Resgate o prêmio de login diário.','daily','logins',1,JSON_OBJECT('coins',400,'diamonds',0,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),30
 UNION ALL SELECT 'Duelista semanal','Conclua cinco duelos nesta semana.','weekly','duels',5,JSON_OBJECT('coins',4000,'diamonds',5,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),10
 UNION ALL SELECT 'Comprador semanal','Abra três boosters nesta semana.','weekly','boosters',3,JSON_OBJECT('coins',2500,'diamonds',0,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),20
 UNION ALL SELECT 'Triunfos semanais','Vença três duelos nesta semana.','weekly','wins',3,JSON_OBJECT('coins',5000,'diamonds',0,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),30
 UNION ALL SELECT 'Veterano do mês','Conclua 25 duelos neste mês.','monthly','duels',25,JSON_OBJECT('coins',15000,'diamonds',20,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),10
 UNION ALL SELECT 'Conquistas do mês','Vença dez duelos neste mês.','monthly','wins',10,JSON_OBJECT('coins',8000,'diamonds',10,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),20
 UNION ALL SELECT 'Explorador mensal','Abra dez boosters neste mês.','monthly','boosters',10,JSON_OBJECT('coins',8000,'diamonds',0,'chips',0,'cosmetics',JSON_ARRAY(),'cards',JSON_ARRAY()),30
) AS seed WHERE NOT EXISTS (SELECT 1 FROM game_missions LIMIT 1);
